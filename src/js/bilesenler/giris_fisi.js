// Mal girişi fişi (yönetim modunda solda, satış fişinin yerinde).
import { h, temizle } from "../yardimci/dom.js";
import { paraYaz, miktarYaz, tutarHesapla } from "../yardimci/bicim.js";
import { ikonEl } from "./ikonlar.js";
import { giris } from "../durum/giris.js";

/** girisFisi({ satirDuzenle(satir), kaydet(), bosalt() }) */
export function girisFisi({ satirDuzenle, kaydet, bosalt }) {
  const sayac = h("span.sayac.sayi", {}, "0");
  const temizleBtn = h("button.btn.btn-metin.tehlike", { onClick: bosalt }, "Fişi temizle");
  const liste = h("div.fis-liste");
  const toplam = h("span.tutar.sayi", {}, paraYaz(0));
  const kaydetBtn = h("button.btn.btn-mor.giris-kaydet", { onClick: kaydet }, ikonEl("kutu"), "Girişi kaydet");

  const panel = h("section.fis.giris-fisi", {},
    h("div.fis-baslik", {}, h("h2", {}, "Mal girişi"), sayac, h("span.bosluk"), temizleBtn),
    liste,
    h("div.fis-alt", {},
      h("div.toplam-satir", {}, h("span.bosluk"),
        h("div.toplam-blok", {}, h("span.etiket", {}, "Toplam maliyet"), toplam)),
      h("div.odeme-tuslari.tek", {}, kaydetBtn)));

  function satirCiz(s) {
    const tartili = s.birim === "kg";
    const maliyet = s.alisFiyat != null ? paraYaz(tutarHesapla(s.alisFiyat, s.miktar)) : "—";
    const detay = [
      s.alisFiyat != null ? `${paraYaz(s.alisFiyat)}${tartili ? "/kg" : ""} alış` : "alış fiyatı yok",
      s.satisFiyat != null ? h("span.rozet.ozel", {}, `satış ${paraYaz(s.satisFiyat)}`) : null,
    ];
    const el = h("div.fis-satir", { "--renk": s.renk || "transparent" },
      h("button.dokun.ad", { onClick: () => satirDuzenle(s) }, s.ad),
      h("span.tutar.sayi", {}, maliyet),
      h("button.dokun.birim-fiyat.sayi", { onClick: () => satirDuzenle(s) }, detay),
      h("div.kontroller", {},
        h("span.giris-miktar.sayi", {}, `+${miktarYaz(s.miktar)} ${tartili ? "kg" : "adet"}`),
        h("button.cop", { onClick: () => giris.sil(s.anahtar), "aria-label": "Fişten çıkar" }, ikonEl("cop"))));
    if (s.anahtar === giris.sonEklenen) {
      el.classList.add("yeni");
      setTimeout(() => el.classList.remove("yeni"), 600);
    }
    return el;
  }

  function ciz() {
    temizle(liste);
    if (giris.bos) {
      liste.append(h("div.fis-bos", {},
        ikonEl("kutu"),
        h("div.baslik", {}, "Gelen malı ekleyin"),
        h("div", {}, "Barkodu okutun ya da sağdan ürüne dokunun.")));
    } else {
      liste.append(...giris.satirlar.map(satirCiz));
      (liste.querySelector(".yeni") || liste.lastElementChild)?.scrollIntoView({ block: "nearest" });
    }
    sayac.textContent = String(giris.satirlar.length);
    toplam.textContent = paraYaz(giris.toplamMaliyet);
    kaydetBtn.disabled = temizleBtn.disabled = giris.bos;
  }
  giris.abone(ciz);
  ciz();
  return panel;
}
