// Sayı tuşları ve Türkçe ekran klavyesi.
import { h } from "../yardimci/dom.js";
import { ikonEl } from "./ikonlar.js";

/** Bir input'a yazı ekler (seçili kısım varsa onun yerine). */
function yaz(input, metin) {
  const bas = input.selectionStart ?? input.value.length;
  const son = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, bas) + metin + input.value.slice(son);
  const yeni = bas + metin.length;
  input.setSelectionRange?.(yeni, yeni);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function geriSil(input) {
  const bas = input.selectionStart ?? input.value.length;
  const son = input.selectionEnd ?? input.value.length;
  if (bas !== son) {
    input.value = input.value.slice(0, bas) + input.value.slice(son);
    input.setSelectionRange?.(bas, bas);
  } else if (bas > 0) {
    input.value = input.value.slice(0, bas - 1) + input.value.slice(son);
    input.setSelectionRange?.(bas - 1, bas - 1);
  }
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Düğmeye basınca input odağı kaybetmesin. */
function odakKorur(el) {
  el.addEventListener("pointerdown", (e) => e.preventDefault());
  return el;
}

/** 3x4 sayı tuşları. hedef(): yazılacak input'u döndüren fonksiyon. */
export function sayiTuslari(hedef) {
  const tus = (t) => odakKorur(h("button", { onClick: () => yaz(hedef(), t) }, t));
  return h("div.sayi-tuslari", {},
    ["7", "8", "9", "4", "5", "6", "1", "2", "3", ","].map(tus),
    tus("0"),
    odakKorur(h("button.sil", { onClick: () => geriSil(hedef()), "aria-label": "Sil" }, ikonEl("geri_sil"))));
}

const SATIRLAR = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "Ğ", "Ü"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", "Ş", "İ"],
  ["Z", "X", "C", "V", "B", "N", "M", "Ö", "Ç", ".", ","],
];

let acikKlavye = null;

/**
 * Ekranın altına Türkçe klavye açar.
 * klavyeAc({ hedef: input, tamam: fn, kapaninca: fn, sayisal: bool, tamamYazi })
 * sayisal: fiyat/miktar için sadece rakam tuşları.
 */
export function klavyeAc({ hedef, tamam, kapaninca, sayisal = false, tamamYazi = "Tamam" }) {
  klavyeKapat();
  if (sayisal) return sayiKlavyesi({ hedef, tamam, kapaninca, tamamYazi });
  let buyuk = true;
  const harfTuslari = [];

  const tus = (t) => {
    const b = odakKorur(h("button", {
      onClick: () => yaz(hedef, buyuk || !/\p{L}/u.test(t) ? t : kucult(t)),
    }, t));
    if (/\p{L}/u.test(t)) harfTuslari.push([b, t]);
    return b;
  };

  const satirlar = SATIRLAR.map((s, i) => h("div.klavye-satir", {},
    s.map(tus),
    i === 0 ? odakKorur(h("button.islem.genis", { onClick: () => geriSil(hedef), "aria-label": "Sil" }, ikonEl("geri_sil"))) : null));

  const buyukTus = odakKorur(h("button.islem.genis", {
    onClick: () => {
      buyuk = !buyuk;
      for (const [b, t] of harfTuslari) b.textContent = buyuk ? t : kucult(t);
    },
  }, "Aa"));

  const el = h("div.klavye", {},
    satirlar,
    h("div.klavye-satir", {},
      buyukTus,
      odakKorur(h("button.islem.genis", { onClick: () => { hedef.value = ""; hedef.dispatchEvent(new Event("input", { bubbles: true })); } }, "Temizle")),
      odakKorur(h("button.bosluk", { onClick: () => yaz(hedef, " ") }, "")),
      odakKorur(h("button.islem.genis", { onClick: () => klavyeKapat() }, "Gizle")),
      tamam ? odakKorur(h("button.tamam.genis", { onClick: () => tamam() }, tamamYazi)) : null));

  return yerlestir(el, hedef, kapaninca);
}

function sayiKlavyesi({ hedef, tamam, kapaninca, tamamYazi }) {
  const tus = (t) => odakKorur(h("button", { onClick: () => yaz(hedef, t) }, t));
  const el = h("div.klavye.sayisal", {},
    h("div.sayi-klavye-govde", {},
      h("div.sayi-klavye-tuslar", {},
        ["7", "8", "9", "4", "5", "6", "1", "2", "3", ",", "0"].map(tus),
        odakKorur(h("button.islem", { onClick: () => geriSil(hedef), "aria-label": "Sil" }, ikonEl("geri_sil")))),
      h("div.sayi-klavye-yan", {},
        odakKorur(h("button.islem", { onClick: () => { hedef.value = ""; hedef.dispatchEvent(new Event("input", { bubbles: true })); } }, "Temizle")),
        odakKorur(h("button.islem", { onClick: () => klavyeKapat() }, "Gizle")),
        odakKorur(h("button.tamam", { onClick: () => (tamam ? tamam() : klavyeKapat()) }, tamamYazi)))));
  return yerlestir(el, hedef, kapaninca);
}

/** Klavyeyi ekrana koyar; açık pencere klavyenin üstünde kalacak şekilde daralır. */
function yerlestir(el, hedef, kapaninca) {
  el.kapaninca = kapaninca;
  el.hedef = hedef;
  document.body.append(el);
  document.body.classList.add("klavye-acik");
  document.body.style.setProperty("--klavye-h", el.offsetHeight + "px");
  acikKlavye = el;
  hedef.focus();
  requestAnimationFrame(() => hedef.scrollIntoView({ block: "nearest" }));
  return el;
}

export function klavyeKapat() {
  if (!acikKlavye) return;
  const el = acikKlavye;
  acikKlavye = null;
  el.remove();
  document.body.classList.remove("klavye-acik");
  document.body.style.removeProperty("--klavye-h");
  el.kapaninca?.();
}

export function klavyeAcikMi() {
  return acikKlavye !== null;
}

/** Klavye şu an bu girdi için mi açık? */
export function klavyeHedefi() {
  return acikKlavye?.hedef || null;
}

function kucult(t) {
  return t === "I" ? "ı" : t === "İ" ? "i" : t.toLocaleLowerCase("tr-TR");
}
