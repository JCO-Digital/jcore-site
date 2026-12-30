/**
 * Site configuration. Everything can be overridden with environment
 * variables, which is mostly useful for local testing.
 */
const env = (key: string): string | undefined =>
  process.env[key] ?? (import.meta.env as Record<string, string | undefined>)[key];

/** GitHub organisation to list repositories from. */
export const ORG = env("JCORE_ORG") ?? "JCO-Digital";

/**
 * How plugins are discovered:
 *  - "topic":  repos with the topic below (default, opt-in per repo)
 *  - "prefix": every repo whose name starts with PREFIX. Handy while
 *              you are still adding topics to the repos.
 */
export const DISCOVERY = (env("JCORE_DISCOVERY") ?? "topic") as "topic" | "prefix";
export const TOPIC = env("JCORE_TOPIC") ?? "jcore-plugin";
export const PREFIX = env("JCORE_PREFIX") ?? "jcore-";

/** Repos that never get listed, even if they match. */
export const EXCLUDE = (env("JCORE_EXCLUDE") ?? "jcore-plugin-template,jcore-vue-plugin-template")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/** Optional cap on the number of repos (useful for testing without a token). */
export const LIMIT = Number(env("JCORE_LIMIT") ?? 0) || undefined;

export const GITHUB_TOKEN = env("GITHUB_TOKEN");

export const SITE_TITLE = "JCORE";

/** The company's name in running text. ORG is only the GitHub handle. */
export const COMPANY = "J&Co Digital";
export const COMPANY_URL = "https://jco.fi/";

/** Build a URL that respects the configured base path. */
export function url(path = ""): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${base}/${path.replace(/^\//, "")}`;
}
