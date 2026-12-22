# Sentinel Agents — Website

The interactive learning portal for the **Sentinel Agents** series: read the full
Main Book and Companion Workbook online, work through the multi-part engineering
tutorial series, play the 3D **Packet Defense** simulation game, and manage your
own learning library with the content uploader.

Built with **React 19 + Vite 7 + TypeScript + Tailwind CSS 4 + shadcn-style UI
components + React Three Fiber**.

---

## Quick start

```bash
cd website
npm ci          # deterministic install from the committed package-lock.json
npm run dev     # start the dev server (http://localhost:5173)
```

Or with a plain install:

```bash
cd website
npm install
npm run dev
```

## Production build & local verification (GitHub Pages parity)

The site is designed to work under a **sub-path** (GitHub Pages project sites),
a **root path**, and locally with no changes. `vite.config.ts` reads the base
from the `VITE_BASE` environment variable and defaults to `/`:

```bash
# Simulate the exact GitHub Pages sub-path, then serve the build:
VITE_BASE=/sentinel-agents/ npm run build
npx serve dist -s
# open http://localhost:3000/sentinel-agents/
```

```bash
# Root-path build (works the same way when VITE_BASE is unset):
npm run build
npx serve dist -s
# open http://localhost:3000/
```

The build also copies `dist/index.html` to `dist/404.html` so deep links such as
`/tutorials/part-04-agent-core` resolve correctly on GitHub Pages (SPA fallback).

## Deployment

`.github/workflows/deploy-pages.yml` (at the repository root) deploys the site
to GitHub Pages:

- Works when the **whole monorepo** is pushed (it builds `website/`), and also
  when **only the `website/` folder** is copied into its own repository (it
  detects that there is no `website/` sub-directory and builds the root).
- Injects `VITE_BASE=/${{ github.event.repository.name }}/` so asset URLs,
  the router basename, and content fetches all resolve under the project path.
- Uses `npm ci` with npm caching against `website/package-lock.json`, which is
  committed and kept in sync with `package.json`.

To deploy: push the repository, then in GitHub choose **Settings → Pages →
Build and deployment → Source: GitHub Actions**. The site appears at
`https://<user>.github.io/<repo-name>/`.

## Content model

All seeded learning content lives in `public/content/` and is fetched at
runtime (all fetches are base-aware):

| Path | Contents |
| --- | --- |
| `content/manifest.json` | Library manifest (books, PDFs, tutorials, comics, videos, stories, docs) |
| `content/books/main-book.json` | Full Main Book, structured as chapters → sections → typed blocks |
| `content/books/companion-workbook.json` | Full Companion Workbook in the same block format |
| `content/books/main-book.pdf` | Downloadable Main Book PDF |
| `content/books/companion-workbook.pdf` | Downloadable Companion Workbook PDF |
| `content/tutorials/part-*.md` | The complete tutorial series as Markdown |
| `content/comics/*.png` | Concept cartoons (also embedded in the books) |
| `content/videos/*.mp4` | Sample demo video |
| `content/stories/*.json` | SOC "war stories" (sample data) |

Uploads from the **Library → Uploader** are stored in the browser's IndexedDB
(files as Blobs) together with user manifest entries; **Export manifest**
produces a JSON file you can commit back to the repo under
`public/content/`, and **Import manifest** restores one.

## Tech notes

- Router: `BrowserRouter` with `basename={import.meta.env.BASE_URL}` — never
  hard-coded, so the site works at any base path.
- `vite.config.ts`: `base: process.env.VITE_BASE ?? "/"`.
- The 3D game uses `@react-three/fiber` + `@react-three/drei` and is fully
  self-contained (no external assets).
- Global search covers books, workbook, tutorials, stories, and library items.
