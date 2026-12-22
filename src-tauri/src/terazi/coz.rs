//! Teraziden gelen baytları ağırlığa çevirir. Port, zaman, ayar bilmez; sadece bayt okur.
//!
//! Tanınan biçimler (CAS ailesi):
//!   1. Sorgulu yazar kasa biçimi: SOH STX STA İŞARET W5..W0 UN1 UN0 BCC ETX EOT
//!   2. CAS 22 bayt akış:          "ST,GS,<no><lamba>,<8 hane> <birim>\r\n"
//!   3. Yazıcı satırı:             "  2.580 kg\r\n"
//!   4. NCI:                       "\n00.535KG\r\nS00\r\x03"
//!
//! Kural: emin olunmayan ağırlık verilmez. Ondalık noktası olmayan, birimi bilinmeyen,
//! kontrol toplamı tutmayan ya da yarım gelen veri atılır; nokta yeri tahmin edilmez.
//! Baytlar 7 bite indirgenmiş gelmelidir (7E1 cihaz 8N1 portla da okunabilsin diye).

const SOH: u8 = 0x01;
const STX: u8 = 0x02;
const ETX: u8 = 0x03;
const EOT: u8 = 0x04;
const KASA_BOY: usize = 15;
const AKIS_BOY: usize = 22;
/// Satır biçimlerinde bundan uzun satır ağırlık olamaz.
const SATIR_EN_UZUN: usize = 40;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Okuma {
    /// kararli: terazi söylüyorsa Some; söylemeyen biçimlerde None.
    Agirlik { gram: i64, kararli: Option<bool> },
    /// Terazi aşırı yük bildirdi.
    AsiriYuk,
}

/// Tamponun başından okunabilen ilk ölçümü alır, okunan kısmı tampondan siler.
/// Yarım veri tamponda bırakılır; tanınmayan veri atılır.
pub fn sonraki(tampon: &mut Vec<u8>) -> Option<Okuma> {
    loop {
        match adim(tampon) {
            Adim::Okundu(n, o) => {
                tampon.drain(..n);
                return Some(o);
            }
            Adim::At(n) => {
                tampon.drain(..n);
            }
            Adim::Bekle => return None,
        }
    }
}

enum Adim {
    Okundu(usize, Okuma),
    /// Baştaki n bayt işe yaramaz.
    At(usize),
    /// Devamı gelmeden karar verilemez.
    Bekle,
}

fn adim(t: &[u8]) -> Adim {
    let Some(&ilk) = t.first() else { return Adim::Bekle };
    if ilk == SOH {
        if t.len() < KASA_BOY {
            return if t.get(1).is_some_and(|&b| b != STX) { Adim::At(1) } else { Adim::Bekle };
        }
        return match kasa(&t[..KASA_BOY]) {
            Some(o) => Adim::Okundu(KASA_BOY, o),
            None => Adim::At(1),
        };
    }
    if akis_basi(t) && t.len() < 9 {
        return Adim::Bekle;
    }
    // 9. bayt virgülse 22 baytlık biçimdir; değilse aynı başlıklı kısa satırdır, aşağıda okunur.
    if akis_basi(t) && t[8] == b',' {
        if t.len() < AKIS_BOY {
            return Adim::Bekle;
        }
        return match akis(&t[..AKIS_BOY]) {
            Some(o) => Adim::Okundu(AKIS_BOY, o),
            None => Adim::At(1),
        };
    }
    // Akış başlığının ("ST,GS,") ilk harfleri gelmiş olabilir.
    if t.len() < 6 && [b"ST,GS,", b"ST,NT,", b"US,GS,", b"US,NT,", b"OL,GS,", b"OL,NT,"].iter().any(|b| b.starts_with(t)) {
        return Adim::Bekle;
    }
    if matches!(ilk, b'\r' | b'\n' | STX | ETX | EOT) {
        return Adim::At(1);
    }
    // Satır: sonuna kadar gelmesini bekle. Satır içinde başka biçimin başı varsa oraya atla.
    for (i, &b) in t.iter().enumerate() {
        if b == b'\r' || b == b'\n' {
            return match satir(&t[..i]) {
                Some((gram, None)) => nci_durumu(t, i, gram),
                Some((gram, k)) => Adim::Okundu(i + 1, Okuma::Agirlik { gram, kararli: k }),
                None => Adim::At(i + 1),
            };
        }
        if i > 0 && (b == SOH || akis_basi(&t[i..])) {
            return Adim::At(i);
        }
        if i >= SATIR_EN_UZUN {
            return Adim::At(i);
        }
    }
    Adim::Bekle
}

