// Ürün silme: onay sorar, siler. Ürün formu ve mal girişi penceresi ortak kullanır.
import { miktarYaz } from "../yardimci/bicim.js";
import { tamAd } from "../yardimci/urun.js";
import { bildir, sor } from "../bilesenler/pencere.js";
import { api } from "../veri/api.js";

/** Pencerelerin altındaki silme düğmesi (solda durur, Kaydet'e yanlışlıkla basılmasın). */
export const silDugmesi = { yazi: "Ürünü sil", ikon: "cop", sinif: "btn-sil", deger: "urunu_sil" };

/** Promise<boolean>: silindiyse true. */
export async function urunSilSor(urun) {
  const stok = urun.stok > 0 ? `\n\nStokta ${miktarYaz(urun.stok)} ${urun.birim === "kg" ? "kg" : "adet"} görünüyor.` : "";
  const evet = await sor(`“${tamAd(urun)}” listeden kalkacak.${stok}\n\nGeçmiş satışları ve fiyat geçmişi kaybolmaz.`,
    { baslik: "Ürün silinsin mi?", evet: "Sil", tehlikeli: true });
  if (!evet) return false;
  try {
    await api.urunSil(urun.id);
    return true;
  } catch (e) {
    bildir("Ürün silinemedi: " + e, { hata: true, sure: 6000 });
    return false;
  }
}
