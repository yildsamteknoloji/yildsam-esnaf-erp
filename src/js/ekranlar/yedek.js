// Yedekleme (yönetim modunda, menüden açılır): USB seçimi ve yedekten dönme.
import { h } from "../yardimci/dom.js";
import { api } from "../veri/api.js";
import { pencereAc, bildir, sor } from "../bilesenler/pencere.js";
import { secim } from "../bilesenler/form.js";

const tarih = (ms) => new Date(ms).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export async function yedekEkrani() {
  const govde = h("div.yedek");

  async function yap(is, tamam) {
    try {
      await is();
      if (tamam) bildir(tamam);
    } catch (e) {
      bildir(String(e), { hata: true, sure: 6000 });
    }
    await ciz();
  }

  async function don(y) {
    const evet = await sor(
      `${tarih(y.zaman)} yedeğindeki ürün, stok, satış ve veresiyeler gelecek.\nŞimdiki kayıtların kopyası ayrıca saklanır.`,
      { baslik: "Bu yedeğe dönülsün mü?", evet: "Bu yedeğe dön", tehlikeli: true });
    if (!evet) return;
    try {
      await api.yedektenDon(y.yol);
      location.reload();
    } catch (e) {
      bildir(String(e), { hata: true, sure: 6000 });
    }
  }

  async function ciz() {
    let d;
    try {
      d = await api.yedekDurumu();
    } catch (e) {
      govde.replaceChildren(h("p.giris-not", {}, String(e)));
      return;
    }
    const son = d.yedekler.find((y) => !y.usb);
    const secenekler = [{ deger: null, yazi: "Yok" }, ...d.bellekler.map((b) => ({ deger: b.yol, yazi: b.ad }))];
    if (d.usb && !d.usbTakili) secenekler.push({ deger: d.usb, yazi: `${d.usb.split("/").pop()} (takılı değil)` });
    govde.replaceChildren(...[
      h("div.yedek-son", {},
        h("span", {}, "Bu bilgisayarda ", h("b", {}, son ? tarih(son.zaman) : "henüz yok")),
        h("span", {}, "USB bellekte ", h("b", {}, d.usbSon ? tarih(d.usbSon) : "yok"))),
      secim({
        etiket: "USB belleğe de yedekle",
        secenekler,
        deger: d.usb,
        degisince: (yol) => yol !== d.usb && yap(() => api.yedekUsbSec(yol), yol ? "Belleğe yedek alındı." : null),
      }),
      h("p.giris-not", {}, "Yedekte müşteri bilgileri bulunur."),
      h("button.btn.btn-ton", { type: "button", onClick: () => yap(() => api.yedekSimdi(), "Yedek alındı.") }, "Şimdi yedekle"),
      d.yedekler.length ? h("div.form-etiket.yedek-baslik", {}, "Eski yedeğe dön") : null,
      h("div.yedek-liste", {}, d.yedekler.map((y) =>
        h("button.yedek-satir", { type: "button", onClick: () => don(y) },
          h("span", {}, tarih(y.zaman)), h("small", {}, y.yol.includes("oncesi-") ? "Değişiklik öncesi" : y.usb ? "USB" : "Bilgisayar")))),
    ].filter(Boolean));
  }

  await ciz();
  return pencereAc({
    baslik: "Yedekleme",
    genislik: "34rem",
    icerik: govde,
    butonlar: [{ yazi: "Tamam", sinif: "btn-dolu", deger: null }],
  });
}
