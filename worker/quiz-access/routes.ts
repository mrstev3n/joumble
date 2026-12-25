import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type {
  QuizMedia,
  QuizAccessMediaBackend,
} from "../../shared/quiz-access.ts";
import { QUIZ_MEDIA_MAX_BYTES } from "../../shared/quiz-access.ts";
import type { QuizSnapshot, QuizMediaRef } from "../../shared/quiz.ts";
import { uuid } from "../identity.ts";
import {
  decodeMediaBase64,
  validateMediaBytes,
} from "../quiz-media/validation.ts";
import { visibleQuizMedia } from "../quiz-media/visibility.ts";
import {
  bytesToBase64,
  imageBankQuery,
  type ImageBanks,
} from "../image-bank/source.ts";

export interface QuizMediaBytes {
  metadata: QuizMedia;
  base64: string;
}
export interface QuizAccessMediaRoutesOptions extends QuizAccessMediaBackend {
  /** Existing identity-aware canonical snapshot; public projection has null token. */
  getSnapshot(
    key: string,
    token: string | null,
    projection: boolean,
  ): Promise<QuizSnapshot>;
  /** Trusted server-only read, never mounted as an unguarded public RPC. */
  readMedia(
    ref: Pick<QuizMediaRef, "id" | "version">,
    sessionId?: string,
  ): Promise<QuizMediaBytes>;
  allowedOrigin?: string;
  /** Absent while no provider key is configured: the routes then answer 503. */
  imageBank?: ImageBanks;
  /** Throws `rate_limited` when an organizer searches too often. */
  limitImageSearch?: (who: string) => void;
}
const bearer = (s: string | undefined) =>
  /^Bearer ([^\s]+)$/.exec(s || "")?.[1] ?? null;
