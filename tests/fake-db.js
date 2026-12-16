'use strict';
/* Database palsu di memori untuk tes. Meniru perilaku RPC + tabel di
   supabase/migrations/20261113_rasa_aman_fase_a.sql dan RPC lama
   kosan_login / kosan_occupants (yang tidak ada di repo). PIN di sini
   PIN UJI, bukan PIN penghuni asli. */
const crypto = require('node:crypto');
const { pinHash, normalize } = require('../api/_lib/inti');

function buatFakeDb({ penghuni, sekarang = () => Date.now(), batasKamar = 100, gedungGhBuka = false, gedungIjBuka = false }) {
  /* Gedung G & H (1 Des): bendera kosan_config (gedung_gh_open bawaan TERTUTUP) + tiruan CHECK kamar 1..batasKamar di tabel
     uang/kerja (aturan kapasitas 24 Nov: CHECK yang ketinggalan = galat server 5xx, bukan 400). */
  const bendera = { gedung_gh_open: !!gedungGhBuka, gedung_ij_open: !!gedungIjBuka }; /* Gedung I & J (11 Des): gedung_ij_open bawaan TERTUTUP */
  const KAMAR_MAKS_SQL = 100; /* batas p_room di fungsi SQL sesudah migrasi 20261211_kamar_100.sql ('kamar tidak valid') */
  const cekKamar = (room) => { if (!(Number.isInteger(room) && room >= 1 && room <= batasKamar)) { const e = new Error('new row violates check constraint "room_check"'); e.status = 500; throw e; } };
  /* penghuni: [{ room, name, gender: 'Cewek'|'Cowok', pin }] */
  const lama = penghuni.map((p) => ({ room: p.room, name: p.name, gender: p.gender, pin_hash: pinHash(p.pin), gagal: 0, kunci: 0 }));
  const t = { akun: new Map(), sesi: [], log: [], batas: new Map(), gerbang: new Map(),
    /* Kerja & Belanja — meniru tabel supabase/migrations/20261116_kerja_belanja.sql */
    absen: new Map(), /* Absen harian — meniru tabel kosan_absen (supabase/migrations/20261201_absen.sql) */
    dompet: new Map(), mutasi: [], pekerjaan: new Map(), shift: [], barang: new Map(), sewa: new Map(),
    /* Arkade Ria — meniru tabel kosan_skor (supabase/migrations/20261126_arkade_skor.sql) */
    skor: new Map(),
    /* Papan Usul — meniru kosan_usul + kosan_usul_suara + baris usul_putaran di kosan_config (20261203_papan_usul.sql) */
    usul: [], usulPutaran: { angka: 1, buka: true },
    /* Foto profil — meniru tabel kosan_foto_profil + objek Storage `foto-profil` (18 Nov) */
    /* Upgrade Kamar — meniru kosan_kamar_upgrade + baris upgrade_* di kosan_config (20261205_upgrade_kamar.sql) */
    upgrade: new Map(), upgradeHarga: [0, 40000, 80000, 150000], upgradeBuka: true,
    foto: new Map(), fotoObjek: new Map() };
  const raise = (m) => { const e = new Error(m); e.status = 400; throw e; }; /* RAISE EXCEPTION -> PostgREST 400 */
  const kunciP = (room, nama) => room + '|' + nama;
  let mutasiId = 0;
  const PEKERJAAN_SQL = ['kafe', 'warung', 'ronda', 'laundry', 'barista', 'resepsionis', 'pramuniaga']; /* + Kerja di Kota (migrasi 20261127_kerja_kota.sql) */
  function kedaluwarsakan(room, nama, maksDetik) {
    const now = sekarang();
    for (const s of t.shift) if (s.room === room && s.nama_norm === nama && s.status === 'aktif' && s.mulai < now - maksDetik * 1000) { s.status = 'kedaluwarsa'; s.selesai = now; }
  }
  function catatMutasi(room, nama, jumlah, jenis, keterangan, saldo) {
    cekKamar(room);
    t.mutasi.push({ id: ++mutasiId, room, nama_norm: nama, jumlah, jenis, keterangan: String(keterangan || '').slice(0, 80), saldo_sesudah: saldo, dibuat: iso(sekarang()) });
  }
  const iso = (ms) => new Date(ms).toISOString();
  const panggilan = [];
  /* tiru DELETE FROM kosan_login_attempts WHERE name IN (penghuni kamar) */
  const hapusAttempts = (room) => { for (const p of lama) if (p.room === room) { p.gagal = 0; p.kunci = 0; } };

  return {
    _t: t, _lama: lama, _panggilan: panggilan, _bendera: bendera,
    async occupants() { panggilan.push('occupants'); return lama.map((p) => ({ room: p.room, name: p.name })); },
    async loginPin(name, h) {
      panggilan.push('loginPin');
      const p = lama.find((x) => x.name.toLowerCase() === String(name).trim().toLowerCase());
      if (!p) return { ok: false };
      /* Tiru kosan_login asli (terverifikasi Postgres): hitungan gagal
         kumulatif tanpa peluruhan, kunci 15 menit di kegagalan ke-5, dan
         saat terkunci "Terlalu banyak percobaan" HANYA untuk PIN benar. */
      if (p.kunci > sekarang()) return p.pin_hash === h ? { ok: false, terkunci: true } : { ok: false };
      if (p.pin_hash !== h) { if (++p.gagal >= 5) { p.kunci = sekarang() + 15 * 60000; p.gagal = 0; } return { ok: false }; }
      p.gagal = 0;
      return { ok: true, row: { gender: p.gender } };
    },
    async akunAmbil(room) { const a = t.akun.get(room); return a ? Object.assign({}, a) : null; },
    async akunSimpan(a) {
      if (!['cewek', 'cowok'].includes(a.gender)) throw new Error('gender tidak valid');
      const ada = t.akun.get(a.room) || {};
      t.akun.set(a.room, Object.assign({}, ada, { room: a.room, nama_norm: a.nama_norm, gender: a.gender }));
    },
    /* tiru kosan_register lama: nama unik (normalisasi), kunci KOSAN /
       KOSANBARU, kamar diminta atau kamar kosong pertama, maks 20. Galat
       dilempar dengan .status 400 seperti PostgREST (raise exception). */
    async register(a) {
      panggilan.push('register');
      const tolak = (m) => { const e = new Error(m); e.status = 400; throw e; };
      const n = normalize(a.p_name);
      if (!n || n.length > 30) tolak('nama tidak valid');
      if (lama.some((x) => normalize(x.name) === n)) tolak('nama sudah terdaftar');
      if (!['KOSAN', 'KOSANBARU'].includes(a.p_key)) tolak('kunci salah');
      if (!/^[0-9a-f]{8}$/.test(a.p_pin_hash)) tolak('pin tidak valid');
      const terisi = new Set(lama.map((x) => x.room));
      let room = terisi.has(a.p_room) ? 0 : a.p_room;
      for (let r = 1; !room && r <= 20; r++) if (!terisi.has(r)) room = r;
      if (!room) tolak('kosan penuh');
      lama.push({ room, name: n, gender: a.p_gender, pin_hash: a.p_pin_hash, gagal: 0, kunci: 0 });
      return room;
    },
    /* tiru kosan_register_cd (supabase/migrations/20261115_gedung_c_d.sql):
       KOSANC -> kamar kosong terendah 21-30, KOSAND -> 31-40; nama unik di
       semua kamar; pesan penuh menunjuk gedung lain kalau masih ada kamar. */
    async registerCd(a) {
      panggilan.push('registerCd');
      const tolak = (m) => { const e = new Error(m); e.status = 400; throw e; };
      const key = String(a.p_key || '').trim().toUpperCase();
      if (key !== 'KOSANC' && key !== 'KOSAND') tolak('kunci salah');
      const n = normalize(a.p_name);
      if (!n || n.length > 30) tolak('nama tidak valid');
      if (!/^[a-z0-9 _.\-]+$/.test(n) || !/[a-z0-9]/.test(n)) tolak('username tidak valid');
      if (!['Cewek', 'Cowok'].includes(a.p_gender)) tolak('gender tidak valid');
      if (!/^[0-9a-f]{8}$/.test(a.p_pin_hash)) tolak('pin tidak valid');
      if (lama.some((x) => normalize(x.name) === n)) tolak('nama sudah terdaftar');
      const [lo, hi] = key === 'KOSANC' ? [21, 30] : [31, 40];
      const terisi = new Set(lama.map((x) => x.room));
      let room = (a.p_room >= lo && a.p_room <= hi && !terisi.has(a.p_room)) ? a.p_room : 0;
      for (let r = lo; !room && r <= hi; r++) if (!terisi.has(r)) room = r;
      if (!room) {
        const lain = key === 'KOSANC' ? [31, 40] : [21, 30];
        const isiLain = lama.filter((x) => x.room >= lain[0] && x.room <= lain[1]).length;
        if (isiLain < 10) tolak(key === 'KOSANC' ? 'Gedung C penuh — kode Gedung D ada di caption video terbaru' : 'Gedung D penuh — kode Gedung C ada di caption video terbaru');
        tolak('kosan penuh');
      }
      lama.push({ room, name: n, gender: a.p_gender, pin_hash: a.p_pin_hash, gagal: 0, kunci: 0 });
      return room;
    },
    /* tiru kosan_register_ef (supabase/migrations/20261117_gedung_e_f.sql):
       KOSANE -> kamar kosong terendah 41-50, KOSANF -> 51-60; nama unik di
       semua kamar; pesan penuh menunjuk gedung lain kalau masih ada kamar. */
    async registerEf(a) {
      panggilan.push('registerEf');
      const tolak = (m) => { const e = new Error(m); e.status = 400; throw e; };
      const key = String(a.p_key || '').trim().toUpperCase();
      if (key !== 'KOSANE' && key !== 'KOSANF') tolak('kunci salah');
      const n = normalize(a.p_name);
      if (!n || n.length > 30) tolak('nama tidak valid');
      if (!/^[a-z0-9 _.\-]+$/.test(n) || !/[a-z0-9]/.test(n)) tolak('username tidak valid');
      if (!['Cewek', 'Cowok'].includes(a.p_gender)) tolak('gender tidak valid');
      if (!/^[0-9a-f]{8}$/.test(a.p_pin_hash)) tolak('pin tidak valid');
      if (lama.some((x) => normalize(x.name) === n)) tolak('nama sudah terdaftar');
      const [lo, hi] = key === 'KOSANE' ? [41, 50] : [51, 60];
      const terisi = new Set(lama.map((x) => x.room));
      let room = (a.p_room >= lo && a.p_room <= hi && !terisi.has(a.p_room)) ? a.p_room : 0;
      for (let r = lo; !room && r <= hi; r++) if (!terisi.has(r)) room = r;
      if (!room) {
        const lain = key === 'KOSANE' ? [51, 60] : [41, 50];
        const isiLain = lama.filter((x) => x.room >= lain[0] && x.room <= lain[1]).length;
        if (isiLain < 10) tolak(key === 'KOSANE' ? 'Gedung E penuh — kode Gedung F ada di caption video terbaru' : 'Gedung F penuh — kode Gedung E ada di caption video terbaru');
        tolak('kosan penuh');
      }
      lama.push({ room, name: n, gender: a.p_gender, pin_hash: a.p_pin_hash, gagal: 0, kunci: 0 });
      return room;
    },
    /* tiru kosan_register_gh (supabase/migrations/20261202_kode_satu.sql; gerbang gedung_gh_open: tertutup = tolak):
       KOSANBARU / KOSANG -> kamar kosong terendah 61-70, penuh -> 71-80; KOSANH -> 71-80, penuh -> 61-70;
       nama unik di semua kamar; G + H penuh -> 'kosan penuh'. */
    async registerGh(a) {
      panggilan.push('registerGh');
      const tolak = (m) => { const e = new Error(m); e.status = 400; throw e; };
      if (!bendera.gedung_gh_open) tolak('gedung belum dibuka');
      const key = String(a.p_key || '').trim().toUpperCase();
      if (key !== 'KOSANBARU' && key !== 'KOSANG' && key !== 'KOSANH') tolak('kunci salah');
      const n = normalize(a.p_name);
      if (!n || n.length > 30) tolak('nama tidak valid');
      if (!/^[a-z0-9 _.\-]+$/.test(n) || !/[a-z0-9]/.test(n)) tolak('username tidak valid');
      if (!['Cewek', 'Cowok'].includes(a.p_gender)) tolak('gender tidak valid');
      if (!/^[0-9a-f]{8}$/.test(a.p_pin_hash)) tolak('pin tidak valid');
      if (lama.some((x) => normalize(x.name) === n)) tolak('nama sudah terdaftar');
      const urut = key === 'KOSANH' ? [[71, 80], [61, 70]] : [[61, 70], [71, 80]];
      const terisi = new Set(lama.map((x) => x.room));
      let room = (a.p_room >= urut[0][0] && a.p_room <= urut[0][1] && !terisi.has(a.p_room)) ? a.p_room : 0;
      for (const [lo, hi] of urut) for (let r = lo; !room && r <= hi; r++) if (!terisi.has(r)) room = r;
      if (!room) tolak('kosan penuh');
      lama.push({ room, name: n, gender: a.p_gender, pin_hash: a.p_pin_hash, gagal: 0, kunci: 0 });
      return room;
    },
    /* tiru kosan_register_ij (supabase/migrations/20261211_kamar_100.sql; gerbang gedung_ij_open: tertutup = tolak):
       LOTUS100 -> kamar kosong terendah 81-90, penuh -> 91-100; nama unik di semua kamar;
       I + J penuh -> 'kosan penuh'. */
    async registerIj(a) {
      panggilan.push('registerIj');
      const tolak = (m) => { const e = new Error(m); e.status = 400; throw e; };
      if (!bendera.gedung_ij_open) tolak('gedung belum dibuka');
      const key = String(a.p_key || '').trim().toUpperCase();
      if (key !== 'LOTUS100') tolak('kunci salah');
      const n = normalize(a.p_name);
      if (!n || n.length > 30) tolak('nama tidak valid');
      if (!/^[a-z0-9 _.\-]+$/.test(n) || !/[a-z0-9]/.test(n)) tolak('username tidak valid');
      if (!['Cewek', 'Cowok'].includes(a.p_gender)) tolak('gender tidak valid');
      if (!/^[0-9a-f]{8}$/.test(a.p_pin_hash)) tolak('pin tidak valid');
      if (lama.some((x) => normalize(x.name) === n)) tolak('nama sudah terdaftar');
      const urut = [[81, 90], [91, 100]];
      const terisi = new Set(lama.map((x) => x.room));
      let room = (a.p_room >= urut[0][0] && a.p_room <= urut[0][1] && !terisi.has(a.p_room)) ? a.p_room : 0;
      for (const [lo, hi] of urut) for (let r = lo; !room && r <= hi; r++) if (!terisi.has(r)) room = r;
      if (!room) tolak('kosan penuh');
      cekKamar(room); /* CHECK kosan_residents */
      lama.push({ room, name: n, gender: a.p_gender, pin_hash: a.p_pin_hash, gagal: 0, kunci: 0 });
      return room;
    },
    /* tiru baca kosan_config.gedung_ij_open (db.gedungIjBuka). t.benderaRusak = true meniru galat baca. */
    async gedungIjBuka() {
      panggilan.push('gedungIjBuka');
      if (t.benderaRusak) { const e = new Error('supabase 503'); e.status = 503; throw e; }
      return bendera.gedung_ij_open === true;
    },
    async akunBuka(room) {
      t.gerbang.delete('pin:' + room); t.gerbang.delete('pw:' + room); hapusAttempts(room);
    },
    async akunReset(room) {
      t.gerbang.delete('pin:' + room); t.gerbang.delete('pw:' + room); hapusAttempts(room);
      for (const s of t.sesi) if (s.room === room && !s.dicabut) s.dicabut = iso(sekarang());
    },
    async sesiBuat(row) {
      if (!/^[0-9a-f]{64}$/.test(row.token_sha256)) throw new Error('token_sha256 tidak valid');
      const s = Object.assign({ id: crypto.randomUUID(), dibuat: iso(sekarang()), dipakai: iso(sekarang()), dicabut: null }, row);
      t.sesi.push(s); return Object.assign({}, s);
    },
    async sesiAmbil(sha) { const s = t.sesi.find((x) => x.token_sha256 === sha); return s ? Object.assign({}, s) : null; },
    async sesiPerbarui(id, patch) { const s = t.sesi.find((x) => x.id === id); if (s) Object.assign(s, patch); },
    async logPerangkat(row) { t.log.push(Object.assign({ dibuat: iso(sekarang()) }, row)); },
    async batasTambah(kunci, detik) {
      const j = Math.floor(sekarang() / 1000 / detik) * detik;
      const k = kunci + '@' + j;
      const n = (t.batas.get(k) || 0) + 1; t.batas.set(k, n); return n;
    },
    /* meniru kosan_batas_kembali: jendela sama dengan batasTambah, tidak di bawah 0 */
    async batasKembali(kunci, detik) {
      const j = Math.floor(sekarang() / 1000 / detik) * detik;
      const k = kunci + '@' + j;
      if (t.batas.get(k) > 0) t.batas.set(k, t.batas.get(k) - 1);
    },
    /* meniru kosan_gerbang_ambil/lepas: atomik karena JS satu thread dan
       tidak ada await di dalamnya */
    async gerbangAmbil(kunci, g) {
      const now = sekarang();
      const baru = !t.gerbang.has(kunci);
      const x = t.gerbang.get(kunci) || { n: 0, terakhir: now, kunci: 0 };
      if (x.kunci > now) { t.gerbang.set(kunci, x); return false; }
      if (baru || x.terakhir < now - g.jendelaDetik * 1000) {
        const m = /^pin:(\d{1,3})$/.exec(kunci);
        if (m) hapusAttempts(+m[1]);
        x.n = 0; x.kunci = 0;
      } else if (x.kunci) { x.n = 0; x.kunci = 0; }
      x.n += 1; x.terakhir = now;
      if (x.n > g.maks) { x.kunci = now + g.kunciDetik * 1000; t.gerbang.set(kunci, x); return false; }
      t.gerbang.set(kunci, x); return true;
    },
    async gerbangLepas(kunci) { const x = t.gerbang.get(kunci); if (x && x.n > 0) x.n -= 1; },

    /* ---- Kerja & Belanja: tiruan fungsi SQL (atomik: tanpa await di dalam) ---- */
    async dompetBaca({ room, nama, tanggal, bulan, maksDetik }) {
      panggilan.push('dompetBaca');
      kedaluwarsakan(room, nama, maksDetik);
      const k = kunciP(room, nama), milik = (s) => s.room === room && s.nama_norm === nama;
      const aktif = t.shift.filter((s) => milik(s) && s.status === 'aktif').sort((a, b) => b.mulai - a.mulai)[0];
      const selesai = t.shift.filter((s) => milik(s) && s.status === 'selesai');
      return {
        saldo: t.dompet.has(k) ? t.dompet.get(k) : 0,
        pekerjaan: [...t.pekerjaan.values()].filter(milik).sort((a, b) => (a.pekerjaan < b.pekerjaan ? -1 : 1)).map((p) => ({ pekerjaan: p.pekerjaan, shift_total: p.shift_total })),
        shift_hari_ini: selesai.filter((s) => s.tanggal === tanggal).length,
        shift_aktif: aktif ? { id: aktif.id, pekerjaan: aktif.pekerjaan, mulai: iso(aktif.mulai) } : null,
        terakhir_selesai: selesai.length ? iso(Math.max(...selesai.map((s) => s.selesai))) : null,
        sewa_bulan: bulan, sewa_lunas: t.sewa.has(k + '|' + bulan),
        barang: [...(t.barang.get(k) || [])],
        riwayat: t.mutasi.filter(milik).sort((a, b) => b.id - a.id).slice(0, 10)
          .map((m) => ({ jumlah: m.jumlah, jenis: m.jenis, keterangan: m.keterangan, saldo_sesudah: m.saldo_sesudah, dibuat: m.dibuat })),
        sekarang: iso(sekarang())
      };
    },
    async kerjaDaftar({ room, nama, pekerjaan }) {
      if (PEKERJAAN_SQL.indexOf(pekerjaan) === -1) raise('pekerjaan tidak valid');
      const k = kunciP(room, nama) + '|' + pekerjaan;
      if (!t.pekerjaan.has(k)) t.pekerjaan.set(k, { room, nama_norm: nama, pekerjaan, shift_total: 0, terdaftar: iso(sekarang()) });
      return { pekerjaan, shift_total: t.pekerjaan.get(k).shift_total };
    },
    async kerjaMulai({ room, nama, pekerjaan, tanggal, maksHari, jedaDetik, maksDetik }) {
      panggilan.push('kerjaMulai');
      if (!t.pekerjaan.has(kunciP(room, nama) + '|' + pekerjaan)) raise('belum_daftar');
      kedaluwarsakan(room, nama, maksDetik);
      const now = sekarang(), milik = (s) => s.room === room && s.nama_norm === nama;
      const selesai = t.shift.filter((s) => milik(s) && s.status === 'selesai');
      if (selesai.filter((s) => s.tanggal === tanggal).length >= maksHari) raise('batas_hari');
      const terakhir = selesai.length ? Math.max(...selesai.map((s) => s.selesai)) : 0;
      if (terakhir && terakhir > now - jedaDetik * 1000) raise('jeda:' + Math.ceil((terakhir + jedaDetik * 1000 - now) / 1000));
      for (const s of t.shift) if (milik(s) && s.status === 'aktif') { s.status = 'batal'; s.selesai = now; } /* satu shift aktif per penghuni */
      const s = { id: crypto.randomUUID(), room, nama_norm: nama, pekerjaan, tanggal, mulai: now, selesai: null, status: 'aktif', gaji: null, tip: null, benar: null, salah: null };
      t.shift.push(s);
      return { id: s.id, mulai: iso(now) };
    },
    async kerjaShift({ room, nama, shift }) {
      const s = t.shift.find((x) => x.id === shift && x.room === room && x.nama_norm === nama);
      if (!s) return null;
      const p = t.pekerjaan.get(kunciP(room, nama) + '|' + s.pekerjaan);
      return { pekerjaan: s.pekerjaan, status: s.status, detik: Math.floor((sekarang() - s.mulai) / 1000), shift_total: p ? p.shift_total : 0 };
    },
    async kerjaSelesai({ room, nama, shift, gaji, tip, benar, salah, minDetik, maksDetik, keterangan }) {
      panggilan.push('kerjaSelesai');
      if (!(gaji >= 0 && tip >= 0 && gaji <= 20000 && tip <= 20000 && gaji + tip <= 25000)) raise('upah tidak valid'); /* jumlah 25.000 = kosan_kerja_selesai sesudah migrasi Kerja di Kota; 20.000 per kolom = CHECK kosan_shift */
      const s = t.shift.find((x) => x.id === shift && x.room === room && x.nama_norm === nama);
      if (!s) raise('shift_tidak_ada');
      if (s.status !== 'aktif') raise('shift_tidak_aktif');
      const now = sekarang();
      if (now - s.mulai < minDetik * 1000) raise('terlalu_cepat');
      if (now - s.mulai > maksDetik * 1000) raise('kedaluwarsa');
      Object.assign(s, { status: 'selesai', selesai: now, gaji, tip, benar, salah });
      const kp = kunciP(room, nama) + '|' + s.pekerjaan;
      if (!t.pekerjaan.has(kp)) t.pekerjaan.set(kp, { room, nama_norm: nama, pekerjaan: s.pekerjaan, shift_total: 0, terdaftar: iso(now) });
      const p = t.pekerjaan.get(kp); p.shift_total += 1;
      const k = kunciP(room, nama), saldo = (t.dompet.get(k) || 0) + gaji + tip;
      t.dompet.set(k, saldo);
      if (gaji + tip > 0) catatMutasi(room, nama, gaji + tip, 'gaji', keterangan, saldo);
      return { saldo, shift_total: p.shift_total, pekerjaan: s.pekerjaan };
    },
    async kerjaBatal({ room, nama, shift }) {
      const s = t.shift.find((x) => x.id === shift && x.room === room && x.nama_norm === nama && x.status === 'aktif');
      if (!s) return false;
      s.status = 'batal'; s.selesai = sekarang();
      return true;
    },
    async beli({ room, nama, barang, harga, unik, keterangan }) {
      panggilan.push('beli');
      if (!(Number.isInteger(harga) && harga > 0 && harga <= 1000000)) raise('harga tidak valid');
      const k = kunciP(room, nama);
      const milik = t.barang.get(k) || new Set();
      if (unik && milik.has(barang)) raise('sudah_punya');
      const saldo = t.dompet.get(k) || 0;
      if (saldo < harga) raise('saldo_kurang');
      if (unik) { milik.add(barang); t.barang.set(k, milik); }
      t.dompet.set(k, saldo - harga);
      catatMutasi(room, nama, -harga, 'beli', keterangan, saldo - harga);
      return { saldo: saldo - harga };
    },
    /* ---- Papan Usul: tiruan kosan_usul_* (supabase/migrations/20261203_papan_usul.sql; atomik: tanpa await di dalam) ---- */
    async usulBaca({ room }) {
      panggilan.push('usulBaca');
      if (room !== null) cekKamar(room);
      const u = t.usul.filter((x) => x.putaran === t.usulPutaran.angka && x.status === 'aktif')
        .map((x) => ({ id: x.id, teks: x.teks, nama: x.nama_norm, room: x.room, suara: x.suara.size, aku: room !== null && x.suara.has(room), milikku: room !== null && x.room === room, _d: x.dibuat }))
        .sort((a, b) => b.suara - a.suara || a._d - b._d || a.id - b.id).slice(0, 100); /* SQL: limit 100 (satu usul aktif per kamar) */
      u.forEach((x) => { delete x._d; });
      return { putaran: t.usulPutaran.angka, buka: t.usulPutaran.buka, usul: u };
    },
    async usulTulis({ room, nama, teks }) {
      panggilan.push('usulTulis');
      cekKamar(room);
      if (typeof teks !== 'string' || Array.from(teks).length < 4 || Array.from(teks).length > 80 || /[<>\u0000-\u001f\u007f]/.test(teks) || teks !== teks.trim()) raise('teks tidak valid');
      if (!t.usulPutaran.buka) raise('usul_tutup');
      if (t.usul.some((x) => x.putaran === t.usulPutaran.angka && x.room === room && x.status === 'aktif')) raise('usul_sudah_ada');
      const id = t.usul.length + 1;
      t.usul.push({ id, putaran: t.usulPutaran.angka, room, nama_norm: nama, teks, status: 'aktif', dibuat: sekarang(), suara: new Map() });
      return { id, putaran: t.usulPutaran.angka };
    },
    async usulDukung({ room, nama, usul, dukung }) {
      panggilan.push('usulDukung');
      cekKamar(room);
      if (!Number.isInteger(usul) || usul < 1 || typeof dukung !== 'boolean') raise('usul tidak valid');
      if (!t.usulPutaran.buka) raise('usul_tutup');
      const x = t.usul.find((y) => y.id === usul && y.putaran === t.usulPutaran.angka && y.status === 'aktif');
      if (!x) raise('usul_tidak_ada');
      if (x.room === room) raise('usul_sendiri');
      if (dukung) { if (!x.suara.has(room)) x.suara.set(room, nama); } else x.suara.delete(room);
      return { id: usul, suara: x.suara.size, dukung };
    },
    async usulTarik({ room, nama }) {
      panggilan.push('usulTarik');
      cekKamar(room);
      const x = t.usul.find((y) => y.putaran === t.usulPutaran.angka && y.room === room && y.status === 'aktif');
      if (!x) raise('usul_tidak_ada');
      x.status = 'ditarik';
      return { id: x.id };
    },
    /* ---- Absen harian: tiruan kosan_absen / kosan_absen_baca (atomik: tanpa await di dalam) ---- */
    async absen({ room, nama, tanggal, hadiah, barang }) {
      panggilan.push('absen');
      cekKamar(room);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) raise('tanggal tidak valid');
      if (tanggal !== new Date(sekarang() + 7 * 3600000).toISOString().slice(0, 10)) raise('tanggal tidak valid'); /* SQL: harus = tanggal WIB database */
      if (!(Array.isArray(hadiah) && hadiah.length === 7 && hadiah.every((h) => Number.isInteger(h) && h >= 1 && h <= 5000))) raise('hadiah tidak valid');
      if (!/^[a-z0-9_]{2,30}$/.test(String(barang))) raise('barang tidak valid');
      const k = kunciP(room, nama), c = t.absen.get(k);
      let hari = 1;
      if (c) {
        if (c.terakhir >= tanggal) raise('sudah_absen');
        const kemarin = new Date(Date.parse(tanggal + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
        hari = c.terakhir === kemarin && c.beruntun < 7 ? c.beruntun + 1 : 1;
      }
      const total = (c ? c.total : 0) + 1;
      t.absen.set(k, { terakhir: tanggal, beruntun: hari, total });
      const jumlah = hadiah[hari - 1], saldo = (t.dompet.get(k) || 0) + jumlah;
      t.dompet.set(k, saldo);
      catatMutasi(room, nama, jumlah, 'absen', 'Uang jajan absen hari ke-' + hari, saldo);
      let baru = false;
      if (hari === 7) { const punya = t.barang.get(k) || new Set(); baru = !punya.has(barang); punya.add(barang); t.barang.set(k, punya); }
      return { hari, jumlah, saldo, barang_baru: baru, total };
    },
    async absenBaca({ room, nama }) {
      panggilan.push('absenBaca');
      const c = t.absen.get(kunciP(room, nama));
      return c ? { terakhir: c.terakhir, beruntun: c.beruntun, total: c.total } : null;
    },
    async sewaBayar({ room, nama, bulan, jumlah, keterangan }) {
      panggilan.push('sewaBayar');
      if (!(Number.isInteger(jumlah) && jumlah > 0 && jumlah <= 1000000)) raise('jumlah tidak valid');
      const k = kunciP(room, nama);
      if (t.sewa.has(k + '|' + bulan)) raise('sudah_lunas');
      const saldo = t.dompet.get(k) || 0;
      if (saldo < jumlah) raise('saldo_kurang');
      t.sewa.set(k + '|' + bulan, { jumlah, dibayar: iso(sekarang()) });
      t.dompet.set(k, saldo - jumlah);
      catatMutasi(room, nama, -jumlah, 'sewa', keterangan, saldo - jumlah);
      return { saldo: saldo - jumlah, bulan };
    },
    /* ---- Arkade Ria: tiruan kosan_skor_kirim / kosan_skor_papan (atomik: tanpa await di dalam) ---- */
    async skorKirim({ room, nama, game, minggu, skor, hadiah }) {
      panggilan.push('skorKirim');
      if (!(Number.isInteger(room) && room >= 1 && room <= KAMAR_MAKS_SQL)) raise('kamar tidak valid');
      if (['capit', 'balap', 'dansa'].indexOf(game) === -1) raise('game tidak valid');
      if (!(Number.isInteger(skor) && skor >= 0 && skor <= 100000)) raise('skor tidak valid');
      const k = kunciP(room, nama) + '|' + game + '|' + minggu;
      const lama = t.skor.get(k);
      const rekor = !lama || skor > lama.skor;
      if (!lama) t.skor.set(k, { room, nama_norm: nama, game, minggu, skor, main: 1, diperbarui: sekarang() });
      else { lama.main += 1; if (rekor) { lama.skor = skor; lama.diperbarui = sekarang(); } }
      let hadiahBaru = false;
      if (hadiah) {
        const kp = kunciP(room, nama), milik = t.barang.get(kp) || new Set();
        if (!milik.has(hadiah)) { milik.add(hadiah); t.barang.set(kp, milik); hadiahBaru = true; }
      }
      return { terbaik: t.skor.get(k).skor, rekor, hadiah_baru: hadiahBaru };
    },
    async skorPapan({ minggu, batas }) {
      panggilan.push('skorPapan');
      const out = [];
      for (const g of ['capit', 'balap', 'dansa']) {
        [...t.skor.values()].filter((r) => r.game === g && r.minggu === minggu && r.skor > 0)
          .sort((a, b) => b.skor - a.skor || a.diperbarui - b.diperbarui).slice(0, batas)
          .forEach((r) => out.push({ game: g, nama: r.nama_norm, skor: r.skor }));
      }
      return out;
    },
    /* Foto profil (18 Nov) — kunci objek = nomor kamar; _fotoUnggah menaruh
       objek seolah sudah di-PUT ke Storage lewat signed URL. */
    fotoUrlPublik(room) { return 'https://foto.test/foto-profil/' + room; },
    /* Warna Kamar — meniru kosan_kamar_gaya + kosan_gaya_baca / kosan_gaya_simpan (supabase/migrations/20261127_warna_kamar.sql).
       t.gayaRusak = true meniru tabel yang belum dimigrasi (PostgREST 404). */
    async gayaBaca({ room, nama }) {
      panggilan.push('gayaBaca');
      if (t.gayaRusak) { const e = new Error('Could not find the function public.kosan_gaya_baca'); e.status = 404; throw e; }
      const g = (t.gaya || (t.gaya = new Map())).get(kunciP(room, nama));
      return g ? Object.assign({}, g) : null;
    },
    async gayaSimpan({ room, nama, dinding, lantai, selimut }) {
      panggilan.push('gayaSimpan');
      if (t.gayaRusak) { const e = new Error('Could not find the function public.kosan_gaya_simpan'); e.status = 404; throw e; }
      if (!Number.isInteger(room) || room < 1 || room > KAMAR_MAKS_SQL) raise('kamar tidak valid');
      if (typeof nama !== 'string' || nama.length < 1 || nama.length > 30) raise('nama tidak valid');
      if (!/^d[0-9]{1,2}$/.test(dinding) || !/^l[0-9]{1,2}$/.test(lantai) || !/^s[0-9]{1,2}$/.test(selimut)) raise('pilihan tidak valid');
      (t.gaya || (t.gaya = new Map())).set(kunciP(room, nama), { dinding, lantai, selimut });
      return { dinding, lantai, selimut };
    },
    /* Tata Kamar — meniru kosan_kamar_tata + kosan_tata_baca / kosan_tata_simpan + kosan_tata_sah (supabase/migrations/20261127_tata_kamar.sql).
       t.tataRusak = true meniru tabel yang belum dimigrasi (PostgREST 404). */
    async tataBaca({ room, nama }) {
      panggilan.push('tataBaca');
      if (t.tataRusak) { const e = new Error('Could not find the function public.kosan_tata_baca'); e.status = 404; throw e; }
      const g = (t.tata || (t.tata = new Map())).get(kunciP(room, nama));
      return g ? JSON.parse(g) : null;
    },
    async tataSimpan({ room, nama, tata }) {
      panggilan.push('tataSimpan');
      if (t.tataRusak) { const e = new Error('Could not find the function public.kosan_tata_simpan'); e.status = 404; throw e; }
      if (!Number.isInteger(room) || room < 1 || room > KAMAR_MAKS_SQL) raise('kamar tidak valid');
      if (typeof nama !== 'string' || nama.length < 1 || nama.length > 30) raise('nama tidak valid');
      const m = t.tata || (t.tata = new Map());
      if (tata === null || tata === undefined) { m.delete(kunciP(room, nama)); return null; }
      const teks = JSON.stringify(tata), kunci = (tata && typeof tata === 'object' && !Array.isArray(tata)) ? Object.keys(tata) : null;
      const sah = kunci && teks.length <= 700 && kunci.length >= 1 && kunci.length <= 16 && kunci.every((k) => /^[a-z][a-z_]{1,19}$/.test(k) && Array.isArray(tata[k]) && tata[k].length === 3 &&
        tata[k].every(Number.isInteger) && Math.abs(tata[k][0]) <= 5500 && Math.abs(tata[k][1]) <= 3500 && tata[k][2] >= 0 && tata[k][2] <= 3);
      if (!sah) raise('tata tidak valid');
      m.set(kunciP(room, nama), teks); (t.tataTingkat || (t.tataTingkat = new Map())).set(kunciP(room, nama), 0); /* fungsi lama: selalu koordinat kamar 8 m */
      return JSON.parse(teks);
    },
    /* Upgrade Kamar — meniru kosan_kamar_upgrade + baris upgrade_* di kosan_config + kosan_upgrade_baca / _beli / _daftar + kosan_tata_baca2 / _simpan2
       (supabase/migrations/20261205_upgrade_kamar.sql). Atomik: tanpa await di dalam. t.upgradeRusak = true meniru database yang belum dimigrasi (PostgREST 404). */
    async upgradeBaca({ room, nama }) {
      panggilan.push('upgradeBaca');
      if (t.upgradeRusak) { const e = new Error('Could not find the function public.kosan_upgrade_baca'); e.status = 404; throw e; }
      return { tingkat: t.upgrade.get(kunciP(room, nama)) || 0, harga: t.upgradeHarga.slice(), buka: t.upgradeBuka };
    },
    async upgradeBeli({ room, nama, tingkat, harga, keterangan }) {
      panggilan.push('upgradeBeli');
      if (t.upgradeRusak) { const e = new Error('Could not find the function public.kosan_upgrade_beli'); e.status = 404; throw e; }
      if (!Number.isInteger(room) || room < 1 || room > KAMAR_MAKS_SQL) raise('kamar tidak valid');
      if (!Number.isInteger(tingkat) || tingkat < 1 || tingkat > 3) raise('tingkat tidak valid');
      if (!Number.isInteger(harga) || harga < 1000 || harga > 1000000) raise('harga tidak valid');
      if (!t.upgradeBuka) raise('upgrade_tutup');
      const k = kunciP(room, nama);
      if (!t.dompet.has(k)) raise('saldo_kurang');
      const kini = t.upgrade.get(k) || 0;
      if (tingkat <= kini) raise('upgrade_sudah');
      if (tingkat !== kini + 1) raise('upgrade_urut');
      const h = t.upgradeHarga[tingkat];
      if (harga !== h) raise('upgrade_harga');
      const saldo = t.dompet.get(k);
      if (saldo < h) raise('saldo_kurang');
      cekKamar(room);
      t.dompet.set(k, saldo - h); t.upgrade.set(k, tingkat);
      catatMutasi(room, nama, -h, 'beli', keterangan, saldo - h);
      return { saldo: saldo - h, tingkat, harga: h };
    },
    async upgradeDaftar() {
      panggilan.push('upgradeDaftar');
      if (t.upgradeRusak) { const e = new Error('Could not find the function public.kosan_upgrade_daftar'); e.status = 404; throw e; }
      const o = {};
      for (const [k, v] of t.upgrade) { const [room, nama] = k.split('|'); if (lama.some((p) => p.room === +room && normalize(p.name) === nama) || [...t.akun.values()].some((a) => a.room === +room)) o[room] = v; }
      return o;
    },
    async tataBaca2({ room, nama }) {
      panggilan.push('tataBaca2');
      if (t.upgradeRusak) { const e = new Error('Could not find the function public.kosan_tata_baca2'); e.status = 404; throw e; }
      const g = (t.tata || (t.tata = new Map())).get(kunciP(room, nama));
      return { tata: g ? JSON.parse(g) : null, tingkat: (g && t.tataTingkat && t.tataTingkat.get(kunciP(room, nama))) || 0 };
    },
    async tataSimpan2({ room, nama, tata, tingkat }) {
      panggilan.push('tataSimpan2');
      if (t.upgradeRusak) { const e = new Error('Could not find the function public.kosan_tata_simpan2'); e.status = 404; throw e; }
      if (!Number.isInteger(tingkat) || tingkat < 0 || tingkat > 3) raise('tingkat tidak valid');
      if ((t.upgrade.get(kunciP(room, nama)) || 0) !== tingkat) raise('tingkat_beda');
      const r = await this.tataSimpan({ room, nama, tata }); /* aturan bentuk sama; tanpa await lain sebelum menulis tingkat */
      if (tata !== null && tata !== undefined) t.tataTingkat.set(kunciP(room, nama), tingkat);
      return r;
    },
    async fotoAmbil(room) { return t.foto.get(room) || null; },
    async fotoSimpan(room, url) { t.foto.set(room, { url, diperbarui: iso(sekarang()) }); },
    async fotoMintaUrl(room) { return { unggah: 'https://foto.test/unggah/' + room + '?token=uji' }; },
    async fotoUnduh(room) {
      if (!t.fotoObjek.has(room)) { const e = new Error('foto tidak ditemukan'); e.status = 404; throw e; }
      return Buffer.from(t.fotoObjek.get(room));
    },
    async fotoHapus(room) { t.fotoObjek.delete(room); },
    _fotoUnggah(room, buf) { t.fotoObjek.set(room, Buffer.from(buf)); }
  };
}

module.exports = { buatFakeDb };
