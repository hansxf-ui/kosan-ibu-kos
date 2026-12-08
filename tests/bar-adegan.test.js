/* Bar kemajuan adegan (kloset + mandi) — permintaan pemilik 7 Des 2026 06:15. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = HTML.indexOf('/* ==== BAR-ADEGAN-START ===='), b = HTML.indexOf('/* ==== BAR-ADEGAN-END ==== */');
const BLOK = HTML.slice(a, b), KODE = BLOK.replace(/\/\*[\s\S]*?\*\//g, '');
test('blok bar terpasang tepat 1x', () => { assert.ok(a > 0 && b > a); assert.strictEqual(HTML.split('BAR-ADEGAN-START').length - 1, 1); });
test('abNilai: isi naik monoton 0 -> 1, penuh 0,5 dtk sebelum tulisan akhir, padam sebelum tulisan', () => {
  const abNilai = new Function(KODE.match(/function abNilai[\s\S]*?\n}/)[0] + '; return abNilai;')();
  for (const [dur, akhir] of [[12, 11.0], [20.5, 19.4]]) { const ujung = akhir - 0.5; let p0 = -1;
    for (let t = 0; t <= dur; t += 0.05) { const v = abNilai(t, ujung); assert.ok(v[0] >= p0 && v[0] >= 0 && v[0] <= 1); p0 = v[0]; assert.ok(v[1] >= 0 && v[1] <= 1); if (t >= akhir - 0.1 - 1e-9) assert.strictEqual(v[1], 0, 'padam sebelum tulisan t=' + t); }
    assert.strictEqual(abNilai(0, ujung)[0], 0); assert.strictEqual(abNilai(ujung, ujung)[0], 1); assert.strictEqual(abNilai(ujung, ujung)[1], 1); assert.strictEqual(abNilai(1, ujung)[1], 1); assert.strictEqual(abNilai(0, ujung)[1], 0); }
});
test('hanya pemain yang menjalani adegan; ujung = tulisan akhir - 0,5 dtk', () => {
  assert.ok(/KL\.main\) \{ n = 'kloset'; v = abNilai\(klT\(\), KL_T\.lega - 0\.5\)/.test(KODE)); assert.ok(/MS\.mandi\) \{ n = 'mandi'; v = abNilai\(msMandiT\(\), MS_T\.segar - 0\.5\)/.test(KODE));
});
test('tanpa angka / teks / ikon, tidak menangkap sentuhan, di atas safe-area, tanpa backdrop-filter', () => {
  assert.ok(/pointer-events: none/.test(KODE) && /env\(safe-area-inset-bottom, 0px\)/.test(KODE) && /height: 4px/.test(KODE) && /width: 44vw/.test(KODE) && /width: 28vw/.test(KODE));
  assert.ok(!/backdrop-filter|textContent = '[^#@b]|innerHTML|innerText/.test(KODE.replace("g.textContent = '#adeganBar", '')));
});
test('tidak mengubah adegan: tidak menulis KL / MS / garis waktu / kamera, tak ada jaringan', () => {
  assert.ok(!/\b(KL|MS|KL_T|MS_T)\.\w+\s*=[^=]/.test(KODE));
  for (const x of ['camYaw', 'camPitch', 'camDist', 'camera.', 'fetch(', 'localStorage', 'mpKirim', 'klSelesai', 'msSuara', 'addEventListener']) assert.ok(KODE.indexOf(x) < 0, x);
});
test('aturan layar bersih tetap ada; bar satu-satunya pengecualian baru', () => {
  assert.strictEqual(HTML.split('body.upg-bioskop > *:not(#scene):not(#upgSorak):not(#msSorak):not(#klSorak) {').length - 1, 1);
  assert.ok(/body\.upg-bioskop > #adeganBar#adeganBar#adeganBar#adeganBar#adeganBar \{ visibility: visible !important; opacity: var\(--ab-o, 0\) !important; \}/.test(KODE));
});
