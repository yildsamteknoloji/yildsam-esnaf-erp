//! Yönetim PIN'i. PIN açık yazıyla saklanmaz (Argon2 özeti tutulur).
//! Art arda 5 yanlış denemeden sonra her yanlışta 60 saniye kilit.

use crate::vt::{ayar_oku, ayar_yaz, Sonuc};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use rand_core::OsRng;
use argon2::Argon2;
use rusqlite::Connection;
use serde::Serialize;
use std::time::{Duration, Instant};

const ANAHTAR: &str = "yonetim_pin";
const SERBEST_DENEME: u32 = 5;
const KILIT: Duration = Duration::from_secs(60);

#[derive(Default)]
pub struct Kapi {
    pub acik: bool,
    hatali: u32,
    kilit_bitis: Option<Instant>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PinSonucu {
    pub tamam: bool,
    /// Kilitliyse kaç saniye beklenecek.
    pub bekle: u64,
    pub kalan_hak: u32,
}

pub fn pin_var(vt: &Connection) -> Sonuc<bool> {
    Ok(ayar_oku(vt, ANAHTAR)?.is_some())
}

fn pin_bicimi(pin: &str) -> Sonuc<()> {
    if pin.len() == 4 && pin.chars().all(|c| c.is_ascii_digit()) {
        Ok(())
    } else {
        Err("PIN 4 rakam olmalı.".into())
    }
}

/// PIN'i belirler ya da değiştirir. İlk kez belirlenirken izin gerekmez,
/// değiştirmek için yönetim modu açık olmalı (komut katmanı denetler).
pub fn pin_belirle(vt: &Connection, pin: &str) -> Sonuc<()> {
    pin_bicimi(pin)?;
    let tuz = SaltString::generate(&mut OsRng);
    let ozet = Argon2::default()
        .hash_password(pin.as_bytes(), &tuz)
        .map_err(|e| format!("PIN saklanamadı: {e}"))?
        .to_string();
    ayar_yaz(vt, ANAHTAR, &ozet)
}

pub fn pin_dogrula(vt: &Connection, kapi: &mut Kapi, pin: &str) -> Sonuc<PinSonucu> {
    if let Some(bitis) = kapi.kilit_bitis {
        let simdi = Instant::now();
        if simdi < bitis {
            return Ok(PinSonucu { tamam: false, bekle: (bitis - simdi).as_secs() + 1, kalan_hak: 0 });
        }
    }
    let ozet = ayar_oku(vt, ANAHTAR)?.ok_or("Henüz PIN belirlenmedi.")?;
    let ozet = PasswordHash::new(&ozet).map_err(|e| format!("Kayıtlı PIN bozuk: {e}"))?;
    if Argon2::default().verify_password(pin.as_bytes(), &ozet).is_ok() {
        kapi.acik = true;
        kapi.hatali = 0;
        kapi.kilit_bitis = None;
        return Ok(PinSonucu { tamam: true, bekle: 0, kalan_hak: SERBEST_DENEME });
    }
    kapi.hatali += 1;
    if kapi.hatali >= SERBEST_DENEME {
        kapi.kilit_bitis = Some(Instant::now() + KILIT);
        return Ok(PinSonucu { tamam: false, bekle: KILIT.as_secs(), kalan_hak: 0 });
    }
    Ok(PinSonucu { tamam: false, bekle: 0, kalan_hak: SERBEST_DENEME - kapi.hatali })
}

#[cfg(test)]
mod testler {
    use super::*;
    use crate::vt::bellekte;

    #[test]
    fn pin_ozeti_saklanir_yanlislar_kilitler() {
        let vt = bellekte();
        assert!(!pin_var(&vt).unwrap());
        assert!(pin_belirle(&vt, "12a4").is_err());
        pin_belirle(&vt, "2580").unwrap();
        assert!(!ayar_oku(&vt, ANAHTAR).unwrap().unwrap().contains("2580"));

        let mut kapi = Kapi::default();
        assert!(pin_dogrula(&vt, &mut kapi, "2580").unwrap().tamam);
        assert!(kapi.acik);

        let mut kapi = Kapi::default();
        for kalan in (1..SERBEST_DENEME).rev() {
            assert_eq!(pin_dogrula(&vt, &mut kapi, "0000").unwrap().kalan_hak, kalan);
        }
        let son = pin_dogrula(&vt, &mut kapi, "0000").unwrap();
        assert!(son.bekle > 0);
        // Kilitliyken doğru PIN de kabul edilmez.
        assert!(!pin_dogrula(&vt, &mut kapi, "2580").unwrap().tamam);
    }
}
