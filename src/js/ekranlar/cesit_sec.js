// Çeşitli ürün (Pirinç → Baldo, Osmancık ...) için çeşit seçme penceresi.
import { h } from "../yardimci/dom.js";
import { paraYaz, miktarYaz } from "../yardimci/bicim.js";
import { pencereAc } from "../bilesenler/pencere.js";
import { ikonEl } from "../bilesenler/ikonlar.js";

/**
 * cesitSec(grup, { renk, toptan, yonetim })
 * Dönüş: { sec: urun } | { duzenle: urun } | { yeni: true } | null
 */
export function cesitSec(grup, { renk, toptan = false, yonetim = false }) {
  let pencere;
  const kapat = (deger) => pencere.kapat(deger);
  const dugme = (u) => {
    const tartili = u.birim === "kg";
    const fiyat = toptan && u.toptanFiyat ? u.toptanFiyat : u.fiyat;
    const stokYazi = u.stok <= 0 ? "" : `${miktarYaz(u.stok)}${tartili ? " kg" : ""}`;
    return h("div.cesit", { "--renk": renk },
      h("button.cesit-dugme" + (u.stok <= 0 ? ".bitti" : ""), { type: "button", onClick: () => kapat({ sec: u }) },
        h("span.ad", {}, u.ad),
        h("span.fiyat.sayi" + (toptan && u.toptanFiyat ? ".toptan" : ""), {}, paraYaz(fiyat), tartili ? h("small", {}, " /kg") : null),
        h("span.stok.sayi", {}, stokYazi),
        yonetim && u.kdv == null ? h("span.rozet.kdv-yok", {}, "KDV seçilmedi") : null),
      yonetim
        ? h("button.ikon-btn.cesit-kalem", { type: "button", "aria-label": `${u.ad} düzenle`, onClick: () => kapat({ duzenle: u }) },
          ikonEl("kalem", "ikon-k"))
        : null);
  };
  const acilis = pencereAc({
    baslik: grup.ad,
    genislik: "40rem",
    icerik: h("div.cesitler", {},
      grup.cesitler.map(dugme),
      yonetim ? h("button.cesit-yeni", { type: "button", onClick: () => kapat({ yeni: true }) }, ikonEl("arti"), "Çeşit ekle") : null),
  });
  pencere = [...document.querySelectorAll(".pencere")].pop();
  return acilis;
}
