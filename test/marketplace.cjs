// Run from the project root after the Nest build. Only an in-memory database is used.
const R = require('module').createRequire(process.cwd() + '/package.json');
const assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const nonce = crypto.randomBytes(5).toString('hex');
Object.assign(process.env, {
  DATABASE_URL: 'postgresql://postgres@127.0.0.1:55324/postgres',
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
  await call('delete', 'notifications/push', C);
  const category = 'admin/categories/SHIRT';
  await call('patch', category, A, { active: false });
  assert.ok(!(await call('get', 'styles?audience=MEN')).some((v) => v.garmentType === 'SHIRT'));
  await call('patch', category, A, { active: true });
  assert.ok((await call('get', 'styles?audience=MEN')).some((v) => v.garmentType === 'SHIRT'));
  await db.$executeRaw`UPDATE "Tailor" SET location=ST_SetSRID(ST_MakePoint(73,19),4326)::geography, audiences=ARRAY['MEN'::"StyleAudience"] WHERE id=${tailorId}`;
  const nearby = await call('get', 'tailors/nearby?lat=19&lng=73&category=MEN&verified=true');
  assert.ok(nearby.data.some((t) => t.id === tailorId));
  const order = async () =>
    (
      await call('post', 'orders', C, {
        tailorId,
        items: [
          {
            garmentType: 'Formal / Casual Shirt',
            fabric: 'Linen',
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
  await quote(id);
  await call('patch', 'orders/' + id + '/support', C, { message: 'Change my delivery date' });
  await call('patch', 'orders/' + id + '/support', A, { message: 'Contacted your tailor' });
  assert.equal((await call('get', 'orders/' + id, C)).supportReply, 'Contacted your tailor');
  const code = nonce.toUpperCase();
  await call('post', 'admin/coupons', A, {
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
  });
  const coupon = 'orders/' + id + '/coupon';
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
  const review = await call('post', 'reviews', C, { orderId: second, rating: 5, comment: 'Great' });
  await call('post', 'reviews', C, { orderId: second, rating: 4 }, 409);
  assert.equal((await call('get', 'reviews/tailor/' + tailorId, C)).averageRating, 5);
  await call('delete', 'admin/reviews/' + review.id, A);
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
