# Yıldsam Esnaf ERP

Bakkal, manav, kuruyemişçi gibi küçük dükkânlar için dokunmatik kasa ve stok programı. Linux'ta çalışır, internet olmadan da satış yapar.

- **Satış:** ürüne dokun, tart, parasını al. Nakit, kart, veresiye, toptan fiyat, indirim, barkod.
- **Terazi:** RS-232 bağlantılı CAS teraziler. Kilo ve tutar canlı görünür, dara alınır, terazi kendiliğinden bulunur.
- **Stok:** mal girişi, kalan miktar, fiyat geçmişi, ana ürün ve çeşitleri.
- **Veresiye defteri:** müşteri, borç, tahsilat.
- **Yedek:** her gün kendiliğinden, istenirse USB belleğe.
- **Güncelleme:** yeni sürüm çıkınca ekranda "Güncelle" düğmesi görünür. Paketler imzalıdır.

Yazar kasa bağlantısı henüz yoktur.

## Kurulum

Ubuntu 24.04, Linux Mint 22 ve bunlara dayanan 64 bit sistemler için [son sürümün](https://github.com/yildsamteknoloji/yildsam-esnaf-erp/releases/latest) `.deb` dosyasını indirip çift tıklayın.

Ürün eklemek, düzenlemek ve ayarlar için sol üstteki simgeye 2 saniye basılı tutun; ilk seferde 4 haneli bir PIN belirlersiniz.

## Lisans

**Kendi dükkânında kullanan için ücretsizdir**, kendine göre değiştirebilir. **Satmak ya da başkasına dağıtmak yasaktır**; bunun için Yıldsam Teknoloji ile anlaşın.

Bağlayıcı olan metin [LICENSE.md](LICENSE.md) dosyasıdır (PolyForm Internal Use 1.0.0). Kaynak kod herkese açıktır ama bu lisans, satışı yasakladığı için "açık kaynak" (OSI) lisansı değildir.

## Geliştirme

Rust, Node.js ve Tauri 2'nin [Linux gereksinimleri](https://v2.tauri.app/start/prerequisites/) gerekir.

```bash
python3 -m http.server 5173 --bind 127.0.0.1 --directory src
```

Arayüzü tarayıcıda örnek verilerle açar: http://127.0.0.1:5173

```bash
cd src-tauri && cargo test
```

```bash
./derle.sh
```

| Klasör | İçerik |
|---|---|
| `src/js/ekranlar`, `bilesenler`, `durum`, `veri` | Arayüz (derleme adımı olmayan düz JavaScript) |
| `src-tauri/src/komut` | Satış, stok, müşteri, yetki |
| `src-tauri/src/terazi` | Terazi bağlantısı ve biçimleri |
| `src-tauri/src/vt` | Veritabanı (SQLite) ve yedekleme |
| `src-tauri/src/guncelle.rs` | İmzalı güncelleme |
