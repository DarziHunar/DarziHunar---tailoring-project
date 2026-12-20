// Runs only inside marketplace.cjs's isolated PostGIS fixture.
const assert = require('node:assert/strict');
module.exports = async function google({ call, db, nonce }) {
  const { CognitoJwtVerifier } = require('aws-jwt-verify');
  const original = CognitoJwtVerifier.create;
  const saved = { ...process.env };
  process.env.COGNITO_USER_POOL_ID = 'fixture';
  process.env.COGNITO_APP_CLIENT_ID = 'fixture-client';
  const idToken = 'local-identity-fixture-' + nonce;
  let claims;
  try {
    CognitoJwtVerifier.create = (options) => {
      assert.equal(options.tokenUse, 'id');
      assert.equal(options.clientId, 'fixture-client');
      assert.equal(options.userPoolId, 'fixture');
      return {
        verify: async (token) => {
          if (token !== idToken) throw Error('invalid');
          return claims;
        },
      };
    };
    const send = (fields, status, path = 'auth/cognito') =>
      call('post', path, null, { idToken, ...fields }, status);
    await send({ intent: 'REGISTER', role: 'ADMIN' }, 400);
    await send({ intent: 'REGISTER' }, 400);
    await send({ intent: 'LOGIN', idToken: idToken + 'bad' }, 401);
    for (const role of ['CUSTOMER', 'TAILOR']) {
      const email = 'google-' + role.toLowerCase() + nonce + '@example.org';
      claims = { sub: 'sub-' + role + nonce, email, name: 'Verified', email_verified: false };
      await send({ intent: 'LOGIN' }, 401);
      claims.email_verified = true;
      await send({ intent: 'LOGIN' }, 409);
      const preview = await send({ role }, 201, 'auth/cognito/preview');
      assert.deepEqual(preview, { email, fullName: 'Verified' });
      assert.equal(await db.user.count({ where: { email } }), 0);
      const fields = {
        intent: 'REGISTER',
        role,
        fullName: 'Ignored',
        phoneNumber: role === 'CUSTOMER' ? '+919876543211' : '+919876543212',
      };
      if (role === 'TAILOR') {
        await send(fields, 400);
        Object.assign(fields, {
          shopName: 'Cut & Sew',
          experience: 0,
          specialization: 'Formal',
          audiences: ['MEN', 'WOMEN'],
          categories: ['Custom', 'Shirts'],
        });
        await db.$executeRawUnsafe(
          `ALTER TABLE "Tailor" ADD CONSTRAINT fail_fixture CHECK ("shopName" <> 'Cut & Sew')`,
        );
        try {
          await send(fields, 500);
          assert.equal(await db.user.count({ where: { email } }), 0);
        } finally {
          await db.$executeRawUnsafe('ALTER TABLE "Tailor" DROP CONSTRAINT fail_fixture');
        }
      }
      const created = await send(fields);
      assert.equal(created.user.fullName, 'Verified');
      assert.equal(created.user.role, role);
      assert.equal(created.user.email, email);
      assert.ok(created.accessToken);
      const other = role === 'TAILOR' ? 'CUSTOMER' : 'TAILOR';
      await send({ ...fields, role: other }, 409);
      await send({ role: other }, 409, 'auth/cognito/preview');
      await send(fields, 409);
      const login = await send({ intent: 'LOGIN' });
      assert.equal(login.user.role, role);
      assert.equal(login.user.id, created.user.id);
      const restored = await call('get', 'users/' + created.user.id, login.accessToken);
      assert.equal(restored.role, role);
      assert.equal(await db.notification.count({ where: { userId: created.user.id, type: 'WELCOME' } }), 1);
      const row = await db.tailor.findUnique({ where: { userId: created.user.id } });
      if (role === 'CUSTOMER') assert.equal(row, null);
      else {
        assert.equal(row.shopName, 'Cut & Sew');
        assert.equal(row.experienceYears, 0);
        assert.equal(row.specialization, 'Formal');
        assert.deepEqual(row.audiences, ['MEN', 'WOMEN']);
        assert.deepEqual(row.categories, ['Custom', 'Shirts']);
      }
    }
    console.log(
      'Simulated Cognito verification, registration, role conflicts, profile rollback, JWT and restored roles passed',
    );
  } finally {
    CognitoJwtVerifier.create = original;
    for (const k of ['COGNITO_APP_CLIENT_ID', 'COGNITO_USER_POOL_ID'])
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  }
};
