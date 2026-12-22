//! Program güncellemesi. Yeni sürüm yayın adresinden iner, imzası tutarsa kurulur.
//!
//! İki ayrı süreç vardır:
//!   1. Program (yetkisiz): yeni sürüm var mı bakar, paketi indirir.
//!   2. "guncelle-kur" (pkexec ile yetkili): paketi kendisi okur, imzayı ve sürümü kendisi
//!      denetler, sonra kurar. Yetkisiz sürecin söylediğine güvenmez.
//! Dışarıya dükkânla ilgili hiçbir bilgi gönderilmez.

use crate::vt::Sonuc;
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::os::unix::fs::{DirBuilderExt, MetadataExt};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU8, Ordering};
use std::time::Duration;

pub const SURUM: &str = env!("CARGO_PKG_VERSION");
pub const KUR: &str = "guncelle-kur";
const PAKET: &str = "yildsam-esnaf-erp";
/// Yayınlanan paketleri imzalayan anahtarın herkese açık yarısı.
const ANAHTAR: &str = "RWRFGB/mW0hfnMXWJt3eROPoTIoUK4Je1FmxjV2PRFUP2B3xZ024piGv";
const YAYIN: &str = "https://github.com/yildsamteknoloji/yildsam-esnaf-erp/releases/latest/download";
const EN_BUYUK: u64 = 100 * 1024 * 1024;

/// Denemede başka adres derleme sırasında verilebilir.
fn yayin() -> &'static str {
    option_env!("GUNCELLEME_ADRESI").unwrap_or(YAYIN)
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct YeniSurum {
    pub surum: String,
    dosya: String,
    #[serde(default)]
    pub notlar: Vec<String>,
}

fn sayilar(surum: &str) -> Option<[u32; 3]> {
    let p: Vec<u32> = surum.split('.').map(|x| x.parse().ok()).collect::<Option<_>>()?;
    p.try_into().ok()
}

fn yeni_mi(aday: &str, simdiki: &str) -> bool {
    matches!((sayilar(aday), sayilar(simdiki)), (Some(a), Some(b)) if a > b)
}

fn dogrula(anahtar: &str, veri: &[u8], imza: &str) -> Sonuc<()> {
    let tutmadi = |_| "Paketin imzası tutmuyor, kurulmadı.".to_string();
    let a = PublicKey::from_base64(anahtar).map_err(tutmadi)?;
    a.verify(veri, &Signature::decode(imza).map_err(tutmadi)?, false).map_err(tutmadi)
}

/* ---------- 1. Bakma ve indirme ---------- */

fn al(ad: &str, sure: Duration, en_buyuk: u64, mut geldi: impl FnMut(u64, u64)) -> Sonuc<Vec<u8>> {
    let ag = |_| "İnternete ya da güncelleme adresine ulaşılamadı.".to_string();
    let istemci: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(sure)).user_agent(PAKET).build().into();
    let mut cevap = istemci.get(format!("{}/{ad}", yayin())).call().map_err(ag)?;
    let boy = cevap.body().content_length().unwrap_or(0);
    let mut oku = cevap.body_mut().with_config().limit(en_buyuk).reader();
    let mut veri = Vec::new();
    let mut parca = [0u8; 32 * 1024];
    loop {
        match oku.read(&mut parca) {
            Ok(0) => return Ok(veri),
            Ok(n) => veri.extend_from_slice(&parca[..n]),
            Err(_) => return Err("İndirme yarıda kaldı, yeniden deneyin.".into()),
        }
        geldi(veri.len() as u64, boy);
    }
}

/// Bu sürümden yenisi varsa döner.
pub fn bak() -> Sonuc<Option<YeniSurum>> {
    let veri = al("surum.json", Duration::from_secs(20), 64 * 1024, |_, _| ())?;
    let y: YeniSurum = serde_json::from_slice(&veri).map_err(|_| "Güncelleme bilgisi okunamadı.")?;
    let ad_uygun = y.dosya.ends_with(".deb") && y.dosya.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b));
    if !ad_uygun {
        return Err("Güncelleme bilgisi okunamadı.".into());
    }
    Ok(yeni_mi(&y.surum, SURUM).then_some(y))
}

