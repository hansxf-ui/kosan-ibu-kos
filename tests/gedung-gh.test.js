'use strict';
/* Tes Gedung G & H (1 Des 2026 — "20 kamar di barat", K61-K80): klien (fungsi murni VERBATIM dari index.html),
   server (api/_lib/app.js + database palsu) dan pemeriksaan statis migrasi SQL.
   ATURAN KAPASITAS 24 Nov: SEMUA fitur lama dijalankan sebagai penghuni rentang BARU (K61, K70, K71, K80).
   Jalankan: node --test tests/gedung-gh.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../api/_lib/inti');
const K = require('../api/_lib/kerja');
const KK = require('../api/_lib/kerjakota');
const { buatApp, JUMLAH_KAMAR, KUNCI_GH } = require('../api/_lib/app');
const { buatDb } = require('../api/_lib/db');
const { buatFakeDb } = require('./fake-db');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261201_gedung_g_h.sql'), 'utf8');
const antara = (a, b) => { const i = HTML.indexOf(a), j = HTML.indexOf(b, i); assert.ok(i > 0 && j > i, a); return HTML.slice(i, j); };
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const varBaris = (n) => { const i = HTML.indexOf('var ' + n + ' = '); assert.ok(i > 0, n); return HTML.slice(i, HTML.indexOf(';', i) + 1); };
const F = new Function(antara('/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */')
  + antara('/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */')
  + varBaris('BALCONY_Y') + '\nvar avatarLevel = 0;\n' + fungsi('lantaiY') + fungsi('clampBalcony')
  + '\nreturn { previewFor, roomFor, collideBuilding, resolveAABB, mpRealmDikenal, mpValidasiPos, lantaiY, clampBalcony, gedungDariKamar,'
  + ' setLevel: function (l) { avatarLevel = l; }, YARD, BUILDING_E, BUILDING_F, BUILDING_G, BUILDING_H, STAIR_SOLIDS, PLAZA_SOLIDS, JUMLAH_KAMAR, BALCONY_Y,'
  + ' HALAMAN_EF, HALAMAN_GH, HALAMAN_GH_PUSAT, HALAMAN_GH_BANGKU, HALAMAN_GH_PLANTER, HALAMAN_GH_LAMPU, GAPURA_GH_X };')();
const DX = -33.6; /* G/H = E/F digeser 33,6 m ke barat */
/* denah 2b (11 Des): benda padat alun-alun + taman ditambahkan ke PLAZA_SOLIDS saat game dimuat (bangunAlunAlun + bangunTaman);
   tes jalan kaki/benda padat di berkas ini memakai daftar SAAT MAIN, bukan hanya daftar statis */
const STATIS_GH = F.PLAZA_SOLIDS.length;
const DEN = require('./bantu-denah').muatDenah(HTML);
for (const s of DEN.dinamis) F.PLAZA_SOLIDS.push(s);
const dekat = (a, b, eps) => Math.abs(a - b) <= (eps || 1e-9);
const pos = (realm, x, z) => F.mpValidasiPos({ id: 'pabc1', nama: 'gita', gender: 'cewek', realm, x, z, rot: 0, gerak: 0, ts: 1, pose: 'stand' });
const SOLID = () => F.PLAZA_SOLIDS.concat(F.STAIR_SOLIDS);
function jalan(x, z, tx, tz) { /* jalan kaki lurus ke target (langkah 0,1 m) dengan tabrakan gedung + benda padat; -> posisi akhir */
  for (let i = 0; i < 4000; i++) {
    const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz); if (d < 0.12) break;
    let nx = x + dx / d * 0.1, nz = z + dz / d * 0.1;
    nx = Math.max(F.YARD.minX, Math.min(F.YARD.maxX, nx)); nz = Math.max(F.YARD.minZ, Math.min(F.YARD.maxZ, nz));
    const c = F.collideBuilding(nx, nz); nx = c.x; nz = c.z;
    for (const s of SOLID()) { const r = F.resolveAABB(nx, nz, s, 0.4, F.YARD); nx = r.x; nz = r.z; }
    if (Math.hypot(nx - x, nz - z) < 1e-6) break;
    x = nx; z = nz;
  }
  return { x, z };
}

