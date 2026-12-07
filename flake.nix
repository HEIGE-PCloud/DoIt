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
      lib.buildExampleSite = { system, gitBundle, preview ? false }:
        nixpkgs.legacyPackages.${system}.callPackage ./nix/example-site.nix {
          src = self.outPath;
          inherit gitBundle preview;
        };

      packages = forAllSystems ({ pkgs }: {
        inherit (pkgs) wrangler;
      });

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
        in
        {
          build-example-site = {
            type = "app";
            program = pkgs.lib.getExe (pkgs.writeShellApplication {
              name = "doit-build-example-site";
              runtimeInputs = [ pkgs.git ];
              text = builtins.readFile ./nix/build-example-site.sh;
            });
          };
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
