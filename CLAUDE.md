# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

DoIt is a Hugo theme — a template package for the Hugo static site generator. It is not a standalone web app. The `exampleSite/` directory contains a demo Hugo site that uses the theme.

## Commands

Run flake apps from the repository root. Site builds use the full Git history for Hugo commit links. The optional `nix develop` shell provides Hugo, Tailwind CSS and Prettier without installing project dependencies.

```bash
nix run .#dev                       # Hugo and Tailwind watch together
nix run .#server                    # Hugo with drafts
nix run .#server -- production       # Hugo in production mode
nix run .#tailwind                  # Regenerate assets/css/main.css
nix run .#tailwind -- --watch       # Watch templates and styles
nix run .#build-site                # Minified production site in result/
nix run .#build-site -- preview      # Unminified site with drafts in result/
nix run .#format                    # Format with Prettier
nix run .#validate                  # Check preview HTML with Nu, report JSON
nix run .#test-ui                   # Check generated CSS and run Playwright
```

## Architecture

### Directory Layout

- `layouts/` — Hugo HTML templates (the core of the theme)
  - `_partials/` — reusable partials included by other templates
  - `_shortcodes/` — 25+ custom Hugo shortcodes for rich content
  - `_markup/` — render hooks for Markdown elements (links, images, headings, code blocks)
  - `baseof.html`, `home.html`, `page.html`, `section.html`, `taxonomy.html` — top-level page templates
- `assets/` — processed by Hugo pipes
  - `css/` — Tailwind CSS entry point and custom styles
  - `js/` — theme JavaScript
  - `data/dependencies.json` — browser asset versions, paths and hashes managed by `nix run .#update-assets`
  - `lib/` — theme-specific styles for third-party integrations
- `i18n/` — translation strings for 27 languages (TOML files)
- `archetypes/` — content templates for `hugo new` commands
- `static/` — files copied as-is to the output (no processing)
- `exampleSite/` — demo Hugo site; use this to test theme changes

### How It Fits Together

Hugo processes `layouts/` templates, which pull in partials from `_partials/`. Tailwind CLI generates the checked-in `assets/css/main.css`. Hugo serves it with the plain CSS and optional site overrides. Hugo verifies local or downloaded browser assets before publishing. Nix supplies the offline files with `nix build .#browser-assets`. The `exampleSite/` references the theme via a relative path and is deployed to Cloudflare Pages.

### Tailwind CSS

The theme uses Tailwind CSS v4. All classes use the `tw:` prefix (e.g., `tw:flex`, `tw:text-lg`). Use utilities in templates and plain CSS for generated Markdown and third-party markup. Both use the shared variables in `assets/css/tokens.css`. Run `nix run .#tailwind` after changing utilities in templates or the Tailwind entry point, and include the resulting `main.css` changes.

### Testing

Playwright runs `tests/ui.spec.ts` in Chromium. It builds `tests/fixtures/site/` once in a temporary directory and serves the generated output on port 4173. The same suite runs on pull requests to main via `.github/workflows/playwright.yml`.
