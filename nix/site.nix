{ pkgs, src, history, preview }:

let
  assets = import (src + "/nix/assets.nix") { inherit pkgs src; };
  bundle = builtins.path { path = history; name = "history.bundle"; };
in
pkgs.runCommand (if preview then "doit-preview" else "doit-site") {
  nativeBuildInputs = [ pkgs.hugo pkgs.gitMinimal ];
} ''
  export HOME="$TMPDIR"
  cp -R ${src} DoIt
  chmod -R u+w DoIt
  cd DoIt

  if ! diff -u assets/data/dependencies.json ${assets}/dependencies.json; then
    echo "Refresh with nix build .#browser-assets && cp result/dependencies.json assets/data/" >&2
    exit 1
  fi
  cp -R ${assets}/lib/. assets/lib/

  # Hugo needs the commit and tree objects for GitInfo, but no historical blobs.
  git init -q
  git bundle unbundle ${bundle} > /dev/null
  git update-ref HEAD "$(git bundle list-heads ${bundle} HEAD | cut -d' ' -f1)"

  export HUGO_PARAMS_IMAGE_CACHEREMOTE=false
  export HUGO_SECURITY_HTTP_URLS=none
  hugo --source exampleSite --destination "$out" \
    ${if preview then "--buildDrafts" else "--minify"}
''
