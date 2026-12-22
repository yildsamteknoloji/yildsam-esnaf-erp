// Kategori şeridi (satış ekranının sağ kenarı; sağ elin başparmağı rahat erişsin diye).
import { h, temizle } from "../yardimci/dom.js";
import { ikonEl } from "./ikonlar.js";

export const SIK_SATILANLAR = "__sik"; // kategori kimlikleri UUID olduğundan çakışmaz
export const SIK_RENK = "#1a73e8";

/** kategoriSeridi({ sec(id), yeniKategori() }) -> .ciz(kategoriler, seciliId, { yonetim }) */
export function kategoriSeridi({ sec, yeniKategori }) {
  const kok = h("nav.kategoriler", { "aria-label": "Kategoriler" });

  kok.ciz = (kategoriler, seciliId, { yonetim = false } = {}) => {
    temizle(kok);
    kok.append(h("button.kat" + (seciliId === SIK_SATILANLAR ? ".secili" : ""), {
      "--renk": SIK_RENK,
      onClick: () => sec(SIK_SATILANLAR),
    }, ikonEl("yildiz"), "Sık satılanlar"));
    for (const k of kategoriler) {
      kok.append(h("button.kat" + (k.id === seciliId ? ".secili" : ""), {
        "--renk": k.renk,
        onClick: () => sec(k.id),
      }, h("span.nokta"), k.ad));
    }
    // Kategori eklemek sadece yönetim modunda.
    if (yonetim) kok.append(h("button.kat-yeni", { onClick: yeniKategori }, ikonEl("arti", "ikon-k"), "Kategori"));
  };

  return kok;
}
