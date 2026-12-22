// Yıldsam Esnaf ERP: programın giriş noktası.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod guncelle;
mod komut;
mod terazi;
mod vt;

use std::time::Duration;
use tauri::Manager;

fn main() {
    // Güncellemeyi kuran yetkili süreç: pencere açmadan işini yapıp çıkar.
    let arg: Vec<String> = std::env::args().skip(1).collect();
    if arg.first().is_some_and(|a| a == guncelle::KUR) {
        std::process::exit(guncelle::kur_komutu(&arg[1..]));
    }
    tauri::Builder::default()
        .setup(|app| {
            let klasor = app.path().app_data_dir()?;
            std::fs::create_dir_all(&klasor)?;
            let yol = klasor.join("dukkan.db");
            let baglanti = vt::ac(&yol)?;
            if cfg!(debug_assertions) {
                vt::ornek::gerekirse_doldur(&baglanti)?;
            }
            app.manage(komut::Guncelleme::default());
            app.manage(komut::Durum::yeni(baglanti, vt::yedek_klasoru(&yol)));
            saatlik_yedek(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            komut::baslangic,
            komut::kategoriler,
            komut::urunler,
            komut::barkodla,
            komut::satis_kaydet,
            komut::musteriler,
            komut::musteri_kaydet,
            komut::musteri_hareketleri,
            komut::tahsilat,
            komut::pin_ilk,
            komut::pin_dogrula,
            komut::pin_degistir,
            komut::yazar_kasa_ayarla,
            komut::yonetim_kapat,
            komut::urun_kaydet,
            komut::urun_sil,
            komut::kategori_kaydet,
            komut::kategori_sil,
            komut::fiyat_gecmisi,
            komut::mal_girisi,
            komut::musteri_sil,
            komut::terazi_olcum,
            komut::terazi_durumu,
            komut::terazi_bul,
            komut::terazi_kaldir,
            komut::yedek_durumu,
            komut::yedek_simdi,
            komut::yedek_usb_sec,
            komut::yedekten_don,
            komut::guncelleme_bak,
            komut::guncelleme_yuzde,
            komut::guncelle,
            komut::yeniden_baslat,
            komut::programi_kapat,
        ])
        .build(tauri::generate_context!())
        .expect("Program başlatılamadı")
        .run(|app, olay| {
            // Hangi yoldan kapanırsa kapansın son yedek alınır.
            if let tauri::RunEvent::Exit = olay {
                yedekle(app);
            }
        });
}

fn yedekle(app: &tauri::AppHandle) {
    if let Err(e) = app.state::<komut::Durum>().yedek_al() {
        eprintln!("Yedek alınamadı: {e}");
    }
}

/// Açılıştan biraz sonra ve her saat yedek alır.
fn saatlik_yedek(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(20));
        loop {
            yedekle(&app);
            std::thread::sleep(Duration::from_secs(60 * 60));
        }
    });
}
