// Pencere (modal) ve bildirim (snackbar).
import { h } from "../yardimci/dom.js";
import { ikonEl } from "./ikonlar.js";

/**
 * pencereAc({ baslik, icerik, butonlar, genislik })
 * butonlar: [{ yazi, ikon, sinif, deger, tikla }]  -- tikla false döndürürse pencere kapanmaz.
 * Promise döner: kapanınca seçilen değer (vazgeçilirse null).
 */
export function pencereAc({ baslik, icerik, butonlar = [], genislik = "34rem", kapatTusu = true }) {
  return new Promise((coz) => {
    let bitti = false;
    const kapat = (deger = null) => {
      if (bitti) return;
      bitti = true;
      document.removeEventListener("keydown", tus, true);
      perde.remove();
      coz(deger);
    };
    const tus = (e) => {
      // Üst üste pencere varsa Escape sadece en üsttekini kapatır.
      if (e.key === "Escape" && perde === [...document.querySelectorAll(".perde")].pop()) {
        e.stopImmediatePropagation();
        kapat(null);
      }
    };

    const alt = butonlar.length
      ? h("div.pencere-alt", {}, butonlar.map((b) =>
        h("button.btn." + (b.sinif || "btn-metin"), {
          onClick: async () => {
            if (b.tikla) {
              const sonuc = await b.tikla();
              if (sonuc === false) return;
              kapat(sonuc === undefined ? b.deger : sonuc);
            } else {
              kapat(b.deger);
            }
          },
        }, b.ikon ? ikonEl(b.ikon, "ikon-k") : null, b.yazi)))
      : null;

    const pencere = h("div.pencere", { style: { width: genislik } },
      h("div.pencere-baslik", {},
        h("h2", {}, baslik),
        kapatTusu ? h("button.ikon-btn", { onClick: () => kapat(null), "aria-label": "Kapat" }, ikonEl("kapat")) : null),
      h("div.pencere-icerik", {}, icerik),
      alt);

    const perde = h("div.perde", {
      onPointerdown: (e) => { if (e.target === perde) kapat(null); },
    }, pencere);

    document.addEventListener("keydown", tus, true);
    document.body.append(perde);
    pencere.kapat = kapat;
    pencere.querySelector("input")?.focus();
  });
}

let bildirimZamanlayici = null;

export function bildir(metin, { hata = false, sure = 3500 } = {}) {
  document.querySelector(".bildirim")?.remove();
  clearTimeout(bildirimZamanlayici);
  const el = h("div.bildirim" + (hata ? ".hata" : ""), {}, metin);
  document.body.append(el);
  bildirimZamanlayici = setTimeout(() => el.remove(), sure);
}

/** Evet/hayır sorusu. Promise<boolean> */
export async function sor(metin, { evet = "Evet", hayir = "Vazgeç", baslik = "Emin misiniz?", tehlikeli = false } = {}) {
  const sonuc = await pencereAc({
    baslik,
    genislik: "28rem",
    icerik: h("p", { style: { margin: "0", color: "var(--metin-2)", lineHeight: "1.5", whiteSpace: "pre-line" } }, metin),
    butonlar: [
      hayir ? { yazi: hayir, sinif: "btn-metin", deger: false } : null,
      { yazi: evet, sinif: tehlikeli ? "btn-kirmizi" : "btn-dolu", deger: true },
    ].filter(Boolean),
  });
  return sonuc === true;
}
