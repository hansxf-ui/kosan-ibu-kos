'use strict';
/* Tes "penghuni muncul di depan gedungnya sendiri" (Ryan 1 Des 2026 22:16) — 10 gedung (I & J sejak 11 Des), tamu tetap di (0,12).
   Fungsi murni VERBATIM dari index.html. Benda padat = daftar SAAT MAIN (statis + yang ditambahkan bangunAlunAlun/bangunTaman, lihat bantu-denah.js). Jalankan: node --test tests/muncul-gedung.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const antara = (a, b) => { const i = HTML.indexOf(a), j = HTML.indexOf(b, i); assert.ok(i > 0 && j > i, a); return HTML.slice(i, j); };
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const varBaris = (n) => { const i = HTML.indexOf('var ' + n + ' = '); assert.ok(i > 0, n); return HTML.slice(i, HTML.indexOf(';', i) + 1); };
const P = new Function(antara('/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + varBaris('BALCONY_Y') + '\nvar avatarLevel = 0;\n' + fungsi('lantaiY')
  + '\nreturn { collideBuilding, resolveAABB, lantaiY, gedungDariKamar, spawnGedung, SPAWN_GEDUNG, YARD, STAIR_SOLIDS, PLAZA_SOLIDS, B: { A: BUILDING, B: BUILDING_B, C: BUILDING_C, D: BUILDING_D, E: BUILDING_E, F: BUILDING_F, G: BUILDING_G, H: BUILDING_H, I: BUILDING_I, J: BUILDING_J } };')();
const STATIS = P.PLAZA_SOLIDS.length;
for (const s of require('./bantu-denah').muatDenah(HTML).dinamis) P.PLAZA_SOLIDS.push(s); /* denah 2b: planter/pot/bedeng/pohon alun-alun + taman */
/* satu langkah halaman = urutan tabrakan cabang halaman di animate() (level 0) */
function langkah(x, z) {
  let c = P.collideBuilding(x, z); x = c.x; z = c.z;
  for (const s of P.PLAZA_SOLIDS) { c = P.resolveAABB(x, z, s, 0.4, P.YARD); x = c.x; z = c.z; }
  for (const s of P.STAIR_SOLIDS) { c = P.resolveAABB(x, z, s, 0.4, P.YARD); x = c.x; z = c.z; }
  return { x: Math.max(P.YARD.minX, Math.min(P.YARD.maxX, x)), z: Math.max(P.YARD.minZ, Math.min(P.YARD.maxZ, z)) };
}
const bebas = (x, z) => { const c = langkah(x, z); return Math.hypot(c.x - x, c.z - z) < 1e-9 && P.lantaiY(x, z) === 0; };
function jalan(x, z, dx, dz, m) { let n = 0; for (let i = 0; i < Math.round(m / 0.05); i++) { const c = langkah(x + dx * 0.05, z + dz * 0.05); n += Math.hypot(c.x - x, c.z - z); x = c.x; z = c.z; } return n; }

