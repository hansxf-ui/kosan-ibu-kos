'use strict';
/* Tes Upgrade Kamar versi produksi (5 Des 2026).
   Aturan murni (blok UPGRADE-ATURAN klien = server), server (api/_lib/app.js + database palsu) sebagai penghuni K1 / K10 / K41 / K80,
   Tata Kamar per tingkat, SEMUA fitur lama sebagai penghuni tingkat 0 dan tingkat 3, pemeriksaan statis migrasi SQL, dan kait klien.
   Jalankan: node --test tests/upgrade-kamar.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const UG = require('../api/_lib/upgrade');
const TATA = require('../api/_lib/tata');
const K = require('../api/_lib/kerja');
const KK = require('../api/_lib/kerjakota');
const APP = require('../api/_lib/app');
const { buatApp } = APP;
const { buatFakeDb } = require('./fake-db');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261205_upgrade_kamar.sql'), 'utf8');
const APPJS = fs.readFileSync(path.join(ROOT, 'api/_lib/app.js'), 'utf8');
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const RAHASIA = 'rahasia-uji-'.repeat(4);
const PENGHUNI = [
  { room: 1, name: 'satu', gender: 'Cewek', pin: '975310' }, { room: 10, name: 'lama10', gender: 'Cewek', pin: '246810' },
  { room: 41, name: 'lama41', gender: 'Cowok', pin: '135790' }, { room: 80, name: 'hadi', gender: 'Cowok', pin: '445566' }
];
const H = { 'content-type': 'application/json', host: 'kosan.test', origin: 'https://kosan.test', 'sec-fetch-site': 'same-origin' };
const post = (body, token, ip) => ({ method: 'POST', headers: Object.assign({}, H, token ? { cookie: '__Host-kosan_sesi=' + token } : {}), body, ip: ip || '36.80.1.23' });
const get = (token) => ({ method: 'GET', headers: token ? { cookie: '__Host-kosan_sesi=' + token } : {}, ip: '36.80.1.23' });
function siapkan(o) {
  let jam = Date.parse('2026-12-06T03:00:00Z'); /* 10.00 WIB */
  const db = buatFakeDb(Object.assign({ penghuni: PENGHUNI, sekarang: () => jam }, o || {}));
  const app = buatApp({ db, rahasia: RAHASIA, sekarang: () => jam });
  return { db, app, majukan: (ms) => { jam += ms; }, setel: (iso) => { jam = Date.parse(iso); } };
}
async function login(app, username, pin) {
  const r = await app.masuk(post({ username, pin, ingat: true }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookies.find((c) => c.startsWith('__Host-kosan_sesi=')).split(';')[0].split('=')[1];
}
const beli = (app, tok, tingkat, harga) => app.belanja(post({ aksi: 'upgrade', tingkat, harga: harga === undefined ? UG.UPG_HARGA_BAWAAN[tingkat] : harga }, tok));
const isi = (db, room, nama, saldo) => db._t.dompet.set(room + '|' + nama, saldo);
const saldo = (db, room, nama) => db._t.dompet.get(room + '|' + nama);
async function naikkan(S, tok, room, nama, sampai) { /* isi dompet secukupnya lalu beli berurutan sampai tingkat `sampai` */
  isi(S.db, room, nama, (saldo(S.db, room, nama) || 0) + 270000);
  for (let i = 1; i <= sampai; i++) { const r = await beli(S.app, tok, i); assert.equal(r.status, 200, 'naik ' + i + ' ' + JSON.stringify(r.body)); }
}

/* ---------- aturan murni ---------- */
test('blok UPGRADE-ATURAN di index.html SAMA PERSIS dengan api/_lib/upgrade.js (satu kali)', () => {
  const ambil = (s) => { const a = s.indexOf('/* ==== UPGRADE-ATURAN-START ==== */'), b = s.indexOf('/* ==== UPGRADE-ATURAN-END ==== */'); assert.ok(a >= 0 && b > a); return s.slice(a, b); };
  assert.equal(ambil(HTML), ambil(fs.readFileSync(path.join(ROOT, 'api/_lib/upgrade.js'), 'utf8')));
  assert.equal(HTML.split('/* ==== UPGRADE-ATURAN-START ==== */').length, 2);
});
test('tingkat 0 = aturan kamar lama persis; tingkat naik = kamar melebar (8, 10, 10, 11 m) + benda tetap kamar mandi / Ruang santai', () => {
  const a0 = UG.upgAturanTata(0);
  assert.deepEqual(a0, { X: TATA.TATA_KAMAR.X, JALAN: TATA.TATA_KAMAR.JALAN, TETAP: TATA.TATA_KAMAR.TETAP });
  assert.deepEqual([0, 1, 2, 3].map((t) => UG.upgAturanTata(t).X), [4000, 5000, 5000, 5500]);
  assert.deepEqual([0, 1, 2, 3].map((t) => UG.upgAturanTata(t).TETAP.map((x) => x[6]).join()), ['pintu,jendela,ac', 'pintu,jendela,ac', 'pintu,jendela,ac,mandi,mandi', 'pintu,jendela,ac,mandi,mandi,santai,santai']);
  for (const t of [-1, 4, 1.5, '2', null, NaN, undefined]) assert.equal(UG.upgTingkatSah(t), 0);
  assert.equal(TATA.TATA_KAMAR.X, 4000, 'aturan bawaan tidak tertinggal berubah');
});
test('aturan server per tingkat = aturan yang dipasang klien (upgTetapTata + baris aturan di upgTerapkan) untuk tingkat 0..3', () => {
  const kode = fungsi('upgTetapTata') + '\n' + /var UPG_MANDI = [^\n]+\nvar UPG_SANTAI = [^\n]+\n/.exec(HTML)[0];
  assert.match(fungsi('upgTerapkan'), /T\.X = Math\.round\(X \* 1000\); T\.JALAN = \[-\(T\.X - 900\), -2600, T\.X - 900, 2600\]; T\.TETAP = upgTetapTata\(\);/);
  assert.match(HTML, /LEBAR: \[4, 5, 5, 5\.5\],/);
  for (let t = 0; t <= 3; t++) {
    const ctx = { UPG: { tingkat: t, X: UG.UPG_LEBAR[t] } }; vm.createContext(ctx); vm.runInContext(kode, ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('upgTetapTata()', ctx))), UG.upgAturanTata(t).TETAP, 'tingkat ' + t);
  }
});
test('geser tata letak server = upgGeser klien; kamar tak pernah ditata tetap sah di tiap tingkat', () => {
  const awal = TATA.tataAwal(TATA.TATA_KAMAR.URUT);
  const ctx = { TATA_KAMAR: TATA.TATA_KAMAR, tataPunya: TATA.tataPunya }; vm.createContext(ctx); vm.runInContext(fungsi('upgGeser'), ctx);
  for (const d of [1, 1.5, 0.5, 0]) assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('upgGeser', ctx)(awal, d))), UG.upgGeserTata(awal, Math.round(d * 1000)));
  assert.equal(UG.upgSelisihMm(0, 3), 1500); assert.equal(UG.upgSelisihMm(1, 2), 0); assert.equal(UG.upgSelisihMm(2, 3), 500);
  for (let t = 0; t <= 3; t++) {
    const g = UG.tataPindahTingkat(awal, 0, t);
    assert.equal(Object.keys(g).length, TATA.TATA_KAMAR.URUT.length, 'tak ada barang hilang, tingkat ' + t);
    const susun = UG.upgDenganTingkat(t, () => TATA.tataSusun(g, TATA.TATA_KAMAR.URUT));
    assert.equal(Object.keys(susun).length, TATA.TATA_KAMAR.URUT.length);
    assert.equal(UG.upgDenganTingkat(t, () => TATA.tataCek(susun)), null, 'susunan klien sah di tingkat ' + t);
  }
  assert.deepEqual(UG.tataPindahTingkat(awal, 0, 0), awal, 'tingkat 0: tidak ada yang bergeser');
  assert.equal(TATA.TATA_KAMAR.X, 4000);
});
test('taruh otomatis: di kamar 8 m hasil sama dengan pindaian lama; di kamar suite barang bisa ditaruh di lantai tambahan', () => {
  const dasar = { kasur: [-3250, -3500, 0], nakas: [-1800, -3130, 0], tv: [-2375, 3500, 2] };
  assert.deepEqual(TATA.tataCariTempat(dasar, 'tanaman', [3620, -3120, 0]), [3620, -3120, 0]);
  assert.deepEqual(TATA.tataCariTempat(dasar, 'bean_bag', [-3250, -3000, 0]), TATA.tataCariTempat(dasar, 'bean_bag', [-3250, -3000, 0]));
  const d3 = UG.tataPindahTingkat(dasar, 0, 3);
  const v = UG.upgDenganTingkat(3, () => TATA.tataCariTempat(d3, 'tanaman', [5100, 2000, 0]));
  assert.ok(v && v[0] > 4000, 'tanaman muat di x > 4000: ' + JSON.stringify(v));
  assert.equal(TATA.tataCariTempat(dasar, 'tanaman', [5100, 2000, 0])[0] <= 4000 - 380, true, 'kamar standar: dijepit ke dalam kamar 8 m');
});
test('upgHargaSah: daftar harga rusak / di luar batas kembali ke bawaan', () => {
  assert.deepEqual(UG.upgHargaSah([0, 50000, 90000, 200000]), [0, 50000, 90000, 200000]);
  assert.deepEqual(UG.upgHargaSah(null), [0, 40000, 80000, 150000]);
  assert.deepEqual(UG.upgHargaSah([0, 5, '80000', 2000000]), [0, 40000, 80000, 150000]);
});

