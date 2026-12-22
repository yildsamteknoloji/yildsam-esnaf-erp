//! Terazi bağlantısı: ayrı bir iş parçacığı portu okur, arayüz son ölçümü sorar.
//!
//! Güvenlik kuralı: taze ve art arda aynı gelen ölçüm yoksa ağırlık "kararlı" sayılmaz;
//! kısa süre veri gelmezse terazi "bağlı değil" olur. Böylece eski kilo fişe girmez.
//!
//! Ayar bir kez bulununca saklanır. Terazi susarsa kullanıcıdan yeniden aratması istenmez:
//! aynı portta kayıtlı ayar ile öbür hız ve biçimler sırayla denenir, tutan ayar saklanır.

mod coz;
mod kayit;
mod port;

use crate::vt::{ayar_oku, ayar_yaz, Sonuc};
use coz::Okuma;
pub use kayit::Kayit;
pub use port::{portlar, Port};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serialport::SerialPort;
use std::collections::VecDeque;
use std::io::ErrorKind;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{sleep, JoinHandle};
use std::time::{Duration, Instant};

pub const ANAHTAR: &str = "terazi";
/// Bu kadar süre yeni ölçüm gelmezse terazi bağlı sayılmaz.
const TAZELIK: Duration = Duration::from_millis(1200);
/// Terazi "sabit" demiyorsa ağırlığın bu kadar süre değişmemesi beklenir.
const OTURMA: Duration = Duration::from_millis(900);
const SORGU_ARASI: Duration = Duration::from_millis(200);
const YENIDEN_DENE: Duration = Duration::from_secs(2);
/// Kayıtlı ayarla bu kadar süre ölçüm gelmezse başka bir hız ya da biçim kısaca denenir.
const SESSIZLIK: Duration = Duration::from_secs(4);
const HAM_BOY: usize = 160;
const HIZLAR: &[u32] = &[9600, 4800, 2400, 19200];

const ENQ: u8 = 0x05;
const ACK: u8 = 0x06;
const DC1: u8 = 0x11;

/// Terazi kendiliğinden mi gönderiyor, bizim mi sormamız gerekiyor?
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Sorgu {
    /// Terazi sürekli gönderir, sadece dinlenir.
    Dinle,
    /// ENQ, ACK, DC1 (CAS yazar kasa biçimi).
    Enq,
    /// "W" + CR.
    W,
    /// "W" + CR, çift eşlikli 7 bit cihaz için.
    W7,
}
const SORGULAR: &[Sorgu] = &[Sorgu::Dinle, Sorgu::Enq, Sorgu::W, Sorgu::W7];

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TeraziAyari {
    pub port: String,
    pub hiz: u32,
    pub sorgu: Sorgu,
}

impl TeraziAyari {
    fn ozet(&self) -> String {
        format!("{} {} {:?}", self.port, self.hiz, self.sorgu)
    }
}

/// Arayüze giden ölçüm.
#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Olcum {
    /// Terazi bir kez bulunmuş mu? Bulunduysa susması geçicidir.
    pub ayarli: bool,
    pub bagli: bool,
    /// kg
    pub agirlik: f64,
    pub kararli: bool,
    /// Bağlı değilse ya da aşırı yük varsa sebebi.
    pub neden: Option<String>,
}

#[derive(Default)]
struct Son {
    gram: i64,
    /// Terazinin kendi kararlılık bilgisi.
    cihaz: Option<bool>,
    /// Aynı ağırlığın ilk görüldüğü an ve kaç kez görüldüğü.
    ayni_beri: Option<Instant>,
    ayni: u32,
    zaman: Option<Instant>,
    asiri: bool,
    hata: Option<String>,
    ham: VecDeque<u8>,
}

impl Son {
    fn isle(&mut self, o: Okuma, simdi: Instant) {
        self.zaman = Some(simdi);
        match o {
            Okuma::AsiriYuk => {
                self.asiri = true;
                self.ayni = 0;
            }
            Okuma::Agirlik { gram, kararli } => {
                if gram != self.gram || self.ayni == 0 || kararli == Some(false) {
                    self.ayni = 0;
                    self.ayni_beri = Some(simdi);
                }
                self.asiri = false;
                self.gram = gram;
                self.cihaz = kararli;
                self.ayni += 1;
            }
        }
    }

