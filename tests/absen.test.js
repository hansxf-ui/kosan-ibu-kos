'use strict';
/* Tes Absen Harian ke Ibu Kos + Tiga Langkah Pertama (1 Des 2026).
   Aturan murni (blok ABSEN klien = server), server (api/_lib/app.js + database palsu) sebagai penghuni K10/K41/K61/K80,
   pemeriksaan statis migrasi SQL, dan kait klien. Jalankan: node --test tests/absen.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const AB = require('../api/_lib/absen');
const K = require('../api/_lib/kerja');
const { buatApp } = require('../api/_lib/app');
const { buatFakeDb } = require('./fake-db');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261201_absen.sql'), 'utf8');
const fungsi = (n) => { const a = HTML.indexOf('function ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a, HTML.indexOf('\n}\n', a) + 3); };
const RAHASIA = 'rahasia-uji-'.repeat(4);
const PENGHUNI = [
  { room: 10, name: 'lama10', gender: 'Cewek', pin: '246810' }, { room: 41, name: 'lama41', gender: 'Cowok', pin: '135790' },
  { room: 61, name: 'gita', gender: 'Cewek', pin: '112233' }, { room: 80, name: 'hadi', gender: 'Cowok', pin: '445566' }
];
const AKUN = [['lama10', '246810', 10], ['lama41', '135790', 41], ['gita', '112233', 61], ['hadi', '445566', 80]];
const H = { 'content-type': 'application/json', host: 'kosan.test', origin: 'https://kosan.test', 'sec-fetch-site': 'same-origin' };
const post = (body, token) => ({ method: 'POST', headers: Object.assign({}, H, token ? { cookie: '__Host-kosan_sesi=' + token } : {}), body, ip: '36.80.1.23' });
const get = (token) => ({ method: 'GET', headers: token ? { cookie: '__Host-kosan_sesi=' + token } : {}, ip: '36.80.1.23' });
const HARI = 86400000;
function siapkan(o) {
  let jam = Date.parse('2026-12-02T03:00:00Z'); /* 10.00 WIB */
  const db = buatFakeDb(Object.assign({ penghuni: PENGHUNI, sekarang: () => jam }, o || {}));
  const app = buatApp({ db, rahasia: RAHASIA, sekarang: () => jam });
  return { db, app, majukan: (ms) => { jam += ms; }, setel: (iso) => { jam = Date.parse(iso); } };
}
async function login(app, username, pin) {
  const r = await app.masuk(post({ username, pin, ingat: true }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookies.find((c) => c.startsWith('__Host-kosan_sesi=')).split(';')[0].split('=')[1];
}
const absen = (app, tok) => app.belanja(post({ aksi: 'absen' }, tok));

/* ---------- aturan murni ---------- */
const HADIAH_LAMA = new RegExp('cel' + 'engan', 'i'); /* nama hadiah lama (dicabut 1 Des) — dieja terpisah supaya berkas ini sendiri bersih dari kata itu */
test('blok ABSEN di index.html SAMA PERSIS dengan api/_lib/absen.js (satu kali)', () => {
  const ambil = (s) => { const a = s.indexOf('/* ==== ABSEN-START ==== */'), b = s.indexOf('/* ==== ABSEN-END ==== */'); assert.ok(a >= 0 && b > a); return s.slice(a, b); };
  assert.equal(ambil(HTML), ambil(fs.readFileSync(path.join(ROOT, 'api/_lib/absen.js'), 'utf8')));
  assert.equal(HTML.split('/* ==== ABSEN-START ==== */').length, 2);
});
test('hadiah: Rp2.000, 2.000, 2.500, 2.500, 3.000, 3.500, 4.500 (total Rp20.000), tidak turun; barang hari ke-7 = jaket_rajin, bukan barang toko / butik', () => {
  assert.equal(AB.ABSEN_HADIAH.length, 7);
  AB.ABSEN_HADIAH.forEach((h, i) => { assert.ok(h >= 1000 && h <= 5000 && h % 500 === 0, 'muat batas SQL 1..5000'); if (i) assert.ok(h >= AB.ABSEN_HADIAH[i - 1]); });
  const total = AB.ABSEN_HADIAH.reduce((a, b) => a + b, 0);
  assert.deepEqual(AB.ABSEN_HADIAH, [2000, 2000, 2500, 2500, 3000, 3500, 4500]);
  assert.equal(total, 20000); assert.ok(AB.ABSEN_HADIAH[6] <= K.PEKERJAAN.kafe.gaji[0], 'hadiah terbesar <= gaji dasar satu shift kafe');
  assert.equal(AB.ABSEN_BARANG.barang, 'jaket_rajin'); assert.equal(AB.ABSEN_BARANG.nama, 'Jaket Penghuni Rajin'); assert.match(AB.ABSEN_BARANG.barang, /^[a-z0-9_]{2,30}$/);
  assert.equal(K.barangDari('jaket_rajin'), null, 'tidak ada di katalog toko / butik');
});
test('absenStatus: belum pernah, sudah hari ini, sambung, putus, hari ke-7, sesudah hari ke-7', () => {
  const S = AB.absenStatus, T = '2026-12-10';
  assert.equal(AB.absenKemarin('2027-01-01'), '2026-12-31'); assert.equal(AB.absenKemarin('2026-03-01'), '2026-02-28');
  assert.deepEqual(S(null, T), { hariIni: false, beruntun: 0, berikut: 1, hadiah: 2000, barang: false, total: 0, mingguBaru: false });
  assert.deepEqual(S({ terakhir: T, beruntun: 3, total: 9 }, T), { hariIni: true, beruntun: 3, berikut: 4, hadiah: 2500, barang: false, total: 9, mingguBaru: false });
  assert.deepEqual(S({ terakhir: '2026-12-09', beruntun: 3, total: 9 }, T), { hariIni: false, beruntun: 3, berikut: 4, hadiah: 2500, barang: false, total: 9, mingguBaru: false });
  assert.deepEqual(S({ terakhir: '2026-12-08', beruntun: 3, total: 9 }, T), { hariIni: false, beruntun: 0, berikut: 1, hadiah: 2000, barang: false, total: 9, mingguBaru: false }, 'bolos sehari = hari 1');
  assert.deepEqual(S({ terakhir: '2026-12-09', beruntun: 6, total: 6 }, T), { hariIni: false, beruntun: 6, berikut: 7, hadiah: 4500, barang: true, total: 6, mingguBaru: false });
  assert.deepEqual(S({ terakhir: T, beruntun: 7, total: 7 }, T), { hariIni: true, beruntun: 7, berikut: 1, hadiah: 2000, barang: false, total: 7, mingguBaru: false });
  assert.deepEqual(S({ terakhir: '2026-12-09', beruntun: 7, total: 7 }, T), { hariIni: false, beruntun: 0, berikut: 1, hadiah: 2000, barang: false, total: 7, mingguBaru: true }, 'sesudah hari ke-7 mulai lagi');
  assert.equal(S({ terakhir: T, beruntun: 99, total: -4 }, T).beruntun, 7); assert.equal(S({ terakhir: 5 }, T).beruntun, 0);
});

/* ---------- server ---------- */
test('server: tamu / tanpa sesi DITOLAK 401, tidak ada baris absen maupun mutasi', async () => {
  const { app, db } = siapkan();
  for (const tok of [undefined, 'ngawur.token.palsu']) {
    const r = await absen(app, tok); assert.equal(r.status, 401, JSON.stringify(r.body));
  }
  assert.ok(!db._panggilan.includes('absen'));
});
test('server: K10/K41/K61/K80 absen -> Rp2.000 + mutasi "absen"; dobel 409 sudah_absen tanpa uang; dompet memuat field absen', async () => {
  const { app, db } = siapkan();
  for (const [nama, pin, room] of AKUN) {
    const tok = await login(app, nama, pin);
    let d = await app.dompet(get(tok)); assert.equal(d.status, 200);
    assert.deepEqual(d.body.absen, { hariIni: false, beruntun: 0, berikut: 1, hadiah: 2000, barang: false, total: 0, mingguBaru: false }, 'K' + room);
    const r = await absen(app, tok); assert.equal(r.status, 200, 'K' + room + ' ' + JSON.stringify(r.body));
    assert.equal(r.body.hari, 1); assert.equal(r.body.jumlah, 2000); assert.equal(r.body.saldo, 2000); assert.equal(r.body.barang, null);
    assert.deepEqual(r.body.absen, { hariIni: true, beruntun: 1, berikut: 2, hadiah: 2000, barang: false, total: 1, mingguBaru: false });
    for (let i = 0; i < 3; i++) { const r2 = await absen(app, tok); assert.equal(r2.status, 409); assert.equal(r2.body.galat, 'sudah_absen'); assert.match(r2.body.pesan, /sudah absen/i); }
    d = await app.dompet(get(tok)); assert.equal(d.body.saldo, 2000, 'dobel tidak menambah uang');
    assert.equal(d.body.absen.hariIni, true); assert.equal(d.body.absen.beruntun, 1);
    const m = d.body.riwayat.filter((x) => x.jenis === 'absen'); assert.equal(m.length, 1); assert.equal(m[0].jumlah, 2000); assert.match(m[0].ket || m[0].keterangan || '', /absen hari ke-1/);
  }
  assert.equal(db._panggilan.filter((p) => p === 'absen').length, 16);
});
test('server: dua permintaan absen BERSAMAAN -> tepat satu berhasil', async () => {
  const { app } = siapkan(); const tok = await login(app, 'gita', '112233');
  const h = await Promise.all([absen(app, tok), absen(app, tok), absen(app, tok)]);
  assert.deepEqual(h.map((r) => r.status).sort(), [200, 409, 409]);
  assert.equal((await app.dompet(get(tok))).body.saldo, 2000);
});
test('server: 7 hari beruntun (jam tiruan) -> hadiah naik, hari ke-7 + jaket; hari ke-8 mulai lagi; minggu kedua tidak menggandakan barang', async () => {
  for (const [nama, pin, room] of AKUN) {
    const { app, majukan } = siapkan(); const tok = await login(app, nama, pin); let saldo = 0;
    for (let h = 1; h <= 7; h++) {
      const r = await absen(app, tok); assert.equal(r.status, 200, 'K' + room + ' hari ' + h + ' ' + JSON.stringify(r.body));
      saldo += AB.ABSEN_HADIAH[h - 1];
      assert.equal(r.body.hari, h); assert.equal(r.body.jumlah, AB.ABSEN_HADIAH[h - 1]); assert.equal(r.body.saldo, saldo);
      assert.equal(r.body.barang, h === 7 ? 'jaket_rajin' : null);
      assert.equal((await absen(app, tok)).status, 409);
      majukan(HARI);
    }
    assert.equal(saldo, 20000);
    let d = await app.dompet(get(tok)); assert.ok(d.body.barang.includes('jaket_rajin'), 'K' + room + ' dompet memuat jaket');
    assert.deepEqual(d.body.absen, { hariIni: false, beruntun: 0, berikut: 1, hadiah: 2000, barang: false, total: 7, mingguBaru: true });
    const r8 = await absen(app, tok); assert.equal(r8.body.hari, 1); assert.equal(r8.body.jumlah, 2000); assert.equal(r8.body.barang, null);
    for (let h = 2; h <= 7; h++) { majukan(HARI); const r = await absen(app, tok); assert.equal(r.body.hari, h); assert.equal(r.body.barang, null, 'minggu kedua: jaket sudah punya, tidak diberi lagi'); }
    d = await app.dompet(get(tok)); assert.equal(d.body.barang.filter((b) => b === 'jaket_rajin').length, 1); assert.equal(d.body.saldo, 40000); assert.equal(d.body.absen.total, 14);
  }
});
test('server: putus sehari = balik ke hari 1; hari = tanggal WIB (23.59 WIB dan 00.01 WIB = dua hari berbeda)', async () => {
  const { app, majukan, setel } = siapkan(); const tok = await login(app, 'hadi', '445566');
  for (let h = 1; h <= 3; h++) { assert.equal((await absen(app, tok)).body.hari, h); majukan(HARI); }
  majukan(HARI); /* bolos sehari */
  let d = await app.dompet(get(tok)); assert.equal(d.body.absen.beruntun, 0); assert.equal(d.body.absen.berikut, 1);
  const r = await absen(app, tok); assert.equal(r.body.hari, 1); assert.equal(r.body.jumlah, 2000);
  setel('2026-12-20T16:59:00Z'); /* 23.59 WIB 20 Des */
  assert.equal((await absen(app, tok)).status, 200);
  setel('2026-12-20T16:59:50Z'); assert.equal((await absen(app, tok)).status, 409, 'masih 20 Des WIB');
  setel('2026-12-20T17:01:00Z'); /* 00.01 WIB 21 Des */
  const b = await absen(app, tok); assert.equal(b.status, 200); assert.equal(b.body.hari, 2, 'lewat tengah malam WIB = hari berikutnya, beruntun');
});
test('server: batas laju absen (20/jam per penghuni) -> 429; aksi belanja lain tidak terganggu; Misi/kerja tidak tersentuh', async () => {
  const { app } = siapkan(); const tok = await login(app, 'lama10', '246810');
  const kode = []; for (let i = 0; i < 24; i++) kode.push((await absen(app, tok)).status);
  assert.equal(kode[0], 200); assert.ok(kode.slice(1, 20).every((k) => k === 409)); assert.ok(kode.slice(20).every((k) => k === 429), kode.join(','));
  const s = await app.belanja(post({ aksi: 'gaya', dinding: 'd3', lantai: 'l2', selimut: 's5' }, tok)); assert.equal(s.status, 200, JSON.stringify(s.body));
});
test('server: tabel absen belum dimigrasi (absenBaca gagal) -> dompet tetap 200 dengan absen null', async () => {
  const { app, db } = siapkan(); const tok = await login(app, 'gita', '112233');
  db.absenBaca = async () => { throw new Error('relation "kosan_absen" does not exist'); };
  const d = await app.dompet(get(tok)); assert.equal(d.status, 200); assert.equal(d.body.absen, null); assert.equal(d.body.saldo, 0);
});
test('server: uang absen bisa dibelanjakan + barang absen TIDAK bisa dibeli di toko', async () => {
  const { app, majukan } = siapkan(); const tok = await login(app, 'gita', '112233');
  const b = await app.belanja(post({ aksi: 'beli', barang: 'jaket_rajin' }, tok)); assert.ok(b.status >= 400, JSON.stringify(b.body));
  for (let h = 1; h <= 7; h++) { await absen(app, tok); majukan(HARI); }
  const p = await app.belanja(post({ aksi: 'beli', barang: 'poster' }, tok)); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.saldo, 20000 - K.barangDari('poster').harga);
});

/* ---------- migrasi (statis) ---------- */
test('migrasi absen: tabel CHECK 1..80, RLS aktif, 0 policy, grant dicabut, jenis mutasi + absen, fungsi atomik hanya service_role', () => {
  assert.match(SQL, /create table if not exists public\.kosan_absen/);
  assert.match(SQL, /room\s+int\s+not null check \(room >= 1 and room <= 80\)/);
  assert.match(SQL, /alter table public\.kosan_absen enable row level security/);
  assert.ok(!/create policy/i.test(SQL), '0 policy');
  assert.match(SQL, /revoke all on table public\.kosan_absen from public, anon, authenticated/);
  assert.match(SQL, /check \(jenis in \('gaji', 'beli', 'sewa', 'absen'\)\)/);
  assert.match(SQL, /on conflict \(room, nama_norm\) do nothing/); assert.match(SQL, /for update/); assert.match(SQL, /raise exception 'sudah_absen'/);
  assert.match(SQL, /p_room < 1 or p_room > 80/); assert.match(SQL, /h < 1 or h > 5000/);
  assert.match(SQL, /at time zone 'Asia\/Jakarta'/);
  for (const f of ['kosan_absen(int, text, date, int[], text)', 'kosan_absen_baca(int, text)']) {
    assert.ok(SQL.includes('revoke all on function public.' + f + ' from public, anon, authenticated'), f);
    assert.ok(SQL.includes('grant execute on function public.' + f + ' to service_role'), f);
  }
  assert.equal((SQL.match(/security definer set search_path = ''/g) || []).length, 2);
  assert.match(SQL, /^begin;/m); assert.match(SQL, /^commit;/m);
  assert.ok(!/drop table|truncate|delete from/i.test(SQL), 'tidak menghapus data');
});

/* ---------- klien ---------- */
test('klien absen: kartu + kait terpasang; tamu ditolak di layar; hadiah tidak dihitung klien; Misi Harian lama utuh', () => {
  assert.equal(HTML.split('id="absenOverlay"').length, 2); assert.equal(HTML.split('id="langkahKartu"').length, 2);
  const buka = fungsi('absenBuka'); assert.match(buka, /if \(!ktaIsResident\(\)\) \{ toastKosan\('Absen harian khusus penghuni/);
  assert.ok(buka.indexOf('ktaIsResident') < buka.indexOf("classList.add('open')"));
  const kirim = fungsi('absenKirim'); assert.match(kirim, /apiKosan\('POST', '\/api\/belanja', \{ aksi: 'absen' \}\)/); assert.match(kirim, /if \(ABSEN\.sibuk \|\| !absenBisa\(\)\) return;/);
  assert.ok(!/jumlah:|hadiah:|tanggal:/.test(kirim.match(/apiKosan\([^)]*\)/)[0]), 'klien tidak mengirim angka / tanggal');
  assert.match(fungsi('absenData'), /ktaIsResident\(\)/);
  assert.match(fungsi('dompetMuat'), /absenSesudahDompet\(\)/); assert.match(fungsi('showIbuCard'), /ibuAbsenTombol\(\)/);
  assert.match(fungsi('absenRender'), /for \(var i = 1; i <= 7; i\+\+\)/);
  assert.ok(!HADIAH_LAMA.test(HTML), 'hadiah lama dicabut total dari klien');
  assert.match(fungsi('absenHadiahGambar'), /ABSEN_GAMBAR/); assert.match(fungsi('absenPunyaHadiah'), /ABSEN_BARANG\.barang/);
  assert.match(fungsi('absenKirim'), /ABSEN\.barangBaru = true/);
  for (const n of ['misiSelesai', 'misiMuat', 'misiRender']) if (HTML.includes('function ' + n + '(')) assert.ok(!/absen|langkah/i.test(fungsi(n)), n + ' tidak disentuh');
  assert.match(HTML, /kosan3d-misi-/); assert.match(fungsi('showIbuCard'), /misiSelesai\('ibu'\)/);
});
test('klien tiga langkah: langkahHitung murni — turun dari data dompet, hadiah bukan belanja, tanpa bonus uang', () => {
  const L = new Function('ABSEN_BARANG', fungsi('langkahHitung') + '\nreturn langkahHitung;')(AB.ABSEN_BARANG);
  assert.deepEqual(L(null, false), [false, false, false]);
  assert.deepEqual(L({ pekerjaan: {}, pekerjaanKota: {}, barang: [], riwayat: [] }, false), [false, false, false]);
  assert.deepEqual(L({ pekerjaan: {}, barang: [], riwayat: [] }, true), [true, false, false]);
  assert.deepEqual(L({ pekerjaan: { kafe: { shift: 1 } }, barang: [], riwayat: [] }, false), [true, true, false], 'sudah kerja = pasti sudah bisa main');
  assert.deepEqual(L({ pekerjaan: { kafe: { shift: 0 } }, pekerjaanKota: { barista: { shift: 2 } }, barang: [] }, true), [true, true, false]);
  assert.deepEqual(L({ pekerjaan: {}, barang: ['boneka_capit', 'jaket_rajin'], riwayat: [{ jenis: 'absen' }, { jenis: 'gaji' }] }, true), [true, false, false], 'hadiah + absen bukan belanja');
  assert.deepEqual(L({ pekerjaan: { ronda: { shift: 3 } }, barang: ['poster'], riwayat: [] }, true), [true, true, true]);
  assert.deepEqual(L({ pekerjaan: { ronda: { shift: 3 } }, barang: [], riwayat: [{ jenis: 'beli' }] }, true), [true, true, true], 'jajan = belanja');
  const r = fungsi('langkahRender'); assert.ok(!/apiKosan|fetch\(/.test(r), 'tanpa panggilan server'); assert.match(r, /langkahBaca\('tutup'\)/); assert.match(r, /langkahTulis\('tutup'\)/);
});

/* ---------- Jaket Penghuni Rajin (hadiah hari ke-7, pengganti hadiah lama; 1 Des 2026) ---------- */
const antara = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return t.slice(i, j + b.length); };
const FJ = new Function(antara(HTML, '/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara(HTML, '/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */')
  + antara(HTML, '/* ==== BUTIK-LUNA-START ==== */', '/* ==== BUTIK-LUNA-END ==== */')
  + '\nreturn { BUSANA, BUSANA_URUT, BUSANA_SLOT, BUSANA_HADIAH, busanaApa, busanaDari, busanaIndeks, busanaSusun, busanaBaca, mpBacaBusana, mpValidasiPos, mpValidasiPresence, MP_BUSANA_KUNCI };')();
test('hadiah lama dicabut total: namanya tidak ada lagi di klien, server, migrasi absen, uji SQL', () => {
  for (const f of ['index.html', 'api/_lib/absen.js', 'api/_lib/app.js', 'api/_lib/kerja.js', 'supabase/migrations/20261201_absen.sql', 'tests/fake-db.js'])
    assert.ok(!HADIAH_LAMA.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
});
test('jaket: busana hadiah slot atasan, TIDAK ada di katalog toko / butik / deret jual; indeks siaran 4 (di AKHIR, urutan lama tidak bergeser)', () => {
  assert.equal(AB.ABSEN_BARANG.barang, 'jaket_rajin');
  assert.deepEqual(K.BUSANA_HADIAH.jaket_rajin, { nama: 'Jaket Penghuni Rajin', jenis: 'busana', slot: 'atasan', dari: 'absen' });
  assert.ok(!('jaket_rajin' in K.BUSANA)); assert.ok(!K.BUSANA_URUT.includes('jaket_rajin')); assert.equal(K.busanaDari('jaket_rajin'), null); assert.equal(K.barangDari('jaket_rajin'), null);
  for (const kat of [K.KATALOG, K.JAJAN, K.DEKOR, K.AKSESORI].filter(Boolean)) assert.ok(!Object.prototype.hasOwnProperty.call(kat, 'jaket_rajin'));
  assert.equal(K.BUSANA_HADIAH.jaket_rajin.harga, undefined, 'tidak punya harga');
  assert.deepEqual(K.BUSANA_SLOT.atasan, ['luna_blazer', 'luna_jaket', 'luna_batik', 'luna_cardigan', 'jaket_rajin']);
  assert.equal(K.busanaIndeks('jaket_rajin'), 4); assert.equal(K.busanaIndeks('luna_cardigan'), 3); assert.equal(K.busanaIndeks('luna_blazer'), 0);
  assert.deepEqual(FJ.BUSANA_HADIAH, K.BUSANA_HADIAH); assert.equal(FJ.busanaIndeks('jaket_rajin'), 4);
  /* deret butik (yang dijual) tidak memuat jaket */
  const ui = antara(HTML, '/* ==== BUTIK-LUNA-UI-START ==== */', '/* ==== BUTIK-LUNA-UI-END ==== */');
  assert.match(ui, /BUSANA_URUT\.forEach|BUSANA_URUT\.map|BUSANA_URUT/); assert.ok(!/LUNA_THUMB\.jaket_rajin|jaket_rajin:/.test(ui));
});
test('jaket: beli DITOLAK (>= 400) sebelum maupun sesudah punya, saldo tidak berubah; hanya absen hari ke-7 yang memberi; minggu ke-2 tidak dobel', async () => {
  const { app, majukan } = siapkan(); const tok = await login(app, 'lama10', '246810');
  for (const aksi of ['beli', 'busana', 'jajan']) { const b = await app.belanja(post({ aksi, barang: 'jaket_rajin' }, tok)); assert.ok(b.status >= 400, aksi + ' ' + JSON.stringify(b.body)); }
  for (let h = 1; h <= 6; h++) { const r = await absen(app, tok); assert.equal(r.body.barang, null); assert.ok(!(await app.dompet(get(tok))).body.barang.includes('jaket_rajin'), 'hari ' + h + ' belum punya'); majukan(HARI); }
  const r7 = await absen(app, tok); assert.equal(r7.body.hari, 7); assert.equal(r7.body.barang, 'jaket_rajin'); assert.equal(r7.body.jumlah, 4500); assert.equal(r7.body.saldo, 20000);
  let d = await app.dompet(get(tok)); assert.equal(d.body.barang.filter((b) => b === 'jaket_rajin').length, 1);
  const b2 = await app.belanja(post({ aksi: 'beli', barang: 'jaket_rajin' }, tok)); assert.ok(b2.status >= 400); assert.equal((await app.dompet(get(tok))).body.saldo, 20000);
  for (let h = 1; h <= 7; h++) { majukan(HARI); const r = await absen(app, tok); assert.equal(r.body.hari, h); assert.equal(r.body.barang, null); }
  d = await app.dompet(get(tok)); assert.equal(d.body.barang.filter((b) => b === 'jaket_rajin').length, 1, 'tetap satu'); assert.equal(d.body.saldo, 40000);
});
test('jaket: putus di hari ke-6 = tidak dapat jaket', async () => {
  const { app, majukan } = siapkan(); const tok = await login(app, 'gita', '112233');
  for (let h = 1; h <= 6; h++) { await absen(app, tok); majukan(HARI); }
  majukan(HARI); const r = await absen(app, tok); assert.equal(r.body.hari, 1); assert.equal(r.body.barang, null);
  assert.ok(!(await app.dompet(get(tok))).body.barang.includes('jaket_rajin'));
});
test('jaket: siaran rupa — pesan lama (bAtasan 0..3 / tanpa field) tetap terbaca, indeks 4 diterima, indeks 5 ke atas ditolak (-1); hanya PEMILIK yang menyiarkan', () => {
  const dasar = { id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'yard', x: 0, z: 12, rot: 0, gerak: 0, ts: 1, pose: 'stand' };
  assert.equal(FJ.mpValidasiPos(dasar, 'pdiri').bAtasan, -1, 'klien lama tanpa field');
  for (let i = 0; i <= 3; i++) { assert.equal(FJ.mpValidasiPos(Object.assign({}, dasar, { bAtasan: i }), 'pdiri').bAtasan, i); assert.equal(FJ.mpBacaBusana({ bAtasan: i }).bAtasan, i); }
  assert.equal(FJ.mpValidasiPos(Object.assign({}, dasar, { bAtasan: 4 }), 'pdiri').bAtasan, 4); assert.equal(FJ.mpValidasiPresence({ id: 'pabc1', nama: 'tya', gender: 'cewek', realm: 'yard', ts: 1, bAtasan: 4 }, 'pdiri').bAtasan, 4);
  for (const x of [5, 6, 99, -2, 4.5, '4']) { assert.equal(FJ.mpBacaBusana({ bAtasan: x }).bAtasan, -1, String(x)); assert.equal(FJ.mpValidasiPos(Object.assign({}, dasar, { bAtasan: x }), 'pdiri').bAtasan, -1); }
  assert.equal(FJ.busanaBaca({ bAtasan: 4 }).bAtasan, 4);
  assert.deepEqual(FJ.busanaSusun({ atasan: 'jaket_rajin' }, ['jaket_rajin']), { bAtasan: 4 });
  assert.deepEqual(FJ.busanaSusun({ atasan: 'jaket_rajin' }, ['luna_blazer']), {}, 'tidak punya = tidak disiarkan');
  assert.deepEqual(FJ.busanaSusun({ atasan: 'jaket_rajin', bawahan: 'luna_rok' }, ['jaket_rajin', 'luna_rok']), { bAtasan: 4, bBawahan: K.busanaIndeks('luna_rok') });
  assert.deepEqual(FJ.busanaSusun({ bawahan: 'jaket_rajin' }, ['jaket_rajin']), {}, 'slot salah ditolak');
  assert.equal(FJ.MP_BUSANA_KUNCI[0][1], 5);
  /* klien LAMA (batas 4) menerima indeks 4 -> -1 (atasan biasa), tidak menjatuhkan pesan: aturan mpRupaDikenal */
  assert.match(HTML, /function mpRupaDikenal\(/);
});
test('jaket: klien — karakter mengenal atasan "rajin" (indeks 4), menu Tampilan punya bagian Hadiah, kartu absen memakai gambar jaket', () => {
  assert.match(HTML, /KB_ATASAN_B = \['blazer', 'kulit', 'batik', 'cardigan', 'rajin'\]/);
  assert.match(HTML, /var bA = n\(pilih\.bAtasan, -1, 4\)/);
  assert.equal(HTML.split('/* ==== JAKET-RAJIN-START ==== */').length, 2);
  assert.equal(HTML.split('id="rupaHadiah"').length, 2); assert.equal(HTML.split('id="rupaHadiahDeret"').length, 2);
  const r = fungsi('lunaRupaRender'); assert.match(r, /BUSANA_HADIAH/); assert.match(r, /busanaPakai\(id, !pakai\)/);
  assert.match(fungsi('busanaMilik'), /busanaApa\(b\)/); assert.match(fungsi('busanaPakai'), /busanaApa\(id\)/);
  assert.match(fungsi('absenRender'), /absenHadiahGambar\('absen-gambar'\)/); assert.match(fungsi('absenRender'), /absenPakai/);
});
test('teks: nominal lama (Rp1.000 / Rp12.500) tidak tersisa di kartu absen / gelembung Ibu Kos', () => {
  const a = HTML.indexOf('/* ==== ABSEN-START ==== */'), blokAbsen = HTML.slice(a, HTML.indexOf('function langkahHitung(', a));
  assert.ok(!/1\.000|12\.500|1000\b|12500/.test(blokAbsen.replace(/8640\d+|1000\s*\)|\* 1000|, 1000/g, '')), 'angka lama');
});