/* ---------- server: beli ---------- */
test('beli berurutan 1 -> 2 -> 3: saldo terpotong pas, mutasi tercatat, dompet membawa tingkat + harga', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810');
  let d = await S.app.dompet(get(tok)); assert.deepEqual(d.body.upgrade, { tingkat: 0, harga: [0, 40000, 80000, 150000], buka: true });
  isi(S.db, 10, 'lama10', 300000);
  const harap = [260000, 180000, 30000];
  for (let i = 1; i <= 3; i++) {
    const r = await beli(S.app, tok, i); assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.saldo, harap[i - 1]); assert.equal(r.body.tingkat, i); assert.equal(r.body.harga, UG.UPG_HARGA_BAWAAN[i]);
    d = await S.app.dompet(get(tok)); assert.equal(d.body.upgrade.tingkat, i); assert.equal(d.body.saldo, harap[i - 1]);
  }
  const m = S.db._t.mutasi.filter((x) => x.room === 10);
  assert.deepEqual(m.map((x) => x.jumlah), [-40000, -80000, -150000]);
  assert.deepEqual(m.map((x) => x.jenis), ['beli', 'beli', 'beli']);
  assert.deepEqual(m.map((x) => x.keterangan), ['Upgrade kamar: Perluas kamar', 'Upgrade kamar: Kamar mandi dalam', 'Upgrade kamar: Kamar suite']);
  assert.equal(d.body.riwayat[0].ket, 'Upgrade kamar: Kamar suite'); assert.equal(d.body.riwayat[0].jumlah, -150000);
  const lagi = await beli(S.app, tok, 3); assert.equal(lagi.status, 409); assert.equal(lagi.body.galat, 'upgrade_sudah'); assert.equal(saldo(S.db, 10, 'lama10'), 30000);
});
test('lompat tingkat ditolak (upgrade_urut), tingkat yang sudah dimiliki ditolak (upgrade_sudah) — saldo utuh', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'); isi(S.db, 10, 'lama10', 500000);
  for (const t of [2, 3]) { const r = await beli(S.app, tok, t); assert.equal(r.status, 409); assert.equal(r.body.galat, 'upgrade_urut'); assert.match(r.body.pesan, /sebelumnya/); assert.equal(r.body.upgrade.tingkat, 0); }
  assert.equal((await beli(S.app, tok, 1)).status, 200);
  const r = await beli(S.app, tok, 1); assert.equal(r.status, 409); assert.equal(r.body.galat, 'upgrade_sudah'); assert.equal(r.body.upgrade.tingkat, 1);
  assert.equal((await beli(S.app, tok, 3)).body.galat, 'upgrade_urut');
  assert.equal(saldo(S.db, 10, 'lama10'), 460000); assert.equal(S.db._t.mutasi.length, 1);
});
test('saldo kurang: 409 dengan pesan jelas (BUKAN "server sibuk"), tidak ada yang terpotong, tingkat tetap; belum punya dompet juga ditolak sama', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810');
  let r = await beli(S.app, tok, 1); assert.equal(r.status, 409, JSON.stringify(r.body)); assert.equal(r.body.galat, 'saldo_kurang');
  assert.match(r.body.pesan, /belum cukup/); assert.doesNotMatch(r.body.pesan, /sibuk/i);
  isi(S.db, 10, 'lama10', 39999);
  r = await beli(S.app, tok, 1); assert.equal(r.status, 409); assert.equal(r.body.galat, 'saldo_kurang'); assert.equal(r.body.upgrade.tingkat, 0);
  assert.equal(saldo(S.db, 10, 'lama10'), 39999); assert.equal(S.db._t.mutasi.length, 0); assert.equal(S.db._t.upgrade.size, 0);
  isi(S.db, 10, 'lama10', 40000);
  r = await beli(S.app, tok, 1); assert.equal(r.status, 200); assert.equal(r.body.saldo, 0);
});
test('dobel bayar: 8 permintaan bersamaan (ketuk ganda / dua HP) -> tepat SATU berhasil, saldo terpotong sekali, satu mutasi', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'), tok2 = await login(S.app, 'lama10', '246810');
  isi(S.db, 10, 'lama10', 300000);
  const r = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((i) => beli(S.app, i % 2 ? tok : tok2, 1)));
  assert.equal(r.filter((x) => x.status === 200).length, 1, JSON.stringify(r.map((x) => x.status)));
  assert.ok(r.filter((x) => x.status !== 200).every((x) => x.status === 409 && x.body.galat === 'upgrade_sudah'));
  assert.equal(saldo(S.db, 10, 'lama10'), 260000); assert.equal(S.db._t.mutasi.length, 1); assert.equal(S.db._t.upgrade.get('10|lama10'), 1);
});
test('hanya pemilik: tamu 401; kamar + nama SELALU dari sesi (badan yang menunjuk kamar lain diabaikan)', async () => {
  const S = siapkan(); isi(S.db, 10, 'lama10', 300000); isi(S.db, 41, 'lama41', 300000);
  let r = await beli(S.app, null, 1); assert.equal(r.status, 401); assert.equal(r.body.galat, 'perlu_login');
  r = await S.app.belanja(post({ aksi: 'upgrade', tingkat: 1, harga: 40000 }, 'token-palsu')); assert.equal(r.status, 401);
  const tok = await login(S.app, 'lama41', '135790');
  r = await S.app.belanja(post({ aksi: 'upgrade', tingkat: 1, harga: 40000, room: 10, kamar: 10, nama: 'lama10', username: 'lama10' }, tok));
  assert.equal(r.status, 200);
  assert.equal(S.db._t.upgrade.get('41|lama41'), 1); assert.equal(S.db._t.upgrade.has('10|lama10'), false);
  assert.equal(saldo(S.db, 10, 'lama10'), 300000); assert.equal(saldo(S.db, 41, 'lama41'), 260000);
  assert.equal((await S.app.dompet(get(await login(S.app, 'lama10', '246810')))).body.upgrade.tingkat, 0);
});
test('kamar 1 dan kamar 80 (ujung rentang): beli sampai suite berhasil', async () => {
  for (const [nama, pin, room] of [['satu', '975310', 1], ['hadi', '445566', 80]]) {
    const S = siapkan(), tok = await login(S.app, nama, pin);
    await naikkan(S, tok, room, nama, 3);
    assert.equal((await S.app.dompet(get(tok))).body.upgrade.tingkat, 3, 'K' + room);
    assert.equal(S.db._t.mutasi.filter((x) => x.room === room).length, 3);
  }
});
test('aturan kapasitas: kamar di luar CHECK database = galat server (dilempar), bukan sukses palsu', async () => {
  const S = siapkan({ batasKamar: 60 }), tok = await login(S.app, 'hadi', '445566'); isi(S.db, 80, 'hadi', 300000);
  await assert.rejects(() => beli(S.app, tok, 1));
  assert.equal(saldo(S.db, 80, 'hadi'), 300000, 'tidak ada yang terpotong');
});
test('format: tingkat / harga tak sah ditolak 400 sebelum menyentuh database', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'); isi(S.db, 10, 'lama10', 300000);
  const n = S.db._panggilan.length;
  for (const b of [{ tingkat: 0 }, { tingkat: 4 }, { tingkat: '1' }, { tingkat: 1.5 }, { tingkat: null }, {}, { tingkat: 1, harga: 0 }, { tingkat: 1, harga: '40000' }, { tingkat: 1, harga: 2000000 }, { tingkat: 1, harga: -40000 }, { tingkat: [1], harga: 40000 }]) {
    const r = await S.app.belanja(post(Object.assign({ aksi: 'upgrade' }, b.harga === undefined && b.tingkat !== undefined && Object.keys(b).length === 1 ? { harga: 40000 } : {}, b), tok));
    assert.equal(r.status, 400, JSON.stringify(b));
  }
  assert.ok(!S.db._panggilan.slice(n).includes('upgradeBeli')); assert.equal(saldo(S.db, 10, 'lama10'), 300000);
});
test('harga dari database (bisa diganti tanpa deploy): harga lama di layar ditolak upgrade_harga + membawa harga baru; harga baru berhasil', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'); isi(S.db, 10, 'lama10', 300000);
  S.db._t.upgradeHarga = [0, 55000, 90000, 175000];
  let r = await beli(S.app, tok, 1, 40000); assert.equal(r.status, 409); assert.equal(r.body.galat, 'upgrade_harga'); assert.deepEqual(r.body.upgrade.harga, [0, 55000, 90000, 175000]);
  assert.equal(saldo(S.db, 10, 'lama10'), 300000);
  assert.deepEqual((await S.app.dompet(get(tok))).body.upgrade.harga, [0, 55000, 90000, 175000]);
  r = await beli(S.app, tok, 1, 55000); assert.equal(r.status, 200); assert.equal(r.body.saldo, 245000); assert.equal(r.body.harga, 55000);
  r = await beli(S.app, tok, 2, 1000); assert.equal(r.body.galat, 'upgrade_harga', 'klien tidak bisa menentukan harga sendiri');
  assert.equal(saldo(S.db, 10, 'lama10'), 245000);
});
test('fitur ditutup (kosan_config): pembelian ditolak dengan pesan jelas, tingkat yang sudah dibeli tetap', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'); isi(S.db, 10, 'lama10', 300000);
  assert.equal((await beli(S.app, tok, 1)).status, 200);
  S.db._t.upgradeBuka = false;
  const r = await beli(S.app, tok, 2); assert.equal(r.status, 409); assert.equal(r.body.galat, 'upgrade_tutup'); assert.match(r.body.pesan, /ditutup/);
  const d = await S.app.dompet(get(tok)); assert.deepEqual([d.body.upgrade.tingkat, d.body.upgrade.buka], [1, false]); assert.equal(d.body.saldo, 260000);
});
test('batas laju: ' + APP.BATAS_PENGHUNI.upgrade + ' percobaan per kamar per jam, sesudah itu 429 (bukan galat server); jam berikutnya boleh lagi', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810');
  assert.equal(APP.BATAS_PENGHUNI.upgrade, 20);
  for (let i = 0; i < 20; i++) assert.equal((await beli(S.app, tok, 1)).status, 409);
  const r = await beli(S.app, tok, 1); assert.equal(r.status, 429); assert.equal(r.body.galat, 'terkunci');
  S.majukan(3601000); isi(S.db, 10, 'lama10', 40000);
  assert.equal((await beli(S.app, tok, 1)).status, 200);
});
test('database belum dimigrasi: dompet tetap 200 (upgrade null, kamar standar), tata jalur lama tetap jalan, beli = galat server yang dilempar', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'); S.db._t.upgradeRusak = true; isi(S.db, 10, 'lama10', 300000);
  const tata = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-4000, 2200, 1] };
  const t = await S.app.belanja(post({ aksi: 'tata', tata }, tok)); assert.equal(t.status, 200, JSON.stringify(t.body));
  const d = await S.app.dompet(get(tok)); assert.equal(d.status, 200); assert.equal(d.body.upgrade, null); assert.deepEqual(d.body.tata, tata); assert.equal(d.body.saldo, 300000);
  const j = await S.app.belanja(post({ aksi: 'tata', tata: { kasur: [-3250, -3500, 0], nakas: [4400, -3130, 0], tv: [-2375, 3500, 2] } }, tok));
  assert.equal(j.status, 200); assert.deepEqual(j.body.tata.nakas, [3600, -3130, 0], 'tanpa tingkat = aturan kamar standar (dijepit ke kamar 8 m)');
  await assert.rejects(() => beli(S.app, tok, 1));
  assert.equal(saldo(S.db, 10, 'lama10'), 300000);
  const p = await S.app.skor(post({ aksi: 'tingkat' })).then((r) => r.status, () => 'lempar'); assert.equal(p, 'lempar');
});

