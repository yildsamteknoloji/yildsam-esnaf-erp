// Küçük DOM yardımcısı: h("div.sinif", {ozellikler}, ...cocuklar)

export function h(etiket, ozellikler = {}, ...cocuklar) {
  const [ad, ...siniflar] = etiket.split(".");
  const el = document.createElement(ad || "div");
  if (siniflar.length) el.className = siniflar.join(" ");
  for (const [k, v] of Object.entries(ozellikler || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === "style" && typeof v === "object") {
      Object.assign(el.style, v);
    } else if (k === "html") {
      el.innerHTML = v;
    } else if (k.startsWith("--")) {
      el.style.setProperty(k, v);
    } else if (k === "class") {
      el.className += (el.className ? " " : "") + v;
    } else {
      el.setAttribute(k, v === true ? "" : v);
    }
  }
  ekle(el, cocuklar);
  return el;
}

function ekle(el, cocuklar) {
  for (const c of cocuklar.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function temizle(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}
