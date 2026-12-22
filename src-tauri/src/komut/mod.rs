//! Arayüzün çağırdığı komutlar. İş kuralları alt modüllerde; burası sadece
//! veritabanını kilitler, yönetim yetkisini denetler ve sonucu döndürür.

pub mod ayarlar;
pub mod katalog;
pub mod musteri;
pub mod satis;
pub mod stok;
pub mod yetki;
#[cfg(test)]
mod sozlesme_testi;

use crate::guncelle;
use crate::terazi::{self, Kayit, Olcum, Port, Terazi, TeraziAyari};
use crate::vt::{ayar_oku, yedek, Sonuc};
use rusqlite::Connection;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::sync::atomic::{AtomicU8, Ordering};
use tauri::{Manager, State};

pub struct Durum {
    pub vt: Mutex<Connection>,
    pub kapi: Mutex<yetki::Kapi>,
    pub terazi: Terazi,
    pub yedekler: PathBuf,
}

impl Durum {
    pub fn yeni(vt: Connection, yedekler: PathBuf) -> Self {
        let d = Durum { vt: Mutex::new(vt), kapi: Mutex::new(yetki::Kapi::default()), terazi: Terazi::yeni(Kayit::yeni(yedekler.with_file_name("terazi.log"))), yedekler };
        d.terazi_baslat();
        d
    }
    /// Kayıtlı terazi ayarı varsa okumayı başlatır, yoksa durdurur.
    fn terazi_baslat(&self) {
        let ayar = self.vt().and_then(|vt| terazi::ayar(&vt)).unwrap_or(None);
        match ayar {
            Some(a) => self.terazi.baslat(a),
            None => self.terazi.durdur(),
        }
    }
    pub fn yedek_al(&self) -> Sonuc<()> {
        yedek::al(&*self.vt()?, &self.yedekler)
    }
    fn vt(&self) -> Sonuc<MutexGuard<'_, Connection>> {
        self.vt.lock().map_err(|_| "Veritabanı kilitlendi, programı yeniden açın.".to_string())
    }
    fn kapi(&self) -> Sonuc<MutexGuard<'_, yetki::Kapi>> {
        self.kapi.lock().map_err(|_| "Yetki kilitlendi, programı yeniden açın.".to_string())
    }
    /// Yönetim modu kapalıysa işlemi reddeder.
    fn yonetim(&self) -> Sonuc<()> {
        if self.kapi()?.acik {
            Ok(())
        } else {
            Err("Bu işlem için yönetim moduna girin.".into())
        }
    }
}

type D<'a> = State<'a, Durum>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Baslangic {
    surum: &'static str,
    dukkan_adi: String,
    pin_var: bool,
    yazar_kasa: bool,
    yedek_uyari: Option<String>,
    kategoriler: Vec<katalog::Kategori>,
    urunler: Vec<katalog::Urun>,
}

#[tauri::command]
pub fn baslangic(d: D) -> Sonuc<Baslangic> {
    let vt = d.vt()?;
    Ok(Baslangic {
        surum: guncelle::SURUM,
        dukkan_adi: ayar_oku(&vt, "dukkan_adi")?.unwrap_or_else(|| "Dükkanım".into()),
        pin_var: yetki::pin_var(&vt)?,
        yazar_kasa: ayarlar::yazar_kasa(&vt)?,
        yedek_uyari: yedek::uyari(&vt)?,
        kategoriler: katalog::kategoriler(&vt)?,
        urunler: katalog::urunler(&vt)?,
    })
}

/* ---------- Satış modu ---------- */

#[tauri::command]
pub fn kategoriler(d: D) -> Sonuc<Vec<katalog::Kategori>> {
    katalog::kategoriler(&*d.vt()?)
}

#[tauri::command]
pub fn urunler(d: D) -> Sonuc<Vec<katalog::Urun>> {
    katalog::urunler(&*d.vt()?)
}

#[tauri::command]
pub fn barkodla(d: D, barkod: String) -> Sonuc<Option<katalog::Urun>> {
    katalog::barkodla(&*d.vt()?, &barkod)
}

#[tauri::command]
pub fn satis_kaydet(d: D, satis: satis::SatisGirdi) -> Sonuc<satis::SatisSonucu> {
    satis::satis_kaydet(&*d.vt()?, satis)
}

#[tauri::command]
pub fn musteriler(d: D) -> Sonuc<Vec<musteri::Musteri>> {
    let acik = d.kapi()?.acik;
    Ok(musteri::musteriler(&*d.vt()?)?.into_iter().map(|m| m.gizle(acik)).collect())
}

