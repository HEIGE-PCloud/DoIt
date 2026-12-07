{
  lib,
  runCommand,
  git,
  hugo,
  src,
  gitBundle,
  preview ? false,
}:
runCommand "doit-example-site${lib.optionalString preview "-preview"}"
  { nativeBuildInputs = [ git hugo ]; }
  ''
    # Hugo resolves the theme by directory name, and Git metadata comes from
    # the checkout's HEAD bundle (without the original repository config).
    cp -R "${src}" DoIt
    chmod -R u+w DoIt
    cd DoIt
    git init --quiet
    git bundle unbundle "${gitBundle}" > /dev/null
    revision=$(git bundle list-heads "${gitBundle}" HEAD | cut -d ' ' -f 1)
    git update-ref --no-deref HEAD "$revision"
    git read-tree HEAD

    set -o pipefail
    hugo --source exampleSite --themesDir ../.. --cacheDir "$TMPDIR/hugo-cache" \
      --destination "$out" --clock "$(git show -s --format=%cI HEAD)" --gc \
      ${if preview then "--buildDrafts" else "--minify"} 2>&1 | tee "$TMPDIR/hugo.log"

    # Some shortcodes and images fall back to incomplete output when a
    # remote resource is missing. Treat those cache misses as build errors.
    if grep -qi 'error calling GetRemote' "$TMPDIR/hugo.log"; then
      echo "The example site must render without fetching remote resources." >&2
      exit 1
    fi
  ''
