//! Terazi bağlantısının kısa geçmişi. Gerçek terazide bir sorun olursa sebebi buradan anlaşılır.
//! Dosya küçük tutulur; içinde satış ya da müşteri bilgisi yoktur.

use std::collections::VecDeque;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

const EN_COK: usize = 200;
const GOSTERILEN: usize = 14;

#[derive(Default)]
pub struct Kayit {
    dosya: Option<PathBuf>,
    satirlar: Mutex<VecDeque<String>>,
}

impl Kayit {
    pub fn yeni(dosya: PathBuf) -> Self {
        let satirlar = fs::read_to_string(&dosya).unwrap_or_default().lines().map(String::from).collect();
        Kayit { dosya: Some(dosya), satirlar: Mutex::new(satirlar) }
    }

    /// Art arda aynı olay bir kez yazılır; terazi gece boyu kapalı kalsa da dosya dolmaz.
    pub fn yaz(&self, olay: &str) {
        let mut s = self.satirlar.lock().unwrap_or_else(|e| e.into_inner());
        if s.back().is_some_and(|x| x.split_once(" | ").is_some_and(|(_, o)| o == olay)) {
            return;
        }
        s.push_back(format!("{} | {olay}", zaman()));
        while s.len() > EN_COK {
            s.pop_front();
        }
        if let Some(d) = &self.dosya {
            let _ = fs::write(d, s.iter().map(|x| format!("{x}\n")).collect::<String>());
        }
    }

    pub fn sustu(&self, ham: &VecDeque<u8>) {
        if ham.is_empty() {
            return self.yaz("terazi sustu, hiç veri yok");
        }
        let son: Vec<String> = ham.iter().skip(ham.len().saturating_sub(24)).map(|b| format!("{b:02x}")).collect();
        self.yaz(&format!("terazi sustu, son gelen: {}", son.join(" ")));
    }

    pub fn son_satirlar(&self) -> Vec<String> {
        let s = self.satirlar.lock().unwrap_or_else(|e| e.into_inner());
        s.iter().skip(s.len().saturating_sub(GOSTERILEN)).cloned().collect()
    }
}

/// Yerel saat; ayrı bir kütüphane eklememek için SQLite'a sorulur.
fn zaman() -> String {
    rusqlite::Connection::open_in_memory()
        .and_then(|vt| vt.query_row("SELECT strftime('%d.%m %H:%M:%S', 'now', 'localtime')", [], |r| r.get(0)))
        .unwrap_or_default()
}
