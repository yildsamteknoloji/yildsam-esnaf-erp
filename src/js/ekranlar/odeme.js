// Nakit ödeme penceresi: alınan para yazılır, para üstü gösterilir.
import { h } from "../yardimci/dom.js";
import { paraYaz, paraDuz, paraOku } from "../yardimci/bicim.js";
import { pencereAc, sor } from "../bilesenler/pencere.js";
import { sayiTuslari } from "../bilesenler/tuslar.js";
import { anahtar } from "../bilesenler/form.js";
import { ayarlar } from "../durum/ayarlar.js";

const KUPURLER = [10, 20, 50, 100, 200, 500, 1000, 2000];

/** "Posa gönder" anahtarı: nakit satışta ve veresiye tahsilatında ortak. Dükkânda yazar kasa yoksa null. */
export function posaAnahtari() {
  if (!ayarlar.yazarKasa) return null;
  const posa = anahtar({ etiket: "Posa gönder", acik: true });
  posa.classList.add("posa-anahtari");
  posa.addEventListener("pointerdown", (e) => e.preventDefault()); // odak tutar kutusunda kalsın, Enter çalışsın
  return posa;
}

/** Promise<{ alinan, posa } | null>. posa: satış yazar kasaya gönderilsin mi (her satışta açık başlar). */
export function nakitAl(toplam) {
  const girdi = h("input.sayi", { inputmode: "none", placeholder: "0,00", autocomplete: "off" });
  const sonuc = h("div.sonuc-satir.sayi");

  const hesapla = () => {
    const alinan = paraOku(girdi.value);
    sonuc.className = "sonuc-satir sayi";
    if (alinan === null) { sonuc.textContent = ""; return null; }
    const fark = alinan - toplam;
    if (fark >= 0) {
      sonuc.textContent = "Para üstü  " + paraYaz(fark);
      sonuc.classList.add("iyi");
    } else {
      sonuc.textContent = "Eksik  " + paraYaz(-fark);
      sonuc.classList.add("eksik");
    }
    return alinan;
  };
  girdi.addEventListener("input", hesapla);

  const koy = (kurus) => {
    girdi.value = paraDuz(kurus);
    girdi.dispatchEvent(new Event("input"));
    girdi.focus();
  };

  const kupurler = KUPURLER.filter((tl) => tl * 100 > toplam).slice(0, 4);

  const posa = posaAnahtari();

  const icerik = h("div", {},
    h("div.buyuk-gosterge", {}, h("span.etiket", {}, "Fiş toplamı"), h("span.tutar.sayi", {}, paraYaz(toplam))),
    h("div.odeme-ekrani", {},
      h("div", {},
        h("div.alan", {}, h("label", {}, "Alınan"), girdi, h("span.birim", {}, "₺")),
        sonuc,
        sayiTuslari(() => girdi)),
      h("div.kupurler", {},
        h("button.btn.btn-ton", { onClick: () => koy(toplam) }, "Tam para"),
        kupurler.map((tl) => h("button.btn.btn-cerceve.sayi", { onClick: () => koy(tl * 100) }, `${tl} ₺`)))),
    posa);

  const bitir = async () => {
    const alinan = hesapla();
    if (alinan !== null && alinan < toplam) {
      await sor("Alınan para fiş toplamından az.", { baslik: "Eksik ödeme", evet: "Tamam", hayir: "" });
      return false;
    }
    return { alinan, posa: posa?.deger() ?? false };
  };

  girdi.addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.querySelector(".pencere .btn-yesil")?.click();
  });

  return pencereAc({
    baslik: "Nakit ödeme",
    genislik: "40rem",
    icerik,
    butonlar: [
      { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
      { yazi: "Satışı bitir", sinif: "btn-yesil", tikla: bitir },
    ],
  });
}

/** Kart ödemesi onayı. Promise<boolean> */
export async function kartOnay(toplam) {
  return sor(`Kartla ${paraYaz(toplam)} tahsil edilecek.`, {
    baslik: "Kart ile ödeme",
    evet: "Ödeme alındı",
    hayir: "Vazgeç",
  });
}
