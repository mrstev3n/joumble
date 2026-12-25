import { createClaudeQuizGenerator } from "./quiz-generate.ts";
import { participantParticipationActions } from "../shared/participation.ts";
import { QuizService } from "./quiz/service.ts";
import { neonQuizStore } from "./quiz/neon-store.ts";
import { quizAccessHooks } from "./quiz-access/hooks.ts";
import type { QuizMediaBytes } from "./quiz-access/routes.ts";
import { neon } from "@neondatabase/serverless";
import { createRealtime, rawSql } from "@neon/realtime/server";
import { createClient } from "@supabase/supabase-js";
import type { Backend } from "./api.ts";
import { createMailer, type MailEnv } from "./mail.ts";
import {
  cloudflareImageBankCache,
  combineImageBanks,
  createPixabaySource,
  createSearchLimiter,
} from "./image-bank/source.ts";
import { createWikimediaSource } from "./image-bank/wikimedia.ts";
import { createOpenverseSource } from "./image-bank/openverse.ts";
import { accountMail } from "../shared/account-mail.ts";
import type { Snapshot } from "../shared/contracts.ts";
import {
  quizCanManageAdmissions,
  type QuizCommandResult,
  type QuizSnapshot,
} from "../shared/quiz.ts";
import type { QuizActor } from "./quiz/store.ts";
import {
  issueQuizLiveTicket,
  verifyQuizLiveTicket,
  QUIZ_LIVE_CONTEXT_HEADER,
  QUIZ_LIVE_PROTOCOL,
} from "./quiz/live.ts";
import {
  digest,
  issueGuest,
  uuid,
  verifyGuest,
  type Actor,
  verifiedOrganizer,
  parseOrganizerSecurityPolicy,
  type OrganizerSecurityPolicy,
} from "./identity.ts";
/** Kept for the life of the Worker instance, across requests. */
const limitImageSearch = createSearchLimiter();
export interface NeonEnv extends MailEnv {
  /** Cloudflare secret; without it, Pixabay is left out of image search. */
  PIXABAY_API_KEY?: string;
  /** Cloudflare secret; without it, quiz generation is not offered. */
  ANTHROPIC_API_KEY?: string;
  /** Optional model override for quiz generation (default Claude Haiku 5.5). */
  QUIZ_GENERATE_MODEL?: string;
  /** Optional Openverse token for a higher quota than anonymous access. */
  OPENVERSE_TOKEN?: string;
  QUIZ_RUNTIME_ENABLED?: string;
  QUIZ_READ_OPTIMIZED_ENABLED?: string;
  QUIZ_SCHEDULER?: {
    getByName(name: string): {
      ensure(sessionId: string, epoch: number): Promise<void>;
      snapshot?(
        sessionId: string,
        actor: QuizActor | null,
        projection?: boolean,
      ): Promise<QuizSnapshot>;
      command?(
        sessionId: string,
        actor: QuizActor,
        action: string,
        payload: Record<string, unknown>,
        requestId: string,
      ): Promise<QuizCommandResult>;
      presence?(sessionId: string, lease: unknown): Promise<{ ok: boolean }>;
      readMedia?(
        sessionId: string,
        ref: { id: string; version: number },
      ): Promise<QuizMediaBytes>;
      fetch?(request: Request): Promise<Response>;
    };
  };
  NEON_DATABASE_URL?: string;
  NEON_REALTIME_URL?: string;
  NEON_REALTIME_SECRET?: string;
  GUEST_SIGNING_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  ENVIRONMENT?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  BLOCKED_ORGANIZER_EMAIL_SHA256?: string;
  BLOCKED_ORGANIZER_USER_ID?: string;
  ORGANIZER_SECURITY_POLICY?: string;
}
const signatures: Record<string, readonly string[]> = {
  joumble_profile: [],
  joumble_list: [],
  joumble_projection: ["p_key"],
  joumble_snapshot: ["p_key"],
  joumble_command: ["p_action", "p_payload", "p_request_id"],
  joumble_submit_proof: ["p_payload", "p_request_id"],
  joumble_proof: ["p_submission"],
  joumble_save_task_image: ["p_payload"],
  joumble_task_image: ["p_image"],
  joumble_claim_invitation: ["p_digest", "p_request_id"],
  joumble_account_request: ["p_payload"],
  joumble_admin: ["p_action", "p_payload"],
  joumble_workspace: ["p_action", "p_payload"],
  joumble_notifications: ["p_action", "p_payload"],
  joumble_templates: ["p_action", "p_payload"],
  joumble_quiz_access: ["p_action", "p_payload"],
  joumble_quiz_media: ["p_action", "p_payload"],
};
/**
 * Daily erasure of challenge proofs 30 days after their game, and of challenge
 * pictures that no activity, draft or game shows any more.
 */
