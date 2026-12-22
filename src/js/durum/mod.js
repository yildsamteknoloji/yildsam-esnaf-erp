// Programın modu: satış (varsayılan) ya da yönetim (PIN ile açılır).
// Yönetim modunda mal girişi, ürün ve kategori ekleme/düzenleme yapılır.
const aboneler = new Set();
let yonetim = false;

export const mod = {
  get yonetim() { return yonetim; },
  abone(f) { aboneler.add(f); return () => aboneler.delete(f); },
  ayarla(acik) {
    if (yonetim === acik) return;
    yonetim = acik;
    document.body.classList.toggle("yonetim-modu", acik);
    for (const f of aboneler) f(yonetim);
  },
};
