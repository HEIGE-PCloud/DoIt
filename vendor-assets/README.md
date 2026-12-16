# Browser assets

Hugo downloads ECharts and KaTeX when a page uses them. The first build needs
access to jsDelivr unless matching local assets are available. Set
`params.dependencies.npmBase` to use another mirror serving
`<base>/<package>@<version>/<path>`. Keep Hugo's HTTP allowlist in mind.

The default path verifies SHA-256 before transforming or publishing files.
A missing download or a mismatch fails the build. If a cached download is
corrupt, rebuild with a fresh Hugo cache directory. Explicit runtime CDN
URLs bypass the build-time resolver. Set `params.cdn.baseURL` to an npm CDN
to deliver mapped files directly to browsers in production.

In `assets/data/dependencies.json`, a locked file's `cdn` key names its URL
override. A stylesheet's `publish` prefix selects companion files to verify
and publish beside it. Packages with only a top-level `cdn` map retain their
previous CDN versions and paths. Their local files still ship with the theme.

## Offline builds

Run `nix build .#browser-assets` in the theme repository while online.
Copy the contents of `result/lib/` with `cp -RL` into the site's `assets/lib/` before
building offline. Refresh those files whenever the lock changes. The Nix
example site build supplies them automatically and disables Hugo HTTP access.

## Updating assets

Run `nix run .#update-assets` from the repository root. The flake supplies
Node 26. The scheduled workflow runs the same app and opens one PR for
changes. For each new release the script downloads files from jsDelivr and records
their SHA-256 hashes in `assets/data/dependencies.json`. It discovers KaTeX
fonts from the new stylesheet. Hugo and Nix read this file directly.

Review version and file changes before merging. Updates trust jsDelivr for
the initial bytes. The committed hashes detect later changes and mismatched
mirrors. The updater leaves unchanged versions pinned.

Macarons uses upstream `theme/macarons.js` because the CDN generates the
minified variant dynamically. Hugo minifies it after verification.
The local copy-tex selection stylesheet is retained separately.
The root `dependencies.json` and scheduled updater still manage other libraries.

Run `node --test tests/dependencies.test.mts` with Hugo on PATH to test the resolver.
