# Pin the experimental search client and index format together.
final: prev: {
  hugo = prev.hugo.overrideAttrs (_: rec {
    version = "0.172.3";
    src = final.fetchFromGitHub {
      owner = "gohugoio";
      repo = "hugo";
      tag = "v${version}";
      hash = "sha256-tKyqXPCzEjArbp1Lofyjt3plxhCVDvsqRcli4Sy+Dqk=";
    };
    vendorHash = "sha256-n7IQLHus14p6QHAnJ06wFYvDvw+Ktd7CJB4/lyrdOvk=";
    doCheck = false;
  });
}
