//! Dükkâna göre değişen ayarlar.

use crate::vt::{ayar_oku, ayar_yaz, Sonuc};
use rusqlite::Connection;

const YAZAR_KASA: &str = "yazar_kasa";

/// Dükkânda programa bağlanacak yazar kasa var mı? Ayar hiç yapılmadıysa "var" sayılır.
/// "Yok" iken satış ve tahsilat hiçbir zaman posa gidecek diye işaretlenmez.
pub fn yazar_kasa(vt: &Connection) -> Sonuc<bool> {
    Ok(ayar_oku(vt, YAZAR_KASA)?.as_deref() != Some("0"))
}

pub fn yazar_kasa_ayarla(vt: &Connection, acik: bool) -> Sonuc<()> {
    ayar_yaz(vt, YAZAR_KASA, if acik { "1" } else { "0" })
}

#[cfg(test)]
mod testler {
    use super::*;
    use crate::vt::bellekte;

    #[test]
    fn yazar_kasa_bastan_var_sonra_degisir() {
        let vt = bellekte();
        assert!(yazar_kasa(&vt).unwrap());
        yazar_kasa_ayarla(&vt, false).unwrap();
        assert!(!yazar_kasa(&vt).unwrap());
        yazar_kasa_ayarla(&vt, true).unwrap();
        assert!(yazar_kasa(&vt).unwrap());
    }
}