/* ---------- server: tingkat kamar orang lain (plakat SUITE) ---------- */
test('daftar tingkat: tamu boleh baca, hanya kamar bertingkat, tanpa nama / saldo; ikut segar sesudah pembelian', async () => {
  const S = siapkan();
  let r = await S.app.skor(post({ aksi: 'tingkat' })); assert.equal(r.status, 200); assert.deepEqual(r.body, { kamar: {} });
  const t10 = await login(S.app, 'lama10', '246810'), t80 = await login(S.app, 'hadi', '445566');
  await naikkan(S, t10, 10, 'lama10', 1); await naikkan(S, t80, 80, 'hadi', 3);
  r = await S.app.skor(post({ aksi: 'tingkat' })); assert.deepEqual(r.body, { kamar: { 10: 1, 80: 3 } });
  assert.doesNotMatch(JSON.stringify(r.body), /lama10|hadi|saldo/);
  const n = S.db._panggilan.filter((x) => x === 'upgradeDaftar').length;
  await S.app.skor(post({ aksi: 'tingkat' }, t10)); await S.app.skor(post({ aksi: 'tingkat' }));
  assert.equal(S.db._panggilan.filter((x) => x === 'upgradeDaftar').length, n, 'disangga 20 detik: tidak membaca database lagi');
  S.majukan(21000); await S.app.skor(post({ aksi: 'tingkat' }));
  assert.equal(S.db._panggilan.filter((x) => x === 'upgradeDaftar').length, n + 1);
});
test('daftar tingkat dibatasi per jaringan (' + APP.BATAS.tingkat + '/jam); isi rusak dari database disaring', async () => {
  const S = siapkan();
  S.db.upgradeDaftar = async () => ({ 10: 3, 101: 3, 0: 2, x: 1, 12: 9, 13: '2', 14: 0, __proto__: 3, constructor: 1 });
  const r = await S.app.skor(post({ aksi: 'tingkat' })); assert.deepEqual(r.body, { kamar: { 10: 3, 13: 2 } });
  for (let i = 1; i < APP.BATAS.tingkat; i++) await S.app.skor(post({ aksi: 'tingkat' }));
  assert.equal((await S.app.skor(post({ aksi: 'tingkat' }))).status, 429);
  assert.equal((await S.app.skor(post({ aksi: 'tingkat' }, null, '36.99.2.2'))).status, 200, 'jaringan lain tidak ikut terkunci');
});

