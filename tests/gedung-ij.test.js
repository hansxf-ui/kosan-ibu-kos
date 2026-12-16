'use strict';
/* Tes Gedung I & J (11 Des 2026 — denah 2b "alun-alun utara", K81-K100) — SISI KLIEN.
   Fungsi murni VERBATIM dari index.html; benda padat = daftar SAAT MAIN (statis + bangunAlunAlun + bangunTaman, lihat bantu-denah.js).
   Sisi server (daftar/masuk/fitur sebagai penghuni K81-K100, migrasi SQL) ada di tests/kamar-100.test.js.
   ATURAN KAPASITAS 24 Nov: semua yang dulu dikunci untuk rentang lama diperiksa ulang untuk rentang BARU (K81, K90, K91, K100).
   Jalankan: node --test tests/gedung-ij.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { muatDenah } = require('./bantu-denah');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const varBaris = (n) => { const i = HTML.indexOf('var ' + n + ' = '); assert.ok(i > 0, n); return HTML.slice(i, HTML.indexOf(';', i) + 1); };
const D = muatDenah(HTML), F = D.P;
const dekat = (a, b, eps) => Math.abs(a - b) <= (eps || 1e-9);
const pos = (realm, x, z) => F.mpValidasiPos({ id: 'pabc1', nama: 'indah', gender: 'cewek', realm, x, z, rot: 0, gerak: 0, ts: 1, pose: 'stand' });
const adaPadat = (L, k) => L.some((s) => dekat(s.minX, k.minX, 1e-6) && dekat(s.maxX, k.maxX, 1e-6) && dekat(s.minZ, k.minZ, 1e-6) && dekat(s.maxZ, k.maxZ, 1e-6));
/* I = Gedung A digeser (-44; -47,6); J = Gedung B digeser (-46; -47,6) */
const GESER = { I: { dari: 'A', dx: -44, dz: -47.6 }, J: { dari: 'B', dx: -46, dz: -47.6 } };
const PINTU = { I: [-55, -50, -45, -40, -35], J: [-25, -20, -15, -10, -5] };
const Z_MUKA = -53; /* muka selatan I/J */

/* ---------- letak ---------- */
test('I&J: kotak gedung = A/B digeser; sebaris di utara alun-alun; YARD + pagar meluas ke utara', () => {
  assert.deepEqual(F.B.I, { minX: -58.4, maxX: -31.6, minZ: -62, maxZ: -53 }); assert.deepEqual(F.B.J, { minX: -28.4, maxX: -1.6, minZ: -62, maxZ: -53 });
  for (const g of ['I', 'J']) { const s = GESER[g], a = F.B[s.dari], b = F.B[g];
    for (const [k, d] of [['minX', s.dx], ['maxX', s.dx], ['minZ', s.dz], ['maxZ', s.dz]]) assert.ok(dekat(b[k], a[k] + d, 1e-6), g + '.' + k + ' = ' + s.dari + ' digeser'); }
  assert.ok(dekat(F.B.J.minX - F.B.I.maxX, 3.2, 1e-6), 'celah 3,2 m di antara I dan J (sumbu gapura x -30)'); assert.ok(dekat((F.B.I.maxX + F.B.J.minX) / 2, -30, 1e-6));
  assert.deepEqual(F.ALUN, { minX: -60, maxX: 0, minZ: -53, maxZ: -22, cx: -30, cz: -35.5 }, 'alun-alun: dari muka I/J (z -53) sampai z -22, kolam di (-30; -35,5)');
  assert.equal(F.YARD.minZ, -65, 'batas jalan utara 3 m di belakang I/J'); assert.ok(F.B.I.minZ - F.YARD.minZ >= 2.5, 'lorong belakang I/J cukup lebar');
  assert.match(HTML, /fenceRun\(-75, -18, -75, -66\); fenceRun\(-75, -66, 13, -66\); fenceRun\(13, -66, 13, -18\);/, 'pagar mengelilingi alun-alun 1 m di luar batas utara');
  assert.equal(F.YARD.minX, -103.6); assert.equal(F.YARD.maxX, 47.2); assert.equal(F.YARD.maxZ, 28);
  /* tidak ada gedung yang bertumpuk */
  const N = Object.keys(F.B);
  for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) { const a = F.B[N[i]], b = F.B[N[j]]; assert.ok(a.maxX <= b.minX || b.maxX <= a.minX || a.maxZ <= b.minZ || b.maxZ <= a.minZ, N[i] + ' vs ' + N[j]); }
});

test('I&J: 100 kamar — gedungDariKamar 81-100, previewFor s.d. 100, realm room-81..100, roomFor hash TETAP 1..10', () => {
  assert.equal(F.JUMLAH_KAMAR, 100);
  for (let r = 81; r <= 90; r++) assert.equal(F.gedungDariKamar(r), 'I', 'K' + r); for (let r = 91; r <= 100; r++) assert.equal(F.gedungDariKamar(r), 'J', 'K' + r);
  assert.deepEqual([80, 81, 90, 91, 100, 101, 0, -1, 1000].map(F.gedungDariKamar), ['H', 'I', 'I', 'J', 'J', null, null, null, null]);
  const hitung = {}; for (let r = 1; r <= 100; r++) { const g = F.gedungDariKamar(r); hitung[g] = (hitung[g] || 0) + 1; }
  assert.deepEqual(hitung, { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10, H: 10, I: 10, J: 10 }, 'tiap gedung tepat 10 kamar');
  const occ = []; for (let r = 1; r <= 80; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ).room, 81, 'A-H penuh -> pratinjau K81');
  for (let r = 81; r <= 90; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ).room, 91, 'I penuh -> pratinjau K91');
  for (let r = 91; r <= 99; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ).room, 100, 'kamar terakhir');
  occ.push({ room: 100, name: 'p100' });
  assert.equal(F.previewFor('orangbaru', occ), null, '100 terisi -> null (kartu Kosan penuh)');
  assert.deepEqual(F.previewFor('p81', occ), { room: 81, resident: true, moved: false }); assert.deepEqual(F.previewFor('p100', occ), { room: 100, resident: true, moved: false });
  for (let r = 81; r <= 100; r++) assert.equal(F.mpRealmDikenal('room-' + r), 'room-' + r, 'room-' + r + ' harus dikenal (kalau tidak: penghuni di kamar tampak di halaman)');
  for (const r of ['room-101', 'room-0', 'room-110', 'room-1000', 'room-0100', 'room-100 ', 'room-1e2', 'room--1']) assert.equal(F.mpRealmDikenal(r), 'yard', JSON.stringify(r));
  for (const n of ['rina', 'cici', 'Budi Santoso', 'indah', 'joko', 'p81', 'p100']) { const h = F.roomFor(n); assert.ok(h >= 1 && h <= 10, n); }
  assert.match(fungsi('roomFor'), /return \(h % 10\) \+ 1;/, 'hash roomFor tidak diubah');
});

