# Aquariz — aquariz.in

Static website for Aquariz (home) and Flanora (`/flanora/`).
Plain HTML, CSS and JavaScript — no build step, no framework, no Worker needed.

## Deploy on Cloudflare Pages (GitHub connected)

1. Push the **contents of this folder** to the root of your GitHub repo
   (so `index.html` sits at the repo root, not inside a subfolder).
2. In Cloudflare Pages, keep the build settings empty:
   - Framework preset: **None**
   - Build command: *(leave blank)*
   - Build output directory: `/` (or blank / root)
3. Deploy. `aquariz.in` serves `index.html`; `aquariz.in/flanora/`
   serves `flanora/index.html` automatically.

No Cloudflare Worker file is included because a static Pages site does not
need one — `_headers` and `_redirects` in this folder are read natively by
Cloudflare Pages for security headers, caching and the `/flanora` redirect.

## Structure

```
index.html                  Aquariz home page
flanora/index.html          Flanora product page  ->  /flanora/
404.html                    Not-found page (Pages serves it automatically)
assets/css/styles.css       All styling (one file, both pages)
assets/js/main.js           Menu, header, scroll reveal (site works without it)
assets/img/flanora-jar.jpg  Product photo — replace this file to swap the photo
assets/img/favicon.svg      Site icon
assets/fonts/               Self-hosted Fraunces + Inter (woff2, SIL OFL)
_headers                    Cloudflare Pages headers + caching
_redirects                  /flanora -> /flanora/
robots.txt, sitemap.xml     Search engines
```

## Editing later

- **Text:** edit `index.html` / `flanora/index.html` directly.
- **Colours/type:** the palette lives at the top of `assets/css/styles.css`
  under `:root` (cream + deep green from the Flanora label).
- **Product photo:** overwrite `assets/img/flanora-jar.jpg` (portrait works best).
- **Contact details:** search both HTML files for `62387` / `aquariz.official`
  if the phone or email ever changes.
- Fonts are self-hosted in `assets/fonts/` — the site makes no external
  requests at all, so it loads fast and works even if Google Fonts is blocked.
