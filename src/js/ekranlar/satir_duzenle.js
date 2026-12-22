// Fişteki bir satırın miktarını / fiyatını değiştirme.
import { h } from "../yardimci/dom.js";
import { paraDuz, paraOku, miktarYaz, miktarOku } from "../yardimci/bicim.js";
import { pencereAc } from "../bilesenler/pencere.js";
import { sayiTuslari } from "../bilesenler/tuslar.js";
import { sepet } from "../durum/sepet.js";

export async function satirDuzenle(satir) {
  const tartili = satir.birim === "kg";
  const miktar = h("input.sayi", { inputmode: "none", value: miktarYaz(satir.miktar) });
  const fiyat = h("input.sayi", { inputmode: "none", value: paraDuz(satir.fiyat) });
  let hedef = miktar;

  const alan = (etiket, girdi, birim) => {
    const el = h("div.alan", { onPointerdown: () => { hedef = girdi; setTimeout(() => girdi.select(), 0); } },
      h("label", {}, etiket), girdi, h("span.birim", {}, birim));
    girdi.addEventListener("focus", () => { hedef = girdi; });
    return el;
  };

  const icerik = h("div", {},
    alan("Miktar", miktar, tartili ? "kg" : "adet"),
    alan("Fiyat", fiyat, "₺"),
    h("p", { style: { margin: "0 0 .6rem", color: "var(--metin-3)", fontSize: ".85rem" } },
      "Fiyat değişikliği sadece bu fiş içindir."),
    sayiTuslari(() => hedef));

  const acilis = pencereAc({
    baslik: satir.ad,
    genislik: "28rem",
    icerik,
    butonlar: [
      { yazi: "Fişten çıkar", sinif: "btn-metin tehlike", deger: "sil" },
      { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
      {
        yazi: "Kaydet", sinif: "btn-dolu",
        tikla: () => {
          const m = miktarOku(miktar.value);
          const f = paraOku(fiyat.value);
          if (m === null || f === null || m < 0 || f < 0) return false;
          return { miktar: m, fiyat: f };
        },
      },
    ],
  });
  setTimeout(() => miktar.select(), 30);
  const sonuc = await acilis;

  if (sonuc === "sil") sepet.sil(satir.anahtar);
  else if (sonuc) sepet.guncelle(satir.anahtar, sonuc);
}
