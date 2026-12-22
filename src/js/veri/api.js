// Arayüzün veriye ulaştığı tek kapı.
// Tauri içinde çalışırken Rust tarafındaki komutları (src-tauri/src/komut) çağırır;
// tarayıcıda açılınca bellekteki sahte arka ucu kullanır (tasarım ve deneme için).

import { tarayiciApi } from "./tarayici_api.js";

const tauri = window.__TAURI__?.core;
const cagir = (komut, argumanlar) => tauri.invoke(komut, argumanlar);

const tauriApi = {
  baslangic: () => cagir("baslangic"),
  kategoriler: () => cagir("kategoriler"),
  urunler: () => cagir("urunler"),
  barkodla: (barkod) => cagir("barkodla", { barkod }),
  satisKaydet: (satis) => cagir("satis_kaydet", { satis }),

  pinIlk: (pin) => cagir("pin_ilk", { pin }),
  pinDogrula: (pin) => cagir("pin_dogrula", { pin }),
  pinDegistir: (pin) => cagir("pin_degistir", { pin }),
  yazarKasaAyarla: (acik) => cagir("yazar_kasa_ayarla", { acik }),
  yonetimKapat: () => cagir("yonetim_kapat"),

  urunKaydet: (urun) => cagir("urun_kaydet", { urun }),
  urunSil: (id) => cagir("urun_sil", { id }),
  kategoriKaydet: (kategori) => cagir("kategori_kaydet", { kategori }),
  kategoriSil: (id) => cagir("kategori_sil", { id }),
  fiyatGecmisi: (id) => cagir("fiyat_gecmisi", { id }),
  malGirisi: (giris) => cagir("mal_girisi", { giris }),

  musteriler: () => cagir("musteriler"),
  musteriKaydet: (musteri) => cagir("musteri_kaydet", { musteri }),
  musteriSil: (id) => cagir("musteri_sil", { id }),
  musteriHareketleri: (id) => cagir("musteri_hareketleri", { id }),
  tahsilat: (musteriId, tutar, aciklama, posa) => cagir("tahsilat", { musteriId, tutar, aciklama, posa }),

  programiKapat: () => cagir("programi_kapat"),

  teraziDurumu: () => cagir("terazi_durumu"),
  teraziBul: (port) => cagir("terazi_bul", { port }),
  teraziKaldir: () => cagir("terazi_kaldir"),
  /** Son ölçümü saniyede 4 kez sorar. Cevap alınamazsa terazi bağlı değil sayılır; eski kilo kalmaz. */
  teraziDinle(dinleyici) {
    let dur = false;
    (async () => {
      while (!dur) {
        try {
          dinleyici(await cagir("terazi_olcum"));
        } catch (e) {
          dinleyici({ ayarli: true, bagli: false, agirlik: 0, kararli: false, neden: String(e) });
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    return () => { dur = true; };
  },

  guncellemeBak: () => cagir("guncelleme_bak"),
  guncellemeYuzde: () => cagir("guncelleme_yuzde"),
  guncelle: () => cagir("guncelle"),
  yenidenBaslat: () => cagir("yeniden_baslat"),

  yedekDurumu: () => cagir("yedek_durumu"),
  yedekSimdi: () => cagir("yedek_simdi"),
  yedekUsbSec: (yol) => cagir("yedek_usb_sec", { yol }),
  yedektenDon: (yol) => cagir("yedekten_don", { yol }),
};

export const api = tauri ? tauriApi : tarayiciApi;
export const tarayicidaMi = !tauri;
