import { Hono } from "hono";
import { createQuizRoutes, type QuizBackend } from "./quiz/routes.ts";
import {
  createQuizAccessMediaRoutes,
  type QuizAccessMediaRoutesOptions,
} from "./quiz-access/routes.ts";
import { bodyLimit } from "hono/body-limit";
import { errorStatus } from "../shared/errors.ts";
import { readQuizGenerateRequest } from "../shared/quiz-generate.ts";
import type { QuizGenerator } from "./quiz-generate.ts";
import { createSearchLimiter } from "./image-bank/source.ts";
import type { AppConfig } from "../shared/contracts.ts";
import type {
  AccountMailData,
  AccountMailKind,
} from "../shared/account-mail.ts";
export interface Backend {
  quizLive?: {
    ticket(
      key: string,
      projection: boolean,
      token: string | null,
    ): Promise<{ ticket: string; sessionId: string }>;
    upgrade(request: Request, key: string): Promise<Response>;
  };
  quiz?: QuizBackend;
  /** Present when a Claude key is set (or simulated on the local bench). */
  generateQuiz?: QuizGenerator;
  quizAccessMedia?: QuizAccessMediaRoutesOptions;
  allowedOrigin?: string;
  config: AppConfig;
  call: (
    name: string,
    args: Record<string, unknown>,
    token: string | null,
  ) => Promise<unknown>;
  verify: (token: string) => Promise<boolean>;
  guest?: (payload: Record<string, unknown>, ip?: string) => Promise<unknown>;
  invite?: (code: string, requestId: string, token: string) => Promise<unknown>;
  /** Sends an account message when outbound mail is configured; false means "not sent". */
  notify?: (
    kind: AccountMailKind,
    request: AccountMailData & { locale?: string },
    origin: string,
  ) => Promise<boolean>;
  live?: (
    kind: "screen" | "organizer" | "participant",
    key: string,
    token: string | null,
  ) => Promise<unknown>;
}
const bodyMax = (path: string) =>
  path === "/api/v1/quiz/media/import" ? 7_010_000 : 200000;
