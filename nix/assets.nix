{ pkgs, src }:
let
  manifest = builtins.fromJSON (builtins.readFile (src + "/assets/data/dependencies.json"));
  files = name: package: pkgs.lib.mapAttrsToList (local: file: {
    name = "lib/${name}/${local}";
    path = pkgs.fetchurl {
      url = "https://cdn.jsdelivr.net/npm/${package.package or name}@${package.version}/${file.path}";
      hash = file.integrity;
    };
  }) (package.files or {});
in
pkgs.linkFarm "doit-browser-assets" (builtins.concatLists (pkgs.lib.mapAttrsToList files manifest))
