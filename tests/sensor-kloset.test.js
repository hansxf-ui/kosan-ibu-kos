'use strict';
/* Tes Sensor kloset (6 Des): ubin buram (tertutup buta, 7 Des) pinggang..lewat lutut + dudukan selama tokoh duduk di kloset. Bobot = fungsi murni waktu adegan (pemilik + tamu sama),
   aktif dari sebelum turun duduk sampai selesai berdiri, padam sebelum "Lega!"; satu bidang tak tembus pandang tanpa backdrop-filter / HUD;
   lengan + kepala + HP digambar sesudah sensor; tidak mengubah blok kloset / mandi. Tanpa jaringan. Jalankan: node --test tests/sensor-kloset.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const KLOSET = antara(HTML, '/* ==== KLOSET-START ==== */', '/* ==== KLOSET-END ==== */');
const BLOK = antara(HTML, '/* ==== SENSOR-KLOSET-START ==== */', '/* ==== SENSOR-KLOSET-END ==== */');
const fn = (nama) => { const i = BLOK.indexOf('function ' + nama + '('); assert.ok(i >= 0, nama); let d = 0, j = BLOK.indexOf('{', i); for (let k = j; k < BLOK.length; k++) { if (BLOK[k] === '{') d++; else if (BLOK[k] === '}') { d--; if (!d) return BLOK.slice(i, k + 1); } } throw new Error(nama); };
const K = new Function('var msMulus = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };\n' + KLOSET.match(/var KL = \{[^\n]*\n/)[0] + KLOSET.match(/var KL_T = \{[^\n]*\n/)[0] + fn('ksBobot') + '\nreturn { KL, KL_T, ksBobot };')();

test('blok sensor terpasang tepat satu kali, langsung sesudah blok kloset', () => {
  assert.equal(HTML.split('/* ==== SENSOR-KLOSET-START ==== */').length - 1, 1); assert.equal(HTML.split('/* ==== SENSOR-KLOSET-END ==== */').length - 1, 1);
  assert.ok(HTML.indexOf('/* ==== SENSOR-KLOSET-START ==== */') > HTML.indexOf('/* ==== KLOSET-END ==== */'));
  assert.equal(HTML.slice(HTML.indexOf('/* ==== KLOSET-END ==== */') + 26, HTML.indexOf('/* ==== SENSOR-KLOSET-START ==== */')).trim(), '');
});
test('bobot sensor: 0 sebelum adegan, penuh dari sebelum turun duduk sampai selesai berdiri, padam sebelum "Lega!"', () => {
  const b = K.ksBobot, T = K.KL_T;
  assert.equal(b(0), 0); assert.equal(b(T.duduk - 0.4), 0);
  for (let t = T.duduk - 0.08; t <= T.berdiri + T.berdiriL + 0.02 + 1e-9; t += 0.01) assert.equal(b(t), 1, 't=' + t.toFixed(2));
  assert.equal(b(T.duduk), 1, 'penuh saat mulai turun'); assert.equal(b(T.duduk + T.dudukL), 1); assert.equal(b(T.berdiri), 1); assert.equal(b(T.berdiri + T.berdiriL), 1, 'penuh sampai selesai berdiri');
  assert.equal(b(T.berdiri + T.berdiriL + 0.33), 0); assert.ok(T.lega - (T.berdiri + T.berdiriL + 0.32) >= 0.3, 'padam >= 0,3 dtk sebelum Lega!');
  for (let t = T.lega; t <= K.KL.DUR + 1; t += 0.05) assert.equal(b(t), 0);
});
test('muncul / hilang halus dan searah (tanpa kedip)', () => {
  const b = K.ksBobot, T = K.KL_T; let p = 0, n = 0;
  for (let t = 0; t <= T.duduk; t += 0.01) { const v = b(t); assert.ok(v >= p - 1e-12); assert.ok(v - p < 0.06, 'naik bertahap'); if (v > 0 && v < 1) n++; p = v; } assert.ok(n >= 20);
  p = 1; n = 0; for (let t = T.berdiri; t <= K.KL.DUR; t += 0.01) { const v = b(t); assert.ok(v <= p + 1e-12); assert.ok(p - v < 0.06, 'turun bertahap'); if (v > 0 && v < 1) n++; p = v; } assert.ok(n >= 20);
});
test('bobot hanya bergantung pada waktu adegan tokoh (R.klT) -> layar tamu sama', () => {
  assert.ok(/ksBobot\(P\.klT\)/.test(BLOK)); assert.ok(/KBG_DAFTAR/.test(BLOK), 'semua tokoh di kamar (pemilik + tamu) diperiksa');
  assert.ok(!/Math\.random|Date\.now|performance\.now/.test(BLOK), 'tanpa acak / jam dinding');
});
test('satu bidang tak tembus pandang, ringan: tanpa backdrop-filter, tanpa HUD / elemen layar, tanpa bidang transparan', () => {
  assert.ok(!/backdrop|createElement|innerHTML|classList|getElementById|style\./.test(BLOK), 'tak menyentuh DOM');
  assert.ok(/transparent: false/.test(BLOK) && !/transparent: true/.test(BLOK)); assert.ok(/depthTest: false/.test(BLOK) && /depthWrite: false/.test(BLOK));
  assert.equal((BLOK.match(/new THREE\.Mesh\(/g) || []).length, 1, 'satu mesh'); assert.ok(!/WebGLRenderTarget|texture2D|sampler2D|renderer\.render\(|setRenderTarget/.test(BLOK), 'tertutup buta: warna sensor tidak diambil dari gambar adegan, tanpa render tambahan');
  assert.ok(/gl_FragColor = vec4\(c, 1\.0\)/.test(BLOK), 'opasitas 100%'); assert.ok(/uT\.value = t;/.test(BLOK), 'kedip ubin ikut waktu adegan (sama di layar tamu)');
  assert.ok(/rig\.telapak\[i\]\.getWorldPosition/.test(BLOK), 'wilayah melewati lutut');
  assert.ok(/uniform vec3 uC\[32\]/.test(BLOK) && /distance\(q, uC\[i\]\.xy\) - uC\[i\]\.z/.test(BLOK), 'siluet = gabungan lingkaran yang mengikuti badan (membulat), bukan persegi'); assert.ok(/kotak: 0\.028/.test(BLOK), 'ubin kecil');
  assert.ok(/if \(e > 0\.0\)/.test(BLOK), 'inti (e <= 0) tidak pernah dibuang; hanya pinggir yang rontok');
  assert.ok(/discard/.test(BLOK), 'muncul/hilang kotak demi kotak tanpa campuran alfa');
});
test('lengan + kepala + HP digambar sesudah sensor dan dipulihkan saat padam', () => {
  assert.ok(/rig\.lengan\[0\]\.traverse\(naik\)/.test(BLOK) && /rig\.lengan\[1\]\.traverse\(naik\)/.test(BLOK) && /rig\.kepala\.traverse\(naik\)/.test(BLOK) && /msProp\.o\.traverse\(naik\)/.test(BLOK));
  assert.ok(/userData\.ksRO = o\.renderOrder/.test(BLOK) && /o\.renderOrder = o\.userData\.ksRO/.test(BLOK)); assert.ok(/function ksPadam\(\)[^\n]*ksLenganNaik\(KS\.aktif, false\)/.test(BLOK));
});
test('kisi tertambat ke tokoh: kolom dari sumbu pinggul, baris dari garis pinggang (tepi atas tidak dibulatkan naik)', () => {
  assert.ok(/Math\.floor\(\(x0 - ancX\) \/ kt\)/.test(BLOK) && /yb = y1 - h/.test(BLOK) && /uOff/.test(BLOK));
});
test('tidak mengubah adegan kloset / mandi: hanya membungkus msSesudahRig', () => { const KODE = BLOK.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/var ksAsli = \{ sesudah: msSesudahRig \};\n/.test(BLOK) && /\nmsSesudahRig = function \(dt\) \{ ksAsli\.sesudah\(dt\); ksKunciKamera\(\); ksTick\(\); \};/.test(BLOK));
  assert.ok(/function ksKunciKamera\(\)/.test(BLOK) && /ksAsli\.sesudah\(dt\); ksKunciKamera\(\); ksTick\(\);/.test(BLOK), 'kamera pemilik dikunci selama adegan');
  assert.ok(/if \(!KS\.kam\) KS\.kam = \[camYaw, camPitch, camDist\]/.test(BLOK), 'yang dipaku = nilai orbit saat adegan mulai (tidak mengarang sudut baru)');
  for (const terlarang of ['KL.DUR =', 'KL_T.', 'klSelesai', 'klMulai', 'klKamera', 'MS_SUARA', 'klSorak', 'camTarget', 'fetch(', 'localStorage', 'mpKirim']) if (terlarang !== 'KL_T.') assert.ok(KODE.indexOf(terlarang) < 0, terlarang);
  assert.ok(!/KL_T\.\w+\s*=[^=]/.test(KODE), 'garis waktu tidak diubah'); assert.ok(!/\bKL\.\w+\s*=[^=]/.test(KODE), 'keadaan kloset tidak ditulis');
});
