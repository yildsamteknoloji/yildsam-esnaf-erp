//! Sahte teraziyle (sanal seri port) uçtan uca denemeler.
use super::coz::kasa_paketi;
use super::*;
use serialport::TTYPort;
use std::io::{Read, Write};

/// Sanal kablo: (terazi ucu, programın açacağı yol)
fn kablo() -> (TTYPort, String) {
    let (terazi, uc) = TTYPort::pair().unwrap();
    let yol = uc.name().unwrap();
    (terazi, yol)
}

fn bekle_ki(sn: f32, f: impl Fn() -> bool) -> bool {
    let bitis = Instant::now() + Duration::from_secs_f32(sn);
    while Instant::now() < bitis {
        if f() {
            return true;
        }
        sleep(Duration::from_millis(20));
    }
    f()
}

/// ENQ/DC1 konuşan sahte terazi.
fn sorgulu(mut t: TTYPort, agirlik: Arc<Mutex<Option<String>>>) {
    t.set_timeout(Duration::from_millis(100)).unwrap();
    std::thread::spawn(move || loop {
        let mut b = [0u8; 1];
        match t.read(&mut b) {
            Ok(1) => {
                let Some(a) = agirlik.lock().unwrap().clone() else { continue };
                match b[0] {
                    ENQ => t.write_all(&[ACK]).unwrap(),
                    DC1 => t.write_all(&kasa_paketi(b'S', b' ', &a)).unwrap(),
                    _ => {}
                }
            }
            // Program portu kapatıp açarken sanal kablo hata verir; gerçek terazi gibi beklenir.
            _ => sleep(Duration::from_millis(5)),
        }
    });
}

#[test]
fn sorgulu_terazi_bulunur_okunur_susunca_kopar() {
    let (ucu, yol) = kablo();
    let agirlik = Arc::new(Mutex::new(Some("00.535".to_string())));
    sorgulu(ucu, agirlik.clone());

    let t = Terazi::default();
    assert!(!t.olcum().bagli);
    let a = t.bul(&yol).unwrap();
    assert_eq!(a.sorgu, Sorgu::Enq);
    t.baslat(a);
    assert!(bekle_ki(3.0, || t.olcum() == Olcum { ayarli: true, bagli: true, agirlik: 0.535, kararli: true, neden: None }));
    *agirlik.lock().unwrap() = Some("01.250".into());
    assert!(bekle_ki(3.0, || t.olcum().agirlik == 1.25 && t.olcum().kararli));
    // Terazi sustu: eski kilo ekranda kalmamalı.
    *agirlik.lock().unwrap() = None;
    assert!(bekle_ki(3.0, || !t.olcum().bagli && t.olcum().agirlik == 0.0));
    t.durdur();
}

/// Kayıtlı ayar tutmasa da kullanıcı yeniden aratmadan terazi bulunur ve yeni ayar saklanmaya sunulur.
#[test]
fn susan_terazi_kendiliginden_bulunur() {
    let (ucu, yol) = kablo();
    sorgulu(ucu, Arc::new(Mutex::new(Some("00.535".to_string()))));
    let kayit = std::env::temp_dir().join(format!("dukkan-terazi-{}.log", crate::vt::yeni_id()));
    let t = Terazi::yeni(Kayit::yeni(kayit.clone()));
    t.baslat(TeraziAyari { port: yol, hiz: 9600, sorgu: Sorgu::W });
    assert!(bekle_ki(1.0, || t.olcum().ayarli && !t.olcum().bagli));
    assert!(bekle_ki(25.0, || t.olcum().agirlik == 0.535 && t.olcum().kararli));
    assert_eq!(t.degisen_ayar().unwrap().sorgu, Sorgu::Enq);
    assert_eq!(t.degisen_ayar(), None);
    t.durdur();
    let gecmis = Kayit::yeni(kayit.clone()).son_satirlar().join("\n");
    assert!(gecmis.contains("okuma başladı") && gecmis.contains("sustu") && gecmis.contains("yeni ayar"), "{gecmis}");
    std::fs::remove_file(kayit).unwrap();
}