/// Ağırlık satırından sonra NCI durum satırı ("S00") geldiyse kararlılığı ondan okur.
fn nci_durumu(t: &[u8], son: usize, gram: i64) -> Adim {
    let duz = Adim::Okundu(son + 1, Okuma::Agirlik { gram, kararli: None });
    let bas = son + t[son..].iter().take_while(|b| matches!(b, b'\r' | b'\n')).count();
    let kalan = &t[bas..];
    if kalan.first() != Some(&b'S') || matches!(kalan.get(1), Some(b'T')) {
        return duz;
    }
    if kalan.len() < 4 {
        return Adim::Bekle;
    }
    let (b1, b2) = (kalan[1], kalan[2]);
    if b1 & 0xF0 != 0x30 || b2 & 0xF0 != 0x30 {
        return duz;
    }
    let okuma = if b2 & 0b10 != 0 {
        Okuma::AsiriYuk
    } else {
        Okuma::Agirlik { gram, kararli: Some(b1 & 1 == 0 && b2 & 1 == 0) }
    };
    Adim::Okundu(bas + 3, okuma)
}

/* ---------- 1. Sorgulu yazar kasa biçimi ---------- */

fn kasa(t: &[u8]) -> Option<Okuma> {
    if t[1] != STX || t[13] != ETX || t[14] != EOT {
        return None;
    }
    // Belgelerde toplamın STX'i içerip içermediği açık değil; bilinen iki hesap da kabul edilir.
    let xor = |x: &[u8]| x.iter().fold(0u8, |a, b| a ^ b) & 0x7F;
    if t[12] != xor(&t[2..12]) && t[12] != xor(&t[1..12]) {
        return None;
    }
    let (durum, isaret, sayi, birim) = (t[2], t[3], &t[4..10], &t[10..12]);
    if isaret == b'F' || sayi.iter().all(|&b| b == b'F') {
        return Some(Okuma::AsiriYuk);
    }
    let kararli = match durum {
        b'S' => true,
        b'U' => false,
        _ => return None,
    };
    let mutlak = grama(std::str::from_utf8(sayi).ok()?, std::str::from_utf8(birim).ok()?)?;
    let gram = match isaret {
        b' ' | b'+' => mutlak,
        b'-' => -mutlak,
        _ => return None,
    };
    Some(Okuma::Agirlik { gram, kararli: Some(kararli) })
}

/* ---------- 2. CAS 22 bayt akış ---------- */

fn akis_basi(t: &[u8]) -> bool {
    t.len() >= 6
        && matches!(&t[..3], b"ST," | b"US," | b"OL,")
        && matches!(&t[3..6], b"GS," | b"NT,")
}

fn akis(t: &[u8]) -> Option<Okuma> {
    // 0..6 başlık, 6 cihaz no, 7 lamba, 8 virgül, 9..17 ağırlık, 17 boşluk, 18..20 birim, CR LF
    if t[8] != b',' || t[20] != b'\r' || t[21] != b'\n' {
        return None;
    }
    if &t[..2] == b"OL" {
        return Some(Okuma::AsiriYuk);
    }
    let gram = isaretli(std::str::from_utf8(&t[9..17]).ok()?, std::str::from_utf8(&t[18..20]).ok()?)?;
    Some(Okuma::Agirlik { gram, kararli: Some(&t[..2] == b"ST") })
}

/* ---------- 3 ve 4. Satır biçimleri ---------- */

/// "  2.580 kg", "00.535KG", "ST,GS,+  0.535kg" gibi satırlar.
fn satir(t: &[u8]) -> Option<(i64, Option<bool>)> {
    let s = std::str::from_utf8(t).ok()?;
    let s = s.trim_matches(|c: char| c.is_whitespace() || c.is_control());
    let (govde, kararli) = match s.split_once(',') {
        Some((d, kalan)) => {
            let k = match d {
                "ST" => true,
                "US" => false,
                _ => return None,
            };
            let kalan = kalan.strip_prefix("GS,").or_else(|| kalan.strip_prefix("NT,"))?;
            (kalan, Some(k))
        }
        None => (s, None),
    };
    let bol = govde.find(|c: char| c.is_ascii_alphabetic())?;
    let (sayi, birim) = govde.split_at(bol);
    Some((isaretli(sayi, birim)?, kararli))
}

fn isaretli(sayi: &str, birim: &str) -> Option<i64> {
    let s = sayi.trim();
    match s.strip_prefix('-') {
        Some(k) => Some(-grama(k, birim)?),
        None => grama(s.strip_prefix('+').unwrap_or(s), birim),
    }
}

/// "00.535" + "kg" -> 535. Kilogramda ondalık nokta şarttır.
fn grama(sayi: &str, birim: &str) -> Option<i64> {
    let s = sayi.trim();
    let rakam = |x: &str| x.bytes().all(|b| b.is_ascii_digit());
    match birim.trim().to_ascii_lowercase().as_str() {
        "kg" => {
            let (tam, kesir) = s.split_once('.')?;
            if kesir.is_empty() || kesir.len() > 3 || tam.len() > 6 || !rakam(tam) || !rakam(kesir) {
                return None;
            }
            let tam: i64 = if tam.is_empty() { 0 } else { tam.parse().ok()? };
            let kesir: i64 = format!("{kesir:0<3}").parse().ok()?;
            Some(tam * 1000 + kesir)
        }
        "g" if !s.is_empty() && s.len() <= 6 && rakam(s) => s.parse().ok(),
        _ => None,
    }
}

