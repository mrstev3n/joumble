import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { transpileModule, ModuleKind, ScriptTarget } from "typescript";
class Storage {
  values = new Map<string, string>();
  getItem(k: string) {
    return this.values.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.values.set(k, v);
  }
  removeItem(k: string) {
    this.values.delete(k);
  }
  clear() {
    this.values.clear();
  }
}
async function client(
  mode = "neon",
  configured = false,
  authFetch?: typeof fetch,
) {
  const local = new Storage(),
    session = new Storage();
  Object.defineProperty(globalThis, "localStorage", {
    value: local,
    configurable: true,
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    value: session,
    configurable: true,
  });
  const source = await readFile(
    new URL("../src/lib/client.ts", import.meta.url),
    "utf8",
  );
  await mkdir(".local/test-client", { recursive: true });
  const file = resolve(".local/test-client/" + crypto.randomUUID() + ".mjs");
  await writeFile(
    file,
    transpileModule(source, {
      compilerOptions: {
        module: ModuleKind.ESNext,
        target: ScriptTarget.ES2022,
      },
    }).outputText,
  );
  const config = {
    configured,
    mode,
    environment: "staging",
    supabaseUrl: "https://auth.example.test",
    publishableKey: "sb_publishable_fixture",
  };
  globalThis.fetch = async (input, init) =>
    String(input).endsWith("/api/v1/config")
      ? Response.json(config)
      : authFetch
        ? authFetch(input, init)
        : Response.json({});
  const module = (await import(
    pathToFileURL(file).href
  )) as typeof import("../src/lib/client.ts");
  await module.initialize();
  return { module, local, session };
}
const technical = (id: string) =>
  "jg." +
  Buffer.from(
    JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 1000 }),
  ).toString("base64url") +
  ".signature";
test("Concurrent route joins create one identity, including delayed responses; transport failure preserves valid identity", async () => {
  const { module, local } = await client();
  let calls = 0;
  let finish: (r: Response) => void = () => {};
  globalThis.fetch = async () => {
    calls++;
    return new Promise<Response>((resolve) => {
      finish = resolve;
    });
  };
  const first = module.ensureParticipant(undefined, "ROUTEAAA"),
    second = module.ensureParticipant(undefined, "ROUTEBBB");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  const identity = technical("shared");
  finish(Response.json({ token: identity }));
  await Promise.all([first, second]);
  assert.equal(local.getItem("joumble_guest_staging"), identity);
  await module.ensureParticipant(undefined, "ROUTEBBB");
  assert.equal(calls, 1);
  globalThis.fetch = async () => {
    throw new TypeError("network disconnected");
  };
  await assert.rejects(
    module.api("/sessions/example", {}, "participant"),
    /network disconnected/,
  );
  assert.equal(local.getItem("joumble_guest_staging"), identity);
});
test("Failed identity creation can retry, and only a verified local 401 permits replacement on explicit Join", async () => {
  const { module, session, local } = await client("local");
  session.setItem("joumble_participant", "expired");
  let creates = 0;
  globalThis.fetch = async (input) =>
    String(input).endsWith("/profile")
      ? Response.json({ error: "unauthenticated" }, { status: 401 })
      : Response.json({ token: "new-" + ++creates });
  await Promise.all([module.ensureParticipant(), module.ensureParticipant()]);
  assert.equal(creates, 1);
  assert.equal(local.getItem("joumble_participant"), "new-1");
  globalThis.fetch = async () =>
    Response.json({ error: "forbidden" }, { status: 403 });
  await assert.rejects(
    module.ensureParticipant(),
    (e: unknown) => e instanceof module.ApiError && e.status === 403,
  );
  assert.equal(local.getItem("joumble_participant"), "new-1");
  globalThis.fetch = async () => {
    throw new TypeError("network disconnected");
  };
  await assert.rejects(module.ensureParticipant(), /network disconnected/);
  assert.equal(local.getItem("joumble_participant"), "new-1");
  session.clear();
  assert.equal(await module.token("participant"), "new-1");
  await assert.rejects(module.ensureParticipant(), /network disconnected/);
  local.clear();
  globalThis.fetch = async () => Response.json({ token: "recovered" });
  await module.ensureParticipant();
  assert.equal(local.getItem("joumble_participant"), "recovered");
});

test("Organizer logout revokes only this browser session and preserves participant identity", async () => {
  const requests: string[] = [];
  const id = crypto.randomUUID();
  const { module, local } = await client("neon", true, async (input) => {
    requests.push(String(input));
    if (String(input).includes("/auth/v1/user"))
      return Response.json({
        id,
        aud: "authenticated",
        email: "fixture@example.test",
        app_metadata: {},
        user_metadata: {},
        created_at: new Date().toISOString(),
      });
    return Response.json({});
  });
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const access =
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({
      sub: id,
      role: "authenticated",
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
    }) +
    ".c2lnbmF0dXJl";
  const result = await module.supabase()!.auth.setSession({
    access_token: access,
    refresh_token: "fixture-refresh-token",
  });
  assert.equal(result.error, null);
  local.setItem("joumble_guest_staging", "participant-retained");
  await module.logout();
  assert.ok(requests.some((url) => url.includes("/logout?scope=local")));
  assert.ok(!requests.some((url) => url.includes("scope=global")));
  assert.equal(local.getItem("joumble_guest_staging"), "participant-retained");
  assert.equal(await module.token("organizer"), null);
});
