//! Yedekleme. Veritabanı WAL kipinde olduğu için dosya kopyalanmaz; SQLite'a tutarlı kopya aldırılır.
//!
//! Her gün için bir dosya vardır, gün içinde üstüne yenisi yazılır, son 30 gün saklanır.
//! Seçildiyse aynı dosya USB belleğe de kopyalanır (bilgisayarın diski bozulursa diye).

use super::{ayar_oku, ayar_yaz, h, simdi, surumle, Sonuc, SURUMLER};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const USB: &str = "yedek_usb";
const USB_SON: &str = "yedek_usb_son";
const USB_KLASOR: &str = "Dukkan-Yedek";
const SAKLA: usize = 30;
const GUN_MS: i64 = 24 * 60 * 60 * 1000;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bellek {
    pub yol: String,
    pub ad: String,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Yedek {
    pub yol: String,
    pub zaman: i64,
    pub usb: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct YedekDurumu {
    pub yedekler: Vec<Yedek>,
    /// Takılı bellekler.
    pub bellekler: Vec<Bellek>,
    /// Yedek için seçilen belleğin yolu.
    pub usb: Option<String>,
    pub usb_takili: bool,
    pub usb_son: Option<i64>,
}

fn metin(e: std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::ReadOnlyFilesystem => "Belleğe yazılamıyor, yazma koruması olabilir.".into(),
        std::io::ErrorKind::StorageFull => "Yer kalmamış.".into(),
        _ => format!("Dosya hatası: {e}"),
    }
}

/* ---------- Yedek alma ---------- */

/// Bozuk olmayan, bu programın anladığı bir veritabanı mı?
fn denetle(yol: &Path) -> Sonuc<()> {
    let vt = Connection::open_with_flags(yol, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_| "Yedek dosyası açılamadı.")?;
    let sonuc: String = vt.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(|_| "Yedek dosyası bozuk.")?;
    if sonuc != "ok" {
        return Err("Yedek dosyası bozuk.".into());
    }
    let surum: i64 = vt.query_row("PRAGMA user_version", [], |r| r.get(0)).map_err(h)?;
    let tablo: i64 = vt
        .query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('urun', 'satis', 'ayar')", [], |r| r.get(0))
        .map_err(h)?;
    if surum < 1 || tablo != 3 {
        return Err("Bu dosya bu programın yedeği değil.".into());
    }
    if surum as usize > SURUMLER.len() {
        return Err("Bu yedek programın daha yeni sürümüyle alınmış. Önce programı güncelleyin.".into());
    }
    Ok(())
}

/// Veritabanının sağlam bir kopyasını verilen adla yazar. Yarım kalırsa eski dosyaya dokunulmaz.
fn kopya_al(vt: &Connection, klasor: &Path, ad: &str) -> Sonuc<PathBuf> {
    fs::create_dir_all(klasor).map_err(metin)?;
    let gecici = klasor.join(".yazilan.db");
    let _ = fs::remove_file(&gecici);
    vt.execute("VACUUM INTO ?", [gecici.to_string_lossy()]).map_err(h)?;
    denetle(&gecici)?;
    // İçinde müşteri bilgileri var; bilgisayarın başka kullanıcıları okuyamasın.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&gecici, fs::Permissions::from_mode(0o600)).map_err(metin)?;
    }
    yerine_koy(&gecici, &klasor.join(ad))
}

fn yerine_koy(gecici: &Path, hedef: &Path) -> Sonuc<PathBuf> {
    fs::File::open(gecici).and_then(|f| f.sync_all()).map_err(metin)?;
    fs::rename(gecici, hedef).map_err(metin)?;
    if let Some(k) = hedef.parent() {
        let _ = fs::File::open(k).and_then(|f| f.sync_all());
    }
    Ok(hedef.to_path_buf())
}

fn zaman_metni(vt: &Connection, bicim: &str) -> Sonuc<String> {
    vt.query_row("SELECT strftime(?, 'now', 'localtime')", [bicim], |r| r.get(0)).map_err(h)
}

/// Günlük yedeği alır; bellek seçili ve takılıysa oraya da kopyalar.
pub fn al(vt: &Connection, klasor: &Path) -> Sonuc<()> {
    let ad = format!("dukkan-{}.db", zaman_metni(vt, "%Y-%m-%d")?);
    let yerel = kopya_al(vt, klasor, &ad)?;
    eskileri_sil(klasor, gunluk, SAKLA);
    eskileri_sil(klasor, oncesi_mi, 10);
    if let Some(usb) = ayar_oku(vt, USB)? {
        if bellekler().iter().any(|b| b.yol == usb) {
            usbye(&yerel, Path::new(&usb), &ad).map_err(|e| format!("USB yedeği alınamadı. {e}"))?;
            ayar_yaz(vt, USB_SON, &simdi().to_string())?;
        }
    }
    Ok(())
}