#[cfg(test)]
pub(crate) fn kasa_paketi(durum: u8, isaret: u8, sayi: &str) -> Vec<u8> {
    let mut t = vec![SOH, STX, durum, isaret];
    t.extend(sayi.as_bytes());
    t.extend(b"kg");
    let bcc = t[2..].iter().fold(0u8, |a, b| a ^ b) & 0x7F;
    t.extend([bcc, ETX, EOT]);
    t
}

#[cfg(test)]
mod testler {
    use super::*;

    fn hepsi(t: &[u8]) -> Vec<Okuma> {
        let mut v: Vec<u8> = t.iter().map(|b| b & 0x7F).collect();
        std::iter::from_fn(|| sonraki(&mut v)).collect()
    }
    fn a(gram: i64, kararli: Option<bool>) -> Okuma {
        Okuma::Agirlik { gram, kararli }
    }

    #[test]
    fn kasa_bicimi() {
        assert_eq!(hepsi(&kasa_paketi(b'S', b' ', "00.535")), vec![a(535, Some(true))]);
        assert_eq!(hepsi(&kasa_paketi(b'U', b'-', " 1.250")), vec![a(-1250, Some(false))]);
        assert_eq!(hepsi(&kasa_paketi(b'S', b'F', "FFFFFF")), vec![Okuma::AsiriYuk]);
        // Önünde ACK ve çöp, arkasında ikinci paket.
        let mut t = vec![0x06];
        t.extend(kasa_paketi(b'S', b' ', "12.345"));
        t.extend(kasa_paketi(b'S', b' ', "00.000"));
        assert_eq!(hepsi(&t), vec![a(12345, Some(true)), a(0, Some(true))]);
    }

    #[test]
    fn bozuk_paket_agirlik_vermez() {
        let mut t = kasa_paketi(b'S', b' ', "00.535");
        t[7] = b'9'; // tek hane bozuldu, kontrol toplamı tutmaz
        assert!(hepsi(&t).is_empty());
        // Noktasız ağırlıkta nokta yeri tahmin edilmez.
        assert!(hepsi(&kasa_paketi(b'S', b' ', "000535")).is_empty());
        assert!(hepsi(b"  535 kg\r\n").is_empty());
        assert!(hepsi(b" 1.180 lb\r\n").is_empty());
        assert!(hepsi(b"\r\nMerhaba kg\r\n 1.2.3 kg\r\n").is_empty());
    }

    #[test]
    fn parca_parca_gelen_paket_tamamlaninca_okunur() {
        let p = kasa_paketi(b'S', b' ', "00.535");
        let mut t = Vec::new();
        for (i, b) in p.iter().enumerate() {
            t.push(*b);
            assert_eq!(sonraki(&mut t), (i + 1 == p.len()).then_some(a(535, Some(true))));
        }
    }

    #[test]
    fn akis_bicimi() {
        // Lamba baytı 7 bite inince satır sonu gibi görünebilir (0x8D -> CR).
        assert_eq!(hepsi(b"US,GS,\x00\x8D,000013.5 kg\r\n"), vec![a(13500, Some(false))]);
        assert_eq!(hepsi(b"ST,NT,0\xC4,  -0.250 kg\r\nST,GS,0\xC4,   0.535 kg\r\n"), vec![a(-250, Some(true)), a(535, Some(true))]);
        assert_eq!(hepsi(b"OL,GS,0\xC4,         kg\r\n"), vec![Okuma::AsiriYuk]);
        // Yarısından bağlanınca ilk satır atılır.
        assert_eq!(hepsi(b"GS,0\xC4,   9.9ST,GS,0\xC4,   0.535 kg\r\n"), vec![a(535, Some(true))]);
        assert_eq!(hepsi(b"ST,GS,+  0.535kg\r\n"), vec![a(535, Some(true))]);
    }

    #[test]
    fn satir_ve_nci() {
        assert_eq!(hepsi(b"  2.580 kg\r\n  0.000 kg\r\n"), vec![a(2580, None), a(0, None)]);
        assert_eq!(hepsi(b"\n00.535KG\r\nS00\r\x03"), vec![a(535, Some(true))]);
        assert_eq!(hepsi(b"\n00.535KG\r\nS10\r\x03"), vec![a(535, Some(false))]);
        assert_eq!(hepsi(b"\n30.535KG\r\nS02\r\x03"), vec![Okuma::AsiriYuk]);
    }

    /// Rastgele baytlar programı çökertmemeli, takmamalı.
    #[test]
    fn cop_veri_cokertmez() {
        let mut x: u32 = 12345;
        let mut t = Vec::new();
        for _ in 0..200_000 {
            x = x.wrapping_mul(1664525).wrapping_add(1013904223);
            t.push((x >> 24) as u8 & 0x7F);
            sonraki(&mut t);
            assert!(t.len() < 200);
        }
    }
}
