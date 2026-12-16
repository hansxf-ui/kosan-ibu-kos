'use strict';
/* Tes unit Gedung E & F (Opsi D — Komplek Sebelah, K41-K60) — fungsi murni
   diambil VERBATIM dari index.html. Jalankan: node --test tests/gedung-ef.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const antara = (a, b) => { const i = HTML.indexOf(a), j = HTML.indexOf(b, i); assert.ok(i > 0 && j > i, a); return HTML.slice(i, j); };
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const varBaris = (n) => { const i = HTML.indexOf('var ' + n + ' = '); assert.ok(i > 0, n); return HTML.slice(i, HTML.indexOf(';', i) + 1); };
const F = new Function(antara('/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */')
  + antara('/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */')
  + varBaris('BALCONY_Y') + '\nvar avatarLevel = 0;\n' + fungsi('lantaiY') + fungsi('clampBalcony')
  + '\nreturn { previewFor, roomFor, collideBuilding, resolveAABB, mpRealmDikenal, mpValidasiPos, lantaiY, clampBalcony,'
  + ' setLevel: function (l) { avatarLevel = l; }, YARD, BUILDING, BUILDING_B, BUILDING_C, BUILDING_D, BUILDING_E, BUILDING_F, STAIR_SOLIDS, PLAZA_SOLIDS, JUMLAH_KAMAR, CERMIN_CD_Z, BALCONY_Y, HALAMAN_EF, HALAMAN_EF_TENGAH, CEMARA_EF, HALAMAN_EF_BANGKU, HALAMAN_EF_PLANTER, TAMAN_UTARA, LAPANGAN_EF };')();
/* denah 2b (11 Des): benda padat alun-alun + taman ditambahkan ke PLAZA_SOLIDS saat game dimuat (bangunAlunAlun + bangunTaman);
   tes benda padat / jalan kaki di berkas ini memakai daftar SAAT MAIN, bukan hanya daftar statis */
const DEN = require('./bantu-denah').muatDenah(HTML);
for (const s of DEN.dinamis) F.PLAZA_SOLIDS.push(s);
const dekat = (a, b, eps) => Math.abs(a - b) <= (eps || 0.001);
const pos = (realm, x, z) => F.mpValidasiPos({ id: 'pabc1', nama: 'cici', gender: 'cewek', realm: realm, x: x, z: z, rot: 0, gerak: 0, ts: 1, pose: 'stand' }, 'pdiri');

test('E&F: posisi sesuai denah 2b (11 Des: E sebaris A/B di z -14,4..-5,4; F tetap; halaman z -5,4..18), YARD meluas ke barat + ke utara (alun-alun)', () => {
  assert.deepEqual(F.BUILDING_E, { minX: -66.8, maxX: -40, minZ: -14.4, maxZ: -5.4 }, 'denah 2b: E digeser 7,4 m ke utara');
  assert.equal(F.BUILDING_E.minZ, F.BUILDING.minZ, 'tepi utara E sebaris A'); assert.equal(F.BUILDING_E.maxZ, F.BUILDING.maxZ, 'muka E sebaris muka A');
  assert.equal(F.BUILDING_F.minZ - F.BUILDING_E.maxZ, 23.4, 'jarak antar baris E-F 23,4 m (A-C: 24 m)');
  assert.deepEqual(F.BUILDING_F, { minX: -66.8, maxX: -40, minZ: 18, maxZ: 27 });
  assert.equal(F.YARD.minX, -103.6, 'Gedung G & H (1 Des): minX -68,4 -> -102 (muka barat koridor tangga G/H)');
  assert.equal(F.YARD.maxX, 47.2); /* butir K (12 Des): 46 -> 47,2 */
  assert.equal(F.YARD.minZ, -65, 'denah 2b: -17 -> -65 (lorong belakang Gedung I/J)'); assert.equal(F.YARD.maxZ, 28);
  assert.equal(F.JUMLAH_KAMAR, 100);
  /* yard lama utuh: A/B/C/D tidak berubah */
  assert.deepEqual(F.BUILDING_C, { minX: -14.4, maxX: 12.4, minZ: 18.6, maxZ: 27 });
  assert.deepEqual(F.BUILDING_D, { minX: 17.6, maxX: 44.4, minZ: 18.6, maxZ: 27 });
});

test('E&F: STAIR_SOLIDS koridor barat + strip masuk TIDAK padat', () => {
  const ada = (k) => F.STAIR_SOLIDS.some((s) => s.minX === k.minX && s.maxX === k.maxX && s.minZ === k.minZ && s.maxZ === k.maxZ);
  assert.ok(ada({ minX: -68.4, maxX: -66.8, minZ: -13.5, maxZ: -9.0 }), 'koridor E (denah 2b: z -7,4)');
  assert.ok(!ada({ minX: -68.4, maxX: -66.8, minZ: -6.1, maxZ: -1.6 }), 'kolong tangga E lama dicabut');
  assert.ok(ada({ minX: -68.4, maxX: -66.8, minZ: 21.6, maxZ: 26.1 }), 'koridor F');
  /* strip masuk tidak padat: avatar level 0 bisa masuk lewat sana */
  assert.equal(F.lantaiY(-67.4, -13.75), F.BALCONY_Y * 0.03125, 'strip E naik bertahap');
  assert.equal(F.lantaiY(-67.4, -6.35), 0, 'strip E lama (z -6,6..-6,1) kini tanah biasa');
  assert.equal(F.lantaiY(-67.4, 26.35), F.BALCONY_Y * 0.03125, 'strip F naik bertahap');
});

test('E&F: PLAZA_SOLIDS — pagar barat padat TERMASUK celah (KUNCI E&F 19 Nov), pohon penanda, lampu jalan, kanopi E/F', () => {
  const ada = (k) => F.PLAZA_SOLIDS.some((s) => s.minX === k.minX && s.maxX === k.maxX && s.minZ === k.minZ && s.maxZ === k.maxZ);
  assert.ok(ada({ minX: -20.15, maxX: -19.85, minZ: -17.6, maxZ: 8 }), 'pagar barat utara (padat; denah 2b: ujung utara -18 -> -17,6, bertemu pagar tanaman z -18)');
  assert.ok(ada({ minX: -20.15, maxX: -19.85, minZ: 12, maxZ: 29 }), 'pagar barat selatan (padat)');
  /* 22 Nov — palang celah dicabut: celah z 8..12 BEBAS (jalan kaki ke Komplek Tetangga dibuka; daftar tetap terkunci di server). */
  assert.ok(!ada({ minX: -20.15, maxX: -19.85, minZ: 8, maxZ: 12 }), 'celah z 8..12 bebas (palang dicabut)');
  assert.ok(ada({ minX: -17.6, maxX: -16.4, minZ: 12.4, maxZ: 13.6 }), 'pohon (-17, 13) padat ±0,6 m (pindah dari (-17, 8))');
  /* lampu jalan kiri-kanan: 4 per sisi (x -22/-27/-32/-37), utara z 7,7 + selatan z 12,3 */
  for (const lx of [-22, -27, -32, -37]) {
    assert.ok(ada({ minX: lx - 0.15, maxX: lx + 0.15, minZ: 7.55, maxZ: 7.85 }), 'lampu jalan utara x ' + lx);
    assert.ok(ada({ minX: lx - 0.15, maxX: lx + 0.15, minZ: 12.15, maxZ: 12.45 }), 'lampu jalan selatan x ' + lx);
  }
  assert.ok(ada({ minX: -66.55, maxX: -66.25, minZ: -4.95, maxZ: -4.65 }), 'kanopi E barat (denah 2b: z -7,4)');
  assert.ok(ada({ minX: -40.55, maxX: -40.25, minZ: -4.95, maxZ: -4.65 }), 'kanopi E timur');
  assert.ok(!F.PLAZA_SOLIDS.some((s) => s.minZ === 2.45 && s.maxZ === 2.75), 'kolom kanopi lama E/G (z 2,45..2,75) tidak tertinggal');
  assert.ok(ada({ minX: -66.55, maxX: -66.25, minZ: 17.25, maxZ: 17.55 }), 'kanopi F barat');
  assert.ok(ada({ minX: -40.55, maxX: -40.25, minZ: 17.25, maxZ: 17.55 }), 'kanopi F timur');
  /* lorong pendekatan strip barat (z 8..12) bebas: jemuran berakhir z 7,1 */
  assert.ok(pos('yard', -17, 10), 'lorong celah sah');
});

