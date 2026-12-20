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
  GROQ_API_KEY: 'offline-test',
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
  const prompt = { messages: [{ role: 'user', content: 'Help with a quote' }] };
  await call('post', 'ai/chat/stream', null, prompt, 401);
  await call('post', 'ai/chat/stream', C, { messages: [{ role: 'system', content: 'unauthorized' }] }, 400);
  const realChat = global.fetch;
  try {
    for (const [token, context] of [
      [C, 'Guide a customer'],
      [A, 'Guide a marketplace administrator'],
      [T, 'Guide a tailor'],
    ]) {
      global.fetch = async (url, options) => {
        assert.ok(url.endsWith('/chat/completions'));
        const payload = JSON.parse(options.body);
        assert.ok(payload.messages[0].content.includes(context));
        assert.equal(payload.stream, true);
        const bytes = new TextEncoder().encode(
          'data: {"choices":[{"delta":{"content":"नमस्ते"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"!"}}]}\n\ndata: [DONE]\n',
        );
        return new Response(
          new ReadableStream({
            start(stream) {
              for (let i = 0; i < bytes.length; i += 4) stream.enqueue(bytes.slice(i, i + 4));
              stream.close();
            },
          }),
        );
      };
      const res = await api
        .post('/ai/chat/stream')
        .set('Authorization', 'Bearer ' + token)
        .send(prompt);
      assert.deepEqual(
        res.text
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line)),
        [{ text: 'नमस्ते' }, { text: '!' }, { done: true }],
      );
      count++;
    }
    global.fetch = async () => new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n');
    const interrupted = await api
      .post('/ai/chat/stream')
      .set('Authorization', 'Bearer ' + C)
      .send(prompt);
    assert.ok(interrupted.text.includes('"error":true'));
    count++;
    global.fetch = async () => Response.json({ choices: [{ message: { content: 'legacy' } }] });
    assert.equal((await call('post', 'ai/chat', C, prompt)).answer, 'legacy');
    const guidance = {
      audience: 'MEN',
      garment: 'SHIRT',
      sample: 'UNSET',
      fit: 'Custom',
      saved: false,
      missing: ['waist'],
    };
    await call('post', 'ai/fit-advice', T, guidance, 403);
    await call('post', 'ai/fit-advice', C, { ...guidance, missing: ['unknown'] }, 400);
    for (const response of ['waist', 'waist 82cm', 'PROFILE']) {
      global.fetch = async () => Response.json({ choices: [{ message: { content: response } }] });
      assert.deepEqual(await call('post', 'ai/fit-advice', C, guidance), {
        suggestion: response === 'waist' ? 'waist' : 'CHECK',
      });
    }
  } finally {
    global.fetch = realChat;
  }
  console.log('Assistant guards, role context, split UTF-8, interruption and legacy endpoint passed');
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
  assert.equal(
    await db.pushJob.count({ where: { notification: { userId: c.user.id, type: 'WELCOME' } } }),
    1,
  );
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
  await call('patch', shop, T, {
    categories: ['Shirts', 'shirts', 'Custom stitch'],
    specialization: ' Formal, Bridal Wear, formal ',
  });
  const savedShop = await call('get', shop);
  assert.deepEqual(savedShop.categories, ['shirts', 'Custom stitch']);
  assert.equal(savedShop.specialization, 'formal, Bridal Wear');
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
  await call('get', 'notifications/item/' + first, T, null, 404);
  assert.equal((await call('get', 'notifications/item/' + first, C)).id, first);
  assert.ok((await call('get', 'notifications/unread', C)).count > 0);
  await call('patch', 'notifications/' + first + '/read', T, null, 404);
  await call('patch', 'notifications/' + first + '/read', C);
  await call('patch', 'notifications/read-all', C);
  assert.equal((await call('get', 'notifications/unread', C)).count, 0);
  assert.ok((await call('get', 'notifications', C)).every((n) => n.readAt));
  const audiences = ['WOMEN', 'MEN', 'TEENAGERS', 'CHILDREN'];
  await call('patch', shop, T, { audiences });
  const deliveryDetails = {
    fullName: 'Test Person',
    phone: '9999999999',
    addressLine1: 'Test address',
    city: 'Mumbai',
    state: 'MH',
    postalCode: '400001',
  };
  for (const audience of audiences) {
    const styles = await call('get', 'styles?audience=' + audience);
    assert.ok(styles.length >= 6 && styles.every((s) => s.audience === audience));
    const style = styles[0],
      dimensions = Object.fromEntries(style.measurementFields.map((f) => [f.key, 35]));
    const own = await call('post', 'measurements', C, {
      name: audience,
      garmentType: style.garmentType,
      measurements: dimensions,
      audience,
    });
    assert.equal(own.audience, audience);
    const item = {
      garmentType: style.name,
      measurements: dimensions,
      measurementProfileId: own.id,
      quantity: 1,
      audience,
      garmentColor: 'Blue',
      fabric: 'Linen',
      sizeLabel: 'Custom',
      designType: 'Classic',
    };
    const response = await call('post', 'orders', C, { tailorId, deliveryDetails, items: [item] });
    const snapshot = (await call('get', 'orders/' + response.id, T)).items[0];
    assert.equal(snapshot.audience, audience);
    assert.equal(snapshot.garmentColor, 'Blue');
    const route = 'admin/categories/' + style.id;
    await call('patch', route, A, { active: false });
    assert.ok(!(await call('get', 'styles?audience=' + audience)).some((x) => x.id === style.id));
    await call('post', 'orders', C, { tailorId, deliveryDetails, items: [item] }, 400);
    await call('patch', route, A, { active: true });
    if (audience === 'MEN') {
      await require('./dispatch.cjs')({
        call,
        A,
        C,
        T,
        deliveryDetails,
        item,
        tailorId,
        nonce,
        quote,
        status,
        captured,
      });
      const bundle = await call('post', 'orders', C, {
        tailorId,
        deliveryDetails,
        items: Array(10).fill(item),
      });
      await quote(bundle.id);
      await captured(bundle.id, 1000);
      const multi = await call('get', 'orders/' + bundle.id + '/invoice', C);
      if (process.env.DH_MULTI) fs.writeFileSync(process.env.DH_MULTI, Buffer.from(multi.pdf, 'base64'));
    }
  }
  console.log('Four audience orders and service controls passed');
  // Exercise the real queue and DB leases without contacting Expo.
  const worker = app.get(R('./dist/notifications/delivery').DeliveryWorker);
  await db.pushJob.updateMany({ data: { pushHandled: true } });
  await call('post', 'notifications/push', C, { token: 'ExpoPushToken[isolated]' });
  const path = 'notifications/push/test';
  await call('post', path, C, null, 400);
  process.env.EXPO_PUSH_ENABLED = 'true';
  await call('post', path, T, null, 400);
  const row = await call('post', path, C, { userId: t.user.id });
  await call('post', path, C, null, 429);
  const pushStatus = async () => (await call('get', 'notifications/push', C)).lastTest.status;
  assert.equal(await pushStatus(), 'queued');
  assert.equal((await call('get', 'notifications/push', T)).lastTest, null);
  const real = global.fetch;
  let sends = 0;
  global.fetch = async (url, options) => {
    sends++;
    if (sends === 1) return new Response('', { status: 503 });
    if (sends === 2) {
      assert.equal(JSON.parse(options.body)[0].data.notificationId, row.id);
      return Response.json({ data: [{ status: 'ok', id: 'local-ticket' }] });
    }
    assert.ok(url.endsWith('/getReceipts'));
    return Response.json({ data: { 'local-ticket': { status: 'ok' } } });
  };
  const lookup = () => db.pushJob.findFirstOrThrow({ where: { notificationId: row.id } });
  const due = () => db.pushJob.updateMany({ where: { notificationId: row.id }, data: { pushNext: null } });
  try {
    await worker.send();
    assert.equal((await lookup()).pushHandled, false);
    assert.equal(await pushStatus(), 'retrying');
    await worker.send();
    assert.equal(sends, 1);
    await due();
    await worker.send();
    assert.equal((await lookup()).pushTicket, 'local-ticket');
    assert.equal(await pushStatus(), 'receipt_pending');
    await due();
    await worker.send();
    assert.equal((await lookup()).pushHandled, true);
    assert.equal(await pushStatus(), 'accepted');
    assert.equal((await lookup()).pushError, null);
    assert.equal(sends, 3);
    const invalid = await db.notification.create({
      data: { userId: c.user.id, type: 'ORDER_READY', title: 'Private', body: 'Private' },
    });
    global.fetch = async (_, options) => {
      const [payload] = JSON.parse(options.body);
      assert.equal(payload.body, 'An order is ready.');
      assert.equal(payload.channelId, 'default');
      return Response.json({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }] });
    };
    await worker.send();
    assert.equal(await db.pushJob.count({ where: { notificationId: invalid.id } }), 0);
    assert.equal((await call('get', 'notifications/push', C)).enabled, false);
    for (const t of ['one', 'two', 'two'])
      await call('post', 'notifications/push', C, { token: 'ExpoPushToken[' + t + ']' });
    const multi = await db.notification.create({
      data: { userId: c.user.id, type: 'ORDER_READY', title: 'Private', body: 'Secret' },
    });
    global.fetch = async (_, opts) => {
      const packets = JSON.parse(opts.body);
      assert.equal(packets.length, 2);
      assert.ok(
        packets.every((p) => p.data.notificationId === multi.id && !JSON.stringify(p).includes('Secret')),
      );
      return Response.json({ data: packets.map((_, i) => ({ status: 'ok', id: 'receipt' + i })) });
    };
    await worker.send();
    assert.equal(
      await db.pushJob.count({ where: { notificationId: multi.id, pushTicket: { not: null } } }),
      2,
    );
    await call('delete', 'notifications/push', C, { token: 'ExpoPushToken[one]' });
    assert.equal(await db.pushPreference.count({ where: { userId: c.user.id } }), 1);
    await call('post', 'notifications/push', T, { token: 'ExpoPushToken[two]' });
    assert.equal(await db.pushPreference.count({ where: { userId: c.user.id } }), 0);
    assert.equal(await db.pushJob.count({ where: { notificationId: multi.id } }), 0);
    for (const account of [C, T])
      assert.equal(
        (await call('get', 'notifications', account)).filter((n) => n.type === 'WELCOME').length,
        1,
      );
    const adminInbox = await call('get', 'notifications', A);
    for (const t of [
      'ADMIN_NEW_ORDER',
      'ADMIN_CANCELLED',
      'ADMIN_REFUND_FAILED',
      'ADMIN_DELIVERY_FAILED',
      'ADMIN_REGISTRATION',
    ])
      assert.ok(
        adminInbox.some((n) => n.type === t),
        t,
      );
    console.log('Multiple devices, scoped logout, token move, welcome and admin exceptions passed');
    console.log('Expo transport simulation passed with retry, ticket and receipt');
  } finally {
    global.fetch = real;
  }
  await require('./google.cjs')({ call, db, nonce });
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
