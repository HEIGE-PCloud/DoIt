if [[ $# -lt 1 || $# -gt 2 || ( $1 != production && $1 != preview ) ]]; then
  echo "Usage: nix run .#build-example-site -- production|preview [output-link]" >&2
  exit 2
fi

checkout=$(git rev-parse --show-toplevel)
if [[ $(git rev-parse --is-shallow-repository) == true ]]; then
  echo "The example site needs Git history. Run git fetch --unshallow first." >&2
  exit 1
fi

scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
git -C "$checkout" -c pack.threads=1 bundle create "$scratch/history.bundle" --filter=blob:none HEAD

# Import the history as an explicit store input. Only evaluation needs
# access to the local checkout and bundle; the site build uses the sandbox.
export DOIT_SITE_CHECKOUT="$checkout" DOIT_SITE_BUNDLE="$scratch/history.bundle" DOIT_SITE_MODE="$1"
nix build --impure --no-update-lock-file --out-link "${2:-result}" --expr '
  let
    flake = builtins.getFlake ("git+file://" + builtins.getEnv "DOIT_SITE_CHECKOUT");
  in
  flake.lib.buildExampleSite {
    system = builtins.currentSystem;
    gitBundle = builtins.path {
      path = builtins.getEnv "DOIT_SITE_BUNDLE";
      name = "doit-history.bundle";
    };
    preview = builtins.getEnv "DOIT_SITE_MODE" == "preview";
  }
'