    fn olcum(&self, simdi: Instant) -> Olcum {
        let yok = |neden: &str| Olcum { ayarli: true, bagli: false, agirlik: 0.0, kararli: false, neden: Some(neden.into()) };
        if let Some(h) = &self.hata {
            return yok(h);
        }
        if !self.zaman.is_some_and(|z| simdi.duration_since(z) <= TAZELIK) {
            return yok(if self.ham.is_empty() { "Teraziden veri gelmiyor." } else { "Teraziden gelen veri okunamıyor." });
        }
        if self.asiri {
            return Olcum { ayarli: true, bagli: true, agirlik: 0.0, kararli: false, neden: Some("Aşırı yük".into()) };
        }
        let kararli = match self.cihaz {
            Some(k) => k && self.ayni >= 2,
            None => self.ayni >= 3 && self.ayni_beri.is_some_and(|z| simdi.duration_since(z) >= OTURMA),
        };
        Olcum { ayarli: true, bagli: true, agirlik: self.gram as f64 / 1000.0, kararli, neden: None }
    }
}

struct Is {
    dur: Arc<AtomicBool>,
    parca: JoinHandle<()>,
}

#[derive(Default)]
pub struct Terazi {
    son: Arc<Mutex<Son>>,
    is: Mutex<Option<Is>>,
    /// Okurken bulunan ve henüz veritabanına yazılmamış ayar.
    degisen: Arc<Mutex<Option<TeraziAyari>>>,
    kayit: Arc<Kayit>,
}

impl Terazi {
    pub fn yeni(kayit: Kayit) -> Self {
        Terazi { kayit: Arc::new(kayit), ..Default::default() }
    }

    /// Kendiliğinden bulunan yeni ayar; bir kez döner, çağıran saklar.
    pub fn degisen_ayar(&self) -> Option<TeraziAyari> {
        self.degisen.lock().unwrap_or_else(|e| e.into_inner()).take()
    }

    /// Bağlantı geçmişinin son satırları (sorun olursa fotoğrafı çekilir).
    pub fn gecmis(&self) -> Vec<String> {
        self.kayit.son_satirlar()
    }

    pub fn olcum(&self) -> Olcum {
        let son = self.son.lock().unwrap_or_else(|e| e.into_inner());
        if son.hata.is_none() && self.is.lock().unwrap_or_else(|e| e.into_inner()).is_none() {
            return Olcum { ayarli: false, bagli: false, agirlik: 0.0, kararli: false, neden: Some("Terazi ayarlanmadı.".into()) };
        }
        son.olcum(Instant::now())
    }

    /// Deneme ekranı için teraziden gelen son baytlar.
    pub fn ham(&self) -> Vec<u8> {
        self.son.lock().unwrap_or_else(|e| e.into_inner()).ham.iter().copied().collect()
    }

    /// Okumayı durdurur ve portun kapanmasını bekler.
    pub fn durdur(&self) {
        let is = self.is.lock().unwrap_or_else(|e| e.into_inner()).take();
        if let Some(is) = is {
            is.dur.store(true, Ordering::Relaxed);
            let _ = is.parca.join();
        }
        self.degisen_ayar();
        *self.son.lock().unwrap_or_else(|e| e.into_inner()) = Son::default();
    }

    pub fn baslat(&self, ayar: TeraziAyari) {
        self.durdur();
        let dur = Arc::new(AtomicBool::new(false));
        let o = Okuyucu { son: self.son.clone(), dur: dur.clone(), degisen: self.degisen.clone(), kayit: self.kayit.clone() };
        let parca = std::thread::spawn(move || o.calis(ayar));
        *self.is.lock().unwrap_or_else(|e| e.into_inner()) = Some(Is { dur, parca });
    }

    /// Seçilen portta hız ve biçimi dener; ilk anlaşılan ölçümde durur. Sadece verilen porta dokunur.
    pub fn bul(&self, yol: &str) -> Sonuc<TeraziAyari> {
        self.durdur();
        let mut veri_geldi = false;
        for &hiz in HIZLAR {
            let mut p = ac(yol, hiz)?;
            for &sorgu in SORGULAR {
                let bulundu = dene(&mut *p, sorgu, |gelen| {
                    veri_geldi |= !gelen.is_empty();
                    self.ham_ekle(gelen);
                    true
                })
                .map_err(port_hatasi)?;
                if bulundu {
                    let a = TeraziAyari { port: yol.into(), hiz, sorgu };
                    self.kayit.yaz(&format!("bulundu: {}", a.ozet()));
                    return Ok(a);
                }
            }
        }
        self.kayit.yaz(&format!("{yol}: bulunamadı{}", if veri_geldi { ", veri var ama okunamadı" } else { ", ses yok" }));
        Err(if veri_geldi {
            "Teraziden gelen veri okunamadı. Alttaki yazının fotoğrafını çekin.".into()
        } else {
            "Terazi yanıt vermiyor. Terazinin açık, kablonun takılı olduğunu kontrol edin.".into()
        })
    }

