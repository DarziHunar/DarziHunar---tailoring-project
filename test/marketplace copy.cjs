// Run from the project root after the Nest build. Only an in-memory database is used.
const R = require('module').createRequire(process.cwd() + '/package.json');
const assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const nonce = crypto.randomBytes(5).toString('hex');
Object.assign(process.env, {
  DATABASE_URL: 'postgresql://postgres@127.0.0.1:55324/postgres',
  AWS_ACCESS_KEY_ID: 'offline-test',
  AWS_SECRET_ACCESS_KEY: crypto.randomUUID(),
  AWS_SESSION_TOKEN: '',
  AWS_EXPECTED_ACCOUNT_ID: '',
  AWS_REGION: 'ap-south-1',
  AWS_S3_BUCKET: 'local-test-only',
  JWT_SECRET: crypto.randomUUID(),
  RAZORPAY_WEBHOOK_SECRET: crypto.randomUUID(),
  RAZORPAY_KEY_ID: '',
  RAZORPAY_KEY_SECRET: '',
  EXPO_PUSH_ENABLED: 'false',
});
async function run() {
  const local = require('module').createRequire(
    require('path').resolve(process.env.DH_TEST_TOOLS || '..', 'package.json'),
  );
  const { PGlite } = local('@electric-sql/pglite');
  const { postgis } = local('@electric-sql/pglite-postgis');
  const { PGLiteSocketServer } = local('@electric-sql/pglite-socket');
  const fs = require('node:fs');
  const engine = new PGlite({ extensions: { postgis } });
  for (const folder of fs
    .readdirSync('prisma/migrations')
    .sort()
    .filter((x) => /^\d/.test(x))) {
    await engine.exec(fs.readFileSync('prisma/migrations/' + folder + '/migration.sql', 'utf8'));
  }
  const socket = new PGLiteSocketServer({ db: engine, host: '127.0.0.1', port: 55324, maxConnections: 12 });
  await socket.start();
  const app = await R('@nestjs/core').NestFactory.create(R('./dist/app.module').AppModule, {
    rawBody: true,
    logger: ['error'],
    abortOnError: false,
  });
  app.useGlobalPipes(new (R('@nestjs/common').ValidationPipe)({ whitelist: true, transform: true }));
  app.useGlobalInterceptors(new (R('./dist/common/response/response.interceptor').ResponseInterceptor)());
  await app.init();
  const db = app.get(R('./dist/prisma/prisma.service').PrismaService);
  const api = R('supertest')(app.getHttpServer());
  let count = 0;
  async function call(method, url, token, data, expected) {
    let query = api[method]('/' + url);
    if (token) query = query.set('Authorization', 'Bearer ' + token);
    if (data) query = query.send(data);
    const response = await query;
    if (expected ? expected !== response.status : !response.ok)
      throw Error(url + ' ' + response.status + ' ' + JSON.stringify(response.body.message));
    count++;
    return response.body.data;
  }
  const signup = (role) =>
    call('post', 'auth/signup', null, {
      role,
      fullName: 'Test Person',
      password: nonce,
      email: role + nonce + '@example.org',
    });
  const c = await signup('CUSTOMER'),
    t = await signup('TAILOR');
  const C = c.accessToken,
    T = t.accessToken;
  const email = 'admin' + nonce + '@example.org';
  const u = await call('post', 'auth/signup', null, { email, fullName: 'Test Admin', password: nonce });
  await db.user.update({ where: { id: u.user.id }, data: { role: 'ADMIN' } });
  const A = (await call('post', 'auth/login', null, { email, password: nonce })).accessToken;
  const tailorId = (await db.tailor.findUnique({ where: { userId: t.user.id } })).id;
  await call('patch', 'admin/tailors/' + tailorId + '/moderation', A, { verified: true });
  console.log('roles and verification passed');
  const measurements = {
    height: 171,
    waist: 88,
    shoulder: 43,
    neck: 39,
    chest: 101,
    shirtLength: 70,
    sleeveLength: 60,
  };
  const m = await call('post', 'measurements', C, { name: 'Shirt', garmentType: 'SHIRT', measurements });
  const changed = await call('patch', 'measurements/' + m.id, C, {
    measurements: { ...measurements, height: 172 },
  });
  assert.equal(changed.measurements.height, 172);
  const inch = await call('post', 'measurements', C, {
    name: 'Inches',
    garmentType: 'SHIRT',
    unit: 'in',
    measurements: { waist: 30 },
  });
  assert.equal(inch.measurements.waist, 76.2);
  assert.equal(inch.unit, 'cm');
  await call('post', 'notifications/announcement', A, { body: 'Hello' });
  await call('post', 'notifications/push', C, { token: 'ExpoPushToken[localTestOnly]' });
  assert.equal((await call('get', 'notifications/push', C)).enabled, true);
  const change = { previous: 'ExpoPushToken[localTestOnly]', token: 'ExpoPushToken[rotated]' };
  assert.equal((await call('post', 'notifications/push', C, change)).enabled, true);
  assert.equal((await call('post', 'notifications/push', C, change)).enabled, false);
  await call('delete', 'notifications/push', C, { token: change.previous });
  assert.equal((await call('get', 'notifications/push', C)).enabled, true);
  await call('delete', 'notifications/push', C);
  assert.equal((await call('get', 'notifications/push', C)).enabled, false);
  const category = 'admin/categories/SHIRT';
  await call('patch', category, A, { active: false });
  assert.ok(!(await call('get', 'styles?audience=MEN')).some((v) => v.garmentType === 'SHIRT'));
  await call('patch', category, A, { active: true });
  assert.ok((await call('get', 'styles?audience=MEN')).some((v) => v.garmentType === 'SHIRT'));
  assert.ok(!(await call('get', 'tailors')).some((t) => t.id === tailorId));
  const shop = 'tailors/' + tailorId;
  await call('patch', shop, T, { audiences: [] }, 400);
  await call('patch', shop, T, { latitude: 19, longitude: 73, audiences: ['MEN', 'CHILDREN'] });
  assert.deepEqual((await call('get', 'tailors/me', T)).audiences, ['MEN', 'CHILDREN']);
  assert.ok((await call('get', 'tailors/by-category?category=CHILDREN')).some((t) => t.id === tailorId));
  assert.ok(!(await call('get', 'tailors/by-category?category=WOMEN')).some((t) => t.id === tailorId));
  assert.ok(
    !(await call('get', 'tailors/nearby?lat=19&lng=73&category=WOMEN')).data.some((t) => t.id === tailorId),
  );
  const nearby = await call('get', 'tailors/nearby?lat=19&lng=73&category=MEN&verified=true');
  assert.ok(nearby.data.some((t) => t.id === tailorId));
  assert.deepEqual(nearby.data.find((t) => t.id === tailorId).audiences, ['MEN', 'CHILDREN']);
  assert.deepEqual((await call('get', shop)).audiences, ['MEN', 'CHILDREN']);
  assert.equal(
    (await call('patch', 'users/' + c.user.id, C, { fullName: 'Updated Person' })).fullName,
    'Updated Person',
  );
  const order = async () =>
    (
      await call('post', 'orders', C, {
        tailorId,
        items: [
          {
            garmentType: 'Formal / Casual Shirt',
            fabric: 'Linen',
            designType: 'Mandarin collar',
            referenceImages: ['users/' + c.user.id + '/order-references/example.jpg'],
            sizeLabel: 'M',
            quantity: 1,
            measurementProfileId: m.id,
            measurements,
          },
        ],
        deliveryDetails: {
          fullName: 'Test Person',
          phone: '9999999999',
          addressLine1: 'Test address',
          city: 'Mumbai',
          state: 'MH',
          postalCode: '400001',
        },
      })
    ).id;
  const status = (id, token, status, reason) =>
    call('patch', 'orders/' + id + '/status', token, { status, reason });
  const quote = (id) => call('patch', 'orders/' + id + '/quote', T, { amount: 1000 });
  const id = await order();
  const received = await call('get', 'orders/' + id, T);
  assert.equal(received.items[0].referenceImages.length, 1);
  const refs = 'users/me/order-items/' + received.items[0].id + '/references';
  const signed = await call('get', refs, T);
  assert.equal(new URL(signed[0].imageUrl).searchParams.get('X-Amz-Expires'), '600');
  await call('get', refs, A, null, 404);
  assert.equal(received.items[0].designType, 'Mandarin collar');
  assert.equal(received.items[0].measurements.chest, 101);
  await quote(id);
  await call('patch', 'orders/' + id + '/support', C, { message: 'Change my delivery date' });
  await call('patch', 'orders/' + id + '/support', A, { message: 'Contacted your tailor' });
  assert.equal((await call('get', 'orders/' + id, C)).supportReply, 'Contacted your tailor');
  const code = nonce.toUpperCase();
  const offer = {
    code,
    percent: true,
    value: 20,
    minimum: 100,
    cap: 150,
    maxUses: 1,
    perUser: 1,
    starts: '2020-01-01',
    ends: '2099-01-01',
    services: ['SHIRT'],
    active: true,
  };
  const coupon = 'orders/' + id + '/coupon';
  await call('post', 'admin/coupons', A, { ...offer, percent: false });
  assert.equal((await call('patch', coupon, C, { code })).totalAmount, 980);
  await call('post', 'admin/coupons', A, { ...offer, active: false });
  await call('patch', coupon, C, { code }, 400);
  await call('post', 'admin/coupons', A, offer);
  assert.equal((await call('patch', coupon, C, { code })).totalAmount, 850);
  assert.equal((await call('patch', coupon, C, { code: '' })).totalAmount, 1000);
  await call('patch', coupon, C, { code });
  console.log('order, quote, coupon, profile passed');
  const captured = async (id, amount) => {
    const providerOrderId = 'order_' + nonce + id;
    await db.payment.create({ data: { orderId: id, amount, providerOrderId, method: 'RAZORPAY' } });
    const event = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            order_id: providerOrderId,
            id: 'pay_' + nonce + id,
            status: 'captured',
            amount: amount * 100,
            currency: 'INR',
          },
        },
      },
    };
    await hook(event);
    await hook(event);
  };
  async function hook(event) {
    const raw = JSON.stringify(event);
    const r = await api
      .post('/payments/razorpay/webhook')
      .set('content-type', 'application/json')
      .set(
        'x-razorpay-signature',
        crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex'),
      )
      .send(raw);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    count++;
  }
  await captured(id, 850);
  const invoice = await call('get', 'orders/' + id + '/invoice', C);
  const pdf = Buffer.from(invoice.pdf, 'base64');
  assert.equal(pdf.toString('ascii', 0, 4), '%PDF');
  assert.ok(pdf.length > 1000);
  if (process.env.DH_TEST_INVOICE) fs.writeFileSync(process.env.DH_TEST_INVOICE, pdf);
  await status(id, C, 'CANCELLED', 'Changed plans');
  assert.equal((await db.payment.findFirst({ where: { orderId: id } })).refundState, 'QUEUED');
  const event = {
    event: 'refund.processed',
    payload: {
      refund: {
        entity: {
          id: 'rfnd_' + nonce,
          payment_id: 'pay_' + nonce + id,
          currency: 'INR',
          amount: 85000,
          status: 'processed',
        },
      },
    },
  };
  await call('post', 'payments/razorpay/webhook', null, event, 400);
  assert.equal((await db.payment.findFirst({ where: { orderId: id } })).refundState, 'QUEUED');
  await hook(event);
  await hook(event);
  assert.equal((await db.payment.findFirst({ where: { orderId: id } })).status, 'REFUNDED');
  console.log('capture, invoice and refund passed');
  const second = await order();
  await quote(second);
  await call('patch', 'orders/' + second + '/coupon', C, { code }, 409);
  await captured(second, 1000);
  await status(second, T, 'IN_PROGRESS');
  await status(second, T, 'READY');
  await status(second, C, 'COMPLETED');
  await call('post', 'reviews', C, { orderId: second, rating: 6 }, 400);
  await call('post', 'reviews', C, { orderId: second, rating: 0 }, 400);
  const review = await call('post', 'reviews', C, { orderId: second, rating: 5, comment: 'Great' });
  await call('post', 'reviews', C, { orderId: second, rating: 4 }, 409);
  assert.equal((await call('get', 'reviews/tailor/' + tailorId, C)).averageRating, 5);
  await call('delete', 'admin/reviews/' + review.id, A);
  assert.equal((await call('get', 'reviews/tailor/' + tailorId, C)).totalReviews, 0);
  const late = await order();
  await quote(late);
  await status(late, T, 'CANCELLED', 'Closing early');
  await captured(late, 1000);
  assert.equal((await db.payment.findFirst({ where: { orderId: late } })).refundState, 'QUEUED');
  const refund = {
    id: 'rfnd_late' + nonce,
    payment_id: 'pay_' + nonce + late,
    currency: 'INR',
    amount: 100000,
    status: 'pending',
  };
  await hook({ event: 'refund.created', payload: { refund: { entity: refund } } });
  await hook({ event: 'refund.failed', payload: { refund: { entity: { ...refund, status: 'failed' } } } });
  assert.equal((await db.payment.findFirst({ where: { orderId: late } })).refundState, 'FAILED');
  await status(await order(), T, 'REJECTED', 'Unavailable');
  await status(await order(), A, 'CANCELLED', 'Support request');
  const history = await call('get', 'notifications', C);
  for (const kind of [
    'ANNOUNCEMENT',
    'ORDER_CANCELLED',
    'REFUND_INITIATED',
    'REFUND_PROCESSED',
    'REFUND_FAILED',
    'PAYMENT_SUCCESS',
  ])
    assert.ok(
      history.some((n) => n.type === kind),
      kind,
    );
  const first = history[0].id;
  await call('patch', 'notifications/' + first + '/read', T, null, 404);
  await call('patch', 'notifications/' + first + '/read', C);
  await call('patch', 'notifications/read-all', C);
  assert.ok((await call('get', 'notifications', C)).every((n) => n.readAt));
  console.log(count, 'HTTP checks passed');
  await app.close();
  await db.$disconnect();
  await socket.stop();
  await engine.close();
}
run()
  .then(() => process.exit())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