const accessActions = new Set([
  "invite",
  "accept_invitation",
  "revoke_invitation",
  "set_member",
  "revoke_member",
]);
const knownErrors = [
  "unauthenticated",
  "forbidden_origin",
  "forbidden",
  "not_found",
  "invalid_invitation",
  "invalid_media",
  "invalid_payload",
  "invalid_request_id",
  "invalid_action",
  "conflict_request",
  "media_quota_exceeded",
  "rate_limited",
  "source_busy",
  "image_bank_unavailable",
  "service_unavailable",
];
export function createQuizAccessMediaRoutes(
  backend: QuizAccessMediaRoutesOptions,
) {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      if (
        c.req.header("Origin") &&
        c.req.header("Origin") !==
          (backend.allowedOrigin ?? new URL(c.req.url).origin)
      )
        throw new Error("forbidden_origin");
      if (!c.req.header("Content-Type")?.startsWith("application/json"))
        throw new Error("invalid_payload");
    }
    await next();
  });
  app.use(
    "*",
    bodyLimit({
      maxSize: Math.ceil(QUIZ_MEDIA_MAX_BYTES / 3) * 4 + 10000,
      onError: (c) => c.json({ error: "invalid_payload" }, 400),
    }),
  );
  app.onError((error, c) => {
    const code =
      knownErrors.find(
        (e) => error.message === e || error.message.startsWith(e + "\n"),
      ) ?? "service_unavailable";
    const status =
      code === "unauthenticated"
        ? 401
        : code.startsWith("forbidden")
          ? 403
          : code === "not_found"
            ? 404
            : code.startsWith("conflict")
              ? 409
              : code === "service_unavailable" ||
                  code === "image_bank_unavailable" ||
                  code === "source_busy"
                ? 503
                : code === "rate_limited"
                  ? 429
                  : 400;
    return c.json({ error: code }, status);
  });
  const call = (
    action: string,
    payload: Record<string, unknown>,
    token: string | null,
    media = false,
  ) => {
    if (!token) throw new Error("unauthenticated");
    return backend.call(
      media ? "joumble_quiz_media" : "joumble_quiz_access",
      { p_action: action, p_payload: payload },
      token,
    );
  };
  const identifier = (value: unknown) => {
    if (typeof value !== "string" || !uuid.test(value))
      throw new Error("invalid_payload");
    return value;
  };
  const requestId = (raw: string | undefined) => {
    if (!raw || !uuid.test(raw)) throw new Error("invalid_request_id");
    return raw.toLowerCase();
  };
  async function json(req: Request) {
    if (
      Number(req.headers.get("Content-Length") || 0) > 20000 &&
      !new URL(req.url).pathname.endsWith("/media/import")
    )
      throw new Error("invalid_payload");
    const value = await req.json().catch(() => null);
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("invalid_payload");
    if (
      JSON.stringify(value).length > 20000 &&
      !new URL(req.url).pathname.endsWith("/media/import")
    )
      throw new Error("invalid_payload");
    return value as Record<string, unknown>;
  }
  app.get("/workspaces", async (c) =>
    c.json(await call("list", {}, bearer(c.req.header("Authorization")))),
  );
  app.post("/workspaces", async (c) => {
    const p = await json(c.req.raw),
      id = requestId(c.req.header("Idempotency-Key"));
    return c.json(
      await call(
        "create_workspace",
        { name: p.name, id },
        bearer(c.req.header("Authorization")),
      ),
    );
  });
  app.get("/workspaces/:id", async (c) =>
    c.json(
      await call(
        "detail",
        { workspaceId: identifier(c.req.param("id")) },
        bearer(c.req.header("Authorization")),
      ),
    ),
  );
  app.post("/access/:action", async (c) => {
    const action = c.req.param("action");
    if (!accessActions.has(action)) throw new Error("invalid_action");
    const p = await json(c.req.raw),
      id = requestId(c.req.header("Idempotency-Key"));
    if (action === "accept_invitation") identifier(p.invitationId);
    else {
      identifier(p.workspaceId);
      if (action === "revoke_invitation") identifier(p.invitationId);
      else identifier(p.userId);
    }
    if (
      action === "invite" &&
      p.expiresAt !== undefined &&
      (typeof p.expiresAt !== "string" ||
        !Number.isFinite(Date.parse(p.expiresAt)))
    )
      throw new Error("invalid_payload");
    return c.json(
      await call(
        action,
        { ...p, ...(action === "invite" ? { id } : {}), requestId: id },
        bearer(c.req.header("Authorization")),
      ),
    );
  });
  app.get("/media", async (c) =>
    c.json(
      await call(
        "list",
        { workspaceId: identifier(c.req.query("workspaceId")) },
        bearer(c.req.header("Authorization")),
        true,
      ),
    ),
  );
  app.post("/media/import", async (c) => {
    const token = bearer(c.req.header("Authorization"));
    if (!token) throw new Error("unauthenticated");
    const p = await json(c.req.raw),
      importId = requestId(c.req.header("Idempotency-Key"));
    identifier(p.workspaceId);
    if (p.id !== undefined) identifier(p.id);
    // Authorize before spending CPU/memory on potentially hostile bytes.
    await call(
      "authorize",
      { workspaceId: p.workspaceId, permission: "prepare" },
      token,
    );
    const bytes = decodeMediaBase64(p.base64),
      metadata = await validateMediaBytes(bytes, p.mime);
    return c.json(
      await call(
        "import",
        {
          workspaceId: p.workspaceId,
          id: p.id ?? importId,
          importId,
          name: p.name,
          base64: p.base64,
          ...metadata,
        },
        token,
        true,
      ),
    );
  });
  app.get("/image-bank/search", async (c) => {
    const token = bearer(c.req.header("Authorization"));
    if (!token) throw new Error("unauthenticated");
    if (!backend.imageBank) throw new Error("image_bank_unavailable");
    const workspaceId = identifier(c.req.query("workspaceId"));
    const { query, page } = imageBankQuery(
      c.req.query("q"),
      c.req.query("page"),
    );
    // Only organizers who prepare activities in this workspace may search.
    await call("authorize", { workspaceId, permission: "prepare" }, token);
    backend.limitImageSearch?.(token);
    return c.json(
      await backend.imageBank.search(
        query,
        page,
        c.req.query("locale") ?? "fr",
        (c.req.query("sources") ?? "").split(",").filter(Boolean),
      ),
    );
  });
  app.post("/image-bank/import", async (c) => {
    const token = bearer(c.req.header("Authorization"));
    if (!token) throw new Error("unauthenticated");
    if (!backend.imageBank) throw new Error("image_bank_unavailable");
    const p = await json(c.req.raw),
      importId = requestId(c.req.header("Idempotency-Key"));
    identifier(p.workspaceId);
    if (typeof p.imageId !== "string") throw new Error("invalid_payload");
    await call(
      "authorize",
      { workspaceId: p.workspaceId, permission: "prepare" },
      token,
    );
    // The chosen image goes through the same checks as an uploaded file.
    const image = await backend.imageBank.image(p.imageId);
    const metadata = await validateMediaBytes(image.bytes, image.mime);
    return c.json(
      await call(
        "import",
        {
          workspaceId: p.workspaceId,
          id: importId,
          importId,
          name: image.name,
          base64: bytesToBase64(image.bytes),
          ...metadata,
        },
        token,
        true,
      ),
    );
  });
  app.get("/media/:id/:version", async (c) => {
    const id = c.req.param("id"),
      version = Number(c.req.param("version"));
    if (
      !uuid.test(id) ||
      !Number.isInteger(version) ||
      version < 1 ||
      version > 1000000
    )
      throw new Error("not_found");
    const key = c.req.query("sessionKey"),
      audience = c.req.query("audience"),
      token = bearer(c.req.header("Authorization"));
    let file: QuizMediaBytes;
    if (key) {
      if (audience !== "projection" && audience !== "session")
        throw new Error("invalid_payload");
      if (audience === "session" && !token) throw new Error("unauthenticated");
      const snapshot = await backend.getSnapshot(
        key,
        audience === "projection" ? null : token,
        audience === "projection",
      );
      if (!visibleQuizMedia(snapshot, { id, version }))
        throw new Error("not_found");
      file = await backend.readMedia({ id, version }, snapshot.session.id);
    } else
      file = (await call(
        "get",
        { id, version },
        token,
        true,
      )) as QuizMediaBytes;
    const bytes = decodeMediaBase64(file.base64);
    c.header("Content-Type", file.metadata.mime);
    c.header("Content-Length", String(bytes.length));
    c.header("Content-Security-Policy", "default-src 'none'; sandbox");
    // A version never changes once written: the browser keeps it, never a
    // shared cache, and the database is not read again for it.
    c.header("Cache-Control", "private, max-age=31536000, immutable");
    return c.body(bytes.slice().buffer);
  });
  return app;
}
