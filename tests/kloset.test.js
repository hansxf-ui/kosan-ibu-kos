'use strict';
/* Tes Kloset (6 Des): interaksi duduk di kloset sambil main HP. Field multiplayer `aksi: 'kloset'` + `mt`, keadaan adegan = fungsi murni waktu (pemilik + tamu),
   geometri model kloset (winding keluar, dudukan 41,5 cm), kabel ke runtime, berkas bunyi, tanpa server / uang / simpanan baru. Tanpa jaringan. Jalankan: node --test tests/kloset.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AKAR = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(AKAR, 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const BLOK = antara(HTML, '/* ==== KLOSET-START ==== */', '/* ==== KLOSET-END ==== */');
const MANDI = antara(HTML, '/* ==== MANDI-SANTAI-START', '/* ==== MANDI-SANTAI-END ==== */');
const F = new Function(antara(HTML, '/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara(HTML, '/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */') + '\nreturn { mpValidasiPos, mpAksiDikenal };')();
const dasar = () => ({ id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'room-41', x: 1, z: -1, rot: 0.5, gerak: 0, ts: 1, pose: 'sit' });
const sah = (tambah) => F.mpValidasiPos(Object.assign(dasar(), tambah), 'pdiri');
/* fungsi murni blok: garis waktu + keadaan */
const fn = (nama) => { const i = BLOK.indexOf('function ' + nama + '('); assert.ok(i >= 0, nama); let d = 0, j = BLOK.indexOf('{', i); for (let k = j; k < BLOK.length; k++) { if (BLOK[k] === '{') d++; else if (BLOK[k] === '}') { d--; if (!d) return BLOK.slice(i, k + 1); } } throw new Error(nama); };
const K = new Function('var msMulus = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };\n' + BLOK.match(/var KL = \{[^\n]*\n/)[0] + BLOK.match(/var KL_T = \{[^\n]*\n/)[0] + fn('klKeadaan') + fn('klKameraHitung') + '\nreturn { KL, KL_T, klKeadaan, klKameraHitung };')();

test('aksi kloset dikenal + mt diteruskan; nilai asing tetap dibuang tanpa menolak pesan', () => {
  assert.equal(F.mpAksiDikenal('kloset'), 'kloset'); assert.equal(sah({ aksi: 'kloset', mt: 5.5 }).aksi, 'kloset'); assert.equal(sah({ aksi: 'kloset', mt: 5.5 }).mt, 5.5);
  for (const a of ['Kloset', 'kloset ', 'wc', '__proto__', {}, 1]) { const m = sah({ aksi: a }); assert.ok(m); assert.equal(m.aksi, null); }
  for (const a of ['mandi', 'rebah', 'baca', 'ngopi']) assert.equal(sah({ aksi: a }).aksi, a);
  assert.equal(sah({}).aksi, null);
});
test('durasi 12 dtk, di dalam batas mt (0..24)', () => { assert.equal(K.KL.DUR, 12); assert.ok(K.KL.DUR <= 24); assert.ok(K.KL.DUR >= 10 && K.KL.DUR <= 12.5); });
test('keadaan adegan = fungsi murni waktu: urutan benar dan mulus', () => {
  const k = K.klKeadaan, T = K.KL_T;
  assert.deepEqual([k(0).wd, k(0).tutup, k(0).hp, k(0).layar, k(0).duduk], [0, 0, false, false, false]);
  assert.ok(k(T.duduk - 0.01).tutup > 0.98, 'tutup terbuka sebelum duduk'); assert.equal(k(T.duduk).wd, 0);
  assert.equal(k(2.0).wd, 1); assert.equal(k(2.0).hp, false); assert.equal(k(2.5).hp, true); assert.equal(k(2.9).layar, false); assert.equal(k(3.2).layar, true);
  assert.equal(k(5).angkat, 1); assert.equal(k(5).muka, 'senyum'); assert.equal(k(7.5).muka, 'ketawa'); assert.equal(k(3.2).muka, 'netral');
  assert.equal(k(9.2).hp, false, 'HP sudah disimpan sebelum berdiri'); assert.equal(k(T.berdiri - 0.01).wd, 1); assert.equal(k(T.berdiri + T.berdiriL).wd, 0);
  assert.ok(k(T.tutup).tutup === 1 && k(T.tutup + T.tutupL).tutup === 0, 'tutup menutup sesudah berdiri'); assert.ok(T.tutup >= T.berdiri + 0.4);
  assert.ok(T.siram > T.berdiri + T.berdiriL - 0.05 && T.lega > T.siram + 0.5 && T.lega < K.KL.DUR - 0.5, 'siram sesudah berdiri, Lega sesudah siram');
  assert.equal(k(11.5).siar, false); assert.equal(k(10.9).siar, true);
  /* mulus: tak ada lompatan antar-langkah 1/60 dtk */
  let p = k(0), maks = { wd: 0, tutup: 0, angkat: 0, raih: 0, gulir: 0, jempol: 0 };
  for (let t = 1 / 60; t <= 12; t += 1 / 60) { const q = k(t); for (const n in maks) maks[n] = Math.max(maks[n], Math.abs(q[n] - p[n])); p = q; }
  assert.ok(maks.wd < 0.04 && maks.tutup < 0.06 && maks.angkat < 0.045 && maks.raih < 0.07 && maks.gulir < 0.12 && maks.jempol < 0.17, JSON.stringify(maks));
  assert.ok(k(6.8).gulir >= 3 && k(8.45).gulir > k(8.0).gulir, 'linimasa bergulir');
  for (let t = 0; t <= 12; t += 0.05) { const q = k(t); assert.equal(q.hp && !(q.wd === 1), false, 'HP hanya terlihat saat duduk penuh t=' + t.toFixed(2)); assert.equal(q.layar && !q.hp, false); }
});
test('kamera adegan: fungsi murni waktu, bergerak terus, tanpa lompatan, di dalam kamar mandi (potret + lanskap)', () => {
  const L = { x: 7.6, az: -2.9 }, X = 5, B = { x0: X + 0.3, x1: X + 4 - 0.3, z0: -3.5 + 0.3, z1: -0.35 - 0.3 };
  for (const pot of [true, false]) { let p = null, d0 = null;
    for (let t = 0; t <= 12.0001; t += 1 / 30) { const c = K.klKameraHitung(t, pot, L, {});
      assert.ok(c.px > B.x0 && c.px < B.x1 && c.pz > B.z0 && c.pz < B.z1 && c.py > 0.6 && c.py < 2.5, 'kamera keluar kamar mandi t=' + t.toFixed(2) + ' ' + JSON.stringify(c));
      if (p) { const d = Math.hypot(c.px - p.px, c.py - p.py, c.pz - p.pz); assert.ok(d > 0.0002, 'kamera beku t=' + t.toFixed(2)); assert.ok(d < 0.03, 'lompatan t=' + t.toFixed(2)); if (d0 !== null) assert.ok(Math.abs(d - d0) < 0.002, 'getar t=' + t.toFixed(2)); d0 = d; }
      p = c; } }
});
test('hanya pemilik kamar, tingkat >= 2; tidak bisa saat mandi / naik tingkat / mode tata', () => {
  assert.ok(BLOK.includes("if (KL.main || MS.mandi || UPG.anim || !msDiKamar() || !tkDiKamarSendiri() || !(UPG.tingkat >= 2) || !UPG.titik.klTutup) return false;"));
  assert.ok(BLOK.includes("if (!tkDiKamarSendiri()) { toastKosan(")); assert.ok(BLOK.includes("if (MS.mandi || UPG.anim || !msDiKamar() || (TK && TK.aktif)) return;"));
  assert.ok(BLOK.includes("if (UPG.tingkat >= 2 && UPG.titik.klTutup) { var L = klLetak(); D.push({ id: 'kloset'"));
  assert.ok(HTML.includes("if ((a === 'mandi' || a === 'kloset') && !(UPG.tingkat >= 2)) a = null; if (a && a !== 'mandi' && a !== 'kloset' && !(UPG.tingkat >= 3)) a = null;"));
});
test('kabel runtime terpasang tepat sekali; fungsi Mandi / Ruang santai hanya DIBUNGKUS (blok mandi tidak disunting)', () => {
  const sekali = (t) => assert.equal(HTML.split(t).length - 1, 1, t);
  sekali('klKlosetBangun(K, K.grup || tetap, B, PB, I, tx, vz);'); sekali('<div id="klSorak"'); sekali(':not(#upgSorak):not(#msSorak):not(#klSorak)'); sekali('if (MS.mandi || KL.main) mag = 0;');
  sekali('|| KL.main || KL.kamUji) msKamera(dt);'); sekali('P.wD = KBR.damp(P.wD, duduk ? 1 : 0, P.klLaju || 16, dt);'); sekali('/* ==== KLOSET-START ==== */'); sekali('/* ==== KLOSET-END ==== */');
  assert.ok(HTML.indexOf('/* ==== KLOSET-START ==== */') > HTML.indexOf('/* ==== MANDI-SANTAI-END ==== */'));
  for (const f of ['msTitikDaftar', 'msKetuk', 'msGenggamPrim', 'msPropLepas', 'msPasangPos', 'msSebelumRig', 'msSesudahRig', 'msKamera', 'msPoseTerap']) { assert.ok(BLOK.includes(f + ' = function ('), 'pembungkus ' + f); assert.ok(MANDI.includes('function ' + f + '('), 'asli ' + f); }
  assert.equal(/\bKL\b|\bkl[A-Z]/.test(MANDI), false, 'blok mandi tidak menyebut kloset');
  assert.equal(HTML.includes('geoEmpuk(0.38, 0.3, 0.52, 0.09), tx, 0.3, vz + 0.4'), false, 'mangkuk kotak lama sudah diganti');
});
test('titik kait klSelesai() ada, dipanggil sekali per pemakaian (tuntas maupun dilewati), tanpa sistem status baru', () => {
  assert.ok(BLOK.includes('function klSelesai() {')); assert.equal((BLOK.match(/klSelesai\(\)/g) || []).length, 3, 'definisi + 1 pemanggilan + 1 sebutan di komentar');
  assert.ok(BLOK.includes('KL.selesaiN++; klSelesai(); }'));
  for (const t of ['fetch(', 'apiPost', 'apiGet', 'localStorage', 'dompet', 'XMLHttpRequest', 'innerHTML', 'segarSampai']) assert.equal(BLOK.includes(t), false, t);
  const api = fs.readdirSync(path.join(AKAR, 'api'), { recursive: true }).filter((f) => f.endsWith('.js') && !f.includes('_lib')); assert.equal(api.length, 11, 'fungsi Vercel harus tetap 11');
});
test('layar HP menyala = MeshBasicMaterial; selaput ukur tidak tergambar; tak ada bahan transparan di blok', () => {
  assert.match(BLOK, /nyala: new THREE\.MeshBasicMaterial\(\{ map: tx \}\)/); assert.match(BLOK, /KL\.bahanSelaput = new THREE\.MeshBasicMaterial\(\{ colorWrite: false, depthWrite: false \}\)/);
  assert.equal(/transparent\s*:/.test(BLOK), false);
});
test('tulisan "Lega!" bergaya sama dengan "Segar!"', () => {
  assert.ok(HTML.includes('<div id="klSorak" role="status" aria-live="polite"><i></i><i></i><i></i><i></i><span>Selesai</span><b>Lega!</b></div>'));
  const gaya = (id) => HTML.split('\n').filter((b) => b.startsWith('  ') && b.includes('#' + id) && !b.includes('upg-bioskop') && !b.includes('/*')).map((b) => b.split('#' + id).join('#X')).join('\n');
  assert.ok(gaya('klSorak').length > 600); assert.equal(gaya('klSorak'), gaya('msSorak'));
});
test('model kloset: semua permukaan menghadap keluar (0 segitiga terbalik), dudukan 41,5 cm, menempel panel, tidak menembus lantai', () => {
  /* jalankan klKisiGeo + klKlosetBangun dengan THREE tiruan kecil: kumpulkan segitiga dunia, bandingkan normal geometri vs arah keluar dari sumbu badan */
  const tiga = [];
  const THREE = { BufferGeometry: function () { this.attributes = {}; this.setAttribute = function (n, a) { this.attributes[n] = a; }; this.setIndex = function (i) { this.index = i; }; this.computeVertexNormals = function () { const n = this.attributes.position.array.length / 3; const z = new Float32Array(n * 3); this.attributes.normal = { getX: (i) => z[i * 3], getY: (i) => z[i * 3 + 1], getZ: (i) => z[i * 3 + 2], setXYZ: () => {} }; }; },
    Float32BufferAttribute: function (a, n) { this.array = a; this.n = n; }, CircleGeometry: function () { this.lingkar = true; }, CylinderGeometry: function () {}, MeshBasicMaterial: function () {}, Mesh: function (g) { this.geometry = g; this.position = { set: (x, y, z) => { this.pos = [x, y, z]; } }; this.rotation = {}; this.scale = { set: () => {} }; } };
  const Kp = { cat() {}, kotak() {}, tambah(m, g, x, y, z) { if (g && g.index) tiga.push({ g, o: [x, y, z], nama: 'gabung' }); } };
  const UPG = { titik: {} }, KLx = {}, induk = { add(m) { if (m.geometry && m.geometry.index) tiga.push({ g: m.geometry, o: m.pos, nama: 'tutup' }); } };
  new Function('THREE', 'UPG', 'KL', 'geoEmpuk', 'K', 'induk', fn('klKisiGeo') + fn('klKlosetBangun') + '\nklKlosetBangun(K, induk, { putih: 1 }, { kuningan: 2 }, { gelap: 3 }, 7.6, -3.5);')(THREE, UPG, KLx, () => ({}), Kp, induk);
  assert.equal(tiga.length, 4, 'mangkuk + cekungan + cincin + tutup');
  let total = 0, balik = 0, yMin = 9, yMaks = -9, zMin = 9;
  tiga.forEach((q, n) => { const P = q.g.attributes.position.array, I = q.g.index;
    /* pusat massa tiap bagian = acuan arah keluar; cekungan (bagian ke-2) menghadap ke DALAM */
    let cx = 0, cy = 0, cz = 0; for (let i = 0; i < P.length; i += 3) { cx += P[i]; cy += P[i + 1]; cz += P[i + 2]; } cx /= P.length / 3; cy /= P.length / 3; cz /= P.length / 3;
    for (let i = 0; i < P.length; i += 3) { yMin = Math.min(yMin, P[i + 1] + q.o[1]); yMaks = Math.max(yMaks, P[i + 1] + q.o[1]); zMin = Math.min(zMin, P[i + 2] + q.o[2]); }
    for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, luas = Math.hypot(nx, ny, nz); if (luas < 1e-10) continue;
      const mx = (P[a] + P[b] + P[c]) / 3 - cx, my = (P[a + 1] + P[b + 1] + P[c + 1]) / 3 - cy, mz = (P[a + 2] + P[b + 2] + P[c + 2]) / 3 - cz;
      let dot = (nx * mx + ny * my + nz * mz) / luas; if (n === 1) dot = -dot; /* cekungan */
      total++; if (n !== 2 && dot < -1e-4) balik++; } /* cincin dudukan (cincin berlubang) diperiksa terpisah di bawah */
  });
  assert.ok(total > 800, 'segitiga ' + total); assert.equal(balik, 0, 'segitiga terbalik ' + balik + ' / ' + total);
  /* cincin dudukan: sisi atas menghadap +y */
  { const q = tiga[2], P = q.g.attributes.position.array, I = q.g.index; let atas = 0, salah = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; if (Math.min(P[a + 1], P[b + 1], P[c + 1]) < 0.385 + 0.0299) continue; const ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vz = P[c + 2] - P[a + 2]; const ny = uz * vx - ux * vz; if (Math.abs(ny) < 1e-9) continue; atas++; if (ny < 0) salah++; } assert.ok(atas > 40, 'atas ' + atas); assert.equal(salah, 0, 'permukaan dudukan menghadap bawah'); }
  assert.ok(yMin > 0.08 && yMin < 0.12, 'kloset menggantung ' + yMin); assert.ok(Math.abs(yMaks - 0.441) < 0.003 || Math.abs(yMaks - 0.415) < 0.03, 'puncak ' + yMaks); assert.ok(zMin >= -3.5 + 0.02 && zMin < -3.3, 'menempel panel ' + zMin);
  assert.ok(UPG.titik.klTutup && UPG.titik.klSelaput);
  assert.match(BLOK, /zc: vz \+ 0\.36, ys: 0\.415,/);
});
test('berkas bunyi kl-* ada, kecil, dirujuk blok, masuk daftar deploy; bunyi = berkas (bukan sintesis live)', () => {
  const daftar = ['kl-gulir.mp3', 'kl-lega.mp3', 'kl-notif.mp3', 'kl-siram.mp3', 'kl-tutup.mp3']; let total = 0;
  for (const f of daftar) { const b = fs.statSync(path.join(AKAR, 'assets', 'suara', f)).size; assert.ok(b > 4000 && b < 160000, f + ' ' + b); total += b; assert.ok(BLOK.includes("'" + f + "'"), f); }
  assert.ok(total < 300000, 'total ' + total);
  assert.deepEqual(fs.readdirSync(path.join(AKAR, 'assets', 'suara')).filter((f) => /^kl-/.test(f)).sort(), daftar, 'tidak ada berkas kl-* liar');
  for (const d of ['deploy-produksi.txt', 'deploy-uji.txt']) { const p = path.join(AKAR, '..', d); if (!fs.existsSync(p)) continue; const L = fs.readFileSync(p, 'utf8').split('\n'); for (const f of daftar) assert.ok(L.includes('assets/suara/' + f), d + ' harus memuat ' + f); assert.ok(L.includes('assets/suara/ms-shower.mp3')); assert.equal(L.some((x) => /^tests\//.test(x)), false, 'berkas tes tidak ikut deploy'); }
  for (const t of ['createOscillator', 'createBufferSource', 'new AudioContext', 'OfflineAudioContext']) assert.equal(BLOK.includes(t), false, t);
});
test('sfx yang dipanggil = yang didefinisikan', () => {
  const dipanggil = new Set((BLOK.match(/msSuaraMain\('(kl[A-Za-z]+)'/g) || []).map((x) => x.slice(13, -1))); (BLOK.match(/sekali\('[a-z0-9]+', [^,]+, [^,]+, '(kl[A-Za-z]+)'/g) || []).forEach((x) => dipanggil.add(x.match(/'(kl[A-Za-z]+)'$/)[1]));
  const ada = new Set((BLOK.match(/MS_SUARA\.berkas\.(kl[A-Za-z]+) = /g) || []).map((x) => x.slice(16, -3)));
  assert.deepEqual([...dipanggil].sort(), [...ada].sort()); assert.equal(ada.size, 5);
});
test('nama pemilik tidak muncul di blok; tokoh tetap berpakaian (blok tidak menyentuh busana)', () => {
  assert.equal(/ryan/i.test(BLOK), false);
  for (const t of ['msSamar', 'msBusanaLepas', 'jemur', 'uKul', 'busanaSaya', 'rupaSaya']) assert.equal(BLOK.includes(t), false, t);
});
