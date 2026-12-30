# JCORE site

The site at [jcore.fi](https://jcore.fi): a short introduction to J&Co Digital's JCORE
theme and tools, and a directory of every JCORE WordPress plugin in the `JCO-Digital`
GitHub organisation. For each plugin it shows the latest release, a download link and the
repository's README as the info page. Built with [Astro](https://astro.build) and
deployed to GitHub Pages.

The directory is read from the GitHub API at build time. The introduction is plain text in
`src/pages/index.astro`. There is no database and no
server to maintain.

## How plugins get listed

Add the **`jcore-plugin`** topic to a public repository (repo page, the gear icon next
to "About", Topics). It appears on the site at the next build. Remove the topic to
unlist it. Archived repos are always skipped.

| Repo has...                      | Site shows...                                                |
| -------------------------------- | ------------------------------------------------------------ |
| a published release              | version, date, release notes, download button                |
| a zip attached to the release    | that zip as the download (`jcore-foo*.zip` is preferred)     |
| a release with no zip attached   | GitHub's source archive, with a note saying so               |
| no release                       | "No release", no download                                    |
| no README                        | a short placeholder on the page                              |
| a repo description               | used as the one-line description                             |
| no repo description              | the README's first paragraph is used (and removed from body) |

The page title comes from the README's first `# Heading` when it is 50 characters or
shorter, otherwise from the repo name.

## Local development

Requires Node 22.12 or newer.

```sh
npm install
export GITHUB_TOKEN=ghp_...   # any token, no scopes needed. Without one you get 60 API calls/hour.
npm run dev
```

Useful environment variables:

| Variable            | Default                                  | Purpose                                                        |
| ------------------- | ---------------------------------------- | -------------------------------------------------------------- |
| `GITHUB_TOKEN`      | none                                     | Raises the API rate limit.                                     |
| `JCORE_ORG`         | `JCO-Digital`                            | Organisation to list.                                          |
| `JCORE_TOPIC`       | `jcore-plugin`                           | Topic that opts a repo in.                                     |
| `JCORE_DISCOVERY`   | `topic`                                  | Set to `prefix` to list every repo named `jcore-*` instead. Handy before the topics are added. |
| `JCORE_EXCLUDE`     | `jcore-plugin-template,jcore-vue-plugin-template` | Comma separated repos that are never listed.          |
| `JCORE_LIMIT`       | none                                     | Only process the first N repos (quick tests).                  |
| `JCORE_FIXTURE`     | none                                     | Path to a JSON file to use instead of the API (offline work).  |
| `JCORE_NO_CACHE`    | none                                     | Skip the 15 minute local cache in `.cache/`.                   |

Try it before adding any topics:

```sh
JCORE_DISCOVERY=prefix npm run dev
```

## Deploying

1. Push this folder to a repository in the organisation, for example `JCO-Digital/plugins`.
2. In the repository go to **Settings, Pages** and set **Source** to **GitHub Actions**.
3. Run the **Deploy site** workflow once (Actions tab, Run workflow), or push to `main`.

The site is served at `https://jcore.fi/`, the custom domain set under **Settings,
Pages**. To change the domain, update `SITE_URL` in `.github/workflows/deploy.yml` as
well. To use the plain GitHub Pages address instead, set `SITE_URL` to
`https://jco-digital.github.io` and `BASE_PATH` to `/<repo-name>`.

The workflow runs on every push, nightly at 04:00 UTC, on demand, and when a plugin
repo announces a release (below).

### Update the site right after a release

The nightly build is enough for most uses. To make the site update within a minute or
two of a release, add this step to the end of each plugin's release workflow:

```yaml
      - name: Tell the plugin site to rebuild
        run: |
          curl -fsS -X POST \
            -H "Accept: application/vnd.github+json" \
            -H "Authorization: Bearer ${{ secrets.PLUGIN_SITE_TOKEN }}" \
            https://api.github.com/repos/JCO-Digital/<site-repo>/dispatches \
            -d '{"event_type":"plugin-released"}'
```

`PLUGIN_SITE_TOKEN` should be an organisation secret holding a fine-grained token (or
GitHub App token) with **Contents: read and write** on the site repository. The default
`GITHUB_TOKEN` cannot trigger workflows in other repositories.

## What the build does with READMEs

- Relative images and links are rewritten to point at GitHub (`raw.githubusercontent.com`
  for images, `github.com/.../blob/HEAD/` for links), resolved from the README's own folder.
- Links to other listed plugins' repositories become links to their pages on this site.
- External links open in a new tab.
- The HTML is sanitised: scripts, iframes and event handlers are removed. Plain HTML that
  GitHub READMEs commonly use (`<details>`, `<picture>`, `<img width>`, `align`) is kept.
- If any GitHub API call fails (other than "no release" or "no README"), the build fails.
  That is deliberate: the previous deployment stays up instead of a half-empty site replacing it.

## `plugins.json`

The build also publishes `/plugins.json` with slug, name, version, release date and
download URL for every plugin. It is meant for tooling, for example a WordPress update
checker. It reflects the same data as the pages.

## Layout

```
src/config.ts            org, topic and discovery settings
src/lib/github.ts        GitHub REST calls (repos, latest release, README)
src/lib/markdown.ts      README rendering, link rewriting, sanitising
src/lib/plugins.ts       turns raw API data into what the pages use
src/pages/index.astro    introduction and filterable plugin list
src/pages/plugins/[slug].astro   one page per plugin
src/pages/plugins.json.ts        machine-readable list
src/styles/global.css    all styling (light and dark)
```
