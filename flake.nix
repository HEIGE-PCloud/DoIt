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
      packages = forAllSystems ({ pkgs }:
        let
          gitBundle = builtins.getEnv "DOIT_GIT_BUNDLE";
          site = preview: pkgs.callPackage ./nix/site.nix {
            inherit preview;
            src = self;
            gitHistory = if gitBundle == "" then null else builtins.path {
              path = builtins.toPath gitBundle;
              name = "history.bundle";
            };
          };
        in
        {
          exampleSite = site false;
          exampleSitePreview = site true;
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
