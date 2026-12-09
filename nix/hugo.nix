# Use the upstream version until the locked nixpkgs supplies native search.
final: prev: {
  hugo = if final.lib.versionAtLeast prev.hugo.version "0.172.0" then prev.hugo else
    prev.hugo.overrideAttrs (old: rec {
      version = "0.172.0";
      src = final.fetchFromGitHub {
        owner = "gohugoio";
        repo = "hugo";
        tag = "v${version}";
        hash = "sha256-CCaCmF/xnybm/WWykNQZn/af5Fo4Hyc09FF1ukoy5rA=";
      };
      vendorHash = "sha256-n7IQLHus14p6QHAnJ06wFYvDvw+Ktd7CJB4/lyrdOvk=";
      doCheck = false;
    });
}
