// Mal girişinde bir ürünün satırı: gelen miktar, alış fiyatı, istenirse yeni satış fiyatı.
import { h } from "../yardimci/dom.js";
import { paraYaz, paraDuz, paraOku, miktarYaz, miktarOku, tutarHesapla } from "../yardimci/bicim.js";
import { tamAd } from "../yardimci/urun.js";
import { pencereAc } from "../bilesenler/pencere.js";
import { sayiTuslari } from "../bilesenler/tuslar.js";
import { terazi } from "../durum/terazi.js";
import { silDugmesi, urunSilSor } from "./urun_sil.js";

/**
 * girisSatiri(urun, mevcut) -> { miktar, alisFiyat, satisFiyat } | "sil" (fişten çıkar) | "silindi" (ürün silindi) | null
 * mevcut: fişte bu ürün zaten varsa o satır (düzenlenir).
 */
export async function girisSatiri(urun, mevcut = null) {
  const tartili = urun.birim === "kg";
  const birim = tartili ? "kg" : "adet";
  const fiyatBirimi = tartili ? "₺/kg" : "₺";

  const miktar = h("input.sayi", { inputmode: "none", autocomplete: "off", placeholder: "0" });
  const alis = h("input.sayi", { inputmode: "none", autocomplete: "off", placeholder: "0,00" });
  const satis = h("input.sayi", { inputmode: "none", autocomplete: "off" });
  if (mevcut) miktar.value = miktarYaz(mevcut.miktar);
  const alisIlk = mevcut ? mevcut.alisFiyat : urun.alisFiyat;
  if (alisIlk != null) alis.value = paraDuz(alisIlk);
  satis.value = paraDuz(mevcut?.satisFiyat ?? urun.fiyat);

  let hedef = miktar;
  const alan = (etiket, girdi, birimYazi, ek = null) => {
    const el = h("div.alan", {
      onPointerdown: () => { hedef = girdi; setTimeout(() => girdi.select(), 0); },
    }, h("label", {}, etiket), girdi, h("span.birim", {}, birimYazi), ek);
    girdi.addEventListener("focus", () => { hedef = girdi; });
    return el;
  };

  const teraziDugmesi = tartili
    ? h("button.btn.btn-ton.terazi-al", {
      type: "button",
      onClick: () => {
        const o = terazi.son;
        if (o.bagli && o.agirlik > 0) {
          miktar.value = miktarYaz(Math.round(o.agirlik * 1000) / 1000);
          miktar.dispatchEvent(new Event("input"));
        }
      },
    }, "Teraziden al")
    : null;

  const ozet = h("div.giris-ozet.sayi");
  const ozetCiz = () => {
    const m = miktarOku(miktar.value);
    const a = paraOku(alis.value);
    const yeniStok = m != null ? urun.stok + m : null; // fiş kaydedilmeden stok değişmez
    ozet.replaceChildren(
      h("span", {}, "Stok ", h("b", {}, `${miktarYaz(urun.stok)} ${birim}`),
        yeniStok != null ? [" → ", h("b.yeni", {}, `${miktarYaz(yeniStok)} ${birim}`)] : null),
      h("span", {}, "Maliyet ", h("b", {}, m != null && a != null ? paraYaz(tutarHesapla(a, m)) : "—")));
  };
  for (const g of [miktar, alis, satis]) g.addEventListener("input", ozetCiz);
  ozetCiz();

  const sonAlis = urun.alisFiyat != null
    ? h("p.giris-not", {}, `Son alış: ${paraYaz(urun.alisFiyat)}${tartili ? "/kg" : ""} · Satış: ${paraYaz(urun.fiyat)}${tartili ? "/kg" : ""}`)
    : h("p.giris-not", {}, "Alış fiyatı girilmemiş.");

  const icerik = h("div.giris-ekrani", {},
    h("div", {},
      alan("Gelen miktar", miktar, birim, teraziDugmesi),
      alan("Alış fiyatı", alis, fiyatBirimi),
      alan("Satış fiyatı", satis, fiyatBirimi),
      sonAlis,
      ozet),
    sayiTuslari(() => hedef));

  const butonlar = [silDugmesi];
  if (mevcut) butonlar.push({ yazi: "Fişten çıkar", sinif: "btn-metin tehlike", deger: "sil" });
  butonlar.push({ yazi: "Vazgeç", sinif: "btn-metin", deger: null });
  butonlar.push({
    yazi: mevcut ? "Güncelle" : "Ekle",
    sinif: "btn-dolu",
    tikla: () => {
      const m = miktarOku(miktar.value);
      const a = alis.value.trim() ? paraOku(alis.value) : null;
      const s = paraOku(satis.value);
      if (!(m > 0)) { miktar.focus(); miktar.select(); return false; }
      if (alis.value.trim() && !(a > 0)) { alis.focus(); alis.select(); return false; }
      if (!(s > 0)) { satis.focus(); satis.select(); return false; }
      return { miktar: m, alisFiyat: a, satisFiyat: s === urun.fiyat ? null : s };
    },
  });

  const acilis = pencereAc({ baslik: tamAd(urun), genislik: "46rem", icerik, butonlar });
  setTimeout(() => { miktar.focus(); miktar.select(); }, 30);
  const enter = (e) => { if (e.key === "Enter") document.querySelector(".pencere .btn-dolu")?.click(); };
  for (const g of [miktar, alis, satis]) g.addEventListener("keydown", enter);
  const sonuc = await acilis;
  if (sonuc === silDugmesi.deger) return (await urunSilSor(urun)) ? "silindi" : girisSatiri(urun, mevcut);
  return sonuc;
}
