import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { runtimeSnapshot } from "./quiz-runtime-fixture.ts";

test(
  "actual local Worker/DO runtime preserves the 101 upgrade, protocol and notification socket",
  { timeout: 30000 },
  async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const snapshot = runtimeSnapshot();
    snapshot.session.id = id;
    const source = `
import {DurableObject} from 'cloudflare:workers';
import {QuizLiveHub} from './worker/quiz/live.ts';
import {createNeonBackend} from './worker/neon.ts';
import {createApi} from './worker/api.ts';
const snapshot=${JSON.stringify(snapshot)};
export class TestLive extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.hub=new QuizLiveHub(ctx,async()=>snapshot);}
 snapshot(){return snapshot;}
 notify(){this.hub.notify({kind:'phase',sessionId:snapshot.session.id,revision:11,phaseRevision:4,phase:'reveal'});}
 fetch(request){return this.hub.upgrade(request);}
 webSocketMessage(socket,message){this.hub.message(socket,message);}
 webSocketClose(socket,code){this.hub.close(socket,code);}
}
export default {async fetch(request,env){
 if(new URL(request.url).pathname==='/_test/notify'){await env.QUIZ_SCHEDULER.getByName(snapshot.session.id).notify();return new Response('notified');}
 return createApi(createNeonBackend({...env,
 NEON_DATABASE_URL:'postgresql://unused.invalid/never-contacted',
 NEON_REALTIME_URL:'wss://unused.invalid',NEON_REALTIME_SECRET:'test-only',
 SUPABASE_URL:'https://unused.invalid',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',
 GUEST_SIGNING_SECRET:'test-only-'+ 'x'.repeat(48),ENVIRONMENT:'test',
 BLOCKED_ORGANIZER_EMAIL_SHA256:'a'.repeat(64),
 QUIZ_RUNTIME_ENABLED:'true',QUIZ_READ_OPTIMIZED_ENABLED:'true'
},true)).fetch(request);}};`;
    const compiled = await build({
      stdin: {
        contents: source,
        resolveDir: process.cwd(),
        sourcefile: "quiz-live-test-worker.ts",
      },
      bundle: true,
      write: false,
      format: "esm",
      platform: "browser",
      target: "es2022",
      external: ["cloudflare:workers", "node:*"],
      conditions: ["workerd", "browser", "import"],
      logLevel: "silent",
    });
    const runtime = new Miniflare(
      convertV4MiniflareOptions({
        script: compiled.outputFiles[0].text,
        modules: true,
        compatibilityDate: "2026-10-29",
        compatibilityFlags: ["nodejs_compat"],
        port: 0,
        durableObjects: {
          QUIZ_SCHEDULER: { className: "TestLive", useSQLite: true },
        },
      }),
    );
    try {
      const path = "http://localhost/api/v1/quiz/live/" + id;
      const issued = await runtime.dispatchFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projection: true }),
      });
      assert.equal(issued.status, 200);
      const { ticket } = (await issued.json()) as { ticket: string };
      const response = await runtime.dispatchFetch(path, {
        headers: {
          Upgrade: "websocket",
          Origin: "http://localhost",
          "Sec-WebSocket-Protocol": "joumble-quiz-v1, ticket." + ticket,
        },
      });
      assert.equal(response.status, 101);
      assert.equal(
        response.headers.get("Sec-WebSocket-Protocol"),
        "joumble-quiz-v1",
      );
      const socket = response.webSocket!;
      assert.ok(socket);
      const nextMessage = () =>
        new Promise<string>((resolve, reject) => {
          const timeout = setTimeout(
            () => reject(new Error("local socket message timeout")),
            3000,
          );
          socket.addEventListener(
            "message",
            (event) => {
              clearTimeout(timeout);
              resolve(String(event.data));
            },
            { once: true },
          );
        });
      const ready = nextMessage();
      socket.accept();
      assert.equal(JSON.parse(await ready).type, "ready");
      const pong = nextMessage();
      socket.send("ping");
      assert.equal(await pong, "pong");
      const invalidated = nextMessage();
      assert.equal(
        (
          await runtime.dispatchFetch("http://localhost/_test/notify", {
            method: "POST",
          })
        ).status,
        200,
      );
      assert.deepEqual(JSON.parse(await invalidated), {
        type: "invalidate",
        revision: 11,
        phaseRevision: 4,
      });
      const closed = new Promise<number>((resolve) =>
        socket.addEventListener("close", (event) => resolve(event.code), {
          once: true,
        }),
      );
      socket.send(
        JSON.stringify({
          action: "answer",
          choiceId: "cannot-write-over-socket",
        }),
      );
      assert.equal(await closed, 1008);
    } finally {
      await runtime.dispose();
    }
  },
);
