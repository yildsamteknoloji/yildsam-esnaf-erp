// Ana ekran: her şey buradan yönetilir.
// Düzen: solda fiş (kasiyerin baktığı), ortada ürünler, en sağda kategoriler (sağ elin işlem yaptığı).
//
// İki mod vardır:
//   Satış   : ürüne dokun = fişe ekle. Ekleme/düzenleme yoktur.
//   Yönetim : logoya 2 sn basılı tut + PIN. Soldaki fiş "Mal girişi" olur;
//             ürüne dokun = stok girişi, kalem = düzenle, yeni ürün ve kategori eklenir.
import { h } from "../yardimci/dom.js";
import { trKucuk, miktarOku, paraYaz } from "../yardimci/bicim.js";
import { tamAd } from "../yardimci/urun.js";
import { parmakla } from "../yardimci/dokunma.js";
import { api } from "../veri/api.js";
import { sepet } from "../durum/sepet.js";
import { giris } from "../durum/giris.js";
import { mod } from "../durum/mod.js";
import { ayarlar } from "../durum/ayarlar.js";
import { terazi } from "../durum/terazi.js";
import { ikonEl } from "../bilesenler/ikonlar.js";
import { fisPaneli } from "../bilesenler/fis.js";
import { girisFisi } from "../bilesenler/giris_fisi.js";
import { urunIzgarasi } from "../bilesenler/urun_izgara.js";
import { kategoriSeridi, SIK_SATILANLAR } from "../bilesenler/kategoriler.js";
import { bildir, sor } from "../bilesenler/pencere.js";
import { klavyeAc, klavyeKapat } from "../bilesenler/tuslar.js";
import { nakitAl, kartOnay } from "./odeme.js";
import { tart } from "./tarti.js";
import { satirDuzenle } from "./satir_duzenle.js";
import { indirimPenceresi } from "./indirim.js";
import { cesitSec } from "./cesit_sec.js";
import { urunFormu } from "./urun_formu.js";
import { kategoriFormu } from "./kategori_formu.js";
import { girisSatiri } from "./giris_satiri.js";
import { musteriSec, veresiyeOnay, veresiyeDefteri } from "./musteri.js";
import { yonetimGirisi, pinBelirle, basiliTutunca } from "./pin.js";
import { menuAc } from "./menu.js";
import { yazarKasaAyari } from "./yazar_kasa.js";
import { teraziAyari } from "./terazi_ayari.js";
import { yedekEkrani } from "./yedek.js";
import { guncelleme } from "./guncelleme.js";

const YONETIM_ZAMAN_ASIMI = 10 * 60 * 1000; // 10 dk dokunulmazsa yönetimden çıkılır