test('E&F: collideBuilding mendorong keluar dari footprint E/F; halaman bebas', () => {
  assert.deepEqual(F.collideBuilding(-53.4, -8.4), { x: -53.4, z: -5.0 }, 'di dalam E -> dorong ke muka selatan');
  assert.deepEqual(F.collideBuilding(-53.4, -14.2), { x: -53.4, z: -14.8 }, 'di dalam E dekat punggung -> dorong ke utara');
  assert.deepEqual(F.collideBuilding(-53.4, -1), { x: -53.4, z: -1 }, 'tapak E lama (z -7..2) kini halaman: bebas');
  assert.deepEqual(F.collideBuilding(-53.4, 18), { x: -53.4, z: 17.6 }, 'di dalam F -> dorong ke muka utara');
  assert.deepEqual(F.collideBuilding(-53.4, 10), { x: -53.4, z: 10 }, 'halaman z -5,4..18 bebas');
  assert.deepEqual(F.collideBuilding(-53.4, 10.5), { x: -53.4, z: 10.5 }, 'halaman bebas');
});

test('E&F: lantaiY ramp + balkon (E naik ke selatan, F naik ke utara)', () => {
  F.setLevel(0);
  assert.equal(F.lantaiY(-67.4, -7.4), 0, 'koridor E level 0 = 0 (tanpa teleport — pola Fix Loop C1, sama kayak koridor A/C/D)');
  assert.equal(F.lantaiY(-53.4, -5.0), 0, 'balkon E di tanah = 0 (tidak teleport)');
  F.setLevel(1);
  assert.ok(dekat(F.lantaiY(-67.4, -7.4), F.BALCONY_Y * 0.825), 'koridor E level 1');
  assert.equal(F.lantaiY(-67.4, -6.0), F.BALCONY_Y, 'puncak ramp E');
  assert.equal(F.lantaiY(-53.4, -5.0), F.BALCONY_Y, 'balkon E');
  assert.equal(F.lantaiY(-53.4, 2.4), 0, 'balkon E lama (z 2..2,8) hilang: level 1 pun = tanah');
  assert.equal(F.lantaiY(-67.4, 0), 0, 'koridor E lama hilang');
  assert.equal(F.lantaiY(-53.4, 17.6), F.BALCONY_Y, 'balkon F');
  assert.ok(dekat(F.lantaiY(-67.4, 22), F.BALCONY_Y * 0.575), 'koridor F level 1');
  assert.equal(F.lantaiY(-67.4, 18.6), F.BALCONY_Y, 'puncak ramp F');
  assert.equal(F.lantaiY(-53.4, 10), 0, 'halaman di level 1 = 0 (bukan balkon)');
  F.setLevel(0);
});

test('E&F: clampBalcony menjepit ke koridor/balkon E/F', () => {
  assert.deepEqual(F.clampBalcony(-67.4, -7.4), { x: -67.4, z: -7.4 }, 'koridor E');
  assert.deepEqual(F.clampBalcony(-53.4, -4.9), { x: -53.4, z: -4.9 }, 'balkon E');
  assert.deepEqual(F.clampBalcony(-67.4, 22), { x: -67.4, z: 22 }, 'koridor F');
  assert.deepEqual(F.clampBalcony(-53.4, 17.5), { x: -53.4, z: 17.5 }, 'balkon F');
  assert.deepEqual(F.clampBalcony(-67.4, 0.1), { x: -67.4, z: -4.6 }, 'halaman dekat E -> jepit ke balkon E (tepi balkon z -4,6)');
  assert.deepEqual(F.clampBalcony(-67.4, 12.5), { x: -67.4, z: 17.2 }, 'halaman dekat F -> jepit ke balkon F');
});

test('E&F: bangunGedungCD — defs E/F (klon A, awal 41/51, geser -52,4; E offZ 0 = sebaris A sejak denah 2b, F cermin 12,6)', () => {
  const g = fungsi('bangunGedungCD');
  assert.match(g, /nama: 'E', kotak: BUILDING_E, sumberB: false, awal: 41, doorX: doorXA/);
  assert.match(g, /nama: 'F', kotak: BUILDING_F, sumberB: false, awal: 51, doorX: doorXA/);
  assert.match(g, /nama: 'E', kotak: BUILDING_E, sumberB: false, awal: 41, doorX: doorXA, mat: G\.pintuA, cermin: 0, offX: -52\.4, offZ: 0, utara: false \}/);
  assert.doesNotMatch(g, /offZ: 7\.4/, 'geser +7,4 lama tidak tersisa (E/G sebaris A)');
  assert.match(g, /ROOM_DOORS\[n\] = \{ mesh: door, pos: new THREE\.Vector3\(x \+ d\.offX, yBase \+ 1\.2, d\.cermin \? d\.cermin \+ 4\.1 : d\.offZ - 4\.1\), hadapUtara: d\.utara \};/, 'titik pintu ikut offZ (E: z -4,1 = 1,3 m di depan muka z -5,4)');
  assert.match(g, /cermin: 12\.6, offX: -52\.4, utara: true/);
  assert.match(g, /utara: d\.utara/);
});

