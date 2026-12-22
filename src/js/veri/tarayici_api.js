// Tarayıcıda (Tauri dışında) açılınca kullanılan sahte arka uç.
// Gerçek arka ucun (src-tauri/src/komut) davranışını bellekte taklit eder; tasarım ve deneme içindir.
// Sayfa yenilenince her şey başa döner. Deneme PIN'i: ilk girişte ne belirlenirse.

import { KATEGORILER, URUNLER } from "./ornek_veri.js";
import { tcGecerli, tcGizle } from "../yardimci/kimlik.js";

const vt = {
  kategoriler: KATEGORILER.map((k) => ({ ...k })),
  urunler: URUNLER.map((u) => ({ ...u })),
  fiyatlar: [],
  musteriler: [],
  cari: [],
  satisNo: 0,
  pin: null,
  yazarKasa: true,
  terazi: null,
  usb: null,
  yedekler: [],
  yonetim: false,
  hatali: 0,
  kilitBitis: 0,
};
let sayac = 1000;
const yeniId = (on) => on + ++sayac;
const simdi = () => Date.now();
const bekle = () => new Promise((r) => setTimeout(r, 30));

for (const u of vt.urunler) {
  const zaman = simdi() - 90 * 864e5;
  vt.fiyatlar.push({ urunId: u.id, tur: "satis", tutar: u.fiyat, zaman, kaynak: "elle" });
  if (u.toptanFiyat) vt.fiyatlar.push({ urunId: u.id, tur: "toptan", tutar: u.toptanFiyat, zaman, kaynak: "elle" });
  vt.fiyatlar.push({ urunId: u.id, tur: "alis", tutar: u.alisFiyat, zaman, kaynak: "elle" });
}

