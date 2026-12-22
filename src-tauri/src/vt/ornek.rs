//! Geliştirme sırasında boş veritabanını örnek ürünlerle doldurur.
//! Sadece hata ayıklama derlemesinde çalışır; dükkana kurulan sürüm boş başlar.

use super::{binde, h, simdi, yeni_id, Sonuc};
use crate::komut::katalog::{kategori_kaydet, urun_kaydet, KategoriGirdi, UrunGirdi};
use rusqlite::{params, Connection};

pub fn gerekirse_doldur(vt: &Connection) -> Sonuc<()> {
    let n: i64 = vt.query_row("SELECT COUNT(*) FROM kategori", [], |r| r.get(0)).map_err(h)?;
    if n > 0 {
        return Ok(());
    }
    let kategoriler = [
        ("Ekmek & Unlu", "#e37400"),
        ("İçecek", "#1a73e8"),
        ("Sigara", "#5f6368"),
        ("Kahvaltılık", "#f9ab00"),
        ("Şarküteri", "#d93025"),
        ("Manav", "#188038"),
        ("Bakliyat", "#9334e6"),
        ("Temizlik", "#12b5cb"),
    ];
    let mut kat = Vec::new();
    for (ad, renk) in kategoriler {
        kat.push(kategori_kaydet(vt, KategoriGirdi { id: None, ad: ad.into(), renk: renk.into() })?.id);
    }
    // (kategori sırası, grup, ad, fiyat TL, toptan TL, birim, barkod, sık, stok)
    #[rustfmt::skip]
    let urunler: &[(usize, &str, &str, f64, f64, &str, &str, bool, f64)] = &[
        (0, "", "Ekmek", 15.0, 0.0, "adet", "", true, 60.0),
        (0, "", "Simit", 20.0, 0.0, "adet", "", true, 3.0),
        (0, "", "Poğaça", 25.0, 0.0, "adet", "", false, 20.0),
        (1, "", "Su 0,5 L", 10.0, 7.5, "adet", "8690000000101", true, 48.0),
        (1, "", "Coca-Cola 1 L", 55.0, 47.0, "adet", "8690000000031", false, 24.0),
        (1, "", "Ayran 300 ml", 20.0, 16.0, "adet", "8690000000102", true, 30.0),
        (1, "", "Çay 1 kg", 290.0, 0.0, "adet", "8690000000024", false, 0.0),
        (2, "", "Marlboro Touch Blue", 105.0, 100.0, "adet", "8690000000017", true, 40.0),
        (2, "", "Parliament Night Blue", 110.0, 0.0, "adet", "8690000000018", false, 30.0),
        (3, "", "Yumurta 10'lu", 85.0, 0.0, "adet", "8690000000201", false, 12.0),
        (3, "", "Süt 1 L", 45.0, 40.0, "adet", "8690000000202", true, 20.0),
        (3, "", "Bal 450 g", 240.0, 0.0, "adet", "8690000000204", false, 2.0),
        (4, "", "Beyaz Peynir", 320.0, 290.0, "kg", "", true, 8.5),
        (4, "", "Kaşar Peyniri", 450.0, 0.0, "kg", "", false, 6.0),
        (4, "", "Sucuk", 650.0, 0.0, "kg", "", false, 4.2),
        (5, "", "Domates", 35.0, 0.0, "kg", "", true, 30.0),
        (5, "", "Patates", 20.0, 0.0, "kg", "", false, 50.0),
        (5, "", "Muz", 70.0, 0.0, "kg", "", false, 12.0),
        (6, "Pirinç", "Baldo", 95.0, 85.0, "kg", "", true, 8.0),
        (6, "Pirinç", "Osmancık", 80.0, 72.0, "kg", "", false, 3.0),
        (6, "Pirinç", "Basmati", 120.0, 0.0, "kg", "", false, 5.0),
        (6, "Pirinç", "Kırık", 45.0, 0.0, "kg", "", false, 10.0),
        (6, "Mercimek", "Kırmızı", 70.0, 0.0, "kg", "", false, 4.0),
        (6, "Mercimek", "Yeşil", 75.0, 0.0, "kg", "", false, 6.0),
        (6, "", "Nohut", 90.0, 0.0, "kg", "", false, 15.0),
        (6, "", "Ülker Çikolatalı Gofret", 15.0, 11.0, "adet", "8690000000301", true, 40.0),
        (7, "", "Bulaşık Deterjanı", 85.0, 0.0, "adet", "8690000000401", false, 10.0),
        (7, "", "Poşet", 0.5, 0.0, "adet", "", true, 500.0),
    ];
    let kurus = |tl: f64| (tl * 100.0).round() as i64;
    for &(k, grup, ad, fiyat, toptan, birim, barkod, sik, stok) in urunler {
        let u = urun_kaydet(
            vt,
            UrunGirdi {
                id: None,
                kategori_id: kat[k].clone(),
                grup: Some(grup.into()),
                ad: ad.into(),
                birim: birim.into(),
                barkod: Some(barkod.into()),
                sik,
                fiyat: kurus(fiyat),
                toptan_fiyat: (toptan > 0.0).then(|| kurus(toptan)),
                alis_fiyat: Some(kurus(fiyat * 0.75)),
                kdv: None,
            },
        )?;
        if stok > 0.0 {
            vt.execute(
                "INSERT INTO stok_hareket(id, urun_id, tur, miktar, zaman) VALUES (?, ?, 'sayim', ?, ?)",
                params![yeni_id(), u.id, binde(stok), simdi()],
            )
            .map_err(h)?;
        }
    }
    Ok(())
}
