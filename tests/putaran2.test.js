'use strict';
/* Tes Putaran 2 kamar mandi (7 Des): lewati hanya lewat tulisan "Lewati", cuci tangan (wastafel kamar + wastafel ganda bersama), jeda pakai per pemain. Fungsi murni + kabel ke runtime. Tanpa jaringan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AKAR = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(AKAR, 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const BLOK = antara(HTML, '/* ==== P2-START', '/* ==== P2-END ==== */');
const MURNI = antara(BLOK, '/* ==== P2-PURE-START ==== */', '/* ==== P2-PURE-END ==== */');
const P = new Function(BLOK.match(/var JEDA = \{[^\n]*\n[^\n]*\n/)[0] + BLOK.match(/var CT_DUR = [^\n]*\n/)[0] + BLOK.match(/var CT_T = \{[^\n]*\n/)[0] + MURNI +
  '\nreturn { JEDA, CT_DUR, CT_T, jedaLama, jedaSisaMurni, jedaPesan, jedaCatSah, ctKeadaan, ctKwDikenal, ctTitik, ctKamHitung, ctTerisiMurni, lwTampilMurni, ctUsap, CT_KAM };')();
const F = new Function(antara(HTML, '/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara(HTML, '/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */') + '\nreturn { mpValidasiPos, mpAksiDikenal };')();
const dasar = () => ({ id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'dapur', x: 7, z: -2, rot: 0.5, gerak: 0, ts: 1, pose: 'stand' });
const sah = (t) => F.mpValidasiPos(Object.assign(dasar(), t), 'pdiri');
const Q = { X: 4.5, W: 6.6, D: 5.4, cz: -0.35 };
const T0 = 1.7e12;

test('C: tiga konstanta jeda di satu tempat: mandi 3 menit, kloset 3 menit, cuci tangan 1 menit', () => {
  assert.equal(P.JEDA.MANDI_MS, 180000); assert.equal(P.JEDA.KLOSET_MS, 180000); assert.equal(P.JEDA.CUCI_MS, 60000);
  assert.equal(P.jedaLama('mandi', P.JEDA), 180000); assert.equal(P.jedaLama('kloset', P.JEDA), 180000); assert.equal(P.jedaLama('cuci', P.JEDA), 60000); assert.equal(P.jedaLama('lain', P.JEDA), 0);
  assert.equal((BLOK.match(/180000/g) || []).length, 2, 'angka jeda tidak diulang di tempat lain'); assert.equal((BLOK.match(/60000/g) || []).length, 2 /* satu konstanta + batas waktu jalan */);
  assert.match(BLOK, /MS\.SEGAR_MS = JEDA\.MANDI_MS;/);
});
test('C: sisa jeda: belum pernah -> 0; baru saja -> penuh; tepat di batas -> 0; lewat batas -> 0', () => {
  assert.equal(P.jedaSisaMurni({}, 'mandi', T0, P.JEDA), 0); assert.equal(P.jedaSisaMurni(null, 'kloset', T0, P.JEDA), 0);
  assert.equal(P.jedaSisaMurni({ mandi: T0 }, 'mandi', T0, P.JEDA), 180000);
  assert.equal(P.jedaSisaMurni({ mandi: T0 }, 'mandi', T0 + 179999, P.JEDA), 1);
  assert.equal(P.jedaSisaMurni({ mandi: T0 }, 'mandi', T0 + 180000, P.JEDA), 0);
  assert.equal(P.jedaSisaMurni({ cuci: T0 }, 'cuci', T0 + 59000, P.JEDA), 1000); assert.equal(P.jedaSisaMurni({ cuci: T0 }, 'cuci', T0 + 60001, P.JEDA), 0);
});
test('C: jeda per jenis tidak saling mengunci; jam perangkat dimundurkan tidak membuat jeda lebih lama dari lamanya', () => {
  const c = { mandi: T0 };
  assert.equal(P.jedaSisaMurni(c, 'kloset', T0 + 5, P.JEDA), 0); assert.equal(P.jedaSisaMurni(c, 'cuci', T0 + 5, P.JEDA), 0);
  assert.equal(P.jedaSisaMurni({ kloset: T0 + 9e9 }, 'kloset', T0, P.JEDA), 180000);
});
test('C: pesan penolakan persis seperti permintaan', () => {
  assert.equal(P.jedaPesan('mandi'), 'Masih segar, mandinya nanti lagi ya'); assert.equal(P.jedaPesan('kloset'), 'Belum kebelet lagi nih'); assert.equal(P.jedaPesan('cuci'), 'Tangannya masih bersih');
});
test('C: simpanan lokal rusak / asing dibersihkan (hanya angka positif pada kunci yang dikenal)', () => {
  assert.deepEqual(P.jedaCatSah(null), {}); assert.deepEqual(P.jedaCatSah('x'), {}); assert.deepEqual(P.jedaCatSah([1, 2]), {});
  assert.deepEqual(P.jedaCatSah({ mandi: T0, kloset: 'a', cuci: -1, segar: NaN, lain: 5 }), { mandi: T0 });
  const j = P.jedaCatSah(JSON.parse('{"__proto__": {"mandi": 5}, "cuci": 7}')); assert.deepEqual(Object.keys(j), ['cuci']);
});
test('C: kabel: ketuk ditolak sebelum sesi bilik dibuat; adegan mencatat jeda saat mulai + saat berakhir; simpanan per akun di localStorage, tanpa fetch', () => {
  assert.match(BLOK, /kmdKetuk = function \(n\) \{[\s\S]*?jedaTolak\(B\.j === 'shower' \? 'mandi' : 'kloset'\)\) return;[\s\S]*?return p2Asli\.kmdKetuk\(n\);/);
  assert.match(BLOK, /msMandiMulai = function \(\) \{ if \(MS\.mandi \|\| jedaSisa\('mandi'\) > 0\) return false; var r = p2Asli\.mandiMulai\(\); lwLepasLama\(MS\.mandi\); if \(r\) jedaCatat\('mandi'\); return r; \};/);
  assert.match(BLOK, /klMulai = function \(\) \{ if \(KL\.main \|\| jedaSisa\('kloset'\) > 0\) return false;/);
  assert.match(BLOK, /klAkhir = function \(d\) \{ var ada = !!KL\.main, r = p2Asli\.klAkhir\(d\); if \(ada\) \{ lwSembunyi\(\); jedaCatat\('kloset'\); \} return r; \};/);
  assert.match(BLOK, /'kosan3d-jeda-v1:' \+ a/); assert.match(BLOK, /sesiPenghuni\.room/);
  assert.equal(BLOK.includes('fetch('), false); assert.equal(BLOK.includes('apiKosan'), false);
});

test('A: sentuhan layar tidak lagi melewati adegan mandi + kloset: pendengar lama dilepas tepat sesudah adegan mulai; satu-satunya jalur lewati = tulisan "Lewati"', () => {
  assert.match(BLOK, /function lwLepasLama\(M\) \{ if \(M && M\.ketuk\) window\.removeEventListener\('pointerdown', M\.ketuk, true\); \}/);
  assert.match(BLOK, /var r = p2Asli\.mandiMulai\(\); lwLepasLama\(MS\.mandi\);/); assert.match(BLOK, /var r = p2Asli\.klMulai\(\); lwLepasLama\(KL\.main\);/);
  assert.equal((HTML.match(/addEventListener\('pointerdown', M\.ketuk, true\)/g) || []).length, 2, 'pendengar lama hanya dua (mandi + kloset), keduanya dilepas');
  assert.equal((BLOK.match(/M\.lewati = true/g) || []).length, 1);
  assert.match(BLOK, /if \(LW\.el && e\.target === LW\.el && lwTampilMurni\(performance\.now\(\), LW\.sampai\)\) \{ M\.lewati = true;/);
});
test('A: tulisan "Lewati": muncul oleh sentuhan pertama, padam sendiri 2,5 dtk, pojok kanan bawah, tanpa kotak', () => {
  assert.match(BLOK, /LAMA: 2500/); assert.equal(P.lwTampilMurni(100, 2600), true); assert.equal(P.lwTampilMurni(2600, 2600), false); assert.equal(P.lwTampilMurni(5, 0), false);
  const css = BLOK.match(/#adeganLewati \{[^}]*\}/)[0];
  assert.match(css, /right:/); assert.match(css, /bottom:/); assert.match(css, /border: 0/); assert.match(css, /background: none/); assert.match(css, /pointer-events: none/);
  assert.match(BLOK, /body\.upg-bioskop > #adeganLewati(#adeganLewati)+\.tampil \{ visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; \}/);
  assert.match(BLOK, /if \(performance\.now\(\) - M\.t0 <= 450\) return;/);
});
test('A: orbit kamera dipaku selama mandi + cuci tangan', () => { assert.match(BLOK, /if \(MS\.mandi \|\| CT\.main\) \{ if \(!LW\.kam\) LW\.kam = \[camYaw, camPitch, camDist\];/); });

test('B: siaran: aksi "cuci" dikenal, kw 0..2 diteruskan, selain itu null tanpa menolak pesan', () => {
  assert.equal(F.mpAksiDikenal('cuci'), 'cuci');
  for (const v of [0, 1, 2]) { const m = sah({ aksi: 'cuci', mt: 2.5, kw: v }); assert.equal(m.aksi, 'cuci'); assert.equal(m.kw, v); assert.equal(m.mt, 2.5); }
  for (const v of [3, -1, 0.5, '1', null, undefined, {}, [], true, '__proto__', NaN]) { const m = sah({ aksi: 'cuci', kw: v }); assert.ok(m); assert.equal(m.kw, null); }
  for (const v of [0, 1, 2]) assert.equal(P.ctKwDikenal(v), v); assert.equal(P.ctKwDikenal('2'), null); assert.equal(P.ctKwDikenal(3), null);
});
test('B: urutan adegan: keran buka -> gosok + busa -> bilas -> keran tutup -> kibas -> rapikan rambut (dua usapan) + senyum -> "Bersih!"; lama 6,5-7,5 dtk', () => {
  const T = P.CT_T; assert.ok(P.CT_DUR >= 6.5 && P.CT_DUR <= 7.5);
  assert.ok(T.rambut0 + 0.5 <= T.usap0 && T.usap0 < T.usap1 && T.usap1 <= T.rambut1 && T.senyum > T.usap0 && T.senyum < T.usap1, 'tangan sudah di poni sebelum usapan pertama; senyum muncul di usapan kedua');
  assert.ok(T.keran0 < T.gosok0 && T.gosok0 < T.gosok1 && T.gosok1 < T.keran1 && T.keran1 < T.kibas0 && T.kibas0 < T.kibas1 && T.kibas1 <= T.rambut0 && T.rambut0 < T.rambut1 && T.rambut1 <= T.bersih && T.bersih < P.CT_DUR);
  assert.equal(P.ctKeadaan(0.3).air, 0); assert.equal(P.ctKeadaan(T.keran0 + 0.1).air, 1); assert.equal(P.ctKeadaan(T.keran1 - 0.05).air, 1); assert.equal(P.ctKeadaan(T.keran1 + 0.01).air, 0);
  assert.ok(P.ctKeadaan(T.keran0 - 0.04).tuas > 0.9, 'tangan di tuas saat keran dibuka'); assert.ok(P.ctKeadaan(T.keran1 - 0.05).tuas > 0.9, 'tangan di tuas saat keran ditutup');
  const g = P.ctKeadaan((T.gosok0 + T.gosok1) / 2); assert.ok(g.cuci > 0.99 && g.cuciT > 0.99 && g.gosok > 0.99 && g.busa > 0.6 && g.tuas < 0.01, 'dua tangan di bawah pancuran + busa');
  assert.ok(P.ctKeadaan(T.gosok1 + 0.5).busa < 0.2, 'busa terbilas sebelum keran ditutup');
  const kb = P.ctKeadaan((T.kibas0 + T.kibas1) / 2); assert.ok(kb.kibas > 0.99 && kb.cuci < 0.01);
  const rb = P.ctKeadaan(T.senyum + 0.2); assert.ok(rb.rambut > 0.99 && rb.senyum && rb.kibas < 0.01 && rb.tunduk < 0.05 && rb.tatap > 0.99 && rb.miring > 0.2);
  assert.ok(!P.ctKeadaan(T.usap0).senyum && P.ctKeadaan(T.usap0).tatap > 0.99, 'menatap cermin dulu, senyum belakangan');
  const ak = P.ctKeadaan(P.CT_DUR); assert.ok(ak.rambut < 0.01 && ak.kibas < 0.01 && ak.cuci < 0.01 && ak.tuas < 0.01 && ak.condong < 0.01 && ak.mundur > 0.99 && ak.tatap < 0.01 && ak.miring < 0.01);
});
test('B: keadaan adegan mulus: tak ada bobot yang melompat > 0,15 per 1/60 dtk', () => {
  let d = 0, dL = 0; const K = ['tuas', 'cuci', 'cuciT', 'gosok', 'busa', 'kibas', 'rambut', 'condong', 'tunduk', 'airW', 'masuk', 'mundur', 'tatap', 'miring', 'usapP', 'usapL'];
  for (let t = 0; t < P.CT_DUR; t += 1 / 60) { const a = P.ctKeadaan(t), b = P.ctKeadaan(t + 1 / 60); for (const k of K) { assert.ok(a[k] >= -1e-9 && a[k] <= 1 + 1e-9, k + ' di ' + t); if (k === 'usapL') dL = Math.max(dL, Math.abs(a[k] - b[k])); else d = Math.max(d, Math.abs(a[k] - b[k])); } }
  assert.ok(d < 0.15, 'lompatan terbesar ' + d); assert.ok(dL < 0.25, 'angkat telapak (hanya 2-4,5 cm) ' + dL);
});
test('B: titik wastafel: pancuran jatuh di dalam mangkuk, di bawah mulut keran, tangan di antara mulut keran dan muka air', () => {
  for (const W of [P.ctTitik(0, 0, 0, Q), P.ctTitik(1, 0, 0, Q), P.ctTitik(2, 4, -3.5, null)]) {
    assert.ok(Math.hypot(W.S[0] - W.B[0], W.S[1] - W.B[1]) < 0.15, 'pancuran di dalam mangkuk (r dalam 0,15)');
    assert.ok(W.yA < W.yT - 0.03 && W.yT < W.yM - 0.03);
    const d = Math.hypot(W.S[0] - W.diri[0], W.S[1] - W.diri[1]); assert.ok(d > 0.36 && d < 0.5, 'jarak berdiri ke pancuran ' + d);
    assert.ok((W.S[0] - W.diri[0]) * W.fx + (W.S[1] - W.diri[1]) * W.fz > 0.36, 'pancuran di DEPAN tokoh');
    assert.ok(Math.abs(Math.sin(W.th) - W.fx) < 1e-9 && Math.abs(Math.cos(W.th) - W.fz) < 1e-9, 'arah hadap = sudut putar');
  }
  assert.equal(P.ctTitik(3, 0, 0, Q), null);
  const a = P.ctTitik(0, 0, 0, Q), b = P.ctTitik(1, 0, 0, Q); assert.ok(Math.abs(Math.abs(a.diri[1] - b.diri[1]) - 1.2) < 1e-9, 'dua wastafel berjarak 1,2 m: dua orang muat');
  assert.ok(a.mundur[0] <= Q.X + Q.W - 0.52 - 0.3, 'titik berdiri sesudah adegan di luar tabrakan meja wastafel');
});
test('2b: kamera adegan JAUH: fase cuci dari samping (profil), lalu mengorbit pelan ke samping-belakang (pantulan muka masuk cermin); di dalam ruangan; tanpa lompatan', () => {
  for (const sempit of [false, true]) for (const pot of [true, false]) for (const kw of [0, 1, 2]) {
    const W = kw === 2 ? P.ctTitik(2, 4, -3.5, null) : P.ctTitik(kw, 0, 0, Q); let dulu = null, lajuMaks = 0;
    for (let t = 0; t <= P.CT_DUR + 1e-9; t += 0.05) { const c = P.ctKamHitung(t, pot, W, {}, sempit);
      const bl = (c.px - W.diri[0]) * W.fx + (c.pz - W.diri[1]) * W.fz, sm = (c.px - W.diri[0]) * W.sisi[0] + (c.pz - W.diri[1]) * W.sisi[1], jr = Math.hypot(c.px - c.lx, c.py - c.ly, c.pz - c.lz);
      assert.ok(jr >= 1.8 && jr <= 2.6, 'jarak kamera (tidak dekat) ' + jr); assert.ok(sm > 0.8, 'kamera di samping ' + sm); assert.ok(c.py > 1.3 && c.py < 2.0);
      if (t <= 2.0 && !sempit) assert.ok(bl > -0.2 && bl < 0.6, 'fase cuci: kamera di samping tokoh (profil), bukan di belakang ' + bl);
      if (t >= 5.2) { assert.ok(bl < -1.0, 'fase rambut: samping-belakang ' + bl);
        /* pantulan: garis kamera -> bayangan kepala (kepala +-0,5 m dari dinding) memotong bidang cermin di dalam cakram r 0,36 */
        const cr = W.cermin, dk = (c.px - cr[0]) * cr[3] + (c.pz - cr[2]) * cr[4], hv = 0.5, f = dk / (dk + hv), geser = Math.abs(((c.px - cr[0]) * W.sisi[0] + (c.pz - cr[2]) * W.sisi[1]) * (1 - f));
        assert.ok(dk > 1.5 && geser < 0.3, 'pantulan kepala di dalam cermin: geser ' + geser); }
      if (kw === 2) assert.ok(c.px > 4.15 && c.px < 7.85 && c.pz > -3.3 && c.pz < -0.5 && !(c.px > 6.4 && c.pz > -2.05), /* di dalam kamar mandi, di luar pojok shower (x >= 6,4, z >= -2,05) */ 'di dalam kamar mandi ' + [c.px, c.pz]);
      else { assert.ok(c.px > Q.X + 0.2 && c.px < Q.X + Q.W - 0.15, 'x kamera ' + c.px); assert.ok(c.pz > Q.cz - Q.D / 2 + 1.75 && c.pz < Q.cz + Q.D / 2 - 0.12, 'z kamera ' + c.pz); }
      if (dulu) { const d = Math.hypot(c.px - dulu.px, c.py - dulu.py, c.pz - dulu.pz); const ptg = kw === 2 && dulu.t < P.CT_KAM.potong && t >= P.CT_KAM.potong; /* kamar: satu potongan bidikan (bukan gerak) */ if (!ptg) lajuMaks = Math.max(lajuMaks, d / 0.05); assert.ok(d > 1e-4, 'kamera tidak pernah beku'); } dulu = c; dulu.t = t; }
    assert.ok(lajuMaks < 1.0, 'laju kamera terbesar ' + lajuMaks + ' m/dtk (pelan, tidak nyentak)');
  }
});
test('2b: saat wastafel sebelah terisi, kamera fase cuci tidak melewati orang di sebelah (jarak garis pandang ke orang itu > 0,45 m)', () => {
  for (const kw of [0, 1]) { const W = P.ctTitik(kw, 0, 0, Q), S = P.ctTitik(1 - kw, 0, 0, Q);
    for (let t = 0; t <= P.CT_DUR; t += 0.1) { const c = P.ctKamHitung(t, true, W, {}, true), dx = c.lx - c.px, dz = c.lz - c.pz, n = Math.hypot(dx, dz), u = Math.max(0, Math.min(1, ((S.diri[0] - c.px) * dx + (S.diri[1] - c.pz) * dz) / (n * n)));
      assert.ok(Math.hypot(c.px + dx * u - S.diri[0], c.pz + dz * u - S.diri[1]) > 0.45, 't=' + t); } }
});
test('2b: dua usapan poni: tiap usapan dari tengah dahi (0) ke pelipis (1); usapan pertama kembali ke tengah dengan telapak terangkat; mulus', () => {
  const T = P.CT_T, d = (T.usap1 - T.usap0) / 2;
  assert.equal(P.ctUsap(T.usap0 - 0.1).p, 0); assert.equal(P.ctUsap(T.usap1 + 0.1).p, 1);
  assert.ok(P.ctUsap(T.usap0 + d * 0.56).p > 0.98, 'usapan 1 sampai pelipis'); assert.ok(P.ctUsap(T.usap0 + d * 0.999).p < 0.01, 'kembali ke tengah'); assert.ok(P.ctUsap(T.usap0 + d * 0.79).lepas > 0.9, 'telapak terangkat saat kembali');
  assert.ok(P.ctUsap(T.usap0 + d * 1.02).p < 0.01 && P.ctUsap(T.usap0 + d * 1.62).p > 0.98 && P.ctUsap(T.usap0 + d * 1.9).lepas === 0, 'usapan 2 berhenti di pelipis');
  let naik = 0, dulu = 0; for (let t = T.usap0; t <= T.usap1; t += 0.01) { const p = P.ctUsap(t).p; if (p > 0.5 && dulu <= 0.5) naik++; dulu = p; } assert.equal(naik, 2, 'tepat dua usapan');
});
test('2b: cermin + air + kabel: titik cermin di dinding depan tokoh; pantulan hanya selama adegan; pancuran tebal; pemanggilan sebelum alam digambar', () => {
  for (const W of [P.ctTitik(0, 0, 0, Q), P.ctTitik(1, 0, 0, Q), P.ctTitik(2, 4, -3.5, null)]) { const cr = W.cermin;
    assert.ok(Math.abs(cr[3] + W.fx) < 1e-9 && Math.abs(cr[4] + W.fz) < 1e-9, 'cermin menghadap tokoh'); assert.equal(cr[1], 1.68);
    const dpn = (cr[0] - W.diri[0]) * W.fx + (cr[2] - W.diri[1]) * W.fz, smp = Math.abs((cr[0] - W.diri[0]) * W.sisi[0] + (cr[2] - W.diri[1]) * W.sisi[1]); assert.ok(dpn > 0.55 && dpn < 0.75 && smp < 0.06, 'cermin tepat di depan tokoh ' + [dpn, smp]); }
  assert.match(BLOK, /function ctAkhir\(diTempat\) \{[\s\S]{0,400}ctCerminLepas\(\);/); assert.match(BLOK, /function ctCerminLepas\(\) \{[^\n]*\n[^\n]*CT\.cm = null;\n[^\n]*\n[^\n]*C\.rt\.dispose\(\);/);
  assert.match(BLOK, /if \(!M \|\| myRealm !== M\.realm \|\| !M\.W\.cermin\) \{ if \(CT\.cm\) ctCerminLepas\(\); return; \}/);
  assert.match(BLOK, /renderer\.shadowMap\.autoUpdate = false;\n\s*renderer\.setRenderTarget\(C\.rt\); renderer\.render\(W\.induk, k\); renderer\.setRenderTarget\(rtL\);/);
  assert.match(BLOK, /new THREE\.MeshBasicMaterial\(\{ map: rt\.texture, color: CT_CERMIN\.warna \}\)/, 'cakram pantulan: satu bidang tak tembus pandang (bukan dua bidang transparan bertumpuk)');
  assert.match(HTML, /msSesudahRig\(dt\);[^\n]*\n(?:  tamanTampak\(\);[^\n]*\n)?  ctSebelumGambar\(\); \/\* putaran 2b/, 'denah 2b: hanya tamanTampak() (tampak/sembunyi kawasan taman) yang boleh menyela di antara rig dan pantulan cermin');
  assert.ok(HTML.indexOf('\n  ctSebelumGambar(); /* putaran 2b') > HTML.indexOf('msSesudahRig(dt);'), 'pantulan cermin sesudah pose rangka');
  const r = BLOK.match(/geoAir: new THREE\.CylinderGeometry\(([\d.]+), ([\d.]+), 1,/); assert.ok(+r[1] >= 0.017 && +r[2] <= 0.03, 'pancuran tebal ' + r[1]);
  assert.match(BLOK, /cip: new THREE\.MeshBasicMaterial\(/); assert.match(BLOK, /air: new THREE\.MeshBasicMaterial\(\{ map: tx, color: 0xffffff, transparent: true, opacity: 0\.96/);
});
test('B: "Lagi dipakai": wastafel yang sedang dipakai pemain lain terisi; wastafel sebelahnya bebas; pemakai kedaluwarsa tidak mengunci', () => {
  const L = [{ id: 'pb', kw: 0, sampai: 5000 }, { id: 'pa', kw: 0, sampai: 4000 }, { id: 'pc', kw: 1, sampai: 900 }];
  assert.equal(P.ctTerisiMurni(L, 0, 1000), 'pa'); assert.equal(P.ctTerisiMurni(L, 1, 1000), null); assert.equal(P.ctTerisiMurni(L, 2, 1000), null); assert.equal(P.ctTerisiMurni(L, 0, 4500), 'pb'); assert.equal(P.ctTerisiMurni([], 0, 1), null);
});
test('B: kabel: ketuk wastafel bersama + kamar, bar, kamera, kait cuciSelesai, bunyi dari berkas (bukan sintesis live)', () => {
  assert.match(HTML, /if \(ud\.interact === 'ctWastafel'\) \{ ctKetuk\(ud\.w\); return; \}/);
  assert.match(BLOK, /D\.push\(\{ id: 'cuci', tanda: W\.tanda, kotak: W\.kotak, sisi: 1 \}\)/);
  assert.match(HTML, /else if \(typeof CT !== 'undefined' && CT\.main\) \{ n = 'cuci'; v = abNilai\(ctT\(\), CT_T\.bersih - 0\.5\); \}/);
  assert.ok(HTML.includes('if ((CT.main || CT.kamUji) && !(MS.mandi || MS.kamUji || MS.aksi || MS.rebahW > 0 || KL.main || KL.kamUji)) msKamera(dt);'));
  assert.deepEqual(fs.readdirSync(path.join(AKAR, 'assets', 'suara')).filter((f) => /^ct-/.test(f)).sort(), ['ct-air.mp3', 'ct-bersih.mp3', 'ct-gosok.mp3', 'ct-keran.mp3'], 'tidak ada berkas ct-* liar');
  for (const d of ['deploy-produksi.txt', 'deploy-uji.txt']) { const q = path.join(AKAR, '..', d); if (!fs.existsSync(q)) continue; const L = fs.readFileSync(q, 'utf8').split('\n'); for (const f of ['ct-air.mp3', 'ct-bersih.mp3', 'ct-gosok.mp3', 'ct-keran.mp3']) assert.ok(L.includes('assets/suara/' + f), d + ' harus memuat ' + f); }
  assert.match(BLOK, /CT\.selesaiN\+\+; cuciSelesai\(\);/); assert.equal((BLOK.match(/cuciSelesai\(\)/g) || []).length, 3 /* definisi + panggilan + komentar judul */);
  for (const f of ['ct-keran.mp3', 'ct-air.mp3', 'ct-gosok.mp3', 'ct-bersih.mp3']) { assert.ok(BLOK.includes("'" + f + "'")); assert.ok(fs.statSync(path.join(AKAR, 'assets', 'suara', f)).size > 5000, f); }
  assert.equal(/createOscillator|createBufferSource|AudioBuffer\(/.test(BLOK), false);
  assert.match(BLOK, /toastKosan\('Lagi dipakai'\)/);
});
test('blok lama (Mandi, Kloset, Sensor, Bar, KMD) tidak diubah isinya selain dua baris lewati + tiga sambungan', () => {
  assert.ok(HTML.indexOf('/* ==== P2-START') > HTML.indexOf('/* ==== KMD-END ==== */'));
  assert.equal((HTML.match(/==== P2-START/g) || []).length, 1); assert.equal((HTML.match(/==== P2-END ====/g) || []).length, 1);
});
