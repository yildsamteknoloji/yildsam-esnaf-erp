//! Arayüzün (JS) gönderdiği JSON'ların Rust yapılarına birebir çözüldüğünü sınar.
//! Yükler, ekranlar/*.js içindeki api çağrılarıyla aynı biçimdedir; biri değişirse bu test kırılır.
use super::{katalog, musteri, satis, stok};
use serde_json::{from_value, json};

#[test]
fn satis_yuku_cozulur() {
    let s: satis::SatisGirdi = from_value(json!({
        "satirlar": [{ "urunId": "u1", "ad": "Pirinç Baldo", "fiyat": 9500, "miktar": 0.535 }],
        "odeme": "VERESIYE", "toptan": false, "indirim": 0, "musteriId": "m1", "posa": false
    })).unwrap();
    assert_eq!(s.musteri_id.as_deref(), Some("m1"));
    let s: satis::SatisGirdi = from_value(json!({
        "satirlar": [], "odeme": "NAKIT", "toptan": true, "indirim": 750, "musteriId": null, "posa": true
    })).unwrap();
    assert!(s.musteri_id.is_none());
}

#[test]
fn mal_girisi_yuku_cozulur() {
    let g: stok::GirisGirdi = from_value(json!({
        "satirlar": [
            { "urunId": "u1", "miktar": 25, "alisFiyat": 39000, "satisFiyat": null },
            { "urunId": "u2", "miktar": 2.5, "alisFiyat": null, "satisFiyat": 11000 }
        ],
        "aciklama": null
    })).unwrap();
    assert_eq!(g.satirlar[0].miktar, 25.0);
    assert!(g.satirlar[0].satis_fiyat.is_none());
    assert!(g.satirlar[1].alis_fiyat.is_none());
}

#[test]
fn urun_ve_kategori_yuku_cozulur() {
    let u: katalog::UrunGirdi = from_value(json!({
        "id": null, "kategoriId": "k1", "grup": null, "ad": "Ayran", "birim": "adet",
        "barkod": null, "sik": false, "fiyat": 2000, "toptanFiyat": null, "alisFiyat": null, "kdv": 10
    })).unwrap();
    assert!(u.id.is_none() && u.toptan_fiyat.is_none());
    assert_eq!(u.kdv, Some(10));
    let k: katalog::KategoriGirdi = from_value(json!({ "id": null, "ad": "Bakliyat", "renk": "#8e24aa" })).unwrap();
    assert_eq!(k.ad, "Bakliyat");
}

#[test]
fn musteri_yuku_cozulur() {
    let m: musteri::MusteriGirdi = from_value(json!({
        "id": null, "adSoyad": "Ali Veli", "telefon": null, "tc": "10000000146",
        "adres": null, "aciklama": "toptan"
    })).unwrap();
    assert_eq!(m.aciklama.as_deref(), Some("toptan"));
}

#[test]
fn tc_satis_modunda_gizlenir() {
    assert_eq!(musteri::tc_gizle("10000000146"), "100•••••146");
}