test('I&J: kode LOTUS100 + pesan penuh I/J + pesan gedung baru belum dibuka', () => {
  const kode = HTML.slice(HTML.indexOf('var KUNCI_KODE_LIST = '), HTML.indexOf('function kunciKlaimKode('));
  const K = new Function('function normalize(n) { return String(n).trim().toLowerCase(); }\n' + fungsi('daftarPesan') + kode + '\nreturn { daftarPesan, kunciKodeCek, KUNCI_KODE_LIST };')();
  assert.deepEqual(K.KUNCI_KODE_LIST, ['KOSAN', 'KOSANBARU', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'KOSANG', 'KOSANH', 'LOTUS100']);
  for (const k of ['LOTUS100', 'lotus100', ' Lotus100 ']) assert.ok(K.kunciKodeCek(k), k); for (const k of ['KOSANI', 'KOSANJ', 'LOTUS99', 'LOTUS 100']) assert.ok(!K.kunciKodeCek(k), k);
  assert.equal(K.daftarPesan('x', 'Gedung I penuh'), 'Gedung I sudah penuh (Kamar 81–90 terisi semua) — kode Gedung J ada di caption video terbaru @ibu__kos.');
  assert.equal(K.daftarPesan('x', 'Gedung J penuh'), 'Gedung J sudah penuh (Kamar 91–100 terisi semua) — kode Gedung I ada di caption video terbaru @ibu__kos.');
  assert.equal(K.daftarPesan('x', 'gedung baru belum dibuka'), 'Gedung lama udah penuh. Gedung baru (Kamar 81–100) belum dibuka — tunggu video terbaru @ibu__kos ya.');
  assert.equal(K.daftarPesan('x', 'gedung belum dibuka'), 'Gedung ini belum dibuka — tunggu video terbaru @ibu__kos ya.', 'pesan lama tidak tertimpa pesan baru');
  assert.equal(K.daftarPesan('x', 'kosan penuh'), 'Kosan sudah penuh (100 kamar terisi semua). Tunggu episode berikutnya ya!');
  assert.equal(K.daftarPesan('x', 'Gedung H penuh'), 'Gedung H sudah penuh (Kamar 71–80 terisi semua) — kode Gedung G ada di caption video terbaru @ibu__kos.', 'pesan G/H tidak berubah');
  /* tidak ada pesan I/J yang jatuh ke "tidak bisa terhubung" (bug 24 Nov: galat nyasar jadi "server sibuk") */
  for (const m of ['Gedung I penuh', 'Gedung J penuh', 'gedung baru belum dibuka']) assert.notEqual(K.daftarPesan('x', m), 'Tidak bisa terhubung ke server, coba lagi ya.', m);
  assert.match(HTML, /10 gedung 2 lantai, 100 kamar/); assert.match(HTML, /<p id="roomCount">100 kamar/);
});

/* ---------- bangunan ---------- */
test('I&J: bangunGedungCD — defs I (klon A, awal 81) + J (klon B, awal 91), tanpa bendera kosong; pintu masuk ROOM_DOORS + bisa diketuk', () => {
  const g = fungsi('bangunGedungCD');
  assert.match(g, /\{ nama: 'I', kotak: BUILDING_I, sumberB: false, awal: 81, doorX: doorXA, mat: G\.pintuA, cermin: 0, offX: -44, offZ: -47\.6, utara: false \}/);
  assert.match(g, /\{ nama: 'J', kotak: BUILDING_J, sumberB: true, awal: 91, doorX: doorXB, mat: G\.pintuB, cermin: 0, offX: -46, offZ: -47\.6, utara: false \}/);
  assert.ok(!/kosong/.test(g), 'tidak ada bendera kosong: I/J dibangun lengkap (pintu bisa dimasuki) seperti gedung lain');
  assert.match(g, /for \(var n = d\.awal; n < d\.awal \+ 10; n\+\+\) \{/, '10 pintu per gedung');
  assert.match(g, /clickables\.push\(door\);\n\s*ROOM_DOORS\[n\] = \{ mesh: door, pos: new THREE\.Vector3\(x \+ d\.offX, yBase \+ 1\.2, d\.cermin \? d\.cermin \+ 4\.1 : d\.offZ - 4\.1\), hadapUtara: d\.utara \};/, 'tiap pintu: bisa diketuk + terdaftar di ROOM_DOORS');
  assert.match(g, /GEDUNG_CD\.push\(\{ nama: d\.nama, kotak: d\.kotak, badan: badan, depan: depan, utara: d\.utara, tapak: gedungCdTapak\(badan, depan\) \}\);/, 'I/J ikut sembunyi otomatis kamera');
  /* x pintu = doorXA/doorXB + offX; titik pintu 1,3 m di depan muka (z -51,7) */
  const dA = JSON.parse(/var doorXA = (\[[^\]]+\]);/.exec(HTML)[1]), dB = JSON.parse(/var doorXB = (\[[^\]]+\]);/.exec(HTML)[1]);
  assert.deepEqual(dA.map((x) => x - 44), PINTU.I); assert.deepEqual(dB.map((x) => x - 46), PINTU.J);
  assert.ok(dekat(-47.6 - 4.1, Z_MUKA + 1.3, 1e-9), 'titik pintu z -51,7');
  for (const gd of ['I', 'J']) for (const x of PINTU[gd]) assert.ok(x - 1 > F.B[gd].minX && x + 1 < F.B[gd].maxX, 'pintu ' + gd + ' x ' + x + ' di dalam muka gedung');
  assert.ok(dekat(PINTU.I[2], (F.B.I.minX + F.B.I.maxX) / 2, 1e-6) && dekat(PINTU.J[2], (F.B.J.minX + F.B.J.maxX) / 2, 1e-6), 'pintu tengah di pusat gedung (Fix Pintu Simetris)');
  /* genangan lampu dinding pintu + lampu palsu: K81-K100 ikut */
  assert.match(fungsi('suasanaSiapkan'), /for \(var ng = 61; ng <= 100; ng\+\+\)/, 'genangan lampu dinding pintu sampai K100');
});