/// Satış ekranından yeni müşteri açılabilir; var olanı değiştirmek yönetim ister.
#[tauri::command]
pub fn musteri_kaydet(d: D, musteri: musteri::MusteriGirdi) -> Sonuc<musteri::Musteri> {
    if musteri.id.is_some() {
        d.yonetim()?;
    }
    let acik = d.kapi()?.acik;
    Ok(musteri::musteri_kaydet(&*d.vt()?, musteri)?.gizle(acik))
}

#[tauri::command]
pub fn musteri_hareketleri(d: D, id: String) -> Sonuc<Vec<musteri::CariHareket>> {
    musteri::hareketler(&*d.vt()?, &id)
}

#[tauri::command]
pub fn tahsilat(d: D, musteri_id: String, tutar: i64, aciklama: Option<String>, posa: bool) -> Sonuc<musteri::Musteri> {
    let acik = d.kapi()?.acik;
    Ok(musteri::tahsilat(&*d.vt()?, &musteri_id, tutar, aciklama, posa)?.gizle(acik))
}

/* ---------- Yönetim modu ---------- */

#[tauri::command]
pub fn pin_ilk(d: D, pin: String) -> Sonuc<()> {
    let vt = d.vt()?;
    if yetki::pin_var(&vt)? {
        return Err("PIN zaten belirlenmiş.".into());
    }
    yetki::pin_belirle(&vt, &pin)?;
    d.kapi()?.acik = true;
    Ok(())
}

#[tauri::command]
pub fn pin_dogrula(d: D, pin: String) -> Sonuc<yetki::PinSonucu> {
    let vt = d.vt()?;
    let mut kapi = d.kapi()?;
    yetki::pin_dogrula(&vt, &mut kapi, &pin)
}

#[tauri::command]
pub fn pin_degistir(d: D, pin: String) -> Sonuc<()> {
    d.yonetim()?;
    yetki::pin_belirle(&*d.vt()?, &pin)
}

#[tauri::command]
pub fn yazar_kasa_ayarla(d: D, acik: bool) -> Sonuc<()> {
    d.yonetim()?;
    ayarlar::yazar_kasa_ayarla(&*d.vt()?, acik)
}

#[tauri::command]
pub fn yonetim_kapat(d: D) -> Sonuc<()> {
    d.kapi()?.acik = false;
    Ok(())
}

#[tauri::command]
pub fn urun_kaydet(d: D, urun: katalog::UrunGirdi) -> Sonuc<katalog::Urun> {
    d.yonetim()?;
    katalog::urun_kaydet(&*d.vt()?, urun)
}

#[tauri::command]
pub fn urun_sil(d: D, id: String) -> Sonuc<()> {
    d.yonetim()?;
    katalog::urun_sil(&*d.vt()?, &id)
}

#[tauri::command]
pub fn kategori_kaydet(d: D, kategori: katalog::KategoriGirdi) -> Sonuc<katalog::Kategori> {
    d.yonetim()?;
    katalog::kategori_kaydet(&*d.vt()?, kategori)
}

#[tauri::command]
pub fn kategori_sil(d: D, id: String) -> Sonuc<()> {
    d.yonetim()?;
    katalog::kategori_sil(&*d.vt()?, &id)
}

#[tauri::command]
pub fn fiyat_gecmisi(d: D, id: String) -> Sonuc<Vec<katalog::FiyatKaydi>> {
    d.yonetim()?;
    katalog::fiyat_gecmisi(&*d.vt()?, &id)
}

#[tauri::command]
pub fn mal_girisi(d: D, giris: stok::GirisGirdi) -> Sonuc<stok::GirisSonucu> {
    d.yonetim()?;
    stok::mal_girisi(&*d.vt()?, giris)
}

#[tauri::command]
pub fn musteri_sil(d: D, id: String) -> Sonuc<()> {
    d.yonetim()?;
    musteri::musteri_sil(&*d.vt()?, &id)
}

/* ---------- Terazi ---------- */

#[tauri::command]
pub fn terazi_olcum(d: D) -> Olcum {
    // Terazi başka bir ayarla konuşmaya başladıysa yenisi saklanır.
    if let Some(a) = d.terazi.degisen_ayar() {
        if let Err(e) = d.vt().and_then(|vt| terazi::ayar_kaydet(&vt, &a)) {
            eprintln!("Terazi ayarı saklanamadı: {e}");
        }
    }
    d.terazi.olcum()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeraziDurumu {
    portlar: Vec<Port>,
    ayar: Option<TeraziAyari>,
    ham: Vec<u8>,
    gecmis: Vec<String>,
}

#[tauri::command]
pub fn terazi_durumu(d: D) -> Sonuc<TeraziDurumu> {
    d.yonetim()?;
    let ayar = terazi::ayar(&*d.vt()?)?;
    Ok(TeraziDurumu { portlar: terazi::portlar(), ayar, ham: d.terazi.ham(), gecmis: d.terazi.gecmis() })
}

/// Bulamazsa hata ile birlikte gelen ham veriyi de verir; tanınmayan terazi ondan anlaşılır.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BulSonucu {
    hata: Option<String>,
    ham: Vec<u8>,
}

