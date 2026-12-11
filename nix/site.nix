{ lib, stdenvNoCC, hugo, gitMinimal, src, preview, gitHistory }:

stdenvNoCC.mkDerivation {
  name = if preview then "doit-preview" else "doit-site";
  inherit src;
  sourceRoot = "DoIt";
  unpackPhase = ''
    cp -R "$src" DoIt
    chmod -R u+w DoIt
  '';

  nativeBuildInputs = [ hugo ] ++ lib.optional (gitHistory != null) gitMinimal;
  buildPhase = ''
    export HOME="$TMPDIR"
    ${lib.optionalString (gitHistory != null) ''
      git init -q
      git fetch -q ${gitHistory} HEAD
      git reset --soft FETCH_HEAD
    ''}

    # Keep remote images as URLs and render social posts as links offline.
    mkdir -p exampleSite/layouts/_shortcodes
    echo '<a href="{{ .Get "link" }}">Bluesky</a>' > exampleSite/layouts/_shortcodes/bluesky.html
    echo '<a href="https://x.com/{{ .Get "user" }}/status/{{ .Get "id" }}">X</a>' > exampleSite/layouts/_shortcodes/x.html
    export HUGO_PARAMS_IMAGE_CACHEREMOTE=false
    export HUGO_SECURITY_HTTP_URLS=none
    hugo --source exampleSite --destination "$out" \
      --enableGitInfo=${lib.boolToString (gitHistory != null)} \
      ${if preview then "--buildDrafts" else "--minify"}
  '';
  dontInstall = true;
}
