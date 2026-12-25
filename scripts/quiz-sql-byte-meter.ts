/** Local-only PostgreSQL protocol observation. Never imported by a Worker. */
import { AsyncLocalStorage } from "node:async_hooks";
import type { PGlite } from "@electric-sql/pglite";

export interface SqlByteCounts {
  backendBytes: number;
  frontendBytes: number;
  exchanges: number;
  statements: number;
  errorFrames: number;
  maxBackendExchangeBytes: number;
  frames: Record<string, { count: number; bytes: number }>;
}
const empty = (): SqlByteCounts => ({
  backendBytes: 0,
  frontendBytes: 0,
  exchanges: 0,
  statements: 0,
  errorFrames: 0,
  maxBackendExchangeBytes: 0,
  frames: {},
});
const decoder = new TextDecoder();

/** Only statement-family names are retained, never SQL bodies or parameters. */
function frontendFamily(message: Uint8Array) {
  let offset = 0;
  let statements = 0;
  const families = new Set<string>();
  while (offset + 5 <= message.length) {
    const type = String.fromCharCode(message[offset]);
    const length = new DataView(
      message.buffer,
      message.byteOffset + offset + 1,
      4,
    ).getInt32(0);
    if (length < 4 || offset + 1 + length > message.length) break;
    if (type === "Q" || type === "P") {
      statements++;
      let start = offset + 5;
      if (type === "P") {
        while (start < offset + 1 + length && message[start] !== 0) start++;
        start++;
      }
      let end = start;
      while (end < offset + 1 + length && message[end] !== 0) end++;
      const sql = decoder.decode(message.subarray(start, end));
      const functions = [
        ...sql.matchAll(/\bjoumble\.([a-z_][a-z0-9_]*)\s*\(/gi),
      ]
        .map((match) => match[1].toLowerCase())
        .sort();
      const keyword = /^\s*([a-z]+)/i.exec(sql)?.[1]?.toLowerCase() ?? "other";
      families.add(functions.length ? functions.join("+") : keyword);
    }
    offset += 1 + length;
  }
  return { family: [...families].sort().join("+") || "protocol", statements };
}

export function countBackendFrames(buffer: Uint8Array) {
  const frames: SqlByteCounts["frames"] = {};
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 5 > buffer.length) throw new Error("unframed_backend_bytes");
    const type = String.fromCharCode(buffer[offset]);
    const length = new DataView(
      buffer.buffer,
      buffer.byteOffset + offset + 1,
      4,
    ).getInt32(0);
    const bytes = length + 1;
    if (length < 4 || offset + bytes > buffer.length)
      throw new Error("invalid_backend_frame_length");
    const entry = (frames[type] ??= { count: 0, bytes: 0 });
    entry.count++;
    entry.bytes += bytes;
    offset += bytes;
  }
  return frames;
}

function add(
  counts: SqlByteCounts,
  sent: number,
  received: number,
  statements: number,
  frames: SqlByteCounts["frames"],
) {
  counts.frontendBytes += sent;
  counts.backendBytes += received;
  counts.exchanges++;
  counts.statements += statements;
  counts.errorFrames += frames.E?.count ?? 0;
  counts.maxBackendExchangeBytes = Math.max(
    counts.maxBackendExchangeBytes,
    received,
  );
  for (const [type, frame] of Object.entries(frames)) {
    const target = (counts.frames[type] ??= { count: 0, bytes: 0 });
    target.count += frame.count;
    target.bytes += frame.bytes;
  }
}

/**
 * PGlite's normal streaming parser consumes raw buffers before returning them.
 * For this local meter only, use its equivalent buffered parser, then observe the
 * real buffer before the original wrapper returns or throws. This preserves its
 * SQL errors, notices, transaction management, parameters and returned messages.
 * The buffering overhead is local; this is not a cloud latency benchmark.
 */
export function instrumentSqlBytes(db: PGlite) {
  const context = new AsyncLocalStorage<string>();
  const originalRaw = db.execProtocolRaw;
  const originalStream = db.execProtocolStream;
  const originalBuffered = db.execProtocol.bind(db);
  let total = empty();
  let categories: Record<string, SqlByteCounts> = {};
  let families: Record<string, SqlByteCounts> = {};
  const measuredRaw: typeof db.execProtocolRaw = async (message, options) => {
    const response = await originalRaw.call(db, message, options);
    const frames = countBackendFrames(response);
    const { family, statements } = frontendFamily(message);
    const category = context.getStore() ?? "uncategorized";
    const items = [
      total,
      (categories[category] ??= empty()),
      (families[family] ??= empty()),
    ];
    for (const item of items)
      add(item, message.byteLength, response.byteLength, statements, frames);
    return response;
  };
  const measuredStream: typeof db.execProtocolStream = async (
    message,
    options,
  ) => (await originalBuffered(message, options)).messages;
  db.execProtocolRaw = measuredRaw;
  db.execProtocolStream = measuredStream;
  return {
    run<T>(category: string, fn: () => Promise<T>) {
      return context.run(category, fn);
    },
    reset() {
      total = empty();
      categories = {};
      families = {};
    },
    snapshot() {
      return structuredClone({
        metric: "postgresBackendBytesLocal",
        total,
        categories,
        families,
        billingEquivalent: false,
        excludes: [
          "Neon proxy/HTTP/WebSocket/TLS envelopes",
          "remote connection authentication/startup",
          "logical replication and other background traffic",
        ],
      });
    },
    detach() {
      if (db.execProtocolRaw === measuredRaw) db.execProtocolRaw = originalRaw;
      if (db.execProtocolStream === measuredStream)
        db.execProtocolStream = originalStream;
    },
  };
}
