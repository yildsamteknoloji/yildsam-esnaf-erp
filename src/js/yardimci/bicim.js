// Para, miktar ve Türkçe harf yardımcıları.
// Para her yerde KURUŞ cinsinden tam sayı olarak tutulur (12,50 ₺ = 1250).

export function trKucuk(s) {
  return (s || "").replace(/I/g, "ı").replace(/İ/g, "i").toLocaleLowerCase("tr-TR");
}

export function paraYaz(kurus, simge = true) {
  const eksi = kurus < 0;
  const mutlak = Math.abs(Math.round(kurus));
  const tl = Math.floor(mutlak / 100);
  const kr = String(mutlak % 100).padStart(2, "0");
  const tlYazi = String(tl).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return (eksi ? "-" : "") + tlYazi + "," + kr + (simge ? " ₺" : "");
}

/** Kuruşu yoksa yazmaz: 75000 -> "750", 1250 -> "12,50" */
export function paraKisa(kurus) {
  const s = paraYaz(kurus, false);
  return s.endsWith(",00") ? s.slice(0, -3) : s;
}

/** Düzenleme kutusuna konacak hali: 1250 -> "12,50" */
export function paraDuz(kurus) {
  return paraYaz(kurus, false).replace(/\./g, "");
}

function sayiCoz(metin) {
  let s = String(metin ?? "").trim().replace(/₺/g, "").replace(/\s/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^-?\d*\.?\d*$/.test(s)) return NaN;
  return Number(s);
}

/** "12,50" -> 1250 ; geçersizse null */
export function paraOku(metin) {
  const n = sayiCoz(metin);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** "0,535" -> 0.535 ; geçersizse null */
export function miktarOku(metin) {
  const n = sayiCoz(metin);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
}

export function miktarYaz(x) {
  const y = Math.round(x * 1000) / 1000;
  if (Number.isInteger(y)) return String(y);
  return y.toFixed(3).replace(/0+$/, "").replace(".", ",");
}

export function tutarHesapla(fiyatKurus, miktar) {
  return Math.round(fiyatKurus * miktar);
}
