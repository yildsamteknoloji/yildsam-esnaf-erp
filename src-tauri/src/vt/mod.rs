//! Veritabanı: açma, şema sürümleri ve ortak yardımcılar.

pub mod ornek;
pub mod yedek;

use rusqlite::{Connection, OptionalExtension};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Komutların ortak sonuç tipi: hata, arayüzde gösterilecek Türkçe bir metindir.
pub type Sonuc<T> = Result<T, String>;

/// Sırayla uygulanan şema sürümleri. Yeni sürüm = listenin sonuna yeni dosya; eskiler asla değişmez.
const SURUMLER: &[&str] = &[include_str!("sema.sql"), include_str!("sema_2.sql"), include_str!("sema_3.sql"), include_str!("sema_4.sql")];

pub fn ac(yol: &Path) -> Sonuc<Connection> {
    let vt = Connection::open(yol).map_err(|e| format!("Veritabanı açılamadı ({}): {e}", yol.display()))?;
    // Program güncellendiyse, veritabanı değişmeden önce eski halinin kopyası saklanır.
    let mevcut: i64 = vt.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(h)?;
    if mevcut > 0 && (mevcut as usize) < SURUMLER.len() {
        yedek::oncesi(&vt, &yedek_klasoru(yol))?;
    }
    hazirla(vt)
}

/// Yedekler veritabanının yanındaki "yedekler" klasöründe durur.
pub fn yedek_klasoru(vt_yolu: &Path) -> PathBuf {
    vt_yolu.with_file_name("yedekler")
}

/// Testler için bellekte veritabanı.
#[cfg(test)]
pub fn bellekte() -> Connection {
    hazirla(Connection::open_in_memory().unwrap()).unwrap()
}

fn hazirla(mut vt: Connection) -> Sonuc<Connection> {
    surumle(&mut vt)?;
    Ok(vt)
}

/// Bağlantı ayarlarını yapar, eksik şema sürümlerini uygular.
fn surumle(vt: &mut Connection) -> Sonuc<()> {
    vt.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;")
        .map_err(h)?;
    let mevcut: usize = vt.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0)).map_err(h)? as usize;
    for (i, sql) in SURUMLER.iter().enumerate().skip(mevcut) {
        let tx = vt.transaction().map_err(h)?;
        tx.execute_batch(sql).map_err(|e| format!("Şema sürümü {} uygulanamadı: {e}", i + 1))?;
        tx.execute_batch(&format!("PRAGMA user_version = {}", i + 1)).map_err(h)?;
        tx.commit().map_err(h)?;
    }
    Ok(())
}

/// rusqlite hatasını metne çevirir.
pub fn h(e: rusqlite::Error) -> String {
    format!("Veritabanı hatası: {e}")
}

pub fn simdi() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

pub fn yeni_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// Arayüzdeki ondalık miktarı (1,5 adet / 0,535 kg) binde birime çevirir.
pub fn binde(miktar: f64) -> i64 {
    (miktar * 1000.0).round() as i64
}

/// Satır tutarı: fiyat (kuruş) x miktar (binde), en yakın kuruşa yuvarlanır.
pub fn tutar(fiyat: i64, miktar_binde: i64) -> i64 {
    let carpim = fiyat as i128 * miktar_binde as i128;
    let yuvarlanmis = if carpim >= 0 { (carpim + 500) / 1000 } else { (carpim - 500) / 1000 };
    yuvarlanmis as i64
}

pub fn ayar_oku(vt: &Connection, anahtar: &str) -> Sonuc<Option<String>> {
    vt.query_row("SELECT deger FROM ayar WHERE anahtar = ?", [anahtar], |r| r.get(0)).optional().map_err(h)
}

pub fn ayar_yaz(vt: &Connection, anahtar: &str, deger: &str) -> Sonuc<()> {
    vt.execute(
        "INSERT INTO ayar(anahtar, deger) VALUES (?1, ?2) ON CONFLICT(anahtar) DO UPDATE SET deger = ?2",
        [anahtar, deger],
    )
    .map_err(h)?;
    Ok(())
}

/// Boş metni None yapar, baştaki ve sondaki boşlukları atar.
pub fn bos_degilse(m: Option<String>) -> Option<String> {
    m.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

#[cfg(test)]
mod testler {
    use super::*;

    #[test]
    fn sema_kurulur_ve_tekrar_acilinca_bozulmaz() {
        let yol = std::env::temp_dir().join(format!("dukkan-test-{}.db", yeni_id()));
        drop(ac(&yol).unwrap());
        let vt = ac(&yol).unwrap();
        let surum: i64 = vt.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(surum, SURUMLER.len() as i64);
        drop(vt);
        let _ = std::fs::remove_file(&yol);
    }

    /// Dükkandaki eski sürüm veritabanı güncellenince kayıtlar kaybolmamalı.
    #[test]
    fn birinci_surumden_guncellenir() {
        let vt = Connection::open_in_memory().unwrap();
        vt.execute_batch(SURUMLER[0]).unwrap();
        vt.execute_batch(
            "PRAGMA user_version = 1;
             INSERT INTO satis(id, no, zaman, ara_toplam, indirim, toplam, odeme, toptan) VALUES ('s1', 1, 0, 100, 0, 100, 'nakit', 0);",
        )
        .unwrap();
        let vt = hazirla(vt).unwrap();
        let (toplam, posa): (i64, Option<i64>) =
            vt.query_row("SELECT toplam, posa FROM satis WHERE id = 's1'", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        assert_eq!((toplam, posa), (100, None));
    }

    #[test]
    fn tutar_yuvarlama() {
        assert_eq!(tutar(32000, 535), 17120); // 0,535 kg x 320 TL
        assert_eq!(tutar(1050, 3000), 3150); // 3 adet x 10,50 TL
        assert_eq!(tutar(999, 333), 333); // 332,667 -> 333
        assert_eq!(binde(0.535), 535);
    }
}
