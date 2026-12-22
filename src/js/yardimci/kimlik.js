// T.C. kimlik numarası: doğrulama ve ekranda gizleme.

/** Resmî kural: 11 hane, ilk hane 0 olamaz, son iki hane kontrol hanesidir. */
export function tcGecerli(tc) {
  if (!/^[1-9]\d{10}$/.test(tc || "")) return false;
  const d = [...tc].map(Number);
  const tek = d[0] + d[2] + d[4] + d[6] + d[8];
  const cift = d[1] + d[3] + d[5] + d[7];
  const h10 = (tek * 7 + 90 - cift) % 10;
  const h11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d[9] === h10 && d[10] === h11;
}

/** 12345678901 -> 123•••••901 (satış ekranında tamamı görünmez). */
export function tcGizle(tc) {
  return tc ? tc.slice(0, 3) + "•••••" + tc.slice(-3) : "";
}
