// Veresiye defteri: müşteri seçme, yeni müşteri, hesap dökümü ve ödeme alma.
import { h } from "../yardimci/dom.js";
import { paraYaz, paraDuz, paraOku, trKucuk } from "../yardimci/bicim.js";
import { tcGecerli, tcGizle } from "../yardimci/kimlik.js";
import { pencereAc, bildir, sor } from "../bilesenler/pencere.js";
import { alan, sirala } from "../bilesenler/form.js";
import { ikonEl } from "../bilesenler/ikonlar.js";
import { klavyeKapat, sayiTuslari } from "../bilesenler/tuslar.js";
import { api } from "../veri/api.js";
import { mod } from "../durum/mod.js";
import { tarihYaz } from "./fiyat_gecmisi.js";
import { posaAnahtari } from "./odeme.js";

const enSonPencere = () => [...document.querySelectorAll(".pencere")].pop();

function bakiyeYazi(b) {
  if (b > 0) return h("span.bakiye.borc.sayi", {}, paraYaz(b));
  if (b < 0) return h("span.bakiye.alacak.sayi", {}, paraYaz(-b) + " fazla");
  return h("span.bakiye.sifir", {}, "Borcu yok");
}

/** Müşteri listesi + arama. secince(m) ile seçim döner. */
function musteriListesi(musteriler, secince) {
  const arama = alan({ etiket: "", yerTutucu: "İsim, telefon ya da T.C. ile ara" });
  arama.classList.add("arama-alani");
  const liste = h("div.musteri-liste");
  const ciz = () => {
    const a = trKucuk(arama.deger());
    const bulunan = musteriler
      .filter((m) => !a || trKucuk(m.adSoyad).includes(a) || (m.telefon || "").includes(a) || (m.tc || "").startsWith(a))
      .sort((x, y) => (y.bakiye > 0) - (x.bakiye > 0) || x.adSoyad.localeCompare(y.adSoyad, "tr"));
    liste.replaceChildren(...(bulunan.length ? bulunan.map((m) =>
      h("button.musteri-satir", { type: "button", onClick: () => secince(m) },
        h("span.avatar", {}, m.adSoyad.slice(0, 1)),
        h("span.bilgi", {}, h("b", {}, m.adSoyad), h("small", {}, [m.telefon, m.tc ? "TC " + tcGizle(m.tc) : null].filter(Boolean).join(" · ") || "—")),
        bakiyeYazi(m.bakiye))) : [h("div.izgara-bos", {}, musteriler.length ? "Bu isimde müşteri yok." : "Henüz veresiye müşterisi yok.")]));
  };
  arama.girdi.addEventListener("input", ciz);
  ciz();
  return { arama, liste };
}

