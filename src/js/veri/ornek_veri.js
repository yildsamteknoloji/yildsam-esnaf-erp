// Tarayıcıda denemek için örnek veriler (Rust tarafındaki src-tauri/src/vt/ornek.rs ile aynı).
// Gerçek programda veriler bilgisayardaki veritabanından gelir.

export const KATEGORILER = [
  ["k1", "Ekmek & Unlu", "#e37400"],
  ["k2", "İçecek", "#1a73e8"],
  ["k3", "Sigara", "#5f6368"],
  ["k4", "Kahvaltılık", "#f9ab00"],
  ["k5", "Şarküteri", "#d93025"],
  ["k6", "Manav", "#188038"],
  ["k7", "Bakliyat", "#9334e6"],
  ["k8", "Temizlik", "#12b5cb"],
].map(([id, ad, renk], i) => ({ id, ad, renk, sira: i + 1 }));

// [kategori, grup, ad, fiyat TL, toptan TL, birim, barkod, sık, stok]
const SATIRLAR = [
  ["k1", "", "Ekmek", 15, 0, "adet", "", true, 60],
  ["k1", "", "Simit", 20, 0, "adet", "", true, 3],
  ["k1", "", "Poğaça", 25, 0, "adet", "", false, 20],
  ["k2", "", "Su 0,5 L", 10, 7.5, "adet", "8690000000101", true, 48],
  ["k2", "", "Coca-Cola 1 L", 55, 47, "adet", "8690000000031", false, 24],
  ["k2", "", "Ayran 300 ml", 20, 16, "adet", "8690000000102", true, 30],
  ["k2", "", "Çay 1 kg", 290, 0, "adet", "8690000000024", false, 0],
  ["k3", "", "Marlboro Touch Blue", 105, 100, "adet", "8690000000017", true, 40],
  ["k3", "", "Parliament Night Blue", 110, 0, "adet", "8690000000018", false, 30],
  ["k4", "", "Yumurta 10'lu", 85, 0, "adet", "8690000000201", false, 12],
  ["k4", "", "Süt 1 L", 45, 40, "adet", "8690000000202", true, 20],
  ["k4", "", "Bal 450 g", 240, 0, "adet", "8690000000204", false, 2],
  ["k5", "", "Beyaz Peynir", 320, 290, "kg", "", true, 8.5],
  ["k5", "", "Kaşar Peyniri", 450, 0, "kg", "", false, 6],
  ["k5", "", "Sucuk", 650, 0, "kg", "", false, 4.2],
  ["k6", "", "Domates", 35, 0, "kg", "", true, 30],
  ["k6", "", "Patates", 20, 0, "kg", "", false, 50],
  ["k6", "", "Muz", 70, 0, "kg", "", false, 12],
  ["k7", "Pirinç", "Baldo", 95, 85, "kg", "", true, 8],
  ["k7", "Pirinç", "Osmancık", 80, 72, "kg", "", false, 3],
  ["k7", "Pirinç", "Basmati", 120, 0, "kg", "", false, 5],
  ["k7", "Pirinç", "Kırık", 45, 0, "kg", "", false, 10],
  ["k7", "Mercimek", "Kırmızı", 70, 0, "kg", "", false, 4],
  ["k7", "Mercimek", "Yeşil", 75, 0, "kg", "", false, 6],
  ["k7", "", "Nohut", 90, 0, "kg", "", false, 15],
  ["k7", "", "Ülker Çikolatalı Gofret", 15, 11, "adet", "8690000000301", true, 40],
  ["k8", "", "Bulaşık Deterjanı", 85, 0, "adet", "8690000000401", false, 10],
  ["k8", "", "Poşet", 0.5, 0, "adet", "", true, 500],
];

const kurus = (tl) => Math.round(tl * 100);

export const URUNLER = SATIRLAR.map(([kategoriId, grup, ad, fiyat, toptan, birim, barkod, sik, stok], i) => ({
  id: "u" + (i + 1),
  kategoriId,
  grup: grup || null,
  ad,
  birim,
  barkod: barkod || null,
  sik,
  fiyat: kurus(fiyat),
  toptanFiyat: toptan ? kurus(toptan) : null,
  alisFiyat: kurus(fiyat * 0.75),
  kdv: null,
  stok,
}));
