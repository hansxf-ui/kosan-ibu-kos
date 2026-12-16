'use strict';
/* Tes satu kode Gedung G/H = KOSANBARU (2 Des 2026 — pemilik: "boleh, KOSANBARU aja kodenya").
   Server (api/_lib/app.js + database palsu), klien (daftarPesan / kunciKodeCek VERBATIM dari index.html), statis migrasi.
   Jalankan: node --test tests/kode-satu.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../api/_lib/inti');
const { buatApp, KUNCI_GH, KUNCI_LAMA, KUNCI_CD, KUNCI_EF } = require('../api/_lib/app');
const { buatFakeDb } = require('./fake-db');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261202_kode_satu.sql'), 'utf8');
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const RAHASIA = 'uji-'.repeat(10);
const H = { 'content-type': 'application/json', host: 'kosan.test', origin: 'https://kosan.test', 'sec-fetch-site': 'same-origin' };
let nIp = 0;
const post = (body) => ({ method: 'POST', headers: H, body, ip: '36.80.' + (++nIp % 250) + '.' + (1 + (nIp >> 8)) });
const orang = (room, name) => ({ room, name: name || ('p' + room), gender: 'Cewek', pin: '246810' });
const rentang = (lo, hi) => { const a = []; for (let r = lo; r <= hi; r++) a.push(orang(r)); return a; };
function siapkan(penghuni, buka) {
  const jam = Date.parse('2026-12-02T08:00:00Z');
  const db = buatFakeDb({ penghuni, sekarang: () => jam, gedungGhBuka: buka });
  return { db, app: buatApp({ db, rahasia: RAHASIA, sekarang: () => jam }) };
}
const body = (username, kunci) => ({ username, gender: 'cewek', kunci, pin: '975310', ingat: false });
const sidik = (db, lo, hi) => JSON.stringify(db._lama.filter((x) => x.room >= lo && x.room <= hi).map((x) => [x.room, x.name, x.gender, x.pin_hash]));

test('kode satu: daftar kunci G/H = KOSANBARU + KOSANG + KOSANH; kunci lama A-F terdaftar', () => {
  assert.deepEqual(KUNCI_GH, ['KOSANBARU', 'KOSANG', 'KOSANH']);
  assert.deepEqual(KUNCI_LAMA, ['KOSAN', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF']);
  assert.ok(KUNCI_CD.indexOf('KOSANBARU') === -1 && KUNCI_EF.indexOf('KOSANBARU') === -1);
});

test('kode satu: bendera tertutup -> KOSANBARU ditolak "gedung belum dibuka", tanpa baris baru, tidak ke fungsi lama', async () => {
  const { app, db } = siapkan(rentang(1, 60), false);
  for (const k of ['KOSANBARU', ' kosanbaru ', 'KosanBaru']) {
    const r = await app.daftar(post(body('baru', k)));
    assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.pesan, /gedung belum dibuka/);
  }
  assert.equal(db._lama.length, 60); assert.ok(!db._panggilan.includes('register'), 'KOSANBARU tidak lagi lewat kosan_register lama');
});

test('kode satu: G kosong -> K61; huruf kecil + spasi tepi diterima; penghuni lama K1-60 tidak berubah', async () => {
  const { app, db } = siapkan(rentang(1, 60), true);
  const awal = sidik(db, 1, 60);
  const a = await app.daftar(post(body('satu', 'KOSANBARU'))); assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(a.body.room, 61);
  const b = await app.daftar(post(body('dua', '  kosanbaru '))); assert.equal(b.status, 200, JSON.stringify(b.body)); assert.equal(b.body.room, 62);
  const c = await app.daftar(post(body('tiga', 'KosanBaru'))); assert.equal(c.status, 200); assert.equal(c.body.room, 63);
  assert.equal(sidik(db, 1, 60), awal); assert.equal(db._lama.filter((x) => x.room >= 11 && x.room <= 20).length, 10);
  assert.ok(!db._panggilan.includes('register'));
});

test('kode satu: G penuh -> K71; G + H penuh -> kosan penuh', async () => {
  const { app, db } = siapkan(rentang(1, 70), true);
  const a = await app.daftar(post(body('hsatu', 'KOSANBARU'))); assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(a.body.room, 71);
  for (let r = 72; r <= 80; r++) db._lama.push({ room: r, name: 'h' + r, gender: 'Cowok', pin_hash: I.pinHash('111111'), gagal: 0, kunci: 0 });
  for (const k of ['KOSANBARU', 'KOSANG', 'KOSANH']) {
    const p = await app.daftar(post(body('telat', k))); assert.equal(p.status, 400); assert.equal(p.body.pesan, 'gedung baru belum dibuka'); /* 11 Des: I/J kosong + bendera gedung_ij_open tertutup */
  }
  assert.equal(db._lama.length, 80);
});

