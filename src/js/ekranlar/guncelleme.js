// Program güncellemesi. Yeni sürüm çıkınca üst çubukta "Güncelle" görünür.
// Kurulum açık fişi bozmaz: fiş doluyken yeniden başlatılmaz, bitince basılması beklenir.
import { h } from "../yardimci/dom.js";
import { api } from "../veri/api.js";
import { pencereAc, bildir } from "../bilesenler/pencere.js";
import { ikonEl } from "../bilesenler/ikonlar.js";
import { ayarlar } from "../durum/ayarlar.js";

const ILK_BAKIS = 20 * 1000;
const BAKIS_ARASI = 3 * 60 * 60 * 1000;

/** guncelleme({ fisAcik() }) -> { cip, pencere() } */
export function guncelleme({ fisAcik }) {
  let yeni = null;
  let kuruldu = false;
  // İş pencereye bağlı değildir: pencere kapatılsa da sürer, açılınca kaldığı yerden görünür.
  let suren = null; // { yazi, yuzde }
  let hata = "";
  let pencereCiz = () => {};

  const yazi = h("span", {}, "Güncelle");
  const cip = h("button.guncelle-cipi", { hidden: true, onClick: pencere }, ikonEl("indir", "ikon-k"), yazi);

  function ciz() {
    cip.hidden = !yeni && !kuruldu;
    yazi.textContent = kuruldu ? "Yeniden aç" : suren ? "Güncelleniyor" : "Güncelle";
    pencereCiz();
  }

  async function bak() {
    if (kuruldu || suren) return;
    yeni = await api.guncellemeBak();
    ciz();
  }
  // İnternet yoksa sessiz kalınır; satışı ilgilendirmez.
  const sessizBak = () => bak().catch(() => {});
  setTimeout(sessizBak, ILK_BAKIS);
  setInterval(sessizBak, BAKIS_ARASI);

  function yenidenAc() {
    if (fisAcik()) bildir("Önce açık fişi bitirin.");
    else api.yenidenBaslat();
  }

  async function denetle() {
    suren = { yazi: "Denetleniyor…" };
    ciz();
    try {
      yeni = await api.guncellemeBak();
    } catch (e) {
      hata = String(e);
    }
    suren = null;
    ciz();
  }

  async function kur() {
    suren = { yazi: "İndiriliyor…", yuzde: 0 };
    ciz();
    const sayac = setInterval(async () => {
      const y = await api.guncellemeYuzde();
      if (!suren) return;
      suren = { yazi: y < 100 ? `İndiriliyor… %${y}` : "Kuruluyor…", yuzde: y };
      ciz();
    }, 300);
    try {
      await api.guncelle();
      kuruldu = true;
      yeni = null;
    } catch (e) {
      hata = String(e);
    }
    clearInterval(sayac);
    suren = null;
    ciz();
    if (kuruldu && !fisAcik()) yenidenAc();
  }

  function bas() {
    hata = "";
    if (kuruldu) yenidenAc();
    else if (!suren) (yeni ? kur : denetle)();
    return false;
  }

  async function pencere() {
    if (kuruldu) { yenidenAc(); return; }
    const durum = h("div.durum");
    const notlar = h("ul.guncelleme-notlari");
    const cubuk = h("div.guncelleme-cubuk", {}, h("span"));
    const acilis = pencereAc({
      baslik: "Güncelleme",
      genislik: "28rem",
      icerik: h("div.guncelleme", {}, h("small", {}, `Şimdiki sürüm: ${ayarlar.surum}`), durum, cubuk, notlar),
      butonlar: [
        { yazi: "Kapat", sinif: "btn-metin", deger: null },
        { yazi: "Denetle", sinif: "btn-dolu", tikla: bas },
      ],
    });
    const dugme = [...document.querySelectorAll(".pencere-alt .btn-dolu")].pop();
    pencereCiz = () => {
      durum.textContent = hata || suren?.yazi || (kuruldu ? "Güncellendi" : yeni ? `Yeni sürüm: ${yeni.surum}` : "Program güncel");
      cubuk.hidden = suren?.yuzde == null;
      cubuk.firstChild.style.width = (suren?.yuzde ?? 0) + "%";
      if (yeni) notlar.replaceChildren(...yeni.notlar.map((n) => h("li", {}, n)));
      dugme.textContent = kuruldu ? "Yeniden aç" : yeni ? "Güncelle" : "Denetle";
      dugme.disabled = Boolean(suren);
    };
    hata = "";
    pencereCiz();
    if (!yeni && !suren) denetle();
    await acilis;
    pencereCiz = () => {};
  }

  return { cip, pencere };
}