test('E&F: sembunyi otomatis — E menghadap selatan, F menghadap utara', () => {
  const kode = varBaris('BUILDING_E') + varBaris('BUILDING_F') + '\nvar GEDUNG_CD = [];\n' + fungsi('gedungCdPerbarui')
    + '\nreturn function (cam, ax, az, lv) { GEDUNG_CD.length = 0; [{ kotak: BUILDING_E, utara: false }, { kotak: BUILDING_F, utara: true }].forEach(function (e, i) { GEDUNG_CD.push({ nama: "EF"[i], kotak: e.kotak, utara: e.utara, badan: {}, depan: {} }); });'
    + ' gedungCdPerbarui(cam, ax, az, lv); return GEDUNG_CD.map(function (G) { return G.nama + (G.badan.visible ? "B" : "-") + (G.depan.visible ? "D" : "-"); }).join(" "); };';
  const run = new Function(kode)();
  assert.equal(run({ x: -53.4, z: -16.4 }, -53.4, 2.6, 0), 'E-- FBD', 'kamera di utara E: E sembunyi, F tampil');
  assert.equal(run({ x: -53.4, z: -9 }, -53.4, 2.6, 0), 'E-- FBD', 'kamera di dalam E: E sembunyi');
  assert.equal(run({ x: -53.4, z: 10 }, -53.4, 10, 0), 'EBD FBD', 'kamera di halaman: semua tampil');
  assert.equal(run({ x: -53.4, z: -1 }, -53.4, 4, 0), 'EBD FBD', 'kamera di tapak E lama (kini halaman): semua tampil');
  assert.equal(run({ x: -53.4, z: 29 }, -53.4, 10, 0), 'EBD F--', 'kamera di selatan F: F sembunyi, E tampil');
  assert.equal(run({ x: -53.4, z: -16.4 }, -53.4, -5.0, 1), 'E-D FBD', 'avatar di balkon E: depan E tetap');
  assert.equal(run({ x: -53.4, z: 29 }, -53.4, 17.6, 1), 'EBD F-D', 'avatar di balkon F: depan F tetap');
});

test('E&F: pagar barat dipecah (celah z 8..12) + gerbang barat dekat jemuran = busur lengkung TANPA nama (BANGUN11) + pagar baru', () => {
  assert.match(HTML, /fenceRun\(-20, -18, -20, 8\);/);
  assert.match(HTML, /fenceRun\(-20, 12, -20, 29\);/);
  assert.match(HTML, /fenceRun\(-104.6, -18, -104.6, 29\);/);
  /* denah 2b: pagar utara z -18 dipecah — ruas barat + timur tetap di z -18, tengah (x -75..13) mengelilingi alun-alun + Gedung I/J sampai z -66 */
  assert.match(HTML, /fenceRun\(-104.6, -18, -75, -18\); fenceRun\(13, -18, 48\.2, -18\); fenceRun\(-75, -18, -75, -66\); fenceRun\(-75, -66, 13, -66\); fenceRun\(13, -66, 13, -18\);/);
  assert.doesNotMatch(HTML, /fenceRun\(-103, -18, 47, -18\);/, 'pagar utara lurus lama dicabut (kalau tidak: memotong gapura alun-alun)');
  assert.match(HTML, /fenceRun\(-104.6, 29, 13.4, 29\);/);
  assert.doesNotMatch(HTML, /KOMPLEK SEBELAH/, 'nama lama tidak ada lagi');
  /* BANGUN11 (vonis pemilik 16 Des 04:05): gapura dekat jemuran = busur lengkung
     bentuk BANGUN9 TANPA nama; satu-satunya gapura halaman lama */
  assert.doesNotMatch(HTML, /KOMPLEK TETANGGA/, 'papan nama gerbang barat dicabut');
  assert.doesNotMatch(HTML, /papanBarat/, 'mesh papan gerbang barat dicabut');
  assert.match(HTML, /gapuraBusur\(\{ K: Kg, Kk: Kkg, x: -20, z: 10, sumbu: 'z', ri: 1\.85, ro: 2\.3, yk: 2\.5, tebal: 0\.5, mat: bahanGedung\(\)\.batu, hex: 0xffffff, namaA: '', namaB: '', solid: false \}\);/, 'busur lengkung tanpa nama di gerbang dekat jemuran');
  assert.match(HTML, /var GAPURA_NAMA = \{ lotus: 'The Lotus Court', kos: 'Kosan Ibu Kos' \};/);
  assert.ok(2 * 1.85 <= 4 && 2 * 1.85 >= 3, 'bukaan busur 3,7 m muat di celah pagar 4 m (z 8..12) dan cukup lebar');
  /* kaki busur (solid: false) berdiri di ujung pagar padat: jalur yang bisa dilalui (pusat avatar z 8,4..11,6) seluruhnya di dalam bukaan busur (z 8,15..11,85) */
  assert.ok(F.PLAZA_SOLIDS.some((s) => s.minX === -20.15 && s.maxX === -19.85 && s.maxZ === 8) && F.PLAZA_SOLIDS.some((s) => s.minX === -20.15 && s.maxX === -19.85 && s.minZ === 12), 'pagar padat di kedua sisi celah');
  assert.ok(10 - 1.85 <= 8 + 0.4 && 10 + 1.85 >= 12 - 0.4, 'pusat avatar tidak bisa masuk ke kaki busur');
});

test('E&F: 60 kamar — previewFor kamar kosong pertama s.d. 60; realm room-41..60; validasi posisi komplek sebelah', () => {
  assert.equal(F.JUMLAH_KAMAR, 100);
  const occ = []; for (let r = 1; r <= 40; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ).room, 41);
  for (const r of ['room-41', 'room-50', 'room-51', 'room-60']) assert.equal(F.mpRealmDikenal(r), r);
  assert.equal(F.mpRealmDikenal('room-101'), 'yard'); /* Gedung I & J: room-81..100 kini dikenal */
  assert.ok(pos('yard', -30, 10), 'jalan batu komplek sebelah sah');
  assert.ok(pos('yard', -53.4, 10), 'halaman sah');
  assert.ok(pos('yard', -57, -14.7), 'lorong belakang E sah (denah 2b: punggung E z -14,4)');
  assert.ok(pos('yard', -57, -1), 'tapak E lama (kini halaman) sah');
  assert.ok(pos('yard', -57, 27.3), 'lorong belakang F sah');
  assert.ok(!pos('yard', -105.1, 10), 'di luar pagar barat baru (x -103) ditolak (toleransi 1 m)');
  assert.ok(pos('yard', -104.2, 10), 'toleransi 1 m di luar batas masih diterima (pola lama)');
});