/// Paketi indirir, denetler ve yetkili sürece kurdurur. yuzde: ekranda gösterilir.
pub fn indir_kur(y: &YeniSurum, klasor: &Path, yuzde: &AtomicU8) -> Sonuc<()> {
    yuzde.store(0, Ordering::Relaxed);
    let veri = al(&y.dosya, Duration::from_secs(30 * 60), EN_BUYUK, |n, boy| {
        if boy > 0 {
            yuzde.store((n * 100 / boy).min(100) as u8, Ordering::Relaxed);
        }
    })?;
    let imza = al(&format!("{}.sig", y.dosya), Duration::from_secs(20), 4096, |_, _| ())?;
    let imza = String::from_utf8(imza).map_err(|_| "Paketin imzası tutmuyor, kurulmadı.")?;
    dogrula(ANAHTAR, &veri, &imza)?;

    let yaz = |ad: &str, icerik: &[u8]| -> Sonuc<PathBuf> {
        let yol = klasor.join(ad);
        fs::write(&yol, icerik).map_err(|e| format!("Güncelleme diske yazılamadı: {e}"))?;
        Ok(yol)
    };
    fs::create_dir_all(klasor).map_err(|e| format!("Güncelleme diske yazılamadı: {e}"))?;
    let (deb, sig) = (yaz("yeni.deb", &veri)?, yaz("yeni.deb.sig", imza.as_bytes())?);
    let cikti = Command::new("pkexec").arg(format!("/usr/bin/{PAKET}")).arg(KUR).arg(&deb).arg(&sig).output();
    let _ = fs::remove_dir_all(klasor);
    match cikti {
        Err(_) => Err("Kurulum başlatılamadı.".into()),
        Ok(c) if c.status.success() => Ok(()),
        Ok(c) if matches!(c.status.code(), Some(126 | 127)) => Err("Kurulum için izin alınamadı.".into()),
        Ok(c) => Err(String::from_utf8_lossy(&c.stderr).lines().last().unwrap_or("Güncelleme kurulamadı.").to_string()),
    }
}

/* ---------- 2. Yetkili kurulum ---------- */

/// "guncelle-kur <paket> <imza>" komutu. Dönüş: sürecin çıkış kodu.
pub fn kur_komutu(arg: &[String]) -> i32 {
    match arg {
        [deb, sig] => match kur(Path::new(deb), Path::new(sig)) {
            Ok(()) => 0,
            Err(e) => {
                eprintln!("{e}");
                1
            }
        },
        _ => 2,
    }
}

fn kur(deb: &Path, sig: &Path) -> Sonuc<()> {
    if !fs::metadata("/proc/self").is_ok_and(|m| m.uid() == 0) {
        return Err("Kurulum için yetki gerekiyor.".into());
    }
    let oku = |yol: &Path, en_buyuk: u64| -> Sonuc<Vec<u8>> {
        let mut veri = Vec::new();
        let f = fs::File::open(yol).map_err(|_| "Paket okunamadı.")?;
        f.take(en_buyuk + 1).read_to_end(&mut veri).map_err(|_| "Paket okunamadı.")?;
        if veri.len() as u64 > en_buyuk { Err("Paket okunamadı.".into()) } else { Ok(veri) }
    };
    let veri = oku(deb, EN_BUYUK)?;
    let imza = String::from_utf8(oku(sig, 4096)?).map_err(|_| "Paketin imzası tutmuyor, kurulmadı.")?;
    dogrula(ANAHTAR, &veri, &imza)?;

    // Denetlenen baytlar, kullanıcının değiştiremeyeceği bir yere yazılıp oradan kurulur.
    let klasor = PathBuf::from(format!("/run/{PAKET}-{}", std::process::id()));
    fs::DirBuilder::new().mode(0o700).create(&klasor).map_err(|e| format!("Güncelleme kurulamadı: {e}"))?;
    let sonuc = fs::write(klasor.join("yeni.deb"), &veri)
        .map_err(|e| format!("Güncelleme kurulamadı: {e}"))
        .and_then(|_| paketi_kur(&klasor.join("yeni.deb")));
    let _ = fs::remove_dir_all(&klasor);
    sonuc
}

