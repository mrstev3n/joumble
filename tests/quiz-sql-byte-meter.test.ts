import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite, protocol } from "@electric-sql/pglite";
import {
  countBackendFrames,
  instrumentSqlBytes,
} from "../scripts/quiz-sql-byte-meter.ts";

test("SQL byte meter exactly counts raw PostgreSQL frames and real normal queries", async () => {
  const db = new PGlite();
  await db.waitReady;
  const query = "select 'été 🧩'::text as word, null::text as empty, 42 as n";
  const raw = await db.execProtocolRaw(protocol.serialize.query(query));
  assert.ok(raw.byteLength > Buffer.byteLength("été 🧩", "utf8"));
  const frames = countBackendFrames(raw);
  assert.equal(
    Object.values(frames).reduce((bytes, frame) => bytes + frame.bytes, 0),
    raw.byteLength,
  );
  assert.equal(frames.D.count, 1);
  assert.equal(frames.T.count, 1);
  assert.equal(frames.C.count, 1);
  assert.equal(frames.Z.count, 1);
  const meter = instrumentSqlBytes(db);
  try {
    meter.reset();
    await meter.run("calibration", () =>
      db.execProtocolRaw(protocol.serialize.query(query)),
    );
    assert.equal(meter.snapshot().total.backendBytes, raw.byteLength);
    meter.reset();
    const result = await meter.run("normal", () => db.query(query));
    assert.deepEqual(result.rows, [{ word: "été 🧩", empty: null, n: 42 }]);
    const measured = meter.snapshot();
    assert.ok(measured.total.backendBytes >= raw.byteLength);
    assert.equal(measured.total.frames.D.count, 1);
    // PGlite also describes a normal query before executing it; that real
    // protocol overhead must remain counted rather than forced to one frame.
    assert.ok(measured.total.frames.T.count >= 1);
    assert.equal(measured.total.frames.C.count, 1);
    assert.ok(measured.total.frames.Z.count >= 1);
    assert.equal(measured.total.errorFrames, 0);
    assert.equal(
      measured.categories.normal.backendBytes,
      measured.total.backendBytes,
    );
    assert.equal(measured.billingEquivalent, false);
  } finally {
    meter.detach();
    await db.close();
  }
});

test("SQL byte meter preserves parameter parsing, JSON, multirows and transaction rollback errors", async () => {
  const db = new PGlite();
  await db.exec("create table meter_proof(id integer primary key,value jsonb)");
  const meter = instrumentSqlBytes(db);
  try {
    const value = { word: "l’été", escaped: 'a"b\\c', choices: [null, "é"] };
    await meter.run("write", () =>
      db.query("insert into meter_proof values($1,$2::jsonb)", [
        1,
        JSON.stringify(value),
      ]),
    );
    assert.deepEqual(
      (await db.query("select value from meter_proof where id=$1", [1])).rows,
      [{ value }],
    );
    assert.equal(
      (await db.query("select n from generate_series(1,3) as t(n)")).rows
        .length,
      3,
    );
    await assert.rejects(
      meter.run("failure", () =>
        db.transaction(async (tx) => {
          await tx.query("insert into meter_proof values(2,'{}')");
          await tx.query("select 1/0");
        }),
      ),
      /division by zero/,
    );
    assert.deepEqual(
      (await db.query("select id from meter_proof order by id")).rows,
      [{ id: 1 }],
    );
    const metrics = meter.snapshot();
    assert.equal(metrics.categories.failure.errorFrames, 1);
    assert.ok(metrics.categories.failure.frames.E.bytes > 0);
    assert.ok(metrics.total.backendBytes > 0);
    assert.ok(metrics.total.frontendBytes > 0);
    assert.ok(metrics.total.frames.D.count >= 5);
    assert.ok(metrics.total.statements >= 6);
    assert.equal(
      Object.values(metrics.total.frames).reduce(
        (sum, frame) => sum + frame.bytes,
        0,
      ),
      metrics.total.backendBytes,
    );
    assert.ok(!JSON.stringify(metrics).includes("l’été"));
    assert.ok(!JSON.stringify(metrics).includes("meter_proof"));
  } finally {
    meter.detach();
    await db.close();
  }
});

test("SQL byte meter rejects malformed or incomplete backend buffers", () => {
  assert.throws(
    () => countBackendFrames(new Uint8Array([68, 0, 0])),
    /unframed/,
  );
  assert.throws(
    () => countBackendFrames(new Uint8Array([68, 0, 0, 0, 100])),
    /invalid_backend/,
  );
});