fn usbye(yerel: &Path, bellek: &Path, ad: &str) -> Sonuc<()> {
    let klasor = bellek.join(USB_KLASOR);
    fs::create_dir_all(&klasor).map_err(metin)?;
    let gecici = klasor.join(".yazilan.db");
    fs::copy(yerel, &gecici).map_err(metin)?;
    denetle(&gecici)?;
    yerine_koy(&gecici, &klasor.join(ad))?;
    eskileri_sil(&klasor, gunluk, SAKLA);
    Ok(())
}

/// Sürüm güncellemesi ya da geri yükleme öncesi ayrı adla alınan kopya.
pub fn oncesi(vt: &Connection, klasor: &Path) -> Sonuc<()> {
    let ad = format!("oncesi-{}.db", zaman_metni(vt, "%Y-%m-%d-%H%M%f")?);
    kopya_al(vt, klasor, &ad).map(|_| ())
}

fn oncesi_mi(ad: &str) -> bool {
    ad.starts_with("oncesi-") && ad.ends_with(".db")
}

fn gunluk(ad: &str) -> bool {
    ad.strip_prefix("dukkan-").and_then(|a| a.strip_suffix(".db")).is_some_and(|t| {
        t.len() == 10 && t.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })
    })
}

/// Adında tarih olduğu için ada göre sıralamak yeterli. Sadece kendi dosyalarımız silinir.
fn eskileri_sil(klasor: &Path, bizim: impl Fn(&str) -> bool, sakla: usize) {
    let Ok(dizin) = fs::read_dir(klasor) else { return };
    let mut adlar: Vec<String> = dizin.flatten().map(|g| g.file_name().to_string_lossy().into_owned()).filter(|a| bizim(a)).collect();
    adlar.sort();
    for ad in adlar.iter().rev().skip(sakla) {
        let _ = fs::remove_file(klasor.join(ad));
    }
}

/* ---------- USB bellek ---------- */

/// Takılı ve kullanıcının klasörüne bağlanmış bellekler.
pub fn bellekler() -> Vec<Bellek> {
    fs::read_to_string("/proc/mounts").map(|m| bellek_ayikla(&m)).unwrap_or_default()
}

fn bellek_ayikla(mounts: &str) -> Vec<Bellek> {
    mounts
        .lines()
        .filter_map(|s| {
            let mut p = s.split(' ');
            let (aygit, yol) = (p.next()?, p.next()?);
            if !aygit.starts_with("/dev/") || !(yol.starts_with("/media/") || yol.starts_with("/run/media/")) {
                return None;
            }
            // Boşluk gibi karakterler \040 biçiminde yazılır.
            let yol = yol.replace("\\040", " ").replace("\\011", "\t").replace("\\134", "\\");
            let ad = Path::new(&yol).file_name()?.to_string_lossy().into_owned();
            Some(Bellek { yol, ad })
        })
        .collect()
}

pub fn usb_sec(vt: &Connection, yol: Option<String>) -> Sonuc<()> {
    match yol {
        Some(y) if bellekler().iter().any(|b| b.yol == y) => ayar_yaz(vt, USB, &y),
        Some(_) => Err("USB bellek takılı değil.".into()),
        None => vt.execute("DELETE FROM ayar WHERE anahtar IN (?, ?)", [USB, USB_SON]).map(|_| ()).map_err(h),
    }
}

/// Açılışta gösterilecek uyarı: bellek seçilmiş ama 3 gündür yedek alınamamış.
pub fn uyari(vt: &Connection) -> Sonuc<Option<String>> {
    if ayar_oku(vt, USB)?.is_none() {
        return Ok(None);
    }
    let son = ayar_oku(vt, USB_SON)?.and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
    let gun = (simdi() - son) / GUN_MS;
    Ok((gun >= 3).then(|| {
        if son == 0 { "USB belleğe hiç yedek alınamadı. Belleği takın.".into() } else { format!("USB belleğe {gun} gündür yedek alınamadı. Belleği takın.") }
    }))
}

/* ---------- Liste ve geri yükleme ---------- */

