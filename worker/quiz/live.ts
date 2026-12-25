import type { QuizSnapshot } from "../../shared/quiz.ts";
import type { QuizActor } from "./store.ts";
import type { QuizReadChange } from "./read-coordinator.ts";

export interface QuizLiveContext {
  sessionId: string;
  actor: QuizActor | null;
  projection: boolean;
  expiresAt: number;
}
interface Ticket extends QuizLiveContext {
  purpose: "quiz-live";
  ticketExpiresAt: number;
}
export const QUIZ_LIVE_PROTOCOL = "joumble-quiz-v1";
export const QUIZ_LIVE_CONTEXT_HEADER = "X-Joumble-Quiz-LiveContext";
export function quizLiveRelevant(
  context: QuizLiveContext,
  event: QuizReadChange,
) {
  if (context.sessionId !== event.sessionId) return false;
  const staff = context.projection || context.actor?.kind === "organizer";
  return (
    event.kind === "phase" ||
    (event.kind === "summary" && staff) ||
    (["answer", "personal"].includes(event.kind) &&
      context.actor?.id === event.actorId)
  );
}
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (text: string) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
function validContext(value: unknown, now: number): value is QuizLiveContext {
  if (!value || typeof value !== "object") return false;
  const v = value as QuizLiveContext;
  return (
    typeof v.sessionId === "string" &&
    uuid.test(v.sessionId) &&
    typeof v.projection === "boolean" &&
    Number.isSafeInteger(v.expiresAt) &&
    v.expiresAt > now &&
    v.expiresAt <= now + 300_000 &&
    (v.projection
      ? v.actor === null
      : Boolean(
          v.actor &&
          uuid.test(v.actor.id) &&
          ["organizer", "participant"].includes(v.actor.kind),
        ))
  );
}
async function signingKey(secret: string) {
  if (secret.length < 43) throw new Error("service_unavailable");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
/** Short-lived, purpose-bound socket ticket. No token appears in the URL. */
export async function issueQuizLiveTicket(
  secret: string,
  context: QuizLiveContext,
  now = Date.now(),
) {
  if (!validContext(context, now)) throw new Error("unauthenticated");
  const payload = encode(
    new TextEncoder().encode(
      JSON.stringify({
        ...context,
        purpose: "quiz-live",
        ticketExpiresAt: Math.min(context.expiresAt, now + 45_000),
      } satisfies Ticket),
    ),
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    new TextEncoder().encode(payload),
  );
  return payload + "." + encode(new Uint8Array(signature));
}
export async function verifyQuizLiveTicket(
  secret: string,
  raw: string,
  now = Date.now(),
): Promise<QuizLiveContext> {
  try {
    if (raw.length > 4096) throw new Error();
    const parts = raw.split(".");
    if (parts.length !== 2) throw new Error();
    const ok = await crypto.subtle.verify(
      "HMAC",
      await signingKey(secret),
      decode(parts[1]),
      new TextEncoder().encode(parts[0]),
    );
    if (!ok) throw new Error();
    const value = JSON.parse(
      new TextDecoder().decode(decode(parts[0])),
    ) as Ticket;
    if (
      !validContext(value, now) ||
      value.purpose !== "quiz-live" ||
      !Number.isSafeInteger(value.ticketExpiresAt) ||
      value.ticketExpiresAt <= now ||
      value.ticketExpiresAt > now + 45_000
    )
      throw new Error();
    return {
      sessionId: value.sessionId,
      actor: value.actor,
      projection: value.projection,
      expiresAt: value.expiresAt,
    };
  } catch {
    throw new Error("unauthenticated");
  }
}
/** DO-only invalidation hub. Never sends quiz data, answers or credentials. */
export class QuizLiveHub {
  readonly ctx: Pick<DurableObjectState, "acceptWebSocket" | "getWebSockets">;
  readonly authorize: (context: QuizLiveContext) => Promise<QuizSnapshot>;
  constructor(
    ctx: Pick<DurableObjectState, "acceptWebSocket" | "getWebSockets">,
    authorize: (context: QuizLiveContext) => Promise<QuizSnapshot>,
  ) {
    this.ctx = ctx;
    this.authorize = authorize;
  }
  async upgrade(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("WebSocket required", { status: 426 });
    let context: unknown;
    try {
      context = JSON.parse(request.headers.get(QUIZ_LIVE_CONTEXT_HEADER) ?? "");
    } catch {
      throw new Error("unauthenticated");
    }
    if (!validContext(context, Date.now())) throw new Error("unauthenticated");
    const snapshot = await this.authorize(context);
    if (snapshot.session.id !== context.sessionId) throw new Error("not_found");
    if (snapshot.session.phase === "finished" || snapshot.session.archivedAt)
      throw new Error("closed");
    if (this.ctx.getWebSockets().length >= 256)
      return new Response("Connection capacity reached", { status: 429 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.serializeAttachment(context);
    this.ctx.acceptWebSocket(server);
    server.send(
      JSON.stringify({ type: "ready", revision: snapshot.session.revision }),
    );
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": QUIZ_LIVE_PROTOCOL },
    });
  }
  notify(event: QuizReadChange) {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        const context = socket.deserializeAttachment() as QuizLiveContext;
        if (!validContext(context, Date.now())) {
          socket.close(4001, "Renew authorization");
          continue;
        }
        if (!quizLiveRelevant(context, event)) continue;
        socket.send(
          JSON.stringify({
            type: "invalidate",
            revision: event.revision,
            phaseRevision: event.phaseRevision,
          }),
        );
      } catch {
        socket.close(1011, "Reconnect");
      }
    }
  }
  message(socket: WebSocket, message: string | ArrayBuffer) {
    const context = socket.deserializeAttachment() as QuizLiveContext;
    if (!validContext(context, Date.now())) {
      socket.close(4001, "Renew authorization");
      return;
    }
    if (message === "ping") socket.send("pong");
    else socket.close(1008, "Notifications only");
  }
  close(socket: WebSocket, code: number) {
    if (socket.readyState !== WebSocket.CLOSED)
      socket.close(code >= 3000 && code <= 4999 ? code : 1000);
  }
}
