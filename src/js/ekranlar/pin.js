// Yönetim PIN'i: giriş, ilk belirleme ve değiştirme.
// Rakamlar ekrandaki tuşlarla, fareyle ya da fiziksel klavyeyle girilebilir.
import { h } from "../yardimci/dom.js";
import { basiliTut } from "../yardimci/dokunma.js";
import { pencereAc } from "../bilesenler/pencere.js";
import { ikonEl } from "../bilesenler/ikonlar.js";
import { api } from "../veri/api.js";

/**
 * 4 haneli PIN alan pencere. kontrol(pin) -> { tamam, mesaj } döner;
 * tamam olana kadar pencere açık kalır. Vazgeçilirse null.
 */
function pinPenceresi({ baslik, aciklama, kontrol }) {
  let pin = "";
  let mesgul = false;
  const noktalar = h("div.pin-noktalar", {}, [0, 1, 2, 3].map(() => h("span")));
  const aciklamaEl = h("p.pin-aciklama", {}, aciklama);
  const mesaj = h("p.pin-mesaj");

  const ciz = () => [...noktalar.children].forEach((n, i) => n.classList.toggle("dolu", i < pin.length));
  const ekle = async (r) => {
    if (mesgul || pin.length >= 4) return;
    pin += r;
    mesaj.textContent = "";
    ciz();
    if (pin.length === 4) {
      mesgul = true;
      const sonuc = await kontrol(pin);
      mesgul = false;
      if (sonuc.tamam) { pencere.kapat(pin); return; }
      if (sonuc.aciklama) aciklamaEl.textContent = sonuc.aciklama;
      mesaj.textContent = sonuc.mesaj || "";
      mesaj.classList.toggle("hata", !sonuc.bilgi);
      if (!sonuc.bilgi) {
        noktalar.classList.remove("salla");
        void noktalar.offsetWidth;
        noktalar.classList.add("salla");
      }
      pin = "";
      setTimeout(ciz, sonuc.bilgi ? 0 : 250);
    }
  };
  const sil = () => { pin = pin.slice(0, -1); ciz(); };

  const tus = (r) => h("button", { type: "button", onClick: () => ekle(r) }, r);
  const tuslar = h("div.pin-tuslar", {},
    ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(tus),
    h("span"),
    tus("0"),
    h("button.sil", { type: "button", onClick: sil, "aria-label": "Sil" }, ikonEl("geri_sil")));

  const klavyeden = (e) => {
    if (/^\d$/.test(e.key)) { e.preventDefault(); ekle(e.key); }
    else if (e.key === "Backspace") { e.preventDefault(); sil(); }
  };
  document.addEventListener("keydown", klavyeden, true);

  const acilis = pencereAc({
    baslik,
    genislik: "24rem",
    icerik: h("div.pin-ekrani", {}, h("div.pin-kilit", {}, ikonEl("kilit")), aciklamaEl, noktalar, mesaj, tuslar),
  });
  const pencere = [...document.querySelectorAll(".pencere")].pop();
  return acilis.finally(() => document.removeEventListener("keydown", klavyeden, true));
}

/** Logoya basılı tutunca çağrılır. Doğru PIN girilirse true. */
export async function yonetimGirisi(pinVar) {
  if (!pinVar) return pinBelirle({ ilk: true });
  const sonuc = await pinPenceresi({
    baslik: "Yönetim",
    aciklama: "Mal girişi ve ürün düzenleme için PIN girin",
    kontrol: async (pin) => {
      const s = await api.pinDogrula(pin);
      if (s.tamam) return { tamam: true };
      if (s.bekle > 0) return { mesaj: `Çok fazla yanlış deneme. ${s.bekle} saniye bekleyin.` };
      return { mesaj: `Yanlış PIN. ${s.kalanHak} hakkınız kaldı.` };
    },
  });
  return sonuc !== null;
}

/** PIN'i ilk kez belirler ya da değiştirir (iki kez yazdırılır). */
export async function pinBelirle({ ilk = false } = {}) {
  let ilkGirilen = null;
  const sonuc = await pinPenceresi({
    baslik: ilk ? "Yönetim PIN'i belirleyin" : "PIN'i değiştir",
    aciklama: ilk
      ? "4 haneli PIN girin."
      : "Yeni 4 haneli PIN'i girin.",
    kontrol: async (pin) => {
      if (ilkGirilen === null) {
        ilkGirilen = pin;
        return { bilgi: true, mesaj: "", aciklama: "Doğrulamak için aynı PIN'i tekrar girin." };
      }
      if (pin !== ilkGirilen) {
        ilkGirilen = null;
        return { mesaj: "İki PIN aynı değil. Baştan girin.", aciklama: "Yeni 4 haneli PIN'i girin." };
      }
      try {
        if (ilk) await api.pinIlk(pin);
        else await api.pinDegistir(pin);
      } catch (e) {
        ilkGirilen = null;
        return { mesaj: String(e) };
      }
      return { tamam: true };
    },
  });
  return sonuc !== null;
}

/**
 * Bir öğeye 2 saniye basılı tutunca (parmak ya da fare) tamam() çağırır.
 * Basarken öğenin etrafında dolan bir halka görünür; erken bırakılırsa iptal olur.
 */
export function basiliTutunca(el, tamam, sure = 2000) {
  const halka = h("span.basili-halka", {
    html: `<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" pathLength="100"/></svg>`,
  });
  el.append(halka);
  basiliTut(el, {
    sure,
    basla: () => { el.style.setProperty("--basili-sure", sure + "ms"); el.classList.add("basiliyor"); },
    birak: () => el.classList.remove("basiliyor"),
    tamam,
  });
}