/* ---------- server: Tata Kamar per tingkat ---------- */
const T_LEBAR = { kasur: [-3250, -3500, 0], nakas: [4400, 2000, 0], tv: [-2375, 3500, 2] }; /* nakas di x 4,4 m: di luar kamar 8 m, di dalam kamar 10 m */
const T_MANDI = { kasur: [-3250, -3500, 0], nakas: [4500, -1600, 0], tv: [-2375, 3500, 2] }; /* tepat di depan pintu kamar mandi (tingkat 2+) */
const T_SANTAI = { kasur: [-1000, -3500, 0], nakas: [-4900, 1500, 0], tv: [-2375, 3500, 2] }; /* tepat di depan bukaan Ruang santai (tingkat 3) */
const T_SUITE = { kasur: [-3250, -3500, 0], nakas: [5000, 2500, 0], tv: [-2375, 3500, 2] }; /* x 5,0 m: hanya muat di kamar suite 11 m */
test('tata di area tambahan hanya sah bila tingkat kamar cukup (per tingkat 0..3): di luar lebar kamar = dijepit ke dalam, menutup kamar mandi / Ruang santai = ditolak', async () => {
  /* [status, x nakas yang tersimpan] untuk T_LEBAR, T_MANDI, T_SANTAI, T_SUITE */
  const harap = {
    0: [[200, 3600], [200, 3600], [200, -3600], [200, 3600]],
    1: [[200, 4400], [200, 4500], [200, -4600], [200, 4600]],
    2: [[200, 4400], [400, null], [200, -4600], [200, 4600]],
    3: [[200, 4400], [400, null], [400, null], [200, 5000]]
  };
  for (let t = 0; t <= 3; t++) {
    const S = siapkan(), tok = await login(S.app, 'lama10', '246810');
    if (t) await naikkan(S, tok, 10, 'lama10', t);
    const dapat = [];
    for (const tata of [T_LEBAR, T_MANDI, T_SANTAI, T_SUITE]) {
      const r = await S.app.belanja(post({ aksi: 'tata', tata }, tok));
      dapat.push([r.status, r.status === 200 ? r.body.tata.nakas[0] : null]);
      if (r.status === 200) { assert.deepEqual((await S.app.dompet(get(tok))).body.tata, r.body.tata, 'terbaca = tersimpan, tingkat ' + t); assert.ok(Math.abs(r.body.tata.nakas[0]) + 400 <= UG.UPG_LEBAR[t] * 1000, 'di dalam kamar tingkat ' + t); }
    }
    assert.deepEqual(dapat, harap[t], 'tingkat ' + t);
  }
});
test('barang lama penghuni tidak hilang / tidak bergeser salah: simpanan kamar 8 m dibaca ikut dinding sesudah upgrade, baris tersimpan tidak diubah', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810');
  const lama = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-4000, 2200, 1], meja_belajar: [4000, 50, 3], karpet: [700, 250, 0], bean_bag: [1500, 1500, 0] };
  assert.equal((await S.app.belanja(post({ aksi: 'tata', tata: lama }, tok))).status, 200);
  assert.deepEqual((await S.app.dompet(get(tok))).body.tata, lama, 'tingkat 0: persis seperti disimpan');
  const mentah = S.db._t.tata.get('10|lama10');
  await naikkan(S, tok, 10, 'lama10', 1);
  let d = (await S.app.dompet(get(tok))).body.tata;
  assert.deepEqual(d, { kasur: [-4250, -3500, 0], nakas: [-2700, -3130, 0], tv: [-5000, 2200, 1], meja_belajar: [5000, 50, 3], karpet: [700, 250, 0], bean_bag: [2500, 1500, 0] });
  assert.equal(S.db._t.tata.get('10|lama10'), mentah, 'baris database tidak disentuh'); assert.equal(S.db._t.tataTingkat.get('10|lama10'), 0);
  const r3 = await beli(S.app, tok, 2); assert.equal(r3.status, 200); assert.deepEqual(r3.body.tata, d, 'jawaban beli membawa tata letak di koordinat tingkat baru (lebar sama: tidak bergeser)');
  await beli(S.app, tok, 3);
  d = (await S.app.dompet(get(tok))).body.tata;
  assert.deepEqual(Object.keys(d).sort(), Object.keys(lama).sort(), 'tidak ada barang hilang');
  assert.deepEqual(d.kasur, [-4750, -3500, 0]); assert.deepEqual(d.tv, [-5500, 2200, 1]); assert.deepEqual(d.karpet, [700, 250, 0]);
  /* simpan di tingkat 3 lalu baca: persis, tidak digeser dua kali */
  const baru = Object.assign({}, d, { nakas: [5000, 2500, 0], tv: [-2375, 3500, 2] }); /* TV pindah: dinding barat z 2,2 m sekarang bukaan Ruang santai */ delete baru.meja_belajar; delete baru.bean_bag; delete baru.karpet;
  assert.equal((await S.app.belanja(post({ aksi: 'tata', tata: baru }, tok))).status, 200);
  assert.deepEqual((await S.app.dompet(get(tok))).body.tata, baru); assert.equal(S.db._t.tataTingkat.get('10|lama10'), 3);
  assert.equal((await S.app.belanja(post({ aksi: 'tata', tata: null }, tok))).status, 200); assert.equal((await S.app.dompet(get(tok))).body.tata, null);
});
test('tata: kamar naik tingkat di HP lain tepat saat menyimpan -> ditolak 409 tingkat_beda (bukan tersimpan dengan koordinat salah)', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama10', '246810'); isi(S.db, 10, 'lama10', 300000);
  const asli = S.db.upgradeBaca.bind(S.db); let sekali = true;
  S.db.upgradeBaca = async (a) => { const r = await asli(a); if (sekali) { sekali = false; S.db._t.upgrade.set('10|lama10', 1); } return r; };
  const r = await S.app.belanja(post({ aksi: 'tata', tata: { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-4000, 2200, 1] } }, tok));
  assert.equal(r.status, 409); assert.equal(r.body.galat, 'tingkat_beda'); assert.equal(S.db._t.tata ? S.db._t.tata.has('10|lama10') : false, false);
});

