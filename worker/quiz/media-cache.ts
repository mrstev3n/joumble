export interface ImmutableQuizMediaRef {
  id: string;
  version: number;
}

/** Server-only bytes cache. Caller must check actor and phase visibility BEFORE get.
 * An ID/version is immutable; this cache is never an authorization decision. */
export class ImmutableQuizMediaCache<T> {
  private readonly values = new Map<string, { value: T; bytes: number }>();
  private readonly pending = new Map<string, Promise<T>>();
  private bytes = 0;
  private readonly maxBytes: number;
  private readonly maxEntries: number;
  private readonly load: (ref: ImmutableQuizMediaRef) => Promise<T>;

  constructor(
    load: (ref: ImmutableQuizMediaRef) => Promise<T>,
    options: { maxBytes?: number; maxEntries?: number } = {},
  ) {
    this.load = load;
    this.maxBytes = Math.max(0, options.maxBytes ?? 8 * 1024 * 1024);
    this.maxEntries = Math.max(0, options.maxEntries ?? 128);
  }

  get(ref: ImmutableQuizMediaRef): Promise<T> {
    if (
      typeof ref.id !== "string" ||
      !ref.id ||
      !Number.isSafeInteger(ref.version) ||
      ref.version < 1
    )
      return Promise.reject(new Error("invalid_media"));
    const key = `${ref.id}:${ref.version}`;
    const cached = this.values.get(key);
    if (cached) {
      this.values.delete(key);
      this.values.set(key, cached);
      return Promise.resolve(structuredClone(cached.value));
    }
    let work = this.pending.get(key);
    if (!work) {
      work = this.load({ id: ref.id, version: ref.version }).then((value) => {
        const bytes = new TextEncoder().encode(
          JSON.stringify(value),
        ).byteLength;
        if (bytes <= this.maxBytes && this.maxEntries > 0) {
          while (
            this.values.size &&
            (this.bytes + bytes > this.maxBytes ||
              this.values.size >= this.maxEntries)
          ) {
            const oldest = this.values.keys().next().value!;
            this.bytes -= this.values.get(oldest)!.bytes;
            this.values.delete(oldest);
          }
          const stored = structuredClone(value);
          this.values.set(key, { value: stored, bytes });
          this.bytes += bytes;
        }
        return value;
      });
      this.pending.set(key, work);
      const pending = work;
      void work
        .finally(() => {
          if (this.pending.get(key) === pending) this.pending.delete(key);
        })
        .catch(() => {});
    }
    return work.then((value) => structuredClone(value));
  }

  stats() {
    return {
      bytes: this.bytes,
      entries: this.values.size,
      pending: this.pending.size,
    };
  }
}
