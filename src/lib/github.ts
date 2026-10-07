import { mkdir, readFile, writeFile } from "node:fs/promises";
import { DISCOVERY, EXCLUDE, GITHUB_TOKEN, LIMIT, ORG, PREFIX, TOPIC } from "../config";

const API = "https://api.github.com";

export interface GhRepo {
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  topics?: string[];
  archived: boolean;
  fork: boolean;
  disabled: boolean;
  pushed_at: string;
  stargazers_count: number;
  has_issues: boolean;
  license: { spdx_id: string | null; name: string } | null;
  default_branch: string;
}

export interface GhRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string | null;
  assets: { name: string; browser_download_url: string; size: number }[];
}

export interface RawPlugin {
  repo: GhRepo;
  release: GhRelease | null;
  readme: { path: string; markdown: string } | null;
}

async function gh<T>(path: string, opts: { allow404?: boolean } = {}): Promise<T | null> {
  const res = await fetch(`${API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "jcore-plugins-site",
      ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
    },
  });
  if (res.status === 404 && opts.allow404) return null;
  if (!res.ok) {
    const hint =
      res.status === 403 || res.status === 429
        ? " (rate limited? Set GITHUB_TOKEN to raise the limit from 60 to 5000 requests per hour.)"
        : "";
    throw new Error(`GitHub API ${res.status} for ${path}${hint}`);
  }
  return (await res.json()) as T;
}

async function listRepos(): Promise<GhRepo[]> {
  const all: GhRepo[] = [];
  for (let page = 1; ; page++) {
    const batch = (await gh<GhRepo[]>(`/orgs/${ORG}/repos?type=public&per_page=100&page=${page}`)) ?? [];
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all
    .filter((r) => !r.archived && !r.disabled && !EXCLUDE.includes(r.name))
    .filter((r) => (DISCOVERY === "topic" ? r.topics?.includes(TOPIC) : r.name.startsWith(PREFIX)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, LIMIT);
}

async function loadReadme(repo: string) {
  const r = await gh<{ path: string; content: string }>(`/repos/${ORG}/${repo}/readme`, { allow404: true });
  if (!r) return null;
  return { path: r.path, markdown: Buffer.from(r.content, "base64").toString("utf8") };
}

async function mapPool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// Local dev convenience: keep the raw API data on disk for 15 minutes so
// that restarting the dev server doesn't burn through the rate limit.
// Disabled on CI, where every build should be fresh.
const CACHE_FILE = ".cache/github.json";
const CACHE_TTL_MS = 15 * 60 * 1000;
const cacheKey = JSON.stringify([ORG, DISCOVERY, TOPIC, PREFIX, EXCLUDE, LIMIT]);
const cacheEnabled = !process.env.CI && !process.env.JCORE_NO_CACHE;

async function readCache(): Promise<RawPlugin[] | null> {
  if (!cacheEnabled) return null;
  try {
    const c = JSON.parse(await readFile(CACHE_FILE, "utf8"));
    if (c.key === cacheKey && Date.now() - c.at < CACHE_TTL_MS) return c.data;
  } catch {}
  return null;
}

async function writeCache(data: RawPlugin[]) {
  if (!cacheEnabled) return;
  try {
    await mkdir(".cache", { recursive: true });
    await writeFile(CACHE_FILE, JSON.stringify({ key: cacheKey, at: Date.now(), data }));
  } catch {}
}

export async function fetchRawPlugins(): Promise<RawPlugin[]> {
  // Offline development: point JCORE_FIXTURE at a JSON file containing RawPlugin[].
  if (process.env.JCORE_FIXTURE) return JSON.parse(await readFile(process.env.JCORE_FIXTURE, "utf8"));

  const cached = await readCache();
  if (cached) return cached;

  const repos = await listRepos();
  // Any error other than a 404 aborts the build on purpose: it is better to
  // keep the previous deployment than to publish a half-empty site.
  const data = await mapPool(repos, 6, async (repo): Promise<RawPlugin> => {
    const [release, readme] = await Promise.all([
      gh<GhRelease>(`/repos/${ORG}/${repo.name}/releases/latest`, { allow404: true }),
      loadReadme(repo.name),
    ]);
    return { repo, release, readme };
  });

  await writeCache(data);
  return data;
}
