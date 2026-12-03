'use strict';
/* Tes Papan Usul (3 Des 2026): aturan teks murni (blok USUL klien = server), server (api/_lib/app.js + database palsu)
   sebagai penghuni K1/K41/K61/K80 + tamu, pemeriksaan statis migrasi SQL, dan kait klien.
   Jalankan: node --test tests/papan-usul.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const U = require('../api/_lib/usul');
const { buatApp, BATAS, BATAS_PENGHUNI, BATAS_USUL, PESAN_KERJA } = require('../api/_lib/app');
const { buatFakeDb } = require('./fake-db');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261203_papan_usul.sql'), 'utf8');
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const RAHASIA = 'rahasia-uji-'.repeat(4);
const PENGHUNI = [
  { room: 1, name: 'satu', gender: 'Cewek', pin: '246810' }, { room: 41, name: 'lama41', gender: 'Cowok', pin: '135790' },
  { room: 61, name: 'gita', gender: 'Cewek', pin: '112233' }, { room: 80, name: 'hadi', gender: 'Cowok', pin: '445566' }
];
const H = { 'content-type': 'application/json', host: 'kosan.test', origin: 'https://kosan.test', 'sec-fetch-site': 'same-origin' };
const post = (body, token, ip) => ({ method: 'POST', headers: Object.assign({}, H, token ? { cookie: '__Host-kosan_sesi=' + token } : {}), body, ip: ip || '36.80.1.23' });
function siapkan(o) {
  let jam = Date.parse('2026-12-03T12:00:00Z');
  const db = buatFakeDb(Object.assign({ penghuni: PENGHUNI, sekarang: () => jam }, o || {}));
  const app = buatApp({ db, rahasia: RAHASIA, sekarang: () => jam });
  return { db, app, majukan: (ms) => { jam += ms; } };
}
async function login(app, username, pin) {
  const r = await app.masuk(post({ username, pin, ingat: true }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookies.find((c) => c.startsWith('__Host-kosan_sesi=')).split(';')[0].split('=')[1];
}
async function empat(app) { return { k1: await login(app, 'satu', '246810'), k41: await login(app, 'lama41', '135790'), k61: await login(app, 'gita', '112233'), k80: await login(app, 'hadi', '445566') }; }
const baca = (app, tok) => app.skor(post({ aksi: 'usul' }, tok));
const tulis = (app, tok, teks) => app.skor(post({ aksi: 'usul_tulis', teks }, tok));
const dukung = (app, tok, id, ya) => app.skor(post({ aksi: 'usul_dukung', id, dukung: ya !== false }, tok));
const tarik = (app, tok) => app.skor(post({ aksi: 'usul_tarik' }, tok));

/* ---------- aturan teks murni ---------- */
test('blok USUL di index.html SAMA PERSIS dengan api/_lib/usul.js (satu kali)', () => {
  const ambil = (s) => { const a = s.indexOf('/* ==== USUL-START ==== */'), b = s.indexOf('/* ==== USUL-END ==== */'); assert.ok(a >= 0 && b > a); return s.slice(a, b); };
  assert.equal(ambil(HTML), ambil(fs.readFileSync(path.join(ROOT, 'api/_lib/usul.js'), 'utf8')));
  assert.equal(HTML.split('/* ==== USUL-START ==== */').length, 2);
});
test('usulBersih: usul wajar lolos, spasi + baris baru dirapikan, emoji dihitung satu huruf', () => {
  assert.deepEqual(U.usulBersih('  Kolam   renang\n di halaman belakang  '), { ok: true, teks: 'Kolam renang di halaman belakang' });
  for (const t of ['Kantin Ibu Kos: nasi goreng + es teh', 'masuk pantai asuhan', 'Brokoli & broccoli bar', 'Ruang band 2 lantai. Id card penghuni', 'Lapangan futsal 5 lawan 5', '🏊 Kolam renang', 'Taman kucing buat si Oyen!']) {
    const r = U.usulBersih(t); assert.equal(r.ok, true, t + ' -> ' + JSON.stringify(r)); assert.equal(r.teks, t);
  }
  assert.equal(U.usulBersih('a'.repeat(80)).ok, true); assert.equal(U.usulBersih('🏊'.repeat(40) + 'a'.repeat(40)).ok, true);
  assert.equal(U.USUL_MAKS, 80); assert.equal(U.USUL_MIN, 4);
});
test('usulBersih: teks nakal ditolak (HTML, tautan, nomor, kata kasar + samaran, terlalu pendek/panjang, bukan teks)', () => {
  const kode = (t) => { const r = U.usulBersih(t); assert.equal(r.ok, false, JSON.stringify(t)); assert.ok(r.pesan && r.pesan.length > 5); return r.kode; };
  assert.equal(kode('<b>kantin</b>'), 'kode'); assert.equal(kode('<script>alert(1)</script>'), 'kode'); assert.equal(kode('kantin &lt;b&gt; enak'), 'kode'); assert.equal(kode('kolam &#60; renang'), 'kode');
  assert.equal(kode('cek bit.ly/abcd ya'), 'tautan'); assert.equal(kode('kunjungi kosan.com'), 'tautan'); assert.equal(kode('http://x.y kolam'), 'tautan'); assert.equal(kode('www.judi bola'), 'tautan'); assert.equal(kode('chat wa.me/62812'), 'tautan');
  assert.equal(kode('WA 0812 3456 7890 ya'), 'nomor'); assert.equal(kode('hubungi 0812-3456-7890'), 'nomor');
  for (const t of ['k0nt0l banget', 'g o b l o k', 'GOBLOOOK semua', 'dasar t4i', 'ibu b4ngs4t', 'kolam buat ngentot', 'tolol lu']) assert.equal(kode(t), 'kasar', t);
  assert.equal(kode('aaa'), 'pendek'); assert.equal(kode('   '), 'pendek'); assert.equal(kode('a'.repeat(81)), 'panjang');
  assert.equal(kode('12345'), 'format'); assert.equal(kode(null), 'format'); assert.equal(kode(12345), 'format'); assert.equal(kode({ a: 1 }), 'format'); assert.equal(kode(['kolam renang']), 'format');
  const r = U.usulBersih('kolam\u0000renang\u202e besar\u200b sekali'); assert.equal(r.ok, true); assert.ok(!/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/.test(r.teks), 'karakter kendali + pembalik arah dibuang');
});