test('Halaman E/F ronde 3+4+5: konstanta halaman tengah — halaman 16 m selebar plaza, cemara di tengah, bangku + planter', () => {
  assert.deepEqual(F.HALAMAN_EF, { minX: -66.8, maxX: -40, minZ: -5.4, maxZ: 18 }, 'halaman tengah 26,8x23,4 m (BANGUN7: fasad E z -5,4 -> sumbu z 6,3)');
  assert.deepEqual(F.HALAMAN_EF_TENGAH, { minX: -58.4, maxX: -48.4, minZ: -5.4, maxZ: 18 }, 'paving tengah 10 m (pusat = cemara -53,4, 6,3)');
  assert.deepEqual(F.CEMARA_EF, { x: -53.4, z: 6.3, r: 1.4 }, 'cemara di pusat halaman (BANGUN7: center fasad E z -5,4..F z 18)');
  /* tengah tepat di pusat halaman + cemara */
  assert.equal((F.HALAMAN_EF_TENGAH.minX + F.HALAMAN_EF_TENGAH.maxX) / 2, F.CEMARA_EF.x, 'tengah di pusat cemara (x)');
  assert.ok(Math.abs((F.HALAMAN_EF_TENGAH.minZ + F.HALAMAN_EF_TENGAH.maxZ) / 2 - F.CEMARA_EF.z) < 1e-9, 'tengah di pusat cemara (z)');
  assert.deepEqual(F.HALAMAN_EF_BANGKU, [
    { x: -55.9, z: -0.2, hadap: 'selatan' },
    { x: -50.9, z: 12.8, hadap: 'utara' },
  ], '2 bangku menghadap cemara (ronde 4: geser ke fasad)');
  assert.deepEqual(F.HALAMAN_EF_PLANTER, [{ x: -65.4, z: -0.2 }, { x: -41.4, z: 12.8 }], '2 planter di tepi halaman (BANGUN7: ikut gugus -3,7)');
  /* bangku di celah antar-pintu E/F (pintu x -63,4/-58,4/-53,4/-48,4/-43,4) + di tepi halaman */
  for (const b of F.HALAMAN_EF_BANGKU) {
    assert.ok([-60.9, -55.9, -50.9, -45.9].includes(b.x), 'bangku di celah antar-pintu x ' + b.x);
    assert.ok(Math.abs(b.z - 6.3) > 2, 'bangku di tepi halaman, bukan di pusat gugus');
  }
  /* ronde 4: halaman SELEBAR plaza utama (16 m), luas setengah plaza */
  assert.ok(Math.abs(F.HALAMAN_EF.maxZ - F.HALAMAN_EF.minZ - 23.4) < 1e-9, 'lebar halaman fasad E..F (23,4 m)');
  assert.ok(dekat((F.HALAMAN_EF.maxX - F.HALAMAN_EF.minX) * (F.HALAMAN_EF.maxZ - F.HALAMAN_EF.minZ), 26.8 * 23.4), 'luas halaman 627 m2');
});

test('Halaman E/F ronde 5: PLAZA_SOLIDS — cemara + bangku + planter padat; lorong lewat cemara cukup', () => {
  const ada = (k) => F.PLAZA_SOLIDS.some((s) => s.minX === k.minX && s.maxX === k.maxX && s.minZ === k.minZ && s.maxZ === k.maxZ);
  assert.ok(ada({ minX: -54.8, maxX: -52.0, minZ: 4.9, maxZ: 7.7 }), 'cemara padat ±1,4 m');
  assert.ok(ada({ minX: -56.8, maxX: -55, minZ: -0.48, maxZ: 0.05 }), 'bangku utara padat');
  assert.ok(ada({ minX: -51.8, maxX: -50, minZ: 12.52, maxZ: 13.05 }), 'bangku selatan padat');
  assert.ok(ada({ minX: -65.85, maxX: -64.95, minZ: -0.65, maxZ: 0.25 }), 'planter barat laut padat');
  assert.ok(ada({ minX: -41.85, maxX: -40.95, minZ: 12.35, maxZ: 13.25 }), 'planter tenggara padat');
  /* lorong antara bangku dan cemara ≥1,4 m (avatar butuh 0,8 m) */
  assert.ok(4.9 - 0.05 >= 1.4, 'lorong utara cemara');
  assert.ok(12.52 - 7.7 >= 1.4, 'lorong selatan cemara');
});

test('Halaman E/F ronde 5: jalan kaki memutari cemara — tidak menembus dedaunan, sampai ujung barat lane', () => {
  const solids = F.PLAZA_SOLIDS.concat(F.STAIR_SOLIDS);
  const dorong = (x, z) => {
    const c = F.collideBuilding(x, z); x = c.x; z = c.z;
    for (const s of solids) { const r = F.resolveAABB(x, z, s, 0.4, F.YARD); x = r.x; z = r.z; }
    return { x, z };
  };
  let x = -44, z = 6.3, langkah = 0, lewatSisi = '';
  while (x > -60 && langkah < 600) {
    langkah++;
    const maju = dorong(x - 0.3, z);
    if (maju.x < x - 0.01) { x = maju.x; z = maju.z; }
    else { /* macet di sumbu x (cemara di depan) — geser menyamping ke sisi terdekat */
      const geser = dorong(x, z + (z <= 6.3 ? -0.3 : 0.3));
      z = geser.z;
    }
    if (z < 4.9) lewatSisi = lewatSisi || 'utara';
    if (z > 7.7) lewatSisi = lewatSisi || 'selatan';
    assert.ok(!(x > -54.8 && x < -52.0 && z > 4.9 && z < 7.7), 'tidak menembus cemara di langkah ' + langkah + ' (x=' + x.toFixed(2) + ', z=' + z.toFixed(2) + ')');
  }
  assert.ok(x <= -60, 'sampai ujung barat lane (x=' + x.toFixed(1) + ', ' + langkah + ' langkah)');
  assert.ok(lewatSisi, 'memutar lewat sisi cemara (' + lewatSisi + ')');
});

test('Halaman E/F ronde 4+5: jalan kaki UTARA-SELATAN melintasi halaman 16 m penuh — tidak menembus cemara/bangunan', () => {
  const solids = F.PLAZA_SOLIDS.concat(F.STAIR_SOLIDS);
  const dorong = (x, z) => {
    const c = F.collideBuilding(x, z); x = c.x; z = c.z;
    for (const s of solids) { const r = F.resolveAABB(x, z, s, 0.4, F.YARD); x = r.x; z = r.z; }
    return { x, z };
  };
  let x = -53.4, z = 3, langkah = 0, lewatSisi = '';
  while (z < 17 && langkah < 600) {
    langkah++;
    const maju = dorong(x, z + 0.3);
    if (maju.z > z + 0.01) { x = maju.x; z = maju.z; }
    else { /* macet (cemara di depan) — geser menyamping ke sisi barat */
      const geser = dorong(x - 0.3, z);
      x = geser.x;
    }
    if (x < -54.8) lewatSisi = lewatSisi || 'barat';
    if (x > -52.0) lewatSisi = lewatSisi || 'timur';
    assert.ok(!(x > -54.8 && x < -52.0 && z > 4.9 && z < 7.7), 'tidak menembus cemara di langkah ' + langkah + ' (x=' + x.toFixed(2) + ', z=' + z.toFixed(2) + ')');
  }
  assert.ok(z >= 17, 'sampai tepi selatan halaman (z=' + z.toFixed(1) + ', ' + langkah + ' langkah)');
  assert.ok(lewatSisi, 'memutar lewat sisi cemara (' + lewatSisi + ')');
});

