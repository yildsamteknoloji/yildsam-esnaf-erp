// Tartılan ürün. Kilo, tutar ve fişin toplamı canlı görünür, "Ekle" denince fişe girer.
//   Dara al     : terazide ne varsa düşülür, yalnız üstüne konan tartılır.
//   Aynı poşet  : fişe son giren tartım düşülür; ürünler aynı poşette karıştırılabilir.
// Dara yalnız bu pencere açıkken geçerlidir; unutulup sonraki müşteriye kalmaz.
import { h } from "../yardimci/dom.js";
import { paraYaz, miktarOku, tutarHesapla } from "../yardimci/bicim.js";
import { pencereAc } from "../bilesenler/pencere.js";
import { tamAd } from "../yardimci/urun.js";
import { sayiTuslari } from "../bilesenler/tuslar.js";
import { ikonEl } from "../bilesenler/ikonlar.js";
import { terazi } from "../durum/terazi.js";
import { sepet } from "../durum/sepet.js";

const YAKIN = 0.004;       // terazinin bir iki gramlık oynaması fark sayılmaz (kg)

const gram = (kg) => Math.round(kg * 1000) / 1000;
const kgYaz = (kg) => (kg < 0 ? "−" : "") + Math.abs(kg).toFixed(3).replace(".", ",") + " kg";

/** Promise<{ miktar (kg), brut (terazideki toplam kg, elle yazıldıysa null) } | null> */
export function tart(urun) {
  const fiyat = sepet.fiyatiNe(urun);
  const ara = sepet.araToplam;
  const oncekiBrut = sepet.sonBrut;

  let dara = 0;
  let bekliyor = false;       // "Ekle" dendi, ağırlığın oturması bekleniyor
  let elle = false;
  let elleSecildi = false;    // kullanıcı kendisi mi istedi, yoksa terazi susunca mı açıldı

  /* ---------- Görünüm ---------- */
  const agirlik = h("div.agirlik.sayi");
  const durum = h("div.durum");
  const tutar = h("div.tutar.sayi");
  const daraCipi = h("button.dara-cipi.sayi", { type: "button", "aria-label": "Darayı kaldır", onClick: () => daraYap(0) });
  const daraBtn = h("button.btn.btn-ton", { type: "button", onClick: () => daraYap(terazi.son.agirlik) }, "Dara al");
  const posetBtn = h("button.btn.btn-ton", { type: "button", onClick: () => daraYap(oncekiBrut) }, "Aynı poşet");
  const girdi = h("input.sayi", { inputmode: "none", placeholder: "0,000", autocomplete: "off" });

  const canliBolum = h("div", {},
    h("div.tarti-gosterge", {}, agirlik, durum, tutar, daraCipi),
    h("div.tarti-dugmeler", {}, daraBtn, posetBtn));
  const elleBolum = h("div", {},
    h("div.alan", {}, h("label", {}, "Ağırlık"), girdi, h("span.birim", {}, "kg")),
    sayiTuslari(() => girdi));

  const toplam = h("b.sayi");
  const toplamSatiri = h("div.tarti-toplam", {}, h("span", {}, "Fiş toplamı"), toplam);

  /* ---------- Hesap ---------- */
  const net = () => gram(terazi.son.agirlik - dara);

  function toplamCiz(kg) {
    toplam.textContent = paraYaz(ara + (kg > 0 ? tutarHesapla(fiyat, kg) : 0));
  }

  function ciz() {
    canliBolum.hidden = elle;
    elleBolum.hidden = !elle;
    elleBtn.textContent = elle ? "Teraziden al" : "Elle yaz";
    ekleBtn.textContent = bekliyor ? "Bekleyin…" : "Ekle";
    if (elle) { toplamCiz(miktarOku(girdi.value) || 0); return; }

    const o = terazi.son;
    const kg = net();
    daraCipi.hidden = dara === 0;
    daraCipi.replaceChildren(`Dara ${kgYaz(dara)}`, ikonEl("kapat", "ikon-k"));
    daraBtn.disabled = !(o.bagli && o.kararli && o.agirlik > 0);
    posetBtn.hidden = !oncekiBrut || dara === oncekiBrut;
    // Terazide hâlâ fişe girmiş olan tartım duruyor.
    const fisteki = Boolean(oncekiBrut) && dara === 0 && o.bagli && Math.abs(o.agirlik - oncekiBrut) <= YAKIN;
    posetBtn.classList.toggle("oneri-dugme", fisteki);
    ekleBtn.disabled = !(o.bagli && kg > 0);
    if (!o.bagli) {
      agirlik.textContent = "—";
      tutar.textContent = "";
      durum.textContent = o.neden || "Terazi yanıt vermiyor";
      toplamCiz(0);
      return;
    }
    agirlik.textContent = kgYaz(kg);
    tutar.textContent = kg > 0 ? paraYaz(tutarHesapla(fiyat, kg)) : "";
    durum.textContent = o.neden || (fisteki ? "Bu tartım fişte var" : kg <= 0 ? "Ürünü teraziye koyun" : o.kararli ? "Sabit" : "Tartılıyor…");
    toplamCiz(kg);
  }

  /* ---------- İşlemler ---------- */
  function daraYap(kg) { dara = gram(kg); bekliyor = false; ciz(); }

  function elleYap(acik, secildi) {
    elle = acik;
    elleSecildi = secildi;
    bekliyor = false;
    ciz();
    if (elle) { girdi.focus(); girdi.select(); }
  }

  const bitir = () => pencere.kapat({ miktar: net(), brut: gram(terazi.son.agirlik) });

  function ekle() {
    if (elle) {
      const m = miktarOku(girdi.value);
      return m > 0 ? { miktar: m, brut: null } : false;
    }
    if (!terazi.son.bagli || net() <= 0) return false;
    if (terazi.son.kararli) { bitir(); return false; }
    bekliyor = !bekliyor;     // oturunca kendiliğinden eklenir; ikinci dokunuş vazgeçirir
    ciz();
    return false;
  }

  /* ---------- Pencere ---------- */
  const sonuc = pencereAc({
    baslik: tamAd(urun),
    genislik: "32rem",
    icerik: h("div.tarti-ekrani", {}, canliBolum, elleBolum, toplamSatiri),
    butonlar: [
      { yazi: "Elle yaz", sinif: "btn-metin", tikla: () => { elleYap(!elle, true); return false; } },
      { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
      { yazi: "Ekle", sinif: "btn-dolu", tikla: ekle },
    ],
  });
  const pencere = [...document.querySelectorAll(".pencere")].pop();
  pencere.classList.add("tarti-penceresi");
  pencere.querySelector("h2").append(h("small.sayi", {}, `${paraYaz(fiyat)} / kg`));
  const [elleBtn, , ekleBtn] = pencere.querySelectorAll(".pencere-alt .btn");
  girdi.addEventListener("input", ciz);
  if (!terazi.son.bagli) elleYap(true, false);

  const birak = terazi.abone((o) => {
    // Terazi geri geldiyse ve henüz elle bir şey yazılmadıysa canlı tartıya dönülür.
    if (elle && !elleSecildi && o.bagli && !girdi.value) elle = false;
    if (bekliyor && (!o.bagli || net() <= 0)) bekliyor = false;
    if (bekliyor && o.kararli) { bitir(); return; }
    if (!elle) ciz();
  });
  ciz();
  return sonuc.finally(birak);
}