/* ---------- klien ---------- */
test('G&H: posisi = E/F digeser 33,6 m ke barat; YARD + pagar meluas; halaman sendiri sama luas', () => {
  for (const [baru, lama] of [[F.BUILDING_G, F.BUILDING_E], [F.BUILDING_H, F.BUILDING_F], [F.HALAMAN_GH, F.HALAMAN_EF]]) {
    assert.ok(dekat(baru.minX, lama.minX + DX, 1e-6) && dekat(baru.maxX, lama.maxX + DX, 1e-6)); assert.equal(baru.minZ, lama.minZ); assert.equal(baru.maxZ, lama.maxZ);
  }
  assert.equal(F.YARD.minX, -103.6, 'muka barat koridor tangga G/H');
  assert.match(HTML, /fenceRun\(-104.6, -18, -104.6, 29\);/, 'pagar barat 1 m di luar batas');
  assert.doesNotMatch(HTML, /fenceRun\(-69\.4/, 'pagar barat lama dicabut (kalau tidak: memotong gang penghubung)');
  assert.ok(F.BUILDING_G.maxX < -68.4 - 4, 'gang > 4 m antara tangga E/F (x -68,4) dan muka timur G/H');
  assert.match(HTML, /LB = L \+ 65/, 'tanah rumput diperpanjang ke barat'); assert.ok(-(70 + 65) < -103 - 20, 'tanah melewati pagar barat > 20 m');
});

test('G&H: 80 kamar — previewFor, realm room-61..80, gedungDariKamar, roomFor hash TETAP 1..10 (denah 2b: total 100, K81-100 = Gedung I/J)', () => {
  assert.equal(F.JUMLAH_KAMAR, 100);
  const occ = []; for (let r = 1; r <= 60; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ).room, 61);
  for (let r = 61; r <= 80; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ).room, 81, 'G/H penuh -> kamar kosong pertama di Gedung I');
  for (let r = 81; r <= 100; r++) occ.push({ room: r, name: 'p' + r });
  assert.equal(F.previewFor('orangbaru', occ), null);
  assert.deepEqual(F.previewFor('p77', occ), { room: 77, resident: true, moved: false });
  for (const r of ['room-61', 'room-69', 'room-70', 'room-71', 'room-79', 'room-80']) assert.equal(F.mpRealmDikenal(r), r, r + ' harus dikenal (kalau tidak: penghuni di kamar tampak di halaman)');
  for (const r of ['room-101', 'room-110', 'room-200', 'room-1000', 'room-0', 'room-080', 'room-8o', 'room-0100']) assert.equal(F.mpRealmDikenal(r), 'yard', r);
  for (let r = 1; r <= 100; r++) assert.equal(F.mpRealmDikenal('room-' + r), 'room-' + r);
  assert.deepEqual([1, 10, 11, 41, 60, 61, 70, 71, 80, 81, 90, 91, 100, 101, 0].map(F.gedungDariKamar), ['A', 'A', 'B', 'E', 'F', 'G', 'G', 'H', 'H', 'I', 'I', 'J', 'J', null, null]);
  for (const n of ['rina', 'cici', 'Budi Santoso', 'gita', 'hadi']) { const h = F.roomFor(n); assert.ok(h >= 1 && h <= 10, n); }
  assert.match(fungsi('roomFor'), /return \(h % 10\) \+ 1;/, 'hash roomFor tidak diubah');
});

test('G&H: validasi posisi multiplayer — halaman barat, gang, lorong belakang sah; di luar pagar ditolak', () => {
  for (const [x, z] of [[-87, 5], [-70.2, 10], [-71, -10], [-90, -14.8], [-90, -1], [-90, 27.4], [-101.2, 0], [-102, 10]]) assert.ok(pos('yard', x, z), x + ',' + z);
  assert.ok(!pos('yard', -105.1, 10)); assert.ok(pos('yard', -53.4, 10), 'halaman E/F tetap sah'); assert.ok(pos('yard', 0, 12), 'halaman utama tetap sah');
});

