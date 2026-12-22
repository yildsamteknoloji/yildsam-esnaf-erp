#!/usr/bin/env bash
# Yeni sürümü GitHub'a koyar; kasalar birkaç saat içinde "Güncelle" düğmesini gösterir.
# Kullanım: ./yayinla.sh "Değişen şey" "Değişen başka şey"
# Önce sürüm iki yerde yükseltilir: src-tauri/Cargo.toml ve src-tauri/tauri.conf.json
set -euo pipefail
cd "$(dirname "$0")"
DEPO=yildsamteknoloji/yildsam-esnaf-erp
ANAHTAR=${IMZA_ANAHTARI:-$HOME/.config/yildsam-esnaf-erp/imza.key}
[ $# -ge 1 ] || { echo "En az bir değişiklik notu yazın." >&2; exit 1; }
[ -f "$ANAHTAR" ] || { echo "İmza anahtarı yok: $ANAHTAR" >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Kaydedilmemiş değişiklik var." >&2; exit 1; }

(cd src-tauri && cargo test --quiet)
./derle.sh
surum=$(python3 -c 'import json;print(json.load(open("src-tauri/tauri.conf.json"))["version"])')
deb="yildsam-esnaf-erp_${surum}_amd64.deb"
rm -rf yayin && mkdir yayin && cp "kurulum/$deb" yayin/
npx -y @tauri-apps/cli@2 signer sign -f "$ANAHTAR" -p "" "yayin/$deb" >/dev/null
base64 -d "yayin/$deb.sig" > yayin/imza && mv yayin/imza "yayin/$deb.sig"
python3 - "$surum" "$deb" "$@" > yayin/surum.json <<'P'
import json, sys
print(json.dumps({"surum": sys.argv[1], "dosya": sys.argv[2], "notlar": sys.argv[3:]}, ensure_ascii=False, indent=1))
P
[ -z "${SADECE_HAZIRLA:-}" ] || { ls -l yayin; exit 0; }
git push origin HEAD
printf -- '- %s\n' "$@" | gh release create "v$surum" --repo "$DEPO" --title "$surum" --notes-file - --target "$(git rev-parse HEAD)" yayin/*
