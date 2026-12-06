'use strict';
/* Tes Mandi + Ruang santai (5 Des): field multiplayer opsional `aksi` + `segar` (nilai asing ditolak tanpa menolak pesan, klien lama aman),
   kabel ke runtime dicek lewat teks, berkas bunyi ada, tanpa fungsi server / tabel baru. Tanpa jaringan. Jalankan: node --test tests/mandi-santai.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AKAR = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(AKAR, 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const BLOK = antara(HTML, '/* ==== MANDI-SANTAI-START', '/* ==== MANDI-SANTAI-END ==== */');
const F = new Function(antara(HTML, '/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara(HTML, '/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */')
  + '\nreturn { mpValidasiPos, mpAksiDikenal, mpBangunPos: typeof mpBangunPos === "function" ? mpBangunPos : null };')();
const dasar = () => ({ id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'room-41', x: 1, z: -1, rot: 0.5, gerak: 0, ts: 1, pose: 'sit' });
const sah = (tambah) => F.mpValidasiPos(Object.assign(dasar(), tambah), 'pdiri');

test('pesan posisi lama (tanpa aksi/segar) tetap sah; aksi null, segar 0', () => {
  const m = sah({}); assert.ok(m, 'pesan dasar harus sah'); assert.equal(m.aksi, null); assert.equal(m.segar, 0);
});
test('aksi dikenal diteruskan apa adanya', () => {
  for (const a of ['mandi', 'rebah', 'baca', 'ngopi']) assert.equal(sah({ aksi: a }).aksi, a);
  assert.equal(sah({ segar: 1 }).segar, 1);
});
test('aksi / segar asing dibuang, pesan TETAP diterima', () => {
  for (const a of ['terbang', '', 0, 1, {}, [], null, true, 'MANDI', '__proto__', 'constructor', 'mandi '.repeat(50)]) { const m = sah({ aksi: a }); assert.ok(m, 'pesan ditolak utk ' + JSON.stringify(a)); assert.equal(m.aksi, null); }
  for (const s of ['1', true, 2, -1, {}, null]) { const m = sah({ segar: s }); assert.ok(m); assert.equal(m.segar, 0); }
});
test('mpAksiDikenal hanya 4 nilai', () => {
  assert.deepEqual(['mandi', 'rebah', 'baca', 'ngopi', 'duduk', 'sofa', undefined].map(F.mpAksiDikenal), ['mandi', 'rebah', 'baca', 'ngopi', null, null, null]);
});
test('kabel runtime terpasang tepat sekali', () => {
  const sekali = (t) => assert.equal(HTML.split(t).length - 1, 1, t);
  sekali("if (ud.ms) { msKetuk(ud.ms); return; }"); sekali('msSebelumRig(dt); kbGameTickSemua(dt); msSesudahRig(dt);'); sekali('if (MS.jalan) jIn = msJalanMasukan(jIn, dt);');
  sekali('if (P.msPose) msPoseTerap(P, dt);'); sekali('msPasangPos(msg);'); sekali('msPintuShower(K.grup || tetap'); sekali('msBarangMeja(K.grup || tetap');
  sekali('id="msMandiBtn"'); sekali('<div id="msSorak"'); sekali(':not(#upgSorak):not(#msSorak)');
});
test('mandi hanya untuk pemilik kamar, tingkat >= 2; Ruang santai tingkat 3', () => {
  assert.match(BLOK, /if \(!tkDiKamarSendiri\(\)\) \{ toastKosan/); assert.match(BLOK, /UPG\.tingkat >= 2 && UPG\.titik\.shower/); assert.match(BLOK, /if \(UPG\.tingkat < 3\) return;/);
  assert.match(BLOK, /function msMandiMulai\(\) \{\n  if \(MS\.mandi \|\| UPG\.anim \|\| !msDiKamar\(\) \|\| !tkDiKamarSendiri\(\)/);
});
test('tanpa server / uang / simpanan baru di blok', () => {
  for (const t of ['fetch(', 'apiPost', 'apiGet', 'localStorage', 'dompet', 'XMLHttpRequest', 'innerHTML']) assert.equal(BLOK.includes(t), false, t);
  const api = fs.readdirSync(path.join(AKAR, 'api'), { recursive: true }).filter((f) => f.endsWith('.js') && !f.includes('_lib')); assert.equal(api.length, 11, 'fungsi Vercel harus tetap 11: ' + api.join(','));
});
test('elemen menyala = MeshBasicMaterial; busa buram (bukan bidang transparan bertumpuk)', () => {
  const bahan = BLOK.slice(BLOK.indexOf('function msBahan'), BLOK.indexOf('function msPintuShower'));
  assert.match(bahan, /emas: new THREE\.MeshBasicMaterial/); assert.match(bahan, /air: new THREE\.MeshBasicMaterial/);
  const busa = bahan.slice(bahan.indexOf('busa:')); assert.equal(/busa: new THREE\.MeshLambertMaterial\(\{[^}]*transparent/.test(busa), false, 'busa harus buram');
});
test('berkas bunyi ada, kecil, dan dirujuk blok', () => {
  let total = 0;
  for (const f of ['ms-shower.mp3', 'ms-gosok.mp3', 'ms-segar.mp3', 'ms-halaman.mp3', 'ms-cangkir.mp3', 'ms-keran.mp3', 'ms-bilas.mp3', 'ms-senandung.mp3']) { const b = fs.statSync(path.join(AKAR, 'assets', 'suara', f)).size; assert.ok(b > 5000 && b < 200000, f + ' ' + b); total += b; assert.ok(BLOK.includes("'" + f + "'"), f); }
  assert.ok(total < 560000, 'total ' + total);
  assert.deepEqual(fs.readdirSync(path.join(AKAR, 'assets', 'suara')).filter((f) => /^ms-/.test(f)).sort(), ['ms-bilas.mp3', 'ms-cangkir.mp3', 'ms-gosok.mp3', 'ms-halaman.mp3', 'ms-keran.mp3', 'ms-segar.mp3', 'ms-senandung.mp3', 'ms-shower.mp3'], 'tidak ada berkas ms-* liar');
  for (const d of ['deploy-produksi.txt', 'deploy-uji.txt']) { const p = path.join(AKAR, '..', d); if (!fs.existsSync(p)) continue; const L = fs.readFileSync(p, 'utf8').split('\n'); for (const f of ['ms-shower.mp3', 'ms-gosok.mp3', 'ms-segar.mp3', 'ms-halaman.mp3', 'ms-cangkir.mp3', 'ms-keran.mp3', 'ms-bilas.mp3', 'ms-senandung.mp3']) assert.ok(L.includes('assets/suara/' + f), d + ' harus memuat ' + f); }
  assert.match(BLOK, /!S\.setel\.efek/, 'ikut tombol Efek suara');
});
test('nama pemilik tidak muncul di blok', () => { assert.equal(/ryan/i.test(BLOK), false); });

test('kotak ketuk barang tetap visible (canvasTap membuang sasaran tak terlihat) dan tidak digambar lewat bahan', () => {
  const baris = BLOK.split('\n').filter((b) => b.includes('roomClickables.push(b)') || b.includes('Bh.semu'));
  assert.ok(baris.length >= 1);
  assert.equal(/\bb\.visible\s*=\s*false/.test(baris.join('\n')), false, 'kotak ketuk tidak boleh visible = false');
  assert.match(BLOK, /semu: new THREE\.MeshBasicMaterial\(\{ visible: false \}\)/);
  assert.match(HTML, /hits = hits\.filter\(function \(h\) \{ return gedungCdTerlihat\(h\.object\); \}\);/);
});

/* ---- putaran rapihan 5 Des ---- */
test('mt (waktu adegan mandi) opsional: angka 0..24 diteruskan, selain itu null, pesan TETAP diterima', () => {
  assert.equal(sah({}).mt, null);
  for (const v of [0, 0.1, 4.4, 9.6, 20.5, 24]) assert.equal(sah({ aksi: 'mandi', mt: v }).mt, v);
  for (const v of [-1, 24.1, 1e9, NaN, Infinity, '4.4', null, {}, [], true]) { const m = sah({ aksi: 'mandi', mt: v }); assert.ok(m, 'pesan ditolak utk mt ' + String(v)); assert.equal(m.mt, null); }
});
test('layar tamu memakai rumus busa / air / uap / pintu yang sama dengan layar pemilik', () => {
  /* revisi 5 Des: satu fungsi keadaan murni-waktu dipakai pemilik (t) dan tamu (tq) lewat gabung() */
  assert.ok(BLOK.includes('function msMandiKeadaan(t) {'), 'fungsi keadaan');
  assert.ok(BLOK.includes('Kd = gabung(P, t);'), 'rumus pemilik');
  assert.ok(BLOK.includes('if (m) gabung(Q, Q.msPose.t);'), 'rumus tamu');
  assert.ok(BLOK.includes('var k = msMandiKeadaan(tq), Fq = msBusaUntuk(Q);'), 'gabung memakai keadaan');
  assert.ok(/DUR: 20\.5/.test(BLOK), 'durasi 20,5 dtk');
  assert.ok(BLOK.includes("if (a === 'mandi' && MS.mandi) o.mt = "), 'mt dikirim');
  assert.ok(BLOK.includes("t > MS_T.siar0 && t < MS_T.siar1 ? 'mandi' : ''") && /siar0: 0\.15/.test(BLOK) && /siar1: 19\.6/.test(BLOK), 'siaran selama pintu kaca tertutup');
});
test('kamera cutscene: luncuran hanya bila jalur bersih, selain itu potong; rebahan lanskap menjauh dari lampu; rok ditutup saat rebah / duduk', () => {
  assert.ok(BLOK.includes('M.luncur = bersih(M.mulaiP) && terbingkai(); M.pulang = bersih(gp0);'));
  assert.ok(BLOK.includes('MS.yawMau = isPortrait() ? 0.8 : 2.0;'));
  assert.ok(BLOK.includes('function msRokTutup(P, pakai, rebah)') && BLOK.includes('function msRokRebah(rig, m, c, rebah)'));
  assert.equal((BLOK.match(/msRokTutup\(/g) || []).length, 3, 'definisi + 2 pemanggilan');
});
