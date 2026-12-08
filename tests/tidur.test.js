'use strict';
/* Tes Tidur di kasur yang hidup (8 Des): garis waktu masuk / bangun, jadwal balik sisi, sandi pesan, tepi selimut, kaki menapak, cermin pose + kabel ke runtime. Tanpa jaringan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const BLOK = antara(HTML, '/* ==== TIDUR-START ==== */', '/* ==== TIDUR-END ==== */');
const P = new Function('function msMulus(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }\n' + antara(BLOK, '/* ==== TIDUR-PURE-START ==== */', '/* ==== TIDUR-PURE-END ==== */') +
  '\nreturn { TD_T, TD_B, TD_BUKA, TD_SEL0, TD_BALIK, TD_N, tdAcak, tdLunak, tdTahapMasuk, tdTahapBangun, tdBangunDari, tdSisi, tdGeser, tdKwSusun, tdKwUrai, tdSelTepi, tdCermin, tdCampur, tdKakiLantai };')();
const F = new Function(antara(HTML, '/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara(HTML, '/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */') + '\nreturn { mpValidasiPos, mpAksiDikenal };')();
const dasar = () => ({ id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'room-10', x: -3.25, z: -1.17, rot: 0, gerak: 0, ts: 1, pose: 'sleep' });
const sah = (t) => F.mpValidasiPos(Object.assign(dasar(), t), 'pdiri');

test('masuk: tahap naik terus 0 -> 5 tanpa loncatan (tidak ada teleport pose), selesai di miring', () => {
  assert.equal(P.tdTahapMasuk(0), 0); assert.equal(P.tdTahapMasuk(-1), 0); assert.equal(P.tdTahapMasuk(P.TD_T[5]), 5); assert.equal(P.tdTahapMasuk(99), 5);
  let l = 0; for (let t = 0; t <= P.TD_T[5] + 0.2; t += 0.01) { const s = P.tdTahapMasuk(t); assert.ok(s >= l - 1e-9, 'naik di t=' + t); assert.ok(s - l < 0.035, 'tanpa loncatan di t=' + t + ' (' + (s - l) + ')'); l = s; }
  for (let i = 0; i <= 5; i++) assert.ok(Math.abs(P.tdTahapMasuk(P.TD_T[i]) - i) < 1e-9);
  assert.ok(P.TD_T[5] >= 4 && P.TD_T[5] <= 5.5, 'masuk 4-5,5 dtk');
});
test('bangun: tahap turun terus 5 -> 0 tanpa loncatan, meregang hanya saat duduk di kasur (tahap 3)', () => {
  let l = 5, rmaks = 0; for (let t = 0; t <= P.TD_B[6] + 0.2; t += 0.01) { const [s, r] = P.tdTahapBangun(t); assert.ok(s <= l + 1e-9); assert.ok(l - s < 0.035, 'tanpa loncatan di tb=' + t); l = s; assert.ok(r >= 0 && r <= 1); if (r > 0.02) assert.ok(s <= 3.35 && s >= 2.8, 'regang di luar duduk: s=' + s + ' tb=' + t); rmaks = Math.max(rmaks, r); }
  assert.equal(l, 0); assert.ok(rmaks > 0.98, 'regang penuh'); assert.equal(P.tdTahapBangun(0)[1], 0); assert.equal(P.tdTahapBangun(P.TD_B[6])[1], 0);
});
test('bangun di tengah masuk: waktu bangun dimulai dari tahap yang sama (tidak meloncat)', () => {
  for (const st of [5, 4.6, 4, 3.4, 2.5, 1.7, 1, 0.4, 0.05]) { const tb = P.tdBangunDari(st); assert.ok(Math.abs(P.tdTahapBangun(tb)[0] - st) < 0.002, 'st ' + st + ' -> ' + P.tdTahapBangun(tb)[0]); }
  assert.equal(P.tdBangunDari(5), 0); assert.ok(P.tdBangunDari(2.5) > P.TD_B[3] - 1e-6, 'bangun sebelum sempat rebah: tanpa meregang');
});
test('balik sisi: jarang (>= 17 dtk), halus (2,8 dtk lewat telentang), sama untuk benih yang sama, beda benih beda jadwal', () => {
  for (const benih of [0, 7, 33, 63]) for (const c of [1, -1]) {
    assert.equal(P.tdSisi(0, benih, c), c); assert.equal(P.tdSisi(16.9, benih, c), c);
    let l = c, balik = 0, tl = -99; for (let t = 0; t < 400; t += 0.05) { const q = P.tdSisi(t, benih, c); assert.ok(q >= -1 && q <= 1); assert.ok(Math.abs(q - l) < 0.06, 'halus di t=' + t); if (Math.abs(q) === 1 && Math.abs(l) !== 1) { balik++; assert.ok(t - tl > 17, 'jarak balik ' + (t - tl)); tl = t; } l = q; }
    assert.ok(balik >= 6 && balik <= 17, 'jumlah balik dalam 400 dtk: ' + balik);
    assert.equal(P.tdSisi(123.4, benih, c), P.tdSisi(123.4, benih, c)); }
  let beda = 0; for (let t = 20; t < 300; t += 1) if (P.tdSisi(t, 3, 1) !== P.tdSisi(t, 44, 1)) beda++; assert.ok(beda > 20);
  assert.equal(P.tdSisi(500, 5, 1, 1e9), 1, 'jeda tak hingga = tidak pernah balik');
});
test('geser kecil: nilai -1..1, berubah pelan', () => {
  let l = P.tdGeser(0, 9, 1); for (let t = 0; t < 120; t += 0.05) { const g = P.tdGeser(t, 9, 1); assert.ok(g >= -1 && g <= 1); assert.ok(Math.abs(g - l) < 0.12, 'pelan di t=' + t + ': ' + Math.abs(g - l)); l = g; }
});
test('sandi pesan: susun <-> urai; nilai tak sah -> null', () => {
  for (const vr of [0, 1, 2]) for (const benih of [0, 1, 31, 63]) { const u = P.tdKwUrai(P.tdKwSusun(vr, benih, false, 0)); assert.deepEqual([u.vr, u.benih, u.bangun], [vr, benih, false]); }
  for (const vr of [0, 1, 2]) for (const q of [-1, -0.75, -0.5, 0, 0.25, 1]) { const u = P.tdKwUrai(P.tdKwSusun(vr, 5, true, q)); assert.deepEqual([u.vr, u.bangun, u.q0], [vr, true, q]); }
  for (const v of [-1, 0.5, 192, 999, 1027, NaN, '3', null, undefined, {}, [], true, '__proto__']) assert.equal(P.tdKwUrai(v), null, String(v));
});
test('pesan posisi: tk + tt diterima bila sah, selain itu null dan pesan TETAP diterima; kw / mt lama tidak berubah', () => {
  let m = sah({ tk: 34, tt: 12.5 }); assert.equal(m.tk, 34); assert.equal(m.tt, 12.5); assert.equal(m.pose, 'sleep'); assert.equal(m.aksi, null);
  m = sah({ tk: 1005, tt: 86400 }); assert.equal(m.tk, 1005); assert.equal(m.tt, 86400);
  for (const v of [-1, 0.5, 1027, '3', null, undefined, {}, [], true, NaN, Infinity, '__proto__']) { m = sah({ tk: v, tt: v }); assert.ok(m); assert.equal(m.tk, null); if (v !== 0.5 && v !== 1027) assert.equal(m.tt, null); }
  m = sah({}); assert.equal(m.tk, null); assert.equal(m.tt, null);
  m = sah({ aksi: 'cuci', kw: 2, mt: 3 }); assert.equal(m.kw, 2); assert.equal(m.mt, 3); assert.equal(sah({ kw: 3 }).kw, null); assert.equal(sah({ mt: 25 }).mt, null);
  assert.equal(F.mpAksiDikenal('tidur'), null, 'tidur bukan aksi (klien lama tidak terganggu)');
});
test('tepi selimut: rata saat berdiri, terbuka sebelum duduk, ditarik sampai dada saat rebah; bangun = kebalikan (fungsi tahap yang sama)', () => {
  const fd = -1.55;
  assert.equal(P.tdSelTepi(0, fd), P.TD_SEL0); assert.equal(P.tdSelTepi(0.1, fd), P.TD_SEL0); assert.equal(P.tdSelTepi(0.8, fd), P.TD_BUKA); assert.equal(P.tdSelTepi(1, fd), P.TD_BUKA); assert.equal(P.tdSelTepi(3, fd), P.TD_BUKA);
  assert.equal(P.tdSelTepi(4, fd), fd); assert.equal(P.tdSelTepi(5, fd), fd);
  let l = P.tdSelTepi(0, fd); for (let s = 0; s <= 5; s += 0.01) { const f = P.tdSelTepi(s, fd); assert.ok(Math.abs(f - l) < 0.03, 'halus di tahap ' + s); l = f; }
  assert.ok(P.TD_BUKA > -0.83, 'tempat duduk (f -1,0, lebar pinggul) bebas selimut');
});
test('kaki menapak: telapak tepat di lantai untuk tinggi pinggul + jarak telapak yang terjangkau; di luar jangkauan dijepit (tanpa NaN)', () => {
  const Lt = 0.45, Ls = 0.53, o = [0, 0];
  for (const [h, d] of [[0.97, 0], [0.9, 0.1], [0.75, 0.3], [0.6, 0.44], [0.58, 0.2]]) { P.tdKakiLantai(h, d, Lt, Ls, o); const a = o[0], b = o[1], kx = Lt * Math.sin(a), ky = h - Lt * Math.cos(a), fx = kx + Ls * Math.sin(a - b), fy = ky - Ls * Math.cos(a - b);
    assert.ok(Math.abs(fx - d) < 0.004 && Math.abs(fy) < 0.004, 'h ' + h + ' d ' + d + ' -> ' + fx + ', ' + fy); assert.ok(b >= -1e-9); }
  P.tdKakiLantai(1.2, 0.5, Lt, Ls, o); assert.ok(isFinite(o[0]) && isFinite(o[1])); P.tdKakiLantai(0.01, 0, Lt, Ls, o); assert.ok(isFinite(o[0]) && isFinite(o[1]));
});
test('cermin pose miring: dua kali cermin = semula; lengan + kaki bertukar; guling berbalik', () => {
  const a = new Float32Array(P.TD_N); for (let i = 0; i < P.TD_N; i++) a[i] = i + 1;
  const b = P.tdCermin(a, new Float32Array(P.TD_N)), c = P.tdCermin(b, new Float32Array(P.TD_N)); assert.deepEqual(Array.from(c), Array.from(a));
  assert.equal(b[5], -a[5]); assert.equal(b[0], -a[0]); assert.equal(b[6], a[10]); assert.equal(b[20], a[23]); assert.equal(b[32], a[33]); assert.equal(b[1], a[1]); assert.equal(b[2], a[2]); assert.equal(b[4], a[4]);
  const m = P.tdCampur(a, b, 0.5, new Float32Array(P.TD_N)); assert.equal(m[5], 0); assert.equal(m[1], a[1]);
});
test('kabel: pemicu + bangun lama dibungkus (bukan diganti); rebahan Ruang santai, duduk, kamera tidak disentuh', () => {
  assert.match(BLOK, /var tdAsli = \{ tidur: tidurDiKasur, bangun: bangunDariKasur, pos: msPasangPos, sebelum: msSebelumRig, sesudah: msSesudahRig, pose: msPoseTerap \};/);
  assert.match(BLOK, /if \(!M\) return tdAsli\.bangun\(diam\);/, 'bangun dari duduk / bean bag / Ruang santai = jalur lama');
  assert.match(BLOK, /!\(e\.aksi && MS_AKSI\[e\.aksi\]\)/, 'pemain lain yang rebah di Ruang santai tidak dipose tidur');
  assert.match(BLOK, /if \(Z && Z\.jenis === 'tidur'\) \{ if \(P\.td\) tdPoseTerap\(P\); return; \} return tdAsli\.pose\(P, dt\);/);
  const LAMA = BLOK.slice(0, BLOK.indexOf('/* ---------- putaran 3 (8 Des)')); assert.ok(LAMA.length > 40000 && LAMA.length < BLOK.length); /* putaran 3: camYaw HANYA boleh ditulis di bagian kamera kasur-diputar */
  for (const k of ['camYaw', 'camPitch', 'camDist', 'camTarget', 'dudukDiKasur', 'POSE_SIT.', 'MS_REBAH']) { const B = k === 'camYaw' ? LAMA : BLOK; assert.ok(B.indexOf(k + ' =') < 0 && B.indexOf(k + '=') < 0, k + ' tidak ditulis'); }
  assert.equal((BLOK.match(/MeshBasicMaterial/g) || []).length, 1, '"z z z" = MeshBasicMaterial'); assert.ok(BLOK.indexOf('depthWrite: false') > 0);
  const luar = HTML.replace(BLOK, '');
  assert.match(luar, /function tidurDiKasur\(\) \{\n  if \(myRealm\.indexOf\('room-'\) !== 0\) return;\n  roomPose = 'sleep';/, 'fungsi lama utuh');
  assert.match(luar, /tk: \(typeof m\.tk === 'number'/); assert.match(luar, /entri\.tk = m\.tk;/);
});
