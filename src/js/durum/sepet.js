// Fiş (sepet) durumu. Ekran bileşenleri abone olur, her değişiklikte yeniden çizer.
//
// Toptan modu: açıkken toptan fiyatı olan ürünler toptan fiyattan hesaplanır.
// İndirim: fişin sonunda yapılır (hesabı düzleme). Fişe ürün eklenir/çıkarılırsa
// indirim sıfırlanır; böylece eski indirim yanlışlıkla yeni toplama uygulanmaz.
import { tutarHesapla } from "../yardimci/bicim.js";
import { tamAd } from "../yardimci/urun.js";

let satirlar = [];
let sonEklenen = null;
let sayac = 0;
let toptan = false;
let indirim = 0;
let musteri = null; // { id, adSoyad, bakiye } - toptan/veresiye satışta kime satıldığı
const aboneler = new Set();

function haberVer() {
  for (const f of aboneler) f();
}

/** Satırın geçerli fiyatı: elle değiştirildiyse o, değilse moda göre perakende/toptan. */
function fiyatBelirle(s) {
  if (s.elleFiyat !== null) return s.elleFiyat;
  return toptan && s.toptanFiyat ? s.toptanFiyat : s.perakendeFiyat;
}

function degisti() {
  indirim = 0;
  haberVer();
}

export const sepet = {
  abone(f) { aboneler.add(f); return () => aboneler.delete(f); },

  get satirlar() { return satirlar; },
  get sonEklenen() { return sonEklenen; },
  get bos() { return satirlar.length === 0; },
  get adet() { return satirlar.length; },
  get toptan() { return toptan; },
  get indirim() { return indirim; },
  get musteri() { return musteri; },
  get araToplam() { return satirlar.reduce((t, s) => t + tutarHesapla(s.fiyat, s.miktar), 0); },
  get toplam() { return this.araToplam - indirim; },
  /** Fişe teraziden giren son satırda terazinin gösterdiği toplam (kg); poşet ve altındakiler dahil. */
  get sonBrut() { return satirlar.findLast((s) => s.brut)?.brut ?? null; },
  /** Ürün şimdi eklense hangi fiyattan girer? */
  fiyatiNe(urun) { return toptan && urun.toptanFiyat ? urun.toptanFiyat : urun.fiyat; },

  /** Adetli ürün aynı fiyattaysa satırı büyütür; tartılan ürün her seferinde yeni satır. */
  ekle(urun, miktar = 1, renk = null, brut = null) {
    const ayni = urun.birim !== "kg" &&
      satirlar.find((s) => s.urunId === urun.id && s.elleFiyat === null);
    if (ayni) {
      ayni.miktar = yuvarla(ayni.miktar + miktar);
      sonEklenen = ayni.anahtar;
    } else {
      const s = {
        anahtar: ++sayac,
        urunId: urun.id,
        ad: tamAd(urun),
        perakendeFiyat: urun.fiyat,
        toptanFiyat: urun.toptanFiyat || null,
        elleFiyat: null,
        fiyat: 0,
        miktar,
        birim: urun.birim,
        renk,
        brut,
      };
      s.fiyat = fiyatBelirle(s);
      satirlar = [...satirlar, s];
      sonEklenen = s.anahtar;
    }
    degisti();
  },

  artir(anahtar, fark) {
    const s = satirlar.find((x) => x.anahtar === anahtar);
    if (!s) return;
    const yeni = yuvarla(s.miktar + fark);
    if (yeni <= 0) return this.sil(anahtar);
    s.miktar = yeni;
    sonEklenen = anahtar;
    degisti();
  },

  guncelle(anahtar, { miktar, fiyat }) {
    const s = satirlar.find((x) => x.anahtar === anahtar);
    if (!s) return;
    if (miktar !== undefined) s.miktar = yuvarla(miktar);
    if (fiyat !== undefined && fiyat !== s.fiyat) {
      s.elleFiyat = fiyat;
      s.fiyat = fiyat;
    }
    if (s.miktar <= 0) return this.sil(anahtar);
    sonEklenen = anahtar;
    degisti();
  },

  sil(anahtar) {
    satirlar = satirlar.filter((x) => x.anahtar !== anahtar);
    if (sonEklenen === anahtar) sonEklenen = null;
    degisti();
  },

  /** Toptan modunu aç/kapat; elle fiyat verilmemiş satırlar yeniden fiyatlanır. */
  toptanYap(acik) {
    toptan = Boolean(acik);
    for (const s of satirlar) s.fiyat = fiyatBelirle(s);
    sonEklenen = null;
    degisti();
  },

  /** İndirim tutarı (kuruş). Ara toplamdan büyük olamaz. */
  indirimYap(kurus) {
    indirim = Math.max(0, Math.min(Math.round(kurus), this.araToplam));
    haberVer();
  },

  /** Fişe müşteri bağla (null: kaldır). İndirimi sıfırlamaz. */
  musteriSec(m) {
    musteri = m ? { id: m.id, adSoyad: m.adSoyad, bakiye: m.bakiye } : null;
    haberVer();
  },

  bosalt() {
    musteri = null;
    satirlar = [];
    sonEklenen = null;
    toptan = false;
    indirim = 0;
    haberVer();
  },
};

function yuvarla(x) {
  return Math.round(x * 1000) / 1000;
}
