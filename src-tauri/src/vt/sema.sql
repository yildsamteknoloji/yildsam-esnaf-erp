-- Veritabanı şeması, sürüm 1.
--
-- Kurallar (sunucuyla eşitlemeye hazır olmak için):
--   * Her kaydın kimliği UUID'dir; iki cihazda açılan kayıtlar çakışmaz.
--   * Hiçbir şey gerçekten silinmez: silindi = 1 yapılır.
--   * Fiyat ve stok üzerine yazılmaz; her değişiklik yeni satır olarak eklenir.
--     Güncel fiyat = en son fiyat satırı, stok = hareketlerin toplamı.
--   * Para kuruş, miktar binde birim (adet x 1000 ya da gram) olarak tamsayı tutulur.
--   * Zaman: 1970'ten beri milisaniye.

CREATE TABLE ayar (
  anahtar TEXT PRIMARY KEY,
  deger   TEXT NOT NULL
);

CREATE TABLE kategori (
  id      TEXT PRIMARY KEY,
  ad      TEXT NOT NULL,
  renk    TEXT NOT NULL,
  sira    INTEGER NOT NULL DEFAULT 0,
  silindi INTEGER NOT NULL DEFAULT 0,
  degisti INTEGER NOT NULL
);

-- Çeşitli ürünlerde "grup" ana ürünün adıdır (Pirinç), "ad" çeşidin adıdır (Baldo).
CREATE TABLE urun (
  id          TEXT PRIMARY KEY,
  kategori_id TEXT NOT NULL REFERENCES kategori(id),
  grup        TEXT,
  ad          TEXT NOT NULL,
  birim       TEXT NOT NULL CHECK (birim IN ('adet', 'kg')),
  barkod      TEXT,
  sik         INTEGER NOT NULL DEFAULT 0,
  silindi     INTEGER NOT NULL DEFAULT 0,
  olusturuldu INTEGER NOT NULL,
  degisti     INTEGER NOT NULL
);
CREATE UNIQUE INDEX urun_barkod ON urun(barkod) WHERE barkod IS NOT NULL AND silindi = 0;
CREATE INDEX urun_kategori ON urun(kategori_id);

-- Fiyat geçmişi. tutar NULL: o tür fiyat kaldırıldı (ör. toptan fiyatı artık yok).
CREATE TABLE fiyat (
  id      TEXT PRIMARY KEY,
  urun_id TEXT NOT NULL REFERENCES urun(id),
  tur     TEXT NOT NULL CHECK (tur IN ('satis', 'toptan', 'alis')),
  tutar   INTEGER,
  zaman   INTEGER NOT NULL,
  kaynak  TEXT NOT NULL
);
CREATE INDEX fiyat_urun ON fiyat(urun_id, tur, zaman);

CREATE TABLE mal_girisi (
  id             TEXT PRIMARY KEY,
  zaman          INTEGER NOT NULL,
  aciklama       TEXT,
  toplam_maliyet INTEGER NOT NULL
);

CREATE TABLE stok_hareket (
  id            TEXT PRIMARY KEY,
  urun_id       TEXT NOT NULL REFERENCES urun(id),
  tur           TEXT NOT NULL CHECK (tur IN ('giris', 'satis', 'sayim', 'iade')),
  miktar        INTEGER NOT NULL,
  birim_maliyet INTEGER,
  belge_id      TEXT,
  zaman         INTEGER NOT NULL
);
CREATE INDEX stok_urun ON stok_hareket(urun_id);

-- Veresiye defteri. TC kimlik no, ödenmeyen borcun takibi için tutulur (KVKK kapsamında kişisel veri).
CREATE TABLE musteri (
  id          TEXT PRIMARY KEY,
  ad_soyad    TEXT NOT NULL,
  telefon     TEXT,
  tc          TEXT,
  adres       TEXT,
  aciklama    TEXT,
  silindi     INTEGER NOT NULL DEFAULT 0,
  olusturuldu INTEGER NOT NULL,
  degisti     INTEGER NOT NULL
);

CREATE TABLE satis (
  id         TEXT PRIMARY KEY,
  no         INTEGER NOT NULL,
  zaman      INTEGER NOT NULL,
  ara_toplam INTEGER NOT NULL,
  indirim    INTEGER NOT NULL,
  toplam     INTEGER NOT NULL,
  odeme      TEXT NOT NULL CHECK (odeme IN ('nakit', 'kart', 'veresiye')),
  toptan     INTEGER NOT NULL,
  musteri_id TEXT REFERENCES musteri(id),
  iptal      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX satis_zaman ON satis(zaman);

-- Satış anındaki ad, fiyat ve maliyet satırın içinde saklanır; sonradan fiyat değişse de geçmiş doğru kalır.
CREATE TABLE satis_satir (
  id            TEXT PRIMARY KEY,
  satis_id      TEXT NOT NULL REFERENCES satis(id),
  urun_id       TEXT NOT NULL REFERENCES urun(id),
  ad            TEXT NOT NULL,
  miktar        INTEGER NOT NULL,
  birim_fiyat   INTEGER NOT NULL,
  tutar         INTEGER NOT NULL,
  birim_maliyet INTEGER
);
CREATE INDEX satis_satir_satis ON satis_satir(satis_id);

CREATE TABLE cari_hareket (
  id         TEXT PRIMARY KEY,
  musteri_id TEXT NOT NULL REFERENCES musteri(id),
  tur        TEXT NOT NULL CHECK (tur IN ('borc', 'tahsilat')),
  tutar      INTEGER NOT NULL CHECK (tutar > 0),
  satis_id   TEXT REFERENCES satis(id),
  aciklama   TEXT,
  zaman      INTEGER NOT NULL
);
CREATE INDEX cari_musteri ON cari_hareket(musteri_id);
