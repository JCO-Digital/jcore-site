import { ORG, url } from "../config";
import { fetchRawPlugins, type RawPlugin } from "./github";
import { renderNotes, renderReadme } from "./markdown";

export interface Plugin {
  /** Repo name, also the URL slug. */
  slug: string;
  /** Display name: the README's top heading when it is short, else the repo name. */
  title: string;
  description: string;
  repoUrl: string;
  issuesUrl: string | null;
  homepage: string | null;
  license: string | null;
  pushedAt: string;
  readmeHtml: string | null;
  release: {
    tag: string;
    version: string;
    name: string | null;
    publishedAt: string | null;
    url: string;
    notesHtml: string | null;
    downloadUrl: string;
    /** "asset" = a zip attached to the release, "source" = GitHub's source archive. */
    downloadKind: "asset" | "source";
    downloadSize: number | null;
  } | null;
}

function pickDownload(raw: RawPlugin) {
  const rel = raw.release!;
  const zips = rel.assets.filter((a) => a.name.toLowerCase().endsWith(".zip"));
  const asset = zips.find((a) => a.name.toLowerCase().startsWith(raw.repo.name.toLowerCase())) ?? zips[0];
  if (asset) return { url: asset.browser_download_url, kind: "asset" as const, size: asset.size };
  return {
    url: `${raw.repo.html_url}/archive/refs/tags/${encodeURIComponent(rel.tag_name)}.zip`,
    kind: "source" as const,
    size: null,
  };
}

async function normalize(raw: RawPlugin, known: Set<string>): Promise<Plugin> {
  const { repo, release, readme } = raw;
  const rendered = readme
    ? await renderReadme(readme.markdown, {
        org: ORG,
        repo: repo.name,
        path: readme.path,
        consumeSummary: !repo.description?.trim(),
        localHref: (name) => (known.has(name.toLowerCase()) ? url(`plugins/${name}/`) : null),
      })
    : null;

  const title = rendered?.title && rendered.title.length <= 50 ? rendered.title : repo.name;

  let rel: Plugin["release"] = null;
  if (release) {
    const dl = pickDownload(raw);
    rel = {
      tag: release.tag_name,
      version: release.tag_name.replace(/^v(?=\d)/i, ""),
      name: release.name && release.name !== release.tag_name ? release.name : null,
      publishedAt: release.published_at,
      url: release.html_url,
      notesHtml: release.body?.trim() ? await renderNotes(release.body) : null,
      downloadUrl: dl.url,
      downloadKind: dl.kind,
      downloadSize: dl.size,
    };
  }

  return {
    slug: repo.name,
    title,
    description: repo.description?.trim() || rendered?.summary || "",
    repoUrl: repo.html_url,
    issuesUrl: repo.has_issues ? `${repo.html_url}/issues` : null,
    homepage: repo.homepage?.trim() || null,
    license: repo.license?.spdx_id && repo.license.spdx_id !== "NOASSERTION" ? repo.license.spdx_id : repo.license?.name ?? null,
    pushedAt: repo.pushed_at,
    readmeHtml: rendered?.html ?? null,
    release: rel,
  };
}

let memo: Promise<Plugin[]> | undefined;

/** Fetched once per build and shared by every page. */
export function getPlugins(): Promise<Plugin[]> {
  memo ??= (async () => {
    const raws = await fetchRawPlugins();
    const known = new Set(raws.map((r) => r.repo.name.toLowerCase()));
    const plugins = await Promise.all(raws.map((r) => normalize(r, known)));
    return plugins.sort((a, b) => a.slug.localeCompare(b.slug));
  })();
  return memo;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export function formatDate(iso: string | null): string {
  return iso ? dateFmt.format(new Date(iso)) : "";
}

export function formatSize(bytes: number | null): string {
  if (!bytes) return "";
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