test('Halaman E/F BANGUN11: lantai PERSIS plaza A/B (ubin putih petak 2 satu bidang), tanpa medalion; cemara awal; tanpa gazebo, tanpa mancur', () => {
  /* BANGUN11 (vonis pemilik 16 Des 04:07): lantai E/F + G/H persis plaza A/B */
  assert.match(HTML, /kt\(Kk, H\.ubin, 0xffffff, 54, 0\.04, 16, 15, 0\.01, 6, 2\);/, 'lantai plaza A/B patokan');
  assert.match(HTML, /kt\(Kk, H\.ubin, 0xffffff, 26\.8, 0\.05, 23\.4, -53\.4, 0\.025, 6\.3, 2\);/, 'lantai E/F ubin plaza satu bidang');
  assert.match(HTML, /kt\(Kk, H\.ubin, 0xffffff, 26\.8, 0\.05, 23\.4, -87, 0\.025, 6\.3, 2\);/, 'lantai G/H ubin plaza satu bidang');
  assert.doesNotMatch(HTML, /0xead9b8, 10, 0\.05|0xd3e0e2/, 'tint ubin lama dicabut');
  assert.doesNotMatch(HTML, /RingGeometry\(1\.7, 2\.3, 32\)|RingGeometry\(2\.25, 2\.75, 40\)/, 'medalion + cincin lantai dicabut');
  /* blok halaman E/F (cemara -> planter): tanpa gazebo, tanpa mancur; dengan cemara + bangku + planter */
  const awal = HTML.indexOf('/* --- Halaman Komplek Sebelah (ronde 5, 18 Nov): pohon CEMARA');
  const akhir = HTML.indexOf('[[6.5, 13], [23.5, 13], [17.5, 9]].forEach', awal);
  assert.ok(awal > 0 && akhir > awal, 'blok halaman E/F ketemu');
  const blok = HTML.slice(awal, akhir).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/gazebo/i.test(blok), 'tidak ada gazebo di halaman komplek sebelah');
  /* mancur DICABUT total (ronde 5): tidak ada basin, air biru, atau pancuran */
  assert.ok(!/0x45a5d8/.test(blok), 'tidak ada air mancur biru');
  assert.ok(!/TorusGeometry\(0\.93, 0\.05, 8, 32\)/.test(blok), 'tidak ada bibir basin mancur');
  assert.ok(!/CylinderGeometry\(0\.95, 1\.0, 0\.5, 24\)/.test(blok), 'tidak ada basin mancur');
  assert.ok(!/CylinderGeometry\(0\.85, 0\.85, 0\.02, 24\)/.test(blok), 'tidak ada cakram air mancur');
  /* denah 2b (koreksi Ryan 9 Des: tanaman jangan polos/prototipe; rancangan: tokoh tidak tertutup): cemara kerucut 5 lapis
     DICABUT dari blok ini, diganti bedeng bundar rendah r 1,3 (11 tanaman, 5 jenis bunga) + lentera kuningan di tiang 0,9 m
     di pusat yang sama (-53,4; 10). Kotak padat ±1,4 m tetap (tes PLAZA_SOLIDS di atas) — bedeng sendiri 'tembus' supaya tidak dobel. */
  /* BANGUN6 (vonis pemilik 13 Des: halaman lama balik awal): cemara awal dipulihkan, bedeng bundar+lentera tidak dibangun (sakelar mati) */
  assert.ok(/jenis: 'cemara'/.test(blok), 'BANGUN11: cemara E/F bertekstur gugus daun + batang Kota');
  assert.ok(!/ConeGeometry/.test(blok), 'kerucut cemara polos dicabut');
  assert.match(HTML, /var TMN_HALAMAN_LAMA = false;/, 'isi taman halaman lama mati (BANGUN6)');
  const taman = fungsi('bangunTamanIsi').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(taman, /var isiT = \[\]; for \(i = 0; i < 9; i\+\+\) isiT\.push\(\[B5\[i % 5\], Math\.cos\(i \* 0\.698\) \* 0\.72, Math\.sin\(i \* 0\.698\) \* 0\.72, 0\.95\]\); isiT\.push\(\['rumput', 0\.3, 0\.2, 0\.9\], \['rumputMerah', -0\.3, -0\.2, 0\.9\]\);/, 'isi bedeng tengah: 9 bunga melingkar (5 jenis bergantian) + 2 rumput hias');
  assert.match(taman, /tmnBedeng\(Z, -53\.4, 6\.3, 1\.3, 1\.3, isiT, \{ tembus: true \}\);/, 'bedeng bundar r 1,3 di pusat halaman E/F');
  assert.match(taman, /tmnKotak\(Z\.b, -53\.4, 0\.5, 6\.3, 0\.12, 0\.9, 0\.12, 0x2b2f35\); tmnLentera\(Z, -53\.4, 0\.96, 6\.3, 1\.5, 3\.4\);/, 'tiang arang 0,9 m + lentera kuningan (lampu palsu) di pusat bedeng');
  assert.ok(1.3 <= F.CEMARA_EF.r, 'bedeng r 1,3 di dalam kotak padat ±1,4');
  assert.match(fungsi('tmnLentera'), /Z\.n/, 'kaca lentera masuk mesh nyala (Basic), bukan lampu sungguhan');
  assert.ok(!/PointLight|SpotLight/.test(fungsi('tmnLentera') + fungsi('tmnBedeng')), 'lentera + bedeng tanpa PointLight/SpotLight');
  assert.match(blok, /G\.kayuA, 0xffffff, 1\.8, 0\.07, 0\.5, -55\.9, 0\.455, -0\.2/, 'bangku utara');
  assert.match(blok, /G\.kayuA, 0xffffff, 1\.8, 0\.07, 0\.5, -50\.9, 0\.455, 12\.8/, 'bangku selatan');
  assert.match(blok, /\[\[-65\.4, -0\.2\], \[-41\.4, 12\.8\]\]\.forEach/, '2 planter: barat laut + tenggara');
  assert.ok(!/\[\[-65\.4, 3\.5, 'ef', 0\]/.test(taman), 'BANGUN6: pengganti tanaman planter dicabut, bola daun awal kembali');
  assert.match(blok, /0x6b4a2f, 0\.7, 0\.02, 0\.7, p\[0\], 0\.41, p\[1\]/, 'tanah planter (warna M.soil)');
});

test('E&F: kunci KOSANE/KOSANF + pesan penuh E/F', () => {
  assert.match(HTML, /var KUNCI_KODE_LIST = \['KOSAN', 'KOSANBARU', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'KOSANG', 'KOSANH', 'LOTUS100'\]/);
  assert.match(fungsi('daftarPesan'), /Gedung E penuh/);
  assert.match(fungsi('daftarPesan'), /Gedung F penuh/);
  assert.match(fungsi('daftarPesan'), /Kamar 41–50 terisi semua/);
  assert.match(fungsi('daftarPesan'), /Kamar 51–60 terisi semua/);
});

