// Mal girişi fişi (yönetim modunda solda görünür).
// Satır: { anahtar, urunId, ad, birim, renk, miktar, alisFiyat, satisFiyat, eskiSatis }
// satisFiyat null ise ürünün satış fiyatı değişmez.
import { tutarHesapla } from "../yardimci/bicim.js";

let satirlar = [];
let sayac = 0;
let sonEklenen = null;
const aboneler = new Set();
const haberVer = () => { for (const f of aboneler) f(); };

export const giris = {
  abone(f) { aboneler.add(f); return () => aboneler.delete(f); },
  get satirlar() { return satirlar; },
  get bos() { return satirlar.length === 0; },
  get sonEklenen() { return sonEklenen; },
  get toplamMaliyet() {
    return satirlar.reduce((t, s) => t + (s.alisFiyat != null ? tutarHesapla(s.alisFiyat, s.miktar) : 0), 0);
  },
  bul(urunId) { return satirlar.find((s) => s.urunId === urunId) || null; },

  /** Aynı ürün zaten fişteyse satırı günceller, yoksa ekler. */
  yaz(satir) {
    const var_ = satirlar.find((s) => s.urunId === satir.urunId);
    if (var_) {
      Object.assign(var_, satir);
      sonEklenen = var_.anahtar;
    } else {
      const s = { ...satir, anahtar: ++sayac };
      satirlar = [...satirlar, s];
      sonEklenen = s.anahtar;
    }
    haberVer();
  },
  sil(anahtar) {
    satirlar = satirlar.filter((s) => s.anahtar !== anahtar);
    haberVer();
  },
  bosalt() {
    satirlar = [];
    sonEklenen = null;
    haberVer();
  },
};