/* ---------- SEMUA fitur lama sebagai penghuni tingkat 0 dan tingkat 3 ---------- */
const jawabBenar = (id, s) => (id === 'barista' ? s.resep + '|' + Math.round(s.zona * 1000) : (id === 'resepsionis' ? s.no + '|' + s.total : s.gaya));
async function semuaFitur(S, nama, pin, room, tingkat) {
  const { app, db } = S, tok = await login(app, nama, pin), ket = 'K' + room + ' tingkat ' + tingkat;
  if (tingkat) await naikkan(S, tok, room, nama, tingkat);
  const awal = saldo(db, room, nama) || 0;
  let d = await app.dompet(get(tok)); assert.equal(d.status, 200, ket); assert.equal(d.body.upgrade.tingkat, tingkat); assert.equal(d.body.saldo, awal);
  /* kerja kampung + kerja Kota */
  assert.equal((await app.kerja(post({ aksi: 'daftar', pekerjaan: 'kafe' }, tok))).status, 200, ket);
  let m = await app.kerja(post({ aksi: 'mulai', pekerjaan: 'kafe' }, tok)); assert.equal(m.status, 200, 'mulai kafe ' + ket + JSON.stringify(m.body));
  S.majukan(K.PEKERJAAN.kafe.minDetik * 1000 + 5000);
  let s = await app.kerja(post({ aksi: 'selesai', shift: m.body.shift, hasil: { benar: 6, salah: 0, cepat: 1 } }, tok)); assert.equal(s.status, 200, 'selesai kafe ' + ket + JSON.stringify(s.body));
  assert.ok(s.body.saldo > awal, 'gaji masuk ' + ket); S.majukan(11 * 60000);
  const id = KK.KK_IDS[0];
  assert.equal((await app.kerja(post({ aksi: 'daftar', pekerjaan: id }, tok))).status, 200);
  m = await app.kerja(post({ aksi: 'mulai', pekerjaan: id }, tok)); assert.equal(m.status, 200, 'mulai ' + id + ' ' + ket + JSON.stringify(m.body));
  const soal = KK.kkSoal(id, m.body.benih, m.body.pangkat); S.majukan(75000);
  s = await app.kerja(post({ aksi: 'selesai', shift: m.body.shift, jawab: soal.map((q) => [jawabBenar(id, q), KK.kkCepatMs(id, 0) - 300]) }, tok)); assert.equal(s.status, 200, 'selesai ' + id + ' ' + ket + JSON.stringify(s.body));
  /* belanja + uang kos */
  isi(db, room, nama, 400000);
  for (const barang of ['poster', 'meja_rias', 'topi_baseball', 'luna_blazer']) { const b = await app.belanja(post({ aksi: 'beli', barang }, tok)); assert.equal(b.status, 200, 'beli ' + barang + ' ' + ket + JSON.stringify(b.body)); }
  const sw = await app.belanja(post({ aksi: 'sewa' }, tok)); assert.equal(sw.status, 200, 'sewa ' + ket + JSON.stringify(sw.body));
  /* absen */
  const ab = await app.belanja(post({ aksi: 'absen' }, tok)); assert.equal(ab.status, 200, 'absen ' + ket + JSON.stringify(ab.body));
  /* warna + tata kamar (susunan kamar standar: sah di semua tingkat) */
  const g = await app.belanja(post({ aksi: 'gaya', dinding: 'd3', lantai: 'l2', selimut: 's5' }, tok)); assert.equal(g.status, 200, 'gaya ' + ket + JSON.stringify(g.body));
  const tata = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-2375, 3500, 2] };
  const t = await app.belanja(post({ aksi: 'tata', tata }, tok)); assert.equal(t.status, 200, 'tata ' + ket + JSON.stringify(t.body)); assert.deepEqual(t.body.tata, tata);
  /* papan usul */
  const u = await app.skor(post({ aksi: 'usul_tulis', teks: 'Kantin murah meriah ' + room }, tok)); assert.equal(u.status, 200, 'usul ' + ket + JSON.stringify(u.body));
  assert.equal((await app.skor(post({ aksi: 'usul' }, tok))).status, 200);
  /* arkade */
  const ms = await app.skor(post({ aksi: 'mulai', game: 'balap' }, tok)); assert.equal(ms.status, 200, 'skor mulai ' + ket); S.majukan(40000);
  assert.equal((await app.skor(post({ aksi: 'kirim', tiket: ms.body.tiket, skor: 500 }, tok))).status, 200, 'skor kirim ' + ket);
  /* foto profil */
  assert.equal((await app.fotoProfil(post({ aksi: 'lihat' }, tok))).status, 200, 'foto ' + ket);
  /* masuk kamar + sesi */
  assert.equal((await app.sesi(get(tok))).status, 200);
  d = await app.dompet(get(tok)); assert.equal(d.status, 200);
  assert.deepEqual(d.body.gaya, { dinding: 'd3', lantai: 'l2', selimut: 's5' }); assert.deepEqual(d.body.tata, tata); assert.ok(d.body.barang.length >= 4);
  assert.equal(d.body.upgrade.tingkat, tingkat, 'tingkat tidak berubah oleh fitur lain ' + ket); assert.equal(d.body.absen.hariIni, true);
  return d.body;
}
for (const [nama, pin, room] of [['satu', '975310', 1], ['lama10', '246810', 10], ['hadi', '445566', 80]]) for (const tingkat of [0, 3]) {
  test('semua fitur lama jalan: K' + room + ' @' + nama + ' tingkat ' + tingkat + ' (kerja, kerja Kota, belanja, sewa, absen, warna, tata, usul, arkade, foto, dompet)', async () => {
    const S = siapkan({ gedungGhBuka: true });
    await semuaFitur(S, nama, pin, room, tingkat);
  });
}
test('penghuni yang belum upgrade: jawaban dompet lama tidak berubah selain field `upgrade` baru; tata letak persis; tidak ada panggilan beli', async () => {
  const S = siapkan(), tok = await login(S.app, 'lama41', '135790');
  const tata = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-4000, 2200, 1] };
  assert.equal((await S.app.belanja(post({ aksi: 'tata', tata }, tok))).status, 200);
  const d = (await S.app.dompet(get(tok))).body;
  assert.deepEqual(d.tata, tata); assert.deepEqual(d.upgrade, { tingkat: 0, harga: [0, 40000, 80000, 150000], buka: true });
  assert.ok(!S.db._panggilan.includes('upgradeBeli')); assert.equal(S.db._t.tataTingkat.get('41|lama41'), 0);
});

test('SEMUA fitur lama sebagai penghuni tingkat 0 DAN tingkat 3 (kamar 10 dan 80): kerja, dompet, belanja, absen, usul, foto, tata, warna — hasil sama', async () => {
  const jalan = async (nama, pin, room, tingkat) => {
    const S = siapkan(), tok = await login(S.app, nama, pin), k = room + '|' + nama, ket = 'kamar ' + room + ' tingkat ' + tingkat;
    S.db._t.dompet.set(k, 400000);
    for (let i = 1; i <= tingkat; i++) assert.equal((await S.app.belanja(post({ aksi: 'upgrade', tingkat: i, harga: UG.UPG_HARGA_BAWAAN[i] }, tok))).status, 200, ket);
    const awal = S.db._t.dompet.get(k), o = {};
    /* kerja: daftar -> mulai -> selesai (upah masuk dompet) */
    assert.equal((await S.app.kerja(post({ aksi: 'daftar', pekerjaan: 'kafe' }, tok))).status, 200, ket);
    const m = await S.app.kerja(post({ aksi: 'mulai', pekerjaan: 'kafe' }, tok)); assert.equal(m.status, 200, ket + ' ' + JSON.stringify(m.body));
    S.majukan(110000);
    const sel = await S.app.kerja(post({ aksi: 'selesai', shift: m.body.shift, hasil: { benar: 6, salah: 0, cepat: 1 } }, tok)); assert.equal(sel.status, 200, ket + ' ' + JSON.stringify(sel.body));
    o.upah = S.db._t.dompet.get(k) - awal; assert.ok(o.upah > 0, ket);
    /* belanja */
    const b = await S.app.belanja(post({ aksi: 'beli', barang: 'cermin' }, tok)); assert.equal(b.status, 200, ket + ' ' + JSON.stringify(b.body)); o.beli = Object.keys(b.body).sort();
    /* absen */
    const ab = await S.app.belanja(post({ aksi: 'absen' }, tok)); assert.equal(ab.status, 200, ket + ' ' + JSON.stringify(ab.body)); o.absen = Object.keys(ab.body).sort();
    /* usul: tulis + baca */
    const us = await S.app.skor(post({ aksi: 'usul_tulis', teks: 'Kantin murah meriah' }, tok)); assert.equal(us.status, 200, ket + ' ' + JSON.stringify(us.body));
    assert.equal((await S.app.skor(post({ aksi: 'usul' }, tok))).body.usul.length, 1, ket);
    /* foto profil: lihat */
    const f = await S.app.fotoProfil(post({ aksi: 'lihat' }, tok)); o.foto = f.status; assert.ok(f.status === 200 || f.status === 503, ket + ' foto ' + f.status);
    /* warna */
    assert.equal((await S.app.belanja(post({ aksi: 'gaya', dinding: 'd1', lantai: 'l0', selimut: 's0' }, tok))).status, 200, ket);
    /* tata (posisi yang sah di kamar 8 m = sah di semua tingkat) */
    const tata = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-2375, 3500, 2], cermin: [0, -3800, 0] };
    const tt = await S.app.belanja(post({ aksi: 'tata', tata }, tok)); assert.equal(tt.status, 200, ket + ' ' + JSON.stringify(tt.body));
    /* dompet */
    const d = (await S.app.dompet(get(tok))).body;
    assert.equal(d.upgrade.tingkat, tingkat, ket); assert.equal(d.saldo, S.db._t.dompet.get(k), ket); assert.ok(d.barang.includes('cermin'), ket);
    assert.equal(d.pekerjaan.kafe.shift, 1, ket); assert.equal(d.absen.total, 1, ket); assert.deepEqual(d.gaya, { dinding: 'd1', lantai: 'l0', selimut: 's0' }, ket);
    o.kunci = Object.keys(d).sort(); o.selisih = d.saldo - awal;
    return o;
  };
  for (const [nama, pin, room] of [['lama10', '246810', 10], ['hadi', '445566', 80]]) {
    const t0 = await jalan(nama, pin, room, 0), t3 = await jalan(nama, pin, room, 3);
    assert.deepEqual(t3, t0, 'kamar ' + room + ': tingkat 3 berperilaku sama dengan tingkat 0 di semua fitur lama');
  }
});

