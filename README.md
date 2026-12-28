# ahmet-keles.github.io

Personal portfolio site for Ahmet Keles — Computer Science @ UT Dallas,
focused on backend and distributed systems. Served by GitHub Pages at
[ahmet-keles.github.io](https://ahmet-keles.github.io/).

## Stack

Static HTML and CSS with one small JavaScript module. No framework, no build
step, no dependencies, no analytics. Files are served exactly as they are
committed.

```
index.html                        the whole site: one landing page
404.html                          not-found page (GitHub Pages serves it automatically)
sitemap.xml, robots.txt           crawler hints; add new pages to the sitemap
assets/og.png                     link-preview image (1200x630) referenced by every page
assets/Ahmet-Keles-Resume.pdf     resume PDF linked from the homepage
kmap-looper/                      K-Map Looper tool (single file, no dependencies) and its preview image
logic/                            Logic Diagram Tool (single file, no dependencies) and its preview image
assets/home.css                   homepage styles (colour is used only for system state: done, waiting, failed)
assets/home.js                    the four project models on the homepage (ES module, no dependencies)
assets/styles.css                 styles for the 404 page
assets/site.js                    theme toggle for the 404 page (ES module)
assets/favicon.svg                favicon
```

### Platform features it relies on

The CSS is written against the current platform rather than against a
preprocessor, so a few things work differently from an older stylesheet:

| Feature | What it does here |
| --- | --- |
| `@layer` | `reset, base, layout, components, article, utilities` — cascade order is declared once, so no rule needs `!important` |
| `light-dark()` | One palette instead of three duplicated blocks. Themes switch by setting `color-scheme`, which `[data-theme]` on `<html>` controls |
| Nesting | Each component's rules, including its own media and container queries, live in one block |
| Container queries | Cards reflow on the width of `.section` / `.page`, not the viewport. Viewport media queries are left for genuinely viewport-level things like the header |
| `:has()` | `.project-tool` goes two-column only when it actually has a screenshot |
| `@view-transition` | Cross-document transitions between pages, and a cross-fade on the theme toggle |
| `@property` | `kmap-looper` registers `--l1`–`--l6` as `<color>`. Without registration, `getComputedStyle().getPropertyValue()` hands back the literal `light-dark(...)` text, which canvas cannot parse |

All of it degrades: without JavaScript the pages render and navigate
normally and the theme follows the operating system (the toggle hides
itself rather than sitting there dead), and without view transitions
navigation simply happens with no animation. `prefers-reduced-motion` turns
off smooth scrolling, transitions, and view transitions.

## Updating the resume

Overwrite `assets/Ahmet-Keles-Resume.pdf`; the Resume buttons in the hero and
Contact sections link to that path.

## Local preview

Any static file server works. From the repository root:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly in a browser mostly works — all paths are
relative — but use the server if you are touching JavaScript. `assets/site.js`
is an ES module, and browsers block module fetches from `file://` pages under
CORS (the origin is `null`), so over `file://` the theme toggle is hidden and
nav highlighting is inactive. The pages themselves render fine and the theme
still follows the operating system, because the pre-paint script in each
`<head>` is a classic inline script.

## Deployment

GitHub Pages serves the repository root of the `main` branch (this is the
default for a `<username>.github.io` repository — no build workflow and no
configuration are needed). Merging to `main` deploys. Because there is no
build step, what is committed is exactly what is served.

If Pages settings were ever changed: Settings → Pages → Source should be
"Deploy from a branch", branch `main`, folder `/ (root)`.
