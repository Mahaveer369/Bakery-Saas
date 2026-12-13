import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAuthorizedKeepaliveRequest,
  KeepaliveThrottle,
  type KeepaliveResult,
} from './keepalive.ts';

test('isAuthorizedKeepaliveRequest allows requests when CRON_SECRET is unset', () => {
  assert.equal(isAuthorizedKeepaliveRequest({}), true);
  assert.equal(isAuthorizedKeepaliveRequest({ cronSecret: '   ' }), true);
});

test('isAuthorizedKeepaliveRequest enforces Bearer or x-cron-secret when CRON_SECRET is configured', () => {
  const secret = 'super-secret-cron-token-99';

  assert.equal(
    isAuthorizedKeepaliveRequest({
      cronSecret: secret,
      authorizationHeader: `Bearer ${secret}`,
    }),
    true
  );

  assert.equal(
    isAuthorizedKeepaliveRequest({
      cronSecret: secret,
      cronSecretHeader: secret,
    }),
    true
  );

  assert.equal(
    isAuthorizedKeepaliveRequest({
      cronSecret: secret,
      authorizationHeader: 'Bearer wrong-token',
    }),
    false
  );

  assert.equal(
    isAuthorizedKeepaliveRequest({
      cronSecret: secret,
    }),
    false
  );
});

test('KeepaliveThrottle coalesces bursts within cooldown window and refreshes after cooldown', async () => {
  const throttle = new KeepaliveThrottle(10_000);
  let calls = 0;

  const mockPing = async (): Promise<KeepaliveResult> => {
    calls += 1;
    return {
      ok: true,
      database: 'postgres',
      latencyMs: 12,
      catalogVersion: 3,
      timestamp: '2026-12-13T04:00:00.000Z',
    };
  };

  const first = await throttle.run(mockPing, { nowMs: 1_000 });
  assert.equal(calls, 1);
  assert.equal(first.cached, false);

  const second = await throttle.run(mockPing, { nowMs: 5_000 });
  assert.equal(calls, 1);
  assert.equal(second.cached, true);

  const third = await throttle.run(mockPing, { nowMs: 12_000 });
  assert.equal(calls, 2);
  assert.equal(third.cached, false);
});
