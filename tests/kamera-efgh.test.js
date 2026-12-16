'use strict';
/* Kamera muncul E–H (4 Des 2026): zona sembunyi gedung dilebarkan sampai tapak balkon (di atas kolong balkon) + histeresis.
   Fungsi diambil VERBATIM dari index.html. Jalankan: node --test tests/kamera-efgh.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const varBaris = (n) => { const i = HTML.indexOf('var ' + n + ' = '); assert.ok(i > 0, n); return HTML.slice(i, HTML.indexOf(';', i) + 1); };
const NAMA = 'CDEFGH';
const ANGKA = /var GEDUNG_CD_TEPI = ([\d.]+), GEDUNG_CD_Y = ([\d.]+), GEDUNG_CD_HIS = ([\d.]+);/.exec(fungsi('gedungCdPerbarui'));
/* tapak = kotak batas mesh asli (diukur headless 4 Des, log/geo.log) */
const TAPAK = { C: [-15.68, 12.6, 16.72, 27.2], D: [17.4, 45.68, 16.72, 27.2], E: [-68.08, -39.8, -14.6, -4.12], F: [-68.08, -39.8, 16.72, 27.2], G: [-101.68, -73.4, -14.6, -4.12], H: [-101.68, -73.4, 16.72, 27.2] };
function buat(pakaiTapak) {
  const kode = NAMA.split('').map((n) => varBaris('BUILDING_' + n)).join('\n') + '\n' + '\nvar GEDUNG_CD = [];\n' + fungsi('gedungCdPerbarui')
    + '\nvar K = { C: BUILDING_C, D: BUILDING_D, E: BUILDING_E, F: BUILDING_F, G: BUILDING_G, H: BUILDING_H };'
    + '\nreturn { pasang: function (tapak) { GEDUNG_CD.length = 0; Object.keys(K).forEach(function (n) { var t = tapak && tapak[n]; GEDUNG_CD.push({ nama: n, kotak: K[n], utara: !(n === "E" || n === "G"), badan: {}, depan: {}, tapak: t ? { minX: t[0], maxX: t[1], minZ: t[2], maxZ: t[3] } : undefined }); }); },'
    + ' lihat: function (cam, ax, az, lv) { gedungCdPerbarui(cam, ax, az, lv); var o = {}; GEDUNG_CD.forEach(function (G) { o[G.nama] = (G.badan.visible ? "B" : "-") + (G.depan.visible ? "D" : "-"); }); return o; }, TEPI: ' + ANGKA[1] + ', Y: ' + ANGKA[2] + ', HIS: ' + ANGKA[3] + ' };';
  const m = new Function(kode)(); m.pasang(pakaiTapak ? TAPAK : null); return m;
}
const kamera = (ax, az, yaw, dist, pitch) => { const p = pitch === undefined ? 0.25 : pitch, h = dist * Math.cos(p); return { x: ax + Math.sin(yaw) * h, y: Math.max(Math.sin(p) * dist + 1.2, 0.5), z: az + Math.cos(yaw) * h }; };
const MUNCUL = { A: [-0.9, -3.6, 0], B: [31.1, -3.6, 0], C: [-9.4, 16.0, Math.PI], D: [36.1, 15.6, Math.PI], E: [-53.4, -3.6, 0], F: [-60.8, 14.8, Math.PI], G: [-87.0, -3.6, 0], H: [-96.9, 15.0, Math.PI] };

test('kamera E–H: jarak kamera tidak diubah (potret 13, lanskap 8,5, maks potret 20)', () => {
  assert.match(HTML, /function camDistAwalHalaman\(\) \{ return isPortrait\(\) \? 13 : KOSAN_CAM\.dist; \}/);
  assert.match(HTML, /var KOSAN_CAM = \{ dist: 8\.5, min: 3, max: 12 \};/);
  assert.match(HTML, /function camDistMaks\(\) \{ return isPortrait\(\) \? 20 : KOSAN_CAM\.max; \}/);
});

