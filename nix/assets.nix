{ pkgs, src }:
let
  inherit (builtins) fromJSON readFile;
  pins = (fromJSON (readFile (src + "/vendor-assets/package.json"))).dependencies;
  lock = (fromJSON (readFile (src + "/vendor-assets/package-lock.json"))).packages;
  archive = name: version:
    let
      package = lock."node_modules/${name}";
      tarball = pkgs.fetchurl {
        url = package.resolved;
        hash = package.integrity;
      };
    in
    assert package.version == version;
    "ln -s ${tarball} ${name}.tgz";
in
pkgs.runCommand "doit-browser-assets" { nativeBuildInputs = [ pkgs.python3 ]; } ''
  cp ${src}/vendor-assets/package.json .
  ${pkgs.lib.concatStringsSep "\n" (pkgs.lib.mapAttrsToList archive pins)}
  python3 ${src}/vendor-assets/extract.py
  mkdir "$out"
  mv lib dependencies.json "$out/"
''
