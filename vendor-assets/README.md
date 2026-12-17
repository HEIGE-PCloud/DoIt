# Browser assets

Hugo downloads and verifies the libraries, icons and supporting files used by
the site. A cold build needs access to jsDelivr unless matching local files
are available. Hugo caches downloads. MathJax includes fonts and dynamically
loaded extensions, so it can take longer on a cold cache.

- Set `params.dependencies.npmBase` to use another build-time mirror serving
  `<base>/<package>@<version>/<path>`. Hugo's HTTP allowlist must permit it.
- Set `params.cdn.baseURL` for direct browser delivery in production.
  Direct CDN URLs bypass build-time checks. Inline icons still need their
  source files at build time.
- Valine loads built-in emoji images in the browser from `params.cdn.baseURL`
  or jsDelivr by default. Hugo and Nix skip these images. The manifest pins
  each set's version and directory without individual PNG hashes.
- The lock covers static dependencies. Hosted comments, analytics, embeds,
  map services, the optional polyfill service and other runtime content can
  still make external requests.

## Offline builds

Run `nix build .#browser-assets` in the theme repository while online.
Copy the contents of `result/lib/` with `cp -RL` into the site's `assets/lib/`
before building offline. Refresh those files whenever the lock changes.
The Nix site build and UI tests supply these files automatically and disable
Hugo HTTP access. A checksum mismatch or missing download fails the build.

## Updating assets

Run `nix run .#update-assets` from the repository root. The flake supplies
Node 26. Hugo and Nix read `assets/data/dependencies.json` directly.
Each scheduled or manual workflow run checks for updates once, then opens
or refreshes one PR per changed entry on `update-dependencies/<key>`.
Each PR links to the new npm version and uses the entry's `description`
to explain what the dependency does in DoIt.

Each key names a directory under `assets/lib/`. Set `package` when the npm
name differs from that directory. File keys are local paths, `path` is the
upstream path and `integrity` is the SHA-256 of the original bytes. Use
published files because jsDelivr can generate minified variants on demand.
The optional `cdn` key names a URL override. `cdnPrefix` supplies the remote
directory for an emoji set. `publish` lists companion directories to publish
alongside a file. The updater discovers CSS references and retains explicitly
listed script dependencies.

The updater follows stable releases within each major version (minor for
0.x). Review breaking changes separately. Entries marked `pinned` require a
manual update. These include the Font Awesome 5 sprites, Simple Icons
collection and the copy-tex stylesheet removed from KaTeX. For a name
missing from the collection, supply `assets/lib/simple-icons/icons/<name>.svg`
in your site. Site-level SVG overrides take precedence.

Updates trust jsDelivr for the initial bytes. Review version, file and
license changes before merging. The committed hashes detect later changes
and mismatched mirrors. To check the resolver, run
`node --test tests/dependencies.test.mts` with Hugo on PATH.
