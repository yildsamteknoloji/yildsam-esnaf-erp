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
  const yazi = h("span", {}, "Güncelle");
  const cip = h("button.guncelle-cipi", { hidden: true, onClick: pencere }, ikonEl("indir", "ikon-k"), yazi);

  const cipCiz = () => {
    cip.hidden = !yeni && !kuruldu;
    yazi.textContent = kuruldu ? "Yeniden aç" : "Güncelle";
  };

  async function bak() {
    if (kuruldu) return;
    yeni = await api.guncellemeBak();
    cipCiz();
  }
  // İnternet yoksa sessiz kalınır; satışı ilgilendirmez.
  const sessizBak = () => bak().catch(() => {});
  setTimeout(sessizBak, ILK_BAKIS);
  setInterval(sessizBak, BAKIS_ARASI);

  function yenidenAc() {
    if (fisAcik()) {
      bildir("Önce açık fişi bitirin.");
      return false;
    }
    api.yenidenBaslat();
    return false;
  }

  async function pencere() {
    if (kuruldu) { yenidenAc(); return; }
    const durum = h("div.durum");
    const notlar = h("ul.guncelleme-notlari");
    const cubuk = h("div.guncelleme-cubuk", { hidden: true }, h("span"));
    let mesgul = false;

    const ciz = () => {
      durum.textContent = yeni ? `Yeni sürüm: ${yeni.surum}` : "Program güncel";
      notlar.replaceChildren(...(yeni?.notlar || []).map((n) => h("li", {}, n)));
      dugme.textContent = yeni ? "Güncelle" : "Denetle";
    };

    async function bas() {
      if (kuruldu) return yenidenAc();
      if (mesgul) return false;
      mesgul = true;
      dugme.disabled = true;
      let sayac = null;
      try {
        if (!yeni) {
          durum.textContent = "Bakılıyor…";
          await bak();
          ciz();
        } else {
          cubuk.hidden = false;
          sayac = setInterval(async () => {
            const y = await api.guncellemeYuzde();
            if (!sayac) return;
            cubuk.firstChild.style.width = y + "%";
            durum.textContent = y < 100 ? `İndiriliyor… %${y}` : "Kuruluyor…";
          }, 300);
          await api.guncelle();
          kuruldu = true;
          yeni = null;
          cipCiz();
          durum.textContent = "Güncellendi";
          dugme.textContent = "Yeniden aç";
          if (!fisAcik()) yenidenAc();
        }
      } catch (e) {
        durum.textContent = String(e);
      } finally {
        clearInterval(sayac);
        sayac = null;
        cubuk.hidden = true;
        mesgul = false;
        dugme.disabled = false;
      }
      return false;
    }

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
    ciz();
    if (!yeni) bas();
    await acilis;
  }

  return { cip, pencere };
}