const kopya = (x) => (x ? structuredClone(x) : x);
const bos = (s) => {
  const t = (s ?? "").toString().trim();
  return t ? t : null;
};
function yetki() {
  if (!vt.yonetim) throw "Bu işlem için yönetim moduna girin.";
}
function fiyatIsle(urunId, tur, tutar, kaynak) {
  const gecmis = vt.fiyatlar.filter((f) => f.urunId === urunId && f.tur === tur);
  if (!gecmis.length && tutar == null) return;
  if (gecmis.length && gecmis[gecmis.length - 1].tutar === tutar) return;
  vt.fiyatlar.push({ urunId, tur, tutar, zaman: simdi(), kaynak });
}
function bakiye(m) {
  return vt.cari.filter((c) => c.musteriId === m.id)
    .reduce((t, c) => t + (c.tur === "borc" ? c.tutar : -c.tutar), 0);
}
function musteriCikti(m) {
  const son = vt.cari.filter((c) => c.musteriId === m.id).map((c) => c.zaman);
  // Satış modunda T.C. tam verilmez (KVKK); Rust tarafı da aynısını yapar.
  const tc = m.tc && !vt.yonetim ? tcGizle(m.tc) : m.tc;
  return { ...m, tc, bakiye: bakiye(m), sonHareket: son.length ? Math.max(...son) : null };
}
export const tarayiciApi = {
  async baslangic() {
    return { dukkanAdi: "Dükkanım", pinVar: vt.pin !== null, yazarKasa: vt.yazarKasa, yedekUyari: null, surum: "0.0.0", kategoriler: kopya(vt.kategoriler), urunler: kopya(vt.urunler) };
  },
  async kategoriler() { return kopya(vt.kategoriler); },
  async urunler() { return kopya(vt.urunler); },
  async barkodla(barkod) { return kopya(vt.urunler.find((u) => u.barkod === barkod.trim()) || null); },

  async satisKaydet(s) {
    await bekle();
    if (s.odeme === "VERESIYE" && !s.musteriId) throw "Veresiye için müşteri seçin.";
    const ara = s.satirlar.reduce((t, x) => t + Math.round(x.fiyat * x.miktar), 0);
    const toplam = ara - Math.max(0, Math.min(s.indirim, ara));
    const id = yeniId("s");
    const yuvarla = (m) => Math.round(m * 1000) / 1000;
    const stokaEklenen = [];
    for (const x of s.satirlar) {
      const u = vt.urunler.find((y) => y.id === x.urunId);
      if (!u) continue;
      const eksik = yuvarla(x.miktar - u.stok);
      if (eksik > 0) {
        const e = stokaEklenen.find((y) => y.id === u.id);
        if (e) e.eklenen = yuvarla(e.eklenen + eksik);
        else stokaEklenen.push({ id: u.id, ad: x.ad, birim: u.birim, vardi: Math.max(0, u.stok), eklenen: eksik });
      }
      u.stok = Math.max(0, yuvarla(u.stok - x.miktar));
    }
    vt.satisNo += 1;
    if (s.odeme === "VERESIYE" && toplam > 0) {
      vt.cari.push({ id: yeniId("c"), musteriId: s.musteriId, tur: "borc", tutar: toplam, satisId: id,
        aciklama: `Satış #${vt.satisNo}`, zaman: simdi() });
    }
    return { id, no: vt.satisNo, toplam, stokaEklenen };
  },

  async pinIlk(pin) {
    if (vt.pin !== null) throw "PIN zaten belirlenmiş.";
    if (!/^\d{4}$/.test(pin)) throw "PIN 4 rakam olmalı.";
    vt.pin = pin;
    vt.yonetim = true;
  },
  async pinDogrula(pin) {
    await bekle();
    if (vt.kilitBitis > simdi()) return { tamam: false, bekle: Math.ceil((vt.kilitBitis - simdi()) / 1000), kalanHak: 0 };
    if (pin === vt.pin) {
      vt.yonetim = true; vt.hatali = 0; vt.kilitBitis = 0;
      return { tamam: true, bekle: 0, kalanHak: 5 };
    }
    vt.hatali += 1;
    if (vt.hatali >= 5) { vt.kilitBitis = simdi() + 60000; return { tamam: false, bekle: 60, kalanHak: 0 }; }
    return { tamam: false, bekle: 0, kalanHak: 5 - vt.hatali };
  },
  async pinDegistir(pin) {
    yetki();
    if (!/^\d{4}$/.test(pin)) throw "PIN 4 rakam olmalı.";
    vt.pin = pin;
  },
  async yazarKasaAyarla(acik) { yetki(); vt.yazarKasa = acik; },
  async yonetimKapat() { vt.yonetim = false; },

  async urunKaydet(g) {
    yetki();
    await bekle();
    const ad = (g.ad || "").trim();
    const grup = bos(g.grup);
    const barkod = bos(g.barkod);
    if (!ad) throw grup ? "Çeşidin adını yazın." : "Ürünün adını yazın.";
    if (!(g.fiyat > 0)) throw "Satış fiyatını yazın.";
    if (!vt.kategoriler.some((k) => k.id === g.kategoriId)) throw "Kategori seçin.";
    if (g.kdv != null && ![1, 10].includes(g.kdv)) throw "KDV oranı %1 ya da %10 olmalı.";
    if (barkod) {
      const sahibi = vt.urunler.find((u) => u.barkod === barkod && u.id !== g.id);
      if (sahibi) throw `Bu barkod zaten “${sahibi.grup ? sahibi.grup + " " : ""}${sahibi.ad}” ürününde kayıtlı.`;
    }
    let u = g.id && vt.urunler.find((x) => x.id === g.id);
    if (g.id && !u) throw "Ürün bulunamadı.";
    if (!u) { u = { id: yeniId("u"), stok: 0 }; vt.urunler.push(u); }
    Object.assign(u, { kategoriId: g.kategoriId, grup, ad, birim: g.birim, barkod, sik: !!g.sik, kdv: g.kdv ?? null });
    fiyatIsle(u.id, "satis", g.fiyat, "elle");
    fiyatIsle(u.id, "toptan", g.toptanFiyat ?? null, "elle");
    if (g.alisFiyat != null) fiyatIsle(u.id, "alis", g.alisFiyat, "elle");
    u.fiyat = g.fiyat;
    u.toptanFiyat = g.toptanFiyat ?? null;
    if (g.alisFiyat != null) u.alisFiyat = g.alisFiyat;
    return kopya(u);
  },
  async urunSil(id) {
    yetki();
    vt.urunler = vt.urunler.filter((u) => u.id !== id);
  },
  async kategoriKaydet(g) {
    yetki();
    const ad = (g.ad || "").trim();
    if (!ad) throw "Kategorinin adını yazın.";
    let k = g.id && vt.kategoriler.find((x) => x.id === g.id);
    if (!k) { k = { id: yeniId("k"), sira: vt.kategoriler.length + 1 }; vt.kategoriler.push(k); }
    Object.assign(k, { ad, renk: g.renk });
    return kopya(k);
  },
  async kategoriSil(id) {
    yetki();
    const n = vt.urunler.filter((u) => u.kategoriId === id).length;
    if (n) throw `Bu kategoride ${n} ürün var. Önce ürünleri başka kategoriye taşıyın ya da silin.`;
    vt.kategoriler = vt.kategoriler.filter((k) => k.id !== id);
  },
  async fiyatGecmisi(id) {
    yetki();
    return vt.fiyatlar.filter((f) => f.urunId === id).slice().reverse()
      .map(({ tur, tutar, zaman, kaynak }) => ({ tur, tutar, zaman, kaynak }));
  },
  async malGirisi(g) {
    yetki();
    await bekle();
    if (!g.satirlar.length) throw "Giriş fişi boş.";
    let toplam = 0;
    for (const s of g.satirlar) {
      const u = vt.urunler.find((x) => x.id === s.urunId);
      if (!u) throw "Girişteki bir ürün bulunamadı.";
      u.stok = Math.round((u.stok + s.miktar) * 1000) / 1000;
      if (s.alisFiyat != null) {
        toplam += Math.round(s.alisFiyat * s.miktar);
        fiyatIsle(u.id, "alis", s.alisFiyat, "mal_girisi");
        u.alisFiyat = s.alisFiyat;
      }
      if (s.satisFiyat != null) {
        fiyatIsle(u.id, "satis", s.satisFiyat, "mal_girisi");
        u.fiyat = s.satisFiyat;
      }
    }
    return { id: yeniId("g"), toplamMaliyet: toplam };
  },

  async musteriler() { return vt.musteriler.map(musteriCikti); },
  async musteriKaydet(g) {
    if (g.id) yetki();
    const adSoyad = (g.adSoyad || "").trim().split(/\s+/).filter(Boolean).join(" ");
    if (!adSoyad) throw "Müşterinin adını ve soyadını yazın.";
    const tc = bos(g.tc)?.replace(/\s/g, "") ?? null;
    if (tc && !tcGecerli(tc)) throw "T.C. kimlik numarası geçersiz. 11 haneyi kontrol edin.";
    const baska = tc && vt.musteriler.find((m) => m.tc === tc && m.id !== g.id);
    if (baska) throw `Bu T.C. kimlik numarası zaten “${baska.adSoyad}” adına kayıtlı.`;
    let m = g.id && vt.musteriler.find((x) => x.id === g.id);
    if (!m) { m = { id: yeniId("m") }; vt.musteriler.push(m); }
    Object.assign(m, { adSoyad, tc, telefon: bos(g.telefon), adres: bos(g.adres), aciklama: bos(g.aciklama) });
    return musteriCikti(m);
  },
  async musteriSil(id) {
    yetki();
    const m = vt.musteriler.find((x) => x.id === id);
    if (m && bakiye(m) !== 0) throw "Hesabı kapanmamış müşteri silinemez.";
    vt.musteriler = vt.musteriler.filter((x) => x.id !== id);
  },
  async musteriHareketleri(id) {
    return vt.cari.filter((c) => c.musteriId === id).slice().reverse().map((c) => ({ ...c }));
  },
  async tahsilat(musteriId, tutar, aciklama, posa) {
    if (!(tutar > 0)) throw "Alınan tutarı yazın.";
    vt.cari.push({ id: yeniId("c"), musteriId, tur: "tahsilat", tutar, aciklama: bos(aciklama), posa, satisId: null, zaman: simdi() });
    return musteriCikti(vt.musteriler.find((m) => m.id === musteriId));
  },

  async teraziDurumu() {
    yetki();
    return { portlar: [{ yol: "/dev/ttyS0", ad: "COM 1" }, { yol: "/dev/ttyUSB0", ad: "USB 1" }], ayar: vt.terazi, ham: [], gecmis: ["22.12 09:00:00 | okuma başladı: /dev/ttyS0 9600 Enq"] };
  },
  /** Deneme: COM 1'de terazi var, USB 1'den okunamayan veri geliyor. */
  async teraziBul(port) {
    yetki();
    await new Promise((r) => setTimeout(r, 600));
    if (port !== "/dev/ttyS0") {
      return { hata: "Teraziden gelen veri okunamadı. Alttaki yazının fotoğrafını çekin.", ham: [2, 48, 48, 53, 51, 53, 13] };
    }
    vt.terazi = { port, hiz: 9600, sorgu: "enq" };
    return { hata: null, ham: [] };
  },
  async teraziKaldir() { yetki(); vt.terazi = null; },

  async guncellemeBak() { await bekle(); return window.deneSurum || null; },
  async guncellemeYuzde() { return 40; },
  async guncelle() { await new Promise((r) => setTimeout(r, 1500)); },
  async yenidenBaslat() { location.reload(); },

  async yedekDurumu() {
    yetki();
    return {
      yedekler: kopya(vt.yedekler), bellekler: [{ yol: "/media/dukkan/YEDEK", ad: "YEDEK" }],
      usb: vt.usb, usbTakili: Boolean(vt.usb), usbSon: vt.yedekler.find((y) => y.usb)?.zaman ?? null,
    };
  },
  async yedekSimdi() {
    yetki();
    for (const usb of vt.usb ? [true, false] : [false]) {
      vt.yedekler = vt.yedekler.filter((y) => y.usb !== usb);
      vt.yedekler.unshift({ yol: `deneme-${usb}`, zaman: simdi(), usb });
    }
  },
  async yedekUsbSec(yol) { yetki(); vt.usb = yol; if (yol) await this.yedekSimdi(); },
  async yedektenDon() { yetki(); },

  async programiKapat() { window.close(); },

  /** Terazi: her ölçümde dinleyici({ bagli, agirlik, kararli }) çağrılır. */
  teraziDinle(dinleyici) {
    // Deneme terazisi: 4 sn boş, 8 sn üstünde ~0,535 kg ürün var.
    let t = 0;
    const id = setInterval(() => {
      t = (t + 1) % 40;
      const dolu = t >= 13;
      const oynama = t < 16 && dolu ? (Math.random() - 0.5) * 0.02 : 0;
      if (window.deneTerazi) return dinleyici(window.deneTerazi);
      dinleyici({ ayarli: true, bagli: true, agirlik: dolu ? 0.535 + oynama : 0, kararli: !dolu || t >= 16 });
    }, 300);
    return () => clearInterval(id);
  },
};
