// Ürün ekleme / düzenleme (yalnızca yönetim modunda).
import { h } from "../yardimci/dom.js";
import { grupAdlari, tamAd } from "../yardimci/urun.js";
import { pencereAc, bildir } from "../bilesenler/pencere.js";
import { alan, secim, anahtar, sirala } from "../bilesenler/form.js";
import { klavyeKapat } from "../bilesenler/tuslar.js";
import { api } from "../veri/api.js";
import { fiyatGecmisiGoster } from "./fiyat_gecmisi.js";
import { silDugmesi, urunSilSor } from "./urun_sil.js";

/**
 * urunFormu({ urun, varsayilan: { kategoriId, grup, barkod, birim }, kategoriler, urunler })
 * Dönüş: kaydedilen ürün | "silindi" | null
 */
export async function urunFormu({ urun = null, varsayilan = {}, kategoriler, urunler }) {
  const u = urun || {};
  const kategoriSecim = secim({
    etiket: "Kategori",
    sinif: "kategori-secimi",
    secenekler: kategoriler.map((k) => ({ deger: k.id, yazi: k.ad, renk: k.renk })),
    deger: u.kategoriId ?? varsayilan.kategoriId ?? kategoriler[0]?.id,
    degisince: () => grupOnerileriCiz(),
  });

  const grup = alan({
    etiket: "Ana ürün (çeşitliyse)",
    deger: u.grup ?? varsayilan.grup ?? "",
    yerTutucu: "Örn. Pirinç",
    ipucu: "Tek üründe boş bırakın.",
  });
  const grupOnerileri = h("div.oneriler");
  const ad = alan({ etiket: "Ürün adı", deger: u.ad ?? "", yerTutucu: "Örn. Ayran 300 ml" });
  const adEtiketi = () => {
    const cesitli = grup.deger() !== "";
    ad.querySelector(".form-etiket").textContent = cesitli ? "Çeşit adı" : "Ürün adı";
    ad.girdi.placeholder = cesitli ? "Örn. Baldo" : "Örn. Ayran 300 ml";
  };
  grup.girdi.addEventListener("input", adEtiketi);

  function grupOnerileriCiz() {
    grupOnerileri.replaceChildren(...grupAdlari(urunler, kategoriSecim.deger()).map((g) =>
      h("button.oneri", {
        type: "button",
        onClick: () => { grup.girdi.value = g; grup.girdi.dispatchEvent(new Event("input")); },
      }, g)));
  }

  const birim = secim({
    etiket: "Satış şekli",
    secenekler: [{ deger: "adet", yazi: "Adetle" }, { deger: "kg", yazi: "Kiloyla (terazi)" }],
    deger: u.birim ?? varsayilan.birim ?? "adet",
    degisince: (b) => {
      for (const a of [fiyat, toptan, alis]) a.querySelector(".birim").textContent = b === "kg" ? "₺/kg" : "₺";
    },
  });
  // Oran bilinmiyorsa boş kalır, tahmin edilmez. Oranlar Rust'taki KDV_ORANLARI ile aynı olmalı.
  const kdv = secim({
    etiket: "KDV",
    secenekler: [{ deger: 1, yazi: "%1 (temel gıda)" }, { deger: 10, yazi: "%10 (diğer)" }],
    deger: u.kdv ?? null,
  });
  const fiyatBirimi = (u.birim ?? varsayilan.birim) === "kg" ? "₺/kg" : "₺";
  const barkod = alan({ etiket: "Barkod", deger: u.barkod ?? varsayilan.barkod ?? "", tur: "rakam",
    yerTutucu: "Okutun ya da yazın", ipucu: "Barkodsuz ürünlerde boş kalabilir." });
  const fiyat = alan({ etiket: "Satış fiyatı", deger: u.fiyat, tur: "para", birim: fiyatBirimi, buyuk: true });
  const toptan = alan({ etiket: "Toptan fiyatı", deger: u.toptanFiyat ?? "", tur: "para", birim: fiyatBirimi,
    ipucu: "Boşsa toptanda da satış fiyatı uygulanır." });
  const alis = alan({ etiket: "Alış fiyatı (maliyet)", deger: u.alisFiyat ?? "", tur: "para", birim: fiyatBirimi,
    ipucu: "Mal girişinde de güncellenir." });
  const sik = anahtar({ etiket: "Sık satılanlarda göster", acik: u.sik ?? false });
  sirala(grup, ad, barkod, fiyat, toptan, alis);

  grupOnerileriCiz();
  adEtiketi();

  const icerik = h("div.form-iki-sutun", {},
    h("div.form-sutun", {}, kategoriSecim, grup, grupOnerileri, ad, birim, kdv),
    h("div.form-sutun", {}, barkod, fiyat, toptan, alis, sik));

  const butonlar = [];
  if (urun) {
    butonlar.push(silDugmesi);
    butonlar.push({ yazi: "Fiyat geçmişi", sinif: "btn-metin", deger: "gecmis" });
  }
  butonlar.push({ yazi: "Vazgeç", sinif: "btn-metin", deger: null });
  butonlar.push({
    yazi: "Kaydet",
    sinif: "btn-dolu",
    tikla: async () => {
      const f = fiyat.deger();
      const t = toptan.deger();
      const a = alis.deger();
      if (!ad.deger()) { ad.hata(grup.deger() ? "Çeşidin adını yazın." : "Ürünün adını yazın."); return false; }
      if (!(f > 0)) { fiyat.hata("Satış fiyatını yazın."); return false; }
      if (toptan.girdi.value.trim() && !(t > 0)) { toptan.hata("Fiyatı kontrol edin."); return false; }
      if (alis.girdi.value.trim() && !(a > 0)) { alis.hata("Fiyatı kontrol edin."); return false; }
      if (barkod.deger() && !/^\d+$/.test(barkod.deger())) { barkod.hata("Barkod sadece rakam olur."); return false; }
      try {
        const kayit = await api.urunKaydet({
          id: urun?.id ?? null,
          kategoriId: kategoriSecim.deger(),
          grup: grup.deger() || null,
          ad: ad.deger(),
          birim: birim.deger(),
          barkod: barkod.deger() || null,
          sik: sik.deger(),
          fiyat: f,
          toptanFiyat: t,
          alisFiyat: a,
          kdv: kdv.deger(),
        });
        klavyeKapat();
        return kayit;
      } catch (e) {
        const metin = String(e);
        if (metin.includes("barkod")) barkod.hata(metin);
        else bildir(metin, { hata: true, sure: 6000 });
        return false;
      }
    },
  });

  const acilis = pencereAc({ baslik: urun ? tamAd(urun) : "Yeni ürün", genislik: "54rem", icerik, butonlar });
  if (!urun) setTimeout(() => (grup.deger() ? ad : grup).girdi.focus(), 30);
  const sonuc = await acilis;
  klavyeKapat();

  if (sonuc === "gecmis") {
    await fiyatGecmisiGoster(urun);
    return urunFormu({ urun, kategoriler, urunler });
  }
  if (sonuc === silDugmesi.deger) {
    return (await urunSilSor(urun)) ? "silindi" : urunFormu({ urun, kategoriler, urunler });
  }
  return sonuc;
}
