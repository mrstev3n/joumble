import { Hono } from "hono";
import type { QuizService } from "./service.ts";
import type { QuizActor } from "./store.ts";
import { uuid } from "../identity.ts";
export interface QuizBackend {
  service: QuizService;
  resolve(token: string): Promise<QuizActor | null>;
}
export function createQuizRoutes(backend: QuizBackend) {
  const app = new Hono();
  const bearer = (raw: string | undefined) =>
    /^Bearer ([^\s]+)$/.exec(raw ?? "")?.[1] ?? null;
  async function actor(raw: string | undefined) {
    const token = bearer(raw);
    if (!token) throw new Error("unauthenticated");
    const a = await backend.resolve(token);
    if (!a) throw new Error("unauthenticated");
    return a;
  }
  app.get("/activities", async (c) =>
    c.json(
      await backend.service.listing(
        await actor(c.req.header("Authorization")),
        {
          cursor: c.req.query("cursor"),
        },
      ),
    ),
  );
  app.get("/activities/:id", async (c) =>
    c.json(
      await backend.service.activity(
        await actor(c.req.header("Authorization")),
        c.req.param("id"),
      ),
    ),
  );
  app.get("/sessions/:id/results", async (c) =>
    c.json(
      await backend.service.results(
        await actor(c.req.header("Authorization")),
        c.req.param("id"),
      ),
    ),
  );
  app.get("/sessions/:id/setup", async (c) =>
    c.json(
      await backend.service.setup(
        await actor(c.req.header("Authorization")),
        c.req.param("id"),
      ),
    ),
  );
  app.get("/sessions/:id/content", async (c) =>
    c.json(
      await backend.service.content(
        await actor(c.req.header("Authorization")),
        c.req.param("id"),
      ),
    ),
  );
  app.get("/sessions/:key", async (c) =>
    c.json(
      await backend.service.snapshot(
        c.req.param("key"),
        await actor(c.req.header("Authorization")),
      ),
    ),
  );
  app.get("/projection/:key", async (c) =>
    c.json(await backend.service.snapshot(c.req.param("key"), null, true)),
  );
  app.post("/presence/:key", async (c) => {
    const p = await c.req.json().catch(() => null);
    return c.json(await backend.service.presence(c.req.param("key"), p?.lease));
  });
  app.post("/commands/:action", async (c) => {
    const a = await actor(c.req.header("Authorization")),
      id = c.req.header("Idempotency-Key");
    if (!id || !uuid.test(id)) throw new Error("invalid_request_id");
    const p = await c.req.json().catch(() => null);
    if (!p || typeof p !== "object" || Array.isArray(p))
      throw new Error("invalid_payload");
    return c.json(
      await backend.service.command(a, c.req.param("action"), p, id),
    );
  });
  return app;
}
