// Fiş paneli (satış ekranının sol tarafı).
import { h, temizle } from "../yardimci/dom.js";
import { paraYaz, miktarYaz, tutarHesapla } from "../yardimci/bicim.js";
import { ikonEl } from "./ikonlar.js";
import { sepet } from "../durum/sepet.js";

const ODEME_ADI = { NAKIT: "Nakit", KART: "Kart", VERESIYE: "Veresiye" };

/**
 * fisPaneli({ odemeAl(tur), satirDuzenle(satir), bosalt(), indirimAc(), musteriAc() })
 * Dönen elemanın .sonSatisGoster({ toplam, alinan, odeme, musteri, stokaEklenen }) metodu vardır.
 */
export function fisPaneli({ odemeAl, satirDuzenle, bosalt, indirimAc, musteriAc }) {
  const sayac = h("span.sayac.sayi", {}, "0");
  const toptanBtn = h("button.toptan-dugme", {
    onClick: () => sepet.toptanYap(!sepet.toptan),
    "aria-pressed": "false",
  }, h("span.anahtar-isik"), "Toptan");
  const temizleBtn = h("button.btn.btn-metin.tehlike", { onClick: bosalt }, "Fişi temizle");
  const liste = h("div.fis-liste");
  const toplamTutar = h("span.tutar.sayi", {}, paraYaz(0));
  const araToplamTutar = h("span.sayi");
  const indirimTutar = h("span.sayi");
  const indirimSatirlari = h("div.indirim-satirlari", {},
    h("div.ara-satir", {}, h("span", {}, "Ara toplam"), araToplamTutar),
    h("div.ara-satir.indirim", {},
      h("span", {}, "İndirim"),
      h("span.indirim-sag", {}, indirimTutar,
        h("button.ikon-btn.kucuk", { onClick: () => sepet.indirimYap(0), "aria-label": "İndirimi kaldır" },
          ikonEl("kapat", "ikon-k")))));
  const indirimBtn = h("button.btn.btn-ton.indirim-dugme", { onClick: indirimAc }, ikonEl("yuzde", "ikon-k"), "İndirim");
  const nakitBtn = h("button.btn.btn-yesil", { onClick: () => odemeAl("NAKIT") }, ikonEl("nakit"), "Nakit");
  const kartBtn = h("button.btn.btn-dolu", { onClick: () => odemeAl("KART") }, ikonEl("kart"), "Kart");
  const veresiyeBtn = h("button.btn.btn-cerceve.veresiye-dugme", { onClick: () => odemeAl("VERESIYE") }, ikonEl("defter"), "Veresiye");
  const musteriBtn = h("button.btn.btn-ton.indirim-dugme", { onClick: musteriAc }, ikonEl("kisi", "ikon-k"), "Müşteri");
  const musteriAdi = h("b");
  const musteriBorc = h("small.sayi");
  const musteriSeridi = h("div.musteri-seridi", {},
    h("button.dokun.musteri-bilgi", { onClick: musteriAc }, ikonEl("kisi", "ikon-k"), musteriAdi, musteriBorc),
    h("button.ikon-btn.kucuk", { onClick: () => sepet.musteriSec(null), "aria-label": "Müşteriyi kaldır" }, ikonEl("kapat", "ikon-k")));

  let sonSatis = null;

  const panel = h("section.fis", {},
    h("div.fis-baslik", {}, h("h2", {}, "Fiş"), sayac, h("span.bosluk"), toptanBtn, temizleBtn),
    musteriSeridi,
    liste,
    h("div.fis-alt", {},
      indirimSatirlari,
      h("div.toplam-satir", {}, h("div.fis-yan-dugmeler", {}, indirimBtn, musteriBtn), h("span.bosluk"),
        h("div.toplam-blok", {}, h("span.etiket", {}, "Toplam"), toplamTutar)),
      h("div.odeme-tuslari.uclu", {}, nakitBtn, kartBtn, veresiyeBtn)));

  function satirCiz(s) {
    const tartili = s.birim === "kg";
    const etiket = s.elleFiyat !== null ? h("span.rozet.ozel", {}, "özel") : null;
    const toptanFiyatli = s.elleFiyat === null && sepet.toptan && s.toptanFiyat;
    const birimFiyat = [tartili
      ? `${miktarYaz(s.miktar)} kg × ${paraYaz(s.fiyat)}`
      : `${paraYaz(s.fiyat)} adet`, etiket];

    const kontroller = tartili
      ? h("div.kontroller", {},
        h("button.cop", { onClick: () => sepet.sil(s.anahtar), "aria-label": "Fişten çıkar" }, ikonEl("cop")))
      : h("div.kontroller", {},
        h("button.adim", { onClick: () => sepet.artir(s.anahtar, -1), "aria-label": "Bir azalt" }, ikonEl("eksi")),
        h("span.miktar.sayi", {}, miktarYaz(s.miktar)),
        h("button.adim", { onClick: () => sepet.artir(s.anahtar, 1), "aria-label": "Bir artır" }, ikonEl("arti")),
        h("button.cop", { onClick: () => sepet.sil(s.anahtar), "aria-label": "Fişten çıkar" }, ikonEl("cop")));

    const el = h("div.fis-satir", { "--renk": s.renk || "transparent" },
      h("button.dokun.ad", { onClick: () => satirDuzenle(s) }, s.ad),
      h("span.tutar.sayi", {}, paraYaz(tutarHesapla(s.fiyat, s.miktar))),
      h("button.dokun.birim-fiyat.sayi" + (toptanFiyatli ? ".toptan" : ""), { onClick: () => satirDuzenle(s) }, birimFiyat),
      kontroller);
    if (s.anahtar === sepet.sonEklenen) {
      el.classList.add("yeni");
      setTimeout(() => el.classList.remove("yeni"), 600);
    }
    return el;
  }

  /** Stokta görünmeyen mal satıldıysa kasiyere söyler. */
  function stokNotu(eklenenler) {
    if (!eklenenler?.length) return null;
    return h("div.satis-notu.uyari", {}, eklenenler.map((e) => {
      const miktar = (m) => `${miktarYaz(m)} ${e.birim === "kg" ? "kg" : "adet"}`;
      return h("div", {}, h("b", {}, e.ad), e.vardi > 0
        ? ` stokta ${miktar(e.vardi)} vardı, ${miktar(e.eklenen)} eklendi.`
        : ` stokta yoktu, ${miktar(e.eklenen)} eklendi.`);
    }));
  }

  function bosCiz() {
    if (sonSatis) {
      const ustu = sonSatis.alinan != null ? sonSatis.alinan - sonSatis.toplam : null;
      return h("div.fis-bos", {},
        h("div.para-ustu", {},
          ustu && ustu > 0
            ? [h("span.etiket", {}, "Para üstü"), h("span.tutar.sayi", {}, paraYaz(ustu)),
              h("span.alt.sayi", {}, `${paraYaz(sonSatis.alinan)} alındı · Fiş ${paraYaz(sonSatis.toplam)}`)]
            : [ikonEl("tamam"), h("span.etiket", {}, "Satış tamamlandı"),
              h("span.alt.sayi", {}, `${paraYaz(sonSatis.toplam)} · ${ODEME_ADI[sonSatis.odeme]}` +
                (sonSatis.musteri ? ` · ${sonSatis.musteri}` : ""))]),
        stokNotu(sonSatis.stokaEklenen));
    }
    return h("div.fis-bos", {},
      ikonEl("barkod"),
      h("div.baslik", {}, "Fiş boş"),
      h("div", {}, "Barkodu okutun ya da sağdan ürüne dokunun"));
  }

  function ciz() {
    temizle(liste);
    if (sepet.bos) {
      liste.append(bosCiz());
    } else {
      sonSatis = null;
      liste.append(...sepet.satirlar.map(satirCiz));
      const yeni = liste.querySelector(".yeni");
      (yeni || liste.lastElementChild)?.scrollIntoView({ block: "nearest" });
    }
    sayac.textContent = String(sepet.adet);
    toplamTutar.textContent = paraYaz(sepet.toplam);
    araToplamTutar.textContent = paraYaz(sepet.araToplam);
    indirimTutar.textContent = "−" + paraYaz(sepet.indirim);
    indirimSatirlari.style.display = sepet.indirim > 0 ? "" : "none";
    indirimBtn.disabled = sepet.bos;
    toptanBtn.classList.toggle("acik", sepet.toptan);
    toptanBtn.setAttribute("aria-pressed", String(sepet.toptan));
    panel.classList.toggle("toptan-modu", sepet.toptan);
    nakitBtn.disabled = kartBtn.disabled = veresiyeBtn.disabled = sepet.bos;
    const m = sepet.musteri;
    musteriSeridi.style.display = m ? "" : "none";
    musteriBtn.style.display = m ? "none" : "";
    if (m) {
      musteriAdi.textContent = m.adSoyad;
      musteriBorc.textContent = m.bakiye > 0 ? `borcu ${paraYaz(m.bakiye)}` : "";
    }
    temizleBtn.disabled = sepet.bos;
  }

  sepet.abone(ciz);
  ciz();

  panel.sonSatisGoster = (bilgi) => {
    sonSatis = bilgi;
    ciz();
  };
  return panel;
}
