'use strict';
/* Absen harian ke Ibu Kos (perintah pemilik 1 Des 2026: "Gas absen harian bareng kamar baru").
   Penghuni (bukan tamu) absen SEKALI per hari; "hari" = tanggal WIB yang ditentukan SERVER.
   Hadiah uang kecil naik menurut hari beruntun — sengaja jauh di bawah satu shift (±Rp10.000):
   seminggu penuh = Rp20.000 (putusan pemilik 1 Des 22:17). Hari ke-7 beruntun: + Jaket Penghuni Rajin (busana atasan khusus absen, tidak dijual di toko/butik mana pun),
   lalu hitungan mulai lagi dari hari 1. Bolos sehari = balik ke hari 1.
   Blok di antara penanda disalin VERBATIM ke index.html (tes memeriksa kesamaannya). */
/* ==== ABSEN-START ==== */
var ABSEN_HADIAH = [2000, 2000, 2500, 2500, 3000, 3500, 4500]; /* Rupiah, hari ke-1..7 beruntun */
var ABSEN_BARANG = { barang: 'jaket_rajin', nama: 'Jaket Penghuni Rajin', sebut: 'jaket Penghuni Rajin', ikon: '🧥' }; /* hadiah hari ke-7: busana atasan (slot atasan, indeks siaran bAtasan 4), bukan barang katalog: tidak bisa dibeli. Lihat GANTI-HADIAH.md */
function absenKemarin(tanggal) { /* 'YYYY-MM-DD' -> tanggal sehari sebelumnya */
  var d = new Date(tanggal + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10);
}
/* catatan = { terakhir: 'YYYY-MM-DD', beruntun: 1..7, total } | null; tanggal = hari ini (WIB).
   -> { hariIni: sudah absen hari ini?, beruntun: kotak yang sudah terisi (0..7), berikut: hari ke- absen berikutnya (1..7),
        hadiah: Rupiah absen berikutnya, barang: absen berikutnya berhadiah barang?, total } */
function absenStatus(catatan, tanggal) {
  var c = catatan && typeof catatan.terakhir === 'string' ? catatan : null;
  var b = c ? Math.max(1, Math.min(7, Number(c.beruntun) || 1)) : 0, total = c ? Math.max(0, Number(c.total) || 0) : 0;
  var hariIni = !!c && c.terakhir === tanggal, sambung = !!c && c.terakhir === absenKemarin(tanggal);
  var isi = hariIni ? b : (sambung && b < 7 ? b : 0);
  var berikut = hariIni ? (b < 7 ? b + 1 : 1) : isi + 1;
  return { hariIni: hariIni, beruntun: isi, berikut: berikut, hadiah: ABSEN_HADIAH[berikut - 1], barang: berikut === 7, total: total, mingguBaru: !hariIni && sambung && b === 7 }; /* mingguBaru: kemarin genap 7 hari -> mulai lagi dari 1 TANPA bolos */
}
/* ==== ABSEN-END ==== */
module.exports = { ABSEN_HADIAH, ABSEN_BARANG, absenKemarin, absenStatus };
