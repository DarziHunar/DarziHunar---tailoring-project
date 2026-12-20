const assert = require('node:assert/strict');
module.exports = async function ({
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
}) {
  const endpoint = 'dispatch/';
  const post = (path, token, data, code) => call('post', endpoint + path, token, data, code);
  const patch = (path, token, data, code) => call('patch', endpoint + path, token, data, code);
  const get = (path, token, code) => call('get', endpoint + path, token, null, code);
  const address = { shopAddress: 'Sample shop, Pune', shopPhone: '9888888888' };
  await get('shops', C, 403);
  await get('shops', T, 403);
  const shops = await get('shops', A);
  assert.ok(shops.some((s) => s.id === tailorId && s.latitude === 19 && s.longitude === 73));
  await get('board', C, 403);
  await get('mine', T, 403);
  const signup = async (n) =>
    call('post', 'auth/signup', null, {
      fullName: 'Courier ' + n,
      email: 'agent' + n + nonce + '@example.org',
      password: nonce,
      phoneNumber: '988888888' + n,
    });
  const fresh = await signup(1),
    other = await signup(2);
  const partnerId = fresh.user.id,
    P = 'approve/' + partnerId;
  await post(P, A, {}, 409);
  await post('apply', fresh.accessToken, {});
  await post(P, C, {}, 403);
  await post(P, A, {});
  await get('mine', fresh.accessToken, 401);
  await call('patch', 'admin/users/' + partnerId + '/role', A, { role: 'CUSTOMER' }, 403);
  const D = (await call('post', 'auth/login', null, { email: fresh.user.email, password: nonce }))
    .accessToken;
  await get('board', D, 403);
  await get('shops', D, 403);
  await call('get', 'orders', D, null, 403);
  const schedule = {
    pickup: '2090-01-11/AM',
    drop: '2090-01-15/PM',
    priority: 'STANDARD',
    instructions: 'Please call first',
  };
  const order = (plan, code) =>
    call('post', 'orders', C, { tailorId, deliveryDetails, items: [item], schedule: plan }, code);
  await order({ ...schedule, drop: '2090-01-10/AM' }, 400);
  await order({ ...schedule, pickup: '2090-02-31/AM' }, 400);
  await order({ ...schedule, pickup: '2020-01-01/AM' }, 400);
  const { id } = await order(schedule),
    path = 'schedule/' + id;
  await call('patch', 'orders/' + id + '/quote', T, { amount: 1000 }, 409);
  await patch(path, other.accessToken, { action: 'CONFIRM' }, 403);
  await patch(path, T, { action: 'DECLINE' }, 400);
  await patch(path, T, { action: 'DECLINE', reason: 'Closed this week' });
  await patch(path, T, { action: 'PROPOSE', ...address, pickup: schedule.pickup, drop: '2090-01-16/EVE' });
  await patch(path, C, { action: 'CONFIRM' });
  await patch(path, C, { action: 'CONFIRM' }, 409);
  await quote(id);
  const jobs = async () => (await get('board', A)).jobs.filter((j) => j.orderId === id);
  const rows = await jobs();
  assert.equal(rows.length, 2);
  const pickup = rows.find((j) => j.leg === 'PICKUP'),
    drop = rows.find((j) => j.leg === 'DROP');
  assert.equal(drop.day, '2090-01-16');
  const assign = (j, code) => patch('jobs/' + j.id + '/assign', A, { partnerId }, code);
  const stage = (j, stage, reason, code) => patch('jobs/' + j.id + '/stage', D, { stage, reason }, code);
  await assign(pickup, 409);
  await captured(id, 1000);
  await assign(pickup, 409);
  await patch('availability', D, { available: true });
  await assign(drop, 409);
  await assign(pickup);
  await assign(pickup, 409);
  await patch('jobs/' + pickup.id + '/stage', other.accessToken, { stage: 'ACCEPTED' }, 403);
  await call('get', 'orders/' + id, D, null, 403);
  await call('patch', 'orders/' + id + '/status', T, { status: 'IN_PROGRESS' }, 409);
  assert.equal((await get('mine', D)).jobs[0].from, undefined);
  await stage(pickup, 'DELIVERED', undefined, 409);
  await stage(pickup, 'CANCELLED', 'Cannot collect today');
  const retry = (leg, time, code) => post('orders/' + id + '/jobs', A, { leg, time }, code);
  await retry('PICKUP', '2090-01-17/PM', 409);
  const replacement = await retry('PICKUP', '2090-01-12/AM');
  await retry('PICKUP', '2090-01-12/AM', 409);
  const deliver = async (j, from) => {
    await assign(j);
    const track = 'jobs/' + j.id + '/tracking',
      pos = 'jobs/' + j.id + '/position';
    const sample = { latitude: 19, longitude: 73, accuracy: 12, measuredAt: Date.now() };
    await patch(pos, D, sample, 409);
    await stage(j, 'ACCEPTED');
    await get(track, other.accessToken, 404);
    await get(track, T, 404);
    await patch(pos, C, sample, 403);
    await patch(pos, D, { ...sample, latitude: 91 }, 400);
    await patch(pos, D, { ...sample, measuredAt: 1 }, 400);
    assert.equal((await get('jobs/' + j.id + '/sharing', D)).active, true);
    await get('jobs/' + j.id + '/sharing', C, 403);
    const cursor = (await get(track, C)).version;
    const waiting = get(track + '?after=' + cursor, C);
    await new Promise((done) => setTimeout(done, 80));
    await patch(pos, D, sample);
    assert.equal((await waiting).position.latitude, 19);
    assert.equal((await get(track, A)).position.longitude, 73);
    await patch(pos, D, sample, 400);
    const info = (await get('mine', D)).jobs.find((row) => row.id === j.id);
    assert.equal(info.from.phone, from);
    assert.equal(info.instructions, schedule.instructions);
    await stage(j, 'PICKED_UP');
    await stage(j, 'IN_TRANSIT');
    await stage(j, 'DELIVERED');
    assert.equal((await get(track, C)).position, null);
    assert.equal((await get('jobs/' + j.id + '/sharing', D)).active, false);
    await patch(pos, D, { ...sample, measuredAt: Date.now() }, 409);
    await stage(j, 'DELIVERED', undefined, 409);
    assert.ok((await get('mine', D)).jobs.every((j) => !j.from && !j.to));
  };
  await deliver(replacement, deliveryDetails.phone);
  await status(id, T, 'IN_PROGRESS');
  await status(id, T, 'READY');
  await call('patch', 'orders/' + id + '/status', C, { status: 'COMPLETED' }, 409);
  await assign(drop);
  await stage(drop, 'ACCEPTED');
  await stage(drop, 'FAILED', undefined, 400);
  await stage(drop, 'FAILED', 'Cannot reach customer');
  const final = await retry('DROP', '2090-01-16/EVE');
  await deliver(final, address.shopPhone);
  assert.equal((await call('get', 'orders/' + id, C)).status, 'READY');
  await status(id, C, 'COMPLETED');
  const ret = await retry('RETURN', '2090-01-18/AM');
  await deliver(ret, deliveryDetails.phone);
  const single = await order({ priority: 'URGENT', drop: schedule.drop });
  await patch('schedule/' + single.id, T, { action: 'CONFIRM', ...address });
  await status(single.id, C, 'CANCELLED', 'Change of plan');
  const cancelled = await call('get', 'orders/' + single.id, C);
  assert.equal(cancelled.deliveryJobs.length, 1);
  assert.equal(cancelled.deliveryJobs[0].stage, 'CANCELLED');
  assert.ok((await call('get', 'notifications', C)).some((n) => n.type === 'DELIVERY_DELIVERED'));
  console.log(
    'Shop locations, permissions, negotiation, assignment, payment gates, both legs, failure, cancellation, privacy and return passed',
  );
};