test('kode satu: KOSANG saat G penuh -> H; KOSANH saat H penuh -> G; KOSANH biasa -> K71', async () => {
  let s = siapkan(rentang(1, 70), true);
  let r = await s.app.daftar(post(body('ga', 'KOSANG'))); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.room, 71);
  s = siapkan(rentang(1, 60).concat(rentang(71, 80)), true);
  r = await s.app.daftar(post(body('ha', 'kosanh'))); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.room, 61);
  s = siapkan(rentang(1, 60), true);
  r = await s.app.daftar(post(body('hb', 'KOSANH'))); assert.equal(r.status, 200); assert.equal(r.body.room, 71);
  r = await s.app.daftar(post(body('gb', 'KOSANG'))); assert.equal(r.status, 200); assert.equal(r.body.room, 61);
});

test('kode satu: kode gedung lama yang penuh -> "gedung lama penuh" (bukan kunci salah); G/H ikut penuh -> pesan RPC apa adanya', async () => {
  let s = siapkan(rentang(1, 60), true);
  for (const k of ['KOSAN', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'kosane ']) {
    const r = await s.app.daftar(post(body('lama', k)));
    assert.equal(r.status, 400, k); assert.equal(r.body.galat, 'daftar_ditolak'); assert.equal(r.body.pesan, 'gedung lama penuh', k);
  }
  assert.equal(s.db._lama.length, 60);
  s = siapkan(rentang(1, 60), false); /* bendera tertutup: pesan sama (kamar G/H memang kosong) */
  let r = await s.app.daftar(post(body('lama', 'KOSANE'))); assert.equal(r.body.pesan, 'gedung lama penuh');
  s = siapkan(rentang(1, 80), true);
  r = await s.app.daftar(post(body('lama', 'KOSANE'))); assert.equal(r.status, 400); assert.equal(r.body.pesan, 'gedung baru belum dibuka'); /* 11 Des: 80 terisi, I/J kosong + tertutup */
  /* gedung lama yang BELUM penuh tetap menerima seperti biasa */
  s = siapkan(rentang(1, 40), true);
  r = await s.app.daftar(post(body('masihbisa', 'KOSANE'))); assert.equal(r.status, 200); assert.equal(r.body.room, 41);
});

test('kode satu: kode ngawur -> kunci salah (server)', async () => {
  const { app, db } = siapkan(rentang(1, 60), true);
  for (const k of ['NGAWUR', 'KOSANK', 'KOSAN BARU', 'KOSANBARUU', 'KOSANI', 'KOSANJ', 'LOTUS99'] /* kode lama KOSANI/KOSANJ kini salah */) {
    const r = await app.daftar(post(body('iseng', k))); assert.equal(r.status, 400, k); assert.match(r.body.pesan, /kunci salah/i, k);
  }
  const r = await app.daftar(post(body('iseng', '   '))); assert.equal(r.status, 400); assert.equal(r.body.galat, 'kunci_salah');
  assert.equal(db._lama.length, 60);
});

