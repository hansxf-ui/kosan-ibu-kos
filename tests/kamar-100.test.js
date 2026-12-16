'use strict';
/* Tes kapasitas 100 kamar (11 Des 2026) — Gedung I (K81-90) + Gedung J (K91-100).
   Aturan kapasitas 24 Nov: SEMUA fitur lama diuji SEBAGAI PENGHUNI kamar 81 / 90 / 91 / 100 (bukan cuma daftar/masuk),
   + batas server 100/101, pendaftaran LOTUS100 (kode final pemilik 16 Des) di belakang bendera gedung_ij_open,
   tiga cabang pesan 'penuh', dan pemeriksaan statis migrasi supabase/migrations/20261211_kamar_100.sql.
   Hanya sisi server (buatApp + database palsu + berkas api/migrasi) — tidak membaca index.html.
   Jalankan: node --test tests/kamar-100.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../api/_lib/inti');
const K = require('../api/_lib/kerja');
const KK = require('../api/_lib/kerjakota');
const UG = require('../api/_lib/upgrade');
const APP = require('../api/_lib/app');
const { buatApp, JUMLAH_KAMAR, KUNCI_IJ, KUNCI_GH, KUNCI_LAMA } = APP;
const { buatFakeDb } = require('./fake-db');

const ROOT = path.join(__dirname, '..');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261211_kamar_100.sql'), 'utf8');
const SQL_KODE = SQL.replace(/--[^\n]*/g, '');
const APPJS = fs.readFileSync(path.join(ROOT, 'api/_lib/app.js'), 'utf8');
const DBJS = fs.readFileSync(path.join(ROOT, 'api/_lib/db.js'), 'utf8');
const RAHASIA = 'rahasia-uji-'.repeat(4);
const BARU = [
  { room: 81, name: 'indah', gender: 'Cewek', pin: '112233' }, { room: 90, name: 'iwan', gender: 'Cowok', pin: '223344' },
  { room: 91, name: 'jihan', gender: 'Cewek', pin: '334455' }, { room: 100, name: 'joko', gender: 'Cowok', pin: '445566' }
];
const PENGHUNI = [{ room: 1, name: 'satu', gender: 'Cewek', pin: '975310' }, { room: 80, name: 'hadi', gender: 'Cowok', pin: '665544' }].concat(BARU);
const H = { 'content-type': 'application/json', host: 'kosan.test', origin: 'https://kosan.test', 'sec-fetch-site': 'same-origin' };
const post = (body, token, ip) => ({ method: 'POST', headers: Object.assign({}, H, token ? { cookie: '__Host-kosan_sesi=' + token } : {}), body, ip: ip || '36.80.1.23' });
const get = (token) => ({ method: 'GET', headers: token ? { cookie: '__Host-kosan_sesi=' + token } : {}, ip: '36.80.1.23' });
function siapkan(o) {
  let jam = Date.parse('2026-12-12T03:00:00Z'); /* Sabtu 12 Des 10.00 WIB */
  const db = buatFakeDb(Object.assign({ penghuni: PENGHUNI, sekarang: () => jam }, o || {}));
  const app = buatApp({ db, rahasia: RAHASIA, sekarang: () => jam });
  return { db, app, majukan: (ms) => { jam += ms; }, setel: (iso) => { jam = Date.parse(iso); }, jam: () => jam };
}
const tokenDari = (r) => r.cookies.find((c) => c.startsWith('__Host-kosan_sesi=')).split(';')[0].split('=')[1];
async function login(app, username, pin) {
  const r = await app.masuk(post({ username, pin, ingat: true }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return tokenDari(r);
}
const rentang = (a, b) => { const o = []; for (let r = a; r <= b; r++) o.push({ room: r, name: 'p' + r, gender: r % 2 ? 'Cewek' : 'Cowok', pin: '111111' }); return o; };
const daftarBody = (username, kunci) => ({ username, gender: 'cewek', kunci, pin: '975310', ingat: false });
const jpg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(100, 0x11)]);
const jawabBenar = (id, s) => (id === 'barista' ? s.resep + '|' + Math.round(s.zona * 1000) : (id === 'resepsionis' ? s.no + '|' + s.total : s.gaya));

