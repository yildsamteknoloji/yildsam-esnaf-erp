// Terazi ayarı ve denemesi (yönetim modunda, menüden açılır).
import { h } from "../yardimci/dom.js";
import { api } from "../veri/api.js";
import { terazi } from "../durum/terazi.js";
import { pencereAc, bildir, sor } from "../bilesenler/pencere.js";
import { secim } from "../bilesenler/form.js";

/** Tanınmayan terazide fotoğrafı çekilecek ham veri: okunur yazı ve sayı karşılığı. */
function hamYazi(ham) {
  const yazi = ham.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : "·")).join("");
  const sayi = ham.map((b) => b.toString(16).padStart(2, "0")).join(" ");
  return yazi + "\n\n" + sayi;
}

export async function teraziAyari() {
  let d;
  try {
    d = await api.teraziDurumu();
  } catch (e) {
    bildir(String(e), { hata: true });
    return;
  }

  const agirlik = h("div.agirlik.sayi", {}, "—");
  const durum = h("div.durum");
  const hata = h("div.terazi-hata", { hidden: true });
  const ham = h("pre.terazi-ham", { hidden: true });
  const girisler = d.portlar.length
    ? secim({
      etiket: "Terazi girişi",
      secenekler: d.portlar.map((p) => ({ deger: p.yol, yazi: p.ad })),
      deger: d.ayar?.port ?? (d.portlar.length === 1 ? d.portlar[0].yol : undefined),
    })
    : h("p.giris-not", {}, "Bilgisayarda terazi girişi bulunamadı. Kabloyu takıp bu pencereyi yeniden açın.");

  const gecmis = h("pre.terazi-ham", { hidden: true }, d.gecmis.join("\n"));

  let araniyor = false;
  const birak = terazi.abone((o) => {
    if (araniyor) return;
    agirlik.textContent = o.bagli ? (o.agirlik || 0).toFixed(3).replace(".", ",") + " kg" : "—";
    durum.textContent = o.neden || (o.kararli ? "Ağırlık sabit" : "Tartılıyor…");
  });

  const ara = async (e) => {
    const dugme = e.currentTarget;
    const port = girisler.deger?.();
    if (araniyor) return;
    if (!port) { bildir("Önce girişi seçin."); return; }
    araniyor = true;
    dugme.disabled = true;
    hata.hidden = ham.hidden = true;
    agirlik.textContent = "—";
    durum.textContent = "Terazi aranıyor, 15 saniye sürebilir…";
    try {
      const s = await api.teraziBul(port);
      if (s.hata) {
        hata.textContent = s.hata;
        hata.hidden = false;
        if (s.ham.length) { ham.textContent = hamYazi(s.ham); ham.hidden = false; }
        durum.textContent = "Bulunamadı";
      } else {
        durum.textContent = "Terazi bulundu";
        bildir("Terazi kaydedildi.", { sure: 6000 });
      }
    } catch (x) {
      hata.textContent = String(x);
      hata.hidden = false;
      durum.textContent = "";
    } finally {
      araniyor = false;
      dugme.disabled = false;
    }
  };

  const kaldir = async () => {
    if (!(await sor("Kilolar elle yazılacak.", { baslik: "Terazi kaldırılsın mı?", evet: "Kaldır" }))) return false;
    try {
      await api.teraziKaldir();
    } catch (e) {
      bildir(String(e), { hata: true });
      return false;
    }
    bildir("Terazi kaldırıldı.");
  };

  await pencereAc({
    baslik: "Terazi",
    genislik: "34rem",
    icerik: h("div.terazi-ayari", {},
      h("div.tarti-gosterge", {}, agirlik, durum),
      girisler,
      d.portlar.length ? h("button.btn.btn-ton", { type: "button", onClick: ara }, "Teraziyi bul") : null,
      hata, ham, gecmis),
    butonlar: [
      d.ayar ? { yazi: "Teraziyi kaldır", sinif: "btn-sil", tikla: kaldir } : null,
      d.gecmis.length ? { yazi: "Geçmiş", sinif: "btn-metin", tikla: () => { gecmis.hidden = !gecmis.hidden; return false; } } : null,
      { yazi: "Tamam", sinif: "btn-dolu", deger: null },
    ].filter(Boolean),
  });
  birak();
}
