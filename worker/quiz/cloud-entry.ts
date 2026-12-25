/** Explicit alternate entry for a future authorized quiz cloud rollout.
 * Default wrangler.jsonc still uses worker/index.ts and has no DO binding/migration. */
export { default } from "../index.ts";
export { QuizScheduler } from "./scheduler.ts";
