/** Explicit local development harness. Never imported by the Cloudflare Worker. */
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { LocalIdentities } from "./local-identities.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { postgresQuizStore, type QuizActor } from "../worker/quiz/store.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import type { QuizMediaBytes } from "../worker/quiz-access/routes.ts";
import { createApi } from "../worker/api.ts";
import { createSimulatedQuizGenerator } from "../worker/quiz-generate.ts";
import {
  combineImageBanks,
  createPixabaySource,
  createSearchLimiter,
  memoryImageBankCache,
} from "../worker/image-bank/source.ts";
import { createWikimediaSource } from "../worker/image-bank/wikimedia.ts";
import { createOpenverseSource } from "../worker/image-bank/openverse.ts";
import { createDemoImageBank } from "./local-image-bank.ts";
import { database, rpc, HOST, OTHER } from "../tests/db/database.ts";
// A second bench can run beside the first one on other ports.
const webPort = Number(process.env.JOUMBLE_LOCAL_WEB_PORT || 15173);
const apiPort = Number(process.env.JOUMBLE_LOCAL_API_PORT || 18788);
const localOrigin = `http://127.0.0.1:${webPort}`;
await mkdir(".local/database", { recursive: true });
const db = await database(".local/database");
const identities = new LocalIdentities(db);
await identities.initialize();
// The demonstration organizer is the administrator; the other test organizer is not.
await db.query("update joumble.organizers set role='admin' where user_id=$1", [
  HOST,
]);
const localEmail = (id: string) =>
  id === HOST
    ? "admin@demo.joumble.local"
    : id === OTHER
      ? "organisateur@demo.joumble.local"
      : `compte-${id.slice(0, 8)}@demo.joumble.local`;