fn listele(klasor: &Path, usb: bool) -> Vec<Yedek> {
    let Ok(dizin) = fs::read_dir(klasor) else { return Vec::new() };
    dizin
        .flatten()
        .filter(|g| {
            let ad = g.file_name().to_string_lossy().into_owned();
            gunluk(&ad) || oncesi_mi(&ad)
        })
        .filter_map(|g| {
            let zaman = g.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64;
            Some(Yedek { yol: g.path().to_string_lossy().into_owned(), zaman, usb })
        })
        .collect()
}

pub fn durum(vt: &Connection, klasor: &Path) -> Sonuc<YedekDurumu> {
    let bellekler = bellekler();
    let mut yedekler = listele(klasor, false);
    for b in &bellekler {
        yedekler.extend(listele(&Path::new(&b.yol).join(USB_KLASOR), true));
    }
    yedekler.sort_by_key(|y| -y.zaman);
    let usb = ayar_oku(vt, USB)?;
    Ok(YedekDurumu {
        yedekler,
        usb_takili: usb.as_ref().is_some_and(|u| bellekler.iter().any(|b| &b.yol == u)),
        usb,
        usb_son: ayar_oku(vt, USB_SON)?.and_then(|s| s.parse().ok()),
        bellekler,
    })
}

/// Seçilen yedeği yerine koyar. Şimdiki kayıtların kopyası önce ayrıca saklanır.
pub fn geri_yukle(vt: &mut Connection, yol: &str, klasor: &Path) -> Sonuc<()> {
    if !durum(vt, klasor)?.yedekler.iter().any(|y| y.yol == yol) {
        return Err("Yedek bulunamadı.".into());
    }
    yukle(vt, Path::new(yol), klasor)
}

fn yukle(vt: &mut Connection, yol: &Path, klasor: &Path) -> Sonuc<()> {
    denetle(yol)?;
    oncesi(vt, klasor).map_err(|e| format!("Şimdiki kayıtlar yedeklenemedi, işlem yapılmadı. {e}"))?;
    let ayarlar = ayarlari_al(vt)?;
    vt.restore("main", yol, None::<fn(rusqlite::backup::Progress)>).map_err(h)?;
    surumle(vt)?;
    ayarlari_koru(vt, &ayarlar)
}

fn ayarlari_al(vt: &Connection) -> Sonuc<Vec<(String, String)>> {
    let mut s = vt.prepare("SELECT anahtar, deger FROM ayar").map_err(h)?;
    let satirlar = s.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).map_err(h)?;
    satirlar.collect::<Result<_, _>>().map_err(h)
}

