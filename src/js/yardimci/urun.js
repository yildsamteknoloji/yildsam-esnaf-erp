// Ürün listesiyle ilgili ortak işler: tam ad, sıralama, çeşitleri gruplama.

const sirala = new Intl.Collator("tr", { numeric: true, sensitivity: "base" }).compare;

/** Fişte ve aramada görünen ad: "Pirinç Baldo". */
export function tamAd(u) {
  return u.grup ? `${u.grup} ${u.ad}` : u.ad;
}

/**
 * Izgarada gösterilecek kutular. Aynı kategoride aynı grup adına sahip ürünler tek
 * "grup" kutusunda toplanır; dokununca çeşitleri açılır.
 * Dönüş: [{ tur: "urun", urun } | { tur: "grup", ad, cesitler: [urun...] }]
 */
export function kutulara(urunler, { grupla = true } = {}) {
  const kutular = [];
  const gruplar = new Map();
  for (const u of urunler) {
    if (grupla && u.grup) {
      const anahtar = u.kategoriId + "\u0000" + u.grup;
      let g = gruplar.get(anahtar);
      if (!g) {
        g = { tur: "grup", ad: u.grup, kategoriId: u.kategoriId, cesitler: [] };
        gruplar.set(anahtar, g);
        kutular.push(g);
      }
      g.cesitler.push(u);
    } else {
      kutular.push({ tur: "urun", urun: u });
    }
  }
  for (const g of gruplar.values()) g.cesitler.sort((a, b) => sirala(a.ad, b.ad));
  return kutular.sort((a, b) => sirala(a.tur === "grup" ? a.ad : tamAd(a.urun), b.tur === "grup" ? b.ad : tamAd(b.urun)));
}

/** Bir kategorideki ana ürün adları (çeşit eklerken öneri için). */
export function grupAdlari(urunler, kategoriId) {
  return [...new Set(urunler.filter((u) => u.kategoriId === kategoriId && u.grup).map((u) => u.grup))].sort(sirala);
}