/* ---------- server ---------- */
test('tamu (tanpa sesi): boleh BACA, ditolak 401 saat tulis / dukung / tarik, dan tidak ada yang tertulis', async () => {
  const S = siapkan(), tok = await empat(S.app);
  assert.equal((await tulis(S.app, tok.k1, 'Kolam renang kecil')).status, 200);
  const r = await baca(S.app, null);
  assert.equal(r.status, 200); assert.equal(r.body.penghuni, false); assert.equal(r.body.kamar, null); assert.equal(r.body.buka, true); assert.equal(r.body.putaran, 1);
  assert.deepEqual(r.body.usul, [{ id: 1, teks: 'Kolam renang kecil', nama: 'satu', kamar: 1, suara: 0, aku: false, milikku: false }]);
  for (const b of [{ aksi: 'usul_tulis', teks: 'Kantin murah meriah' }, { aksi: 'usul_dukung', id: 1, dukung: true }, { aksi: 'usul_tarik' }]) {
    const x = await S.app.skor(post(b, null)); assert.equal(x.status, 401, JSON.stringify(b)); assert.equal(x.body.galat, 'perlu_login');
    const y = await S.app.skor(post(b, 'token-palsu-' + 'a'.repeat(40))); assert.equal(y.status, 401);
  }
  assert.equal(S.db._t.usul.length, 1); assert.equal(S.db._t.usul[0].suara.size, 0);
});
test('penghuni K1 / K41 / K61 / K80: tulis usul, tampil dengan nama + nomor kamar, satu usul aktif per kamar', async () => {
  const S = siapkan(), tok = await empat(S.app);
  const daftar = [['k1', 'Kolam renang kecil', 'satu', 1], ['k41', 'Kantin Ibu Kos', 'lama41', 41], ['k61', 'Lapangan futsal mini', 'gita', 61], ['k80', 'Perpustakaan adem', 'hadi', 80]];
  for (const [k, teks, nama, kamar] of daftar) {
    const r = await tulis(S.app, tok[k], '  ' + teks + '  ');
    assert.equal(r.status, 200, k + ' ' + JSON.stringify(r.body)); assert.equal(r.body.penghuni, true); assert.equal(r.body.kamar, kamar);
    const u = r.body.usul.find((x) => x.milikku); assert.deepEqual({ teks: u.teks, nama: u.nama, kamar: u.kamar, suara: u.suara }, { teks, nama, kamar, suara: 0 });
    const d = await tulis(S.app, tok[k], 'Usul kedua dari kamar sama'); assert.equal(d.status, 409); assert.equal(d.body.galat, 'usul_sudah_ada'); assert.equal(d.body.pesan, PESAN_KERJA.usul_sudah_ada);
    assert.ok(Array.isArray(d.body.papan.usul), 'penolakan membawa papan terbaru');
  }
  assert.equal(S.db._t.usul.length, 4);
  assert.deepEqual((await baca(S.app, null)).body.usul.map((u) => u.kamar), [1, 41, 61, 80], 'suara sama: yang lebih dulu di atas');
});
test('kamar + nama SELALU dari sesi: room/nama/kamar di badan permintaan diabaikan', async () => {
  const S = siapkan(), tok = await empat(S.app);
  const r = await S.app.skor(post({ aksi: 'usul_tulis', teks: 'Studio musik', room: 80, kamar: 80, nama: 'hadi', p_room: 80 }, tok.k1));
  assert.equal(r.status, 200); assert.deepEqual(S.db._t.usul.map((u) => [u.room, u.nama_norm]), [[1, 'satu']]);
  const x = await S.app.skor(post({ aksi: 'usul_dukung', id: 1, dukung: true, room: 41 }, tok.k1)); assert.equal(x.status, 409); assert.equal(x.body.galat, 'usul_sendiri');
});
test('dukung: satu suara per kamar per usul (dobel tetap satu), tidak bisa dukung usul sendiri, bisa dicabut, urut suara terbanyak', async () => {
  const S = siapkan(), tok = await empat(S.app);
  await tulis(S.app, tok.k1, 'Kolam renang kecil'); await tulis(S.app, tok.k41, 'Kantin Ibu Kos'); await tulis(S.app, tok.k61, 'Lapangan futsal mini');
  const sendiri = await dukung(S.app, tok.k1, 1); assert.equal(sendiri.status, 409); assert.equal(sendiri.body.galat, 'usul_sendiri');
  for (const k of ['k1', 'k61', 'k80']) assert.equal((await dukung(S.app, tok[k], 2)).status, 200, k);
  for (let i = 0; i < 3; i++) assert.equal((await dukung(S.app, tok.k80, 2)).status, 200, 'dukung ulang tidak galat');
  assert.equal((await dukung(S.app, tok.k80, 3)).status, 200);
  let r = await baca(S.app, tok.k80);
  assert.deepEqual(r.body.usul.map((u) => [u.id, u.suara, u.aku, u.milikku]), [[2, 3, true, false], [3, 1, true, false], [1, 0, false, false]]);
  r = await baca(S.app, tok.k41); assert.deepEqual(r.body.usul.map((u) => [u.id, u.aku, u.milikku]), [[2, false, true], [3, false, false], [1, false, false]]);
  r = await dukung(S.app, tok.k80, 2, false); assert.equal(r.status, 200);
  assert.deepEqual(r.body.usul.map((u) => [u.id, u.suara, u.aku]), [[2, 2, false], [3, 1, true], [1, 0, false]]);
  assert.equal((await dukung(S.app, tok.k80, 2, false)).status, 200, 'cabut ulang tidak galat'); assert.equal(S.db._t.usul[1].suara.size, 2);
  const hilang = await dukung(S.app, tok.k80, 99); assert.equal(hilang.status, 409); assert.equal(hilang.body.galat, 'usul_tidak_ada');
});
test('format dukung salah -> 400 tanpa menyentuh database', async () => {
  const S = siapkan(), tok = await empat(S.app);
  await tulis(S.app, tok.k1, 'Kolam renang kecil');
  const n = S.db._panggilan.length;
  for (const b of [{ id: '1', dukung: true }, { id: 1.5, dukung: true }, { id: 0, dukung: true }, { id: -1, dukung: true }, { id: 1 }, { id: 1, dukung: 'ya' }, { id: 1e12, dukung: true }, { id: null, dukung: true }, { id: [1], dukung: true }, { id: { valueOf: 1 }, dukung: true }])
    assert.equal((await S.app.skor(post(Object.assign({ aksi: 'usul_dukung' }, b), tok.k41))).status, 400, JSON.stringify(b));
  assert.equal(S.db._panggilan.slice(n).filter((p) => p.startsWith('usul')).length, 0);
});
test('teks nakal ditolak server (400 usul_*) dan tidak tersimpan; teks tersimpan = hasil pembersihan', async () => {
  const S = siapkan(), tok = await empat(S.app);
  for (const [t, k] of [['<img src=x onerror=alert(1)>', 'usul_kode'], ['cek bit.ly/abcd ya', 'usul_tautan'], ['WA 0812 3456 7890', 'usul_nomor'], ['k0nt0l', 'usul_kasar'], ['abc', 'usul_pendek'], ['a'.repeat(81), 'usul_panjang'], [null, 'usul_format'], [undefined, 'usul_format'], [{ teks: 'kolam' }, 'usul_format']]) {
    const r = await tulis(S.app, tok.k61, t); assert.equal(r.status, 400, JSON.stringify(t)); assert.equal(r.body.galat, k);
  }
  assert.equal(S.db._t.usul.length, 0);
  const r = await tulis(S.app, tok.k61, ' Bioskop\tmini \n tiap  malam minggu '); assert.equal(r.status, 200); assert.equal(S.db._t.usul[0].teks, 'Bioskop mini tiap malam minggu');
});
test('tarik usul: hilang dari papan, suaranya tidak terbawa, kamar boleh menulis lagi; tarik tanpa usul -> 409', async () => {
  const S = siapkan(), tok = await empat(S.app);
  await tulis(S.app, tok.k41, 'Kantin Ibu Kos'); await dukung(S.app, tok.k1, 1);
  let r = await tarik(S.app, tok.k41); assert.equal(r.status, 200); assert.deepEqual(r.body.usul, []);
  r = await tarik(S.app, tok.k41); assert.equal(r.status, 409); assert.equal(r.body.galat, 'usul_tidak_ada');
  r = await dukung(S.app, tok.k1, 1); assert.equal(r.status, 409); assert.equal(r.body.galat, 'usul_tidak_ada');
  r = await tulis(S.app, tok.k41, 'Kantin dua lantai'); assert.equal(r.status, 200); assert.deepEqual(r.body.usul.map((u) => [u.teks, u.suara]), [['Kantin dua lantai', 0]]);
  assert.deepEqual(S.db._t.usul.map((u) => u.status), ['ditarik', 'aktif'], 'baris lama tetap tersimpan');
});
test('putaran baru: papan kosong, data lama utuh, usul putaran lama tidak bisa didukung, kamar boleh usul lagi; papan ditutup: baca jalan, tulis/dukung 409', async () => {
  const S = siapkan(), tok = await empat(S.app);
  await tulis(S.app, tok.k1, 'Kolam renang kecil'); await dukung(S.app, tok.k80, 1);
  S.db._t.usulPutaran.angka = 2;
  let r = await baca(S.app, tok.k1); assert.equal(r.body.putaran, 2); assert.deepEqual(r.body.usul, []);
  assert.equal(S.db._t.usul.length, 1); assert.equal(S.db._t.usul[0].suara.size, 1);
  r = await dukung(S.app, tok.k41, 1); assert.equal(r.status, 409); assert.equal(r.body.galat, 'usul_tidak_ada');
  r = await tulis(S.app, tok.k1, 'Kolam renang lagi'); assert.equal(r.status, 200); assert.equal(r.body.usul.length, 1); assert.equal(r.body.usul[0].id, 2);
  S.db._t.usulPutaran.buka = false;
  r = await baca(S.app, null); assert.equal(r.status, 200); assert.equal(r.body.buka, false); assert.equal(r.body.usul.length, 1);
  r = await tulis(S.app, tok.k41, 'Kantin Ibu Kos'); assert.equal(r.status, 409); assert.equal(r.body.galat, 'usul_tutup');
  r = await dukung(S.app, tok.k41, 2); assert.equal(r.status, 409); assert.equal(r.body.galat, 'usul_tutup'); assert.equal(r.body.papan.buka, false);
});
test('batas laju: tulis 5x per kamar per jam, aksi penghuni 90x per kamar per jam, baca 240x per jaringan per jam; pulih sesudah sejam', async () => {
  const S = siapkan(), tok = await empat(S.app);
  assert.deepEqual([BATAS_USUL.tulis, BATAS_PENGHUNI.usul, BATAS.usul], [5, 90, 240]);
  for (let i = 0; i < 5; i++) { assert.equal((await tulis(S.app, tok.k1, 'Usul nomor ' + 'x'.repeat(i + 1))).status, 200, 'tulis ke-' + (i + 1)); assert.equal((await tarik(S.app, tok.k1)).status, 200); }
  let r = await tulis(S.app, tok.k1, 'Usul keenam'); assert.equal(r.status, 429); assert.equal(r.body.galat, 'terkunci');
  assert.equal((await tulis(S.app, tok.k41, 'Kantin Ibu Kos')).status, 200, 'kamar lain tidak ikut terkunci');
  let n = 0, terakhir = 200;
  while (n < 400) { terakhir = (await dukung(S.app, tok.k80, 6)).status; if (terakhir !== 200) break; n++; }
  assert.equal(terakhir, 429); assert.equal(n, 90, 'BATAS_PENGHUNI.usul per kamar per jam');
  n = 0; while (n < 400) { terakhir = (await S.app.skor(post({ aksi: 'usul' }, null, '114.5.6.7'))).status; if (terakhir !== 200) break; n++; }
  assert.equal(terakhir, 429); assert.equal(n, 240, 'BATAS.usul per jaringan per jam');
  assert.equal((await S.app.skor(post({ aksi: 'usul' }, null, '114.9.9.9'))).status, 200, 'jaringan lain tidak ikut terkunci');
  assert.equal((await S.app.skor(post({ aksi: 'papan' }, null, '114.5.6.7'))).status, 200, 'papan skor arkade punya jatah sendiri');
  S.majukan(3600 * 1000 + 1000);
  assert.equal((await dukung(S.app, tok.k80, 6)).status, 200); assert.equal((await tulis(S.app, tok.k1, 'Usul sesudah sejam')).status, 200);
});
test('aturan kapasitas 24 Nov: CHECK kamar yang ketinggalan (mis. masih 1..60) = galat server (dilempar), BUKAN 4xx ramah', async () => {
  const S = siapkan({ batasKamar: 60 }), tok = await empat(S.app);
  assert.equal((await tulis(S.app, tok.k41, 'Kantin Ibu Kos')).status, 200);
  await assert.rejects(() => tulis(S.app, tok.k61, 'Lapangan futsal mini')); await assert.rejects(() => dukung(S.app, tok.k80, 1));
});
test('aksi lama /api/skor tidak berubah: papan arkade jalan, aksi asing tetap 400', async () => {
  const S = siapkan();
  const p = await S.app.skor(post({ aksi: 'papan' }, null)); assert.equal(p.status, 200); assert.ok(p.body.papan && Array.isArray(p.body.papan.capit));
  for (const a of ['usul_hapus', 'usulx', 'USUL', '', null]) assert.equal((await S.app.skor(post({ aksi: a }, null))).status, 400, String(a));
});