test('Ronde 8: konstanta taman utara + lapangan selatan — taman di utara jalan, lapangan standar 13,4x6,1 m di selatan jalan', () => {
  assert.deepEqual(F.TAMAN_UTARA, {
    bedeng: [{ x: -36, z: 5.3 }, { x: -30, z: 5.3 }],
    pagar: { minX: -38, maxX: -26.6, minZ: -1.5, maxZ: -0.5 },
    pohon: [{ x: -38.5, z: -6 }, { x: -23.5, z: -10 }],
    bangku: [{ x: -33, z: 2.2, hadap: 'selatan' }, { x: -27, z: 2.2, hadap: 'selatan' }],
  }, 'taman utara (denah 2b): 2 bedeng + pagar hidup dipendekkan (sisi timur dibuka untuk jalan setapak lengkung ke gapura alun-alun) + 2 pohon + 2 bangku');
  /* konstanta HARUS sama dengan yang benar-benar dibangun + dipadatkan (dulu konstanta bisa basi tanpa ketahuan) */
  for (const bd of F.TAMAN_UTARA.bedeng) assert.ok(F.PLAZA_SOLIDS.some((s) => s.minX === bd.x - 2.25 && s.maxX === bd.x + 2.25 && s.minZ === 4.2 && s.maxZ === 6.4), 'bedeng konstanta x ' + bd.x + ' padat');
  assert.equal(F.PLAZA_SOLIDS.filter((s) => s.minZ === 4.2 && s.maxZ === 6.4).length, F.TAMAN_UTARA.bedeng.length, 'jumlah bedeng padat = jumlah bedeng konstanta');
  assert.ok(F.PLAZA_SOLIDS.some((s) => s.minX === F.TAMAN_UTARA.pagar.minX && s.maxX === F.TAMAN_UTARA.pagar.maxX && s.minZ === F.TAMAN_UTARA.pagar.minZ && s.maxZ === F.TAMAN_UTARA.pagar.maxZ), 'pagar hidup konstanta = kotak padatnya');
  assert.deepEqual(F.LAPANGAN_EF, {
    slab: { minX: -37.3, maxX: -22.7, minZ: 16.4, maxZ: 23.7 },
    garis: { minX: -36.7, maxX: -23.3, minZ: 17, maxZ: 23.1 },
    net: { x: -30, minZ: 17, maxZ: 23.1, tinggi: 1.55 },
    bangku: [{ x: -33, z: 15.2, hadap: 'selatan' }, { x: -27, z: 24.9, hadap: 'utara' }],
  }, 'lapangan selatan: slab + garis + net + 2 bangku tepi');
  /* lapangan standar: garis 13,4 x 6,1 m */
  assert.ok(dekat(F.LAPANGAN_EF.garis.maxX - F.LAPANGAN_EF.garis.minX, 13.4), 'panjang lapangan standar 13,4 m');
  assert.ok(dekat(F.LAPANGAN_EF.garis.maxZ - F.LAPANGAN_EF.garis.minZ, 6.1), 'lebar lapangan standar 6,1 m');
  /* slab = garis + apron 0,6 m di tiap sisi */
  assert.ok(dekat(F.LAPANGAN_EF.slab.minX, F.LAPANGAN_EF.garis.minX - 0.6), 'apron barat 0,6 m');
  assert.ok(dekat(F.LAPANGAN_EF.slab.maxX, F.LAPANGAN_EF.garis.maxX + 0.6), 'apron timur 0,6 m');
  assert.ok(dekat(F.LAPANGAN_EF.slab.minZ, F.LAPANGAN_EF.garis.minZ - 0.6), 'apron utara 0,6 m');
  assert.ok(dekat(F.LAPANGAN_EF.slab.maxZ, F.LAPANGAN_EF.garis.maxZ + 0.6), 'apron selatan 0,6 m');
  /* net di tengah garis (sumbu x) + tegak lurus memanjang z */
  assert.equal(F.LAPANGAN_EF.net.x, (F.LAPANGAN_EF.garis.minX + F.LAPANGAN_EF.garis.maxX) / 2, 'net di tengah lapangan (x)');
  assert.equal(F.LAPANGAN_EF.net.minZ, F.LAPANGAN_EF.garis.minZ, 'net dari batas utara');
  assert.equal(F.LAPANGAN_EF.net.maxZ, F.LAPANGAN_EF.garis.maxZ, 'net sampai batas selatan');
  /* taman di utara jalan (z < 8), lapangan di selatan jalan (z > 12) — tidak menutup jalan */
  for (const b of F.TAMAN_UTARA.bedeng) assert.ok(b.z < 7.7, 'bedeng di utara lampu jalan z 7,7 (x ' + b.x + ')');
  assert.ok(F.TAMAN_UTARA.pagar.maxZ < 7.7, 'pagar hidup di utara lampu jalan');
  assert.ok(F.LAPANGAN_EF.slab.minZ > 12.45, 'slab di selatan lampu jalan z 12,3');
  assert.ok(F.LAPANGAN_EF.slab.maxZ < 28, 'slab di dalam YARD (maxZ 28)');
  /* lapangan berpusat di strip selatan (x -40..-20, z 12..28) dengan ruang lega */
  assert.ok(F.LAPANGAN_EF.slab.minX >= -40 && F.LAPANGAN_EF.slab.maxX <= -20, 'slab di dalam strip selatan (x)');
  assert.ok(F.LAPANGAN_EF.slab.minZ - 12.45 >= 3, 'lega dari lampu jalan selatan');
});

test('Ronde 8: PLAZA_SOLIDS — bedeng/pagar/pohon/bangku taman + tiang net + bangku lapangan padat; jalan + permukaan lapangan bisa dilalui', () => {
  const ada = (k) => F.PLAZA_SOLIDS.some((s) => s.minX === k.minX && s.maxX === k.maxX && s.minZ === k.minZ && s.maxZ === k.maxZ);
  /* taman utara */
  assert.ok(ada({ minX: -38.25, maxX: -33.75, minZ: 4.2, maxZ: 6.4 }), 'bedeng bunga 1 padat');
  assert.ok(ada({ minX: -32.25, maxX: -27.75, minZ: 4.2, maxZ: 6.4 }), 'bedeng bunga 2 padat');
  assert.ok(!ada({ minX: -26.25, maxX: -21.75, minZ: 4.2, maxZ: 6.4 }), 'denah 2b: bedeng bunga 3 (x -24) dicabut — kotak padatnya ikut dicabut (bukan dinding tak terlihat)');
  assert.ok(ada({ minX: -38, maxX: -26.6, minZ: -1.5, maxZ: -0.5 }), 'pagar hidup padat (denah 2b: dipendekkan -22 -> -26,6, sama dengan geometri 11,4 m berpusat -32,3)');
  assert.ok(!ada({ minX: -38, maxX: -22, minZ: -1.5, maxZ: -0.5 }), 'kotak pagar hidup lama dicabut');
  assert.ok(ada({ minX: -39, maxX: -38, minZ: -6.5, maxZ: -5.5 }), 'pohon taman 1 padat');
  assert.ok(ada({ minX: -24, maxX: -23, minZ: -10.5, maxZ: -9.5 }), 'pohon taman 2 padat');
  assert.ok(ada({ minX: -33.9, maxX: -32.1, minZ: 1.92, maxZ: 2.45 }), 'bangku taman 1 padat');
  assert.ok(ada({ minX: -27.9, maxX: -26.1, minZ: 1.92, maxZ: 2.45 }), 'bangku taman 2 padat');
  /* lapangan selatan: hanya tiang net yang padat di atas slab */
  assert.ok(ada({ minX: -30.15, maxX: -29.85, minZ: 16.85, maxZ: 17.15 }), 'tiang net utara padat');
  assert.ok(ada({ minX: -30.15, maxX: -29.85, minZ: 22.95, maxZ: 23.25 }), 'tiang net selatan padat');
  assert.ok(ada({ minX: -33.9, maxX: -32.1, minZ: 14.92, maxZ: 15.45 }), 'bangku lapangan 1 padat');
  assert.ok(ada({ minX: -27.9, maxX: -26.1, minZ: 24.65, maxZ: 25.18 }), 'bangku lapangan 2 padat');
  /* jalan batu (x -40..-20, z 8..12) bebas — KUNCI E&F 19 Nov: yang tertutup
     hanya gerbangnya (solid palang di x -20,15..-19,85, di LUAR rentang jalan);
     permukaan jalan sendiri tetap tanpa solid. */
  assert.ok(!F.PLAZA_SOLIDS.some((s) => s.minX >= -40 && s.maxX <= -20 && s.minZ < 12 && s.maxZ > 8), 'jalan z 8..12 bebas (tidak ada solid di permukaan jalan)');
  /* permukaan lapangan bisa dilalui: satu-satunya solid di dalam slab = 2 tiang net */
  const diSlab = F.PLAZA_SOLIDS.filter((s) => s.minX < -22.7 && s.maxX > -37.3 && s.minZ < 23.7 && s.maxZ > 16.4);
  assert.equal(diSlab.length, 2, 'hanya 2 tiang net di atas slab (permukaan lapangan bebas dilalui)');
  /* posisi jalan + halaman di luar solid tetap sah; tiang net menolak via resolveAABB
     (mpValidasiPos TIDAK cek solid — hanya batas/realm — jadi uji padat pakai resolveAABB) */
  assert.ok(pos('yard', -30, 10), 'jalan batu sah');
  assert.ok(pos('yard', -30, 20.05), 'tengah lapangan sah (permukaan bisa dilalui)');
  const dorongTiang = F.resolveAABB(-30, 17, { minX: -30.15, maxX: -29.85, minZ: 16.85, maxZ: 17.15 }, 0.4, F.YARD);
  assert.ok(dorongTiang.x !== -30 || dorongTiang.z !== 17, 'tiang net utara mendorong keluar (padat)');
  const dorongTiangS = F.resolveAABB(-30, 23.1, { minX: -30.15, maxX: -29.85, minZ: 22.95, maxZ: 23.25 }, 0.4, F.YARD);
  assert.ok(dorongTiangS.x !== -30 || dorongTiangS.z !== 23.1, 'tiang net selatan mendorong keluar (padat)');
});