test('I&J: collideBuilding mendorong keluar tapak I/J; tangga + kolom kanopi padat', () => {
  assert.deepEqual(F.collideBuilding(-45, -54), { x: -45, z: -52.6 }, 'di dalam I dekat muka -> dorong ke selatan (0,4 m di depan muka)');
  assert.deepEqual(F.collideBuilding(-15, -54), { x: -15, z: -52.6 }, 'di dalam J dekat muka -> dorong ke selatan');
  assert.deepEqual(F.collideBuilding(-45, -61.5), { x: -45, z: -62.4 }, 'di dalam I dekat punggung -> dorong ke utara');
  assert.deepEqual(F.collideBuilding(-15, -61.5), { x: -15, z: -62.4 }, 'di dalam J dekat punggung -> dorong ke utara');
  assert.deepEqual(F.collideBuilding(-30, -57), { x: -30, z: -57 }, 'celah I-J bebas'); assert.deepEqual(F.collideBuilding(-30, -40), { x: -30, z: -40 }, 'alun-alun bebas'); assert.deepEqual(F.collideBuilding(-45, -63.5), { x: -45, z: -63.5 }, 'lorong belakang bebas');
  for (const gd of ['I', 'J']) { const b = F.B[gd];
    for (let x = b.minX + 0.05; x < b.maxX; x += 0.45) for (let z = b.minZ + 0.05; z < b.maxZ; z += 0.45) { const c = F.collideBuilding(x, z); assert.ok(c.x <= b.minX - 0.399 || c.x >= b.maxX + 0.399 || c.z <= b.minZ - 0.399 || c.z >= b.maxZ + 0.399, 'titik di dalam ' + gd + ' (' + x.toFixed(2) + ',' + z.toFixed(2) + ') didorong keluar -> ' + JSON.stringify(c)); }
    /* sama persis dengan gedung sumbernya (digeser) */
    const s = GESER[gd];
    for (let x = b.minX - 1.03; x < b.maxX + 1.1; x += 0.37) for (let z = b.minZ - 1.03; z < b.maxZ + 1.1; z += 0.37) {
      const c = F.collideBuilding(x, z), a = F.collideBuilding(x - s.dx, z - s.dz), dc = Math.hypot(c.x - x, c.z - z), da = Math.hypot(a.x - (x - s.dx), a.z - (z - s.dz));
      assert.ok(dekat(dc, da, 1e-6), 'jarak dorong ' + gd + ' = ' + s.dari + ' digeser di ' + x.toFixed(2) + ',' + z.toFixed(2) + ' (' + dc + ' vs ' + da + ')');
      /* arah dorong sama, kecuali di titik yang persis sama jauh ke dua sisi (pembulatan boleh memilih sisi mana pun) */
      const seri = [x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z].sort((p, q) => p - q); if (seri[1] - seri[0] > 1e-6) assert.ok(dekat(c.x, a.x + s.dx, 1e-6) && dekat(c.z, a.z + s.dz, 1e-6), 'collide ' + gd + ' = ' + s.dari + ' digeser di ' + x.toFixed(2) + ',' + z.toFixed(2));
    }
  }
  assert.ok(adaPadat(F.STAIR_SOLIDS, { minX: -60.0, maxX: -58.4, minZ: -61.1, maxZ: -56.6 }), 'kolong tangga I (barat, seperti A)');
  assert.ok(adaPadat(F.STAIR_SOLIDS, { minX: -1.6, maxX: -0.4, minZ: -61.1, maxZ: -56.6 }) || adaPadat(F.STAIR_SOLIDS, { minX: -1.6, maxX: 0, minZ: -61.1, maxZ: -56.6 }), 'kolong tangga J (timur, seperti B)');
  /* kolong tangga = kolong tangga sumber digeser */
  const tA = F.STAIR_SOLIDS.find((s) => s.maxX === F.B.A.minX && s.minZ < -5.4), tB = F.STAIR_SOLIDS.find((s) => s.minX === F.B.B.maxX && s.minZ < -5.4);
  assert.ok(tA && tB, 'kolong tangga A + B ketemu');
  assert.ok(adaPadat(F.STAIR_SOLIDS, { minX: tA.minX - 44, maxX: tA.maxX - 44, minZ: tA.minZ - 47.6, maxZ: tA.maxZ - 47.6 }), 'kolong tangga I = A digeser ' + JSON.stringify(tA));
  assert.ok(adaPadat(F.STAIR_SOLIDS, { minX: tB.minX - 46, maxX: tB.maxX - 46, minZ: tB.minZ - 47.6, maxZ: tB.maxZ - 47.6 }), 'kolong tangga J = B digeser ' + JSON.stringify(tB));
  for (const x of [-58, -32, -28, -2]) assert.ok(adaPadat(F.PLAZA_SOLIDS, { minX: x - 0.15, maxX: x + 0.15, minZ: -52.55, maxZ: -52.25 }), 'kolom kanopi x ' + x + ' padat');
});

