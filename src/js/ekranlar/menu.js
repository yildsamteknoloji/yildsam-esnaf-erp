// Sağ üstteki menü. Yönetim modunda yönetime özel maddeler de görünür.
import { h } from "../yardimci/dom.js";
import { pencereAc, bildir } from "../bilesenler/pencere.js";
import { ikonEl } from "../bilesenler/ikonlar.js";
import { mod } from "../durum/mod.js";
import { ayarlar } from "../durum/ayarlar.js";

/**
 * menuAc({ guncelleme, veresiye, terazi, yedek, yazarKasa, pinDegistir, yonetimdenCik, programiKapat })
 */
export function menuAc(islemler) {
  let pencere;
  const kapatVe = (f) => () => { pencere.kapat(null); f(); };
  const yakinda = (yazi) => () => bildir(`${yazi} henüz hazır değil.`);
  const madde = (ikon, yazi, alt, f, { kilitli = false, sinif = "" } = {}) =>
    h("button.menu-madde" + sinif, { onClick: kapatVe(f) },
      ikonEl(ikon), h("span", {}, h("b", {}, yazi), h("small", {}, alt)), kilitli ? ikonEl("kilit", "ikon-k") : null);

  const maddeler = [
    madde("defter", "Veresiye defteri", "Müşteriler, borçlar, ödeme al", islemler.veresiye),
    madde("fis", "Raporlar", "Ciro, satışlar, kâr", yakinda("Raporlar"), { kilitli: true }),
  ];
  if (mod.yonetim) {
    maddeler.push(
      madde("terazi", "Terazi", "Bağlantı ve deneme", islemler.terazi),
      madde("kutu", "Yedekleme", "USB bellek, eski yedeğe dönme", islemler.yedek),
      madde("kart", "Yazar kasa", ayarlar.yazarKasa ? "Var" : "Yok", islemler.yazarKasa),
      madde("kilit", "PIN'i değiştir", "Yönetim PIN'i", islemler.pinDegistir),
      madde("cikis", "Yönetimden çık", "Satış ekranına dön", islemler.yonetimdenCik));
  }
  maddeler.push(madde("indir", "Güncelleme", `Sürüm ${ayarlar.surum}`, islemler.guncelleme));
  maddeler.push(madde("kapat", "Programı kapat", "Tam ekrandan çıkar", islemler.programiKapat, { sinif: ".kapat-madde" }));

  const acilis = pencereAc({ baslik: "Menü", genislik: "30rem", icerik: h("div.menu-liste", {}, maddeler) });
  pencere = [...document.querySelectorAll(".pencere")].pop();
  return acilis;
}
