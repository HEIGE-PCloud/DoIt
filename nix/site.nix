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

    export HUGO_PARAMS_IMAGE_CACHEREMOTE=false
    export HUGO_SECURITY_HTTP_URLS=none
    hugo --source exampleSite --destination "$out" \
      --enableGitInfo=${lib.boolToString (gitHistory != null)} \
      ${if preview then "--buildDrafts" else "--minify"}
  '';
  dontInstall = true;
}