test('I&J: lantaiY tangga/koridor/balkon = A/B digeser (kedua level, kisi 0,2 m)', () => {
  for (const gd of ['I', 'J']) { const s = GESER[gd], a = F.B[s.dari];
    for (const lv of [0, 1]) { F.setLevel(lv);
      for (let x = a.minX - 2.43; x <= a.maxX + 2.5; x += 0.2) for (let z = a.minZ - 1.43; z <= a.maxZ + 2.5; z += 0.2) {
        const ya = F.lantaiY(x, z), yb = F.lantaiY(x + s.dx, z + s.dz);
        if (!dekat(ya, yb, 1e-6)) assert.fail('lantaiY beda di level ' + lv + ' ' + s.dari + '(' + x.toFixed(2) + ',' + z.toFixed(2) + ') = ' + ya + ' vs ' + gd + ' = ' + yb);
      } }
  }
  F.setLevel(1);
  assert.equal(F.lantaiY(-45, -52.6), F.BALCONY_Y, 'balkon I'); assert.equal(F.lantaiY(-15, -52.6), F.BALCONY_Y, 'balkon J');
  assert.ok(dekat(F.lantaiY(-59, -55), F.BALCONY_Y * 0.825, 1e-9), 'koridor tangga I level 1'); assert.ok(dekat(F.lantaiY(-1, -55), F.BALCONY_Y * 0.825, 1e-9), 'koridor tangga J level 1');
  assert.equal(F.lantaiY(-30, -52.6), 0, 'celah I-J bukan balkon (balkon I berhenti di x -32,4, balkon J mulai x -27,6)'); assert.equal(F.lantaiY(-30, -40), 0, 'alun-alun bukan balkon');
  F.setLevel(0);
  assert.equal(F.lantaiY(-45, -52.6), 0, 'di tanah di bawah balkon I = 0 (tidak teleport ke lantai 2)'); assert.equal(F.lantaiY(-15, -52.6), 0, 'di bawah balkon J = 0');
  assert.equal(F.lantaiY(-59, -55), 0, 'koridor I level 0 = 0'); assert.equal(F.lantaiY(-59, -61.35), F.BALCONY_Y * 0.03125, 'strip masuk tangga I naik bertahap'); assert.equal(F.lantaiY(-1, -61.35), F.BALCONY_Y * 0.03125, 'strip masuk tangga J naik bertahap');
});

test('I&J: clampBalcony koridor + balkon = A/B digeser', () => {
  for (const gd of ['I', 'J']) { const s = GESER[gd], a = F.B[s.dari];
    /* pita 1 m di sekeliling gedung: lebih jauh dari itu balkon tetangga (jarak A-B 7,4 m, I-J 5,4 m) bisa jadi yang terdekat */
    for (let x = a.minX - 0.93; x <= a.maxX + 1; x += 0.3) for (let z = a.minZ - 1.43; z <= a.maxZ + 2.5; z += 0.3) {
      const p = F.clampBalcony(x, z), q = F.clampBalcony(x + s.dx, z + s.dz);
      assert.ok(dekat(p.x + s.dx, q.x, 1e-6) && dekat(p.z + s.dz, q.z, 1e-6), 'clampBalcony ' + s.dari + '(' + x.toFixed(2) + ',' + z.toFixed(2) + ') -> ' + JSON.stringify(p) + ' vs ' + gd + ' -> ' + JSON.stringify(q));
    } }
  assert.deepEqual(F.clampBalcony(-59, -55), { x: -59, z: -55 }, 'koridor I'); assert.deepEqual(F.clampBalcony(-45, -52.5), { x: -45, z: -52.5 }, 'balkon I');
  assert.deepEqual(F.clampBalcony(-1, -55), { x: -1, z: -55 }, 'koridor J'); assert.deepEqual(F.clampBalcony(-15, -52.5), { x: -15, z: -52.5 }, 'balkon J');
  assert.deepEqual(F.clampBalcony(-45, -45), { x: -45, z: -52.2 }, 'alun-alun dekat I -> tepi balkon I (tidak jatuh)'); assert.deepEqual(F.clampBalcony(-15, -45), { x: -15, z: -52.2 }, 'alun-alun dekat J -> tepi balkon J');
  assert.deepEqual(F.clampBalcony(-30.5, -52.5), { x: -32.7, z: -52.5 }, 'celah I-J -> ujung balkon I (tidak menyeberang di udara)'); assert.deepEqual(F.clampBalcony(-29.5, -52.5), { x: -27.3, z: -52.5 }, 'celah I-J -> ujung balkon J');
  /* tepi utara koridor (z -61,6) tidak dijepit = turun ke tanah lewat strip masuk */
  assert.deepEqual(F.clampBalcony(-59, -61.5), { x: -59, z: -61.5 }); assert.deepEqual(F.clampBalcony(-1, -61.5), { x: -1, z: -61.5 });
});

