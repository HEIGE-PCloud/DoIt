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
    in
    {
      devShells = forAllSystems ({ pkgs }:
        let
          tools = with pkgs; [ nodejs_24 hugo ];
        in
        {
          ci = pkgs.mkShell { packages = tools; };
          default = pkgs.mkShell {
            packages = tools;
            shellHook = ''
              npm install
            '';
          };
        });
    };
}
