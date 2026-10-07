import { getPlugins } from "../lib/plugins";
import { ORG } from "../config";

/** Machine-readable list, e.g. for update checkers or other tooling. */
export async function GET() {
  const plugins = await getPlugins();
  const body = {
    generated: new Date().toISOString(),
    org: ORG,
    plugins: plugins.map((p) => ({
      slug: p.slug,
      name: p.title,
      description: p.description,
      repository: p.repoUrl,
      license: p.license,
      version: p.release?.version ?? null,
      tag: p.release?.tag ?? null,
      released: p.release?.publishedAt ?? null,
      download_url: p.release?.downloadUrl ?? null,
      download_is_built_asset: p.release ? p.release.downloadKind === "asset" : null,
    })),
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