test('I&J: sembunyi otomatis kamera — I/J menghadap selatan seperti E (kamera di utara/dalam gedung: badan + depan hilang; avatar di balkon: depan tetap)', () => {
  const kode = varBaris('BUILDING_I') + varBaris('BUILDING_J') + varBaris('BUILDING_E') + '\nvar GEDUNG_CD = [];\n' + fungsi('gedungCdPerbarui')
    + '\nreturn function (cam, ax, az, lv) { GEDUNG_CD.length = 0; [{ kotak: BUILDING_I, utara: false }, { kotak: BUILDING_J, utara: false }, { kotak: BUILDING_E, utara: false }].forEach(function (e, i) { GEDUNG_CD.push({ nama: "IJE"[i], kotak: e.kotak, utara: e.utara, badan: {}, depan: {} }); });'
    + ' gedungCdPerbarui(cam, ax, az, lv); return GEDUNG_CD.map(function (G) { return G.nama + (G.badan.visible ? "B" : "-") + (G.depan.visible ? "D" : "-"); }).join(" "); };';
  const run = new Function(kode)();
  const ij = (...a) => run(...a).slice(0, 7); /* hanya I dan J (E ikut di daftar sebagai pembanding di bawah) */
  assert.equal(ij({ x: -45, z: -40 }, -45, -45, 0), 'IBD JBD', 'kamera di alun-alun: semua tampil');
  assert.equal(ij({ x: -45, z: -64 }, -45, -50, 0), 'I-- JBD', 'kamera di belakang I: I sembunyi, J tetap');
  assert.equal(ij({ x: -15, z: -64 }, -15, -50, 0), 'IBD J--', 'kamera di belakang J: J sembunyi, I tetap');
  assert.equal(ij({ x: -45, z: -57 }, -45, -50, 0), 'I-- JBD', 'kamera di dalam I');
  assert.equal(ij({ x: -45, z: -64 }, -45, -52.6, 1), 'I-D JBD', 'avatar di balkon I: pijakan (depan) tetap');
  assert.equal(ij({ x: -15, z: -64 }, -15, -52.6, 1), 'IBD J-D', 'avatar di balkon J');
  assert.equal(ij({ x: -30, z: -64 }, -30, -50, 0), 'IBD JBD', 'kamera di belakang celah I-J: tidak ada yang disembunyikan');
  assert.equal(ij({ x: 0, z: 20 }, 0, 12, 0), 'IBD JBD', 'kamera di halaman kos (selatan jauh): I/J tampil');
  /* perilaku I = perilaku E digeser (E juga menghadap selatan): bandingkan di kisi kamera */
  const dx = F.B.I.minX - F.B.E.minX, dz = F.B.I.minZ - F.B.E.minZ;
  for (let cx = -70; cx <= -38; cx += 1.7) for (let cz = -17; cz <= 2; cz += 0.9) for (const lv of [0, 1]) {
    const e = run({ x: cx, z: cz }, -53.4, lv ? -5.0 : 0, lv).split(' ')[2].slice(1), i = run({ x: cx + dx, z: cz + dz }, -53.4 + dx, (lv ? -5.0 : 0) + dz, lv).split(' ')[0].slice(1);
    assert.equal(i, e, 'I vs E kamera (' + cx.toFixed(1) + ',' + cz.toFixed(1) + ') level ' + lv);
  }
});