/* 22 Nov — palang celah dicabut: avatar jalan kaki LEWAT celah sampai halaman
   Komplek Tetangga (pendaftaran E&F tetap terkunci di server). */
test('Jalan kaki lewat celah pagar barat TEMBUS ke halaman Komplek Tetangga (palang dicabut 22 Nov)', () => {
  const solids = F.PLAZA_SOLIDS.concat(F.STAIR_SOLIDS);
  const dorong = (x, z) => {
    const c = F.collideBuilding(x, z); x = c.x; z = c.z;
    for (const s of solids) { const r = F.resolveAABB(x, z, s, 0.4, F.YARD); x = r.x; z = r.z; }
    return { x, z };
  };
  let x = -12, z = 10, langkah = 0;
  while (x > -45 && langkah < 600) {
    langkah++;
    const maju = dorong(x - 0.3, z);
    assert.ok(maju.x < x - 0.01, 'tidak macet di x=' + x.toFixed(1) + ', z=' + z.toFixed(1));
    x = maju.x; z = maju.z;
  }
  assert.ok(x <= -45, 'sampai halaman Komplek Tetangga (x=' + x.toFixed(1) + ')');
});

test('Ronde 8: jalan kaki melintasi lapangan utara-selatan — permukaan bisa dilalui, tiang net padat di samping', () => {
  const solids = F.PLAZA_SOLIDS.concat(F.STAIR_SOLIDS);
  const dorong = (x, z) => {
    const c = F.collideBuilding(x, z); x = c.x; z = c.z;
    for (const s of solids) { const r = F.resolveAABB(x, z, s, 0.4, F.YARD); x = r.x; z = r.z; }
    return { x, z };
  };
  let x = -25.5, z = 15, langkah = 0, lewatSlab = false;
  while (z < 25 && langkah < 600) {
    langkah++;
    const maju = dorong(x, z + 0.3);
    if (maju.z > z + 0.01) { x = maju.x; z = maju.z; }
    else { /* macet — geser menyamping ke barat (jauhi bangku lapangan 2) */
      const geser = dorong(x - 0.3, z);
      x = geser.x;
    }
    if (z > 16.4 && z < 23.7) lewatSlab = true;
    assert.ok(x > -26.5 && x < -24.5, 'tetap di jalur lapangan (x=' + x.toFixed(2) + ', z=' + z.toFixed(2) + ')');
  }
  assert.ok(z >= 25, 'sampai tepi selatan lapangan (z=' + z.toFixed(1) + ', ' + langkah + ' langkah)');
  assert.ok(lewatSlab, 'melewati permukaan slab lapangan');
});