/* ---------- batas server ---------- */
test('kamar 100: JUMLAH_KAMAR 100; KUNCI_IJ diekspor; kunci lama tidak berubah', () => {
  assert.equal(JUMLAH_KAMAR, 100);
  assert.deepEqual(KUNCI_IJ, ['LOTUS100']);
  assert.deepEqual(KUNCI_GH, ['KOSANBARU', 'KOSANG', 'KOSANH']); assert.deepEqual(KUNCI_LAMA, ['KOSAN', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF']);
  for (const k of KUNCI_IJ) assert.ok(KUNCI_GH.indexOf(k) === -1 && KUNCI_LAMA.indexOf(k) === -1 && APP.KUNCI_CD.indexOf(k) === -1 && APP.KUNCI_EF.indexOf(k) === -1, k + ' tidak bentrok');
});

test('kamar 100: masuk kamar — K100 sah (200), K101 / 0 / 1000 / pecahan ditolak 400 (format), kamar orang lain 403', async () => {
  const S = siapkan();
  for (const p of BARU) {
    const tok = await login(S.app, p.name, p.pin);
    assert.equal((await S.app.kamarMasuk(post({ room: p.room, pin: p.pin }, tok))).status, 200, 'K' + p.room);
    assert.equal((await S.app.kamarMasuk(post({ room: p.room === 100 ? 99 : 100, pin: p.pin }, tok))).status, 403, 'kamar lain dalam rentang');
    for (const r of [101, 0, 1000, 81.5, '81', -1]) { const x = await S.app.kamarMasuk(post({ room: r, pin: p.pin }, tok)); assert.equal(x.status, 400, 'kamar ' + r); assert.equal(x.body.galat, 'format'); }
    assert.equal((await S.app.kamarMasuk(post({ room: p.room, pin: '000000' }, tok))).status, 401, 'PIN salah');
  }
});

test('kamar 100: gerbang PIN kamar 3 digit — kunci sesudah 5 salah, dan sesudah sepi hitungan lama kamar 100 ikut bersih (pola pin:[0-9]{1,3})', async () => {
  const S = siapkan(), tok = await login(S.app, 'joko', '445566');
  const p = S.db._lama.find((x) => x.room === 100);
  for (let i = 0; i < 4; i++) assert.equal((await S.app.kamarMasuk(post({ room: 100, pin: '000000' }, tok))).status, 401);
  assert.equal(p.gagal, 4, 'hitungan salah PIN kamar 100 tercatat');
  S.majukan(APP.GERBANG.jendelaDetik * 1000 + 1000); /* sepi lebih dari jendela */
  assert.equal((await S.app.kamarMasuk(post({ room: 100, pin: '445566' }, tok))).status, 200);
  S.majukan(APP.GERBANG.jendelaDetik * 1000 + 1000);
  assert.equal((await S.app.kamarMasuk(post({ room: 100, pin: '000000' }, tok))).status, 401);
  assert.equal(p.gagal, 1, 'sesudah sepi hitungan mulai dari nol lagi (tidak menumpuk dari yang lama)');
  /* bukti pola: hitungan lama dibuang saat gerbang kamar 100 sepi, sama seperti kamar 2 digit */
  p.gagal = 4; S.majukan(APP.GERBANG.jendelaDetik * 1000 + 1000);
  await S.app.kamarMasuk(post({ room: 100, pin: '000000' }, tok)); assert.equal(p.gagal, 1, 'K100: 4 lama dibuang, 1 baru');
  const q = S.db._lama.find((x) => x.room === 90), tok90 = await login(S.app, 'iwan', '223344');
  q.gagal = 4; S.majukan(APP.GERBANG.jendelaDetik * 1000 + 1000); await S.app.kamarMasuk(post({ room: 90, pin: '000000' }, tok90)); assert.equal(q.gagal, 1, 'K90 berperilaku sama');
});

test('kamar 100: daftar tingkat (plakat) menerima kamar 81..100, membuang 101', async () => {
  const S = siapkan();
  S.db.upgradeDaftar = async () => ({ 80: 1, 81: 3, 100: 2, 101: 3, 0: 1 });
  assert.deepEqual((await S.app.skor(post({ aksi: 'tingkat' }))).body, { kamar: { 80: 1, 81: 3, 100: 2 } });
});

/* ---------- pendaftaran I/J ---------- */
test('daftar I/J: bendera gedung_ij_open tertutup (bawaan) -> LOTUS100 ditolak "gedung belum dibuka", tidak ada baris baru', async () => {
  const S = siapkan({ penghuni: rentang(1, 80) });
  assert.equal(S.db._bendera.gedung_ij_open, false);
  for (const k of ['LOTUS100', ' lotus100 ', 'Lotus100']) {
    const r = await S.app.daftar(post(daftarBody('baru', k)));
    assert.equal(r.status, 400, k); assert.equal(r.body.galat, 'daftar_ditolak'); assert.equal(r.body.pesan, 'gedung belum dibuka', k);
  }
  assert.equal(S.db._lama.length, 80); assert.ok(S.db._panggilan.includes('registerIj'));
  for (const f of ['register', 'registerCd', 'registerEf', 'registerGh']) assert.ok(!S.db._panggilan.includes(f), f + ' tidak dipanggil');
});

test('daftar I/J: bendera terbuka -> LOTUS100 = K81.. berurutan; langsung dapat sesi + bisa masuk kamar; nama unik lintas gedung', async () => {
  const S = siapkan({ penghuni: rentang(1, 80), gedungIjBuka: true });
  const a = await S.app.daftar(post(daftarBody('Indah', ' lotus100 '))); assert.equal(a.status, 200, JSON.stringify(a.body)); assert.deepEqual(a.body, { room: 81, name: 'indah', gender: 'cewek' });
  assert.equal((await S.app.sesi(get(tokenDari(a)))).body.room, 81);
  assert.equal((await S.app.kamarMasuk(post({ room: 81, pin: '975310' }, tokenDari(a)))).status, 200);
  const b = await S.app.daftar(post(daftarBody('jihan', 'LOTUS100'))); assert.equal(b.status, 200); assert.equal(b.body.room, 82);
  const c = await S.app.daftar(post(daftarBody('iwan', 'LOTUS100'))); assert.equal(c.body.room, 83, 'kamar kosong terendah');
  const d = await S.app.daftar(post(daftarBody('INDAH', 'LOTUS100'))); assert.equal(d.status, 400); assert.match(d.body.pesan, /nama sudah terdaftar/);
  const e = await S.app.daftar(post(daftarBody('p5', 'LOTUS100'))); assert.equal(e.status, 400); assert.match(e.body.pesan, /nama sudah terdaftar/, 'nama penghuni gedung lama');
  assert.ok(await login(S.app, 'indah', '975310')); assert.ok(await login(S.app, 'jihan', '975310'));
  assert.equal(S.db._t.log.filter((x) => x.peristiwa === 'setup' && x.room >= 81).length, 3, 'log perangkat tercatat');
});

test('daftar I/J: I penuh -> LOTUS100 jatuh ke J; J penuh -> LOTUS100 isi I; dua-duanya penuh -> "kosan penuh" (100 kamar)', async () => {
  let S = siapkan({ penghuni: rentang(1, 90), gedungIjBuka: true });
  let r = await S.app.daftar(post(daftarBody('telat', 'LOTUS100'))); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.room, 91);
  S = siapkan({ penghuni: rentang(1, 80).concat(rentang(91, 100)), gedungIjBuka: true });
  r = await S.app.daftar(post(daftarBody('telat', 'LOTUS100'))); assert.equal(r.status, 200); assert.equal(r.body.room, 81);
  S = siapkan({ penghuni: rentang(1, 99), gedungIjBuka: true });
  r = await S.app.daftar(post(daftarBody('terakhir', 'LOTUS100'))); assert.equal(r.status, 200); assert.equal(r.body.room, 100, 'kamar ke-100');
  assert.equal(S.db._lama.length, 100);
  for (const k of ['LOTUS100', 'lotus100']) { r = await S.app.daftar(post(daftarBody('kelebihan', k))); assert.equal(r.status, 400); assert.equal(r.body.pesan, 'kosan penuh', k); }
  assert.equal(S.db._lama.length, 100); assert.ok(S.db._lama.every((x) => x.room >= 1 && x.room <= 100));
});

test('daftar I/J: kunci gedung lain / ngawur / kode lama tidak pernah menghasilkan kamar 81-100; LOTUS100 tidak dilayani fungsi lama', async () => {
  const S = siapkan({ penghuni: rentang(1, 80), gedungIjBuka: true, gedungGhBuka: true });
  for (const k of ['KOSAN', 'KOSANBARU', 'KOSANC', 'KOSANE', 'KOSANG', 'KOSANH', 'KOSANI', 'KOSANJ', 'LOTUS99', 'LOTUS 100']) {
    const r = await S.app.daftar(post(daftarBody('coba', k))); assert.equal(r.status, 400, k);
  }
  assert.equal(S.db._lama.length, 80); assert.ok(!S.db._panggilan.includes('registerIj'));
});

/* ---------- pesan penuh: tiga cabang ---------- */
test('pesan penuh: kunci gedung lama (A-F dan G/H) penuh + I/J kosong + bendera BUKA -> "gedung lama penuh"', async () => {
  const S = siapkan({ penghuni: rentang(1, 80), gedungIjBuka: true, gedungGhBuka: true });
  for (const k of ['KOSAN', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'KOSANBARU', 'KOSANG', 'KOSANH', ' kosanbaru ']) {
    const r = await S.app.daftar(post(daftarBody('lama', k)));
    assert.equal(r.status, 400, k); assert.equal(r.body.galat, 'daftar_ditolak'); assert.equal(r.body.pesan, 'gedung lama penuh', k);
  }
  assert.equal(S.db._lama.length, 80);
});
test('pesan penuh: sama, tapi bendera TERTUTUP -> persis "gedung baru belum dibuka"; gagal baca bendera = dianggap tertutup', async () => {
  let S = siapkan({ penghuni: rentang(1, 80), gedungGhBuka: true });
  for (const k of ['KOSAN', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'KOSANBARU', 'KOSANG', 'KOSANH']) {
    const r = await S.app.daftar(post(daftarBody('lama', k)));
    assert.equal(r.status, 400, k); assert.equal(r.body.galat, 'daftar_ditolak'); assert.equal(r.body.pesan, 'gedung baru belum dibuka', k);
  }
  S = siapkan({ penghuni: rentang(1, 80), gedungGhBuka: true, gedungIjBuka: true }); S.db._t.benderaRusak = true;
  let r = await S.app.daftar(post(daftarBody('lama', 'KOSANBARU'))); assert.equal(r.status, 400); assert.equal(r.body.pesan, 'gedung baru belum dibuka');
  /* I/J terisi sebagian (masih ada kosong) -> tetap diarahkan */
  S = siapkan({ penghuni: rentang(1, 99), gedungGhBuka: true, gedungIjBuka: true });
  r = await S.app.daftar(post(daftarBody('lama', 'KOSANE'))); assert.equal(r.body.pesan, 'gedung lama penuh');
});
test('pesan penuh: 100 kamar terisi -> pesan RPC diteruskan apa adanya (bendera buka maupun tutup); bendera tidak dibaca', async () => {
  for (const buka of [true, false]) {
    const S = siapkan({ penghuni: rentang(1, 100), gedungGhBuka: true, gedungIjBuka: buka });
    for (const k of ['KOSANBARU', 'KOSANG', 'KOSANH', 'KOSANC', 'KOSANE']) { const r = await S.app.daftar(post(daftarBody('lama', k))); assert.equal(r.status, 400, k); assert.match(r.body.pesan, /kosan penuh/, k); }
    const r = await S.app.daftar(post(daftarBody('lama', 'KOSAN'))); assert.equal(r.status, 400); assert.match(r.body.pesan, /penuh/); assert.notEqual(r.body.pesan, 'gedung lama penuh'); assert.notEqual(r.body.pesan, 'gedung baru belum dibuka');
    assert.ok(!S.db._panggilan.includes('gedungIjBuka'));
  }
});
test('pesan penuh: perilaku 2 Des dipertahankan — kode A-F penuh selagi G/H masih kosong -> "gedung lama penuh" (tanpa membaca bendera I/J); galat lain tidak diubah', async () => {
  let S = siapkan({ penghuni: rentang(1, 60), gedungGhBuka: true });
  let r = await S.app.daftar(post(daftarBody('lama', 'KOSANE'))); assert.equal(r.body.pesan, 'gedung lama penuh'); assert.ok(!S.db._panggilan.includes('gedungIjBuka'));
  S = siapkan({ penghuni: rentang(1, 80) });
  r = await S.app.daftar(post(daftarBody('p7', 'KOSANBARU'))); assert.equal(r.status, 400); /* gh tertutup -> pesan gerbang G/H, bukan pesan penuh */
  assert.equal(r.body.pesan, 'gedung belum dibuka');
  r = await S.app.daftar(post(daftarBody('lama', 'NGAWUR'))); assert.match(r.body.pesan, /kunci salah/);
});

/* ---------- SEMUA fitur lama sebagai penghuni kamar 81 / 90 / 91 / 100 ---------- */
async function semuaFitur(S, p) {
  const { name: nama, pin, room } = p, k = room + '|' + nama, ket = 'K' + room, o = {};
  const tok = await login(S.app, nama, pin);
  /* sesi + masuk kamar (PIN) */
  const s = await S.app.sesi(get(tok)); assert.equal(s.status, 200, ket); assert.deepEqual(s.body, { room, name: nama, gender: p.gender === 'Cowok' ? 'cowok' : 'cewek' }, ket);
  assert.equal((await S.app.kamarMasuk(post({ room, pin }, tok))).status, 200, ket + ' masuk kamar');
  /* dompet awal */
  let d = await S.app.dompet(get(tok)); assert.equal(d.status, 200, ket); assert.equal(d.body.saldo, 0, ket);
  /* kerja kampung: kafe, warung, laundry (3 shift/hari, jeda 10 menit) lalu ronda malam besoknya */
  let harap = 0;
  const shift = async (id) => {
    assert.equal((await S.app.kerja(post({ aksi: 'daftar', pekerjaan: id }, tok))).status, 200, ket + ' daftar ' + id);
    const m = await S.app.kerja(post({ aksi: 'mulai', pekerjaan: id }, tok)); assert.equal(m.status, 200, ket + ' mulai ' + id + ' ' + JSON.stringify(m.body));
    S.majukan(110000);
    const sel = await S.app.kerja(post({ aksi: 'selesai', shift: m.body.shift, hasil: { benar: K.PEKERJAAN[id].pesanan, salah: 0, cepat: 1 } }, tok));
    assert.equal(sel.status, 200, ket + ' selesai ' + id + ' ' + JSON.stringify(sel.body));
    assert.equal(sel.body.gaji + sel.body.tip, K.PEKERJAAN[id].gaji[0] + K.PEKERJAAN[id].tipMaks, ket + ' upah ' + id);
    harap += sel.body.gaji + sel.body.tip; assert.equal(sel.body.saldo, harap, ket + ' saldo sesudah ' + id);
    S.majukan(K.BATAS_KERJA.jedaDetik * 1000 + 1000);
  };
  for (const id of ['kafe', 'warung', 'laundry']) await shift(id);
  const m4 = await S.app.kerja(post({ aksi: 'mulai', pekerjaan: 'kafe' }, tok)); assert.equal(m4.status, 409, ket); assert.equal(m4.body.galat, 'batas_hari', ket + ' batas 3 shift/hari tetap berlaku');
  const siang = await S.app.kerja(post({ aksi: 'daftar', pekerjaan: 'ronda' }, tok)); assert.equal(siang.status, 200, ket);
  S.setel('2026-12-13T03:00:00Z'); assert.equal((await S.app.kerja(post({ aksi: 'mulai', pekerjaan: 'ronda' }, tok))).body.galat, 'belum_buka', ket + ' ronda siang ditolak');
  S.setel('2026-12-13T14:00:00Z'); /* 21.00 WIB */ await shift('ronda');
  /* kerja Kota: barista + resepsionis + pramuniaga (hari berikutnya) */
  S.setel('2026-12-14T03:00:00Z');
  for (const id of ['barista', 'resepsionis', 'pramuniaga']) {
    assert.equal((await S.app.kerja(post({ aksi: 'daftar', pekerjaan: id }, tok))).status, 200, ket + ' daftar ' + id);
    const m = await S.app.kerja(post({ aksi: 'mulai', pekerjaan: id }, tok)); assert.equal(m.status, 200, ket + ' mulai ' + id + ' ' + JSON.stringify(m.body));
    const soal = KK.kkSoal(id, m.body.benih, m.body.pangkat); S.majukan(75000);
    const sel = await S.app.kerja(post({ aksi: 'selesai', shift: m.body.shift, jawab: soal.map((q) => [jawabBenar(id, q), KK.kkCepatMs(id, 0) - 300]) }, tok));
    assert.equal(sel.status, 200, ket + ' selesai ' + id + ' ' + JSON.stringify(sel.body)); assert.deepEqual([sel.body.gaji, sel.body.tip], [10500, 6000], ket + ' ' + id);
    harap += 16500; assert.equal(sel.body.saldo, harap, ket);
    S.majukan(K.BATAS_KERJA.jedaDetik * 1000 + 1000);
  }
  assert.equal(S.db._t.dompet.get(k), harap, ket + ' gaji 7 shift masuk dompet');
  o.gaji = harap;
  S.db._t.dompet.set(k, harap + 600000); harap += 600000; /* modal uji untuk belanja mahal (bukan fitur) */
  /* belanja: kafe (habis pakai), aksesori, dekor, butik */
  const busana = Object.keys(K.BUSANA)[0];
  for (const b of ['kopisusu', 'topi_baseball', 'poster', 'cermin', busana]) {
    const item = K.barangDari(b), r = await S.app.belanja(post({ aksi: 'beli', barang: b }, tok));
    assert.equal(r.status, 200, ket + ' beli ' + b + ' ' + JSON.stringify(r.body)); harap -= item.harga; assert.equal(r.body.saldo, harap, ket + ' saldo beli ' + b);
  }
  const dobel = await S.app.belanja(post({ aksi: 'beli', barang: 'poster' }, tok)); assert.equal(dobel.status, 409, ket); assert.equal(dobel.body.galat, 'sudah_punya', ket);
  /* sewa / bayar kos */
  const sw = await S.app.belanja(post({ aksi: 'sewa' }, tok)); assert.equal(sw.status, 200, ket + ' sewa ' + JSON.stringify(sw.body)); harap -= K.SEWA_HARGA; assert.equal(sw.body.saldo, harap, ket);
  assert.equal((await S.app.belanja(post({ aksi: 'sewa' }, tok))).body.galat, 'sudah_lunas', ket);
  /* absen */
  const ab = await S.app.belanja(post({ aksi: 'absen' }, tok)); assert.equal(ab.status, 200, ket + ' absen ' + JSON.stringify(ab.body));
  harap = S.db._t.dompet.get(k); assert.ok(S.db._t.absen.has(k), ket + ' baris absen');
  assert.equal((await S.app.belanja(post({ aksi: 'absen' }, tok))).status, 409, ket + ' absen dobel');
  /* foto profil: minta -> unggah -> selesai -> lihat */
  const mi = await S.app.fotoProfil(post({ aksi: 'minta' }, tok)); assert.equal(mi.status, 200, ket); assert.match(mi.body.unggah, new RegExp('/unggah/' + room + '\\?'), ket + ' kunci objek = nomor kamar');
  S.db._fotoUnggah(room, jpg);
  const fs2 = await S.app.fotoProfil(post({ aksi: 'selesai' }, tok)); assert.equal(fs2.status, 200, ket + ' foto ' + JSON.stringify(fs2.body)); assert.match(fs2.body.url, new RegExp('/foto-profil/' + room + '\\?v='), ket);
  assert.equal((await S.app.fotoProfil(post({ aksi: 'lihat' }, tok))).body.url, fs2.body.url, ket);
  /* arkade: mulai -> kirim, masuk papan */
  const am = await S.app.skor(post({ aksi: 'mulai', game: 'balap' }, tok)); assert.equal(am.status, 200, ket + ' ' + JSON.stringify(am.body));
  S.majukan(40000);
  const ak = await S.app.skor(post({ aksi: 'kirim', tiket: am.body.tiket, skor: 300 }, tok)); assert.equal(ak.status, 200, ket + ' skor ' + JSON.stringify(ak.body)); assert.ok(ak.body.skor > 0, ket);
  assert.ok([...S.db._t.skor.values()].some((x) => x.room === room && x.nama_norm === nama && x.game === 'balap'), ket + ' baris skor');
  /* warna / gaya kamar */
  const gy = await S.app.belanja(post({ aksi: 'gaya', dinding: 'd3', lantai: 'l2', selimut: 's5' }, tok)); assert.equal(gy.status, 200, ket + ' gaya ' + JSON.stringify(gy.body));
  /* tata kamar (tingkat 0) */
  const tata = { kasur: [-3250, -3500, 0], nakas: [-1700, -3130, 0], tv: [-2375, 3500, 2], cermin: [0, -3800, 0] };
  const tt = await S.app.belanja(post({ aksi: 'tata', tata }, tok)); assert.equal(tt.status, 200, ket + ' tata ' + JSON.stringify(tt.body));
  /* upgrade kamar: tingkat 1 -> 2 -> 3 */
  for (let i = 1; i <= 3; i++) {
    const u = await S.app.belanja(post({ aksi: 'upgrade', tingkat: i, harga: UG.UPG_HARGA_BAWAAN[i] }, tok)); assert.equal(u.status, 200, ket + ' upgrade ' + i + ' ' + JSON.stringify(u.body));
    harap -= UG.UPG_HARGA_BAWAAN[i]; assert.equal(S.db._t.dompet.get(k), harap, ket + ' saldo upgrade ' + i);
  }
  assert.equal(S.db._t.upgrade.get(k), 3, ket);
  const tt3 = await S.app.belanja(post({ aksi: 'tata', tata }, tok)); assert.equal(tt3.status, 200, ket + ' tata tingkat 3 ' + JSON.stringify(tt3.body));
  /* dompet akhir: semua tercermin */
  d = (await S.app.dompet(get(tok))).body;
  assert.equal(d.saldo, harap, ket + ' saldo akhir'); assert.equal(d.upgrade.tingkat, 3, ket); assert.equal(d.sewa.lunas, true, ket);
  for (const b of ['topi_baseball', 'poster', 'cermin', busana]) assert.ok(d.barang.includes(b), ket + ' punya ' + b);
  for (const id of ['kafe', 'warung', 'ronda', 'laundry']) assert.equal(d.pekerjaan[id].shift, 1, ket + ' ' + id);
  for (const id of ['barista', 'resepsionis', 'pramuniaga']) assert.equal(d.pekerjaanKota[id].shift, 1, ket + ' ' + id);
  assert.equal(d.absen.total, 1, ket); assert.deepEqual(d.gaya, { dinding: 'd3', lantai: 'l2', selimut: 's5' }, ket); assert.ok(d.tata && d.tata.kasur, ket + ' tata tersimpan');
  assert.ok(d.riwayat.length > 0 && d.riwayat.length <= 10, ket);
  /* tiap tabel tiruan punya baris untuk kamar ini (alarm 24 Nov: penghuni baru 0 baris di tabel fitur) */
  const t = S.db._t;
  assert.ok(t.mutasi.filter((x) => x.room === room).length >= 15, ket + ' mutasi'); assert.equal(t.shift.filter((x) => x.room === room && x.status === 'selesai').length, 7, ket + ' shift');
  assert.equal([...t.pekerjaan.values()].filter((x) => x.room === room).length, 7, ket + ' pekerjaan'); assert.ok(t.barang.get(k).size >= 4, ket + ' barang');
  assert.ok(t.sewa.size >= 1 && [...t.sewa.keys()].some((x) => x.indexOf(k + '|') === 0), ket + ' sewa'); assert.ok(t.foto.has(room), ket + ' foto'); assert.ok(t.gaya.has(k) && t.tata.has(k), ket + ' gaya + tata');
  assert.ok(t.akun.has(room) && t.sesi.some((x) => x.room === room), ket + ' akun + sesi');
  o.kunci = Object.keys(d).sort(); o.selisih = d.saldo - 600000 - o.gaji;
  return { tok, o };
}
for (const p of BARU) {
  test('SEMUA fitur lama sebagai penghuni K' + p.room + ' (' + p.name + '): sesi, PIN kamar, dompet, 4 kerja kampung, 3 kerja Kota, belanja, butik, sewa, absen, foto, arkade, gaya, tata, upgrade 1-3', async () => {
    const S = siapkan(); await semuaFitur(S, p);
    assert.ok(S.db._t.mutasi.every((x) => x.room === p.room), 'tidak menyentuh kamar lain');
  });
}
test('kamar baru berperilaku SAMA dengan kamar lama: hasil K81 / K90 / K91 / K100 = hasil K1 dan K80', async () => {
  const hasil = {};
  for (const p of PENGHUNI) { const S = siapkan(); hasil[p.room] = (await semuaFitur(S, p)).o; }
  for (const p of BARU) { assert.deepEqual(hasil[p.room], hasil[1], 'K' + p.room + ' vs K1'); assert.deepEqual(hasil[p.room], hasil[80], 'K' + p.room + ' vs K80'); }
});

test('Papan Usul di kamar baru: tulis (K81, K100), dukung silang (K90 -> usul K100, K91 -> usul K81, K1 -> usul K100), cabut, tarik; usul sendiri ditolak', async () => {
  const S = siapkan(), tok = {};
  for (const p of PENGHUNI) tok[p.room] = await login(S.app, p.name, p.pin);
  let r = await S.app.skor(post({ aksi: 'usul_tulis', teks: 'Kolam ikan koi' }, tok[81])); assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await S.app.skor(post({ aksi: 'usul_tulis', teks: 'Ruang musik kedap' }, tok[100])); assert.equal(r.status, 200, JSON.stringify(r.body));
  const idDari = (kamar) => S.db._t.usul.find((u) => u.room === kamar && u.status === 'aktif').id;
  for (const [dari, ke] of [[90, 100], [91, 81], [1, 100], [80, 100], [81, 100]]) {
    r = await S.app.skor(post({ aksi: 'usul_dukung', id: idDari(ke), dukung: true }, tok[dari])); assert.equal(r.status, 200, dari + ' -> ' + ke + ' ' + JSON.stringify(r.body));
  }
  r = await S.app.skor(post({ aksi: 'usul_dukung', id: idDari(100), dukung: true }, tok[100])); assert.notEqual(r.status, 200, 'usul sendiri');
  let papan = (await S.app.skor(post({ aksi: 'usul' }, tok[90]))).body;
  assert.deepEqual(papan.usul.map((u) => [u.kamar, u.suara]), [[100, 4], [81, 1]]); assert.equal(papan.kamar, 90); assert.equal(papan.usul[0].aku, true);
  assert.equal((await S.app.skor(post({ aksi: 'usul' }, tok[100]))).body.usul[0].milikku, true);
  r = await S.app.skor(post({ aksi: 'usul_dukung', id: idDari(100), dukung: false }, tok[90])); assert.equal(r.status, 200);
  assert.equal((await S.app.skor(post({ aksi: 'usul' }))).body.usul[0].suara, 3, 'tamu melihat papan');
  r = await S.app.skor(post({ aksi: 'usul_tarik' }, tok[81])); assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual((await S.app.skor(post({ aksi: 'usul' }))).body.usul.map((u) => u.kamar), [100]);
});

test('Papan Usul: 100 kamar masing-masing satu usul -> papan memuat 100 (bukan terpotong 80)', async () => {
  const S = siapkan({ penghuni: rentang(1, 100) });
  for (let r = 1; r <= 100; r++) await S.db.usulTulis({ room: r, nama: 'p' + r, teks: 'Usul kamar ' + r });
  const papan = (await S.app.skor(post({ aksi: 'usul' }))).body;
  assert.equal(papan.usul.length, 100); assert.ok(papan.usul.some((u) => u.kamar === 100) && papan.usul.some((u) => u.kamar === 81));
});

test('aturan kapasitas: tiruan CHECK batas lama (80) membuat K81 gagal 5xx di fitur uang (bug 24 Nov tertangkap); batas 100 lolos; kamar 101 ditolak tiruan fungsi SQL', async () => {
  const S = siapkan({ batasKamar: 80 }), tok = await login(S.app, 'indah', '112233');
  S.db._t.dompet.set('81|indah', 500000);
  await assert.rejects(() => S.app.belanja(post({ aksi: 'beli', barang: 'kopisusu' }, tok)), /check constraint/);
  await assert.rejects(() => S.app.belanja(post({ aksi: 'absen' }, tok)), /check constraint/);
  await assert.rejects(() => S.app.belanja(post({ aksi: 'upgrade', tingkat: 1, harga: UG.UPG_HARGA_BAWAAN[1] }, tok)), /check constraint/);
  await assert.rejects(() => S.app.skor(post({ aksi: 'usul_tulis', teks: 'Kolam ikan koi' }, tok)), /check constraint/);
  const db = buatFakeDb({ penghuni: PENGHUNI });
  for (const f of [() => db.skorKirim({ room: 101, nama: 'x', game: 'balap', minggu: '2026-12-07', skor: 1, hadiah: null }), () => db.gayaSimpan({ room: 101, nama: 'x', dinding: 'd1', lantai: 'l1', selimut: 's1' }),
    () => db.tataSimpan({ room: 101, nama: 'x', tata: null }), () => db.upgradeBeli({ room: 101, nama: 'x', tingkat: 1, harga: 40000 })]) await assert.rejects(f, /kamar tidak valid/);
  for (const f of [() => db.absen({ room: 101, nama: 'x', tanggal: '2026-12-12', hadiah: [1, 1, 1, 1, 1, 1, 1], barang: 'jaket_rajin' }), () => db.usulTulis({ room: 101, nama: 'x', teks: 'Kolam ikan' }), () => db.usulBaca({ room: 101 })]) await assert.rejects(f, /check constraint/);
  await db.skorKirim({ room: 100, nama: 'joko', game: 'balap', minggu: '2026-12-07', skor: 1, hadiah: null }); await db.gayaSimpan({ room: 100, nama: 'joko', dinding: 'd1', lantai: 'l1', selimut: 's1' });
});

/* ---------- server: kode ---------- */
test('kode server: tidak ada lagi batas kamar 80 / hitungan G/H lama sebagai penentu pesan; db.js punya registerIj + gedungIjBuka', () => {
  assert.match(APPJS, /const JUMLAH_KAMAR = 100;/); assert.doesNotMatch(APPJS, /JUMLAH_KAMAR = 80/);
  assert.match(APPJS, /room > JUMLAH_KAMAR/); assert.match(APPJS, /n <= JUMLAH_KAMAR/); assert.match(APPJS, /\.slice\(0, JUMLAH_KAMAR\)\.map/);
  assert.match(APPJS, /KUNCI_IJ\.indexOf\(kunciUp\) !== -1\) await db\.registerIj\(Object\.assign\(args, \{ p_room: null \}\)\)/);
  assert.match(APPJS, /buka \? 'gedung lama penuh' : 'gedung baru belum dibuka'/);
  assert.match(DBJS, /registerIj: \(args\) => rpc\('kosan_register_ij', args\)/);
  assert.match(DBJS, /kosan_config\?key=eq\.gedung_ij_open&select=value/);
});
test('db.js gedungIjBuka: true hanya kalau baris ada dan value === true; baris hilang = false; galat HTTP dilempar', async () => {
  const { buatDb } = require('../api/_lib/db');
  const buat = (status, badan) => buatDb({ url: 'https://x.supabase.co', kunci: 'sb_secret_uji', fetchFn: async (u, o) => { buat.url = u; buat.metode = o.method; return { ok: status < 400, status, text: async () => JSON.stringify(badan) }; } });
  assert.equal(await buat(200, [{ value: true }]).gedungIjBuka(), true);
  assert.equal(buat.url, 'https://x.supabase.co/rest/v1/kosan_config?key=eq.gedung_ij_open&select=value'); assert.equal(buat.metode, 'GET');
  assert.equal(await buat(200, [{ value: false }]).gedungIjBuka(), false); assert.equal(await buat(200, []).gedungIjBuka(), false); assert.equal(await buat(200, [{ value: 'true' }]).gedungIjBuka(), false);
  await assert.rejects(() => buat(503, { message: 'sibuk' }).gedungIjBuka());
  let badan = null; const db = buatDb({ url: 'https://x.supabase.co', kunci: 'sb_secret_uji', fetchFn: async (u, o) => { badan = [u, JSON.parse(o.body)]; return { ok: true, status: 200, text: async () => '81' }; } });
  assert.equal(await db.registerIj({ p_name: 'a', p_room: null }), 81); assert.equal(badan[0], 'https://x.supabase.co/rest/v1/rpc/kosan_register_ij'); assert.equal(badan[1].p_room, null);
});