test('muncul: tiap kamar 1..100 punya titik gedungnya; 0 / 101 / tamu tanpa kamar = null', () => {
  assert.deepEqual(Object.keys(P.SPAWN_GEDUNG), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']);
  for (let n = 1; n <= 100; n++) { assert.ok(P.spawnGedung(n), 'K' + n + ' punya titik'); assert.equal(P.spawnGedung(n), P.SPAWN_GEDUNG[P.gedungDariKamar(n)], 'K' + n); }
  for (const [n, g] of [[5, 'A'], [15, 'B'], [25, 'C'], [35, 'D'], [45, 'E'], [55, 'F'], [61, 'G'], [70, 'G'], [71, 'H'], [80, 'H'], [81, 'I'], [90, 'I'], [91, 'J'], [100, 'J']]) assert.equal(P.spawnGedung(n), P.SPAWN_GEDUNG[g]);
  for (const n of [0, 101, -1, undefined, NaN]) assert.equal(P.spawnGedung(n), null);
});
test('muncul: tiap titik di tanah, di dalam halaman, bebas tabrakan, ruang bebas >= 1,5 m, bisa jalan ke 4 arah', () => {
  assert.ok(P.PLAZA_SOLIDS.length > STATIS + 100, 'benda padat alun-alun + taman ikut diperiksa (' + (P.PLAZA_SOLIDS.length - STATIS) + ')');
  for (const g of Object.keys(P.SPAWN_GEDUNG)) {
    const s = P.SPAWN_GEDUNG[g];
    assert.ok(s.x > P.YARD.minX + 0.5 && s.x < P.YARD.maxX - 0.5 && s.z > P.YARD.minZ + 0.5 && s.z < P.YARD.maxZ - 0.5, g + ' di dalam halaman');
    assert.equal(P.lantaiY(s.x, s.z), 0, g + ' di tanah');
    assert.ok(bebas(s.x, s.z), g + ' tidak di dalam benda');
    for (let a = 0; a < 32; a++) for (let r = 0.1; r <= 1.4001; r += 0.1) assert.ok(bebas(s.x + Math.cos(a / 32 * 2 * Math.PI) * r, s.z + Math.sin(a / 32 * 2 * Math.PI) * r), g + ' ruang bebas r ' + r.toFixed(1) + ' arah ' + a);
    for (const d of [[0, -1], [0, 1], [-1, 0], [1, 0]]) assert.ok(jalan(s.x, s.z, d[0], d[1], 1.2) > 1.19, g + ' bisa jalan ' + d);
  }
});
test('muncul: titik di DEPAN gedungnya sendiri (1,5..4 m dari muka, di rentang x gedung) dan menghadap gedung, kamera di belakang', () => {
  for (const g of Object.keys(P.SPAWN_GEDUNG)) {
    const s = P.SPAWN_GEDUNG[g], b = P.B[g];
    assert.ok(s.x > b.minX && s.x < b.maxX, g + ' di rentang x gedung');
    const utara = s.z > b.maxZ; /* gedung di utara titik */
    const jarak = utara ? s.z - b.maxZ : b.minZ - s.z;
    assert.ok(jarak >= 1.5 && jarak <= 4, g + ' jarak ke muka ' + jarak);
    assert.equal(s.rot, utara ? Math.PI : 0, g + ' menghadap gedung');
    assert.equal(s.yaw, utara ? 0 : Math.PI, g + ' kamera di belakang avatar');
    for (const h of Object.keys(P.B)) if (h !== g) { const o = P.B[h]; const dx = Math.max(o.minX - s.x, 0, s.x - o.maxX), dz = Math.max(o.minZ - s.z, 0, s.z - o.maxZ); assert.ok(Math.hypot(dx, dz) > jarak, g + ' lebih dekat ke gedungnya sendiri daripada ' + h); }
  }
});
test('muncul: penghuni spawn di kamar sendiri; tamu & keluar ruangan tidak diubah', () => {
  const m = fungsi('masukSebagai');
  assert.match(m, /if \(isResidentSession && myRealm === 'yard'\) munculDiKamarSendiri\(\);/);
  assert.equal(HTML.split('munculDiKamarSendiri()').length - 1, 2, 'satu pemanggil + satu definisi');
  const k = fungsi('munculDiKamarSendiri');
  assert.match(k, /var n = \(sesiPenghuni && sesiPenghuni\.room\) \|\| visitorRoom;/, 'kamar dari sesi login (termasuk 81-100)');
  assert.match(k, /if \(!n \|\| n < 1 \|\| n > JUMLAH_KAMAR \|\| !avatar\) return;/);
  assert.ok(k.indexOf('munculDiGedung();') < k.indexOf('enterRoom(n);'), 'titik keluar halaman disiapkan sebelum masuk kamar');
  assert.match(k, /kamarIzin = \{ room: n, sampai: Date\.now\(\) \+ 10000 \};/, 'PIN login cukup, tanpa PIN kedua');
  const f = fungsi('munculDiGedung');
  assert.match(f, /var s = spawnGedung\(visitorRoom\);\n  if \(!s \|\| !avatar\) return;/);
  assert.match(f, /avatarPos\.x = s\.x; avatarPos\.z = s\.z; avatarLevel = 0;/);
  assert.match(f, /camTarget\.set\(s\.x, 0, s\.z\);/);
  assert.match(HTML, /var ROOM_SPAWN = \{ x: 0\.9, z: -0\.5, rot: Math\.PI \};/, 'spawn kamar tengah ruangan, bebas furnitur');
  assert.match(HTML, /var avatar, avatarLabel, avatarPos = \{ x: 0, z: 12 \};/, 'titik muncul tamu tetap (0,12)');
  assert.match(HTML, /var savedYard = \{ x: 0, z: 12, rot: Math\.PI,/, 'savedYard bawaan tidak diubah');
  assert.ok(m.indexOf('munculDiKamarSendiri();') < m.indexOf('mpKirimPos();'), 'posisi disiarkan SESUDAH spawn di kamar');
});
