// İndirim / hesabı düzleme. Esnaf genelde "380 ver" der: ödenecek tutar yazılır,
// indirim kendiliğinden hesaplanır. Sık kullanılanlar tek dokunuşla yapılır.
import { h } from "../yardimci/dom.js";
import { paraYaz, paraDuz, paraOku } from "../yardimci/bicim.js";
import { pencereAc } from "../bilesenler/pencere.js";
import { sayiTuslari } from "../bilesenler/tuslar.js";
import { sepet } from "../durum/sepet.js";

/** Ara toplama göre hızlı seçenekler; anlamsız ya da tekrar edenler atılır. */
export function hizliSecenekler(ara) {
  const adaylar = [
    ["Küsuratı at", Math.floor(ara / 100) * 100],
    ["5'e yuvarla", Math.floor(ara / 500) * 500],
    ["10'a yuvarla", Math.floor(ara / 1000) * 1000],
    ["%5 indirim", Math.round(ara * 0.95)],
    ["%10 indirim", Math.round(ara * 0.9)],
  ];
  const gorulen = new Set();
  return adaylar.filter(([, yeni]) => {
    if (yeni <= 0 || yeni >= ara || gorulen.has(yeni)) return false;
    gorulen.add(yeni);
    return true;
  });
}

export async function indirimPenceresi() {
  const ara = sepet.araToplam;
  const girdi = h("input.sayi", { inputmode: "none", placeholder: paraDuz(ara), autocomplete: "off" });
  const sonuc = h("div.sonuc-satir.sayi");

  const hesapla = () => {
    const yeni = paraOku(girdi.value);
    sonuc.className = "sonuc-satir sayi";
    if (yeni === null) { sonuc.textContent = ""; return null; }
    if (yeni > ara) {
      sonuc.textContent = "Ara toplamdan büyük olamaz";
      sonuc.classList.add("eksik");
      return null;
    }
    sonuc.textContent = "İndirim  " + paraYaz(ara - yeni);
    sonuc.classList.add("iyi");
    return yeni;
  };
  girdi.addEventListener("input", hesapla);

  const koy = (kurus) => {
    girdi.value = paraDuz(kurus);
    girdi.dispatchEvent(new Event("input"));
    girdi.focus();
  };

  if (sepet.indirim > 0) koy(sepet.toplam);

  const secenekler = hizliSecenekler(ara);
  const icerik = h("div", {},
    h("div.buyuk-gosterge", {}, h("span.etiket", {}, "Ara toplam"), h("span.tutar.sayi", {}, paraYaz(ara))),
    h("div.odeme-ekrani", {},
      h("div", {},
        h("div.alan", {}, h("label", {}, "Ödenecek"), girdi, h("span.birim", {}, "₺")),
        sonuc,
        sayiTuslari(() => girdi)),
      h("div.kupurler", {},
        secenekler.map(([yazi, yeni]) => h("button.btn.btn-cerceve.hizli-indirim", { onClick: () => koy(yeni) },
          h("span", {}, yazi), h("small.sayi", {}, paraYaz(yeni)))))));

  girdi.addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.querySelector(".pencere .btn-dolu")?.click();
  });

  const butonlar = [
    { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
    {
      yazi: "Uygula", sinif: "btn-dolu",
      tikla: () => {
        const yeni = hesapla();
        return yeni === null ? false : { yeni };
      },
    },
  ];
  if (sepet.indirim > 0) butonlar.unshift({ yazi: "İndirimi kaldır", sinif: "btn-metin tehlike", deger: { yeni: ara } });

  const secim = await pencereAc({ baslik: "İndirim", genislik: "40rem", icerik, butonlar });
  if (secim) sepet.indirimYap(ara - secim.yeni);
}
