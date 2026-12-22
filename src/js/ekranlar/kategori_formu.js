// Kategori ekleme / düzenleme (yalnızca yönetim modunda).
import { h } from "../yardimci/dom.js";
import { pencereAc, bildir, sor } from "../bilesenler/pencere.js";
import { alan, secim } from "../bilesenler/form.js";
import { klavyeKapat } from "../bilesenler/tuslar.js";
import { api } from "../veri/api.js";

const RENKLER = ["#e37400", "#1a73e8", "#5f6368", "#f9ab00", "#d93025", "#188038",
  "#9334e6", "#12b5cb", "#e52592", "#795548", "#0b8043", "#3949ab"];

/** Dönüş: kaydedilen kategori | "silindi" | null */
export async function kategoriFormu(kategori = null) {
  const ad = alan({ etiket: "Kategori adı", deger: kategori?.ad ?? "", yerTutucu: "Örn. Bakliyat" });
  const renk = secim({
    etiket: "Renk",
    sinif: "renk-secimi",
    secenekler: RENKLER.map((r) => ({ deger: r, yazi: "", renk: r })),
    deger: kategori?.renk ?? RENKLER[Math.floor(Math.random() * RENKLER.length)],
  });
  const butonlar = [];
  if (kategori) butonlar.push({ yazi: "Sil", sinif: "btn-metin tehlike", deger: "sil" });
  butonlar.push({ yazi: "Vazgeç", sinif: "btn-metin", deger: null });
  butonlar.push({
    yazi: "Kaydet", sinif: "btn-dolu",
    tikla: async () => {
      if (!ad.deger()) { ad.hata("Kategorinin adını yazın."); return false; }
      try {
        const k = await api.kategoriKaydet({ id: kategori?.id ?? null, ad: ad.deger(), renk: renk.deger() });
        klavyeKapat();
        return k;
      } catch (e) {
        bildir(String(e), { hata: true });
        return false;
      }
    },
  });
  const acilis = pencereAc({
    baslik: kategori ? "Kategoriyi düzenle" : "Yeni kategori",
    genislik: "30rem",
    icerik: h("div", {}, ad, renk),
    butonlar,
  });
  setTimeout(() => ad.girdi.focus(), 30);
  const sonuc = await acilis;
  klavyeKapat();
  if (sonuc === "sil") {
    if (!(await sor(`“${kategori.ad}” kategorisi silinsin mi?`, { baslik: "Kategoriyi sil", evet: "Sil", tehlikeli: true }))) {
      return null;
    }
    try {
      await api.kategoriSil(kategori.id);
      return "silindi";
    } catch (e) {
      bildir(String(e), { hata: true, sure: 6000 });
      return null;
    }
  }
  return sonuc;
}
