//! Satış kaydı: fiş, stoktan düşme ve veresiyede borç yazma tek işlemde yapılır.

use super::ayarlar::yazar_kasa;
use super::katalog::guncel_fiyat;
use crate::vt::{binde, h, simdi, tutar, yeni_id, Sonuc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SatisSatiri {
    pub urun_id: String,
    pub ad: String,
    /// Satırın uygulanan birim fiyatı (kuruş): perakende, toptan ya da elle verilen.
    pub fiyat: i64,
    pub miktar: f64,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SatisGirdi {
    pub satirlar: Vec<SatisSatiri>,
    /// NAKIT, KART ya da VERESIYE
    pub odeme: String,
    pub toptan: bool,
    pub indirim: i64,
    pub musteri_id: Option<String>,
    /// Kasiyerin seçimi: yazar kasaya gönderilsin mi? Kartta her zaman gönderilir.
    /// Dükkânda yazar kasa yoksa (ayar) hiçbir satış gönderilmez.
    pub posa: bool,
}

/// Stokta olmadığı (ya da yetmediği) halde satılan ürün: eksik kadarı stoka eklendi.
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EklenenStok {
    #[serde(skip)]
    urun_id: String,
    pub ad: String,
    pub birim: String,
    /// Satıştan önce stokta görünen miktar.
    pub vardi: f64,
    pub eklenen: f64,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SatisSonucu {
    pub id: String,
    pub no: i64,
    pub toplam: i64,
    pub stoka_eklenen: Vec<EklenenStok>,
}

/// Stok yetmiyorsa eksiği ekler; böylece satıştan sonra stok eksiye düşmez, sıfır olur.
fn eksigi_tamamla(
    tx: &Connection,
    satis_id: &str,
    s: &SatisSatiri,
    miktar: i64,
    maliyet: Option<i64>,
    zaman: i64,
    eklenenler: &mut Vec<EklenenStok>,
) -> Sonuc<()> {
    let (birim, stok): (String, i64) = tx
        .query_row(
            "SELECT birim, COALESCE((SELECT SUM(miktar) FROM stok_hareket WHERE urun_id = urun.id), 0) FROM urun WHERE id = ?",
            [&s.urun_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(h)?
        .ok_or_else(|| format!("“{}” ürünü bulunamadı.", s.ad))?;
    let eksik = miktar - stok;
    if eksik <= 0 {
        return Ok(());
    }
    tx.execute(
        "INSERT INTO stok_hareket(id, urun_id, tur, miktar, birim_maliyet, belge_id, zaman)
         VALUES (?, ?, 'sayim', ?, ?, ?, ?)",
        params![yeni_id(), s.urun_id, eksik, maliyet, satis_id, zaman],
    )
    .map_err(h)?;
    let eklenen = eksik as f64 / 1000.0;
    // Aynı ürün fişte iki satırsa tek uyarıda topla.
    match eklenenler.iter_mut().find(|e| e.urun_id == s.urun_id) {
        Some(e) => e.eklenen += eklenen,
        None => eklenenler.push(EklenenStok {
            urun_id: s.urun_id.clone(),
            ad: s.ad.clone(),
            birim,
            vardi: stok.max(0) as f64 / 1000.0,
            eklenen,
        }),
    }
    Ok(())
}

pub fn satis_kaydet(vt: &Connection, g: SatisGirdi) -> Sonuc<SatisSonucu> {
    if g.satirlar.is_empty() {
        return Err("Fiş boş.".into());
    }
    let odeme = match g.odeme.to_uppercase().as_str() {
        "NAKIT" => "nakit",
        "KART" => "kart",
        "VERESIYE" => "veresiye",
        _ => return Err("Ödeme türü tanınmadı.".into()),
    };
    if odeme == "veresiye" && g.musteri_id.is_none() {
        return Err("Veresiye için müşteri seçin.".into());
    }
    if let Some(m) = &g.musteri_id {
        let var = vt
            .query_row("SELECT 1 FROM musteri WHERE id = ? AND silindi = 0", [m], |_| Ok(()))
            .optional()
            .map_err(h)?
            .is_some();
        if !var {
            return Err("Müşteri bulunamadı.".into());
        }
    }

    // Toplamı arayüze güvenmeden burada yeniden hesapla.
    let mut satirlar = Vec::with_capacity(g.satirlar.len());
    for s in &g.satirlar {
        let miktar = binde(s.miktar);
        if miktar <= 0 || s.fiyat < 0 {
            return Err(format!("“{}” satırında miktar ya da fiyat hatalı.", s.ad));
        }
        satirlar.push((s, miktar, tutar(s.fiyat, miktar)));
    }
    let ara: i64 = satirlar.iter().map(|x| x.2).sum();
    let indirim = g.indirim.clamp(0, ara);
    let toplam = ara - indirim;

    let posa = yazar_kasa(vt)? && (g.posa || odeme == "kart");

    let tx = vt.unchecked_transaction().map_err(h)?;
    let zaman = simdi();
    let id = yeni_id();
    let no: i64 = tx.query_row("SELECT COALESCE(MAX(no), 0) + 1 FROM satis", [], |r| r.get(0)).map_err(h)?;
    tx.execute(
        "INSERT INTO satis(id, no, zaman, ara_toplam, indirim, toplam, odeme, toptan, musteri_id, posa)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        params![id, no, zaman, ara, indirim, toplam, odeme, g.toptan as i64, g.musteri_id, posa as i64],
    )
    .map_err(h)?;
    let mut stoka_eklenen = Vec::new();
    for (s, miktar, satir_tutar) in &satirlar {
        let maliyet = guncel_fiyat(&tx, &s.urun_id, "alis")?;
        tx.execute(
            "INSERT INTO satis_satir(id, satis_id, urun_id, ad, miktar, birim_fiyat, tutar, birim_maliyet, kdv)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT kdv FROM urun WHERE id = ?))",
            params![yeni_id(), id, s.urun_id, s.ad, miktar, s.fiyat, satir_tutar, maliyet, s.urun_id],
        )
        .map_err(|e| format!("“{}” kaydedilemedi: {e}", s.ad))?;
        eksigi_tamamla(&tx, &id, s, *miktar, maliyet, zaman, &mut stoka_eklenen)?;
        tx.execute(
            "INSERT INTO stok_hareket(id, urun_id, tur, miktar, birim_maliyet, belge_id, zaman)
             VALUES (?, ?, 'satis', ?, ?, ?, ?)",
            params![yeni_id(), s.urun_id, -miktar, maliyet, id, zaman],
        )
        .map_err(h)?;
    }
    if odeme == "veresiye" && toplam > 0 {
        tx.execute(
            "INSERT INTO cari_hareket(id, musteri_id, tur, tutar, satis_id, aciklama, zaman)
             VALUES (?, ?, 'borc', ?, ?, ?, ?)",
            params![yeni_id(), g.musteri_id, toplam, id, format!("Satış #{no}"), zaman],
        )
        .map_err(h)?;
    }
    tx.commit().map_err(h)?;
    Ok(SatisSonucu { id, no, toplam, stoka_eklenen })
}

#[cfg(test)]
mod testler {
    use super::*;
    use crate::komut::katalog::{testler::*, urun, urun_kaydet};
    use crate::komut::musteri::{musteri_kaydet, musteriler, MusteriGirdi};
    use crate::vt::bellekte;

    fn satir(urun_id: &str, fiyat: i64, miktar: f64) -> SatisSatiri {
        SatisSatiri { urun_id: urun_id.into(), ad: "x".into(), fiyat, miktar }
    }

    #[test]
    fn satis_stoktan_duser_ve_maliyeti_saklar() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let mut g = girdi(&kat, "Peynir", 32000);
        g.birim = "kg".into();
        g.alis_fiyat = Some(24000);
        let u = urun_kaydet(&vt, g).unwrap();

        let s = satis_kaydet(
            &vt,
            SatisGirdi {
                satirlar: vec![satir(&u.id, 32000, 0.535)],
                odeme: "NAKIT".into(),
                toptan: false,
                indirim: 120,
                musteri_id: None,
                posa: false,
            },
        )
        .unwrap();
        assert_eq!(s.no, 1);
        assert_eq!(s.toplam, 17120 - 120);
        // Stokta hiç yoktu: eksik eklendi, sonra satıldı; stok eksiye düşmez.
        assert_eq!(urun(&vt, &u.id).unwrap().unwrap().stok, 0.0);
        assert_eq!((s.stoka_eklenen[0].vardi, s.stoka_eklenen[0].eklenen), (0.0, 0.535));
        let maliyet: i64 =
            vt.query_row("SELECT birim_maliyet FROM satis_satir", [], |r| r.get(0)).unwrap();
        assert_eq!(maliyet, 24000);
    }

    fn nakit(satirlar: Vec<SatisSatiri>) -> SatisGirdi {
        SatisGirdi { satirlar, odeme: "NAKIT".into(), toptan: false, indirim: 0, musteri_id: None, posa: false }
    }

    #[test]
    fn stok_yetmezse_yalniz_eksik_eklenir() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Simit", 2000)).unwrap();
        vt.execute(
            "INSERT INTO stok_hareket(id, urun_id, tur, miktar, zaman) VALUES ('a', ?, 'giris', 5000, 0)",
            [&u.id],
        )
        .unwrap();
        // 5 varken 3: uyarı yok.
        assert!(satis_kaydet(&vt, nakit(vec![satir(&u.id, 2000, 3.0)])).unwrap().stoka_eklenen.is_empty());
        // 2 kaldı; iki satırda 1 + 4 = 5 satılıyor: 3 eksik, tek uyarı.
        let s = satis_kaydet(&vt, nakit(vec![satir(&u.id, 2000, 1.0), satir(&u.id, 1500, 4.0)])).unwrap();
        assert_eq!(s.stoka_eklenen.len(), 1);
        assert_eq!(s.stoka_eklenen[0].eklenen, 3.0);
        assert_eq!(urun(&vt, &u.id).unwrap().unwrap().stok, 0.0);
    }

    /// Oran sonradan değişse de eski satışın KDV'si değişmemeli.
    #[test]
    fn satis_andaki_kdv_saklanir() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Nohut", 1000)).unwrap();
        let mut g = girdi(&kat, "Nohut", 1000);
        g.id = Some(u.id.clone());
        for oran in [None, Some(1), Some(10)] {
            g.kdv = oran;
            urun_kaydet(&vt, g.clone()).unwrap();
            satis_kaydet(&vt, nakit(vec![satir(&u.id, 1000, 1.0)])).unwrap();
        }
        let mut st = vt
            .prepare("SELECT x.kdv FROM satis_satir x JOIN satis s ON s.id = x.satis_id ORDER BY s.no")
            .unwrap();
        let kdv: Vec<Option<i64>> = st.query_map([], |r| r.get(0)).unwrap().map(|x| x.unwrap()).collect();
        assert_eq!(kdv, vec![None, Some(1), Some(10)]);
    }

    #[test]
    fn posa_secimi_saklanir_kart_hep_gider() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Su", 1000)).unwrap();
        let g = nakit(vec![satir(&u.id, 1000, 1.0)]);
        satis_kaydet(&vt, g.clone()).unwrap();
        satis_kaydet(&vt, SatisGirdi { posa: true, ..g.clone() }).unwrap();
        satis_kaydet(&vt, SatisGirdi { odeme: "KART".into(), ..g }).unwrap();
        let mut st = vt.prepare("SELECT posa FROM satis ORDER BY no").unwrap();
        let posa: Vec<i64> = st.query_map([], |r| r.get(0)).unwrap().map(|x| x.unwrap()).collect();
        assert_eq!(posa, vec![0, 1, 1]);
    }

    #[test]
    fn yazar_kasa_yoksa_hicbir_satis_posa_gitmez() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Su", 1000)).unwrap();
        crate::komut::ayarlar::yazar_kasa_ayarla(&vt, false).unwrap();
        let g = SatisGirdi { posa: true, ..nakit(vec![satir(&u.id, 1000, 1.0)]) };
        satis_kaydet(&vt, g.clone()).unwrap();
        satis_kaydet(&vt, SatisGirdi { odeme: "KART".into(), ..g }).unwrap();
        let n: i64 = vt.query_row("SELECT COUNT(*) FROM satis WHERE posa = 0", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 2);
    }

    #[test]
    fn veresiye_musteriye_borc_yazar() {
        let vt = bellekte();
        let kat = ornek_kategori(&vt);
        let u = urun_kaydet(&vt, girdi(&kat, "Su", 1000)).unwrap();
        let bos = SatisGirdi {
            satirlar: vec![satir(&u.id, 1000, 3.0)],
            odeme: "VERESIYE".into(),
            toptan: false,
            indirim: 0,
            musteri_id: None,
            posa: false,
        };
        assert!(satis_kaydet(&vt, bos.clone()).is_err());

        let m = musteri_kaydet(
            &vt,
            MusteriGirdi {
                id: None,
                ad_soyad: "Ali Veli".into(),
                telefon: None,
                tc: None,
                adres: None,
                aciklama: None,
            },
        )
        .unwrap();
        satis_kaydet(&vt, SatisGirdi { musteri_id: Some(m.id.clone()), ..bos }).unwrap();
        assert_eq!(musteriler(&vt).unwrap()[0].bakiye, 3000);
    }
}