const quizService = new QuizService(postgresQuizStore(db), quizAccessHooks);
await quizService.restart();
async function quizRpc(
  name: string,
  args: Record<string, unknown>,
  actor: QuizActor | null,
) {
  if (!["joumble_quiz_access", "joumble_quiz_media"].includes(name))
    throw new Error("invalid_action");
  if (!actor) throw new Error("unauthenticated");
  return db.transaction(async (tx) => {
    await tx.query("select joumble.quiz_register_identity($1,$2)", [
      actor.id,
      actor.kind,
    ]);
    await tx.query(
      "select set_config('joumble.actor_id',$1,true),set_config('request.jwt.claim.sub',$1,true)",
      [actor.id],
    );
    await tx.exec("set local role authenticated");
    const r = await tx.query<{ value: unknown }>(
      `select public.${name}($1,$2::jsonb) as value`,
      [args.p_action, JSON.stringify(args.p_payload)],
    );
    return r.rows[0].value;
  });
}
const listeners = new Map<string, Set<() => void>>();
const app = new Hono();
app.post("/api/v1/local/identity", async (c) => {
  if (c.req.header("Origin") && c.req.header("Origin") !== localOrigin)
    return c.json({ error: "forbidden_origin" }, 403);
  const { role } = await c.req.json();
  const id =
    role === "organizer"
      ? HOST
      : role === "other"
        ? OTHER
        : crypto.randomUUID();
  await db.query(
    "insert into auth.users(id) values($1) on conflict do nothing",
    [id],
  );
  const token = await identities.issue({
    id,
    kind:
      role === "organizer" || role === "other" || role === "applicant"
        ? "organizer"
        : "participant",
  });
  return c.json({ token });
});
app.get("/api/v1/local/events/:key", async (c) => {
  let value: unknown;
  try {
    value = await rpc(db, null, "joumble_projection", {
      p_key: c.req.param("key"),
    });
  } catch {
    return c.json({ error: "not_found" }, 404);
  }
  const sid = (value as { session: { id: string } }).session.id;
  return streamSSE(c, async (stream) => {
    let ended = false;
    const send = () => {
      if (!ended)
        void stream.writeSSE({ event: "changed", data: "{}" }).catch(() => {
          ended = true;
        });
    };
    const set = listeners.get(sid) || new Set();
    set.add(send);
    listeners.set(sid, set);
    stream.onAbort(() => {
      ended = true;
      set.delete(send);
    });
    await stream.writeSSE({ event: "changed", data: "{}" });
    while (!ended) {
      await stream.sleep(15000);
      if (!ended) await stream.writeSSE({ event: "heartbeat", data: "{}" });
    }
  });
});
// The demo bank keeps everything on the machine. ONLINE_IMAGES=1 tries the
// real sources instead (Pixabay only with its key).
const imageCache = memoryImageBankCache();
const imageBank = combineImageBanks(
  process.env.ONLINE_IMAGES === "1"
    ? [
        createOpenverseSource({ cache: imageCache }),
        createWikimediaSource({ cache: imageCache }),
        ...(process.env.PIXABAY_API_KEY
          ? [
              createPixabaySource({
                key: process.env.PIXABAY_API_KEY,
                cache: imageCache,
              }),
            ]
          : []),
      ]
    : [createDemoImageBank()],
);
const api = createApi({
  allowedOrigin: localOrigin,
  config: {
    configured: true,
    mode: "local",
    imageBank: imageBank.providers,
    quizGeneration: true,
  },
  // The bench never calls Claude: a fixed draft runs the whole path.
  generateQuiz: createSimulatedQuizGenerator(),
  verify: async (token) => Boolean(await identities.resolve(token)),
  quiz: {
    service: quizService,
    resolve: (token) => identities.resolve(token),
  },
  quizAccessMedia: {
    allowedOrigin: localOrigin,
    imageBank,
    limitImageSearch: createSearchLimiter(),
    call: async (name, args, token) =>
      quizRpc(name, args, token ? await identities.resolve(token) : null),
    getSnapshot: async (key, token, projection) =>
      quizService.snapshot(
        key,
        token ? await identities.resolve(token) : null,
        projection,
      ),
    readMedia: async (ref) =>
      (
        await db.query<{ value: QuizMediaBytes }>(
          "select joumble.quiz_read_media($1::uuid,$2::integer) as value",
          [ref.id, ref.version],
        )
      ).rows[0].value,
  },
  call: async (name, args, token) => {
    const actor = token ? await identities.resolve(token) : null;
    const user = actor?.id;
    if (token && !user) throw new Error("unauthenticated");
    if (
      user &&
      actor?.kind === "organizer" &&
      ["joumble_profile", "joumble_account_request"].includes(name)
    )
      await db.query("select joumble.note_organizer_contact($1,$2)", [
        user,
        localEmail(user),
      ]);
    const result =
      name === "joumble_quiz_access" || name === "joumble_quiz_media"
        ? await quizRpc(
            name,
            args,
            token ? await identities.resolve(token) : null,
          )
        : await rpc(db, user || null, name, args);
    if (name === "joumble_command" || name === "joumble_submit_proof") {
      const sid =
        (args.p_payload as { sessionId?: string })?.sessionId ||
        (result as { sessionId?: string }).sessionId;
      if (sid) for (const send of listeners.get(sid) || []) send();
    }
    return result;
  },
});
app.route("/", api);
const server = serve({
  fetch: app.fetch,
  hostname: "127.0.0.1",
  port: apiPort,
});
const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--mode", "sandbox"],
  { stdio: "inherit" },
);
let closing = false;
let ticking = false;
let currentQuizTick: Promise<void> | null = null;
const quizTimer = setInterval(() => {
  if (ticking || closing) return;
  ticking = true;
  currentQuizTick = quizService
    .tick()
    .catch(() => {
      console.error(
        "Local quiz scheduler failed; retrying without advancing client timers.",
      );
    })
    .finally(() => {
      ticking = false;
      currentQuizTick = null;
    });
}, 250);
const stop = () => {
  if (closing) return;
  closing = true;
  clearInterval(quizTimer);
  vite.kill("SIGTERM");
  server.close();
  void (async () => {
    await currentQuizTick;
    await quizService.suspend();
  })()
    .finally(() => db.close())
    .finally(() => process.exit());
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
vite.on("exit", stop);
server.on("error", () => {
  console.error("Local server failed to bind; no other process was stopped.");
  process.exitCode = 1;
  stop();
});
console.log(
  `Joumble LOCAL ONLY — ${localOrigin}; data under .local/database; no production access.`,
);