test('kode satu: klien — pesan baru, pesan salah, dan daftar kode tetap utuh (klaim Kunci Kamar tidak rusak)', () => {
  const kode = HTML.slice(HTML.indexOf('var KUNCI_KODE_LIST = '), HTML.indexOf('function kunciKlaimKode('));
  const K = new Function('function normalize(n) { return String(n).trim().toLowerCase(); }\n' + fungsi('daftarPesan') + kode + '\nreturn { daftarPesan, kunciKodeCek, KUNCI_KODE_LIST };')();
  assert.equal(K.daftarPesan('x', 'gedung lama penuh'), 'Gedung itu udah penuh. Kamar kosong ada di gedung baru, kodenya di caption terbaru @ibu__kos.');
  assert.equal(K.daftarPesan('x', 'kunci salah'), 'Kode kunci salah, cek lagi kode di caption terbaru @ibu__kos.');
  assert.match(K.daftarPesan('x', 'gedung belum dibuka'), /belum dibuka/);
  assert.match(K.daftarPesan('x', 'kosan penuh'), /100 kamar terisi semua/);
  /* Gedung I & J (11 Des): pesan baru — 'gedung baru belum dibuka' HARUS dicek sebelum 'gedung belum dibuka' (substring) */
  assert.equal(K.daftarPesan('x', 'gedung baru belum dibuka'), 'Gedung lama udah penuh. Gedung baru (Kamar 81–100) belum dibuka — tunggu video terbaru @ibu__kos ya.');
  assert.equal(K.daftarPesan('x', 'gedung belum dibuka'), 'Gedung ini belum dibuka — tunggu video terbaru @ibu__kos ya.');
  assert.match(K.daftarPesan('x', 'Gedung I penuh'), /Kamar 81–90 terisi semua\) — kode Gedung J/); assert.match(K.daftarPesan('x', 'Gedung J penuh'), /Kamar 91–100 terisi semua\) — kode Gedung I/);
  assert.match(K.daftarPesan('x', 'nama sudah terdaftar'), /sudah dipakai/);
  assert.deepEqual(K.KUNCI_KODE_LIST, ['KOSAN', 'KOSANBARU', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF', 'KOSANG', 'KOSANH', 'LOTUS100']);
  for (const k of ['KOSANBARU', ' kosanbaru ', 'kosang', 'KOSANH', 'KOSAN', 'kosanf', 'LOTUS100', ' lotus100 ']) assert.ok(K.kunciKodeCek(k), k);
  for (const k of ['', 'NGAWUR', 'KOSAN BARU', 'KOSANK', 'KOSANI', 'KOSANJ', 'LOTUS99']) assert.ok(!K.kunciKodeCek(k), k);
  const pesan = fungsi('daftarPesan');
  assert.doesNotMatch(pesan.slice(pesan.indexOf('gedung lama penuh'), pesan.indexOf('gedung lama penuh') + 260), /KOSAN[A-Z]/, 'kode tidak ditulis di pesan');
  assert.match(fungsi('kunciKlaimKode'), /kunciKodeCek\(kode\)/);
});

test('kode satu: migrasi hanya mengganti kosan_register_gh, idempoten, tidak menyentuh bendera/tabel/data', () => {
  assert.equal((SQL.match(/CREATE OR REPLACE FUNCTION/g) || []).length, 1);
  assert.match(SQL, /CREATE OR REPLACE FUNCTION public\.kosan_register_gh\(p_name text, p_gender text, p_key text, p_pin_hash text, p_room smallint\)/);
  const tanpaKomentar = SQL.replace(/--.*$/gm, '');
  assert.doesNotMatch(tanpaKomentar, /\b(alter|drop|create table|truncate|delete from|update )\b/i);
  assert.doesNotMatch(tanpaKomentar, /insert into (?!kosan_residents \(room, name, gender, pin_hash\))/i);
  assert.match(tanpaKomentar, /gedung_gh_open'\), false\) then\s+raise exception 'gedung belum dibuka'/);
  assert.match(tanpaKomentar, /is distinct from 'KOSANBARU' and v_key is distinct from 'KOSANG' and v_key is distinct from 'KOSANH'/);
  assert.match(tanpaKomentar, /revoke all on function public\.kosan_register_gh\(text, text, text, text, smallint\) from public, anon, authenticated/);
  assert.match(tanpaKomentar, /grant execute on function public\.kosan_register_gh\(text, text, text, text, smallint\) to service_role/);
  assert.match(tanpaKomentar, /^\s*begin;/m); assert.match(tanpaKomentar, /commit;\s*$/);
});