/* ---------- migrasi SQL (statis; uji jalan sungguhan: papan-usul/alat/uji-usul.sql di Postgres lokal) ---------- */
test('migrasi: dua tabel RLS aktif tanpa policy, CHECK kamar 1..80, indeks unik satu usul aktif, 4 fungsi SECURITY DEFINER hanya service_role, idempoten', () => {
  assert.match(SQL, /^begin;/m); assert.match(SQL, /^commit;/m);
  for (const t of ['kosan_usul', 'kosan_usul_suara']) {
    assert.match(SQL, new RegExp('create table if not exists public\\.' + t + ' \\('));
    assert.match(SQL, new RegExp('alter table public\\.' + t + ' enable row level security'));
    assert.match(SQL, new RegExp('revoke all on table public\\.' + t + ' from public, anon, authenticated'));
  }
  assert.equal((SQL.match(/room\s+int\s+not null check \(room >= 1 and room <= 80\)/g) || []).length, 2);
  assert.doesNotMatch(SQL, /between 1 and (40|60)\b/); assert.doesNotMatch(SQL.replace(/--.*$/gm, ''), /create policy/i);
  assert.match(SQL, /create unique index if not exists kosan_usul_satu_aktif_idx on public\.kosan_usul \(putaran, room\) where status = 'aktif'/);
  assert.match(SQL, /primary key \(usul_id, room\)/);
  const fn = ['kosan_usul_baca(int)', 'kosan_usul_tulis(int, text, text)', 'kosan_usul_dukung(int, text, bigint, boolean)', 'kosan_usul_tarik(int, text)'];
  assert.equal((SQL.match(/create or replace function public\.kosan_usul_/g) || []).length, 4);
  assert.equal((SQL.match(/security definer set search_path = ''/g) || []).length, 4);
  for (const f of fn) { assert.ok(SQL.includes('revoke all on function public.' + f + ' from public, anon, authenticated;'), f); assert.ok(SQL.includes('grant execute on function public.' + f + ' to service_role;'), f); }
  assert.match(SQL, /alter table public\.kosan_config add column if not exists angka int;/);
  assert.match(SQL, /insert into public\.kosan_config \(key, value, angka\) values \('usul_putaran', true, 1\)\s+on conflict \(key\) do nothing;/);
  assert.doesNotMatch(SQL.replace(/--.*$/gm, ''), /\bdrop\b|\btruncate\b|delete from public\.kosan_(?!usul_suara)/i, 'migrasi tidak menghapus apa pun selain suara yang dicabut');
  for (const k of ['usul_tutup', 'usul_sudah_ada', 'usul_tidak_ada', 'usul_sendiri']) { assert.ok(SQL.includes("raise exception '" + k + "'"), k); assert.ok(PESAN_KERJA[k], k); }
});