/// Birkaç saniye sürer; arayüz donmasın diye ayrı iş parçacığında çalışır.
#[tauri::command(async)]
pub fn terazi_bul(d: D, port: String) -> Sonuc<BulSonucu> {
    d.yonetim()?;
    if !terazi::portlar().iter().any(|p| p.yol == port) {
        return Err("Bu giriş artık yok. Kabloyu kontrol edin.".into());
    }
    let sonuc = d.terazi.bul(&port);
    let ham = d.terazi.ham();
    let sonuc = sonuc.and_then(|a| terazi::ayar_kaydet(&*d.vt()?, &a));
    d.terazi_baslat(); // bulunamadıysa eski ayarla devam eder
    Ok(BulSonucu { hata: sonuc.err(), ham })
}

#[tauri::command(async)]
pub fn terazi_kaldir(d: D) -> Sonuc<()> {
    d.yonetim()?;
    terazi::ayar_sil(&*d.vt()?)?;
    d.terazi_baslat();
    Ok(())
}

/* ---------- Yedek ---------- */

#[tauri::command(async)]
pub fn yedek_durumu(d: D) -> Sonuc<yedek::YedekDurumu> {
    d.yonetim()?;
    yedek::durum(&*d.vt()?, &d.yedekler)
}

#[tauri::command(async)]
pub fn yedek_simdi(d: D) -> Sonuc<()> {
    d.yonetim()?;
    d.yedek_al()
}

/// Bellek seçilince hemen ilk yedek alınır.
#[tauri::command(async)]
pub fn yedek_usb_sec(d: D, yol: Option<String>) -> Sonuc<()> {
    d.yonetim()?;
    let al = yol.is_some();
    yedek::usb_sec(&*d.vt()?, yol)?;
    if al { d.yedek_al() } else { Ok(()) }
}

/// Geri yüklenen kayıtlarda PIN farklı olabilir; yönetim kapanır.
#[tauri::command(async)]
pub fn yedekten_don(d: D, yol: String) -> Sonuc<()> {
    d.yonetim()?;
    yedek::geri_yukle(&mut *d.vt()?, &yol, &d.yedekler)?;
    d.kapi()?.acik = false;
    d.terazi_baslat();
    Ok(())
}

/* ---------- Güncelleme ---------- */

/// Bulunan yeni sürüm ve indirme yüzdesi.
#[derive(Default)]
pub struct Guncelleme {
    yeni: Mutex<Option<guncelle::YeniSurum>>,
    yuzde: AtomicU8,
}

#[tauri::command(async)]
pub fn guncelleme_bak(g: State<Guncelleme>) -> Sonuc<Option<guncelle::YeniSurum>> {
    let yeni = guncelle::bak()?;
    *g.yeni.lock().unwrap_or_else(|e| e.into_inner()) = yeni.clone();
    Ok(yeni)
}

#[tauri::command]
pub fn guncelleme_yuzde(g: State<Guncelleme>) -> u8 {
    g.yuzde.load(Ordering::Relaxed)
}

/// Önce yedek alır, sonra yeni sürümü indirip kurar. Program açık kalır; yeni sürüm yeniden açılınca başlar.
#[tauri::command(async)]
pub fn guncelle(app: tauri::AppHandle, d: D, g: State<Guncelleme>) -> Sonuc<()> {
    // Kilit iş bitene kadar tutulur; iki kez basılırsa ikincisi başlamaz.
    let mut yeni = g.yeni.try_lock().map_err(|_| "Güncelleme zaten sürüyor.")?;
    let y = yeni.as_ref().ok_or("Yeni sürüm yok.")?;
    d.yedek_al()?;
    let klasor = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("guncelleme");
    guncelle::indir_kur(y, &klasor, &g.yuzde)?;
    *yeni = None;
    Ok(())
}

#[tauri::command]
pub fn yeniden_baslat(app: tauri::AppHandle) {
    app.request_restart();
}

/// Menüdeki "Programı kapat". Pencere tam ekran olduğu için kapatma düğmesi yok.
#[tauri::command]
pub fn programi_kapat(app: tauri::AppHandle) {
    app.exit(0);
}