/** Fişe müşteri seçer (ya da yenisini açar). Dönüş: müşteri | null */
export async function musteriSec() {
  const musteriler = await api.musteriler();
  let pencere;
  const { arama, liste } = musteriListesi(musteriler, (m) => pencere.kapat(m));
  const acilis = pencereAc({
    baslik: "Müşteri seç",
    genislik: "36rem",
    icerik: h("div.musteri-sec", {}, arama, liste),
    butonlar: [
      { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
      { yazi: "Yeni müşteri", sinif: "btn-ton", deger: "yeni" },
    ],
  });
  pencere = enSonPencere();
  const sonuc = await acilis;
  klavyeKapat();
  if (sonuc === "yeni") return musteriFormu(null, { aramaMetni: arama.deger() });
  return sonuc;
}

/** Yeni müşteri ya da düzenleme. Dönüş: müşteri | "silindi" | null */
export async function musteriFormu(musteri = null, { aramaMetni = "" } = {}) {
  const ad = alan({ etiket: "Adı soyadı", deger: musteri?.adSoyad ?? (/^\d/.test(aramaMetni) ? "" : aramaMetni) });
  const telefon = alan({ etiket: "Telefon", tur: "rakam", deger: musteri?.telefon ?? "", yerTutucu: "05xx xxx xx xx", enUzun: 14 });
  const tc = alan({ etiket: "T.C. kimlik no", tur: "rakam", deger: musteri?.tc ?? "", yerTutucu: "11 hane", enUzun: 11,
    ipucu: "İcra takibi için gerekir." });
  const adres = alan({ etiket: "Adres", deger: musteri?.adres ?? "" });
  const not = alan({ etiket: "Not", deger: musteri?.aciklama ?? "", yerTutucu: "Örn. toptan müşteri, Erzurum" });
  sirala(ad, telefon, tc, adres, not);

  const butonlar = [];
  if (musteri && mod.yonetim) butonlar.push({ yazi: "Sil", sinif: "btn-metin tehlike", deger: "sil" });
  butonlar.push({ yazi: "Vazgeç", sinif: "btn-metin", deger: null });
  butonlar.push({
    yazi: "Kaydet", sinif: "btn-dolu",
    tikla: async () => {
      if (ad.deger().split(/\s+/).filter(Boolean).length < 2) { ad.hata("Adını ve soyadını yazın."); return false; }
      if (tc.deger() && !tcGecerli(tc.deger())) { tc.hata("T.C. kimlik numarası geçersiz."); return false; }
      try {
        const m = await api.musteriKaydet({
          id: musteri?.id ?? null,
          adSoyad: ad.deger(),
          telefon: telefon.deger() || null,
          tc: tc.deger() || null,
          adres: adres.deger() || null,
          aciklama: not.deger() || null,
        });
        klavyeKapat();
        return m;
      } catch (e) {
        const metin = String(e);
        if (metin.includes("T.C.")) tc.hata(metin); else bildir(metin, { hata: true, sure: 6000 });
        return false;
      }
    },
  });
  const acilis = pencereAc({
    baslik: musteri ? "Müşteriyi düzenle" : "Yeni müşteri",
    genislik: "46rem",
    icerik: h("div", {},
      h("div.form-iki-sutun", {}, h("div.form-sutun", {}, ad, telefon, tc), h("div.form-sutun", {}, adres, not)),
      h("p.kvkk-not", {}, ikonEl("kilit", "ikon-k"),
        "Bu bilgiler yalnızca borç takibi için bu bilgisayarda saklanır.")),
    butonlar,
  });
  setTimeout(() => ad.girdi.focus(), 30);
  const sonuc = await acilis;
  klavyeKapat();
  if (sonuc === "sil") {
    if (!(await sor(`“${musteri.adSoyad}” silinsin mi?`, { baslik: "Müşteriyi sil", evet: "Sil", tehlikeli: true }))) return null;
    try {
      await api.musteriSil(musteri.id);
      return "silindi";
    } catch (e) {
      bildir(String(e), { hata: true, sure: 6000 });
      return null;
    }
  }
  return sonuc;
}

/** Veresiye satışını onaylatır: kimin hesabına, eski ve yeni borç. */
export function veresiyeOnay(musteri, toplam) {
  return sor(
    `${musteri.adSoyad} hesabına ${paraYaz(toplam)} yazılacak.\n\n` +
    `Önceki borç: ${paraYaz(Math.max(0, musteri.bakiye))}\nYeni borç: ${paraYaz(musteri.bakiye + toplam)}`,
    { baslik: "Veresiye", evet: "Hesaba yaz" });
}

/** Müşteriden borç ödemesi alır. Dönüş: güncel müşteri | null */
export async function tahsilatAl(musteri) {
  const girdi = h("input.sayi", { inputmode: "none", autocomplete: "off", placeholder: "0,00" });
  const sonuc = h("div.sonuc-satir.sayi");
  girdi.addEventListener("input", () => {
    const t = paraOku(girdi.value);
    sonuc.className = "sonuc-satir sayi";
    if (t === null) { sonuc.textContent = ""; return; }
    sonuc.textContent = "Kalan borç  " + paraYaz(musteri.bakiye - t);
    sonuc.classList.add(musteri.bakiye - t > 0 ? "eksik" : "iyi");
  });
  const posa = posaAnahtari();
  const icerik = h("div", {},
    h("div.buyuk-gosterge", {}, h("span.etiket", {}, `${musteri.adSoyad} · borç`), h("span.tutar.sayi", {}, paraYaz(Math.max(0, musteri.bakiye)))),
    h("div.odeme-ekrani", {},
      h("div", {}, h("div.alan", {}, h("label", {}, "Alınan"), girdi, h("span.birim", {}, "₺")), sonuc, sayiTuslari(() => girdi)),
      h("div.kupurler", {},
        musteri.bakiye > 0 ? h("button.btn.btn-ton", {
          type: "button",
          onClick: () => { girdi.value = paraDuz(musteri.bakiye); girdi.dispatchEvent(new Event("input")); },
        }, "Borcun tamamı") : null)),
    posa);
  const acilis = pencereAc({
    baslik: "Ödeme al",
    genislik: "40rem",
    icerik,
    butonlar: [
      { yazi: "Vazgeç", sinif: "btn-metin", deger: null },
      {
        yazi: "Ödemeyi kaydet", sinif: "btn-yesil",
        tikla: async () => {
          const t = paraOku(girdi.value);
          if (!(t > 0)) { girdi.focus(); return false; }
          try {
            return await api.tahsilat(musteri.id, t, null, posa?.deger() ?? false);
          } catch (e) {
            bildir(String(e), { hata: true });
            return false;
          }
        },
      },
    ],
  });
  setTimeout(() => girdi.focus(), 30);
  const m = await acilis;
  if (m) bildir(`${paraYaz(paraOku(girdi.value))} ödeme kaydedildi. Kalan: ${paraYaz(Math.max(0, m.bakiye))}`);
  return m;
}

/** Bir müşterinin hesap dökümü. */
async function musteriDetay(musteri) {
  const hareketler = await api.musteriHareketleri(musteri.id);
  const bilgi = h("div.musteri-ust", {},
    h("span.avatar.buyuk", {}, musteri.adSoyad.slice(0, 1)),
    h("div.bilgi", {},
      h("b", {}, musteri.adSoyad),
      h("small", {}, [musteri.telefon, musteri.tc ? "TC " + (mod.yonetim ? musteri.tc : tcGizle(musteri.tc)) : null, musteri.adres]
        .filter(Boolean).join(" · ") || "—")),
    h("div.toplam-blok", {}, h("span.etiket", {}, "Kalan borç"), bakiyeYazi(musteri.bakiye)));
  const liste = h("div.gecmis-liste", {}, hareketler.length ? hareketler.map((x) =>
    h("div.gecmis-satir", {},
      h("span.tarih.sayi", {}, tarihYaz(x.zaman)),
      h("span.kaynak", {}, x.tur === "borc" ? (x.aciklama || "Veresiye") : ("Ödeme" + (x.aciklama ? " · " + x.aciklama : ""))),
      h("span"),
      h("span.tutar.sayi" + (x.tur === "borc" ? ".borc" : ".odeme"), {}, (x.tur === "borc" ? "+" : "−") + paraYaz(x.tutar))))
    : [h("div.izgara-bos", {}, "Hareket yok.")]);
  const butonlar = [];
  if (mod.yonetim) butonlar.push({ yazi: "Düzenle", sinif: "btn-metin", deger: "duzenle" });
  butonlar.push({ yazi: "Kapat", sinif: "btn-metin", deger: null });
  butonlar.push({ yazi: "Ödeme al", sinif: "btn-yesil", deger: "odeme" });
  const sonuc = await pencereAc({ baslik: "Hesap dökümü", genislik: "40rem", icerik: h("div", {}, bilgi, liste), butonlar });
  if (sonuc === "odeme") {
    const m = await tahsilatAl(musteri);
    return musteriDetay(m || musteri);
  }
  if (sonuc === "duzenle") {
    const m = await musteriFormu(musteri);
    if (m === "silindi") return;
    return musteriDetay(m || musteri);
  }
}

/** Menüden açılan veresiye defteri. */
export async function veresiyeDefteri() {
  for (;;) {
    const musteriler = await api.musteriler();
    const toplamBorc = musteriler.reduce((t, m) => t + Math.max(0, m.bakiye), 0);
    let pencere;
    const { arama, liste } = musteriListesi(musteriler, (m) => pencere.kapat({ m }));
    const acilis = pencereAc({
      baslik: "Veresiye defteri",
      genislik: "40rem",
      icerik: h("div.musteri-sec", {},
        h("div.defter-ozet", {}, h("span", {}, `${musteriler.filter((m) => m.bakiye > 0).length} borçlu müşteri`),
          h("span", {}, "Toplam alacak ", h("b.sayi", {}, paraYaz(toplamBorc)))),
        arama, liste),
      butonlar: [
        { yazi: "Kapat", sinif: "btn-metin", deger: null },
        { yazi: "Yeni müşteri", sinif: "btn-ton", deger: { yeni: true } },
      ],
    });
    pencere = enSonPencere();
    const sonuc = await acilis;
    klavyeKapat();
    if (!sonuc) return;
    if (sonuc.yeni) await musteriFormu(null);
    else await musteriDetay(sonuc.m);
  }
}
