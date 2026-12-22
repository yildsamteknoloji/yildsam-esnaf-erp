// Yazar kasa ayarı (yönetim modunda, menüden açılır).
import { h } from "../yardimci/dom.js";
import { api } from "../veri/api.js";
import { ayarlar } from "../durum/ayarlar.js";
import { pencereAc, bildir } from "../bilesenler/pencere.js";
import { secim } from "../bilesenler/form.js";

export function yazarKasaAyari() {
  const varMi = secim({
    etiket: "Dükkânda yazar kasa",
    secenekler: [{ deger: true, yazi: "Var" }, { deger: false, yazi: "Yok" }],
    deger: ayarlar.yazarKasa,
  });
  return pencereAc({
    baslik: "Yazar kasa",
    genislik: "28rem",
    icerik: h("div", {}, varMi),
    butonlar: [
      { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
      {
        yazi: "Kaydet", sinif: "btn-dolu",
        tikla: async () => {
          try {
            await api.yazarKasaAyarla(varMi.deger());
          } catch (e) {
            bildir(String(e), { hata: true });
            return false;
          }
          ayarlar.yazarKasa = varMi.deger();
          bildir("Kaydedildi.");
        },
      },
    ],
  });
}