test('kamera E–H: muncul potret (jarak 13) — denah 2b: halaman E-F / G-H kini 23,4 m, kamera muncul jatuh di halaman (tidak ada gedung disembunyikan); kamera yang masuk tapak gedung seberang tetap menyembunyikannya; A–D tidak berubah', () => {
  /* titik muncul di tes = titik di game (kalau dipindah di index, tes ini ikut memberi tahu) */
  const SG = new Function(HTML.slice(HTML.indexOf('var SPAWN_GEDUNG = {'), HTML.indexOf('};', HTML.indexOf('var SPAWN_GEDUNG = {')) + 2) + '\nreturn SPAWN_GEDUNG;')();
  for (const g of Object.keys(MUNCUL)) { assert.equal(SG[g].z, MUNCUL[g][1], 'z titik muncul ' + g); assert.equal(SG[g].yaw, MUNCUL[g][2], 'yaw kamera ' + g); }
  for (const tapak of [true, false]) {
    const m = buat(tapak);
    const harap = {}; /* dulu (halaman 16 m): E->F, F->E, G->H, H->G. Kini kamera 12,6 m di belakang avatar masih di atas halaman */
    /* titik lama (E/G di z 4,8 = 10,2 m dari muka; kini titik biasa di halaman): kamera potret tetap masuk tapak F/H -> disembunyikan */
    for (const [ax, az, n] of [[-60.8, 4.8, 'F'], [-97.4, 4.8, 'H']]) { const v = m.lihat(kamera(ax, az, 0, 13), ax, az, 0); for (const k of NAMA) assert.equal(v[k], k === n ? '--' : 'BD', 'avatar di halaman (' + ax + ',' + az + ') potret: gedung ' + k + (tapak ? '' : ' (tanpa tapak)')); }
    /* cermin: avatar 10,2 m di depan F/H menghadap selatan -> kamera masuk tapak E/G (kini z -14,6..-4,12) */
    for (const [ax, az, n] of [[-60.8, 6.4, 'E'], [-97.4, 6.4, 'G']]) { const v = m.lihat(kamera(ax, az, Math.PI, 13), ax, az, 0); for (const k of NAMA) assert.equal(v[k], k === n ? '--' : 'BD', 'avatar di halaman (' + ax + ',' + az + ') kamera di utara: gedung ' + k + (tapak ? '' : ' (tanpa tapak)')); }
    for (const g of Object.keys(MUNCUL)) {
      const s = MUNCUL[g], v = m.lihat(kamera(s[0], s[1], s[2], 13), s[0], s[1], 0);
      for (const n of NAMA) assert.equal(v[n], harap[g] === n ? '--' : 'BD', 'muncul ' + g + ' potret: gedung ' + n + (tapak ? '' : ' (tanpa tapak)'));
    }
  }
});

test('kamera E–H: muncul lanskap (jarak 8,5) — tidak ada gedung yang disembunyikan (sama dengan sebelum tambalan)', () => {
  const m = buat(true);
  for (const g of Object.keys(MUNCUL)) { const s = MUNCUL[g], v = m.lihat(kamera(s[0], s[1], s[2], 8.5), s[0], s[1], 0); for (const n of NAMA) assert.equal(v[n], 'BD', g + '/' + n); }
});

test('kamera E–H: kamera rendah di kolong balkon (jalan depan pintu lantai dasar) = aturan lama, gedung tetap tampil', () => {
  const m = buat(true);
  assert.ok(m.Y > 3 && m.Y < 3.8, 'ambang di bawah kolong balkon (3,8) tapi di atas kepala');
  assert.equal(m.lihat({ x: -55, y: 2.7, z: 17.2 }, -60, 17.2, 0).F, 'BD', 'kamera y 2,7 di kolong balkon F');
  assert.equal(m.lihat({ x: -55, y: 4.5, z: 17.2 }, -60, 17.2, 0).F, '--', 'kamera di atas lantai balkon F');
});

test('kamera E–H: avatar di balkon gedung itu — pijakan + dinding sendiri mengikuti aturan lama', () => {
  const m = buat(true);
  assert.equal(m.lihat({ x: -48, y: 8.6, z: 17.4 }, -53.4, 17.4, 1).F, 'BD', 'kamera menyamping di sepanjang balkon F: dinding + balkon tetap');
  assert.equal(m.lihat({ x: -53.4, y: 8.6, z: 29 }, -53.4, 17.4, 1).F, '-D', 'kamera di belakang F: dinding hilang, pijakan tetap');
  assert.equal(m.lihat({ x: -53.4, y: 8.6, z: 4.4 }, -53.4, 17.4, 1).E, 'BD', 'kamera 1,1 m di luar balkon E: E tampil');
});

test('kamera E–H: histeresis — sekali sembunyi, tidak muncul lagi sebelum kamera keluar lebih jauh; goyang kecil tidak berkedip', () => {
  const m = buat(true), tepi = TAPAK.F[2] - m.TEPI; /* batas masuk dari utara */
  assert.equal(m.lihat({ x: -60, y: 4.4, z: tepi - 0.05 }, -60, 5, 0).F, 'BD');
  assert.equal(m.lihat({ x: -60, y: 4.4, z: tepi + 0.05 }, -60, 5, 0).F, '--');
  assert.equal(m.lihat({ x: -60, y: 4.4, z: tepi - m.HIS + 0.05 }, -60, 5, 0).F, '--', 'masih di dalam pita histeresis');
  assert.equal(m.lihat({ x: -60, y: 4.4, z: tepi - m.HIS - 0.05 }, -60, 5, 0).F, 'BD', 'keluar pita');
  let ganti = 0, lalu = null;
  for (let i = 0; i < 400; i++) { const v = m.lihat({ x: -60, y: 4.4, z: tepi + 0.15 * Math.sin(i * 0.37) }, -60, 5, 0).F; if (lalu !== null && v !== lalu) ganti++; lalu = v; }
  assert.ok(ganti <= 1, 'goyang ±0,15 m di batas: ganti ' + ganti + '×');
});