/// Terazi ve USB belleği bu bilgisayara aittir, yedektekiyle değişmez.
/// PIN gibi öbür ayarlar yedekten gelir; yedekte yoksa şimdiki kalır.
fn ayarlari_koru(vt: &Connection, onceki: &[(String, String)]) -> Sonuc<()> {
    for (anahtar, deger) in onceki {
        let bilgisayarin = [crate::terazi::ANAHTAR, USB, USB_SON].contains(&anahtar.as_str());
        if bilgisayarin || ayar_oku(vt, anahtar)?.is_none() {
            ayar_yaz(vt, anahtar, deger)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod testler {
    use super::*;
    use crate::vt::{ac, yeni_id};

    struct Klasor(PathBuf);
    impl Klasor {
        fn yeni() -> Self {
            let k = std::env::temp_dir().join(format!("dukkan-yedek-{}", yeni_id()));
            fs::create_dir_all(&k).unwrap();
            Klasor(k)
        }
    }
    impl Drop for Klasor {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn kategori_ekle(vt: &Connection, ad: &str) {
        let g = crate::komut::katalog::KategoriGirdi { id: None, ad: ad.into(), renk: "#000000".into() };
        crate::komut::katalog::kategori_kaydet(vt, g).unwrap();
    }
    fn adlar(vt: &Connection) -> Vec<String> {
        crate::komut::katalog::kategoriler(vt).unwrap().into_iter().map(|k| k.ad).collect()
    }

    #[test]
    fn yedek_alinir_ve_geri_yuklenir() {
        let k = Klasor::yeni();
        let y = k.0.join("yedekler");
        let mut vt = ac(&k.0.join("dukkan.db")).unwrap();
        kategori_ekle(&vt, "Eski");
        al(&vt, &y).unwrap();
        al(&vt, &y).unwrap(); // aynı gün ikinci yedek üstüne yazar
        let d = durum(&vt, &y).unwrap();
        let bizim: Vec<_> = d.yedekler.iter().filter(|x| !x.usb).collect();
        assert_eq!(bizim.len(), 1);
        let yol = bizim[0].yol.clone();

        kategori_ekle(&vt, "Yeni");
        geri_yukle(&mut vt, &yol, &y).unwrap();
        assert_eq!(adlar(&vt), vec!["Eski"]);
        // Geri dönmeden önceki kayıtlar da kaybolmaz.
        let onceki = durum(&vt, &y).unwrap().yedekler.into_iter().find(|x| x.yol.contains("oncesi-")).unwrap();
        geri_yukle(&mut vt, &onceki.yol, &y).unwrap();
        assert_eq!(adlar(&vt).len(), 2);
        // Kapanıp açılınca da yerinde ve yazılabilir.
        kategori_ekle(&vt, "Üç");
        drop(vt);
        assert_eq!(adlar(&ac(&k.0.join("dukkan.db")).unwrap()).len(), 3);
    }

    /// Ürünler yedekten yüklenince terazi yeniden aratılmamalı, PIN yeniden sorulmamalı.
    #[test]
    fn geri_yukleyince_bu_bilgisayarin_ayarlari_kalir() {
        let k = Klasor::yeni();
        let y = k.0.join("yedekler");
        let bos = ac(&k.0.join("bos.db")).unwrap();
        ayar_yaz(&bos, "yazar_kasa", "0").unwrap();
        ayar_yaz(&bos, "terazi", "baska").unwrap();
        let yol = kopya_al(&bos, &y, "dukkan-2026-01-01.db").unwrap();
        let mut vt = ac(&k.0.join("dukkan.db")).unwrap();
        for (a, d) in [("terazi", "bizim"), ("yonetim_pin", "ozet"), ("yazar_kasa", "1")] {
            ayar_yaz(&vt, a, d).unwrap();
        }
        geri_yukle(&mut vt, &yol.to_string_lossy(), &y).unwrap();
        let oku = |a| ayar_oku(&vt, a).unwrap().unwrap();
        assert_eq!((oku("terazi"), oku("yonetim_pin"), oku("yazar_kasa")), ("bizim".into(), "ozet".into(), "0".into()));
    }

    #[test]
    fn bozuk_ya_da_yabanci_dosya_yuklenmez() {
        let k = Klasor::yeni();
        let y = k.0.join("yedekler");
        let mut vt = ac(&k.0.join("dukkan.db")).unwrap();
        kategori_ekle(&vt, "Duran");
        fs::create_dir_all(&y).unwrap();
        let bozuk = y.join("dukkan-2026-01-01.db");
        fs::write(&bozuk, b"bu bir yedek degil").unwrap();
        assert!(geri_yukle(&mut vt, &bozuk.to_string_lossy(), &y).is_err());
        let bos = y.join("dukkan-2026-01-02.db");
        Connection::open(&bos).unwrap().execute_batch("CREATE TABLE x(a)").unwrap();
        assert!(geri_yukle(&mut vt, &bos.to_string_lossy(), &y).is_err());
        assert!(geri_yukle(&mut vt, "/etc/passwd", &y).is_err());
        assert_eq!(adlar(&vt), vec!["Duran"]);
    }

    #[test]
    fn yalniz_otuz_gun_saklanir_baska_dosyaya_dokunulmaz() {
        let k = Klasor::yeni();
        for g in 1..=31 {
            fs::write(k.0.join(format!("dukkan-2026-01-{g:02}.db")), b"").unwrap();
        }
        fs::write(k.0.join("dukkan-tatil.db"), b"").unwrap();
        eskileri_sil(&k.0, gunluk, SAKLA);
        assert!(!k.0.join("dukkan-2026-01-01.db").exists());
        assert!(k.0.join("dukkan-2026-01-02.db").exists());
        assert!(k.0.join("dukkan-tatil.db").exists());
    }

    #[test]
    fn bellege_kopyalanir() {
        let k = Klasor::yeni();
        let vt = ac(&k.0.join("dukkan.db")).unwrap();
        let yerel = kopya_al(&vt, &k.0.join("yedekler"), "dukkan-2026-01-01.db").unwrap();
        usbye(&yerel, &k.0.join("usb"), "dukkan-2026-01-01.db").unwrap();
        denetle(&k.0.join("usb").join(USB_KLASOR).join("dukkan-2026-01-01.db")).unwrap();
    }

    #[test]
    fn takili_bellekler_ayiklanir() {
        let m = "/dev/sda2 / ext4 rw 0 0\n/dev/sdb1 /media/ali/USB\\040DISK vfat rw 0 0\ntmpfs /run/media/x tmpfs rw 0 0\n";
        assert_eq!(bellek_ayikla(m), vec![Bellek { yol: "/media/ali/USB DISK".into(), ad: "USB DISK".into() }]);
    }
}