/* ---------- migrasi SQL (statis) ---------- */
test('migrasi: tabel + RLS tanpa policy + CHECK kamar 1..80 + tingkat 1..3; harga di kosan_config; semua fungsi security definer, search_path kosong, hanya service_role', () => {
  assert.match(SQL, /create table if not exists public\.kosan_kamar_upgrade/);
  assert.match(SQL, /room\s+int\s+not null check \(room >= 1 and room <= 80\)/);
  assert.match(SQL, /tingkat\s+smallint not null check \(tingkat between 1 and 3\)/);
  assert.match(SQL, /alter table public\.kosan_kamar_upgrade enable row level security/);
  assert.doesNotMatch(SQL.replace(/--[^\n]*/g, ''), /create policy/i);
  assert.match(SQL, /revoke all on table public\.kosan_kamar_upgrade from public, anon, authenticated/);
  for (const [k, v] of [['upgrade_harga_1', 40000], ['upgrade_harga_2', 80000], ['upgrade_harga_3', 150000]]) assert.match(SQL, new RegExp("\\('" + k + "', true, " + v + '\\)'));
  assert.match(SQL, /\('upgrade_kamar', true, null\)/); assert.match(SQL, /on conflict \(key\) do nothing/);
  const badan = SQL.replace(/--[^\n]*/g, '');
  const F = ['kosan_upgrade_harga()', 'kosan_upgrade_baca(int, text)', 'kosan_upgrade_beli(int, text, int, int, text)', 'kosan_upgrade_daftar()', 'kosan_tata_sah(jsonb)', 'kosan_tata_simpan(int, text, jsonb)', 'kosan_tata_baca2(int, text)', 'kosan_tata_simpan2(int, text, jsonb, int)'];
  for (const f of F) {
    assert.ok(badan.includes('revoke all on function public.' + f + ' from public, anon, authenticated;'), 'revoke ' + f);
    assert.ok(badan.includes('grant execute on function public.' + f + ' to service_role;'), 'grant ' + f);
  }
  assert.equal((badan.match(/create or replace function/g) || []).length, F.length);
  assert.equal((badan.match(/security definer set search_path = ''/g) || []).length, F.length - 1, 'semua kecuali kosan_tata_sah (immutable murni)');
  assert.equal((badan.match(/set search_path = ''/g) || []).length, F.length);
  assert.doesNotMatch(badan, /grant [^;]*to (anon|authenticated|public)/i);
  assert.match(SQL, /^begin;$/m); assert.match(SQL, /^commit;$/m);
});
test('migrasi: beli atomik (kunci baris dompet, urutan, harga dari config, saldo >= harga, mutasi jenis yang sudah ada); angka batas kamar = JUMLAH_KAMAR', () => {
  const a = SQL.indexOf('create or replace function public.kosan_upgrade_beli'), f = SQL.slice(a, SQL.indexOf('end $$;', a));
  assert.match(f, /for update;/); assert.match(f, /raise exception 'upgrade_sudah'/); assert.match(f, /raise exception 'upgrade_urut'/);
  assert.match(f, /raise exception 'upgrade_harga'/); assert.match(f, /raise exception 'upgrade_tutup'/);
  assert.match(f, /and saldo >= v_harga/); assert.equal((f.match(/raise exception 'saldo_kurang'/g) || []).length, 2);
  assert.match(f, /values \(p_room, p_nama, -v_harga, 'beli',/);
  assert.ok(f.indexOf('for update') < f.indexOf('select coalesce((select u.tingkat'), 'kunci dulu, baru baca tingkat');
  assert.equal(APP.JUMLAH_KAMAR, 100); /* 11 Des: batas p_room naik ke 100 lewat migrasi 20261211_kamar_100.sql (diuji tests/kamar-100.test.js) */
  assert.equal((SQL.replace(/--[^\n]*/g, '').match(/p_room > 80/g) || []).length, 3, 'beli + tata_simpan + tata_simpan2');
  assert.doesNotMatch(SQL.replace(/--[^\n]*/g, ''), /\b(40|60)\b(?!000)/, 'tidak ada batas kamar lama 40 / 60');
  for (const g of ['upgrade_sudah', 'upgrade_urut', 'upgrade_harga', 'upgrade_tutup', 'tingkat_beda', 'saldo_kurang']) assert.ok(Object.prototype.hasOwnProperty.call(APP.PESAN_KERJA, g), 'pesan ' + g);
  for (const m of SQL.replace(/--[^\n]*/g, '').match(/raise exception '([a-z_]+)'/g)) { const n = /'([a-z_]+)'/.exec(m)[1]; assert.ok(Object.prototype.hasOwnProperty.call(APP.PESAN_KERJA, n), 'RAISE ' + n + ' punya pesan ramah (tidak jadi "server sibuk")'); }
  assert.match(SQL, /\(v->>0\)::int < -5500 or \(v->>0\)::int > 5500/);
});

/* ---------- klien ---------- */
test('klien: kait server terpasang (beli lewat apiKosan, tingkat + harga dari dompet, plakat dari daftar tingkat), tanpa fetch baru', () => {
  assert.equal(HTML.split('/* ==== UPGRADE-KAIT-SERVER-START').length, 2);
  assert.match(HTML, /apiKosan\('POST', '\/api\/belanja', \{ aksi: 'upgrade', tingkat: i, harga: UPG\.HARGA\[i\] \}\)/);
  assert.match(HTML, /apiKosan\('POST', '\/api\/skor', \{ aksi: 'tingkat' \}\)/);
  assert.equal((HTML.match(/fetch\(/g) || []).length, 4);
  assert.match(fungsi('upgDariServer'), /UPG\.HARGA = upgHargaSah\(u\.harga\)/);
  assert.match(fungsi('upgDariServer'), /UPG\.MENU = S\.buka \|\| S\.tingkat > 0/);
  assert.match(HTML, /var UPG = \{ tingkat: 0, X: 4, d: 0, MENU: false,/, 'tombol menu bawaan tersembunyi sampai server bilang buka');
  assert.match(HTML, /tkDariServer = function \(\) \{ upgDariServer\(\); upgTkDariServerAsli\(\); \};/);
  assert.match(fungsi('tkDariServer'), /var s = upgTataDariServer\(d\.tata\)/);
  assert.match(fungsi('upgKetuk'), /UPG\.kirim\(i\)\.then\(function \(ok\) \{ UPG\.sibuk = false; if \(ok\) \{ upgTutup\(\); upgNaik\(i\); \}/, 'animasi hanya sesudah server mengiyakan');
  assert.match(fungsi('upgKetuk'), /if \(i !== UPG\.tingkat \+ 1 \|\| UPG\.sibuk \|\| UPG\.anim\) return;/, 'ketuk ganda saat menunggu server diabaikan');
  assert.match(fungsi('upgTick'), /var j = upgJarakPintu\(P\);/);
  assert.match(fungsi('upgJarakPintu'), /e\.realm === myRealm/);
  const kait = HTML.slice(HTML.indexOf('/* ==== UPGRADE-KAIT-SERVER-START'), HTML.indexOf('/* ==== UPGRADE-KAIT-SERVER-END'));
  assert.doesNotMatch(kait, /saldo\s*[-+]=|saldo = d\.saldo -|localStorage|sessionStorage|innerHTML/, 'klien tidak menghitung saldo sendiri / tidak menyimpan tingkat di perangkat');
});
test('klien: artefak pratinjau TIDAK ADA di rakitan produksi (login mati, penghuni contoh, saldo contoh, parameter ?tingkat/?kartu/?animasi, topik MQTT uji)', () => {
  for (const pola of [/UPG_UJI/, /upgUjiMasuk/, /pratinjau-upgrade/i, /300000/, /kosan-upgrade-uji/, /kosan-papan-uji/, /versi percobaan/i, /penghuni contoh/i, /login dimatikan/i,
    /[?&]tingkat=/, /get\('tingkat'\)/, /get\('kartu'\)/, /get\('animasi'\)/, /get\('kamar'\)/, /data-upg-uji="/, /PRATINJAU/]) assert.ok(!pola.test(HTML), 'masih ada ' + String(pola));
  assert.equal((HTML.match(/URLSearchParams|searchParams/g) || []).length, 1, 'tidak ada pembaca parameter alamat baru (satu-satunya = milik produksi sekarang)');
  assert.ok(/var MP_TOPICS = \{ pos: 'kosan-ibu-kos\/v1\/pos', presence: 'kosan-ibu-kos\/v1\/presence\/' \};/.test(HTML), 'topik MQTT produksi');
  assert.equal(HTML.indexOf('UPG.ujiKetuk ='), -1); assert.equal(HTML.indexOf('UPG.kakiHtml ='), -1);
});
test('klien: bagian yang dikunci pemilik (r8 + r9) sama persis dengan contoh yang diterima — inti, pemandangan, panel, CSS, tombol', () => {
  const alat = path.join(ROOT, '..', 'alat');
  if (!fs.existsSync(path.join(alat, 'inti-upgrade.js'))) return; /* berkas alat tidak ikut repo */
  const kunci = fs.readFileSync(path.join(alat, 'KUNCI-R9.md5'), 'utf8');
  const crypto = require('node:crypto');
  for (const b of ['pemandangan.js', 'upgrade.css', 'upgrade-panel.html', 'upgrade-tombol.html']) {
    const isi = fs.readFileSync(path.join(alat, b), 'utf8');
    assert.ok(kunci.includes(crypto.createHash('md5').update(isi).digest('hex') + '  ' + b), b + ' = contoh r9');
    assert.ok(HTML.includes(isi.replace('(contoh, 4 Des)', '(5 Des)')), b + ' utuh di rakitan (hanya komentar "contoh" di tombol yang diganti)');
  }
  const inti = fs.readFileSync(path.join(alat, 'inti-upgrade.js'), 'utf8');
  assert.ok(kunci.includes(crypto.createHash('md5').update(inti).digest('hex') + '  inti-upgrade.js'));
  /* 5 Des (permintaan pemilik sesudah r9 diterima): yang berubah dari inti r9 HANYA animasi naik tingkat (layar bersih, tempo, bunyi) + teks konfirmasi pendek */
  const baru = fs.readFileSync(path.join(alat, 'inti-upgrade-5des.js'), 'utf8');
  assert.ok(HTML.includes(baru.replace("    var j = avatarPos ? Math.hypot(avatarPos.x - P.x, avatarPos.z - P.z) : 9;\n", "    var j = upgJarakPintu(P);\n").replace("'Yakin? Ketuk lagi'", "'Yakin?'")), 'inti 5 Des utuh di rakitan');
  const barisBaru = new Set(baru.split('\n')), hilang = inti.split('\n').filter((b) => !barisBaru.has(b));
  assert.equal(hilang.length, 8, 'tepat 8 baris inti r9 yang diganti (7 animasi + 1 baris bunyi penutup: ding "benar" tidak ditumpuk di atas jingle berkas)');
  for (const b of hilang) assert.ok(/A = \{ i: i, t0|upgMulus\(\(t - 0\.4\)|upgKeluar\(\(t - 0\.75\)|a\.gugus\.forEach\(function \(g, n\)|var ul = t < 1\.2|var wi = upgMulus|t >= 1\.9|^  if \(typeof bunyi === 'function'\) \{ try \{ bunyi\('benar'\); \} catch \(x\) \{ \/\* abaikan \*\/ \} \}$/.test(b), 'baris r9 yang diganti bukan bagian animasi: ' + b.slice(0, 80));
  const fn = (src, nama) => { const i = src.indexOf('function ' + nama + '('); return i < 0 ? '' : src.slice(i, src.indexOf('\nfunction ', i + 1)); };
  for (const nama of ['upgBangun', 'upgTerapkan', 'upgTitikSah', 'upgRender', 'upgBuka', 'upgTutup', 'upgBeli']) if (fn(inti, nama)) assert.equal(fn(baru, nama), fn(inti, nama), nama + ' tidak berubah');
  /* layar bersih: satu kelas di body, dicabut di akhir animasi; bunyi lewat sistem bunyi game */
  assert.ok(/body\.upg-bioskop > \*:not\(#scene\):not\(#upgSorak\) \{ visibility: hidden !important;/.test(HTML));
  assert.ok(/UPG\.anim = null; window\.removeEventListener\('pointerdown', A\.ketuk, true\);\n  upgBersih\(false\);/.test(HTML));
  const dipanggil = [...new Set([...HTML.matchAll(/\bbunyi\('([A-Za-z]+)'/g)].map((m) => m[1]).concat([...HTML.matchAll(/upgBunyi\('([A-Za-z]+)'/g)].map((m) => m[1])))];
  const takAda = dipanggil.filter((n) => !new RegExp('(^|[\\s,{])' + n + ': function \\(|BUNYI\\.' + n + ' = function').test(HTML));
  assert.deepEqual(takAda, [], 'semua bunyi yang dipanggil terdefinisi');
  for (const n of ['upgDinding', 'upgPop', 'upgSelesai']) assert.ok(dipanggil.includes(n), n + ' dipanggil');
  assert.ok(HTML.includes("(UPG.yakin === i ? 'Yakin?' : 'Upgrade')")); assert.equal(HTML.indexOf("UPG.yakin === i ? 'Yakin? Ketuk lagi'"), -1);
});
test('klien: bunyi cutscene naik tingkat dari BERKAS Set B (pilihan pemilik 5 Des) — aset ada + masuk daftar deploy, dimuat malas, cadangan = bunyi lama, berhenti saat dilewati', async () => {
  const NAMA = ['upg-dinding.mp3', 'upg-dinding-panjang.mp3', 'upg-pop-1.mp3', 'upg-pop-2.mp3', 'upg-pop-3.mp3', 'upg-selesai.mp3'];
  const blok = HTML.slice(HTML.indexOf('/* ==== UPGRADE-SUARA-START'), HTML.indexOf('/* ==== UPGRADE-SUARA-END'));
  assert.ok(blok.length > 2000, 'blok suara ada di rakitan');
  assert.deepEqual([...new Set([...HTML.matchAll(/'(upg-[\w-]+\.mp3)'/g)].map((m) => m[1]))].sort(), NAMA.slice().sort(), 'tepat 6 berkas dirujuk');
  let total = 0;
  for (const n of NAMA) {
    const b = fs.readFileSync(path.join(ROOT, 'assets', 'suara', n)); total += b.length;
    assert.ok(b.length > 4000 && b.length < 60000, n + ' kecil'); assert.ok(b[0] === 0xff && (b[1] & 0xe0) === 0xe0, n + ' = bingkai MP3 mentah (tanpa tag ID3 di kepala)');
  }
  assert.ok(total < 160000, 'total aset suara upgrade < 160 KB (' + total + ')');
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'assets', 'suara')).filter((f) => !/^(ms|kl|ct)-/.test(f)).sort(), NAMA.slice().sort(), 'tidak ada berkas liar di assets/suara (ms-* = bunyi Mandi + Ruang santai, dijaga tests/mandi-santai.test.js; kl-* = bunyi Kloset, dijaga tests/kloset.test.js; ct-* = bunyi cuci tangan, dijaga tests/putaran2.test.js)');
  for (const d of ['deploy-produksi.txt', 'deploy-uji.txt']) {
    const f = path.join(ROOT, '..', d); if (!fs.existsSync(f)) continue; /* daftar deploy tidak ikut repo */
    const isi = fs.readFileSync(f, 'utf8').split('\n'); for (const n of NAMA) assert.ok(isi.includes('assets/suara/' + n), n + ' ada di ' + d);
  }
  /* malas: tidak ada pemanggilan muat di tingkat modul; hanya dari panel dibuka / beli dikirim / animasi mulai */
  assert.equal((HTML.match(/upgSuaraMuat\(\)/g) || []).length, 4, 'definisi + 3 pemanggil');
  assert.match(blok, /upgBuka = function \(\) \{ var r = upgBukaTanpaSuara\.apply\(this, arguments\); upgSuaraMuat\(\); return r; \};/);
  assert.match(blok, /UPG\.kirim = function \(i\) \{ upgSuaraMuat\(\); return upgKirimTanpaSuara\(i\); \};/);
  assert.match(blok, /upgNaik = function \(i\) \{ upgSuaraHenti\(true\); upgSuaraMuat\(\); return upgNaikTanpaSuara\(i\); \};/);
  assert.doesNotMatch(blok, /fetch\(|new Audio|<audio|localStorage|innerHTML/, 'unduh lewat musikAmbil yang sudah ada');
  assert.match(fungsi('upgSorak'), /var penutupBerkas = upgBunyi\('upgSelesai'\) === true;[^\n]*\n[^\n]*\n  if \(typeof bunyi === 'function' && !penutupBerkas\) \{ try \{ bunyi\('benar'\); \}/, 'ding "benar" hanya di jalur cadangan');
  /* perilaku: blok dijalankan dengan Web Audio tiruan */
  const mulai = [], henti = [], sintetis = [], diminta = [];
  const ctx = { state: 'running', currentTime: 10,
    createBufferSource: () => { const o = { connect() {}, start(t, a) { mulai.push([o.buffer.url, +(t - ctx.currentTime).toFixed(3), a]); }, stop(t) { henti.push(o.buffer.url); } }; return o; },
    createGain: () => ({ gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {}, disconnect() {} }) };
  let gagalkan = false, waktu = 0;
  const kotak = { SUARA: { ctx: null, setel: { efek: true }, efek: {}, terakhir: 0 }, UPG: { ujiBunyi: {}, anim: null, kirim: (i) => 'kirim' + i }, performance: { now: () => waktu }, Math, Object, Promise,
    musikAmbil: (url) => { diminta.push(url); return gagalkan ? Promise.reject(new Error('HTTP 404')) : Promise.resolve({ url, length: 44100, sampleRate: 44100, numberOfChannels: 1, getChannelData: () => { const d = new Float32Array(44100); d.fill(0.2, 441); return d; } }); },
    upgBunyi: (n, o) => { sintetis.push(n); }, upgBuka: () => 'buka', upgNaik: (i) => 'naik' + i, upgAnimAkhir: (d) => 'akhir' + d };
  vm.createContext(kotak); vm.runInContext(blok + '\n;this.T = { U: UPG_SUARA, bunyi: function (n, o) { return upgBunyi(n, o); }, buka: function () { return upgBuka(); }, naik: function (i) { return upgNaik(i); }, akhir: function (d) { return upgAnimAkhir(d); }, muat: upgSuaraMuat };', kotak);
  const T = kotak.T, tik = () => new Promise((r) => setTimeout(r, 5));
  assert.equal(T.buka(), 'buka'); assert.deepEqual(diminta, [], 'belum ada AudioContext (belum ada sentuhan): tidak mengunduh');
  assert.equal(T.bunyi('upgPop', { n: 0 }), false); assert.deepEqual(sintetis.splice(0), ['upgPop'], 'belum siap -> bunyi lama'); assert.equal(mulai.length, 0);
  kotak.SUARA.ctx = ctx; gagalkan = true; T.buka(); await tik();
  assert.equal(T.U.status, 'gagal'); assert.equal(diminta.length, 6); assert.equal(T.bunyi('upgSelesai'), false); assert.deepEqual(sintetis.splice(0), ['upgSelesai'], 'gagal muat -> bunyi lama, tanpa galat');
  T.buka(); assert.equal(diminta.length, 6, 'gagal: tidak mencoba ulang terus-menerus (jeda 30 dtk)');
  gagalkan = false; waktu = 31000; assert.equal(kotak.UPG.kirim(2), 'kirim2'); await tik();
  assert.equal(T.U.status, 'siap'); assert.deepEqual(diminta.slice(6).sort(), NAMA.map((n) => 'assets/suara/' + n).sort());
  T.buka(); T.muat(); assert.equal(diminta.length, 12, 'sudah siap: tidak mengunduh lagi');
  assert.equal(T.bunyi('upgDinding', { dur: 1.2 }), true); assert.equal(T.bunyi('upgDinding', { dur: 2.3 }), true);
  for (const n of [0, 1, 2]) assert.equal(T.bunyi('upgPop', { n }), true);
  assert.equal(T.bunyi('upgSelesai'), true); assert.deepEqual(sintetis, [], 'siap: bunyi lama tidak ikut berbunyi');
  assert.deepEqual(mulai.map((m) => m[0].replace('assets/suara/', '')), ['upg-dinding.mp3', 'upg-dinding-panjang.mp3', 'upg-pop-1.mp3', 'upg-pop-2.mp3', 'upg-pop-3.mp3', 'upg-selesai.mp3'], 'pemetaan pemicu -> berkas');
  assert.ok(mulai.every((m) => m[1] === 0.005 && Math.abs(m[2] - 0.007) < 1e-6), 'dijadwalkan 5 ms ke depan; senyap kepala buffer (10 ms di tiruan) dilewati, sisakan 3 ms');
  kotak.UPG.anim = { lewati: true }; assert.equal(T.akhir(true), 'akhirtrue');
  assert.deepEqual(henti.splice(0).map((u) => u.replace('assets/suara/upg-', '')), ['dinding.mp3', 'dinding-panjang.mp3', 'pop-1.mp3', 'pop-2.mp3', 'pop-3.mp3'], 'dilewati: desau + pop dihentikan, penutup dibiarkan');
  kotak.UPG.anim = null; assert.equal(T.naik(3), 'naik3'); assert.deepEqual(henti.splice(0), ['assets/suara/upg-selesai.mp3'], 'animasi baru mulai: penutup lama dihentikan (tidak menumpuk)');
  kotak.UPG.anim = { lewati: false }; T.bunyi('upgDinding', { dur: 1.2 }); T.akhir(true); assert.deepEqual(henti, [], 'animasi selesai sendiri: tidak ada yang dipotong');
  mulai.length = 0; kotak.SUARA.setel.efek = false; assert.equal(T.bunyi('upgPop', { n: 1 }), false); assert.equal(mulai.length, 0, 'Efek suara mati: berkas tidak diputar (bunyi lama juga diam lewat bunyi())');
  kotak.SUARA.setel.efek = true; ctx.state = 'suspended'; assert.equal(T.bunyi('upgPop', { n: 1 }), false); assert.equal(mulai.length, 0, 'context belum running: diam');
});
test('jumlah fungsi Vercel tetap 11 (batas 12): upgrade menumpang /api/belanja + /api/skor; api/_lib/upgrade.js bukan fungsi', () => {
  const hitung = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? (e.name === '_lib' ? 0 : hitung(path.join(d, e.name))) : (/\.js$/.test(e.name) ? 1 : 0)), 0);
  assert.equal(hitung(path.join(ROOT, 'api')), 11);
  assert.match(APPJS, /if \(aksi === 'upgrade'\) return upgradeBeli\(ctx\);/); assert.match(APPJS, /if \(aksi === 'tingkat'\) return tingkatSemua\(ctx\);/);
});