/* ---------- migrasi SQL (statis; uji nyata di Postgres lokal: denah-perluasan/pg/uji-100.sql) ---------- */
const TABEL = ['kosan_absen', 'kosan_akun', 'kosan_barang', 'kosan_dompet', 'kosan_foto_profil', 'kosan_kamar_gaya', 'kosan_kamar_tata', 'kosan_kamar_upgrade', 'kosan_mutasi',
  'kosan_pekerjaan', 'kosan_residents', 'kosan_sesi', 'kosan_sewa', 'kosan_shift', 'kosan_skor', 'kosan_usul', 'kosan_usul_suara'];
const FUNGSI = ['kosan_absen', 'kosan_gaya_simpan', 'kosan_skor_kirim', 'kosan_tata_simpan', 'kosan_tata_simpan2', 'kosan_upgrade_beli', 'kosan_usul_baca', 'kosan_usul_dukung', 'kosan_usul_tarik', 'kosan_usul_tulis'];
test('migrasi: satu transaksi, 17 tabel ber-CHECK kamar -> 1..100 + pengaman tabel di luar daftar', () => {
  assert.equal((SQL_KODE.match(/^begin;$/gm) || []).length, 1); assert.equal((SQL_KODE.match(/^commit;$/gm) || []).length, 1);
  const blok = SQL_KODE.slice(SQL_KODE.indexOf('do $$'), SQL_KODE.indexOf('end $$;'));
  const daftar = /tabel text\[\] := array\[([^\]]+)\]/.exec(blok)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
  assert.deepEqual(daftar.slice().sort(), TABEL.slice().sort()); assert.equal(daftar.length, 17);
  assert.match(blok, /check \(room >= 1 and room <= 100\)/); assert.match(blok, /\\m\(40\|60\|80\|100\)\\M/);
  assert.match(blok, /raise exception 'masih ada CHECK kamar di luar daftar/);
  /* tiap tabel ber-kolom room di SEMUA berkas migrasi repo ada di daftar (kecuali kosan_perangkat_log yang memang tanpa CHECK kamar) */
  const dir = path.join(ROOT, 'supabase', 'migrations'); const ketemu = new Set();
  for (const f of fs.readdirSync(dir)) { const s = fs.readFileSync(path.join(dir, f), 'utf8'); const re = /create table if not exists public\.(kosan_[a-z_]+)\s*\(([\s\S]*?)\n\);/g; let m; while ((m = re.exec(s))) if (/\broom\b[^,]*check/.test(m[2])) ketemu.add(m[1]); }
  for (const t of ketemu) assert.ok(TABEL.includes(t), t + ' punya CHECK kamar tapi tidak ada di migrasi kamar 100');
});
test('migrasi: 10 fungsi p_room > 100 (tidak ada lagi > 80), usul_baca limit 100, gerbang PIN {1,3}', () => {
  for (const f of FUNGSI) assert.match(SQL_KODE, new RegExp('FUNCTION public\\.' + f + '\\([\\s\\S]*?p_room > 100\\)? then raise exception \'kamar tidak valid\''), f);
  assert.equal((SQL_KODE.match(/p_room > 100/g) || []).length, 10); assert.doesNotMatch(SQL_KODE, /p_room > (40|60|80)\b/);
  assert.match(SQL_KODE, /limit 100\) x\)\)/); assert.doesNotMatch(SQL_KODE, /limit 80\b/);
  assert.match(SQL_KODE, /p_kunci ~ '\^pin:\[0-9\]\{1,3\}\$'/); assert.doesNotMatch(SQL_KODE, /pin:\[0-9\]\{1,2\}/);
  assert.equal((SQL_KODE.match(/CREATE OR REPLACE FUNCTION public\./g) || []).length, 12, '10 fungsi batas + gerbang + register_ij');
  for (const f of ['kosan_register', 'kosan_register_cd', 'kosan_register_ef', 'kosan_register_gh']) assert.doesNotMatch(SQL_KODE, new RegExp('FUNCTION public\\.' + f + '\\('), f + ' tidak disentuh');
  assert.doesNotMatch(SQL_KODE, /\b(truncate|drop table|drop function)\b/i); assert.doesNotMatch(SQL_KODE, /(delete from|update) public\.kosan_residents/); /* data penghuni tidak disentuh */ assert.doesNotMatch(SQL_KODE, /update public\.kosan_(residents|config)/);
});
test('migrasi: bendera gedung_ij_open bawaan false (tidak menimpa) + kosan_register_ij: gerbang, kunci di dua baris tetapan, rentang 81-90 / 91-100, hanya service_role', () => {
  assert.match(SQL_KODE, /insert into public\.kosan_config \(key, value\) values \('gedung_ij_open', false\)\s+on conflict \(key\) do nothing;/);
  const a = SQL_KODE.indexOf('FUNCTION public.kosan_register_ij('), ij = SQL_KODE.slice(a, SQL_KODE.indexOf('$function$;', a));
  assert.ok(a > 0); assert.match(ij, /SECURITY DEFINER/); assert.match(ij, /RETURNS smallint/);
  assert.match(ij, /where key = 'gedung_ij_open'\), false\) then\s+raise exception 'gedung belum dibuka'/);
  assert.match(ij, /c_kunci_i constant text\[\] := array\['LOTUS100'\];/); assert.match(ij, /c_kunci_j constant text\[\] := array\[\]::text\[\];/);
  assert.equal((ij.match(/LOTUS100/g) || []).length, 1, 'kode hanya di satu baris tetapan'); assert.doesNotMatch(ij, /KOSANI|KOSANJ/);
  assert.match(ij, /if v_j then v_lo := 91; v_hi := 100; else v_lo := 81; v_hi := 90; end if;/); assert.match(ij, /if v_j then v_lo := 81; v_hi := 90; else v_lo := 91; v_hi := 100; end if;/);
  assert.match(ij, /generate_series\(81, 100\)/); assert.match(ij, /raise exception 'kosan penuh'/); assert.match(ij, /raise exception 'nama sudah terdaftar'/);
  assert.doesNotMatch(ij, /KOSANG|KOSANH|KOSANBARU|gedung_gh_open|\b(61|70|71|80)\b/);
  assert.match(SQL_KODE, /revoke all on function public\.kosan_register_ij\(text, text, text, text, smallint\) from public, anon, authenticated;/);
  assert.match(SQL_KODE, /grant execute on function public\.kosan_register_ij\(text, text, text, text, smallint\) to service_role;/);
  assert.match(SQL, /LOTUS100, kode final keputusan pemilik/); assert.match(SQL, /update kosan_config set value = true where key = 'gedung_ij_open'/);
  assert.deepEqual(KUNCI_IJ, ['LOTUS100'], 'kunci server = kunci SQL');
});
