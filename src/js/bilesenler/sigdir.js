// Ürün kutularını kaydırma gerektirmeyecek şekilde ekrana sığdırır.
// Az ürün varsa kutular rahat boydadır; çoğaldıkça sütun, boy ve yazı kendiliğinden ayarlanır.

const RAHAT = { en: 8.4, boy: 6.2 };   // rem
const EN_AZ = { en: 5.4, boy: 2.9 };   // rem; bundan küçüğüne parmakla basmak zor, o zaman kaydırılır
const ARALIK = 0.5;                    // rem
const YAZILAR = [1, 0.94, 0.88, 0.82, 0.76]; // rem; adların sığdığı ilk boy kullanılır

/** n kutu, en x boy alana kaç sütun ve hangi boyla yerleşsin? (hepsi aynı birimde) */
export function yerlesim(n, en, boy) {
  const olc = (sutun) => {
    const satir = Math.ceil(n / sutun);
    return { sutun, en: (en - (sutun - 1) * ARALIK) / sutun, boy: (boy - (satir - 1) * ARALIK) / satir };
  };
  const rahat = Math.max(1, Math.floor((en + ARALIK) / (RAHAT.en + ARALIK)));
  const ilk = olc(rahat);
  if (ilk.boy >= RAHAT.boy) return { sutun: rahat, boy: RAHAT.boy };
  // Yazı yatay olduğundan eni boyunun iki katına yakın kutu en okunaklısıdır.
  let iyi = null;
  for (let s = 1; s <= n; s++) {
    const k = olc(s);
    if (k.en < EN_AZ.en) break;
    if (k.boy < EN_AZ.boy) continue;
    const puan = Math.min(k.en / 2, k.boy);
    if (!iyi || puan > iyi.puan) iyi = { ...k, puan };
  }
  if (!iyi) return { sutun: rahat, boy: EN_AZ.boy + 0.6 };
  return { sutun: iyi.sutun, boy: Math.min(iyi.boy, RAHAT.boy) };
}

/** İçindeki kutular değişince .sigdir() çağrılır; alanın boyu değişince kendiliğinden yenilenir. */
export function sigdirici(izgara) {
  const sigdir = () => {
    const kutular = izgara.children.length;
    if (!kutular || !izgara.clientHeight) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const s = getComputedStyle(izgara);
    const en = izgara.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const boy = izgara.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    const y = yerlesim(kutular, en / rem, boy / rem);
    izgara.style.setProperty("--sutun", y.sutun);
    izgara.style.setProperty("--kutu-boy", Math.floor(y.boy * rem * 100) / 100 + "px");
    izgara.classList.toggle("sikisik", y.boy < 6);
    izgara.classList.toggle("cok-sikisik", y.boy < 3.9);
    const adlar = [...izgara.querySelectorAll(".urun-kutu .ad")];
    for (const yazi of YAZILAR) {
      izgara.style.setProperty("--kutu-yazi", yazi + "rem");
      if (adlar.every((a) => a.scrollHeight <= a.clientHeight + 1 && a.scrollWidth <= a.clientWidth + 1)) break;
    }
  };
  let bekleyen = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(bekleyen);
    bekleyen = requestAnimationFrame(sigdir);
  }).observe(izgara);
  return sigdir;
}
