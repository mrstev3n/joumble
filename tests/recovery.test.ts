import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverSnapshots } from "../src/lib/recovery.ts";
const settle = () => new Promise<void>((resolve) => queueMicrotask(resolve));
test("Degraded snapshots: sequential, hidden/offline pause, recovery after failure, cleanup stops rescheduling", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["setTimeout"] });
  let allowed = true,
    calls = 0,
    release: () => void = () => {};
  const recovery = recoverSnapshots(
    async () => {
      calls++;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    () => allowed,
  );
  ctx.mock.timers.tick(11999);
  assert.equal(calls, 0);
  ctx.mock.timers.tick(1);
  assert.equal(calls, 1);
  ctx.mock.timers.tick(36000);
  assert.equal(calls, 1);
  release();
  await settle();
  allowed = false;
  ctx.mock.timers.tick(12000);
  await settle();
  assert.equal(calls, 1);
  allowed = true;
  recovery.wake();
  assert.equal(calls, 2);
  recovery.wake();
  recovery.wake();
  ctx.mock.timers.tick(36000);
  assert.equal(calls, 2);
  recovery.stop();
  release();
  await settle();
  ctx.mock.timers.tick(60000);
  assert.equal(calls, 2);
  let failures = 0;
  const retry = recoverSnapshots(
    async () => {
      failures++;
      throw Error("network");
    },
    () => true,
  );
  ctx.mock.timers.tick(12000);
  await settle();
  ctx.mock.timers.tick(12000);
  await settle();
  assert.equal(failures, 2);
  retry.stop();
  ctx.mock.timers.tick(60000);
  assert.equal(failures, 2);
});