/// Boşken cevap vermeyen terazi, ürün konunca aynı ayarla okunmaya devam eder.
#[test]
fn bosken_susan_terazide_ayar_degismez() {
    let (ucu, yol) = kablo();
    let agirlik = Arc::new(Mutex::new(None));
    sorgulu(ucu, agirlik.clone());
    let t = Terazi::default();
    t.baslat(TeraziAyari { port: yol, hiz: 9600, sorgu: Sorgu::Enq });
    sleep(Duration::from_secs(7));
    assert!(!t.olcum().bagli);
    *agirlik.lock().unwrap() = Some("01.250".into());
    assert!(bekle_ki(4.0, || t.olcum().agirlik == 1.25 && t.olcum().kararli));
    assert_eq!(t.degisen_ayar(), None);
    t.durdur();
}

#[test]
fn surekli_gonderen_terazi_bulunur() {
    let (mut ucu, yol) = kablo();
    let dur = Arc::new(AtomicBool::new(false));
    let d = dur.clone();
    let is = std::thread::spawn(move || {
        while !d.load(Ordering::Relaxed) {
            let _ = ucu.write_all(b"ST,GS,0\xC4,   2.580 kg\r\n");
            sleep(Duration::from_millis(100));
        }
    });
    let t = Terazi::default();
    let a = t.bul(&yol).unwrap();
    assert_eq!(a.sorgu, Sorgu::Dinle);
    t.baslat(a);
    assert!(bekle_ki(3.0, || t.olcum().agirlik == 2.58 && t.olcum().kararli));
    assert!(!t.ham().is_empty());
    dur.store(true, Ordering::Relaxed);
    is.join().unwrap();
    t.durdur();
}

#[test]
fn kablo_yoksa_sebebi_soylenir() {
    let t = Terazi::default();
    assert!(t.bul("/dev/olmayan-port").is_err());
    t.baslat(TeraziAyari { port: "/dev/olmayan-port".into(), hiz: 9600, sorgu: Sorgu::Enq });
    assert!(bekle_ki(2.0, || t.olcum().neden.as_deref() == Some("Terazi kablosu bulunamadı.")));
    t.durdur();
}

#[test]
fn oturmayan_agirlik_kararli_sayilmaz() {
    let bas = Instant::now();
    let an = |ms: u64| bas + Duration::from_millis(ms);
    let ag = |gram, kararli| Okuma::Agirlik { gram, kararli };
    // Terazi "sabit" dese de tek okuma yetmez.
    let mut s = Son::default();
    s.isle(ag(535, Some(true)), an(0));
    assert!(!s.olcum(an(1)).kararli);
    s.isle(ag(535, Some(true)), an(200));
    assert!(s.olcum(an(201)).kararli);
    s.isle(ag(540, Some(true)), an(400));
    assert!(!s.olcum(an(401)).kararli);
    // Bilgi vermeyen terazide süre beklenir.
    let mut s = Son::default();
    for i in 0..4 {
        s.isle(ag(535, None), an(i * 200));
    }
    assert!(!s.olcum(an(601)).kararli);
    s.isle(ag(535, None), an(1000));
    assert!(s.olcum(an(1001)).kararli);
    // Bayat ölçüm bağlı sayılmaz; aşırı yükte kilo verilmez.
    assert!(!s.olcum(an(3000)).bagli);
    s.isle(Okuma::AsiriYuk, an(3100));
    assert!(!s.olcum(an(3101)).kararli);
    assert_eq!(s.olcum(an(3101)).agirlik, 0.0);
}

#[test]
fn ayar_saklanir() {
    let vt = crate::vt::bellekte();
    assert_eq!(ayar(&vt).unwrap(), None);
    let a = TeraziAyari { port: "/dev/ttyS0".into(), hiz: 9600, sorgu: Sorgu::Enq };
    ayar_kaydet(&vt, &a).unwrap();
    assert_eq!(ayar(&vt).unwrap(), Some(a));
}
