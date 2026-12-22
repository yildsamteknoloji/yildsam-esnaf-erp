// Form parçaları: yazı/para/miktar alanı, seçim düğmeleri, açma-kapama anahtarı.
// Dokunmatikte alana dokununca ekran klavyesi açılır; farede fiziksel klavyeyle yazılır,
// istenirse alanın sağındaki klavye simgesiyle ekran klavyesi açılır.
import { h } from "../yardimci/dom.js";
import { parmakla } from "../yardimci/dokunma.js";
import { paraDuz, paraOku, miktarOku, miktarYaz } from "../yardimci/bicim.js";
import { ikonEl } from "./ikonlar.js";
import { klavyeAc, klavyeKapat } from "./tuslar.js";

/**
 * alan({ etiket, deger, tur: "metin" | "para" | "miktar" | "rakam", birim, yerTutucu, ipucu, buyuk })
 * Dönen elemanda: .girdi (input), .deger() (okunmuş değer), .hata(metin), .odakla()
 */
export function alan({ etiket, deger = "", tur = "metin", birim = "", yerTutucu = "", ipucu = "", buyuk = false, enUzun }) {
  const sayisal = tur !== "metin";
  const girdi = h("input" + (sayisal ? ".sayi" : "") + (tur === "para" || tur === "miktar" ? ".sag" : ""), {
    type: "text",
    inputmode: "none",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: yerTutucu,
    maxlength: enUzun,
  });
  girdi.value = tur === "para" && typeof deger === "number" ? paraDuz(deger)
    : tur === "miktar" && typeof deger === "number" ? miktarYaz(deger)
      : deger ?? "";
  const hataYazi = h("div.alan-hata");
  const klavyeTusu = h("button.ikon-btn.kucuk.alan-klavye", { type: "button", "aria-label": "Ekran klavyesi", tabindex: "-1" },
    ikonEl("klavye", "ikon-k"));
  const kutu = h("label.form-alan" + (buyuk ? ".buyuk" : ""), {},
    h("span.form-etiket", {}, etiket),
    h("span.form-kutu", {}, girdi, birim ? h("span.birim", {}, birim) : null, klavyeTusu),
    ipucu ? h("span.form-ipucu", {}, ipucu) : null,
    hataYazi);

  const klavyeyiAc = () => klavyeAc({
    hedef: girdi,
    sayisal,
    tamamYazi: kutu.sonraki ? "İleri" : "Tamam",
    tamam: () => (kutu.sonraki ? kutu.sonraki.odakla(true) : klavyeKapat()),
  });
  girdi.addEventListener("pointerdown", (e) => {
    if (parmakla(e)) klavyeyiAc();
  });
  klavyeTusu.addEventListener("pointerdown", (e) => e.preventDefault());
  klavyeTusu.addEventListener("click", (e) => { e.preventDefault(); klavyeyiAc(); });
  girdi.addEventListener("input", () => kutu.hata(""));
  girdi.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && kutu.sonraki) { e.preventDefault(); kutu.sonraki.odakla(false); }
  });

  kutu.girdi = girdi;
  kutu.deger = () => {
    const v = girdi.value.trim();
    if (tur === "para") return v ? paraOku(v) : null;
    if (tur === "miktar") return v ? miktarOku(v) : null;
    return v;
  };
  kutu.hata = (metin) => {
    hataYazi.textContent = metin || "";
    kutu.classList.toggle("hatali", Boolean(metin));
    if (metin) girdi.focus();
  };
  kutu.odakla = (klavyeIle) => {
    girdi.focus();
    girdi.select();
    if (klavyeIle) klavyeyiAc();
    else klavyeKapat();
  };
  return kutu;
}

/** Alanları sırayla bağlar: klavyedeki "İleri" ya da Enter bir sonrakine geçer. */
export function sirala(...alanlar) {
  alanlar.forEach((a, i) => { a.sonraki = alanlar[i + 1] || null; });
}

/**
 * secim({ etiket, secenekler: [{ deger, yazi, renk }], deger, degisince })
 * Tek seçimli düğme grubu. .deger() seçili değeri verir.
 */
export function secim({ etiket, secenekler, deger, degisince, sinif = "" }) {
  let secili = deger;
  const dugmeler = secenekler.map((s) => {
    const b = h("button.secim-dugme" + (s.deger === secili ? ".secili" : ""), {
      type: "button",
      "--renk": s.renk,
      onClick: () => {
        secili = s.deger;
        for (const x of dugmeler) x.classList.toggle("secili", x === b);
        degisince?.(secili);
      },
    }, s.renk ? h("span.nokta") : null, s.yazi);
    return b;
  });
  const kok = h("div.form-alan" + (sinif ? "." + sinif : ""), {},
    etiket ? h("span.form-etiket", {}, etiket) : null,
    h("div.secim", {}, dugmeler));
  kok.deger = () => secili;
  return kok;
}

/** Açma-kapama anahtarı. .deger() true/false verir. */
export function anahtar({ etiket, acik = false, aciklama = "" }) {
  let durum = acik;
  const dugme = h("button.anahtar" + (durum ? ".acik" : ""), { type: "button", role: "switch", "aria-checked": String(durum) },
    h("span.anahtar-top"));
  const kok = h("div.form-anahtar", {
    onClick: () => {
      durum = !durum;
      dugme.classList.toggle("acik", durum);
      dugme.setAttribute("aria-checked", String(durum));
    },
  }, h("span.anahtar-yazi", {}, h("b", {}, etiket), aciklama ? h("small", {}, aciklama) : null), dugme);
  kok.deger = () => durum;
  return kok;
}