export function satisEkrani(kok) {
  const d = {
    kategoriler: [],
    urunler: [],
    seciliKategori: SIK_SATILANLAR,
    arama: "",
    dukkanAdi: "Dükkanım",
    pinVar: false,
  };

  /* ---------- Üst çubuk ---------- */
  const aramaGirdi = h("input", {
    type: "text",
    placeholder: "Ürün ara ya da barkod okut",
    autocomplete: "off",
    spellcheck: "false",
  });
  const aramaTemizle = h("button.ikon-btn", { "aria-label": "Aramayı temizle", style: { visibility: "hidden" } },
    ikonEl("kapat", "ikon-k"));
  const arama = h("label.arama", {}, ikonEl("ara"), aramaGirdi, aramaTemizle);

  const teraziDeger = h("span.deger.sayi", {}, "—");
  const teraziCip = h("div.cip.terazi-cip.yok", { title: "Terazi" }, h("span.isik"), ikonEl("terazi", "ikon-k"), teraziDeger);
  const saat = h("span.saat.sayi");
  const dukkanAdi = h("span.dukkan-adi", {}, d.dukkanAdi);
  const logo = h("span.marka-logo", {}, ikonEl("fis", "ikon-k"));
  const yonetimCipi = h("button.yonetim-cipi", { onClick: yonetimdenCik, title: "Satış ekranına dön" },
    ikonEl("kilit", "ikon-k"), "Yönetim", h("span.cik", {}, "Çık"));

  const guncel = guncelleme({ fisAcik: () => !sepet.bos || !giris.bos });

  const ustCubuk = h("header.ust-cubuk", {},
    h("div.marka", {}, logo, dukkanAdi),
    yonetimCipi,
    arama,
    guncel.cip,
    teraziCip,
    saat,
    h("button.ikon-btn", { "aria-label": "Menü", onClick: menuyuAc }, ikonEl("menu")));

  // Yönetim moduna giriş: logoya 2 saniye basılı tut (parmak ya da fare).
  basiliTutunca(logo, yonetimeGir);

  /* ---------- Gövde ---------- */
  const fis = fisPaneli({ odemeAl, satirDuzenle, bosalt: fisiTemizle, indirimAc: indirimPenceresi, musteriAc });
  const girisPaneli = girisFisi({ satirDuzenle: girisSatirDuzenle, kaydet: girisKaydet, bosalt: girisTemizle });
  const izgara = urunIzgarasi({
    sec: urunSec,
    grupSec,
    duzenle: urunDuzenle,
    yeniUrun: () => urunDuzenle(null),
    baslikDuzenle: kategoriDuzenle,
  });
  const seritler = kategoriSeridi({
    sec: (id) => { aramayiKapat(); d.seciliKategori = id; ciz(); },
    yeniKategori: () => kategoriDuzenle(true),
  });

  kok.append(h("div.satis", {}, ustCubuk, h("main.govde", {}, fis, girisPaneli, izgara, seritler)));

  /* ---------- Çizim ---------- */
  function kategoriRengi(u) {
    return d.kategoriler.find((k) => k.id === u.kategoriId)?.renk || "#9aa0a6";
  }

  function ciz() {
    const yonetim = mod.yonetim;
    fis.hidden = yonetim;
    girisPaneli.hidden = !yonetim;
    yonetimCipi.hidden = !yonetim;
    if (!d.kategoriler.some((k) => k.id === d.seciliKategori)) d.seciliKategori = SIK_SATILANLAR;
    seritler.ciz(d.kategoriler, d.arama ? null : d.seciliKategori, { yonetim });
    const ortak = { renkBul: kategoriRengi, toptan: !yonetim && sepet.toptan, yonetim };
    const ipucu = yonetim ? "Dokun: mal girişi · Kalem: düzenle" : "";

    if (d.arama) {
      const aranan = trKucuk(d.arama.trim());
      const kelimeler = aranan.split(/\s+/).filter(Boolean);
      const bulunan = d.urunler.filter((u) =>
        kelimeler.every((k) => trKucuk(tamAd(u)).includes(k)) || (u.barkod && u.barkod.includes(aranan)));
      izgara.goster({
        ...ortak,
        baslikYazi: `“${d.arama.trim()}”`,
        ipucuYazi: `${bulunan.length} ürün bulundu`,
        urunler: bulunan,
        grupla: false,
        tamAdla: true,
        bosYazi: "Bu isimde ürün yok.",
      });
      return;
    }
    if (d.seciliKategori === SIK_SATILANLAR) {
      izgara.goster({
        ...ortak,
        baslikYazi: "Sık satılanlar",
        ipucuYazi: ipucu,
        urunler: d.urunler.filter((u) => u.sik),
        grupla: false,
        tamAdla: true,
        bosYazi: "Henüz sık satılan ürün işaretlenmedi.",
      });
      return;
    }
    const kat = d.kategoriler.find((k) => k.id === d.seciliKategori);
    izgara.goster({
      ...ortak,
      baslikYazi: kat?.ad || "",
      ipucuYazi: ipucu,
      urunler: d.urunler.filter((u) => u.kategoriId === d.seciliKategori),
      baslikKalemi: yonetim,
    });
  }

  async function yenile() {
    [d.kategoriler, d.urunler] = await Promise.all([api.kategoriler(), api.urunler()]);
    ciz();
  }

  /* ---------- Ürün seçimi (iki mod) ---------- */
  async function urunSec(u, miktar = null) {
    if (mod.yonetim) return girisEkle(u);
    const renk = kategoriRengi(u);
    if (u.birim === "kg") {
      const t = miktar ? { miktar, brut: null } : await tart(u);
      if (!t) return;
      sepet.ekle(u, t.miktar, renk, t.brut);
    } else {
      sepet.ekle(u, miktar || 1, renk);
    }
    if (d.arama) aramayiKapat();
  }

  async function grupSec(g) {
    const s = await cesitSec(g, { renk: kategoriRengi(g.cesitler[0]), toptan: !mod.yonetim && sepet.toptan, yonetim: mod.yonetim });
    if (!s) return;
    if (s.sec) return urunSec(s.sec);
    if (s.duzenle) return urunDuzenle(s.duzenle);
    if (s.yeni) {
      const ilk = g.cesitler[0];
      return urunDuzenle(null, { kategoriId: ilk.kategoriId, grup: g.ad, birim: ilk.birim });
    }
  }

  async function barkodIsle(metin) {
    let kod = metin.trim();
    let carpan = null;
    const yildiz = kod.indexOf("*");
    if (yildiz > 0) {                       // 3*869... -> 3 adet
      carpan = miktarOku(kod.slice(0, yildiz));
      kod = kod.slice(yildiz + 1).trim();
    }
    if (!kod) return;
    const u = await api.barkodla(kod);
    if (u) {
      urunSec(u, carpan);
      return;
    }
    if (!/^\d{4,}$/.test(kod)) {
      aramaGirdi.value = kod;
      aramaGirdi.dispatchEvent(new Event("input"));
      return;
    }
    if (!mod.yonetim) {
      bildir(`${kod} barkodu kayıtlı değil.`, { hata: true });
      return;
    }
    const ekle = await sor(`${kod}\n\nBu barkod kayıtlı değil. Yeni ürün olarak eklensin mi?`,
      { baslik: "Kayıtsız barkod", evet: "Ürün ekle" });
    if (ekle) urunDuzenle(null, { barkod: kod });
  }

  /* ---------- Satış ---------- */
  async function musteriAc() {
    const m = await musteriSec();
    if (m) sepet.musteriSec(m);
  }

  async function odemeAl(tur) {
    if (sepet.bos) return;
    const toplam = sepet.toplam;
    let alinan = null;
    let posa = tur === "KART" && ayarlar.yazarKasa;                 // kart hep gider, nakitte kasiyer seçer, veresiyede tahsil edilirken sorulur
    if (tur === "VERESIYE") {
      if (!sepet.musteri) {
        const m = await musteriSec();
        if (!m) return;
        sepet.musteriSec(m);
      }
      if (!(await veresiyeOnay(sepet.musteri, toplam))) return;
    } else if (tur === "NAKIT") {
      const s = await nakitAl(toplam);
      if (!s) return;
      alinan = s.alinan;
      posa = s.posa;
    } else if (!(await kartOnay(toplam))) {
      return;
    }
    const musteri = sepet.musteri;
    let satis;
    try {
      satis = await api.satisKaydet({
        satirlar: sepet.satirlar.map((s) => ({ urunId: s.urunId, ad: s.ad, fiyat: s.fiyat, miktar: s.miktar })),
        odeme: tur,
        toptan: sepet.toptan,
        indirim: sepet.indirim,
        musteriId: musteri?.id ?? null,
        posa,
      });
    } catch (hata) {
      bildir("Satış kaydedilemedi: " + hata, { hata: true, sure: 6000 });
      return;
    }
    sepet.bosalt();
    fis.sonSatisGoster({ toplam, alinan, odeme: tur, musteri: musteri?.adSoyad, stokaEklenen: satis.stokaEklenen });
    d.urunler = await api.urunler();
    ciz();
  }

  async function fisiTemizle() {
    if (sepet.bos) return;
    if (await sor("Fişteki bütün ürünler silinecek.", { baslik: "Fiş temizlensin mi?", evet: "Temizle", tehlikeli: true })) {
      sepet.bosalt();
    }
  }

  /* ---------- Yönetim: mal girişi ---------- */
  async function girisEkle(u) {
    const mevcut = giris.bul(u.id);
    const s = await girisSatiri(u, mevcut);
    if (!s) return;
    if (s === "silindi") return urunSilindi(u);
    if (s === "sil") { giris.sil(mevcut.anahtar); return; }
    giris.yaz({ urunId: u.id, ad: tamAd(u), birim: u.birim, renk: kategoriRengi(u), ...s });
    if (d.arama) aramayiKapat();
  }

  async function urunSilindi(u) {
    const satir = giris.bul(u.id);
    if (satir) giris.sil(satir.anahtar);       // silinen ürün giriş fişinde kalırsa fiş kaydedilemez
    bildir(`“${tamAd(u)}” silindi.`);
    await yenile();
  }

  function girisSatirDuzenle(satir) {
    const u = d.urunler.find((x) => x.id === satir.urunId);
    if (u) girisEkle(u);
  }

  async function girisKaydet() {
    if (giris.bos) return;
    const n = giris.satirlar.length;
    try {
      const s = await api.malGirisi({
        satirlar: giris.satirlar.map((x) => ({ urunId: x.urunId, miktar: x.miktar, alisFiyat: x.alisFiyat, satisFiyat: x.satisFiyat })),
        aciklama: null,
      });
      giris.bosalt();
      bildir(`Stoka eklendi: ${n} ürün · maliyet ${paraYaz(s.toplamMaliyet)}`);
    } catch (e) {
      bildir("Giriş kaydedilemedi: " + e, { hata: true, sure: 6000 });
      return;
    }
    await yenile();
  }

  async function girisTemizle() {
    if (!giris.bos && await sor("Giriş fişindeki bütün satırlar silinecek.", { baslik: "Giriş fişi temizlensin mi?", evet: "Temizle", tehlikeli: true })) {
      giris.bosalt();
    }
  }

  /* ---------- Yönetim: ürün ve kategori ---------- */
  async function urunDuzenle(u, varsayilan = {}) {
    if (!mod.yonetim) return;
    const kat = d.kategoriler.some((k) => k.id === d.seciliKategori) ? d.seciliKategori : undefined;
    const sonuc = await urunFormu({
      urun: u,
      varsayilan: { kategoriId: kat, ...varsayilan },
      kategoriler: d.kategoriler,
      urunler: d.urunler,
    });
    if (!sonuc) return;
    if (sonuc === "silindi") return urunSilindi(u);
    bildir(`“${tamAd(sonuc)}” kaydedildi.`);
    await yenile();
  }

  async function kategoriDuzenle(yeni = false) {
    if (!mod.yonetim) return;
    if (!d.kategoriler.length) yeni = true;
    const kat = yeni === true ? null : d.kategoriler.find((k) => k.id === d.seciliKategori);
    const sonuc = await kategoriFormu(kat);
    if (!sonuc) return;
    if (sonuc !== "silindi") d.seciliKategori = sonuc.id;
    await yenile();
  }

  /* ---------- Mod geçişleri ---------- */
  async function yonetimeGir() {
    if (mod.yonetim) return;
    klavyeKapat();
    if (!(await yonetimGirisi(d.pinVar))) return;
    d.pinVar = true;
    mod.ayarla(true);
    aramayiKapat();
    zamanAsimiKur();
  }

  async function yonetimdenCik() {
    if (!mod.yonetim) return;
    if (!giris.bos && !(await sor("Kaydedilmemiş giriş fişi silinecek.",
      { baslik: "Yönetimden çık", evet: "Kaydetmeden çık", tehlikeli: true }))) return;
    giris.bosalt();
    await api.yonetimKapat();
    mod.ayarla(false);
    aramayiKapat();
  }

  let zamanAsimi = null;
  function zamanAsimiKur() {
    clearTimeout(zamanAsimi);
    if (!mod.yonetim) return;
    zamanAsimi = setTimeout(async () => {
      // Yarım kalmış giriş fişi ya da açık pencere varken kendiliğinden çıkılmaz.
      if (!giris.bos || document.querySelector(".perde")) return zamanAsimiKur();
      await api.yonetimKapat();
      mod.ayarla(false);
      bildir("Yönetimden çıkıldı.");
    }, YONETIM_ZAMAN_ASIMI);
  }
  for (const olay of ["pointerdown", "keydown"]) document.addEventListener(olay, () => mod.yonetim && zamanAsimiKur(), true);
  mod.abone(() => ciz());

  /* ---------- Menü ---------- */
  function menuyuAc() {
    menuAc({
      guncelleme: guncel.pencere,
      veresiye: async () => { await veresiyeDefteri(); },
      terazi: teraziAyari,
      yedek: yedekEkrani,
      yazarKasa: yazarKasaAyari,
      pinDegistir: async () => { if (await pinBelirle()) bildir("PIN değiştirildi."); },
      yonetimdenCik,
      programiKapat,
    });
  }

  async function programiKapat() {
    const acik = !sepet.bos || !giris.bos;
    const evet = await sor(acik ? "Açık fişte ürün var. Yine de program kapatılsın mı?" : "Program kapatılsın mı?",
      { baslik: "Programı kapat", evet: "Kapat", hayir: "Vazgeç", tehlikeli: acik });
    if (evet) api.programiKapat();
  }

  /* ---------- Arama ---------- */
  aramaGirdi.addEventListener("input", () => {
    d.arama = aramaGirdi.value;
    aramaTemizle.style.visibility = d.arama ? "visible" : "hidden";
    ciz();
  });
  // Ekran klavyesi parmakla dokununca açılır; fareyle tıklayınca fiziksel klavye kullanılır.
  aramaGirdi.addEventListener("pointerdown", (e) => {
    if (!parmakla(e)) return;
    klavyeAc({ hedef: aramaGirdi, tamam: aramaEnter, kapaninca: () => aramaGirdi.blur() });
  });
  aramaGirdi.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); aramaEnter(); }
    if (e.key === "Escape") aramayiKapat();
  });
  aramaTemizle.addEventListener("click", (e) => { e.preventDefault(); aramayiKapat(); });

  async function aramaEnter() {
    const metin = aramaGirdi.value.trim();
    if (!metin) return;
    const u = await api.barkodla(metin);
    if (u) { aramayiKapat(); urunSec(u); return; }
    const bulunan = izgara.querySelectorAll(".urun-kutu");
    if (bulunan.length === 1) bulunan[0].click();
  }

  function aramayiKapat() {
    aramaGirdi.value = "";
    d.arama = "";
    aramaTemizle.style.visibility = "hidden";
    klavyeKapat();
    ciz();
  }

  /* ---------- Barkod okuyucu ----------
     Okuyucu klavye gibi yazar ve sonunda Enter'a basar.
     Odak bir yazı kutusunda değilken gelen tuşlar burada toplanır. */
  let barkodTampon = "";
  let barkodZaman = 0;
  document.addEventListener("keydown", (e) => {
    if (document.querySelector(".perde")) return;
    const odak = document.activeElement;
    if (odak && (odak.tagName === "INPUT" || odak.tagName === "TEXTAREA")) return;
    const simdi = Date.now();
    if (simdi - barkodZaman > 120) barkodTampon = "";
    barkodZaman = simdi;
    if (e.key === "Enter") {
      if (barkodTampon) { barkodIsle(barkodTampon); barkodTampon = ""; }
      e.preventDefault();
    } else if (e.key.length === 1) {
      barkodTampon += e.key;
    }
  });

  // Toptan modu açılıp kapanınca ürün kutularındaki fiyatlar değişsin.
  let sonToptan = sepet.toptan;
  sepet.abone(() => {
    if (sepet.toptan !== sonToptan) { sonToptan = sepet.toptan; ciz(); }
  });

  /* ---------- Terazi ---------- */
  terazi.abone((o) => {
    teraziCip.classList.remove("yok", "kararli", "oynuyor");
    if (!o.bagli) {
      teraziCip.classList.add("yok");
      teraziDeger.textContent = o.ayarli ? "Bekleniyor" : "Terazi yok";
      return;
    }
    teraziCip.classList.add(o.kararli ? "kararli" : "oynuyor");
    teraziDeger.textContent = (o.agirlik || 0).toFixed(3).replace(".", ",") + " kg";
  });

  /* ---------- Saat ---------- */
  function saatCiz() {
    const t = new Date();
    saat.textContent = t.toLocaleDateString("tr-TR", { weekday: "short", day: "numeric", month: "short" }) +
      " · " + t.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  }
  saatCiz();
  setInterval(saatCiz, 15000);

  /* ---------- Başlat ---------- */
  (async () => {
    try {
      const b = await api.baslangic();
      Object.assign(d, { kategoriler: b.kategoriler, urunler: b.urunler, dukkanAdi: b.dukkanAdi, pinVar: b.pinVar });
      ayarlar.yazarKasa = b.yazarKasa;
      ayarlar.surum = b.surum;
      dukkanAdi.textContent = b.dukkanAdi;
      if (b.yedekUyari) bildir(b.yedekUyari, { hata: true, sure: 10000 });
    } catch (e) {
      bildir("Veriler okunamadı: " + e, { hata: true, sure: 10000 });
    }
    ciz();
  })();
}
