{ pkgs, src, history, preview }:

let
  bundle = builtins.path { path = history; name = "history.bundle"; };
in
pkgs.runCommand (if preview then "doit-preview" else "doit-site") {
  nativeBuildInputs = [ pkgs.hugo pkgs.gitMinimal ];
} ''
  export HOME="$TMPDIR"
  cp -R ${src} DoIt
  chmod -R u+w DoIt
  cd DoIt

  # Hugo needs the commit and tree objects for GitInfo, but no historical blobs.
  git init -q
  git bundle unbundle ${bundle} > /dev/null
  git update-ref HEAD "$(git bundle list-heads ${bundle} HEAD | cut -d' ' -f1)"

  export HUGO_PARAMS_IMAGE_CACHEREMOTE=false
  export HUGO_SECURITY_HTTP_URLS=none
  hugo --source exampleSite --destination "$out" \
    ${if preview then "--buildDrafts" else "--minify"}
''
