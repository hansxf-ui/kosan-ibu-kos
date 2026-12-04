'use strict';
/* Upgrade Kamar (pemilik 4 Des 2026: "bikin sistem upgrade kamar penghuni pake uang hasil kerja mereka") — ATURAN MURNI.
   Tiga tingkat dibeli BERURUTAN (1 Perluas kamar, 2 Kamar mandi dalam, 3 Kamar suite); tingkat + saldo hanya berubah lewat
   fungsi SQL atomik (supabase/migrations/20261205_upgrade_kamar.sql). Harga dibaca dari tabel kosan_config (bisa diganti tanpa deploy);
   angka di sini hanya bawaan bila baris config belum ada.
   Blok di antara penanda disalin VERBATIM ke index.html (tests/upgrade-kamar.test.js memeriksa kesamaannya): klien memakainya untuk
   aturan Tata Kamar per tingkat, server memakainya untuk menolak simpanan tata letak yang tak sah di tingkat kamar itu.
   Bukan fungsi Vercel (folder _lib). */
const TATA = require('./tata');
var TATA_KAMAR = TATA.TATA_KAMAR, tataPunya = TATA.tataPunya; /* blok di bawah memakai nama global klien */
/* ==== UPGRADE-ATURAN-START ==== */
var UPG_MAKS = 3;
var UPG_HARGA_BAWAAN = [0, 40000, 80000, 150000]; /* Rupiah; indeks = tingkat. Harga yang berlaku = kosan_config (upgrade_harga_1..3) */
var UPG_NAMA = ['Kamar standar', 'Perluas kamar', 'Kamar mandi dalam', 'Kamar suite'];
var UPG_LEBAR = [4, 5, 5, 5.5]; /* setengah lebar kamar (m) per tingkat: 8 m, 10 m, 10 m, 11 m */
var UPG_MANDI = { w: 4.0, z0: -3.5, z1: -0.35, p0: -2.1, p1: -1.1, ph: 2.2, h: 2.9 };
var UPG_SANTAI = { w: 4.4, z0: -0.5, z1: 3.5, p0: -0.1, p1: 3.1, ph: 2.6, h: 3.0 };
function upgTingkatSah(t) { return (typeof t === 'number' && isFinite(t) && Math.floor(t) === t && t >= 0 && t <= UPG_MAKS) ? t : 0; }
function upgHargaSah(h) { /* daftar harga dari server/DB -> [0, a, b, c] bilangan bulat 1.000..1.000.000; yang tidak sah = bawaan */
  var o = [0];
  for (var i = 1; i <= UPG_MAKS; i++) {
    var v = Array.isArray(h) ? h[i] : null;
    o.push((typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= 1000 && v <= 1000000) ? v : UPG_HARGA_BAWAAN[i]);
  }
  return o;
}
/* aturan Tata Kamar untuk kamar bertingkat t (milimeter): setengah lebar, batas jalan avatar, benda tetap. Tingkat 0 = angka kamar lama persis. */
function upgAturanTata(t) {
  t = upgTingkatSah(t);
  var X = Math.round(UPG_LEBAR[t] * 1000);
  var L = [[-950, 2300, 950, 3500, 0, 3050, 'pintu'], [X - 220, -420, X, 1420, 1150, 2900, 'jendela'], [-X, -3500, -X + 1260, -3260, 2250, 3600, 'ac']];
  if (t >= 2) { var M = UPG_MANDI; L.push([X - 420, M.z0 * 1000, X, M.z1 * 1000, 0, 3600, 'mandi']); L.push([X - 1000, M.p0 * 1000 - 150, X, M.p1 * 1000 + 150, 0, 2300, 'mandi']); }
  if (t >= 3) { var S = UPG_SANTAI; L.push([-X, S.z0 * 1000, -X + 420, S.z1 * 1000, 0, 3600, 'santai']); L.push([-X, S.p0 * 1000 - 100, -X + 1000, S.p1 * 1000 + 100, 0, 2600, 'santai']); }
  return { X: X, JALAN: [-(X - 900), -2600, X - 900, 2600], TETAP: L };
}
function upgAturanPasang(t) { var a = upgAturanTata(t), T = TATA_KAMAR; T.X = a.X; T.JALAN = a.JALAN; T.TETAP = a.TETAP; }
/* jalankan f() dengan aturan tingkat t terpasang, lalu aturan semula dipulihkan (sinkron: tidak ada await di dalam) */
function upgDenganTingkat(t, f) {
  var T = TATA_KAMAR, X = T.X, J = T.JALAN, E = T.TETAP;
  upgAturanPasang(t);
  try { return f(); } finally { T.X = X; T.JALAN = J; T.TETAP = E; }
}
/* tata letak ikut dinding yang bergeser dm milimeter: barang di belahan barat ke barat, timur ke timur (dekat tengah: diam);
   barang yang menempel dinding barat/timur tidak perlu digeser (koordinat dindingnya dihitung ulang dari lebar kamar) */
function upgGeserTata(tata, dm) {
  var o = {};
  for (var id in tata) if (tataPunya(tata, id)) {
    var v = tata[id].slice(), b = TATA_KAMAR.B[id], dinding = !!b && (b.j === 'sandar' || b.j === 'gantung');
    if (!(dinding && (v[2] === 1 || v[2] === 3))) { if (v[0] <= -1000) v[0] -= dm; else if (v[0] >= 1000) v[0] += dm; }
    o[id] = v;
  }
  return o;
}
function upgSelisihMm(dari, ke) { return Math.round((UPG_LEBAR[upgTingkatSah(ke)] - UPG_LEBAR[upgTingkatSah(dari)]) * 1000); }
/* ==== UPGRADE-ATURAN-END ==== */

/* simpanan tata letak (koordinat tingkat `dari`) -> bentuk baku di tingkat `ke`. Hanya dipakai server saat MEMBACA (tidak mengubah yang tersimpan). */
function tataPindahTingkat(tata, dari, ke) {
  const s = upgDenganTingkat(dari, () => TATA.tataDariDb(tata));
  if (!s || upgTingkatSah(dari) === upgTingkatSah(ke)) return s;
  return upgDenganTingkat(ke, () => TATA.tataDariDb(upgGeserTata(s, upgSelisihMm(dari, ke))));
}
/* badan permintaan simpan tata -> { tata } sah di kamar bertingkat t, { tata: null }, atau null (ditolak) */
function tataSahkanTingkat(t, tata) { return upgDenganTingkat(t, () => TATA.tataSahkan(tata)); }
function tataDariDbTingkat(t, tata) { return upgDenganTingkat(t, () => TATA.tataDariDb(tata)); }

module.exports = { UPG_MAKS, UPG_HARGA_BAWAAN, UPG_NAMA, UPG_LEBAR, UPG_MANDI, UPG_SANTAI, upgTingkatSah, upgHargaSah, upgAturanTata, upgAturanPasang,
  upgDenganTingkat, upgGeserTata, upgSelisihMm, tataPindahTingkat, tataSahkanTingkat, tataDariDbTingkat };