    fn ham_ekle(&self, gelen: &[u8]) {
        ham_ekle(&mut self.son.lock().unwrap_or_else(|e| e.into_inner()).ham, gelen);
    }
}

fn ham_ekle(ham: &mut VecDeque<u8>, gelen: &[u8]) {
    ham.extend(gelen);
    while ham.len() > HAM_BOY {
        ham.pop_front();
    }
}

/* ---------- Port ---------- */

fn ac(yol: &str, hiz: u32) -> Sonuc<Box<dyn SerialPort>> {
    // 7E1 cihaz da 8N1 ile okunur: ikisinde de bir karakter 10 bittir, 8. bit eşliktir ve atılır.
    let mut p = serialport::new(yol, hiz).timeout(Duration::from_millis(60)).open().map_err(|e| {
        if e.kind() == serialport::ErrorKind::Io(ErrorKind::PermissionDenied) || e.description.contains("ermission") {
            "Bu girişi açma izni yok.".to_string()
        } else if e.description.contains("busy") || e.description.contains("exclusive lock") {
            "Bu girişi başka bir program kullanıyor.".to_string()
        } else {
            "Terazi kablosu bulunamadı.".to_string()
        }
    })?;
    // Bazı dönüştürücüler gücünü bu hatlardan alır; desteklenmiyorsa sorun değil.
    let _ = p.write_data_terminal_ready(true);
    let _ = p.write_request_to_send(true);
    Ok(p)
}

fn port_hatasi(_: std::io::Error) -> String {
    "Terazi kablosu çıktı.".into()
}

/// Zaman aşımı hata sayılmaz, boş döner.
fn al(p: &mut dyn SerialPort) -> std::io::Result<Vec<u8>> {
    let mut b = [0u8; 64];
    match p.read(&mut b) {
        Ok(0) => Err(ErrorKind::UnexpectedEof.into()),
        Ok(n) => Ok(b[..n].to_vec()),
        Err(e) if matches!(e.kind(), ErrorKind::TimedOut | ErrorKind::Interrupted | ErrorKind::WouldBlock) => Ok(Vec::new()),
        Err(e) => Err(e),
    }
}

/// Bir okuma turu: gerekiyorsa sorar, gelen baytları döner.
fn tur(p: &mut dyn SerialPort, sorgu: Sorgu) -> std::io::Result<Vec<u8>> {
    let mut gelen = Vec::new();
    match sorgu {
        Sorgu::Dinle => return al(p),
        Sorgu::Enq => {
            p.write_all(&[ENQ])?;
            let son = Instant::now() + Duration::from_millis(180);
            while Instant::now() < son && !gelen.iter().any(|b| b & 0x7F == ACK) {
                gelen.extend(al(p)?);
            }
            if !gelen.iter().any(|b| b & 0x7F == ACK) {
                return Ok(gelen);
            }
            p.write_all(&[DC1])?;
        }
        Sorgu::W => p.write_all(&[0x57, 0x0D])?,
        Sorgu::W7 => p.write_all(&[0xD7, 0x8D])?,
    }
    // Cevap: veri gelip hat susana kadar, en fazla 300 ms.
    let son = Instant::now() + Duration::from_millis(300);
    let mut geldi = false;
    while Instant::now() < son {
        let x = al(p)?;
        if x.is_empty() && geldi {
            break;
        }
        geldi |= !x.is_empty();
        gelen.extend(x);
    }
    Ok(gelen)
}

