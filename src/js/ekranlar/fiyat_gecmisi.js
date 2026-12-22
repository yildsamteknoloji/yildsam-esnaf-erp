// Bir ürünün fiyat geçmişi: satış, toptan ve alış fiyatları tarihleriyle.
import { h } from "../yardimci/dom.js";
import { paraYaz } from "../yardimci/bicim.js";
import { tamAd } from "../yardimci/urun.js";
import { pencereAc, bildir } from "../bilesenler/pencere.js";
import { api } from "../veri/api.js";

const TUR = { satis: "Satış", toptan: "Toptan", alis: "Alış" };
const KAYNAK = { elle: "Elle", mal_girisi: "Mal girişi", ilk: "İlk kayıt" };

export function tarihYaz(ms) {
  const t = new Date(ms);
  return t.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" }) +
    " " + t.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

export async function fiyatGecmisiGoster(urun) {
  let kayitlar;
  try {
    kayitlar = await api.fiyatGecmisi(urun.id);
  } catch (e) {
    bildir(String(e), { hata: true });
    return;
  }
  let secili = "satis";
  const tablo = h("div.gecmis-liste");
  const sekmeler = h("div.secim.sekmeler", {}, Object.entries(TUR).map(([tur, yazi]) =>
    h("button.secim-dugme" + (tur === secili ? ".secili" : ""), {
      type: "button",
      onClick: (e) => {
        secili = tur;
        for (const b of sekmeler.children) b.classList.toggle("secili", b === e.currentTarget);
        ciz();
      },
    }, yazi)));

  function ciz() {
    const liste = kayitlar.filter((k) => k.tur === secili);
    tablo.replaceChildren(...(liste.length ? liste.map((k, i) => {
      const onceki = liste[i + 1]?.tutar;
      const fark = k.tutar != null && onceki != null ? k.tutar - onceki : null;
      return h("div.gecmis-satir" + (i === 0 ? ".guncel" : ""), {},
        h("span.tarih.sayi", {}, tarihYaz(k.zaman)),
        h("span.kaynak", {}, KAYNAK[k.kaynak] || k.kaynak),
        fark ? h("span.fark.sayi" + (fark > 0 ? ".artis" : ".dusus"), {}, (fark > 0 ? "+" : "−") + paraYaz(Math.abs(fark))) : h("span"),
        h("span.tutar.sayi", {}, k.tutar == null ? "kaldırıldı" : paraYaz(k.tutar)));
    }) : [h("div.izgara-bos", {}, "Bu türde fiyat girilmemiş.")]));
  }
  ciz();

  await pencereAc({
    baslik: `${tamAd(urun)} · fiyat geçmişi`,
    genislik: "40rem",
    icerik: h("div", {}, sekmeler, tablo),
    butonlar: [{ yazi: "Kapat", sinif: "btn-dolu", deger: null }],
  });
}
