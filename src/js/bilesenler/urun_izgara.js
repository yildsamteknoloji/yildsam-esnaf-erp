// Ürün kutuları (satış ekranının ortası).
// Satış modunda: dokun = fişe ekle. Yönetim modunda: dokun = mal girişi, kalem = düzenle.
import { h, temizle } from "../yardimci/dom.js";
import { paraKisa, miktarYaz } from "../yardimci/bicim.js";
import { kutulara, tamAd } from "../yardimci/urun.js";
import { ikonEl } from "./ikonlar.js";
import { sigdirici } from "./sigdir.js";

const AZ_STOK = 5;
/** Kutuda yer dar: 10 kg üstü tam, altı tek haneli yazılır. */
const kisaKg = (kg) => miktarYaz(kg >= 10 ? Math.round(kg) : Math.max(0.1, Math.round(kg * 10) / 10));

/**
 * urunIzgarasi({ sec(urun), grupSec(grup), duzenle(urun), yeniUrun(), baslikDuzenle() })
 * .goster({ baslikYazi, ipucuYazi, urunler, renkBul, toptan, yonetim, grupla, tamAdla, bosYazi, baslikKalemi })
 */
export function urunIzgarasi({ sec, grupSec, duzenle, yeniUrun, baslikDuzenle }) {
  const baslik = h("h2");
  const ipucu = h("span.ipucu");
  const baslikKalem = h("button.ikon-btn.kucuk.baslik-kalem", { onClick: () => baslikDuzenle?.(), "aria-label": "Kategoriyi düzenle" },
    ikonEl("kalem", "ikon-k"));
  const izgara = h("div.izgara");
  const sigdir = sigdirici(izgara);
  const kok = h("section.urunler", {}, h("div.urunler-baslik", {}, baslik, baslikKalem, ipucu), izgara);

  function stokRozeti(u, yonetim) {
    const tartili = u.birim === "kg";
    if (yonetim) {
      const sinif = u.stok <= 0 ? ".bitti" : (!tartili && u.stok <= AZ_STOK) ? ".az" : ".stok";
      return h("span.rozet" + sinif + ".sayi", {},
        tartili ? [u.stok > 0 ? kisaKg(u.stok) : miktarYaz(u.stok), h("i", {}, " kg")] : miktarYaz(u.stok));
    }
    if (u.stok <= 0) return null;                       // kutusu soluk görünür
    if (!tartili && u.stok <= AZ_STOK) return h("span.rozet.az.sayi", {}, `Son ${miktarYaz(u.stok)}`);
    return h("span.kalan.sayi", {}, tartili ? `${kisaKg(u.stok)} kg` : miktarYaz(u.stok));
  }

  /** Yönetim modunda KDV'si seçilmemiş ürünü gösterir; yazar kasa fişi için oran gerekir. */
  const kdvYok = (urunler, yonetim) =>
    (yonetim && urunler.some((u) => u.kdv == null) ? h("span.rozet.kdv-yok", {}, "KDV ?") : null);

  function kalem(hedef, etiket) {
    const b = h("span.kutu-kalem" + (hedef.kdv == null ? ".kdv-eksik" : ""), { role: "button", "aria-label": etiket }, ikonEl("kalem", "ikon-k"));
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => { e.stopPropagation(); duzenle(hedef); });
    return b;
  }

  function urunKutusu(u, renk, { toptan, yonetim, tamAdla }) {
    const tartili = u.birim === "kg";
    const toptanFiyatli = toptan && u.toptanFiyat;
    const el = h("button.urun-kutu" + (u.stok <= 0 ? ".yok" : ""), { "--renk": renk, onClick: () => sec(u) },
      h("span.ad", {}, tamAdla ? tamAd(u) : u.ad),
      h("span.alt", {},
        h("span.fiyat.sayi" + (toptanFiyatli ? ".toptan" : ""), {},
          paraKisa(toptanFiyatli ? u.toptanFiyat : u.fiyat) + " ₺", tartili ? h("small", {}, " /kg") : null),
        stokRozeti(u, yonetim), kdvYok([u], yonetim)),
      yonetim ? kalem(u, `${tamAd(u)} düzenle`) : null);
    el.addEventListener("pointerdown", (e) => e.preventDefault()); // odak alıp listeyi kaydırmasın
    return el;
  }

  function grupKutusu(g, renk, { toptan, yonetim }) {
    const fiyatlar = g.cesitler.map((u) => (toptan && u.toptanFiyat ? u.toptanFiyat : u.fiyat));
    const enAz = Math.min(...fiyatlar);
    const enCok = Math.max(...fiyatlar);
    const tartili = g.cesitler.every((u) => u.birim === "kg");
    const tekBirim = tartili || g.cesitler.every((u) => u.birim !== "kg");
    const fiyatYazi = (enAz === enCok ? paraKisa(enAz) : `${paraKisa(enAz)}–${paraKisa(enCok)}`) + " ₺";
    const toplamStok = g.cesitler.reduce((t, u) => t + u.stok, 0);
    const el = h("button.urun-kutu.grup-kutu" + (g.cesitler.every((u) => u.stok <= 0) ? ".yok" : ""), { "--renk": renk, onClick: () => grupSec(g) },
      h("span.ad", {}, g.ad),
      h("span.cesit-sayisi", {}, `${g.cesitler.length} çeşit`,
        yonetim && tekBirim ? h("b.sayi", {}, ` · ${miktarYaz(toplamStok)}${tartili ? " kg" : ""}`) : null,
        ikonEl("ileri", "ikon-k")),
      h("span.alt", {},
        h("span.fiyat.sayi", {}, fiyatYazi, tartili ? h("small", {}, " /kg") : null), kdvYok(g.cesitler, yonetim)));
    el.addEventListener("pointerdown", (e) => e.preventDefault());
    return el;
  }

  kok.goster = ({ baslikYazi, ipucuYazi = "", urunler, renkBul, toptan = false, yonetim = false,
    grupla = true, tamAdla = false, bosYazi = "Bu kategoride ürün yok.", baslikKalemi = false }) => {
    baslik.textContent = baslikYazi;
    ipucu.textContent = ipucuYazi;
    baslikKalem.style.display = baslikKalemi ? "" : "none";
    temizle(izgara);
    const secenek = { toptan, yonetim, tamAdla };
    for (const k of kutulara(urunler, { grupla })) {
      izgara.append(k.tur === "grup"
        ? grupKutusu(k, renkBul(k.cesitler[0]), secenek)
        : urunKutusu(k.urun, renkBul(k.urun), secenek));
    }
    if (!urunler.length && !yonetim) izgara.append(h("div.izgara-bos", {}, bosYazi));
    if (yonetim && yeniUrun) {
      izgara.append(h("button.urun-yeni", { onClick: yeniUrun }, ikonEl("arti"), "Yeni ürün"));
    }
    izgara.scrollTop = 0;
    sigdir();
  };

  return kok;
}