export function createApi(backend: Backend) {
  const app = new Hono();
  const limitGeneration = createSearchLimiter(3);
  app.use("/api/*", async (c, next) =>
    bodyLimit({
      maxSize: bodyMax(c.req.path),
      onError: (c) => c.json({ error: "invalid_payload" }, 400),
    })(c, next),
  );
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("X-Frame-Options", "DENY");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (!["GET", "HEAD"].includes(c.req.method)) {
      const origin = c.req.header("Origin");
      if (
        origin &&
        origin !== (backend.allowedOrigin ?? new URL(c.req.url).origin)
      )
        return c.json({ error: "forbidden_origin" }, 403);
      if (!c.req.header("Content-Type")?.startsWith("application/json"))
        return c.json({ error: "invalid_content_type" }, 400);
      if (Number(c.req.header("Content-Length") || 0) > bodyMax(c.req.path))
        return c.json({ error: "invalid_payload" }, 400);
    }
    await next();
  });
  app.get("/api/v1/config", (c) => c.json(backend.config));
  app.get("/api/v1/health", (c) =>
    c.json({ status: "ok", configured: backend.config.configured }),
  );
  // Socket authentication uses a short-lived, purpose-bound protocol ticket.
  // These handlers precede the normal Bearer middleware and verify identities internally.
  app.post("/api/v1/quiz/live/:key", async (c) => {
    if (!backend.quizLive) return c.json({ error: "service_unavailable" }, 503);
    const payload = await c.req.json().catch(() => null);
    if (!payload || typeof payload.projection !== "boolean")
      return c.json({ error: "invalid_payload" }, 400);
    const token =
      /^Bearer ([^\s]+)$/.exec(c.req.header("Authorization") ?? "")?.[1] ??
      null;
    return c.json(
      await backend.quizLive.ticket(
        c.req.param("key"),
        payload.projection,
        token,
      ),
    );
  });
  app.get("/api/v1/quiz/live/:key", async (c) => {
    if (!backend.quizLive) return c.json({ error: "service_unavailable" }, 503);
    if (
      c.req.header("Origin") !==
      (backend.allowedOrigin ?? new URL(c.req.url).origin)
    )
      return c.json({ error: "forbidden_origin" }, 403);
    return backend.quizLive.upgrade(c.req.raw, c.req.param("key"));
  });
  app.use("/api/v1/*", async (c, next) => {
    if (!backend.config.configured)
      return c.json({ error: "service_unconfigured" }, 503);
    if (
      c.req.path.startsWith("/api/v1/quiz/") &&
      !backend.quiz &&
      !backend.quizAccessMedia
    )
      return c.json({ error: "service_unavailable" }, 503);
    if (
      c.req.path.startsWith("/api/v1/projection/") ||
      c.req.path === "/api/v1/guest" ||
      c.req.path.startsWith("/api/v1/live/screen/") ||
      c.req.path.startsWith("/api/v1/quiz/projection/") ||
      c.req.path.startsWith("/api/v1/quiz/presence/") ||
      (c.req.method === "GET" &&
        /^\/api\/v1\/quiz\/media\/[^/]+\/[^/]+$/.test(c.req.path) &&
        c.req.query("audience") === "projection")
    )
      return next();
    const auth = c.req.header("Authorization");
    const token = /^Bearer ([^\s]+)$/.exec(auth || "")?.[1];
    if (!token || !(await backend.verify(token)))
      return c.json({ error: "unauthenticated" }, 401);
    await next();
  });
  app.post("/api/v1/quiz/generate", async (c) => {
    if (!backend.generateQuiz || !backend.quiz)
      return c.json({ error: "service_unavailable" }, 503);
    const token = /^Bearer ([^\s]+)$/.exec(
      c.req.header("Authorization") ?? "",
    )?.[1];
    const actor = token ? await backend.quiz.resolve(token) : null;
    if (!actor || actor.kind !== "organizer")
      return c.json({ error: "forbidden" }, 403);
    const request = readQuizGenerateRequest(
      await c.req.json().catch(() => null),
    );
    try {
      limitGeneration(actor.id);
      return c.json(await backend.generateQuiz(request));
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "rate_limited") return c.json({ error: code }, 429);
      return c.json(
        {
          error: /^generation_(refused|rejected)$/.test(code)
            ? code
            : "generation_failed",
        },
        502,
      );
    }
  });
  if (backend.quiz) app.route("/api/v1/quiz", createQuizRoutes(backend.quiz));
  if (backend.quizAccessMedia)
    app.route(
      "/api/v1/quiz",
      createQuizAccessMediaRoutes(backend.quizAccessMedia),
    );
  const token = (auth: string | undefined) =>
    auth?.replace(/^Bearer /, "") || null;
  app.post("/api/v1/guest", async (c) => {
    if (!backend.guest) return c.json({ error: "not_found" }, 404);
    const payload = await c.req.json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      return c.json({ error: "invalid_payload" }, 400);
    return c.json(
      await backend.guest(payload, c.req.header("CF-Connecting-IP")),
    );
  });
  app.post("/api/v1/invitations/claim", async (c) => {
    if (!backend.invite) return c.json({ error: "not_found" }, 404);
    const id = c.req.header("Idempotency-Key");
    if (
      !id ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        id,
      )
    )
      return c.json({ error: "invalid_request_id" }, 400);
    const body = await c.req.json().catch(() => null);
    if (typeof body?.code !== "string")
      return c.json({ error: "invalid_invitation" }, 400);
    return c.json(
      await backend.invite(
        body.code,
        id,
        token(c.req.header("Authorization"))!,
      ),
    );
  });
  const objectBody = async (request: { json(): Promise<unknown> }) => {
    const value = await request.json().catch(() => null);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  };
  const notified = async (
    kind: AccountMailKind,
    request: AccountMailData & { locale?: string },
    url: string,
  ) => {
    if (!backend.notify) return false;
    try {
      return await backend.notify(
        kind,
        request,
        backend.allowedOrigin ?? new URL(url).origin,
      );
    } catch {
      return false;
    }
  };
  app.post("/api/v1/account/request", async (c) => {
    const body = await objectBody(c.req);
    if (!body) return c.json({ error: "invalid_payload" }, 400);
    const result = (await backend.call(
      "joumble_account_request",
      {
        p_payload: {
          name: body.name,
          organisation: body.organisation,
          message: body.message,
          locale: body.locale,
        },
      },
      token(c.req.header("Authorization")),
    )) as {
      request: AccountMailData;
      created: boolean;
      email?: string | null;
    };
    // Administrators are written to once per new request, never on a repeat.
    if (result.created)
      await notified(
        "request",
        { ...result.request, email: result.email, locale: "fr" },
        c.req.url,
      );
    return c.json({ request: result.request });
  });
  app.get("/api/v1/admin", async (c) =>
    c.json(
      await backend.call(
        "joumble_admin",
        { p_action: "overview", p_payload: {} },
        token(c.req.header("Authorization")),
      ),
    ),
  );
  // Sends a pending invitation again. The overview call checks the administrator,
  // and only an invitation still waiting there can be written to.
  app.post("/api/v1/admin/resend_invite", async (c) => {
    const body = await objectBody(c.req);
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) return c.json({ error: "invalid_payload" }, 400);
    const overview = (await backend.call(
      "joumble_admin",
      { p_action: "overview", p_payload: {} },
      token(c.req.header("Authorization")),
    )) as {
      invites?: Array<{ email: string; name: string; organisation?: string }>;
    };
    const invite = overview.invites?.find(
      (item) => item.email.toLowerCase() === email,
    );
    if (!invite) return c.json({ error: "not_found" }, 404);
    const sent = await notified(
      "invited",
      { name: invite.name, email: invite.email, locale: "fr" },
      c.req.url,
    );
    return c.json({ invite, mail: sent ? "sent" : "manual" });
  });
  app.post("/api/v1/admin/:action", async (c) => {
    const action = c.req.param("action");
    if (
      ![
        "approve",
        "refuse",
        "suspend",
        "restore",
        "invite",
        "cancel_invite",
        "delete_account",
      ].includes(action)
    )
      return c.json({ error: "not_found" }, 404);
    const body = await objectBody(c.req);
    if (!body) return c.json({ error: "invalid_payload" }, 400);
    const result = (await backend.call(
      "joumble_admin",
      { p_action: action, p_payload: body },
      token(c.req.header("Authorization")),
    )) as {
      request?: AccountMailData & { locale?: string };
      changed?: boolean;
      invite?: { email: string; name: string };
      opened?: boolean;
    };
    if (result.invite) {
      // The added person learns how to open the space; a manual message is the fallback.
      const sent = await notified(
        "invited",
        { name: result.invite.name, email: result.invite.email, locale: "fr" },
        c.req.url,
      );
      return c.json({ ...result, mail: sent ? "sent" : "manual" });
    }
    if (!result.request) return c.json(result);
    // "manual": the administrator sends the prepared message from their own mailbox.
    const sent =
      result.changed && result.request.email
        ? await notified(
            action === "approve" ? "approved" : "refused",
            result.request,
            c.req.url,
          )
        : false;
    return c.json({ ...result, mail: sent ? "sent" : "manual" });
  });
  app.get("/api/v1/workspace", async (c) =>
    c.json(
      await backend.call(
        "joumble_workspace",
        { p_action: "overview", p_payload: {} },
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.post("/api/v1/workspace/:action", async (c) => {
    const action = c.req.param("action");
    if (
      ![
        "save_draft",
        "delete_draft",
        "delete_activity",
        "delete_session",
        "delete_quiz",
        "delete_quiz_game",
        "save_settings",
      ].includes(action)
    )
      return c.json({ error: "not_found" }, 404);
    const body = await c.req.text();
    if (body.length > 210000) return c.json({ error: "invalid_payload" }, 400);
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      return c.json({ error: "invalid_json" }, 400);
    }
    if (!payload || Array.isArray(payload) || typeof payload !== "object")
      return c.json({ error: "invalid_payload" }, 400);
    return c.json(
      await backend.call(
        "joumble_workspace",
        { p_action: action, p_payload: payload },
        token(c.req.header("Authorization")),
      ),
    );
  });
  app.get("/api/v1/notifications", async (c) =>
    c.json(
      await backend.call(
        "joumble_notifications",
        { p_action: "list", p_payload: {} },
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.post("/api/v1/notifications/:action", async (c) => {
    const action = c.req.param("action");
    if (!["read", "read_all"].includes(action))
      return c.json({ error: "not_found" }, 404);
    const body = await c.req.text();
    if (body.length > 30000) return c.json({ error: "invalid_payload" }, 400);
    let payload: unknown;
    try {
      payload = body ? JSON.parse(body) : {};
    } catch {
      return c.json({ error: "invalid_json" }, 400);
    }
    if (!payload || Array.isArray(payload) || typeof payload !== "object")
      return c.json({ error: "invalid_payload" }, 400);
    return c.json(
      await backend.call(
        "joumble_notifications",
        { p_action: action, p_payload: payload },
        token(c.req.header("Authorization")),
      ),
    );
  });
  app.get("/api/v1/templates", async (c) =>
    c.json(
      await backend.call(
        "joumble_templates",
        { p_action: "list", p_payload: {} },
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.get("/api/v1/templates/:id", async (c) =>
    c.json(
      await backend.call(
        "joumble_templates",
        { p_action: "get", p_payload: { id: c.req.param("id") } },
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.post("/api/v1/templates/:action", async (c) => {
    const action = c.req.param("action");
    if (!["save", "delete"].includes(action))
      return c.json({ error: "not_found" }, 404);
    const body = await c.req.text();
    if (body.length > 210000) return c.json({ error: "invalid_payload" }, 400);
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      return c.json({ error: "invalid_json" }, 400);
    }
    if (!payload || Array.isArray(payload) || typeof payload !== "object")
      return c.json({ error: "invalid_payload" }, 400);
    return c.json(
      await backend.call(
        "joumble_templates",
        { p_action: action, p_payload: payload },
        token(c.req.header("Authorization")),
      ),
    );
  });
  app.post("/api/v1/live/:kind/:key", async (c) => {
    const kind = c.req.param("kind");
    if (!backend.live || !["screen", "organizer", "participant"].includes(kind))
      return c.json({ error: "not_found" }, 404);
    return c.json(
      await backend.live(
        kind as "screen" | "organizer" | "participant",
        c.req.param("key"),
        kind === "screen" ? null : token(c.req.header("Authorization")),
      ),
    );
  });
  app.get("/api/v1/profile", async (c) =>
    c.json(
      await backend.call(
        "joumble_profile",
        {},
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.get("/api/v1/activities", async (c) =>
    c.json(
      await backend.call(
        "joumble_list",
        {},
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.get("/api/v1/sessions/:key", async (c) =>
    c.json(
      await backend.call(
        "joumble_snapshot",
        { p_key: c.req.param("key") },
        token(c.req.header("Authorization")),
      ),
    ),
  );
  app.get("/api/v1/projection/:key", async (c) =>
    c.json(
      await backend.call(
        "joumble_projection",
        { p_key: c.req.param("key") },
        null,
      ),
    ),
  );
  /** A challenge proof, read by the session owner while reviewing. */
  app.get("/api/v1/proofs/:submission", async (c) => {
    const id = c.req.param("submission");
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        id,
      )
    )
      return c.json({ error: "invalid_request_id" }, 400);
    c.header("Cache-Control", "private, no-store");
    return c.json(
      await backend.call(
        "joumble_proof",
        { p_submission: id },
        token(c.req.header("Authorization")),
      ),
    );
  });
  /** A challenge picture, shrunk on the organizer's device before sending. */
  app.post("/api/v1/challenge-images", async (c) => {
    const body = await c.req.text();
    if (body.length > 760_000) return c.json({ error: "invalid_image" }, 400);
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      return c.json({ error: "invalid_json" }, 400);
    }
    if (!payload || Array.isArray(payload) || typeof payload !== "object")
      return c.json({ error: "invalid_payload" }, 400);
    return c.json(
      await backend.call(
        "joumble_save_task_image",
        { p_payload: payload },
        token(c.req.header("Authorization")),
      ),
    );
  });
  /** Read by its owner, or by the people of a game that shows it. */
  app.get("/api/v1/challenge-images/:id", async (c) => {
    const id = c.req.param("id");
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        id,
      )
    )
      return c.json({ error: "not_found" }, 404);
    const file = (await backend.call(
      "joumble_task_image",
      { p_image: id },
      token(c.req.header("Authorization")),
    )) as { mime: string; data: string };
    if (file.mime !== "image/jpeg" && file.mime !== "image/webp")
      throw new Error("not_found");
    const bytes = Uint8Array.from(atob(file.data), (ch) => ch.charCodeAt(0));
    c.header("Content-Type", file.mime);
    // A picture never changes under the same identifier. Set on the context,
    // where it replaces the "no-store" of the /api/* middleware.
    c.header("Cache-Control", "private, max-age=86400, immutable");
    return c.body(bytes.slice().buffer);
  });
  app.post("/api/v1/commands/:action", async (c) => {
    const requestId = c.req.header("Idempotency-Key");
    if (
      !requestId ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        requestId,
      )
    )
      return c.json({ error: "invalid_request_id" }, 400);
    const action = c.req.param("action");
    const body = await c.req.text();
    // A photo proof travels in the submit payload, compressed on the phone first.
    if (body.length > (action === "submit" ? 1_500_000 : 200000))
      return c.json({ error: "invalid_payload" }, 400);
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      return c.json({ error: "invalid_json" }, 400);
    }
    if (!payload || Array.isArray(payload) || typeof payload !== "object")
      return c.json({ error: "invalid_payload" }, 400);
    const result =
      action === "submit" && "proofKind" in payload
        ? await backend.call(
            "joumble_submit_proof",
            { p_payload: payload, p_request_id: requestId },
            token(c.req.header("Authorization")),
          )
        : await backend.call(
            "joumble_command",
            { p_action: action, p_payload: payload, p_request_id: requestId },
            token(c.req.header("Authorization")),
          );
    return c.json(result);
  });
  app.onError((error, c) => {
    const message = error.message;
    const safe =
      /^(unauthenticated|forbidden|forbidden_account_security|not_found|full|closed|pending_reviews|conflict_[a-z_]+|invalid_[a-z_]+)$/.test(
        message,
      )
        ? message
        : "service_unavailable";
    return c.json(
      { error: safe },
      safe === "service_unavailable" ? 503 : errorStatus(safe),
    );
  });
  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
