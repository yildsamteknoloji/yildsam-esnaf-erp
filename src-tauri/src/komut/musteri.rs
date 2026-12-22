//! Veresiye defteri: müşteriler, borç ve tahsilatlar.

use crate::vt::{bos_degilse, h, simdi, yeni_id, Sonuc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Musteri {
    pub id: String,
    pub ad_soyad: String,
    pub telefon: Option<String>,
    pub tc: Option<String>,
    pub adres: Option<String>,
    pub aciklama: Option<String>,
    /// Kalan borç (kuruş). Eksi ise müşterinin alacağı var.
    pub bakiye: i64,
    pub son_hareket: Option<i64>,
}

impl Musteri {
    /// Yönetim modu kapalıyken T.C. ortası gizlenir: 123•••••901 (KVKK).
    pub fn gizle(mut self, yonetim_acik: bool) -> Self {
        if !yonetim_acik {
            self.tc = self.tc.map(|tc| tc_gizle(&tc));
        }
        self
    }
}

pub fn tc_gizle(tc: &str) -> String {
    let r: Vec<char> = tc.chars().collect();
    if r.len() < 6 {
        return "•".repeat(r.len());
    }
    let bas: String = r[..3].iter().collect();
    let son: String = r[r.len() - 3..].iter().collect();
    format!("{bas}•••••{son}")
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct MusteriGirdi {
    pub id: Option<String>,
    pub ad_soyad: String,
    pub telefon: Option<String>,
    pub tc: Option<String>,
    pub adres: Option<String>,
    pub aciklama: Option<String>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CariHareket {
    pub id: String,
    pub tur: String,
    pub tutar: i64,
    pub aciklama: Option<String>,
    pub satis_id: Option<String>,
    pub zaman: i64,
}

/// T.C. kimlik numarasının resmî doğrulama kuralı (11 hane, son iki hane kontrol hanesi).
pub fn tc_gecerli(tc: &str) -> bool {
    let d: Vec<u32> = tc.chars().filter_map(|c| c.to_digit(10)).collect();
    if d.len() != 11 || tc.len() != 11 || d[0] == 0 {
        return false;
    }
    let tek = d[0] + d[2] + d[4] + d[6] + d[8];
    let cift = d[1] + d[3] + d[5] + d[7];
    let h10 = ((tek * 7 + 10 * 9) - cift) % 10; // eksiye düşmesin diye 90 eklenir (90 % 10 = 0)
    let h11 = d[..10].iter().sum::<u32>() % 10;
    d[9] == h10 && d[10] == h11
}

const MUSTERI_SORGU: &str = "
  SELECT m.id, m.ad_soyad, m.telefon, m.tc, m.adres, m.aciklama,
    COALESCE((SELECT SUM(CASE tur WHEN 'borc' THEN tutar ELSE -tutar END) FROM cari_hareket c WHERE c.musteri_id = m.id), 0),
    (SELECT MAX(zaman) FROM cari_hareket c WHERE c.musteri_id = m.id)
  FROM musteri m WHERE m.silindi = 0";

fn satir(r: &rusqlite::Row) -> rusqlite::Result<Musteri> {
    Ok(Musteri {
        id: r.get(0)?,
        ad_soyad: r.get(1)?,
        telefon: r.get(2)?,
        tc: r.get(3)?,
        adres: r.get(4)?,
        aciklama: r.get(5)?,
        bakiye: r.get(6)?,
        son_hareket: r.get(7)?,
    })
}

pub fn musteriler(vt: &Connection) -> Sonuc<Vec<Musteri>> {
    let mut st = vt.prepare(&format!("{MUSTERI_SORGU} ORDER BY m.ad_soyad")).map_err(h)?;
    let liste = st.query_map([], satir).map_err(h)?.collect::<Result<Vec<_>, _>>().map_err(h)?;
    Ok(liste)
}

pub fn musteri(vt: &Connection, id: &str) -> Sonuc<Option<Musteri>> {
    vt.query_row(&format!("{MUSTERI_SORGU} AND m.id = ?"), [id], satir).optional().map_err(h)
}

pub fn musteri_kaydet(vt: &Connection, g: MusteriGirdi) -> Sonuc<Musteri> {
    let ad = g.ad_soyad.split_whitespace().collect::<Vec<_>>().join(" ");
    if ad.is_empty() {
        return Err("Müşterinin adını ve soyadını yazın.".into());
    }
    let tc = bos_degilse(g.tc).map(|t| t.chars().filter(|c| !c.is_whitespace()).collect::<String>());
    if let Some(t) = &tc {
        if !tc_gecerli(t) {
            return Err("T.C. kimlik numarası geçersiz. 11 haneyi kontrol edin.".into());
        }
        let baska: Option<String> = vt
            .query_row("SELECT ad_soyad FROM musteri WHERE tc = ? AND silindi = 0 AND id IS NOT ?", params![t, g.id], |r| {
                r.get(0)
            })
            .optional()
            .map_err(h)?;
        if let Some(b) = baska {
            return Err(format!("Bu T.C. kimlik numarası zaten “{b}” adına kayıtlı."));
        }
    }
    let (telefon, adres, aciklama) = (bos_degilse(g.telefon), bos_degilse(g.adres), bos_degilse(g.aciklama));
    let zaman = simdi();
    let id = match g.id {
        Some(id) => {
            let n = vt
                .execute(
                    "UPDATE musteri SET ad_soyad = ?, telefon = ?, tc = ?, adres = ?, aciklama = ?, degisti = ?
                     WHERE id = ? AND silindi = 0",
                    params![ad, telefon, tc, adres, aciklama, zaman, id],
                )
                .map_err(h)?;
            if n == 0 {
                return Err("Müşteri bulunamadı.".into());
            }
            id
        }
        None => {
            let id = yeni_id();
            vt.execute(
                "INSERT INTO musteri(id, ad_soyad, telefon, tc, adres, aciklama, olusturuldu, degisti)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                params![id, ad, telefon, tc, adres, aciklama, zaman, zaman],
            )
            .map_err(h)?;
            id
        }
    };
    musteri(vt, &id)?.ok_or_else(|| "Müşteri kaydedildi ama okunamadı.".into())
}

pub fn musteri_sil(vt: &Connection, id: &str) -> Sonuc<()> {
    let m = musteri(vt, id)?.ok_or("Müşteri bulunamadı.")?;
    if m.bakiye != 0 {
        return Err("Hesabı kapanmamış müşteri silinemez.".into());
    }
    vt.execute("UPDATE musteri SET silindi = 1, degisti = ? WHERE id = ?", params![simdi(), id]).map_err(h)?;
    Ok(())
}

pub fn hareketler(vt: &Connection, musteri_id: &str) -> Sonuc<Vec<CariHareket>> {
    let mut st = vt
        .prepare(
            "SELECT id, tur, tutar, aciklama, satis_id, zaman FROM cari_hareket
             WHERE musteri_id = ? ORDER BY zaman DESC, rowid DESC",
        )
        .map_err(h)?;
    let liste = st
        .query_map([musteri_id], |r| {
            Ok(CariHareket {
                id: r.get(0)?,
                tur: r.get(1)?,
                tutar: r.get(2)?,
                aciklama: r.get(3)?,
                satis_id: r.get(4)?,
                zaman: r.get(5)?,
            })
        })
        .map_err(h)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(h)?;
    Ok(liste)
}

/// Müşteri borcundan ödeme aldı.
pub fn tahsilat(vt: &Connection, musteri_id: &str, tutar: i64, aciklama: Option<String>, posa: bool) -> Sonuc<Musteri> {
    if tutar <= 0 {
        return Err("Alınan tutarı yazın.".into());
    }
    musteri(vt, musteri_id)?.ok_or("Müşteri bulunamadı.")?;
    let posa = posa && super::ayarlar::yazar_kasa(vt)?;
    vt.execute(
        "INSERT INTO cari_hareket(id, musteri_id, tur, tutar, aciklama, zaman, posa) VALUES (?, ?, 'tahsilat', ?, ?, ?, ?)",
        params![yeni_id(), musteri_id, tutar, bos_degilse(aciklama), simdi(), posa as i64],
    )
    .map_err(h)?;
    musteri(vt, musteri_id)?.ok_or_else(|| "Müşteri okunamadı.".into())
}

#[cfg(test)]
mod testler {
    use super::*;
    use crate::vt::bellekte;

    fn g(ad: &str, tc: Option<&str>) -> MusteriGirdi {
        MusteriGirdi { id: None, ad_soyad: ad.into(), telefon: None, tc: tc.map(Into::into), adres: None, aciklama: None }
    }

    #[test]
    fn tc_dogrulama() {
        assert!(tc_gecerli("10000000146"));
        assert!(!tc_gecerli("10000000145"));
        assert!(!tc_gecerli("01234567890"));
        assert!(!tc_gecerli("1234"));
        assert!(!tc_gecerli("1000000014a"));
    }

    #[test]
    fn ayni_tc_iki_musteride_olamaz_ve_tahsilat_bakiyeyi_dusurur() {
        let vt = bellekte();
        let m = musteri_kaydet(&vt, g("  Ayşe   Yılmaz ", Some("10000000146"))).unwrap();
        assert_eq!(m.ad_soyad, "Ayşe Yılmaz");
        assert!(musteri_kaydet(&vt, g("Başkası", Some("10000000146"))).is_err());
        assert!(musteri_kaydet(&vt, g("Hatalı", Some("12345678901"))).is_err());

        vt.execute(
            "INSERT INTO cari_hareket(id, musteri_id, tur, tutar, zaman) VALUES ('h1', ?, 'borc', 5000, 1)",
            [&m.id],
        )
        .unwrap();
        assert!(musteri_sil(&vt, &m.id).is_err());
        assert_eq!(tahsilat(&vt, &m.id, 2000, None, true).unwrap().bakiye, 3000);
        assert_eq!(tahsilat(&vt, &m.id, 1000, None, false).unwrap().bakiye, 2000);
        let gonderilecek: i64 = vt
            .query_row("SELECT SUM(tutar) FROM cari_hareket WHERE tur = 'tahsilat' AND posa = 1", [], |r| r.get(0))
            .unwrap();
        assert_eq!(gonderilecek, 2000);
        // Yazar kasa yoksa istense de işaretlenmez.
        crate::komut::ayarlar::yazar_kasa_ayarla(&vt, false).unwrap();
        tahsilat(&vt, &m.id, 500, None, true).unwrap();
        let isaretli: i64 = vt.query_row("SELECT COUNT(*) FROM cari_hareket WHERE posa = 1", [], |r| r.get(0)).unwrap();
        assert_eq!(isaretli, 1);
        assert_eq!(hareketler(&vt, &m.id).unwrap().len(), 4);
    }
}
