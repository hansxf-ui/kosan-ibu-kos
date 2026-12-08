'use strict';
/* Tes Kamar Mandi Bersama (6 Des): anneks di dapur dengan 4 bilik (2 shower + 2 kloset). Fungsi murni: klaim bilik, bilik terisi / penuh, menang-kalah klaim bersamaan,
   batas waktu klaim, field multiplayer `kb`, titik + rute bilik, kamera bilik; kabel ke runtime; blok Kloset tidak diubah; perilaku kamar mandi dalam tidak berubah. Tanpa jaringan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AKAR = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(AKAR, 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const BLOK = antara(HTML, '/* ==== KMD-START', '/* ==== KMD-END ==== */');
const MURNI = antara(BLOK, '/* ==== KMD-PURE-START ==== */', '/* ==== KMD-PURE-END ==== */');
const K = new Function(BLOK.match(/var KMD_Q = \{[^\n]*\n/)[0] + BLOK.match(/var KMD_BILIK = \[[^\n]*\n/)[0] + MURNI + '\nreturn { KMD_Q, KMD_BILIK, kmdKlaimSah, kmdTerisi, kmdPesan, kmdKalah, kmdKbDikenal, kmdTitik, kmdDiBilik, kmdKamMandi, kmdKamKloset };')();
const F = new Function(antara(HTML, '/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara(HTML, '/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */') + '\nreturn { mpValidasiPos };')();
const dasar = () => ({ id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'dapur', x: 7, z: -2, rot: 0.5, gerak: 0, ts: 1, pose: 'stand' });
const sah = (t) => F.mpValidasiPos(Object.assign(dasar(), t), 'pdiri');
const T0 = 1e12;

test('bentuk yang disetujui: 4 bilik (2 shower + 2 kloset) di dinding utara, ruang 6,6 x 5,4 m, pintu di dinding timur dapur', () => {
  assert.deepEqual(K.KMD_BILIK.map((b) => b.j), ['shower', 'shower', 'kloset', 'kloset']);
  assert.equal(K.KMD_Q.W, 6.6); assert.equal(K.KMD_Q.D, 5.4); assert.equal(K.KMD_Q.X, 4.5);
  assert.ok(K.KMD_Q.p1 - K.KMD_Q.p0 >= 0.95, 'lebar bukaan pintu');
});
test('field kb: 0..3 diteruskan, selain itu null tanpa menolak pesan', () => {
  for (const v of [0, 1, 2, 3]) assert.equal(sah({ kb: v }).kb, v);
  for (const v of [4, -1, 1.5, '1', null, undefined, {}, [], true, '__proto__', NaN]) { const m = sah({ kb: v }); assert.ok(m); assert.equal(m.kb, null); }
  assert.equal(sah({}).kb, null);
  for (const v of [0, 1, 2, 3]) assert.equal(K.kmdKbDikenal(v), v); assert.equal(K.kmdKbDikenal('2'), null);
});
test('bilik kosong -> boleh masuk; terisi -> "dipakai"; semua sejenis terisi -> "penuh"', () => {
  assert.equal(K.kmdPesan([], 0, T0), null);
  const satu = [{ id: 'a', n: 0, sejak: T0 }];
  assert.equal(K.kmdPesan(satu, 0, T0 + 1000), 'dipakai'); assert.equal(K.kmdPesan(satu, 1, T0 + 1000), null); assert.equal(K.kmdPesan(satu, 2, T0 + 1000), null);
  const dua = satu.concat([{ id: 'b', n: 1, sejak: T0 }]);
  assert.equal(K.kmdPesan(dua, 0, T0 + 1000), 'penuh'); assert.equal(K.kmdPesan(dua, 1, T0 + 1000), 'penuh'); assert.equal(K.kmdPesan(dua, 2, T0 + 1000), null, 'kloset tidak ikut penuh');
  const kl = [{ id: 'a', n: 2, sejak: T0 }, { id: 'b', n: 3, sejak: T0 }];
  assert.equal(K.kmdPesan(kl, 3, T0 + 1), 'penuh'); assert.equal(K.kmdPesan(kl, 0, T0 + 1), null);
  assert.equal(K.kmdPesan([], 9, T0), 'dipakai', 'nomor bilik asing tidak pernah boleh masuk');
});
test('klaim lepas sendiri sesudah batas waktu (bilik tak pernah terkunci)', () => {
  const k = [{ id: 'a', n: 0, sejak: T0 }];
  assert.equal(K.kmdTerisi(k, 0, T0 + K.KMD_Q.BATAS_MS), 'a'); assert.equal(K.kmdTerisi(k, 0, T0 + K.KMD_Q.BATAS_MS + 1), null);
  assert.equal(K.kmdPesan(k, 0, T0 + K.KMD_Q.BATAS_MS + 1), null);
  assert.ok(K.KMD_Q.BATAS_MS >= 30000 && K.KMD_Q.BATAS_MS <= 90000); assert.ok(K.KMD_Q.SESI_MS <= K.KMD_Q.BATAS_MS, 'pengawas sesi tidak lebih lama dari batas klaim');
  for (const jelek of [null, {}, { n: 0 }, { n: 5, sejak: T0 }, { n: 0, sejak: 'x' }, { n: 0, sejak: T0 + 99999 }]) assert.equal(K.kmdKlaimSah(jelek, T0), false);
});
test('dua pemain mengetuk bilik yang sama: id lebih kecil masuk, yang lain mundur; tepat satu pemenang', () => {
  const k = [{ id: 'pa', n: 2, sejak: T0 }, { id: 'pb', n: 2, sejak: T0 }];
  assert.equal(K.kmdTerisi(k, 2, T0), 'pa');
  assert.equal(K.kmdKalah('pb', [k[0]], 2, T0), true); assert.equal(K.kmdKalah('pa', [k[1]], 2, T0), false);
  assert.equal(K.kmdKalah('pa', [], 2, T0), false); assert.equal(K.kmdKalah('pb', [{ id: 'pa', n: 3, sejak: T0 }], 2, T0), false, 'klaim bilik lain tidak mengalahkan');
});
test('titik bilik: di dalam bilik, rute masuk lewat pintu, keluar berakhir di lorong', () => {
  const Q = K.KMD_Q, F = Q.cz + Q.zd, N = Q.cz - Q.D / 2;
  for (let n = 0; n < 4; n++) { const T = K.kmdTitik(n);
    assert.ok(T.tunggu[1] > F + 0.5, 'titik tunggu di lorong'); assert.equal(K.kmdDiBilik(T.tunggu[0], T.tunggu[1]), -1);
    const akhir = T.masuk[T.masuk.length - 1]; assert.equal(K.kmdDiBilik(akhir[0], akhir[1]), n, 'titik adegan di dalam biliknya sendiri');
    for (const p of T.masuk) { assert.ok(Math.abs(p[0] - T.C) < 0.62, 'rute tidak menembus sekat'); assert.ok(p[1] > N + 0.4 && p[1] < F, 'rute di dalam bilik'); }
    assert.ok(Math.abs(T.masuk[0][0] - T.C) < 0.3, 'masuk lewat bukaan pintu (lebar 0,8)');
    const k = T.keluar[T.keluar.length - 1]; assert.deepEqual(k, T.tunggu);
    if (T.j === 'shower') { assert.ok(Math.abs(T.sh.x - T.C) < 0.5, 'titik mandi di dalam bilik, berjarak dari sekat'); assert.ok(T.sh.z < Q.cz - 1.6 - 0.3 && T.sh.z > N + 0.3, 'titik mandi di zona basah, di belakang kaca'); }
    else { assert.ok(Math.abs(T.kl.vz - N) < 0.05, 'kloset menempel dinding utara'); assert.equal(T.kl.x, T.C); assert.ok(T.kl.az > N + 0.4 && T.kl.az < F - 0.5); }
  }
  assert.equal(K.kmdDiBilik(7.8, 1), -1); assert.equal(K.kmdDiBilik(0, -2), -1, 'dapur bukan bilik');
});
test('kamera bilik: selalu di lorong (selatan muka bilik), di dalam ruang, tidak pernah diam, bidikan di bilik', () => {
  const Q = K.KMD_Q, F = Q.cz + Q.zd, S = Q.cz + Q.D / 2;
  for (const pot of [true, false]) for (let n = 0; n < 4; n++) { const T = K.kmdTitik(n); let dulu = null;
    for (let t = 0; t <= 20; t += 0.1) {
      let p;
      if (T.j === 'shower') { const u = t / 20, ue = u * u * (3 - 2 * u) * 0.35 + u * 0.65, k = K.kmdKamMandi(t, pot, ue, T.sh, 1); p = [k.sx, k.sy, k.sz, k.tx, k.tz]; }
      else { if (t > 12) break; const h = K.kmdKamKloset(t, pot, T.kl, {}, 12); p = [h.px, h.py, h.pz, h.lx, h.lz]; }
      assert.ok(p[2] > F + 0.25, 'kamera di lorong t=' + t + ' z=' + p[2]); assert.ok(p[2] < S + 0.9, 'kamera tidak jauh di luar dinding selatan');
      assert.ok(p[0] > Q.X + 0.2 && p[0] < Q.X + Q.W - 0.2, 'kamera di dalam lebar ruang'); assert.ok(p[1] > 0.9 && p[1] < Q.H - 0.3, 'tinggi kamera wajar ' + p[1]);
      assert.ok(Math.abs(p[0] - T.C) < 0.62, 'kamera hampir frontal: garis pandang tidak memotong sekat (x ' + (p[0] - T.C) + ')');
      assert.equal(K.kmdDiBilik(p[3], p[4]), n, 'bidikan di bilik sendiri');
      if (dulu) assert.ok(Math.hypot(p[0] - dulu[0], p[1] - dulu[1], p[2] - dulu[2]) > 1e-5, 'kamera terus bergerak t=' + t);
      dulu = p;
    } }
});
test('kabel ke runtime: tick, gerak, ketuk, jalan otomatis, bangun malas, petunjuk sekali', () => {
  assert.ok(HTML.includes("if (myRealm === 'dapur') kmdTick(dt);"));
  assert.ok(HTML.includes('var ckm = kmdGerak(nx, nz, avatarPos.x + dir.x * move * dt, avatarPos.z + dir.z * move * dt);'));
  assert.ok(HTML.includes("if (ud.interact === 'kmdBilik') { kmdKetuk(ud.bilik); return; }"));
  assert.ok(HTML.includes('if (KMD && KMD.sesi) jIn = kmdJalanMasukan(jIn, dt);'));
  assert.ok(BLOK.includes("toastKosan('Kamar mandi ada di pintu kanan')")); assert.ok(BLOK.includes("localStorage.getItem('kosan-kmd-petunjuk')"));
  assert.ok(BLOK.includes('if (!ktaIsResident()) return;'), 'tamu tidak bisa memakai bilik');
  assert.ok(!/id="kmd/.test(HTML), 'tanpa tombol HUD baru');
  assert.ok(!BLOK.includes('new THREE.Scene'), 'tanpa scene baru'); assert.ok(!/myRealm = /.test(BLOK), 'tanpa alam baru');
});
test('privasi: pemakai bilik tidak menyiarkan adegan; penerima tidak pernah memakai aksi / mt dari pemakai bilik dan tidak menggambar tokohnya di dalam bilik', () => {
  assert.ok(BLOK.includes('o.kb = KMD.sesi.n; delete o.aksi; delete o.mt;'));
  assert.ok(HTML.includes('if (kbBaru != null) { entri.aksi = null; entri.mt = null; }'));
  assert.ok(BLOK.includes('mpTerapkanRender = function () { var r = kmdAsli.render(); kmdSembunyiRemote(); return r; };'));
  assert.ok(HTML.includes("var kbBaru = (m.realm === 'dapur' && m.kb != null) ? m.kb : null;"), 'kb hanya berlaku di alam dapur');
});
test('blok Kloset tidak diubah (tambalan sensor bisa dipasang di atasnya); blok Mandi hanya mendapat titik umum', () => {
  const DASAR = path.join(AKAR, '..', '..', '..', 'kloset', 'suite', 'index.html');
  if (!fs.existsSync(DASAR)) return;
  const D = fs.readFileSync(DASAR, 'utf8'), kl = (s) => antara(s, '/* ==== KLOSET-START ==== */', '/* ==== KLOSET-END ==== */');
  if (!process.env.KMD_SENSOR) assert.equal(kl(HTML), kl(D), 'blok Kloset sama persis dengan rakitan kloset');
  const mandi = (s) => antara(s, '/* ==== MANDI-SANTAI-START', '/* ==== MANDI-SANTAI-END ==== */').split('\n');
  const a = mandi(D), b = mandi(HTML), beda = b.filter((l) => !a.includes(l));
  assert.ok(beda.length <= 9, 'baris blok Mandi yang berubah: ' + beda.length);
  for (const l of beda) assert.ok(/MS\.ktx|msInduk\(\)|induk/.test(l), 'perubahan blok Mandi hanya titik umum: ' + l.slice(0, 80));
});
test('kamar mandi dalam tidak berubah bila tak ada konteks bilik: MS.ktx hanya hidup di dalam kmdDalamKtx', () => {
  assert.ok(BLOK.includes('finally { UPG.titik = s0; UPG.tingkat = s1; MS.pintuS = s2; MS.ktx = null; }'));
  assert.equal((HTML.match(/MS\.ktx = /g) || []).length, 2, 'MS.ktx hanya disetel di kmdDalamKtx');
  assert.ok(BLOK.includes('function msInduk() { return MS.ktx ? MS.ktx.induk : roomScene; }'));
});