export async function purgeChallengeData(connection: string) {
  const rows = (await neon(connection).query(
    "select joumble.purge_proofs() as proofs, joumble.purge_task_images() as images",
  )) as { proofs: number; images: number }[];
  return rows[0] ?? { proofs: 0, images: 0 };
}
/** Names and argument order are fixed on the server; values always use parameters. */
export async function neonRpc(
  connection: string,
  actor: Actor | null,
  name: string,
  args: Record<string, unknown>,
  contact?: string,
) {
  const keys = signatures[name];
  if (!keys) throw new Error("invalid_action");
  const sql = neon(connection);
  const queries = [];
  if (actor) {
    if (name === "joumble_quiz_access" || name === "joumble_quiz_media")
      queries.push(
        sql.query("select joumble.quiz_register_identity($1::uuid,$2::text)", [
          actor.id,
          actor.kind,
        ]),
      );
    queries.push(
      sql.query("select joumble.register_identity($1::uuid,$2::text)", [
        actor.id,
        actor.kind,
      ]),
    );
    // The verified e-mail is recorded for account follow-up; it grants nothing.
    if (contact && actor.kind === "organizer")
      queries.push(
        sql.query("select joumble.note_organizer_contact($1::uuid,$2::text)", [
          actor.id,
          contact,
        ]),
      );
    queries.push(
      sql.query("select set_config('joumble.actor_id',$1,true)", [actor.id]),
    );
  }
  queries.push(
    sql.query(
      actor ? "set local role joumble_actor" : "set local role joumble_guest",
      [],
    ),
  );
  queries.push(
    sql.query(
      `select public.${name}(${keys.map((_, i) => "$" + (i + 1)).join(",")}) as value`,
      keys.map((k) =>
        typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k],
      ),
    ),
  );
  const results = await sql.transaction(queries);
  return results.at(-1)![0].value as unknown;
}
export function createNeonBackend(
  env: NeonEnv,
  publicKeyValid: boolean,
): Backend {
  let policy: OrganizerSecurityPolicy | undefined;
  let validPolicy = true;
  try {
    policy = parseOrganizerSecurityPolicy(
      env.ORGANIZER_SECURITY_POLICY,
      env.BLOCKED_ORGANIZER_EMAIL_SHA256,
      env.BLOCKED_ORGANIZER_USER_ID,
    );
  } catch {
    validPolicy = false;
  }
  const configured = Boolean(
    validPolicy &&
    publicKeyValid &&
    env.SUPABASE_URL &&
    env.NEON_DATABASE_URL &&
    env.NEON_REALTIME_URL &&
    env.NEON_REALTIME_SECRET &&
    env.GUEST_SIGNING_SECRET &&
    env.GUEST_SIGNING_SECRET.length >= 43 &&
    env.ENVIRONMENT &&
    env.BLOCKED_ORGANIZER_EMAIL_SHA256?.match(/^[a-f0-9]{64}$/) &&
    (!env.TURNSTILE_SITE_KEY || env.TURNSTILE_SECRET_KEY),
  );
  const mailer = configured ? createMailer(env) : undefined;
  const cache = new Map<string, Actor | null>(); // Request-scoped; never shared between HTTP requests.
  const contacts = new Map<string, string>(); // Same scope: e-mail of the verified token only.
  async function resolve(token: string): Promise<Actor | null> {
    if (cache.has(token)) return cache.get(token)!;
    let actor: Actor | null = null;
    if (token.startsWith("jg."))
      actor = await verifyGuest(
        token,
        env.GUEST_SIGNING_SECRET!,
        env.ENVIRONMENT!,
      );
    else {
      try {
        const auth = createClient(
          env.SUPABASE_URL!,
          env.SUPABASE_PUBLISHABLE_KEY!,
          { auth: { persistSession: false, autoRefreshToken: false } },
        );
        actor = await verifiedOrganizer(
          token,
          async (value) => {
            const { data, error } = await auth.auth.getUser(value);
            if (!error && data.user?.email && data.user.email_confirmed_at)
              contacts.set(value, data.user.email);
            return error ? null : data.user;
          },
          env.BLOCKED_ORGANIZER_EMAIL_SHA256!,
          env.BLOCKED_ORGANIZER_USER_ID,
          policy,
        );
      } catch (e) {
        if (e instanceof Error && e.message === "forbidden_account_security")
          throw e;
      }
    }
    cache.set(token, actor);
    return actor;
  }
  async function call(
    name: string,
    args: Record<string, unknown>,
    token: string | null,
  ) {
    const actor = token ? await resolve(token) : null;
    if (token && !actor) throw new Error("unauthenticated");
    if (
      actor?.kind === "participant" &&
      ([
        "joumble_profile",
        "joumble_list",
        "joumble_claim_invitation",
        "joumble_account_request",
        "joumble_admin",
        "joumble_workspace",
        "joumble_notifications",
        "joumble_templates",
        "joumble_quiz_access",
        "joumble_quiz_media",
        "joumble_proof",
        "joumble_save_task_image",
      ].includes(name) ||
        (name === "joumble_command" &&
          ![
            "join",
            "leave",
            "submit",
            ...participantParticipationActions,
          ].includes(String(args.p_action))))
    )
      throw new Error("forbidden");
    return neonRpc(
      env.NEON_DATABASE_URL!,
      actor,
      name,
      args,
      token && ["joumble_profile", "joumble_account_request"].includes(name)
        ? contacts.get(token)
        : undefined,
    );
  }
  const optimized = env.QUIZ_READ_OPTIMIZED_ENABLED === "true";
  const quizBase =
    configured && env.QUIZ_RUNTIME_ENABLED === "true" && env.QUIZ_SCHEDULER
      ? new QuizService(
          optimized
            ? neonQuizStore(env.NEON_DATABASE_URL!, { scoped: true })
            : neonQuizStore(env.NEON_DATABASE_URL!),
          {
            ...quizAccessHooks,
            schedule: async (id, _action, epoch) => {
              await env.QUIZ_SCHEDULER!.getByName(id).ensure(id, epoch);
            },
          },
        )
      : undefined;
  async function sessionId(key: string) {
    if (uuid.test(key)) return key.toLowerCase();
    if (!key || key.length > 64) throw new Error("not_found");
    const rows = await neon(env.NEON_DATABASE_URL!).query(
      "select joumble.quiz_scope_resolve($1::text) as id",
      [key],
    );
    if (!rows[0]?.id || !uuid.test(rows[0].id)) throw new Error("not_found");
    return rows[0].id as string;
  }
  const quizService =
    quizBase && optimized
      ? new Proxy(quizBase, {
          get(target, property) {
            if (property === "snapshot")
              return async (
                key: string,
                actor: QuizActor | null,
                projection = false,
              ) => {
                const id = await sessionId(key);
                const stub = env.QUIZ_SCHEDULER!.getByName(id);
                if (!stub.snapshot) throw new Error("service_unavailable");
                return stub.snapshot(id, actor, projection);
              };
            if (property === "presence")
              return async (key: string, lease: unknown) => {
                const id = await sessionId(key);
                const stub = env.QUIZ_SCHEDULER!.getByName(id);
                if (!stub.presence) throw new Error("service_unavailable");
                return stub.presence(id, lease);
              };
            if (property === "command")
              return async (
                actor: QuizActor,
                action: string,
                payload: Record<string, unknown>,
                requestId: string,
              ) => {
                if (action !== "join" && typeof payload.sessionId !== "string")
                  return target.command(actor, action, payload, requestId);
                const key =
                  action === "join" ? payload.code : payload.sessionId;
                if (typeof key !== "string") throw new Error("invalid_payload");
                const id = await sessionId(key);
                const stub = env.QUIZ_SCHEDULER!.getByName(id);
                if (!stub.command) throw new Error("service_unavailable");
                return stub.command(id, actor, action, payload, requestId);
              };
            const value = Reflect.get(target, property);
            return typeof value === "function" ? value.bind(target) : value;
          },
        })
      : quizBase;
  return {
    ...(quizService
      ? {
          quiz: { service: quizService, resolve },
          ...(optimized
            ? {
                quizLive: {
                  ticket: async (
                    key: string,
                    projection: boolean,
                    token: string | null,
                  ) => {
                    const actor = projection
                      ? null
                      : token
                        ? await resolve(token)
                        : null;
                    if (!projection && !actor)
                      throw new Error("unauthenticated");
                    const snapshot = await quizService.snapshot(
                      key,
                      actor,
                      projection,
                    );
                    if (
                      snapshot.session.phase === "finished" ||
                      snapshot.session.archivedAt
                    )
                      throw new Error("closed");
                    let expiresAt = Date.now() + 300000;
                    if (token && !projection) {
                      const claims = JSON.parse(
                        atob(
                          token
                            .split(".")[1]
                            .replaceAll("-", "+")
                            .replaceAll("_", "/"),
                        ),
                      );
                      if (typeof claims.exp !== "number")
                        throw new Error("unauthenticated");
                      expiresAt = Math.min(expiresAt, claims.exp * 1000);
                    }
                    return {
                      sessionId: snapshot.session.id,
                      ticket: await issueQuizLiveTicket(
                        env.GUEST_SIGNING_SECRET!,
                        {
                          sessionId: snapshot.session.id,
                          actor,
                          projection,
                          expiresAt,
                        },
                      ),
                    };
                  },
                  upgrade: async (request: Request, key: string) => {
                    const offered = (
                      request.headers.get("Sec-WebSocket-Protocol") ?? ""
                    )
                      .split(",")
                      .map((s) => s.trim());
                    const raw = offered
                      .find((p) => p.startsWith("ticket."))
                      ?.slice(7);
                    if (!raw || !offered.includes(QUIZ_LIVE_PROTOCOL))
                      throw new Error("unauthenticated");
                    const context = await verifyQuizLiveTicket(
                      env.GUEST_SIGNING_SECRET!,
                      raw,
                    );
                    if (key.toLowerCase() !== context.sessionId)
                      throw new Error("not_found");
                    const stub = env.QUIZ_SCHEDULER!.getByName(
                      context.sessionId,
                    );
                    if (!stub.fetch) throw new Error("service_unavailable");
                    const headers = new Headers({
                      Upgrade: "websocket",
                      "Sec-WebSocket-Protocol": QUIZ_LIVE_PROTOCOL,
                      [QUIZ_LIVE_CONTEXT_HEADER]: JSON.stringify(context),
                    });
                    return stub.fetch(
                      new Request("https://quiz.internal/live", { headers }),
                    );
                  },
                },
              }
            : {}),
          ...(env.ANTHROPIC_API_KEY
            ? {
                generateQuiz: createClaudeQuizGenerator({
                  apiKey: env.ANTHROPIC_API_KEY,
                  model: env.QUIZ_GENERATE_MODEL,
                }),
              }
            : {}),
          quizAccessMedia: {
            imageBank: imageBanks(env),
            limitImageSearch,
            call: (
              name: string,
              args: Record<string, unknown>,
              token: string | null,
            ) => call(name, args, token),
            getSnapshot: async (
              key: string,
              token: string | null,
              projection: boolean,
            ) =>
              quizService.snapshot(
                key,
                token ? await resolve(token) : null,
                projection,
              ),
            readMedia: async (
              ref: { id: string; version: number },
              key?: string,
            ) => {
              if (optimized && key) {
                const id = await sessionId(key);
                const stub = env.QUIZ_SCHEDULER!.getByName(id);
                if (!stub.readMedia) throw new Error("service_unavailable");
                return stub.readMedia(id, ref);
              }
              const sql = neon(env.NEON_DATABASE_URL!);
              const rows = await sql.query(
                "select joumble.quiz_read_media($1::uuid,$2::integer) as value",
                [ref.id, ref.version],
              );
              return rows[0].value as QuizMediaBytes;
            },
          },
        }
      : {}),
    config: {
      configured,
      mode: "neon",
      ...(optimized && quizService ? { quizLive: true } : {}),
      ...(quizService ? { imageBank: imageBanks(env).providers } : {}),
      ...(quizService && env.ANTHROPIC_API_KEY ? { quizGeneration: true } : {}),
      environment: env.ENVIRONMENT,
      ...(configured
        ? {
            supabaseUrl: env.SUPABASE_URL,
            publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
            turnstileSiteKey: env.TURNSTILE_SITE_KEY,
            realtimeUrl: env.NEON_REALTIME_URL,
          }
        : {}),
    },
    verify: async (token) => Boolean(await resolve(token)),
    call,
    guest: async (payload, ip) => {
      const code = typeof payload.code === "string" ? payload.code.trim() : "";
      if (!/^[a-z0-9]{8}$/i.test(code)) throw new Error("not_found");
      let admissionAllowed = false;
      try {
        const snapshot = (await call(
          "joumble_projection",
          { p_key: code },
          null,
        )) as Snapshot;
        admissionAllowed = ["lobby", "running", "review"].includes(
          snapshot.session.state,
        );
      } catch (error) {
        if (
          !(error instanceof Error) ||
          error.message !== "not_found" ||
          !quizService
        )
          throw error;
        const snapshot = await quizService.snapshot(code, null, true);
        // An anonymous identity can request recovery even when new admissions are closed.
        // The game still decides whether this identity may join, recover or read a seat.
        admissionAllowed = quizCanManageAdmissions(snapshot.session.phase);
      }
      if (!admissionAllowed) throw new Error("closed");
      if (env.TURNSTILE_SITE_KEY) {
        const body = new FormData();
        body.set("secret", env.TURNSTILE_SECRET_KEY!);
        body.set(
          "response",
          typeof payload.captchaToken === "string" ? payload.captchaToken : "",
        );
        if (ip) body.set("remoteip", ip);
        const result = (await fetch(
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
          { method: "POST", body },
        ).then((r) => r.json())) as { success?: boolean };
        if (!result.success) throw new Error("invalid_captcha");
      }
      return {
        token: await issueGuest(env.GUEST_SIGNING_SECRET!, env.ENVIRONMENT!),
      };
    },
    ...(mailer
      ? {
          notify: async (kind, request, origin) => {
            const content = accountMail(
              kind,
              kind !== "request" && request.locale === "en" ? "en" : "fr",
              request,
              origin,
            );
            if (kind !== "request")
              return request.email ? mailer([request.email], content) : false;
            const rows = await neon(env.NEON_DATABASE_URL!).query(
              "select joumble.admin_contacts() as value",
            );
            return mailer(
              (rows[0]?.value as string[] | undefined) ?? [],
              content,
              request.email || undefined,
            );
          },
        }
      : {}),
    invite: async (code, requestId, token) => {
      if (!/^[A-Za-z0-9_-]{43}$/.test(code))
        throw new Error("invalid_invitation");
      return call(
        "joumble_claim_invitation",
        { p_digest: await digest(code), p_request_id: requestId },
        token,
      );
    },
    live: async (kind, key, token) => {
      if (!uuid.test(key)) throw new Error("not_found");
      const actor = token ? await resolve(token) : null;
      if (
        (kind === "organizer" && actor?.kind !== "organizer") ||
        (kind === "participant" && actor?.kind !== "participant")
      )
        throw new Error("forbidden");
      const view = (await call(
        kind === "screen" ? "joumble_projection" : "joumble_snapshot",
        { p_key: key },
        kind === "screen" ? null : token,
      )) as Snapshot;
      if (
        (kind === "organizer" && !view.reviews) ||
        (kind === "participant" && !view.participant)
      )
        throw new Error("forbidden");
      const realtime = createRealtime({
        secret: env.NEON_REALTIME_SECRET!,
        db: "joumble",
      });
      // Only a revision is disclosed. Every personal snapshot is authorized separately.
      return realtime.seal({
        query: rawSql<{ revision: number }>(
          "select revision from joumble.sessions where id=$1::uuid",
          [view.session.id],
        ),
      });
    },
  };
}

/**
 * The image sources of the editor's search. Wikimedia Commons and Openverse
 * need no key; Pixabay joins when its key is set.
 */
function imageBanks(env: NeonEnv) {
  const cache = cloudflareImageBankCache();
  return combineImageBanks([
    createOpenverseSource({ cache, token: env.OPENVERSE_TOKEN }),
    createWikimediaSource({ cache }),
    ...(env.PIXABAY_API_KEY
      ? [createPixabaySource({ key: env.PIXABAY_API_KEY, cache })]
      : []),
  ]);
}