/* ---------- titik muncul ---------- */
test('I&J: spawnGedung — K81-90 muncul di depan I, K91-100 di depan J; 1,5-4 m dari muka, menghadap gedung, bebas tabrakan (benda padat saat main)', () => {
  for (let n = 81; n <= 90; n++) assert.equal(F.spawnGedung(n), F.SPAWN_GEDUNG.I, 'K' + n); for (let n = 91; n <= 100; n++) assert.equal(F.spawnGedung(n), F.SPAWN_GEDUNG.J, 'K' + n);
  assert.equal(F.spawnGedung(101), null); assert.equal(F.spawnGedung(0), null);
  assert.ok(D.dinamis.length > 100, 'benda padat alun-alun + taman ikut diperiksa (' + D.dinamis.length + ')');
  for (const g of ['I', 'J']) {
    const s = F.SPAWN_GEDUNG[g], b = F.B[g];
    assert.ok(s.x > b.minX && s.x < b.maxX, g + ' di rentang x gedung');
    const jarak = s.z - b.maxZ; assert.ok(jarak >= 1.5 && jarak <= 4, g + ' jarak ke muka ' + jarak);
    assert.equal(s.rot, Math.PI, g + ' menghadap gedung (utara)'); assert.equal(s.yaw, 0, g + ' kamera di belakang avatar (selatan)');
    assert.ok(Math.abs(s.x - PINTU[g][2]) <= 0.5, g + ' di depan pintu tengah');
    assert.ok(s.x > F.YARD.minX + 0.5 && s.x < F.YARD.maxX - 0.5 && s.z > F.YARD.minZ + 0.5 && s.z < F.YARD.maxZ - 0.5, g + ' di dalam halaman');
    F.setLevel(0); assert.equal(F.lantaiY(s.x, s.z), 0, g + ' di tanah');
    assert.ok(D.bebas(s.x, s.z), g + ' tidak di dalam benda ' + D.penghalang(s.x, s.z));
    /* pemeriksa yang sama dengan tests/muncul-gedung.test.js: ruang bebas r <= 1,4 m di 32 arah + bisa jalan 1,2 m ke 4 arah */
    for (let a = 0; a < 32; a++) for (let r = 0.1; r <= 1.4001; r += 0.1) { const x = s.x + Math.cos(a / 32 * 2 * Math.PI) * r, z = s.z + Math.sin(a / 32 * 2 * Math.PI) * r; assert.ok(D.bebas(x, z), g + ' ruang bebas r ' + r.toFixed(1) + ' arah ' + a + ' terhalang ' + D.penghalang(x, z)); }
    for (const d of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { let x = s.x, z = s.z, n = 0; for (let i = 0; i < 24; i++) { const c = D.langkah(x + d[0] * 0.05, z + d[1] * 0.05); n += Math.hypot(c.x - x, c.z - z); x = c.x; z = c.z; } assert.ok(n > 1.19, g + ' bisa jalan ' + d); }
    for (const h of Object.keys(F.B)) if (h !== g) { const o = F.B[h], ddx = Math.max(o.minX - s.x, 0, s.x - o.maxX), ddz = Math.max(o.minZ - s.z, 0, s.z - o.maxZ); assert.ok(Math.hypot(ddx, ddz) > jarak, g + ' lebih dekat ke gedungnya sendiri daripada ' + h); }
    assert.ok(pos('yard', s.x, s.z), g + ' lolos validasi posisi multiplayer (pemain lain melihatnya di sana)');
  }
});

/* ---------- jalan kaki ---------- */
test('I&J: jalur jalan kaki — titik muncul tamu (0,12) -> gapura alun-alun (-30,-18) -> tiap pintu bawah I/J -> kaki tangga, tanpa tersangkut', () => {
  const J = D.jangkauan(0, 12);
  const gap = J.jarak(-30, -18); assert.ok(gap < Infinity, 'gapura The Lotus Court terjangkau dari titik muncul tamu'); assert.ok(gap <= 60 + 6, 'tanpa memutar jauh: ' + gap.toFixed(1) + ' m (siku 60 m)');
  /* lewat gapura = jalan lurus menembus bukaan busur (bukan memutar lewat celah lain) */
  const tembus = D.jalanKe(-30, -14, -30, -23); assert.ok(Math.abs(tembus.x + 30) < 0.05 && Math.abs(tembus.z + 23) < 0.2, 'jalan lurus lewat bukaan gapura ' + JSON.stringify(tembus));
  const dalam = J.jarak(-30, -23); assert.ok(dalam > gap && dalam <= gap + 5.5, 'sisi dalam gapura dicapai LEWAT gapura (' + dalam.toFixed(1) + ' vs ' + gap.toFixed(1) + ')');
  const sampai = (x, z, nama, lewat) => {
    const d = J.jarak(x, z), siku = gap + Math.abs(x + 30) + Math.abs(z + 18) + (lewat || 0);
    assert.ok(d < Infinity, nama + ' (' + x + ',' + z + ') terjangkau jalan kaki dari titik muncul tamu');
    /* + 12 m: mengitari kolam (8 m) + petak rumput 11x21 m, lalu masuk selasar lewat 3 celah planter (x -45, -30, -15) */
    assert.ok(d <= siku + 12, nama + ' tanpa memutar jauh: jalan ' + d.toFixed(1) + ' m, lewat gapura siku ' + siku.toFixed(1) + ' m');
    return d;
  };
  for (const g of ['I', 'J']) {
    for (const x of PINTU[g]) {
      sampai(x, Z_MUKA + 0.45, 'depan pintu ' + g + ' x ' + x);
      /* dari titik muncul gedung itu sendiri ke tiap pintunya: jalan menyusuri selasar (2 ruas lurus) */
      const s = F.SPAWN_GEDUNG[g]; let q = D.jalanKe(s.x, s.z, x, s.z); q = D.jalanKe(q.x, q.z, x, Z_MUKA + 0.45);
      assert.ok(Math.abs(q.x - x) < 0.3 && q.z < Z_MUKA + 0.6, 'titik muncul ' + g + ' -> pintu x ' + x + ' berhenti di ' + JSON.stringify(q));
    }
    sampai(F.SPAWN_GEDUNG[g].x, F.SPAWN_GEDUNG[g].z, 'titik muncul ' + g);
  }
  /* kaki tangga: strip masuk di ujung UTARA koridor (z -61,6..-61,1), dicapai lewat samping gedung + lorong belakang */
  sampai(-59, -61.4, 'kaki tangga I', 0); sampai(-1, -61.4, 'kaki tangga J', 0);
  let i = D.jalanKe(-61, -51, -61, -63.2); i = D.jalanKe(i.x, i.z, -59, -63.2); i = D.jalanKe(i.x, i.z, -59, -61.4); assert.ok(Math.abs(i.x + 59) < 0.3 && Math.abs(i.z + 61.4) < 0.3, 'kaki tangga I lewat sisi barat + lorong belakang ' + JSON.stringify(i));
  let j = D.jalanKe(1, -51, 1, -63.2); j = D.jalanKe(j.x, j.z, -1, -63.2); j = D.jalanKe(j.x, j.z, -1, -61.4); assert.ok(Math.abs(j.x + 1) < 0.3 && Math.abs(j.z + 61.4) < 0.3, 'kaki tangga J lewat sisi timur + lorong belakang ' + JSON.stringify(j));
  /* naik: dari strip masuk ke koridor lantai 2 lalu sepanjang balkon sampai pintu terjauh (clampBalcony tidak menjebak) */
  F.setLevel(1);
  for (const [x0, xs] of [[-59, PINTU.I], [-1, PINTU.J]]) for (const x of xs) {
    let p = F.clampBalcony(x0, -61.4); for (const [tx, tz] of [[x0, -52.5], [x, -52.5]]) for (let n = 0; n < 800; n++) { const ddx = tx - p.x, ddz = tz - p.z, d = Math.hypot(ddx, ddz); if (d < 0.08) break; p = F.clampBalcony(p.x + ddx / d * 0.06, p.z + ddz / d * 0.06); }
    assert.ok(Math.abs(p.x - x) < 0.2 && Math.abs(p.z + 52.5) < 0.2, 'lantai 2: tangga -> depan pintu x ' + x + ' berhenti di ' + JSON.stringify(p)); assert.equal(F.lantaiY(p.x, p.z), F.BALCONY_Y);
  }
  F.setLevel(0);
  /* lorong belakang I/J + celah I-J bisa dilalui; semua lolos validasi posisi */
  for (const [x, z, nama] of [[-45, -63.5, 'lorong belakang I'], [-15, -63.5, 'lorong belakang J'], [-31.15, -57.2, 'celah I-J sisi barat pohon fokus'], [-28.85, -57.2, 'celah I-J sisi timur pohon fokus'], [-30, -59.5, 'celah I-J ujung utara'], [-30, -45, 'alun-alun utara kolam'], [-43, -30, 'alun-alun barat (jalan lingkar)'], [-17, -30, 'alun-alun timur (jalan lingkar)'], [-58, -35.5, 'tepi barat alun-alun'], [-2, -35.5, 'tepi timur alun-alun']]) { assert.ok(J.bisa(x, z), nama + ' terjangkau'); assert.ok(pos('yard', x, z), nama + ' sah'); }
  assert.ok(!pos('yard', -30, -66.5), 'di luar pagar utara ditolak'); assert.ok(pos('yard', -30, -65.9), 'toleransi 1 m (pola lama)');
});

test('I&J: benda baru alun-alun punya tabrakan — pagar tanaman, kaki gapura, kolam, planter, pohon; tapak lama E/G bersih', () => {
  /* pagar tanaman z -18 padat: jalan lurus ke utara di luar bukaan gapura berhenti di pagar */
  const t1 = D.jalanKe(-40, -14, -40, -23); assert.ok(t1.z > -17.6, 'pagar tanaman padat ' + JSON.stringify(t1));
  const t2 = D.jalanKe(-10, -14, -10, -23); assert.ok(t2.z > -17.6, 'pagar tanaman padat (timur) ' + JSON.stringify(t2));
  /* 2 kaki gapura The Lotus Court padat, bukaan di antaranya >= 3 m */
  const kaki = F.PLAZA_SOLIDS.filter((s) => dekat(s.minZ, -18.4, 1e-6) && dekat(s.maxZ, -17.6, 1e-6)).sort((a, b) => a.minX - b.minX);
  assert.equal(kaki.length, 2, 'dua kaki gapura'); assert.ok(kaki[0].maxX < -30 && kaki[1].minX > -30 && kaki[1].minX - kaki[0].maxX >= 3 + 0.8, 'bukaan bersih >= 3 m untuk badan r 0,4 (' + (kaki[1].minX - kaki[0].maxX).toFixed(2) + ' m antar kaki)');
  assert.ok(dekat((kaki[0].maxX + kaki[1].minX) / 2, -30, 1e-6), 'bukaan berpusat di x -30');
  /* kolam teratai padat: jalan lurus dari selatan berhenti di tepi; tepi kolam bisa dikelilingi */
  const t3 = D.jalanKe(-30, -26, -30, -40); assert.ok(t3.z > F.ALUN.cz + 3.9, 'kolam padat ' + JSON.stringify(t3));
  assert.ok(!D.bebas(F.ALUN.cx, F.ALUN.cz), 'pusat kolam tidak bisa diinjak');
  const J = D.jangkauan(0, 12); for (const [x, z] of [[-30, -30.6], [-30, -40.4], [-34.9, -35.5], [-25.1, -35.5]]) assert.ok(J.bisa(x, z), 'keliling kolam ' + x + ',' + z);
  /* planter utara alun-alun (z -49..-47) padat, dengan celah di depan pintu tengah I, celah I-J, dan pintu tengah J */
  for (const [a, b] of [[-58.4, -46.2], [-43.8, -32.4], [-27.6, -16.2], [-13.8, -1.6]]) assert.ok(adaPadat(F.PLAZA_SOLIDS, { minX: a, maxX: b, minZ: -49, maxZ: -47 }), 'planter x ' + a + '..' + b);
  /* celah planter 2,4 m; petak rumput plaza menutup separuh baratnya (I) / timurnya (J) di selatan z -46 -> jalur lurusnya 0,4 m ke sisi kolam */
  for (const x of [PINTU.I[2] + 0.4, -30, PINTU.J[2] - 0.4]) { const q = D.jalanKe(x, -46.2, x, -51); assert.ok(Math.abs(q.x - x) < 0.05 && Math.abs(q.z + 51) < 0.2, 'celah planter x ' + x + ' tembus lurus ' + JSON.stringify(q)); }
  /* tiap pohon taman punya kotak padat di batangnya, dan berdiri di dalam halaman */
  assert.ok(D.pohon.length >= 50, 'pohon taman ditanam (' + D.pohon.length + '); BANGUN6: 10 pohon taman tengah halaman lama dicabut');
  for (const p of D.pohon) {
    assert.ok(F.PLAZA_SOLIDS.some((s) => p.x >= s.minX && p.x <= s.maxX && p.z >= s.minZ && p.z <= s.maxZ), 'pohon ' + p.jenis + ' (' + p.x + ',' + p.z + ') punya tabrakan');
    assert.ok(p.x > F.YARD.minX - 1 && p.x < F.YARD.maxX + 1 && p.z > F.YARD.minZ - 1 && p.z < F.YARD.maxZ + 1, 'pohon ' + p.jenis + ' di dalam pagar');
    for (const g of Object.keys(F.B)) { const b = F.B[g]; assert.ok(!(p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ), 'pohon ' + p.jenis + ' (' + p.x + ',' + p.z + ') tidak tumbuh di dalam gedung ' + g); }
  }
  assert.ok(new Set(D.pohon.map((p) => p.jenis)).size >= 8, 'pohon beda-beda jenis (koreksi Ryan 9 Des): ' + [...new Set(D.pohon.map((p) => p.jenis))].join(', '));
  /* tidak ada benda padat tak terlihat di tapak lama E/G (z -7..2) selain planter baris depan (z -2..0) */
  const sisa = F.PLAZA_SOLIDS.filter((s) => (dekat(s.minZ, 2.45, 1e-6) && dekat(s.maxZ, 2.75, 1e-6)) || (dekat(s.minZ, -6.1, 1e-6) && dekat(s.maxZ, -1.6, 1e-6)));
  assert.equal(sisa.length, 0, 'kolom kanopi / kolong tangga E/G lama tidak tertinggal ' + JSON.stringify(sisa)); assert.ok(!F.STAIR_SOLIDS.some((s) => dekat(s.minZ, -6.1, 1e-6) && s.maxX < -60), 'kolong tangga E/G lama dicabut');
});

test('I&J: depan pintu bawah I/J lega — tidak ada benda padat dalam 0,9 m (standar yang sama dengan pintu G/H)', () => {
  /* depan pintu I/J: tidak ada benda padat dalam 0,9 m (z -53..-51,8) — standar yang sama dengan pintu G/H */
  const sesak = []; for (const g of ['I', 'J']) for (const x of PINTU[g]) for (const s of F.PLAZA_SOLIDS) if (s.minX < x + 0.9 && s.maxX > x - 0.9 && s.minZ < Z_MUKA + 1.2 && s.maxZ > Z_MUKA) sesak.push('pintu ' + g + ' x ' + x + ': ' + JSON.stringify(s));
  assert.deepEqual(sesak, [], 'benda padat dalam 0,9 m di depan pintu');
  /* dan tiap pintu bisa didatangi lurus dari selasar */
  for (const g of ['I', 'J']) for (const x of PINTU[g]) { const q = D.jalanKe(x, -50.6, x, Z_MUKA + 0.45); assert.ok(Math.abs(q.x - x) < 0.05 && q.z < Z_MUKA + 0.6, 'lurus ke pintu ' + g + ' x ' + x + ' ' + JSON.stringify(q)); }
});

/* ---------- lampu + nama gapura ---------- */
test('I&J: nol PointLight / SpotLight baru (lampu palsu saja) — jumlah sama dengan dasar sebelum perluasan', () => {
  const hitung = (s, re) => (s.match(re) || []).length;
  const DASAR = { titik: 6, sorot: 0 }; /* dihitung dari alat/dasar-24455fc1.html (rakitan 80 kamar yang lulus 622/622) */
  const dasar = path.join(ROOT, '..', 'alat', 'dasar-24455fc1.html');
  if (fs.existsSync(dasar)) { const B = fs.readFileSync(dasar, 'utf8'); assert.equal(hitung(B, /new THREE\.PointLight\b/g), DASAR.titik, 'angka dasar PointLight cocok dengan berkas dasar'); assert.equal(hitung(B, /new THREE\.SpotLight\b/g), DASAR.sorot, 'angka dasar SpotLight cocok dengan berkas dasar'); }
  assert.equal(hitung(HTML, /new THREE\.PointLight\b/g), DASAR.titik, 'PointLight tidak bertambah'); assert.equal(hitung(HTML, /new THREE\.SpotLight\b/g), DASAR.sorot, 'SpotLight tidak bertambah');
  assert.equal(hitung(HTML, /THREE\.PointLight\b/g), DASAR.titik, 'tidak ada PointLight lewat jalan lain'); assert.equal(hitung(HTML, /THREE\.SpotLight\b/g), DASAR.sorot);
  const lanskap = HTML.slice(HTML.indexOf('var ALUN = {'), HTML.indexOf('var GEDUNG_CD = [];\nfunction bangunGedungCD('));
  assert.ok(lanskap.length > 20000, 'blok alun-alun + taman ketemu');
  assert.ok(!/(Point|Spot|RectArea|Directional|Hemisphere)Light/.test(lanskap), 'alun-alun + taman + gapura tanpa lampu sungguhan');
  assert.ok(!/MeshStandardMaterial|MeshPhongMaterial|MeshPhysicalMaterial/.test(lanskap), 'bahan baru hanya Lambert/Basic');
  assert.match(lanskap, /TMN\.bahanNyala = new THREE\.MeshBasicMaterial\(\{ vertexColors: true, name: 'taman-nyala' \}\);/, 'kepala lampu taman = Basic');
  assert.ok(F.ALUN_GENANG.length >= 10, 'cahaya malam = genangan palsu (' + F.ALUN_GENANG.length + ' genangan)');
  assert.match(fungsi('suasanaSiapkan'), /ALUN_GENANG\.forEach\(function \(q\) \{ gh\.push\(q\); \}\);/, 'genangan alun-alun masuk peta genangan yang sama');
});

test('I&J: nama gapura — The Lotus Court + Kosan Ibu Kos (BANGUN6: nama Inggris halaman lama dicabut, balik papan awal); tiap gapura busur memakai namanya', () => {
  assert.deepEqual(F.GAPURA_NAMA, { lotus: 'The Lotus Court', kos: 'Kosan Ibu Kos' });
  assert.deepEqual(Object.values(F.GAPURA_NAMA).sort(), ['Kosan Ibu Kos', 'The Lotus Court']);
  const panggil = [...HTML.matchAll(/gapuraBusur\(\{[^\n]*?namaA: GAPURA_NAMA\.(\w+), namaB: GAPURA_NAMA\.(\w+)[^\n]*?\}\);/g)].map((m) => m[1] + '/' + m[2]).sort();
  assert.deepEqual(panggil, ['kos/kos', 'kos/kos', 'lotus/lotus'], '3 gapura busur: alun-alun, gerbang kos (2 alam)');
  assert.match(HTML, /gapuraBusur\(\{ K: K, Kk: Kk, x: -30, z: -18, sumbu: 'x', ri: 2\.16, ro: 2\.86, yk: 3\.0, tebal: 0\.52, mat: G\.beton, hex: 0xf1ece0, namaA: GAPURA_NAMA\.lotus, namaB: GAPURA_NAMA\.lotus, busurTeks: 5\.3 \}\);/, 'gapura alun-alun di (-30; -18), nama di kedua muka');
  for (const k of Object.keys(F.GAPURA_NAMA)) assert.ok(new Set(panggil.join('/').split('/')).has(k), 'nama ' + k + ' terpasang di sebuah gapura');
  /* nama tidak ditulis ulang sebagai teks lepas (satu sumber) + papan lurus lama dicabut */
  for (const n of ['The Lotus Court']) assert.equal(HTML.replace(/\/\*[\s\S]*?\*\//g, '').split("'" + n + "'").length - 1, 1, n + ' hanya didefinisikan di GAPURA_NAMA');
  for (const n of ['The Palm Court', 'The Bloom Walk', 'The Stone Garden']) assert.equal(HTML.replace(/\/\*[\s\S]*?\*\//g, '').split("'" + n + "'").length - 1, 0, n + ' dicabut (BANGUN6)');
  assert.doesNotMatch(HTML, /KOMPLEK TETANGGA|HALAMAN BARAT/); /* BANGUN11: papan nama gapura lama dicabut */
  assert.match(HTML, /x: -20, z: 10[^\n]*namaA: '', namaB: ''/, 'BANGUN11: busur dekat jemuran tanpa nama');
  const gb = fungsi('gapuraBusur');
  assert.match(gb, /\[o\.namaA, o\.namaB\]\.forEach\(function \(nm, baris\) \{/, 'dua nama = dua muka busur'); assert.match(gb, /String\(nm\)\.toUpperCase\(\)/, 'huruf kapital');
  assert.match(gb, /if \(o\.solid !== false\) \{[^\n]*PLAZA_SOLIDS\.push\(/, 'kaki gapura padat kecuali yang berdiri di pagar padat lama');
});