fn paketi_kur(deb: &Path) -> Sonuc<()> {
    let alan = |ad: &str| -> Sonuc<String> {
        let c = komut("dpkg-deb").arg("-f").arg(deb).arg(ad).output().map_err(|e| e.to_string())?;
        Ok(String::from_utf8_lossy(&c.stdout).trim().to_string())
    };
    // İmzalı da olsa başka paket ya da eski sürüm kurulmaz.
    if alan("Package")? != PAKET || !yeni_mi(&alan("Version")?, SURUM) {
        return Err("Bu paket şimdiki sürümden yeni değil.".into());
    }
    let c = komut("apt-get")
        .args(["install", "-y", "-q", "--no-install-recommends", "-o", "DPkg::Lock::Timeout=120"])
        .arg(deb)
        .output()
        .map_err(|e| e.to_string())?;
    if c.status.success() {
        return Ok(());
    }
    eprintln!("{}", String::from_utf8_lossy(&c.stderr));
    Err("Güncelleme kurulamadı. Bilgisayarı yeniden başlatıp bir daha deneyin.".into())
}

fn komut(ad: &str) -> Command {
    let mut k = Command::new(ad);
    k.env_clear()
        .env("PATH", "/usr/sbin:/usr/bin:/sbin:/bin")
        .env("DEBIAN_FRONTEND", "noninteractive")
        .env("LC_ALL", "C.UTF-8")
        .current_dir("/");
    k
}

#[cfg(test)]
mod testler {
    use super::*;

    const DENEME_ANAHTARI: &str = "RWSX+R7i8hrvENBvMQn4zjzh21jy8NTo1sb3dn3f+lmue+tTm+b9JRcg";
    const DENEME_IMZASI: &str = "untrusted comment: signature from tauri secret key
RUSX+R7i8hrvEG949nB0+egnKmlEGri7xbtfJGAcIe8el1l3+VBq3oRQGyZ93uuBPMJYvQdyG7XoqnhW1USy5FCPXFCNAFL67wA=
trusted comment: timestamp:1797961878\tfile:d
b8qcS5Ar80P+1bVWVyBjou5r4mcvszn/YEt+Pb8wDQXe2Kq30K8SCj79snS4GYHpc5YcZeAm8UJpHlcbDZfYAw==
";

    #[test]
    fn yalniz_bizim_imzaladigimiz_paket_gecer() {
        assert!(dogrula(DENEME_ANAHTARI, b"deneme", DENEME_IMZASI).is_ok());
        assert!(dogrula(DENEME_ANAHTARI, b"denemE", DENEME_IMZASI).is_err());
        assert!(dogrula(ANAHTAR, b"deneme", DENEME_IMZASI).is_err());
        assert!(dogrula(DENEME_ANAHTARI, b"deneme", "").is_err());
        assert!(PublicKey::from_base64(ANAHTAR).is_ok());
    }

    #[test]
    fn yalniz_daha_yeni_surum_kurulur() {
        assert!(yeni_mi("0.3.1", "0.3.0"));
        assert!(yeni_mi("0.10.0", "0.9.9"));
        assert!(!yeni_mi("0.3.0", "0.3.0"));
        assert!(!yeni_mi("0.2.9", "0.3.0"));
        assert!(!yeni_mi("1.0", "0.3.0"));
        assert!(!yeni_mi("0.3.1-x", "0.3.0"));
    }

    #[test]
    fn yetkisiz_kurulum_baslamaz() {
        assert_eq!(kur_komutu(&["/yok".into(), "/yok".into()]), 1);
        assert_eq!(kur_komutu(&[]), 2);
    }
}
