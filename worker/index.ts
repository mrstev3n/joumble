import { createClient } from "@supabase/supabase-js";
import { createApi } from "./api.ts";
import { createNeonBackend, purgeChallengeData, type NeonEnv } from "./neon.ts";
interface Env extends NeonEnv {
  BACKEND?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  ENVIRONMENT?: string;
  ASSETS: Fetcher;
}
export function isPublishableKey(key: string | undefined) {
  if (!key) return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  try {
    return (
      JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))
        .role === "anon"
    );
  } catch {
    return false;
  }
}
export default {
  /** Cron: keeps the promise made in the privacy policy even on quiet days. */
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ) {
    if (env.BACKEND === "neon" && env.NEON_DATABASE_URL)
      ctx.waitUntil(purgeChallengeData(env.NEON_DATABASE_URL).then(() => {}));
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (env.BACKEND === "neon")
      return createApi(
        createNeonBackend(env, isPublishableKey(env.SUPABASE_PUBLISHABLE_KEY)),
      ).fetch(request);
    const configured = Boolean(
      env.SUPABASE_URL && isPublishableKey(env.SUPABASE_PUBLISHABLE_KEY),
    );
    const client = (token: string | null) =>
      createClient(env.SUPABASE_URL!, env.SUPABASE_PUBLISHABLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      });
    const app = createApi({
      config: {
        configured,
        mode: "supabase",
        ...(configured
          ? {
              supabaseUrl: env.SUPABASE_URL,
              publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
              turnstileSiteKey: env.TURNSTILE_SITE_KEY,
            }
          : {}),
      },
      verify: async (token) => {
        try {
          const { data, error } = await client(token).auth.getUser(token);
          return !error && Boolean(data.user);
        } catch {
          return false;
        }
      },
      call: async (name, args, token) => {
        const { data, error } = await client(token).rpc(name, args);
        if (error) throw new Error(error.message);
        return data;
      },
    });
    return app.fetch(request);
  },
};
