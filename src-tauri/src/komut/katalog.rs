//! Katalog: kategoriler, ürünler (çeşitler dahil), fiyatlar ve fiyat geçmişi.

use crate::vt::{bos_degilse, h, simdi, yeni_id, Sonuc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Kategori {
    pub id: String,
    pub ad: String,
    pub renk: String,
    pub sira: i64,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Urun {
    pub id: String,
    pub kategori_id: String,
    /// Çeşitli ürünlerde ana ürünün adı (Pirinç); tek ürünlerde boş.
    pub grup: Option<String>,
    pub ad: String,
    pub birim: String,
    pub barkod: Option<String>,
    pub sik: bool,
    pub fiyat: i64,
    pub toptan_fiyat: Option<i64>,
    pub alis_fiyat: Option<i64>,
    /// KDV oranı (yüzde); henüz seçilmediyse boş.
    pub kdv: Option<i64>,
    /// Adet ya da kg.
    pub stok: f64,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UrunGirdi {
    pub id: Option<String>,
    pub kategori_id: String,
    pub grup: Option<String>,
    pub ad: String,
    pub birim: String,
    pub barkod: Option<String>,
    pub sik: bool,
    pub fiyat: i64,
    pub toptan_fiyat: Option<i64>,
    pub alis_fiyat: Option<i64>,
    pub kdv: Option<i64>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KategoriGirdi {
    pub id: Option<String>,
    pub ad: String,
    pub renk: String,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FiyatKaydi {
    pub tur: String,
    pub tutar: Option<i64>,
    pub zaman: i64,
    pub kaynak: String,
}

pub fn kategoriler(vt: &Connection) -> Sonuc<Vec<Kategori>> {
    let mut st = vt
        .prepare("SELECT id, ad, renk, sira FROM kategori WHERE silindi = 0 ORDER BY sira, ad")
        .map_err(h)?;
    let liste = st
        .query_map([], |r| Ok(Kategori { id: r.get(0)?, ad: r.get(1)?, renk: r.get(2)?, sira: r.get(3)? }))
        .map_err(h)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(h)?;
    Ok(liste)
}

/// Seçilebilen KDV oranları: temel gıda %1, diğerleri %10. Arayüzdeki karşılığı urun_formu.js.
const KDV_ORANLARI: &[i64] = &[1, 10];

const URUN_SORGU: &str = "
  SELECT u.id, u.kategori_id, u.grup, u.ad, u.birim, u.barkod, u.sik,
    (SELECT tutar FROM fiyat f WHERE f.urun_id = u.id AND f.tur = 'satis'  ORDER BY f.zaman DESC, f.rowid DESC LIMIT 1),
    (SELECT tutar FROM fiyat f WHERE f.urun_id = u.id AND f.tur = 'toptan' ORDER BY f.zaman DESC, f.rowid DESC LIMIT 1),
    (SELECT tutar FROM fiyat f WHERE f.urun_id = u.id AND f.tur = 'alis'   ORDER BY f.zaman DESC, f.rowid DESC LIMIT 1),
    COALESCE((SELECT SUM(miktar) FROM stok_hareket s WHERE s.urun_id = u.id), 0),
    u.kdv
  FROM urun u WHERE u.silindi = 0";

fn urun_satiri(r: &Row) -> rusqlite::Result<Urun> {
    Ok(Urun {
        id: r.get(0)?,
        kategori_id: r.get(1)?,
        grup: r.get(2)?,
        ad: r.get(3)?,
        birim: r.get(4)?,
        barkod: r.get(5)?,
        sik: r.get::<_, i64>(6)? != 0,
        fiyat: r.get::<_, Option<i64>>(7)?.unwrap_or(0),
        toptan_fiyat: r.get(8)?,
        alis_fiyat: r.get(9)?,
        stok: r.get::<_, i64>(10)? as f64 / 1000.0,
        kdv: r.get(11)?,
    })
}

pub fn urunler(vt: &Connection) -> Sonuc<Vec<Urun>> {
    let mut st = vt.prepare(URUN_SORGU).map_err(h)?;
    let liste = st.query_map([], urun_satiri).map_err(h)?.collect::<Result<Vec<_>, _>>().map_err(h)?;
    Ok(liste)
}

pub fn urun(vt: &Connection, id: &str) -> Sonuc<Option<Urun>> {
    vt.query_row(&format!("{URUN_SORGU} AND u.id = ?"), [id], urun_satiri).optional().map_err(h)
}

pub fn barkodla(vt: &Connection, barkod: &str) -> Sonuc<Option<Urun>> {
    vt.query_row(&format!("{URUN_SORGU} AND u.barkod = ?"), [barkod.trim()], urun_satiri).optional().map_err(h)
}

/// Bir türün güncel fiyatı (yoksa None).
pub fn guncel_fiyat(vt: &Connection, urun_id: &str, tur: &str) -> Sonuc<Option<i64>> {
    vt.query_row(
        "SELECT tutar FROM fiyat WHERE urun_id = ? AND tur = ? ORDER BY zaman DESC, rowid DESC LIMIT 1",
        [urun_id, tur],
        |r| r.get::<_, Option<i64>>(0),
    )
    .optional()
    .map(|x| x.flatten())
    .map_err(h)
}

/// Fiyat değiştiyse geçmişe yeni satır ekler; eski fiyat asla silinmez.
pub fn fiyat_isle(vt: &Connection, urun_id: &str, tur: &str, yeni: Option<i64>, kaynak: &str) -> Sonuc<bool> {
    let ilk_kez = vt
        .query_row("SELECT 1 FROM fiyat WHERE urun_id = ? AND tur = ? LIMIT 1", [urun_id, tur], |_| Ok(()))
        .optional()
        .map_err(h)?
        .is_none();
    if ilk_kez && yeni.is_none() {
        return Ok(false);
    }
    if !ilk_kez && guncel_fiyat(vt, urun_id, tur)? == yeni {
        return Ok(false);
    }
    vt.execute(
        "INSERT INTO fiyat(id, urun_id, tur, tutar, zaman, kaynak) VALUES (?, ?, ?, ?, ?, ?)",
        params![yeni_id(), urun_id, tur, yeni, simdi(), kaynak],
    )
    .map_err(h)?;
    Ok(true)
}

pub fn urun_kaydet(vt: &Connection, g: UrunGirdi) -> Sonuc<Urun> {
    let ad = g.ad.trim().to_string();
    let grup = bos_degilse(g.grup);
    let barkod = bos_degilse(g.barkod);
    if ad.is_empty() {
        return Err(if grup.is_some() { "Çeşidin adını yazın.".into() } else { "Ürünün adını yazın.".into() });
    }
    if g.birim != "adet" && g.birim != "kg" {
        return Err("Birim adet ya da kg olmalı.".into());
    }
    if g.fiyat <= 0 {
        return Err("Satış fiyatını yazın.".into());
    }
    if g.toptan_fiyat.is_some_and(|t| t <= 0) || g.alis_fiyat.is_some_and(|t| t <= 0) {
        return Err("Fiyatlar sıfırdan büyük olmalı.".into());
    }
    if g.kdv.is_some_and(|k| !KDV_ORANLARI.contains(&k)) {
        return Err("KDV oranı %1 ya da %10 olmalı.".into());
    }
    let kategori_var = vt
        .query_row("SELECT 1 FROM kategori WHERE id = ? AND silindi = 0", [&g.kategori_id], |_| Ok(()))
        .optional()
        .map_err(h)?
        .is_some();
    if !kategori_var {
        return Err("Kategori seçin.".into());
    }
    if let Some(b) = &barkod {
        let sahibi: Option<(String, Option<String>, String)> = vt
            .query_row(
                "SELECT id, grup, ad FROM urun WHERE barkod = ? AND silindi = 0",
                [b],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(h)?;
        if let Some((id, sgrup, sad)) = sahibi {
            if Some(&id) != g.id.as_ref() {
                let tam = sgrup.map(|x| format!("{x} {sad}")).unwrap_or(sad);
                return Err(format!("Bu barkod zaten “{tam}” ürününde kayıtlı."));
            }
        }
    }

    let tx = vt.unchecked_transaction().map_err(h)?;
    let zaman = simdi();
    let id = match &g.id {
        Some(id) => {
            let n = tx
                .execute(
                    "UPDATE urun SET kategori_id = ?, grup = ?, ad = ?, birim = ?, barkod = ?, sik = ?, kdv = ?, degisti = ?
                     WHERE id = ? AND silindi = 0",
                    params![g.kategori_id, grup, ad, g.birim, barkod, g.sik as i64, g.kdv, zaman, id],
                )
                .map_err(h)?;
            if n == 0 {
                return Err("Ürün bulunamadı.".into());
            }
            id.clone()
        }
        None => {
            let id = yeni_id();
            tx.execute(
                "INSERT INTO urun(id, kategori_id, grup, ad, birim, barkod, sik, kdv, olusturuldu, degisti)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                params![id, g.kategori_id, grup, ad, g.birim, barkod, g.sik as i64, g.kdv, zaman, zaman],
            )
            .map_err(h)?;
            id
        }
    };
    fiyat_isle(&tx, &id, "satis", Some(g.fiyat), "elle")?;
    fiyat_isle(&tx, &id, "toptan", g.toptan_fiyat, "elle")?;
    if g.alis_fiyat.is_some() {
        fiyat_isle(&tx, &id, "alis", g.alis_fiyat, "elle")?;
    }
    tx.commit().map_err(h)?;
    urun(vt, &id)?.ok_or_else(|| "Ürün kaydedildi ama okunamadı.".into())
}

pub fn urun_sil(vt: &Connection, id: &str) -> Sonuc<()> {
    let n = vt
        .execute("UPDATE urun SET silindi = 1, degisti = ? WHERE id = ? AND silindi = 0", params![simdi(), id])
        .map_err(h)?;
    if n == 0 {
        return Err("Ürün bulunamadı.".into());
    }
    Ok(())
}

pub fn kategori_kaydet(vt: &Connection, g: KategoriGirdi) -> Sonuc<Kategori> {
    let ad = g.ad.trim().to_string();
    if ad.is_empty() {
        return Err("Kategorinin adını yazın.".into());
    }
    let zaman = simdi();
    let id = match g.id {
        Some(id) => {
            vt.execute(
                "UPDATE kategori SET ad = ?, renk = ?, degisti = ? WHERE id = ? AND silindi = 0",
                params![ad, g.renk, zaman, id],
            )
            .map_err(h)?;
            id
        }
        None => {
            let id = yeni_id();
            let sira: i64 = vt
                .query_row("SELECT COALESCE(MAX(sira), 0) + 1 FROM kategori", [], |r| r.get(0))
                .map_err(h)?;
            vt.execute(
                "INSERT INTO kategori(id, ad, renk, sira, degisti) VALUES (?, ?, ?, ?, ?)",
                params![id, ad, g.renk, sira, zaman],
            )
            .map_err(h)?;
            id
        }
    };
    let k = vt
        .query_row("SELECT id, ad, renk, sira FROM kategori WHERE id = ?", [&id], |r| {
            Ok(Kategori { id: r.get(0)?, ad: r.get(1)?, renk: r.get(2)?, sira: r.get(3)? })
        })
        .map_err(h)?;
    Ok(k)
}

pub fn kategori_sil(vt: &Connection, id: &str) -> Sonuc<()> {
    let n: i64 = vt
        .query_row("SELECT COUNT(*) FROM urun WHERE kategori_id = ? AND silindi = 0", [id], |r| r.get(0))
        .map_err(h)?;
    if n > 0 {
        return Err(format!("Bu kategoride {n} ürün var. Önce ürünleri başka kategoriye taşıyın ya da silin."));
    }
    vt.execute("UPDATE kategori SET silindi = 1, degisti = ? WHERE id = ?", params![simdi(), id]).map_err(h)?;
    Ok(())
}

pub fn fiyat_gecmisi(vt: &Connection, urun_id: &str) -> Sonuc<Vec<FiyatKaydi>> {
    let mut st = vt
        .prepare("SELECT tur, tutar, zaman, kaynak FROM fiyat WHERE urun_id = ? ORDER BY zaman DESC, rowid DESC")
        .map_err(h)?;
    let liste = st
        .query_map([urun_id], |r| Ok(FiyatKaydi { tur: r.get(0)?, tutar: r.get(1)?, zaman: r.get(2)?, kaynak: r.get(3)? }))
        .map_err(h)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(h)?;
    Ok(liste)
}

#[cfg(test)]
pub mod testler {
    use super::*;
    use crate::vt::bellekte;

    pub fn ornek_kategori(vt: &Connection) -> String {
        kategori_kaydet(vt, KategoriGirdi { id: None, ad: "Bakliyat".into(), renk: "#9334e6".into() }).unwrap().id
    }

    pub fn girdi(kat: &str, ad: &str, fiyat: i64) -> UrunGirdi {
        UrunGirdi {
            id: None,
            kategori_id: kat.into(),
            grup: None,
            ad: ad.into(),
            birim: "adet".into(),
            barkod: None,
            sik: false,
            fiyat,
            toptan_fiyat: None,
            alis_fiyat: None,
            kdv: None,
        }
    }

    #[test]
    fn fiyat_degisince_eskisi_silinmez() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Su", 1000)).unwrap();
        assert_eq!(u.fiyat, 1000);

        let mut g = girdi(&kat, "Su", 1250);
        g.id = Some(u.id.clone());
        g.toptan_fiyat = Some(900);
        let u2 = urun_kaydet(&vt, g.clone()).unwrap();
        assert_eq!(u2.fiyat, 1250);
        assert_eq!(u2.toptan_fiyat, Some(900));

        // Aynı fiyatla tekrar kaydetmek geçmişe satır eklemez.
        urun_kaydet(&vt, g.clone()).unwrap();
        // Toptan fiyatı kaldırmak geçmişe "boş" satır ekler.
        g.toptan_fiyat = None;
        assert_eq!(urun_kaydet(&vt, g).unwrap().toptan_fiyat, None);

        let gecmis = fiyat_gecmisi(&vt, &u.id).unwrap();
        let satis: Vec<_> = gecmis.iter().filter(|f| f.tur == "satis").map(|f| f.tutar).collect();
        assert_eq!(satis, vec![Some(1250), Some(1000)]);
        let toptan: Vec<_> = gecmis.iter().filter(|f| f.tur == "toptan").map(|f| f.tutar).collect();
        assert_eq!(toptan, vec![None, Some(900)]);
    }

    #[test]
    fn kdv_bos_gelir_yalniz_bilinen_oranlar_kaydedilir() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Nohut", 18000)).unwrap();
        assert_eq!(u.kdv, None);
        let mut g = girdi(&kat, "Nohut", 18000);
        g.id = Some(u.id.clone());
        for oran in [1, 10] {
            g.kdv = Some(oran);
            urun_kaydet(&vt, g.clone()).unwrap();
            assert_eq!(urun(&vt, &u.id).unwrap().unwrap().kdv, Some(oran));
        }
        g.kdv = Some(18);
        assert!(urun_kaydet(&vt, g).is_err());
        assert_eq!(urun(&vt, &u.id).unwrap().unwrap().kdv, Some(10));
    }

    #[test]
    fn ayni_barkod_iki_urunde_olamaz() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let mut a = girdi(&kat, "Baldo", 9500);
        a.grup = Some("Pirinç".into());
        a.barkod = Some("123".into());
        urun_kaydet(&vt, a).unwrap();
        let mut b = girdi(&kat, "Bulgur", 6000);
        b.barkod = Some("123".into());
        let hata = urun_kaydet(&vt, b).unwrap_err();
        assert!(hata.contains("Pirinç Baldo"), "{hata}");
        assert_eq!(barkodla(&vt, "123").unwrap().unwrap().ad, "Baldo");
    }

    /// Parça mal: ekle, sat, sil; aynı barkod sonra yeni üründe kullanılabilmeli.
    #[test]
    fn satilmis_urun_silinir_barkodu_bosa_cikar() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let mut g = girdi(&kat, "Parça mal", 5000);
        g.barkod = Some("777".into());
        let u = urun_kaydet(&vt, g.clone()).unwrap();
        crate::komut::satis::satis_kaydet(
            &vt,
            serde_json::from_value(serde_json::json!({
                "satirlar": [{ "urunId": u.id, "ad": "Parça mal", "fiyat": 5000, "miktar": 1 }],
                "odeme": "NAKIT", "toptan": false, "indirim": 0, "musteriId": null, "posa": false
            }))
            .unwrap(),
        )
        .unwrap();
        urun_sil(&vt, &u.id).unwrap();
        assert!(urunler(&vt).unwrap().is_empty());
        assert!(barkodla(&vt, "777").unwrap().is_none());
        let satir: i64 = vt.query_row("SELECT COUNT(*) FROM satis_satir", [], |r| r.get(0)).unwrap();
        assert_eq!(satir, 1); // satış kaydı duruyor
        urun_kaydet(&vt, g).unwrap();
    }

    #[test]
    fn dolu_kategori_silinmez() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Nohut", 18000)).unwrap();
        assert!(kategori_sil(&vt, &kat).is_err());
        urun_sil(&vt, &u.id).unwrap();
        kategori_sil(&vt, &kat).unwrap();
        assert!(kategoriler(&vt).unwrap().is_empty());
    }
}
