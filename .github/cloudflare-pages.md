# Cloudflare Pages deployment

Build the example site from a checkout with full Git history.

```sh
nix run .#build-example-site -- production
nix run .#build-example-site -- preview
```

The generated site is available at `result/`. An optional second argument changes the output link. Production minifies the site. Preview includes draft posts. A Git bundle provides commit metadata for Hugo, and the checkout commit supplies the build clock. The checked-in Tailwind stylesheet is part of the site source.

The example site renders Bluesky and X embeds in the browser and links directly to remote images. Keep new demo content free of build-time HTTP requests so it can render in the Nix sandbox.

## Deployment and cutover

GitHub Actions publishes previews for same-repository pull requests to `pr-<number>.hugodoit.pages.dev`. Fork PRs build an artifact for inspection. The workflow shows the live URL in the deployment environment and job summary.

1. Verify the repository's `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` Actions secrets by deploying a PR preview. The token needs **Cloudflare Pages Edit** permission scoped to the account that owns `hugodoit`.
2. After the preview is verified and the workflow is on `main`, set the repository Actions variable `CLOUDFLARE_PAGES_PRODUCTION` to `true`. Run **Cloudflare Pages Direct Deploy** on `main` and verify the production site.
3. In the existing Cloudflare Pages project's **Settings → Build → Branch control**, turn off automatic production deployments and select **None** for preview branches. Retire the hosted build command and the dashboard Hugo and Node version overrides. Keep the production branch set to `main`.

If the production switch needs to be reversed, unset `CLOUDFLARE_PAGES_PRODUCTION` and restore the hosted build settings while the legacy npm preview command is available.