/// Bir hız ve biçimi kısaca dener. Yanlış hızda rastgele bir kez anlamlı görünebilir; iki ölçüm isteriz.
/// gelince her turda gelen baytları alır, false dönerse deneme bırakılır.
fn dene(p: &mut dyn SerialPort, sorgu: Sorgu, mut gelince: impl FnMut(&[u8]) -> bool) -> std::io::Result<bool> {
    let mut tampon = Vec::new();
    let mut anlasilan = 0;
    let bitis = Instant::now() + if sorgu == Sorgu::Dinle { Duration::from_millis(1200) } else { Duration::from_millis(600) };
    while Instant::now() < bitis {
        let gelen = tur(p, sorgu)?;
        if !gelince(&gelen) {
            return Ok(false);
        }
        tampon.extend(gelen.iter().map(|b| b & 0x7F));
        while coz::sonraki(&mut tampon).is_some() {
            anlasilan += 1;
        }
        if anlasilan >= 2 {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Terazi susunca denenecek öbür ayarlar; aynı hızdakiler önce.
fn oburleri(a: &TeraziAyari) -> Vec<TeraziAyari> {
    let hizlar = std::iter::once(a.hiz).chain(HIZLAR.iter().copied().filter(|&h| h != a.hiz));
    hizlar
        .flat_map(|hiz| SORGULAR.iter().map(move |&sorgu| TeraziAyari { port: a.port.clone(), hiz, sorgu }))
        .filter(|x| x != a)
        .collect()
}

/// Arka planda çalışan okuma işi.
struct Okuyucu {
    son: Arc<Mutex<Son>>,
    dur: Arc<AtomicBool>,
    degisen: Arc<Mutex<Option<TeraziAyari>>>,
    kayit: Arc<Kayit>,
}

/// Okuma neden bitti?
enum Bitis {
    Durduruldu,
    Koptu(String),
    Sustu,
}

impl Okuyucu {
    fn kilit(&self) -> std::sync::MutexGuard<'_, Son> {
        self.son.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn durdu(&self) -> bool {
        self.dur.load(Ordering::Relaxed)
    }

    fn bekle(&self, sure: Duration) {
        let bitis = Instant::now() + sure;
        while Instant::now() < bitis && !self.durdu() {
            sleep(Duration::from_millis(50).min(bitis.saturating_duration_since(Instant::now())));
        }
    }

    fn calis(&self, mut ayar: TeraziAyari) {
        self.kayit.yaz(&format!("okuma başladı: {}", ayar.ozet()));
        let mut sira = 0;
        while !self.durdu() {
            match self.oku(&ayar) {
                Bitis::Durduruldu => return,
                Bitis::Koptu(neden) => {
                    self.kayit.yaz(&neden);
                    self.kilit().hata = Some(neden);
                    self.bekle(YENIDEN_DENE);
                }
                Bitis::Sustu => {
                    let adaylar = oburleri(&ayar);
                    let aday = &adaylar[sira % adaylar.len()];
                    sira += 1;
                    if self.aday_dene(aday) {
                        ayar = aday.clone();
                        sira = 0;
                        self.kayit.yaz(&format!("yeni ayar: {}", ayar.ozet()));
                        *self.degisen.lock().unwrap_or_else(|e| e.into_inner()) = Some(ayar.clone());
                    }
                }
            }
        }
    }

    fn aday_dene(&self, a: &TeraziAyari) -> bool {
        ac(&a.port, a.hiz)
            .ok()
            .and_then(|mut p| dene(&mut *p, a.sorgu, |_| !self.durdu()).ok())
            .unwrap_or(false)
    }

    /// Portu açıp terazi susana, kablo çıkana ya da durdurulana kadar okur.
    fn oku(&self, ayar: &TeraziAyari) -> Bitis {
        let mut p = match ac(&ayar.port, ayar.hiz) {
            Ok(p) => p,
            Err(e) => return Bitis::Koptu(e),
        };
        self.kilit().hata = None;
        let mut tampon = Vec::new();
        let mut son_olcum = Instant::now();
        let mut geliyor = false;
        while !self.durdu() {
            let gelen = match tur(&mut *p, ayar.sorgu) {
                Ok(g) => g,
                Err(e) => return Bitis::Koptu(port_hatasi(e)),
            };
            tampon.extend(gelen.iter().map(|b| b & 0x7F));
            {
                let mut s = self.kilit();
                ham_ekle(&mut s.ham, &gelen);
                while let Some(o) = coz::sonraki(&mut tampon) {
                    son_olcum = Instant::now();
                    s.isle(o, son_olcum);
                    if !geliyor {
                        geliyor = true;
                        self.kayit.yaz(&format!("ölçüm geliyor: {o:?}"));
                    }
                }
            }
            if son_olcum.elapsed() >= SESSIZLIK {
                self.kayit.sustu(&self.kilit().ham);
                return Bitis::Sustu;
            }
            if ayar.sorgu != Sorgu::Dinle {
                self.bekle(SORGU_ARASI);
            }
        }
        Bitis::Durduruldu
    }
}

/* ---------- Ayar ---------- */

pub fn ayar(vt: &Connection) -> Sonuc<Option<TeraziAyari>> {
    Ok(ayar_oku(vt, ANAHTAR)?.and_then(|s| serde_json::from_str(&s).ok()))
}

pub fn ayar_kaydet(vt: &Connection, a: &TeraziAyari) -> Sonuc<()> {
    ayar_yaz(vt, ANAHTAR, &serde_json::to_string(a).map_err(|e| e.to_string())?)
}

pub fn ayar_sil(vt: &Connection) -> Sonuc<()> {
    vt.execute("DELETE FROM ayar WHERE anahtar = ?", [ANAHTAR]).map(|_| ()).map_err(crate::vt::h)
}

#[cfg(test)]
mod testler;
