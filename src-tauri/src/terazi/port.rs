//! Bilgisayardaki seri portları (COM girişleri, USB dönüştürücüler) bulur.

use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Port {
    pub yol: String,
    pub ad: String,
}

/// Linux 32 tane ttyS dosyası açar ama çoğunun arkasında gerçek port yoktur; sadece gerçekleri döner.
pub fn portlar() -> Vec<Port> {
    let mut liste: Vec<(u8, u32, Port)> = Vec::new();
    let Ok(dizin) = fs::read_dir("/sys/class/tty") else { return Vec::new() };
    for g in dizin.flatten() {
        let ad = g.file_name().to_string_lossy().into_owned();
        let ek = |on: &str| ad.strip_prefix(on).and_then(|n| n.parse::<u32>().ok());
        if let Some(n) = ek("ttyS") {
            let tur = fs::read_to_string(g.path().join("type")).unwrap_or_default();
            if tur.trim() != "0" && !tur.trim().is_empty() {
                liste.push((0, n, Port { yol: format!("/dev/{ad}"), ad: format!("COM {}", n + 1) }));
            }
        } else if let Some(n) = ek("ttyUSB").or_else(|| ek("ttyACM")) {
            liste.push((1, n, Port { yol: kalici_yol(&ad), ad: format!("USB {}", n + 1) }));
        }
    }
    liste.sort_by_key(|x| (x.0, x.1));
    liste.into_iter().map(|x| x.2).collect()
}

/// USB dönüştürücünün numarası her takışta değişebilir; varsa değişmeyen adını kullan.
fn kalici_yol(ad: &str) -> String {
    let hedef = Path::new("/dev").join(ad);
    if let Ok(dizin) = fs::read_dir("/dev/serial/by-id") {
        for g in dizin.flatten() {
            if fs::canonicalize(g.path()).is_ok_and(|p| p == hedef) {
                return g.path().to_string_lossy().into_owned();
            }
        }
    }
    hedef.to_string_lossy().into_owned()
}
