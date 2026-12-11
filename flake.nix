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
        "x86_64-darwin"
        "aarch64-darwin"
      ];

      forAllSystems = f: nixpkgs.lib.genAttrs allSystems (system: f {
        pkgs = import nixpkgs { inherit system; };
      });
      tools = pkgs: with pkgs; [ nodejs_24 hugo ];
    in
    {
      devShells = forAllSystems ({ pkgs }: {
        default = pkgs.mkShell {
          packages = tools pkgs;
          shellHook = ''
            npm install
          '';
        };
      });

      apps = forAllSystems ({ pkgs }:
        let
          app = name: text: {
            type = "app";
            program = pkgs.lib.getExe (pkgs.writeShellApplication {
              inherit name text;
              runtimeInputs = tools pkgs ++ [ pkgs.git ];
            });
          };
          siteInputs = ''
            if [[ $(git rev-parse --is-shallow-repository) == true ]]; then
              echo "The site requires full history. Run git fetch --unshallow first." >&2
              exit 1
            fi

            # Flake sources omit .git. Pass only HEAD's history to the sandbox.
            tmp=$(mktemp -d)
            trap 'rm -rf "$tmp"' EXIT
            git bundle create "$tmp/history.bundle" --filter=blob:none HEAD
            siteArgs=(
              --file ${./nix/site.nix}
              --arg pkgs 'import ${nixpkgs} { config = {}; overlays = []; }'
              --arg src ${self}
              --argstr history "$tmp/history.bundle"
              --arg preview "$preview"
            )
          '';
        in
        {
          build-site = app "doit-build-site" ''
            case "''${1:-production}" in
              production) preview=false ;;
              preview) preview=true ;;
              *) echo "Usage: nix run .#build-site -- [production|preview]" >&2; exit 2 ;;
            esac
            ${siteInputs}
            nix build "''${siteArgs[@]}" site
          '';
          deploy-site = app "doit-deploy-site" ''
            branch="''${1:?Usage: nix run .#deploy-site -- <branch>}"
            preview=true
            if [[ "$branch" == main ]]; then preview=false; fi
            ${siteInputs}
            nix run "''${siteArgs[@]}" deploy -- "$branch" "$(git rev-parse HEAD)"
          '';
          ci = app "doit-ci" ''
            node --test tests/algolia.test.mts
            npm ci
            npm run build
          '';
          test-ui = app "doit-test-ui" ''
            npm ci
            npm run build:tailwind
            git diff --exit-code -- assets/css/main.css
            ${pkgs.lib.getExe pkgs.playwright-test} test "$@"
          '';
          update-algolia-index = app "doit-update-algolia-index" ''
            exec node ${./scripts/update-algolia-index.mts}
          '';
        });
    };
}
