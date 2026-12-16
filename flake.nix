{
  description = "DoIt development and CI environments";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      allSystems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];

      forAllSystems = f: nixpkgs.lib.genAttrs allSystems (system: f {
        pkgs = import nixpkgs {
          inherit system;
          overlays = [ (import ./nix/hugo.nix) ];
        };
      });
    in
    {
      packages = forAllSystems ({ pkgs }: {
        inherit (pkgs) hugo wrangler;
        browser-assets = import ./nix/assets.nix { inherit pkgs; src = self; };
      });

      devShells = forAllSystems ({ pkgs }: {
        default = pkgs.mkShell {
          packages = with pkgs; [ hugo tailwindcss_4 prettier ];
        };
      });

      apps = forAllSystems ({ pkgs }:
        let
          app = name: runtimeInputs: text: {
            type = "app";
            program = pkgs.lib.getExe (pkgs.writeShellApplication {
              inherit name runtimeInputs text;
            });
          };
        in
        rec {
          build-site = app "doit-build-site" [ pkgs.git ] ''
            case "''${1:-production}" in
              production) preview=false ;;
              preview) preview=true ;;
              *) echo "Usage: nix run .#build-site -- [production|preview]" >&2; exit 2 ;;
            esac
            if [[ $(git rev-parse --is-shallow-repository) == true ]]; then
              echo "The site requires full history. Run git fetch --unshallow first." >&2
              exit 1
            fi

            # Flake sources omit .git. Pass only HEAD's history to the sandbox.
            tmp=$(mktemp -d)
            trap 'rm -rf "$tmp"' EXIT
            git bundle create "$tmp/history.bundle" --filter=blob:none HEAD
            nix build --file ${./nix/site.nix} \
              --arg pkgs 'import ${nixpkgs} { config = {}; overlays = [ (import ${./nix/hugo.nix}) ]; }' \
              --arg src ${self} \
              --argstr history "$tmp/history.bundle" --arg preview "$preview"
          '';

          tailwind = app "doit-tailwind" [ pkgs.tailwindcss_4 ] ''
            exec tailwindcss -i assets/css/tailwind.css -o assets/css/main.css "$@"
          '';

          server = app "doit-server" [ pkgs.hugo pkgs.git ] ''
            args=(--source exampleSite --themesDir ../.. --theme "$(basename "$PWD")" --disableFastRender)
            case "''${1:-development}" in
              development) args+=(--buildDrafts --noHTTPCache) ;;
              production) args+=(--environment production) ;;
              *) echo "Usage: nix run .#server -- [development|production]" >&2; exit 2 ;;
            esac
            exec hugo server "''${args[@]}"
          '';

          dev = app "doit-dev" [ pkgs.concurrently ] ''
            exec concurrently --kill-others "${server.program}" "${tailwind.program} --watch=always"
          '';

          update-assets = app "doit-update-assets" [ pkgs.nodejs_26 ] ''
            exec node vendor-assets/update.mts
          '';

          format = app "doit-format" [ pkgs.prettier ] ''
            if [[ $# == 0 ]]; then set -- . --write; fi
            exec prettier "$@"
          '';

          validate = app "doit-validate" [ pkgs.validator-nu pkgs.coreutils ] ''
            ${build-site.program} preview
            exec vnu --skip-non-html --format json --stdout "$(realpath result)"
          '';

          test-ui = app "doit-test-ui" [ pkgs.hugo pkgs.git pkgs.nodejs_26 pkgs.playwright-test ] ''
            ${tailwind.program}
            git diff --exit-code -- assets/css/main.css
            export DOIT_BROWSER_ASSETS=${self.packages.${pkgs.stdenv.hostPlatform.system}.browser-assets}/lib
            export HUGO_SECURITY_HTTP_URLS=none
            exec playwright test "$@"
          '';
        });
    };
}