test('G&H: kunci KOSANG/KOSANH + pesan penuh + pesan gedung belum dibuka + teks jumlah kamar (denah 2b: 100 kamar, 10 gedung)', () => {
  assert.match(HTML, /var KUNCI_KODE_LIST = \['KOSAN', 'KOSANBARU', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'KOSANG', 'KOSANH', 'LOTUS100'\]/);
  const d = fungsi('daftarPesan');
  assert.match(d, /Gedung G penuh/); assert.match(d, /Kamar 61–70 terisi semua/); assert.match(d, /Gedung H penuh/); assert.match(d, /Kamar 71–80 terisi semua/);
  assert.match(d, /gedung belum dibuka/); assert.match(d, /100 kamar terisi semua/);
  assert.doesNotMatch(HTML, /\(60 kamar terisi semua\)|6 gedung 2 lantai|content="60 kamar|>60 kamar ·/, 'teks 60 kamar lama tidak tersisa');
  assert.match(HTML, /10 gedung 2 lantai, 100 kamar/); assert.match(HTML, /<p id="roomCount">100 kamar/);
  /* aturan kapasitas 24 Nov: SEMUA tempat angka batas lama muncul — teks "80 kamar" tidak boleh tersisa di mana pun yang dibaca pengunjung */
  assert.doesNotMatch(HTML, /\(80 kamar terisi semua\)|8 gedung 2 lantai|content="80 kamar|>80 kamar ·/, 'teks 80 kamar lama tidak tersisa (pesan penuh, meta description, og:description, hitungan kamar)');
});

test('G&H: bangunGedungCD — defs G/H (klon A seperti E/F, awal 61/71, geser -86; denah 2b: G offZ 0 = sebaris A/E)', () => {
  const g = fungsi('bangunGedungCD');
  assert.match(g, /nama: 'G', kotak: BUILDING_G, sumberB: false, awal: 61, doorX: doorXA, mat: G\.pintuA, cermin: 0, offX: -86\.0, offZ: 0, utara: false/);
  assert.match(g, /nama: 'H', kotak: BUILDING_H, sumberB: false, awal: 71, doorX: doorXA, mat: G\.pintuA, cermin: 12\.6, offX: -86\.0, utara: true/);
  assert.ok(dekat(-86.0, -52.4 + DX, 1e-6));
  /* BANGUN11 (vonis pemilik 16 Des 04:05): gapura G/H DICABUT TOTAL (pilar, balok,
     papan, lentera, LED) + planter pagar tanaman kiri-kanannya — bukaan bersih */
  assert.doesNotMatch(HTML, /HALAMAN BARAT/, 'papan nama gapura G/H dicabut'); assert.doesNotMatch(HTML, /papanGh/, 'mesh + tekstur papan G/H dicabut');
  assert.doesNotMatch(HTML, /gapuraBusur\(\{ K: K, Kk: Kk, x: GAPURA_GH_X/, 'tidak ada busur di G/H');
  assert.doesNotMatch(HTML, /GP_ARANG|balok papan 2,12/, 'pilar + balok gapura G/H dicabut total');
  assert.ok(!F.PLAZA_SOLIDS.some((s) => s.minX === -70.6), 'collider gapura + planter G/H dicabut total, bukaan bersih');
  const gb = fungsi('gapuraBusur');
  assert.match(gb, /new THREE\.MeshBasicMaterial\(\{ map: tex, alphaTest: 0\.5, side: THREE\.DoubleSide, name: 'gapura-nama' \}\)/, 'huruf nama gapura = Basic (terbaca malam)');
  assert.ok(!/new THREE\.(PointLight|SpotLight)\(/.test(gb), 'gapura busur tanpa lampu titik / sorot');
  assert.ok(!/\[\[0, 7\.2\], \[12\.8, 18\.0\]\]/.test(HTML), 'planter pagar tanaman G/H dicabut');
  /* lampu Halaman Barat + gapura: kepala lampu Basic (G.nyala), genangan = peta genangan (tanpa lampu asli / bidang baru) */
  const hm = fungsi('bangunHalamanModern');
  assert.match(hm, /kt\(Kk, G\.nyala, LAMPU, 0\.28, 0\.36, 0\.28, p\[0\], 3\.03, p\[1\]\);/, 'kepala lampu tiang Halaman Barat = Basic');
  assert.match(gb, /kt\(Kk, G\.nyala, LAMPU, 0\.12, 0\.34, 0\.06, sg \* lk, 2\.16, sz \* \(o\.tebal \/ 2 \+ 0\.04\)\);/, 'lentera gapura = Basic (4 lentera dinding ramping per gapura)');
  assert.match(gb, /kt\(K, G\.batu, 0xffffff, lb \+ 0\.2, 0\.56, o\.tebal \+ 0\.22, sg \* lk, 0\.28, 0\);/, 'gapura: alas batu alam di tiap kaki');
  const ss = fungsi('suasanaSiapkan');
  assert.match(ss, /HALAMAN_GH_LAMPU\.forEach\(function \(p\) \{ gh\.push\(\[p\[0\], p\[1\], 3\.4, 3\.4, 0, 1\]\); \}\);/, 'genangan 4 lampu tiang Halaman Barat di peta genangan');
  assert.match(ss, /for \(var ng = 61; ng <= 100; ng\+\+\)/, 'genangan lampu dinding pintu K61-K80 (+ K81-K100 sejak denah 2b)');
  assert.ok(!/new THREE\.(PointLight|SpotLight)\(/.test(hm), 'halaman tanpa lampu titik / sorot baru');
});

test('G&H: collideBuilding + benda padat — footprint G/H tertutup, halaman + gapura bisa dilalui', () => {
  assert.deepEqual(F.collideBuilding(-87, -8.4), { x: -87, z: -5.0 }, 'di dalam G -> muka selatan');
  assert.deepEqual(F.collideBuilding(-87, -1), { x: -87, z: -1 }, 'tapak G lama (z -7..2) kini halaman: bebas');
  assert.deepEqual(F.collideBuilding(-87, 18), { x: -87, z: 17.6 }, 'di dalam H -> muka utara');
  assert.deepEqual(F.collideBuilding(-80, 10), { x: -80, z: 10 }, 'halaman bebas');
  assert.deepEqual(F.collideBuilding(-53.4, -8.4), { x: -53.4, z: -5.0 }, 'E sebaris G');
  const ada = (k) => SOLID().some((s) => s.minX === k.minX && s.maxX === k.maxX && s.minZ === k.minZ && s.maxZ === k.maxZ);
  assert.ok(ada({ minX: -102, maxX: -100.4, minZ: -13.5, maxZ: -9.0 }), 'koridor G (denah 2b: z -7,4)'); assert.ok(!ada({ minX: -102, maxX: -100.4, minZ: -6.1, maxZ: -1.6 }), 'kolong tangga G lama dicabut'); assert.ok(ada({ minX: -102, maxX: -100.4, minZ: 21.6, maxZ: 26.1 }), 'koridor H');
  for (const x of [-100, -74]) for (const z of [-4.8, 17.4]) assert.ok(SOLID().some((s) => dekat(s.minX, x - 0.15, 1e-6) && dekat(s.maxX, x + 0.15, 1e-6) && dekat(s.minZ, z - 0.15, 1e-6) && dekat(s.maxZ, z + 0.15, 1e-6)), 'kolom kanopi ' + x + ',' + z);
  for (const p of F.HALAMAN_GH_LAMPU) assert.ok(SOLID().some((s) => dekat((s.minX + s.maxX) / 2, p[0], 1e-6) && dekat((s.minZ + s.maxZ) / 2, p[1], 1e-6)), 'lampu padat ' + p);
  /* pintu G/H di x -97/-92/-87/-82/-77: tidak ada benda padat dalam 0,9 m di depan pintu (z -5,4..-4,2 / 16,8..18) — termasuk benda taman saat main */
  assert.ok(F.PLAZA_SOLIDS.length > STATIS_GH, 'daftar saat main terisi');
  for (const dx of [-97, -92, -87, -82, -77]) for (const zz of [[-5.4, -4.2], [16.8, 18]])
    assert.ok(!F.PLAZA_SOLIDS.some((s) => s.minX < dx + 0.9 && s.maxX > dx - 0.9 && s.minZ < zz[1] && s.maxZ > zz[0]), 'depan pintu x ' + dx + ' bebas');
  /* semua benda halaman barat di dalam halaman, tidak menempel fasad (>= 0,75 m) kecuali kolom kanopi */
  for (const b of F.HALAMAN_GH_BANGKU.concat(F.HALAMAN_GH_PLANTER)) assert.ok(b.x > F.HALAMAN_GH.minX && b.x < F.HALAMAN_GH.maxX && b.z >= -0.2 && b.z <= 12.8);
});

test('G&H: jalur jalan kaki — spawn -> gerbang barat -> halaman E/F -> gapura -> halaman barat -> tiap pintu bawah G/H -> kaki tangga', () => {
  /* denah 2b: halaman E/F + Halaman Barat kini berisi bedeng/pot/pergola (taman), jadi titik belok lama (z 6,5 lurus) tidak berlaku.
     Yang dijaga tetap sama: SEMUA tujuan ini terjangkau JALAN KAKI dari titik muncul tamu (0,12) lewat benda padat saat main,
     dan tanpa memutar jauh (panjang jalan <= jarak siku + 8 m). Jangkauan dihitung banjir kisi 0,2 m (badan r 0,4). */
  const J = DEN.jangkauan(0, 12);
  const sampai = (x, z, nama) => {
    const d = J.jarak(x, z), siku = Math.abs(x - 0) + Math.abs(z - 12);
    assert.ok(d < Infinity, nama + ' (' + x + ',' + z + ') terjangkau jalan kaki dari titik muncul tamu');
    assert.ok(d <= siku + 8, nama + ' tanpa memutar jauh: jalan ' + d.toFixed(1) + ' m, siku ' + siku.toFixed(1) + ' m');
    return d;
  };
  const urut = [[-17, 10, 'depan gerbang barat'], [-20, 10, 'busur lengkung tanpa nama dekat jemuran'], [-41, 10, 'jalan akses'], [-66, 10, 'ujung barat halaman E/F'], [F.GAPURA_GH_X, 10, 'bukaan jalan G/H tanpa gapura'], [-76, 10, 'Halaman Barat']].map((t) => sampai(t[0], t[1], t[2]));
  for (let i = 1; i < urut.length; i++) assert.ok(urut[i] > urut[i - 1], 'tujuan berurutan makin jauh (lewat gerbang barat -> halaman E/F -> gapura)');
  for (const dx of [-77, -82, -87, -92, -97]) { sampai(dx, -4.95, 'pintu G x ' + dx); sampai(dx, 17.55, 'pintu H x ' + dx); }
  /* kaki tangga G (denah 2b: strip masuk z -14..-13,5 di utara) lewat gang + lorong belakang; H lewat selatan */
  sampai(-101, -13.8, 'kaki tangga G'); sampai(-101, 26.4, 'kaki tangga H');
  let g = jalan(-71, -3, -71, -16); g = jalan(g.x, g.z, -101, -16); g = jalan(g.x, g.z, -101, -13.8); assert.ok(Math.abs(g.x + 101) < 0.3 && Math.abs(g.z + 13.8) < 0.3, 'kaki tangga G lewat gang + lorong belakang (jalan lurus 3 ruas) ' + JSON.stringify(g));
  let h = jalan(-71, 20, -71, 27.6); h = jalan(h.x, h.z, -101, 27.6); h = jalan(h.x, h.z, -101, 26.4); assert.ok(Math.abs(h.x + 101) < 0.3 && Math.abs(h.z - 26.4) < 0.3, 'kaki tangga H ' + JSON.stringify(h));
  /* BANGUN11: gapura + planter G/H dicabut total — jalan lurus tembus bekas penghalang */
  const tabrak = jalan(-66, 5, -76, 5); assert.ok(tabrak.x < F.GAPURA_GH_X, 'bekas gapura + planter G/H bersih, bisa dilewati ' + JSON.stringify(tabrak));
  /* bangku lingkar di pusat padat: jalan lurus dari timur berhenti di tepinya */
  const t2 = jalan(-83.5, 6.3, -87, 6.3); assert.ok(t2.x > -85.0 + 0.3, 'bangku lingkar padat (BANGUN7 pusat z 6,3) ' + JSON.stringify(t2));
});

test('G&H: lantaiY + clampBalcony = E/F digeser (kedua level, kisi 0,2 m)', () => {
  for (const lv of [0, 1]) {
    F.setLevel(lv);
    for (let x = -69; x <= -39.5; x += 0.2) for (let z = -16; z <= 28; z += 0.2) {
      const a = F.lantaiY(x, z), b = F.lantaiY(x + DX, z);
      if (!dekat(a, b, 1e-6)) assert.fail('lantaiY beda di level ' + lv + ' x ' + x.toFixed(1) + ' z ' + z.toFixed(1) + ': E/F ' + a + ' G/H ' + b);
    }
  }
  F.setLevel(1);
  assert.equal(F.lantaiY(-87, -5.0), F.BALCONY_Y, 'balkon G'); assert.equal(F.lantaiY(-87, 17.6), F.BALCONY_Y, 'balkon H'); assert.equal(F.lantaiY(-87, 10), 0, 'halaman barat bukan balkon');
  assert.equal(F.lantaiY(-87, 2.4), 0, 'balkon G lama (z 2..2,8) hilang'); assert.ok(dekat(F.lantaiY(-101, -7.4), F.BALCONY_Y * 0.825), 'koridor tangga G level 1');
  assert.equal(F.lantaiY(-70.2, -5.0), 0, 'gang penghubung bukan balkon (balkon E berhenti di x -68, balkon G di x -74,4)');
  F.setLevel(0);
  assert.equal(F.lantaiY(-87, -5.0), 0, 'di tanah di bawah balkon G = 0 (tidak teleport)');
  assert.equal(F.lantaiY(-101, -13.75), F.BALCONY_Y * 0.03125, 'strip masuk tangga G naik bertahap (z -14..-13,5)');
  for (const [x, z] of [[-67.4, -7.4], [-53.4, -4.9], [-67.4, 22], [-53.4, 17.5], [-67.4, 0.1], [-67.4, 12.5], [-45, -5.0], [-67.4, -13.9], [-60, -20]]) {
    const a = F.clampBalcony(x, z), b = F.clampBalcony(x + DX, z);
    assert.ok(dekat(a.x + DX, b.x, 1e-6) && dekat(a.z, b.z, 1e-6), 'clampBalcony ' + x + ',' + z);
  }
  assert.deepEqual(F.clampBalcony(-67.4, -7.4), { x: -67.4, z: -7.4 }, 'koridor E'); assert.deepEqual(F.clampBalcony(-101, -7.4), { x: -101, z: -7.4 }, 'koridor G');
  assert.deepEqual(F.clampBalcony(-87, 0.1), { x: -87, z: -4.6 }, 'halaman dekat G -> tepi balkon G');
});

test('G&H: sembunyi otomatis — G menghadap selatan, H menghadap utara', () => {
  const kode = varBaris('BUILDING_G') + varBaris('BUILDING_H') + '\nvar GEDUNG_CD = [];\n' + fungsi('gedungCdPerbarui')
    + '\nreturn function (cam, ax, az, lv) { GEDUNG_CD.length = 0; [{ kotak: BUILDING_G, utara: false }, { kotak: BUILDING_H, utara: true }].forEach(function (e, i) { GEDUNG_CD.push({ nama: "GH"[i], kotak: e.kotak, utara: e.utara, badan: {}, depan: {} }); });'
    + ' gedungCdPerbarui(cam, ax, az, lv); return GEDUNG_CD.map(function (G) { return G.nama + (G.badan.visible ? "B" : "-") + (G.depan.visible ? "D" : "-"); }).join(" "); };';
  const run = new Function(kode)();
  assert.equal(run({ x: -87, z: -16.4 }, -87, 2.6, 0), 'G-- HBD'); assert.equal(run({ x: -87, z: 10 }, -87, 10, 0), 'GBD HBD');
  assert.equal(run({ x: -87, z: 29 }, -87, 10, 0), 'GBD H--'); assert.equal(run({ x: -87, z: -16.4 }, -87, -5.0, 1), 'G-D HBD');
  assert.equal(run({ x: -87, z: -1 }, -87, 4, 0), 'GBD HBD', 'kamera di tapak G lama (kini halaman): semua tampil');
});

/* ---------- server ---------- */
const RAHASIA = 'uji-'.repeat(10);
const PENGHUNI = [
  { room: 10, name: 'lama10', gender: 'Cewek', pin: '246810' }, { room: 41, name: 'lama41', gender: 'Cowok', pin: '135790' },
  { room: 61, name: 'gita', gender: 'Cewek', pin: '112233' }, { room: 70, name: 'gusti', gender: 'Cowok', pin: '223344' },
  { room: 71, name: 'hana', gender: 'Cewek', pin: '334455' }, { room: 80, name: 'hadi', gender: 'Cowok', pin: '445566' }
];
const H = { 'content-type': 'application/json', host: 'kosan.test', origin: 'https://kosan.test', 'sec-fetch-site': 'same-origin' };
const post = (body, token) => ({ method: 'POST', headers: Object.assign({}, H, token ? { cookie: '__Host-kosan_sesi=' + token } : {}), body, ip: '36.80.1.23' });
const get = (token) => ({ method: 'GET', headers: token ? { cookie: '__Host-kosan_sesi=' + token } : {}, ip: '36.80.1.23' });
function siapkan(o) {
  let jam = Date.parse('2026-12-02T03:00:00Z'); /* 10.00 WIB */
  const db = buatFakeDb(Object.assign({ penghuni: PENGHUNI, sekarang: () => jam }, o || {}));
  const app = buatApp({ db, rahasia: RAHASIA, sekarang: () => jam });
  return { db, app, majukan: (ms) => { jam += ms; }, setel: (iso) => { jam = Date.parse(iso); }, jam: () => jam };
}
async function login(app, username, pin) {
  const r = await app.masuk(post({ username, pin, ingat: true }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookies.find((c) => c.startsWith('__Host-kosan_sesi=')).split(';')[0].split('=')[1];
}
const daftarBody = (o) => Object.assign({ username: 'sari', gender: 'cewek', kunci: 'KOSANG', pin: '975310', ingat: false }, o || {});

test('server G&H: JUMLAH_KAMAR 80; pendaftaran KOSANG/KOSANH DITOLAK saat bendera gedung_gh_open tertutup (bawaan)', async () => {
  assert.equal(JUMLAH_KAMAR, 100); /* 11 Des: 100 kamar (Gedung I & J) */ assert.deepEqual(KUNCI_GH, ['KOSANBARU', 'KOSANG', 'KOSANH']);
  const { app, db } = siapkan({ penghuni: PENGHUNI.slice(0, 2) });
  assert.equal(db._bendera.gedung_gh_open, false);
  for (const kunci of ['KOSANG', 'KOSANH', 'kosang ']) {
    const r = await app.daftar(post(daftarBody({ kunci })));
    assert.equal(r.status, 400, JSON.stringify(r.body)); assert.equal(r.body.galat, 'daftar_ditolak'); assert.match(r.body.pesan, /gedung belum dibuka/);
  }
  assert.equal(db._lama.length, 2, 'tidak ada baris penghuni baru'); assert.ok(db._panggilan.includes('registerGh')); assert.ok(!db._panggilan.includes('registerEf') && !db._panggilan.includes('register'));
});

test('server G&H: bendera terbuka -> KOSANG = K61.., KOSANH = K71..; nama unik lintas gedung; penuh menunjuk gedung lain; kunci lama tidak berubah', async () => {
  const { app, db } = siapkan({ penghuni: PENGHUNI.slice(0, 2), gedungGhBuka: true });
  const a = await app.daftar(post(daftarBody({ username: 'gita', kunci: 'kosang ' }))); assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(a.body.room, 61);
  assert.ok(await login(app, 'gita', '975310'));
  const b = await app.daftar(post(daftarBody({ username: 'hana', kunci: 'KOSANH' }))); assert.equal(b.status, 200); assert.equal(b.body.room, 71);
  const c = await app.daftar(post(daftarBody({ username: 'Gita', kunci: 'KOSANH' }))); assert.equal(c.status, 400); assert.match(c.body.pesan, /nama sudah terdaftar/);
  const e = await app.daftar(post(daftarBody({ username: 'eko', kunci: 'KOSANE' }))); assert.equal(e.status, 200); assert.equal(e.body.room, 42, 'KOSANE tetap ke K41-50 (K41 terisi)');
  for (let r = 62; r <= 70; r++) db._lama.push({ room: r, name: 'g' + r, gender: 'Cewek', pin_hash: I.pinHash('111111'), gagal: 0, kunci: 0 });
  const p = await app.daftar(post(daftarBody({ username: 'telat', kunci: 'KOSANG' }))); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.room, 72, '2 Des: G penuh -> jatuh ke H');
  for (let r = 73; r <= 80; r++) db._lama.push({ room: r, name: 'h' + r, gender: 'Cowok', pin_hash: I.pinHash('111111'), gagal: 0, kunci: 0 });
  const q = await app.daftar(post(daftarBody({ username: 'telat2', kunci: 'KOSANH' }))); assert.equal(q.status, 400); assert.equal(q.body.pesan, 'gedung baru belum dibuka'); /* 11 Des: G+H penuh, I/J masih kosong + bendera gedung_ij_open tertutup */
  assert.ok(db._lama.every((x) => x.room >= 1 && x.room <= 80));
});

test('server G&H: masuk kamar K61/K70/K71/K80 untuk penghuninya; kamar orang lain 403; kamar 81 / 0 ditolak 400', async () => {
  const { app } = siapkan();
  for (const [nama, pin, room] of [['gita', '112233', 61], ['gusti', '223344', 70], ['hana', '334455', 71], ['hadi', '445566', 80]]) {
    const tok = await login(app, nama, pin);
    assert.equal((await app.kamarMasuk(post({ room, pin }, tok))).status, 200, 'K' + room);
    assert.equal((await app.kamarMasuk(post({ room: room === 61 ? 62 : 61, pin }, tok))).status, 403);
    assert.equal((await app.kamarMasuk(post({ room: 101, pin }, tok))).status, 400); assert.equal((await app.kamarMasuk(post({ room: 0, pin }, tok))).status, 400);
    assert.equal((await app.kamarMasuk(post({ room, pin: '000000' }, tok))).status, 401);
  }
});

const jawabBenar = (id, s) => (id === 'barista' ? s.resep + '|' + Math.round(s.zona * 1000) : (id === 'resepsionis' ? s.no + '|' + s.total : s.gaya));
async function semuaFitur(S, nama, pin, room) { /* SEMUA fitur lama untuk satu penghuni; -> ringkasan */
  const { app, db } = S, tok = await login(app, nama, pin), out = {};
  let d = await app.dompet(get(tok)); assert.equal(d.status, 200, 'dompet K' + room + ' ' + JSON.stringify(d.body)); assert.equal(d.body.saldo, 0);
  /* 4 kerja kampung (ronda hanya 20.00-04.00 WIB) + 3 kerja Kota; jatah 3 shift/hari -> ganti hari */
  let saldo = 0, n = 0;
  for (const id of ['kafe', 'warung', 'laundry', 'ronda']) {
    if (id === 'ronda') S.setel('2026-12-03T14:00:00Z'); /* 21.00 WIB */
    assert.equal((await app.kerja(post({ aksi: 'daftar', pekerjaan: id }, tok))).status, 200, id);
    const m = await app.kerja(post({ aksi: 'mulai', pekerjaan: id }, tok)); assert.equal(m.status, 200, 'mulai ' + id + ' K' + room + ' ' + JSON.stringify(m.body));
    S.majukan(K.PEKERJAAN[id].minDetik * 1000 + 5000);
    const s = await app.kerja(post({ aksi: 'selesai', shift: m.body.shift, hasil: { benar: 6, salah: 0, cepat: 1 } }, tok)); assert.equal(s.status, 200, 'selesai ' + id + ' K' + room + ' ' + JSON.stringify(s.body));
    saldo = s.body.saldo; n++; S.majukan(11 * 60000);
    if (n === 3) S.setel('2026-12-03T03:00:00Z'); /* hari baru */
  }
  S.setel('2026-12-04T03:00:00Z');
  for (const id of KK.KK_IDS) {
    assert.equal((await app.kerja(post({ aksi: 'daftar', pekerjaan: id }, tok))).status, 200, id);
    const m = await app.kerja(post({ aksi: 'mulai', pekerjaan: id }, tok)); assert.equal(m.status, 200, 'mulai ' + id + ' K' + room + ' ' + JSON.stringify(m.body));
    const soal = KK.kkSoal(id, m.body.benih, m.body.pangkat); S.majukan(75000);
    const s = await app.kerja(post({ aksi: 'selesai', shift: m.body.shift, jawab: soal.map((q) => [jawabBenar(id, q), KK.kkCepatMs(id, 0) - 300]) }, tok));
    assert.equal(s.status, 200, 'selesai ' + id + ' K' + room + ' ' + JSON.stringify(s.body)); assert.equal(s.body.gaji + s.body.tip, 16500);
    saldo = s.body.saldo; S.majukan(11 * 60000);
  }
  out.gaji = saldo; assert.ok(saldo >= 49500 + 4 * 5000, 'gaji 7 shift masuk dompet K' + room + ': ' + saldo);
  assert.equal(db._t.shift.filter((x) => x.room === room && x.status === 'selesai').length, 7);
  /* belanja: dekor + aksesori + butik, lalu sewa */
  const kunci = room + '|' + nama; db._t.dompet.set(kunci, 400000);
  for (const barang of ['poster', 'meja_rias', 'topi_baseball', 'tas_ransel', 'luna_blazer', 'luna_baret']) {
    const b = await app.belanja(post({ aksi: 'beli', barang }, tok)); assert.equal(b.status, 200, 'beli ' + barang + ' K' + room + ' ' + JSON.stringify(b.body));
  }
  const sw = await app.belanja(post({ aksi: 'sewa' }, tok)); assert.equal(sw.status, 200, 'sewa K' + room + ' ' + JSON.stringify(sw.body));
  /* warna + tata kamar */
  const g = await app.belanja(post({ aksi: 'gaya', dinding: 'd3', lantai: 'l2', selimut: 's5' }, tok)); assert.equal(g.status, 200, 'gaya K' + room + ' ' + JSON.stringify(g.body));
  const tata = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-4000, 2200, 1] }; /* = SUSUN_A tata-kamar.test.js */
  const t = await app.belanja(post({ aksi: 'tata', tata }, tok)); out.tata = t.status + ' ' + JSON.stringify(t.body);
  /* skor arkade */
  const ms = await app.skor(post({ aksi: 'mulai', game: 'balap' }, tok)); assert.equal(ms.status, 200, 'skor mulai K' + room + ' ' + JSON.stringify(ms.body));
  S.majukan(40000);
  const ks = await app.skor(post({ aksi: 'kirim', tiket: ms.body.tiket, skor: 500 }, tok)); assert.equal(ks.status, 200, 'skor kirim K' + room + ' ' + JSON.stringify(ks.body));
  const papan = await app.skor(post({ aksi: 'papan' })); assert.equal(papan.status, 200); assert.ok(JSON.stringify(papan.body).indexOf(nama) !== -1, 'nama K' + room + ' ada di papan skor');
  /* foto profil: lihat (belum ada) */
  const f = await app.fotoProfil(post({ aksi: 'lihat' }, tok)); assert.equal(f.status, 200, 'foto lihat K' + room + ' ' + JSON.stringify(f.body));
  d = await app.dompet(get(tok)); assert.equal(d.status, 200);
  assert.ok(d.body.barang.length >= 6, 'barang tercatat K' + room); assert.deepEqual(d.body.gaya, { dinding: 'd3', lantai: 'l2', selimut: 's5' });
  assert.ok(db._t.mutasi.filter((x) => x.room === room).length >= 14, 'mutasi tercatat');
  out.dompet = d.body;
  return out;
}
test('server G&H: SEMUA fitur lama sebagai penghuni K61, K70, K71, K80 (dompet, 4 kerja kampung, 3 kerja Kota, belanja dekor/aksesori/butik, sewa, warna, tata, skor, foto)', async () => {
  for (const [nama, pin, room] of [['gita', '112233', 61], ['gusti', '223344', 70], ['hana', '334455', 71], ['hadi', '445566', 80]]) {
    const o = await semuaFitur(siapkan(), nama, pin, room);
    assert.match(o.tata, /^200 /, 'tata K' + room + ': ' + o.tata);
  }
});
test('server G&H: penghuni lama K10 + K41 tidak berubah (alur yang sama, hasil yang sama dengan K61)', async () => {
  const a = await semuaFitur(siapkan(), 'lama10', '246810', 10), b = await semuaFitur(siapkan(), 'lama41', '135790', 41), c = await semuaFitur(siapkan(), 'gita', '112233', 61);
  for (const o of [a, b]) { assert.equal(o.gaji, c.gaji); assert.equal(o.dompet.saldo, c.dompet.saldo); assert.deepEqual(o.dompet.barang, c.dompet.barang); assert.equal(o.tata, c.tata); }
});
test('server G&H: tiruan CHECK kamar — batas lama (60) membuat K61 gagal 5xx di fitur uang (bug 24 Nov tertangkap), batas 80 lolos', async () => {
  const S = siapkan({ batasKamar: 60 }), tok = await login(S.app, 'gita', '112233');
  await S.app.kerja(post({ aksi: 'daftar', pekerjaan: 'kafe' }, tok));
  const m = await S.app.kerja(post({ aksi: 'mulai', pekerjaan: 'kafe' }, tok)); assert.equal(m.status, 200);
  S.majukan(K.PEKERJAAN.kafe.minDetik * 1000 + 5000);
  await assert.rejects(() => S.app.kerja(post({ aksi: 'selesai', shift: m.body.shift, hasil: { benar: 6, salah: 0, cepat: 1 } }, tok)), /check constraint/);
});

/* ---------- adapter + migrasi ---------- */
test('db.js: registerGh memanggil RPC kosan_register_gh', async () => {
  const log = [];
  const db = buatDb({ url: 'https://x.supabase.co', kunci: 'eyJ.service', fetchFn: async (url, o) => { log.push({ url, o }); return { ok: true, status: 200, text: async () => '61' }; } });
  await db.registerGh({ p_name: 'gita', p_gender: 'Cewek', p_key: 'KOSANG', p_pin_hash: 'abcd1234', p_room: null });
  assert.equal(log[0].url, 'https://x.supabase.co/rest/v1/rpc/kosan_register_gh'); assert.equal(JSON.parse(log[0].o.body).p_room, null);
});
test('migrasi 20261201_gedung_g_h.sql: 13 CHECK 1..80, 3 fungsi p_room > 80, kosan_register_gh bergerbang, bendera false, tanpa sentuh data', () => {
  const kode = SQL.replace(/--.*$/gm, '');
  const TABEL = ['kosan_residents', 'kosan_akun', 'kosan_sesi', 'kosan_dompet', 'kosan_mutasi', 'kosan_pekerjaan', 'kosan_shift', 'kosan_barang', 'kosan_sewa', 'kosan_foto_profil', 'kosan_skor', 'kosan_kamar_gaya', 'kosan_kamar_tata'];
  const daftar = /tabel text\[\] := array\[([^\]]+)\]/.exec(kode)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
  assert.deepEqual(daftar.slice().sort(), TABEL.slice().sort(), '13 tabel ber-CHECK kamar (pg_constraint produksi 1 Des)');
  /* tiap tabel yang membuat CHECK kamar di migrasi lama harus ada di daftar (tak ada yang ketinggalan) */
  const dir = path.join(ROOT, 'supabase', 'migrations');
  for (const f of fs.readdirSync(dir)) { const s = fs.readFileSync(path.join(dir, f), 'utf8'); for (const m of s.matchAll(/create table if not exists (?:public\.)?(kosan_[a-z_]+)\s*\(([\s\S]*?)\n\);/g)) if (/\broom\b[^,]*check/.test(m[2])) assert.ok(TABEL.includes(m[1]) || /room >= 1 and room <= 80/.test(m[2]) /* tabel baru yang sejak lahir 1..80 (kosan_absen) */, m[1] + ' (' + f + ') punya CHECK kamar tapi tidak dilebarkan'); }
  assert.match(kode, /check \(room >= 1 and room <= 80\)/);
  for (const f of ['kosan_gaya_simpan', 'kosan_skor_kirim', 'kosan_tata_simpan']) assert.match(kode, new RegExp('FUNCTION public\\.' + f + '\\([\\s\\S]*?p_room > 80 then raise exception'), f);
  assert.doesNotMatch(kode, /p_room > 60|<= 60\b|and 60\b/, 'tidak ada batas 60 tersisa');
  assert.match(kode, /FUNCTION public\.kosan_register_gh\(p_name text, p_gender text, p_key text, p_pin_hash text, p_room smallint\)/);
  const gh = kode.slice(kode.indexOf('FUNCTION public.kosan_register_gh'));
  assert.ok(gh.indexOf("'gedung_gh_open'") < gh.indexOf("'kunci salah'"), 'gerbang bendera di AWAL fungsi'); assert.match(gh, /raise exception 'gedung belum dibuka'/);
  assert.match(gh, /v_lo := 61; v_hi := 70; else v_lo := 71; v_hi := 80;/); assert.doesNotMatch(gh, /KOSANE|KOSANF|gedung_ef_open|\b(41|50|51|60)\b/);
  assert.match(kode, /insert into public\.kosan_config \(key, value\) values \('gedung_gh_open', false\)\s+on conflict \(key\) do nothing/);
  assert.match(kode, /revoke all on function public\.kosan_register_gh\(text, text, text, text, smallint\) from public, anon, authenticated/);
  assert.match(kode, /grant execute on function public\.kosan_register_gh\(text, text, text, text, smallint\) to service_role/);
  assert.ok(!/function public\.kosan_register\(|function public\.kosan_register_(cd|ef)\(|function public\.kosan_login|function public\.kosan_occupants/i.test(kode), 'fungsi daftar lama tidak disentuh');
  assert.ok(!/\b(truncate|drop table)\b/i.test(kode) && !/\b(update|delete from)\s+(public\.)?kosan_(residents|akun|sesi|dompet|mutasi|barang|sewa|shift|pekerjaan)\b/i.test(kode), 'tidak mengubah data');
  assert.match(kode, /^\s*begin;/m); assert.match(kode, /commit;\s*$/);
});
