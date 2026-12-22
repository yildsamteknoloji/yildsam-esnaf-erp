// Programın giriş noktası.
import { satisEkrani } from "./ekranlar/satis.js";
import { terazi } from "./durum/terazi.js";
import { dokunmayiDuzelt } from "./yardimci/dokunma.js";

dokunmayiDuzelt();
terazi.baslat();
satisEkrani(document.getElementById("uygulama"));
