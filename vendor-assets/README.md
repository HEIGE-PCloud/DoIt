# Browser assets

Hugo downloads ECharts and KaTeX when a page uses them. The first build needs
access to jsDelivr unless matching local assets are available. Set
`params.dependencies.npmBase` to use another mirror serving
`<base>/<package>@<version>/<path>`. Keep Hugo's HTTP allowlist in mind.

The default path verifies SHA-256 before transforming or publishing files.
A missing download or a mismatch fails the build. If a cached download is
corrupt, rebuild with a fresh Hugo cache directory. Explicit runtime CDN
URLs bypass the build-time resolver.

## Offline builds

Run `nix build .#browser-assets` in the theme repository while online.
Copy the contents of `result/lib/` into the site's `assets/lib/` before
building offline. Refresh those files whenever the lock changes. The Nix
example site build supplies them automatically and disables Hugo HTTP access.

## Updating the lock

Dependabot maintains exact versions and archive integrity in this private npm
project. On an upgrade branch, run from the repository root:

```sh
nix build .#browser-assets && cp result/dependencies.json assets/data/
```

Review and commit the generated file on the same branch. The site build
rejects a stale manifest. Nix verifies the npm tarballs, then `extract.py`
reads the browser files and all font URLs in KaTeX CSS without installing
packages or running lifecycle scripts. Check upstream license and notice
changes when upgrading.

Macarons uses upstream `theme/macarons.js` because the CDN generates the
minified variant dynamically. Hugo minifies it after verification.
The local copy-tex selection stylesheet is retained separately.
The root `dependencies.json` and scheduled updater still manage other libraries.