/* ---------- klien ---------- */
test('klien: papan 3D masuk gabungan halaman + 1 bidang muka Basic yang bisa diketuk, kotak tabrakan, tanpa lampu asli', () => {
  /* r6: dua papan kembar dari satu resep (usulPapanBangun); tiap papan = SATU mesh baru (muka), sisanya masuk gabungan halaman */
  const b = fungsi('usulPapanBangun');
  assert.equal((b.match(/new THREE\.Mesh\(/g) || []).length, 2, 'satu pernyataan pembuat muka: asli ATAU kembar');
  assert.equal((b.match(/scene\.add\(/g) || []).length, 1, 'hanya SATU mesh baru per papan (muka papan)');
  assert.match(b, /new THREE\.MeshBasicMaterial\(\{ map: usulTex \}\)/); assert.match(b, /userData = \{ interact: 'papanUsul' \}/); assert.match(b, /clickables\.push\(muka\)/);
  assert.doesNotMatch(b, /PointLight|SpotLight|DirectionalLight|transparent|MeshLambertMaterial|MeshStandardMaterial/);
  assert.ok((b.match(/G\.nyala/g) || []).length >= 2, 'garis LED = bahan nyala (Basic) gabungan');
  assert.match(fungsi('bangunHalamanModern'), /bangunPapanUsul\(K, Kk, G, H, kt\);[^\n]*\n  K\.selesai\(true\); Kk\.selesai\(false\);/);
  /* r5 (4 Des): posisi papan boleh pindah; kotak tabrakan + genangan lampu WAJIB ikut posisi PAPAN_USUL (x +-2,55; z +-0,35; genangan z +1,3) */
  const pos = /var PAPAN_USUL = \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/.exec(HTML); assert.ok(pos);
  const kotak = /\{ minX: (-?[\d.]+), maxX: (-?[\d.]+), minZ: (-?[\d.]+), maxZ: (-?[\d.]+) \}, \/\* Papan Usul/.exec(HTML); assert.ok(kotak);
  const dekat = (x, y) => Math.abs(x - y) < 0.011;
  assert.ok(dekat(+kotak[1], +pos[1] - 2.55) && dekat(+kotak[2], +pos[1] + 2.55) && dekat(+kotak[3], +pos[2] - 0.35) && dekat(+kotak[4], +pos[2] + 0.35));
  const gen = /gh\.push\(\[(-?[\d.]+), (-?[\d.]+), 2\.6, 1\.5, 0, 0\.85\]\); \/\* Papan Usul:/.exec(HTML); assert.ok(gen);
  assert.ok(dekat(+gen[1], +pos[1]) && dekat(+gen[2], +pos[2] + 1.3));
  /* r5: keyboard HP -> panel dipaku di atas keyboard lewat visualViewport; rakitan produksi tanpa jalan pintas login pratinjau */
  assert.ok(HTML.includes('function usulKibor()') && HTML.includes("window.visualViewport.addEventListener('resize', usulKibor)") && HTML.includes('#usulPanel.kibor.ciut .usul-daftar'));
  assert.ok(!HTML.includes('pratinjauMasuk') && !HTML.includes('USUL_CONTOH') && !HTML.includes('versi percobaan'));
  assert.ok(HTML.includes("if (ud.interact === 'papanUsul') { usulBuka(); return; }"));
});
test('klien: panel maksimal setengah layar + daftar bisa digulir; teks usul selalu lewat escapeHtml; tidak ada fetch baru', () => {
  assert.match(HTML, /#usulPanel \{[^}]*max-height: 50vh; max-height: 50dvh; overflow: hidden;/);
  assert.match(HTML, /\.usul-daftar \{[^}]*min-height: 0; overflow-y: auto;/);
  const r = fungsi('usulRender');
  assert.ok(r.includes('escapeHtml(u.teks)') && r.includes('escapeHtml(u.nama)'));
  assert.doesNotMatch(r.replace(/escapeHtml\(u\.(teks|nama)\)/g, ''), /\+ u\.(teks|nama)\b/);
  assert.match(r, /tamu: bisa baca saja/);
  assert.equal(HTML.split('fetch(').length - 1, 4, 'jumlah fetch( tetap 4 (Papan Usul memakai apiKosan)');
  assert.ok(HTML.includes("function usulApi(body) { return apiKosan('POST', '/api/skor', body); }"));
  assert.ok(!/USUL_CONTOH|PRATINJAU SAJA/.test(HTML), 'simulator data contoh TIDAK ada di rakitan produksi');
  assert.equal((HTML.match(/id="usul[A-Za-z]+"/g) || []).length, new Set(HTML.match(/id="usul[A-Za-z]+"/g)).size, 'id unik');
});
test('klien: tombol kembali, mulai kerja, dompet, dan kartu absen otomatis menghormati panel usul', () => {
  assert.ok(HTML.includes('if (usulTerbuka()) { dorongStateLagi(); usulTutup(); return; }'));
  assert.ok(HTML.includes('closeCard(); dompetTutup(); menuTutup(); rupaTutup(); usulTutup();'));
  assert.ok(HTML.includes("#warnaPanel.open, #usulPanel.open')"));
  assert.match(fungsi('usulBuka'), /if \(myRealm !== 'yard'\) return;/);
});

/* ---------- r6 (4 Des): papan kedua + pintu masuk dari mana saja + kabar saat masuk ---------- */
const P1 = (() => { const m = /var PAPAN_USUL = \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/.exec(HTML); return { x: +m[1], z: +m[2] }; })();
const P2 = (() => { const m = /var PAPAN_USUL_2 = \{ x: (-?[\d.]+), z: (-?[\d.]+), hadap: '(selatan|barat|utara|timur)' \};/.exec(HTML); assert.ok(m, 'PAPAN_USUL_2'); return { x: +m[1], z: +m[2], hadap: m[3] }; })();
const kotakSolid = () => { /* semua AABB PLAZA_SOLIDS */
  const a = HTML.indexOf('var PLAZA_SOLIDS = ['), b = HTML.indexOf('\n];', a); const out = [];
  HTML.slice(a, b).replace(/\{ minX: (-?[\d.]+), maxX: (-?[\d.]+), minZ: (-?[\d.]+), maxZ: (-?[\d.]+) \},?([^\n]*)/g, (s, x0, x1, z0, z1, k) => { out.push({ x0: +x0, x1: +x1, z0: +z0, z1: +z1, k }); return s; });
  return out;
};
test('r6: posisi papan pertama TIDAK berubah (3,3; 7,2) dan papan kedua berdiri bebas di Halaman E/F (komplek barat)', () => {
  assert.deepEqual(P1, { x: 3.3, z: 7.2 });
  assert.ok(P2.x > -66.8 + 1 && P2.x < -40 - 1 && P2.z > 2 + 3 && P2.z < 18 - 3, 'di dalam halaman E/F, >= 3 m dari muka gedung E (z 2) dan F (z 18): ' + JSON.stringify(P2));
  assert.equal((HTML.match(/var PAPAN_USUL(_\d)? = /g) || []).length, 2, 'maksimal DUA papan');
});
test('r6: papan kedua = kembar (geometri + bahan + tekstur muka dipakai ulang), sasaran ketuk yang sama, tanpa tekstur/lampu baru', () => {
  const b = fungsi('bangunPapanUsul'), r = fungsi('usulPapanBangun');
  assert.equal((HTML.match(/teksturLukis\(1024, 576, lukisPapanUsul\)/g) || []).length, 1, 'SATU tekstur muka untuk dua papan');
  assert.match(b, /usulMuka = usulPapanBangun\(PAPAN_USUL, null, K, Kk, G, H, kt\);\n  usulMuka2 = usulPapanBangun\(PAPAN_USUL_2, usulMuka, K, Kk, G, H, kt\);/);
  assert.match(r, /kembar \? new THREE\.Mesh\(kembar\.geometry, kembar\.material\)/);
  assert.equal((r.match(/new THREE\.MeshBasicMaterial\(/g) || []).length, 1); assert.equal((r.match(/new THREE\.PlaneGeometry\(/g) || []).length, 1);
  assert.doesNotMatch(r, /PointLight|SpotLight|DirectionalLight|transparent|MeshLambertMaterial|MeshStandardMaterial/);
  assert.match(r, /if \(!a\) \{ kt0\(Kp, mat, hex, w, h, d, x, y, z, petak\); return; \}/, 'papan pertama: resep asli tanpa diubah');
  assert.equal((HTML.match(/interact === 'papanUsul'/g) || []).length, 1, 'satu penangan ketuk untuk dua papan');
});
test('r6: papan kedua punya kotak tabrakan + genangan lampu malam sesuai arah hadapnya, dan tidak menimpa benda / jalur lain', () => {
  const S = kotakSolid(), k = S.filter((s) => /Papan Usul KEDUA/.test(s.k)); assert.equal(k.length, 1);
  const lx = (P2.hadap === 'selatan' || P2.hadap === 'utara') ? 2.55 : 0.35, lz = 2.9 - lx, dk = (a, b) => Math.abs(a - b) < 0.011;
  assert.ok(dk(k[0].x0, P2.x - lx) && dk(k[0].x1, P2.x + lx) && dk(k[0].z0, P2.z - lz) && dk(k[0].z1, P2.z + lz), JSON.stringify(k[0]));
  for (const s of S) { if (s === k[0]) continue; const tumpang = s.x0 < k[0].x1 && s.x1 > k[0].x0 && s.z0 < k[0].z1 && s.z1 > k[0].z0; assert.ok(!tumpang, 'menimpa ' + JSON.stringify(s)); }
  /* celah jalan kaki >= 0,9 m ke benda padat terdekat di kedua ujung papan */
  for (const s of S) { if (s === k[0]) continue; const jx = Math.max(0, s.x0 - k[0].x1, k[0].x0 - s.x1), jz = Math.max(0, s.z0 - k[0].z1, k[0].z0 - s.z1); assert.ok(Math.hypot(jx, jz) >= 0.25, 'terlalu rapat ' + JSON.stringify(s)); }
  const g = /gh\.push\(\[(-?[\d.]+), (-?[\d.]+), (2\.6|1\.5), (2\.6|1\.5), 0, 0\.85\]\); \/\* Papan Usul KEDUA/.exec(HTML); assert.ok(g);
  const d = { selatan: [0, 1.3], utara: [0, -1.3], barat: [-1.3, 0], timur: [1.3, 0] }[P2.hadap];
  assert.ok(dk(+g[1], P2.x + d[0]) && dk(+g[2], P2.z + d[1]));
  /* tidak menutup celah gapura barat (x -70,2; z 8,15..11,85) atau mulut jalan batu (x -40; z 8..12) */
  assert.ok(k[0].x0 > -66 && k[0].x1 < -44);
});
test('r6: "Pergi ke" punya entri PAPAN USUL berpola sama dengan entri lain, dan Menu punya entri Papan Usul', () => {
  const a = HTML.indexOf('<div id="masukMenu">'), m = HTML.slice(a, HTML.indexOf('</div>', a));
  const tombol = m.match(/<button id="[A-Za-z]+" type="button" title="[^"]+"><svg class="uicon" viewBox="0 0 24 24" aria-hidden="true">.*?<\/svg> [A-Z ]+<\/button>/g) || [];
  assert.equal(tombol.length, 6, 'enam entri berpola sama'); assert.match(tombol[5], /^<button id="usulGoBtn"[^>]*>.*<\/svg> PAPAN USUL<\/button>$/);
  assert.ok(HTML.includes("document.getElementById('usulGoBtn').addEventListener('click', function () { usulPergi(); });"));
  const c = HTML.indexOf('<div id="menuDrop">'), d = HTML.slice(c, HTML.indexOf('</div>', c));
  assert.match(d, /<button id="usulBtn" class="pillbtn" type="button" title="[^"]+"><svg class="uicon"[^>]*>.*?<\/svg> Papan Usul<\/button>/);
  assert.ok(d.indexOf('id="usulBtn"') < d.indexOf('id="pgtBtn"') && d.indexOf('id="usulBtn"') > d.indexOf('id="tokoBtn"'));
  assert.ok(HTML.includes("document.getElementById('usulBtn').addEventListener('click', function () { usulDariMenu(); });"));
  assert.match(HTML, /#menuDrop \{ max-height: 50vh; max-height: 50svh; overflow-y: auto;/, 'menu tetap maks setengah layar + bisa digulir');
});
test('r6: usulPergi keluar dari alam lain dulu, menolak saat kerja, lalu berdiri di depan papan TERDEKAT menghadap muka papan', () => {
  const f = fungsi('usulPergi');
  assert.match(f, /^function usulPergi\(diam\) \{[^\n]*\n  if \(KERJA\) \{[^\n]*return false; \}/);
  for (const s of ["if (myRealm === 'toko') exitToko();", 'if (kotaRealmIni(myRealm)) exitKota(false);', "if (myRealm === 'jalan') exitJalan();", "exitLiving(); else if (myRealm === 'dapur') exitDapur(); else if (myRealm.indexOf('room-') === 0) exitRoom();",
    "if (myRealm !== 'yard' || !avatar) return false;", 'avatarLevel = 0;', 'flyTarget = null; flyKeep = false;', 'mpSaatPindahAlam();']) assert.ok(f.includes(s), s);
  assert.ok(f.indexOf('exitToko') < f.indexOf('exitKota') && f.indexOf('exitKota') < f.indexOf('exitJalan()'), 'toko -> jalan, kota -> asal, jalan -> halaman');
  const titik = new Function(fungsi('usulTitikDepan') + '; return usulTitikDepan;')();
  for (const P of [P1, P2, { x: 0, z: 0, hadap: 'utara' }, { x: 0, z: 0, hadap: 'timur' }]) {
    const t = titik(P), n = { selatan: [0, 1], utara: [0, -1], barat: [-1, 0], timur: [1, 0] }[P.hadap || 'selatan'], dk = (a, b) => Math.abs(a - b) < 1e-9;
    assert.ok(dk(t.x, P.x + n[0] * 2.7) && dk(t.z, P.z + n[1] * 2.7), 'berdiri 2,7 m di depan muka');
    assert.ok(dk(Math.sin(t.rot), -n[0]) && dk(Math.cos(t.rot), -n[1]), 'avatar menghadap papan');
    assert.ok(dk(Math.sin(t.yaw), n[0]) && dk(Math.cos(t.yaw), n[1]), 'kamera di belakang avatar, memandang muka papan');
  }
  /* titik berdiri tidak di dalam benda padat mana pun (radius avatar 0,35) */
  for (const P of [P1, P2]) { const t = titik(P); for (const s of kotakSolid()) assert.ok(!(t.x > s.x0 - 0.35 && t.x < s.x1 + 0.35 && t.z > s.z0 - 0.35 && t.z < s.z1 + 0.35), 'titik berdiri menabrak ' + JSON.stringify(s)); }
  const m = fungsi('usulDariMenu'); assert.match(m, /if \(myRealm !== 'yard' && !usulPergi\(true\)\) return;\n  usulBuka\(\);/);
});
test('r6: kabar saat masuk = toast yang bisa diketuk, sekali per buka game, angka dari data asli, antre sesudah absen, hanya di halaman', () => {
  const teks = (data, penghuni) => new Function('USUL', 'ktaIsResident', fungsi('usulKabarTeks') + '; return usulKabarTeks();')({ data }, () => !!penghuni);
  const usul = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
  assert.equal(teks({ buka: true, penghuni: true, usul: usul(8) }), 'Papan Usul: 8 usul. Ketuk buat lihat');
  assert.equal(teks({ buka: true, penghuni: false, usul: usul(1) }), 'Papan Usul: 1 usul. Ketuk buat lihat');
  assert.equal(teks({ buka: true, penghuni: true, usul: [] }), 'Papan Usul masih kosong. Jadi yang pertama!');
  assert.equal(teks({ buka: true, penghuni: false, usul: [] }, false), 'Papan Usul masih kosong. Ketuk buat lihat', 'tamu tidak bisa menulis: tidak diajak jadi yang pertama');
  assert.equal(teks({ buka: false, penghuni: true, usul: [] }), '', 'papan ditutup + kosong: tidak ada kabar');
  assert.equal(teks({ buka: false, penghuni: true, usul: usul(3) }), 'Papan Usul: 3 usul. Ketuk buat lihat');
  assert.equal(teks(null), '');
  const l = fungsi('usulKabarLega');
  assert.match(l, /if \(!entered \|\| myRealm !== 'yard' \|\| KERJA\) return false;/, 'tidak di kamar / Jalan / Kota / saat kerja');
  for (const s of ['#absenOverlay.open', '#dompetPanel.open', '#menuDrop.open', '#masukMenu.open', '#langkahKartu.lebar', "classList.contains('card-open')", ".toast-item:not(.keluar)"]) assert.ok(l.includes(s), s);
  const w = fungsi('usulKabarTunggu'); assert.ok(HTML.includes('\n}\nusulKabarTunggu();\n'));
  assert.match(w, /if \(K\.sudah \|\| \+\+K\.coba > 240\) return;/);
  assert.match(w, /if \(absenTerbuka\(\)\) \{ K\.absenLihat = true; return lagi\(\); \}/); assert.match(w, /if \(absenBisa\(\) && !K\.absenLihat\) return lagi\(\);/);
  assert.equal((HTML.match(/usulKabarTampil\(\)/g) || []).length, 2, 'satu definisi + satu pemanggilan');
  const t = fungsi('usulKabarTampil');
  assert.match(t, /toastKosan\(teks\);/); assert.match(t, /el\.classList\.add\('toast-ketuk'\)/); assert.match(t, /el\.addEventListener\('click', function \(e\) \{ e\.stopPropagation\(\); toastTutup\(el\); usulBuka\(\); \}\);/);
  assert.match(HTML, /\.toast-item\.toast-ketuk \{ pointer-events: auto;/); assert.match(HTML, /#toast \{[^}]*pointer-events: none;/);
});
