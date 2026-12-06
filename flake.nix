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
        in
        {
          ci = app "doit-ci" ''
            npm ci
            npm run build
          '';
          test-ui = app "doit-test-ui" ''
            npm ci
            npm run build:tailwind
            git diff --exit-code -- assets/css/main.css
            npm exec -- playwright install --with-deps --only-shell chromium
            npm run test:ui -- "$@"
          '';
          build-pages = app "doit-build-pages" ''
            hugo --logLevel info --minify --source=exampleSite --themesDir ../.. "$@"
          '';
          update-algolia-index = app "doit-update-algolia-index" ''
            npm run algolia
          '';
        });
    };
}
