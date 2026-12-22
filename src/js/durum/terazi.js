// Teraziden gelen son ölçüm. Bileşenler abone olur.
import { api } from "../veri/api.js";

let son = { ayarli: true, bagli: false, agirlik: 0, kararli: false };
const aboneler = new Set();
let baslatildi = false;

export const terazi = {
  get son() { return son; },
  abone(f) {
    aboneler.add(f);
    f(son);
    return () => aboneler.delete(f);
  },
  baslat() {
    if (baslatildi) return;
    baslatildi = true;
    api.teraziDinle((olcum) => {
      son = olcum;
      for (const f of aboneler) f(son);
    });
  },
};
