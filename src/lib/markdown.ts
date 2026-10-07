import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema, type Options as SanitizeSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import { toString } from "mdast-util-to-string";
import type { Root as MdastRoot, Paragraph } from "mdast";
import type { Root as HastRoot, Element } from "hast";

export interface RenderContext {
  org: string;
  repo: string;
  /** Path of the markdown file inside the repo, used to resolve relative links. */
  path: string;
  /** Returns a local URL if the given GitHub repo is one of the listed plugins. */
  localHref: (repoName: string) => string | null;
  /**
   * When the repo has no description, the first paragraph is used as one.
   * Set this to true to also remove it from the body so it isn't shown twice.
   */
  consumeSummary?: boolean;
}

const schema: SanitizeSchema = {
  ...defaultSchema,
  clobberPrefix: "",
  tagNames: [...(defaultSchema.tagNames ?? []), "picture", "source", "details", "summary", "kbd"],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "align"],
    img: [...(defaultSchema.attributes?.img ?? []), "alt", "title", "width", "height"],
    source: ["srcSet", "media", "type"],
    details: ["open"],
  },
};

const ABSOLUTE = /^([a-z][a-z0-9+.-]*:|\/\/)/i;

function resolve(value: string, kind: "raw" | "blob", ctx: RenderContext): string {
  if (!value || value.startsWith("#") || ABSOLUTE.test(value)) return value;
  const base =
    kind === "raw"
      ? `https://raw.githubusercontent.com/${ctx.org}/${ctx.repo}/HEAD/`
      : `https://github.com/${ctx.org}/${ctx.repo}/blob/HEAD/`;
  const dir = ctx.path.includes("/") ? ctx.path.slice(0, ctx.path.lastIndexOf("/") + 1) : "";
  const rel = value.startsWith("/") ? value.slice(1) : dir + value;
  try {
    return new URL(rel, base).toString();
  } catch {
    return value;
  }
}

/** Make README links and images work outside of github.com. */
function rehypeGithubLinks(ctx: RenderContext) {
  const repoUrl = new RegExp(`^https?://github\\.com/${ctx.org}/([^/?#]+)/?$`, "i");
  return (tree: HastRoot) => {
    visit(tree, "element", (node: Element) => {
      const p = node.properties ?? (node.properties = {});
      if (node.tagName === "img" || node.tagName === "source") {
        if (typeof p.src === "string") p.src = resolve(p.src, "raw", ctx);
        if (typeof p.srcSet === "string") {
          p.srcSet = p.srcSet
            .split(",")
            .map((part) => {
              const [u, ...rest] = part.trim().split(/\s+/);
              return [resolve(u, "raw", ctx), ...rest].join(" ");
            })
            .join(", ");
        }
        if (node.tagName === "img") p.loading = "lazy";
      }
      if (node.tagName === "a" && typeof p.href === "string") {
        const href = resolve(p.href, "blob", ctx);
        const m = href.match(repoUrl);
        const local = m ? ctx.localHref(m[1]) : null;
        if (local) {
          p.href = local;
        } else {
          p.href = href;
          if (/^https?:\/\//i.test(href)) {
            p.target = "_blank";
            p.rel = "noopener noreferrer";
          }
        }
      }
    });
  };
}

function firstParagraph(tree: MdastRoot, consume: boolean): string | null {
  for (const [i, node] of tree.children.entries()) {
    if (node.type !== "paragraph") continue;
    const text = toString(node as Paragraph).replace(/\s+/g, " ").trim();
    if (text.length < 20) continue;
    if (text.length > 220) return text.slice(0, 217).trimEnd() + "..."; // too long to be a lede: leave in body
    if (consume) tree.children.splice(i, 1);
    return text;
  }
  return null;
}

async function toHtml(tree: MdastRoot, ctx?: RenderContext): Promise<string> {
  const processor = unified()
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitize, schema)
    .use(rehypeSlug)
    .use(() => (ctx ? rehypeGithubLinks(ctx) : () => {}))
    .use(rehypeStringify);
  const hast = await processor.run(tree);
  return String(processor.stringify(hast as HastRoot));
}

export interface RenderedReadme {
  html: string;
  /** Text of the first top-level H1, which is removed from the body. */
  title: string | null;
  /** First paragraph, handy as a fallback description. */
  summary: string | null;
}

export async function renderReadme(markdown: string, ctx: RenderContext): Promise<RenderedReadme> {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as MdastRoot;

  let title: string | null = null;
  const h1 = tree.children.findIndex((n) => n.type === "heading" && n.depth === 1);
  // Only treat it as the page title if it appears near the top.
  if (h1 !== -1 && h1 <= 2) {
    title = toString(tree.children[h1]).trim() || null;
    tree.children.splice(h1, 1);
  }
  const summary = firstParagraph(tree, ctx.consumeSummary ?? false);
  return { html: await toHtml(tree, ctx), title, summary };
}

/** Release notes: same pipeline, minus the relative-link rewriting. */
export async function renderNotes(markdown: string): Promise<string> {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as MdastRoot;
  return toHtml(tree);
}
