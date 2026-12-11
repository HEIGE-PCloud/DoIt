# Building the example site

Run `nix build .#exampleSite` for minified production output or
`nix build .#exampleSitePreview` for an unminified preview with drafts.
Serve the resulting `result/` directory as a static site.

Both builds use the checked-in CSS and the locked Hugo package. They leave
remote images at their original URLs and replace X and Bluesky embeds with
links. These overrides only apply inside the Nix build.

A flake source has no Git history. To include Hugo commit links and Git
dates as in CI, run the following from a full checkout. The evaluator uses
`--impure` to read the bundle path. Nix copies the bundle into the store as
an explicit input to the sandboxed build.

```sh
history_dir=$(mktemp -d)
git bundle create "$history_dir/history.bundle" HEAD
DOIT_GIT_BUNDLE="$history_dir/history.bundle" nix build --impure .#exampleSitePreview
```

## Cloudflare Pages cutover

1. Confirm that the Actions secrets `CLOUDFLARE_ACCOUNT_ID` and
   `CLOUDFLARE_API_TOKEN` refer to the account owning `hugodoit`. The
   [token](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)
   needs Account → Cloudflare Pages → Edit scoped to that account.
2. Keep the hosted build enabled while testing a same-repository PR.
   Follow the GitHub deployment link to `https://pr-<number>.hugodoit.pages.dev`.
   Check both languages, a page's commit link and the draft at
   `/person-tests/`. Confirm that Cloudflare lists the PR head SHA.
3. After verifying the preview, confirm that the project's production
   branch is `main`. Set the Actions repository variable
   `CLOUDFLARE_PAGES_PRODUCTION` to `true` before merging. Verify the
   main upload and check that the draft is absent.
4. Under [Settings → Build → Branch control](https://developers.cloudflare.com/pages/configuration/git-integration/#disable-automatic-deployments),
   disable automatic production deployments and set preview branches to None.
   Remove the hosted build command and the Hugo and Node version overrides.
   Keep the Git integration connected.

To roll back, unset the production variable and restore the hosted build
settings and branch controls.
