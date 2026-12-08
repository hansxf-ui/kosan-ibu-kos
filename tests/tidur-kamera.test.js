'use strict';
/* Tes kamera tidur untuk kasur yang diputar lewat Tata Kamar (putaran 3, 8 Des): langkah yaw, calon arah, batas dinding + kabel ke runtime. Tanpa jaringan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const P = new Function(antara(HTML, '/* ==== TIDUR-KAM-PURE-START ==== */', '/* ==== TIDUR-KAM-PURE-END ==== */') + '\nreturn { tdKamSelisih, tdKamLangkah, tdKamCalon, tdKamDiDalam };')();

test('yaw berputar lewat jalan terpendek, tanpa loncatan, dan sampai', () => {
  for (const [a, b] of [[0, Math.PI / 2], [0, -Math.PI / 2], [0, Math.PI], [0.7, -2.4], [3.0, -3.0]]) {
    let y = a, n = 0, maks = 0;
    for (; n < 600; n++) { const z = P.tdKamLangkah(y, b, 1 / 60); if (z == null) break; maks = Math.max(maks, Math.abs(z - y)); y = z; }
    assert.ok(n < 600, 'sampai'); assert.ok(maks <= Math.PI * 3.2 / 60 + 1e-9, 'langkah per bingkai kecil ' + maks); assert.ok(n <= 60 * 2.2, 'selesai < 2,2 dtk (tidak merayap): ' + n);
    assert.ok(Math.abs(P.tdKamSelisih(y, b)) < 0.004); assert.ok(Math.abs(y - a) <= Math.PI + 1e-9, 'jalan terpendek');
  }
  assert.equal(P.tdKamLangkah(1.234, 1.234, 0.016), null);
});
test('calon arah: kaki ranjang dulu, lalu serong ke sisi tengah kamar', () => {
  const c = P.tdKamCalon(Math.PI / 2, 1); assert.equal(c[0], Math.PI / 2); assert.equal(c.length, 7); assert.ok(c[1] > c[0] && c[2] < c[0]);
  const d = P.tdKamCalon(Math.PI / 2, -1); assert.ok(d[1] < d[0] && d[2] > d[0]);
});
test('kamera dari arah kaki ranjang selalu di dalam kamar untuk kasur di keempat dinding (tingkat 0 dan 3)', () => {
  for (const X of [4, 5, 5.5]) {
    assert.ok(P.tdKamDiDalam(-3.25, -1.17, 0, 0.35, 2.8, X)); /* utara (bawaan) */
    assert.ok(P.tdKamDiDalam(2.5, 1.17, Math.PI, 0.35, 2.8, X)); /* selatan */
    assert.ok(P.tdKamDiDalam(X - 2.33, -2, -Math.PI / 2, 0.35, 2.8, X)); /* timur */
    assert.ok(P.tdKamDiDalam(-X + 2.33, 1, Math.PI / 2, 0.35, 2.8, X)); /* barat */
  }
  assert.equal(P.tdKamDiDalam(2.5, 1.17, 0, 0.35, 2.8, 4), false); /* yaw lama pada kasur dinding selatan: kamera menembus dinding selatan */
});
test('kabel: kasur searah bawaan tidak menyentuh kamera; mulai, pulang, selesai, tick terpasang', () => {
  assert.ok(HTML.includes("if (Math.abs(y0) < 1e-4) return; /* kasur searah bawaan: kamera tidur lama persis, tidak disentuh */"));
  assert.ok(HTML.includes('tdKamMulai(F); /* putaran 3 */')); assert.ok(HTML.includes('tdKamTick(dt); /* putaran 3 */'));
  assert.ok(HTML.includes('tdSelesai(alami);')); assert.ok(HTML.includes('D.st <= 1.6) tdKamPulang();'));
  const blok = antara(HTML, 'function tdKamMulai(F)', 'function tdKamTick(dt)');
  assert.ok(!/camPitch\s*=[^=]/.test(blok) && !/camDist\s*=[^=]/.test(blok) && !/camTarget\.(set|copy|x|y|z)\s*[=(]/.test(blok), 'hanya yaw yang diubah');
  assert.ok(HTML.includes("if (K.ox || K.oz) {"), 'geser sasaran hanya saat serong'); assert.ok(HTML.includes("ox: i > 1 ? ox : 0") && HTML.includes("ox = i ? Math.sin(C[i]) - F.Fv.x : 0"), 'arah kaki ranjang (calon pertama) tanpa geser sasaran');
});
