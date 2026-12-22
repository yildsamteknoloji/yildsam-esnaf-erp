// Parmakla dokunmanın Linux'taki (WebKitGTK) tuhaflıklarını düzeltir.
//
// Bu motor parmağı fare gibi gösterir (pointerType hep "mouse") ve olayları parmak
// kalktıktan sonra yollar. Parmak yarım saniyeden uzun kalırsa sağ tık der, tıklama hiç
// gelmez. Parmak basılıyken gelen tek gerçek olay touchstart'tır.

const OYNAMA = 24;        // titreyen parmak bu kadar kayabilir (px)
const PARMAK_IZI = 700;   // parmak kalktıktan bu kadar sonrasına dek gelen fare olayı parmağındır (ms)

let basma = null;         // { x, y, kaydi, basili, son }

function kaydiMi(e, x, y) {
  const t = e.touches[0] || e.changedTouches[0];
  return e.touches.length > 1 || (t && Math.hypot(t.clientX - x, t.clientY - y) > OYNAMA);
}

/** Bu olay parmakla (ya da kalemle) mi yapıldı? */
export function parmakla(e) {
  return e.pointerType === "touch" || e.pointerType === "pen" ||
    Boolean(basma && (basma.basili || Date.now() - basma.son < PARMAK_IZI));
}

/** Program açılırken bir kez çağrılır: yavaş basılan düğme de basılmış sayılır, sağ tık menüsü çıkmaz. */
export function dokunmayiDuzelt() {
  const secenek = { capture: true, passive: true };
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    basma = { x: t.clientX, y: t.clientY, kaydi: e.touches.length > 1, basili: true, son: Date.now() };
  }, secenek);
  document.addEventListener("touchmove", (e) => {
    if (basma && kaydiMi(e, basma.x, basma.y)) basma.kaydi = true;
  }, secenek);
  for (const olay of ["touchend", "touchcancel"]) {
    document.addEventListener(olay, () => {
      if (!basma) return;
      basma.basili = false;
      basma.son = Date.now();
      if (olay === "touchcancel") basma.kaydi = true;
    }, secenek);
  }
  document.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!basma || basma.basili || basma.kaydi || Date.now() - basma.son > PARMAK_IZI) return;
    basma.kaydi = true;                       // aynı basış iki kez tıklamasın
    e.target.closest?.("button, [role=button]")?.click();
  });
}

/** Öğe sure kadar basılı tutulunca tamam() çağırır. Parmak ve fare ayrı ayrı dinlenir. */
export function basiliTut(el, { sure, basla, birak, tamam }) {
  let zamanlayici = null;
  let x = 0;
  let y = 0;
  const bitir = () => {
    if (!zamanlayici) return;
    clearTimeout(zamanlayici);
    zamanlayici = null;
    birak?.();
  };
  const baslat = (nokta) => {
    bitir();
    x = nokta.clientX;
    y = nokta.clientY;
    zamanlayici = setTimeout(() => { bitir(); tamam(); }, sure);
    basla?.();
  };
  // Parmak. preventDefault: motor bu basıştan sağ tık üretmesin.
  el.addEventListener("touchstart", (e) => {
    e.preventDefault();
    if (e.touches.length === 1) baslat(e.touches[0]);
    else bitir();
  }, { passive: false });
  el.addEventListener("touchmove", (e) => { if (kaydiMi(e, x, y)) bitir(); }, { passive: true });
  for (const olay of ["touchend", "touchcancel"]) el.addEventListener(olay, bitir);
  // Fare.
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || parmakla(e)) return;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* bazı ortamlarda desteklenmez */ }
    baslat(e);
  });
  for (const olay of ["pointerup", "pointercancel", "lostpointercapture"]) {
    el.addEventListener(olay, (e) => { if (!parmakla(e)) bitir(); });
  }
}