test('kamera E–H: kamera tanpa y (harness lama) = aturan lama persis', () => {
  const m = buat(true);
  assert.equal(m.lihat({ x: -60.8, z: 17.4 }, -60.8, 4.8, 0).F, 'BD');
  assert.equal(m.lihat({ x: -53.4, z: 29 }, -53.4, 10, 0).F, '--');
});

test('kamera E–H: tapak dicatat saat gedung dibangun; tidak ada jalan pintas pratinjau di rakitan produksi', () => {
  assert.match(fungsi('bangunGedungCD'), /tapak: gedungCdTapak\(badan, depan\)/);
  assert.match(fungsi('gedungCdTapak'), /setFromObject\(badan\)\.union\(new THREE\.Box3\(\)\.setFromObject\(depan\)\)/);
  assert.doesNotMatch(HTML, /__kmT|\[\?&\]kamar=/);
});

test('kamera E–H: garis pandang — gedung di antara kamera dan avatar disembunyikan (kamera di pojok/samping), selain itu tetap tampil', () => {
  const m = buat(true);
  assert.equal(m.lihat({ x: -39.0, y: 6.1, z: -10.4 }, -53.4, 2.6, 0).E, '--', 'kamera di samping pojok E, garis ke avatar menembus badan E');
  assert.equal(m.lihat({ x: -39.0, y: 2.0, z: -10.4 }, -53.4, 2.6, 0).E, '--', 'sama, kamera rendah');
  assert.equal(m.lihat({ x: -39.0, y: 6.1, z: -3 }, -53.4, 10, 0).E, 'BD', 'tapak E lama (z -7..2) kosong: garis pandang lewat halaman, E tampil');
  assert.equal(m.lihat({ x: -60, y: 4.4, z: 8 }, -60, 17.2, 0).F, 'BD', 'avatar di kolong balkon F, kamera di halaman: F tampil');
  assert.equal(m.lihat({ x: -60, y: 2.0, z: 8 }, -60, 16.3, 0).F, 'BD', 'avatar di depan pintu lantai dasar F');
  assert.equal(m.lihat({ x: -70.5, y: 6, z: 18 }, -60, 15, 0).F, '--', 'kamera tinggi di samping balkon F, garis ke avatar (di halaman) menembus tapak balkon');
  assert.equal(m.lihat({ x: -70.5, y: 2, z: 18 }, -60, 15, 0).F, '--', 'sama, kamera rendah: tangga/kolom balkon di garis pandang -> sembunyi juga');
  assert.equal(m.lihat({ x: -97, y: 2.2, z: 17.4 }, -97.4, 4.8, 0).H, '--', 'kamera rendah di kolong balkon H, avatar di halaman barat: H sembunyi');
  const v = m.lihat({ x: -45, y: 4.4, z: 12 }, -60, 8, 0); for (const n of NAMA) assert.equal(v[n], 'BD', 'kamera + avatar di halaman: ' + n);
  const w = m.lihat({ x: 0, y: 4.4, z: -2 }, 0, 10, 0); for (const n of NAMA) assert.equal(w[n], 'BD', 'plaza: ' + n);
  assert.equal(m.lihat({ x: -60 }, undefined, undefined, 0).F, 'BD', 'masukan kosong tidak meledak');
});

test('kamera E–H: aturan lama (kamera di belakang muka gedung) kini juga berhisteresis — goyang di batas tidak berkedip', () => {
  const m = buat(true); let ganti = 0, lalu = null;
  for (let i = 0; i < 400; i++) { const v = m.lihat({ x: -53.4, y: 2, z: 17.8 + 0.15 * Math.sin(i * 0.37) }, -53.4, 17.3, 0).F; if (lalu !== null && v !== lalu) ganti++; lalu = v; }
  assert.ok(ganti <= 1, 'ganti ' + ganti + '×');
  const b = buat(true);
  assert.equal(b.lihat({ x: -53.4, y: 2, z: 17.7 }, -53.4, 17.3, 0).F, 'BD', 'avatar di kolong balkon F, keadaan segar: batas lama persis (0,2 m di depan muka)');
  assert.equal(b.lihat({ x: -53.4, y: 2, z: 17.9 }, -53.4, 17.3, 0).F, '--');
});