test('Ronde 8: geometri taman + lapangan (detail hero) — slab hijau, garis putih lengkap, net berjaring, bunga 5 warna, pohon tajuk pipih', () => {
  const awal = HTML.indexOf('/* --- TAMAN utara jalan akses (ronde 8');
  const akhir = HTML.indexOf('[[6.5, 13], [23.5, 13], [17.5, 9]].forEach', awal);
  assert.ok(awal > 0 && akhir > awal, 'blok ronde 8 ketemu');
  const blok = HTML.slice(awal, akhir).replace(/\/\*[\s\S]*?\*\//g, '');
  /* lapangan: slab hijau beda tone dari andesit jalan + rumput */
  assert.match(blok, /kt\(Kk, G\.polos, 0x35785a, 14\.6, 0\.05, 7\.3, -30, 0\.025, 20\.05, 1\.2\)/, 'slab lapangan hijau 14,6x7,3');
  /* garis putih lengkap: batas (2 panjang + 2 pendek) + tunggal (2) + servis pendek (2) + tengah (2) */
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 13\.4, 0\.006, 0\.05, -30, 0\.053, 17, 1\)/, 'garis batas utara');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 13\.4, 0\.006, 0\.05, -30, 0\.053, 23\.1, 1\)/, 'garis batas selatan');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 0\.05, 0\.006, 6\.1, -36\.7, 0\.053, 20\.05, 1\)/, 'garis batas barat');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 0\.05, 0\.006, 6\.1, -23\.3, 0\.053, 20\.05, 1\)/, 'garis batas timur');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 13\.4, 0\.006, 0\.05, -30, 0\.053, 17\.46, 1\)/, 'garis tunggal utara');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 13\.4, 0\.006, 0\.05, -30, 0\.053, 22\.64, 1\)/, 'garis tunggal selatan');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 0\.05, 0\.006, 6\.1, -31\.98, 0\.053, 20\.05, 1\)/, 'garis servis pendek barat');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 0\.05, 0\.006, 6\.1, -28\.02, 0\.053, 20\.05, 1\)/, 'garis servis pendek timur');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 4\.72, 0\.006, 0\.05, -34\.34, 0\.053, 20\.05, 1\)/, 'garis tengah barat');
  assert.match(blok, /kt\(Kk, G\.polos, 0xffffff, 4\.72, 0\.006, 0\.05, -25\.66, 0\.053, 20\.05, 1\)/, 'garis tengah timur');
  /* net: tiang hitam 1,55 m + pita atas + 11 tali vertikal + 2 horizontal */
  assert.match(blok, /kt\(K, G\.polos, HITAM, 0\.1, 1\.55, 0\.1, -30, 0\.825, z\)/, 'tiang net 1,55 m');
  assert.match(blok, /kt\(K, G\.polos, 0xffffff, 0\.02, 0\.08, 6\.1, -30, 1\.51, 20\.05\)/, 'pita atas net');
  assert.match(blok, /17\.275 \+ ni \* 0\.55/, '11 tali vertikal jaring net');
  assert.match(blok, /\[0\.55, 1\.05\]\.forEach/, '2 tali horizontal jaring net');
  /* taman: bedeng 3x + pagar hidup + bunga 5 warna + pohon tajuk pipih */
  assert.match(blok, /\[\[-36, 5\.3\], \[-30, 5\.3\]\]\.forEach/, 'denah 2b: 2 bedeng bunga (bedeng x -24 dicabut)');
  assert.match(blok, /kt\(K, G\.polos, BETON, 4\.5, 0\.35, 0\.12, cx, 0\.175, cz - 1\.04\)/, 'border beton bedeng tetap');
  assert.match(blok, /kt\(K, H\.pagar, 0xffffff, 11\.4, 0\.9, 1, -32\.3, 0\.6, -1, 0\.5\)/, 'pagar hidup 11,4 m (x -38..-26,6)');
  assert.match(blok, /kt\(K, G\.polos, BETON, 11\.4, 0\.15, 1, -32\.3, 0\.075, -1\)/, 'alas beton pagar ikut dipendekkan');
  /* denah 2b (koreksi Ryan 9 Des "tanaman kecil jangan polos/prototipe"): bola bunga + tangkai silinder polos dicabut dari blok ini;
     bunga 5 warna kini 5 jenis tanaman lukis (bunga0..bunga4) yang ditanam bangunTamanIsi() di bedeng yang sama */
  /* BANGUN11: bola bunga/daun polos diganti rumpun bertekstur (kosSemak) */
  assert.ok(/kosSemak\(/.test(blok) && !/SphereGeometry/.test(blok), 'bedeng taman rumpun bertekstur, tanpa bola polos');
  assert.ok(/CylinderGeometry\(0\.02, 0\.02, fh - 0\.36, 6\)/.test(blok), 'tangkai bunga awal dipulihkan');
  const taman = fungsi('bangunTamanIsi').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!taman.includes("[[-36, 5.3], [-30, 5.3]].forEach(function (b, bi) {"), 'BANGUN6: isi bedeng lukis dicabut');
  assert.ok(fungsi('tmnTanam').includes('y = q[4] === undefined ? 0.06 : q[4]'), 'tmnTanam menerima y');
  /* 24 Nov (pohon kos bergaya pohon Kota): dua tajuk pipih kini dibangun kosPohonBangun(); bentuk pipihnya dikunci di tests/pohon-kos.test.js */
  assert.match(blok, /KOS_POHON\.push\(\{ jenis: 'pipih', x: p\[0\], z: p\[1\], alam: 'halaman' \}\)/, 'pohon taman tajuk pipih terdaftar (cakram, bukan bola/kerucut)');
  assert.match(HTML, /if \(p\.jenis === 'pipih'\) return \[\{ x: p\.x, y: 2\.0, z: p\.z, r: 1\.15, q: 0\.55 \}, \{ x: p\.x, y: 2\.6, z: p\.z, r: 0\.8, q: 0\.55 \}\];/, 'tajuk pipih bawah 1,15 + atas 0,8 (pipih 0,55)');
  /* bangku: 2 taman (z 2,2) + 2 lapangan (z 15,2 / 24,9) — pola HL_BANGKU */
  assert.match(blok, /G\.kayuA, 0xffffff, 1\.8, 0\.07, 0\.5, x, 0\.455, 2\.2, 1/, 'bangku taman (dudukan)');
  assert.match(blok, /G\.kayuA, 0xffffff, 1\.8, 0\.07, 0\.5, -33, 0\.455, 15\.2, 1/, 'bangku lapangan 1 (dudukan)');
  assert.match(blok, /G\.kayuA, 0xffffff, 1\.8, 0\.07, 0\.5, -27, 0\.455, 24\.9, 1/, 'bangku lapangan 2 (dudukan)');
});

test('Ronde 9: bedeng bunga RIMBUN (bukan kotak tanah cokelat) + net TEGANG (tali bawah lurus, tidak menggantung)', () => {
  const awal = HTML.indexOf('/* --- TAMAN utara jalan akses (ronde 8');
  const akhir = HTML.indexOf('[[6.5, 13], [23.5, 13], [17.5, 9]].forEach', awal);
  assert.ok(awal > 0 && akhir > awal, 'blok ronde 8/9 ketemu');
  const blok = HTML.slice(awal, akhir).replace(/\/\*[\s\S]*?\*\//g, '');
  /* denah 2b: bola daun/bunga polos (ronde 9) diganti tanaman lukis — MAKSUD ronde 9 tetap dijaga di penggantinya:
     bedeng RIMBUN (tanah cokelat tidak dominan) + berlapis (belakang lebih tinggi dari depan) */
  /* BANGUN11: bedeng RIMBUN rumpun bertekstur (groundcover + bunga kosSemak) */
  assert.ok(/kosSemak\(/.test(blok) && !/SphereGeometry/.test(blok), 'bedeng rumpun bertekstur, tanpa bola polos');
  assert.match(blok, /for \(var gi = 0; gi < 24; gi\+\+\)/, 'groundcover 24 rumpun per bedeng');
  assert.match(blok, /WARNA_BUNGA = \[0xe78fb3, 0xf2c94c, 0xffffff, 0xe67e22, 0x9b59b6\]/, 'bunga 5 warna awal');
  assert.match(blok, /\[-36, -30\]\.forEach\(function \(x, i\)/, 'topiari rumpun di atas pagar hidup');
  assert.ok(!/SphereGeometry\(0\.07, 8, 6\)/.test(blok), 'tidak ada lagi bunga titik r 0,07');
  assert.ok(!/CylinderGeometry\(0\.015, 0\.015, 0\.35, 6\)/.test(blok), 'tidak ada lagi tangkai tipis ronde 8');
  /* BANGUN6: 5 warna bunga awal dari WARNA_BUNGA (di atas) */
  /* net tegang: pita bawah lurus + tali vertikal pita-bawah->pita-atas + horizontal tebal 0,03 */
  assert.match(blok, /kt\(K, G\.polos, 0xffffff, 0\.02, 0\.06, 6\.1, -30, 0\.13, 20\.05\)/, 'pita bawah net (tepi bawah garis lurus)');
  assert.match(blok, /kt\(K, G\.polos, 0xffffff, 0\.02, 1\.32, 0\.02, -30, 0\.81, 17\.275 \+ ni \* 0\.55\)/, 'tali vertikal 0,15..1,47 (pita bawah ke pita atas)');
  assert.match(blok, /kt\(K, G\.polos, 0xffffff, 0\.03, 0\.03, 6\.1, -30, y, 20\.05\)/, 'tali horizontal tebal 0,03 (mendatar, tidak menggantung)');
  assert.ok(!/kt\(K, G\.polos, 0xffffff, 0\.015, 0\.015, 6\.1, -30, y, 20\.05\)/.test(blok), 'tidak ada lagi tali horizontal tipis 0,015 ronde 8');
  assert.match(blok, /kt\(K, G\.polos, 0xffffff, 0\.02, 0\.08, 6\.1, -30, 1\.51, 20\.05\)/, 'pita atas net tetap');
});
