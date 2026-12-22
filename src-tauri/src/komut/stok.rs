//! Mal girişi: gelen ürünler stoka eklenir, alış fiyatı (maliyet) kaydedilir,
//! istenirse satış fiyatı da aynı anda güncellenir.

use super::katalog::fiyat_isle;
use crate::vt::{binde, bos_degilse, h, simdi, tutar, yeni_id, Sonuc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GirisSatiri {
    pub urun_id: String,
    pub miktar: f64,
    /// Birim alış fiyatı (adet ya da kg başına, kuruş).
    pub alis_fiyat: Option<i64>,
    /// Doluysa ürünün satış fiyatı da güncellenir.
    pub satis_fiyat: Option<i64>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GirisGirdi {
    pub satirlar: Vec<GirisSatiri>,
    pub aciklama: Option<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GirisSonucu {
    pub id: String,
    pub toplam_maliyet: i64,
}

pub fn mal_girisi(vt: &Connection, g: GirisGirdi) -> Sonuc<GirisSonucu> {
    if g.satirlar.is_empty() {
        return Err("Giriş fişi boş.".into());
    }
    let tx = vt.unchecked_transaction().map_err(h)?;
    let zaman = simdi();
    let id = yeni_id();
    let mut toplam = 0;
    let mut satirlar = Vec::new();
    for s in &g.satirlar {
        let ad: String = tx
            .query_row("SELECT COALESCE(grup || ' ', '') || ad FROM urun WHERE id = ? AND silindi = 0", [&s.urun_id], |r| {
                r.get(0)
            })
            .optional()
            .map_err(h)?
            .ok_or("Girişteki bir ürün bulunamadı.")?;
        let miktar = binde(s.miktar);
        if miktar <= 0 {
            return Err(format!("“{ad}” için miktar yazın."));
        }
        if s.alis_fiyat.is_some_and(|f| f <= 0) || s.satis_fiyat.is_some_and(|f| f <= 0) {
            return Err(format!("“{ad}” için fiyatlar sıfırdan büyük olmalı."));
        }
        if let Some(f) = s.alis_fiyat {
            toplam += tutar(f, miktar);
        }
        satirlar.push((s, miktar));
    }
    tx.execute(
        "INSERT INTO mal_girisi(id, zaman, aciklama, toplam_maliyet) VALUES (?, ?, ?, ?)",
        params![id, zaman, bos_degilse(g.aciklama), toplam],
    )
    .map_err(h)?;
    for (s, miktar) in satirlar {
        tx.execute(
            "INSERT INTO stok_hareket(id, urun_id, tur, miktar, birim_maliyet, belge_id, zaman)
             VALUES (?, ?, 'giris', ?, ?, ?, ?)",
            params![yeni_id(), s.urun_id, miktar, s.alis_fiyat, id, zaman],
        )
        .map_err(h)?;
        if s.alis_fiyat.is_some() {
            fiyat_isle(&tx, &s.urun_id, "alis", s.alis_fiyat, "mal_girisi")?;
        }
        if s.satis_fiyat.is_some() {
            fiyat_isle(&tx, &s.urun_id, "satis", s.satis_fiyat, "mal_girisi")?;
        }
    }
    tx.commit().map_err(h)?;
    Ok(GirisSonucu { id, toplam_maliyet: toplam })
}

#[cfg(test)]
mod testler {
    use super::*;
    use crate::komut::katalog::{fiyat_gecmisi, testler::*, urun, urun_kaydet};
    use crate::vt::bellekte;

    #[test]
    fn giris_stoku_artirir_maliyet_ve_fiyati_isler() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let mut g = girdi(&kat, "Baldo", 9500);
        g.grup = Some("Pirinç".into());
        g.birim = "kg".into();
        let u = urun_kaydet(&vt, g).unwrap();

        let s = mal_girisi(
            &vt,
            GirisGirdi {
                satirlar: vec![GirisSatiri { urun_id: u.id.clone(), miktar: 12.5, alis_fiyat: Some(41000), satis_fiyat: Some(55000) }],
                aciklama: Some("Giresun".into()),
            },
        )
        .unwrap();
        assert_eq!(s.toplam_maliyet, 512500);
        let u2 = urun(&vt, &u.id).unwrap().unwrap();
        assert_eq!(u2.stok, 12.5);
        assert_eq!(u2.alis_fiyat, Some(41000));
        assert_eq!(u2.fiyat, 55000);
        let satis_gecmisi = fiyat_gecmisi(&vt, &u.id).unwrap().into_iter().filter(|f| f.tur == "satis").count();
        assert_eq!(satis_gecmisi, 2);
    }
}
