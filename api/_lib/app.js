'use strict';
/* Ronde rasa aman, Fase A — logika endpoint (tanpa Vercel, tanpa fetch).
   Semua akses data lewat `db` (lihat db.js untuk Supabase, tests/fake-db.js
   untuk tes). Setiap handler menerima ctx { method, headers, body, ip } dan
   mengembalikan { status, body, cookies? }.

   Perbaikan 9 (keputusan Ryan 14 Nov 14:53/14:58/15:00): lapisan password
   DICABUT TOTAL — login penghuni = username + PIN (keypad), PIN benar
   langsung membuat sesi. Tidak ada password, scrypt, tiket setup, maupun
   cek HIBP di alur mana pun.
   Aturan: PIN + token sesi tidak pernah disimpan mentah, tidak pernah
   dikembalikan, tidak pernah ditulis ke log. */
const I = require('./inti');
const K = require('./kerja');
const KK = require('./kerjakota'); /* Kerja di Kota: aturan murni (sama persis dengan blok KERJA-KOTA klien) */
const G = require('./gaya'); /* Warna Kamar: daftar putih pilihan warna kamar */
const TATA = require('./tata'); /* Tata Kamar: aturan tata letak (sama dengan klien) */
const UG = require('./upgrade'); /* Upgrade Kamar: tingkat, harga bawaan, aturan tata per tingkat (sama dengan klien) */
const A = require('./arkade');
const U = require('./usul'); /* Papan Usul: pembersih + saringan teks (sama persis dengan blok USUL klien) */
const AB = require('./absen'); /* Absen harian ke Ibu Kos: aturan murni (sama persis dengan blok ABSEN klien) */

const MENIT = 60 * 1000, JAM = 60 * MENIT, HARI = 24 * JAM;
const UMUR_INGAT = 30 * HARI; /* "Ingat saya": 30 hari, diperpanjang saat dipakai */
const UMUR_BIASA = 12 * JAM; /* tanpa "Ingat saya": batas server 12 jam */
const PERPANJANG_TIAP = JAM; /* tulis ulang dipakai/kedaluwarsa maks sekali per jam */
const BATAS = { masuk: 20, daftar: 20, kamar: 60, papan: 240, usul: 240, tingkat: 600 }; /* per jaringan (HMAC IP, IPv6 per /64) per jam */
/* Gerbang percobaan PIN per kamar, DICADANGKAN sebelum verifikasi (atomik
   di DB), jadi permintaan paralel tidak bisa melewatinya. Percobaan yang
   berhasil dikembalikan. Selama terkunci, PIN benar maupun salah dijawab
   SAMA dan kosan_login tidak dipanggil (kunci lama kosan_login bisa jadi
   penunjuk PIN). Jendela geser dari percobaan TERAKHIR; saat gerbang mulai
   dari nol karena sepi, kosan_gerbang_ambil ikut menghapus
   kosan_login_attempts kamar itu (tanpa dobel-hitung).
   Trade-off yang DITERIMA: orang yang tahu username bisa terus mengunci
   akun (6 tebakan tiap 20 menit). Pemilik membuka dengan
   kosan_akun_buka(N) — lihat docs/RASA-AMAN-FASE-A.md. */
const GERBANG = { maks: 5, jendelaDetik: 15 * 60, kunciDetik: 20 * 60 };
/* Kerja & Belanja: batas per KAMAR (bukan per IP — penghuni di balik CGNAT operator seluler
   berbagi IP) per jam. Pemakaian wajar jauh di bawahnya (3 shift sehari = 9-12 panggilan). */
const BATAS_PENGHUNI = { tata: 240, gaya: 120, dompet: 600, kerja: 120, belanja: 60, foto: 30, skor: 240, absen: 20, usul: 90, upgrade: 20 };
/* Papan Usul (3 Des): baca = BATAS.usul per jaringan per jam (tamu boleh baca); semua aksi penghuni = BATAS_PENGHUNI.usul per kamar per jam;
   menulis usul dibatasi lagi per kamar per jam (tarik-tulis berulang) */
const BATAS_USUL = { tulis: 5 };
const PESAN_KERJA = {
  belum_daftar: 'Daftar dulu di papan lowongan ya.',
  batas_hari: 'Jatah kerja hari ini sudah habis (' + K.BATAS_KERJA.shiftHari + ' shift). Besok lagi ya!',
  jeda: 'Istirahat dulu sebentar sebelum shift berikutnya.',
  ada_shift: 'Kamu masih punya shift yang berjalan.',
  belum_buka: 'Ronda malam mulai jam 20.00 sampai 04.00 WIB.',
  shift_tidak_ada: 'Shift tidak ditemukan.',
  shift_tidak_aktif: 'Shift ini sudah tidak aktif.',
  terlalu_cepat: 'Shift belum selesai.',
  kedaluwarsa: 'Shift ini sudah kedaluwarsa (lebih dari 20 menit).',
  saldo_kurang: 'Saldo belum cukup — kerja dulu yuk.',
  sudah_punya: 'Barang ini sudah kamu punya.',
  sudah_lunas: 'Uang kos bulan ini sudah lunas. Makasih ya!',
  sudah_absen: 'Kamu sudah absen hari ini. Besok absen lagi ya!',
  usul_tutup: 'Papan usul lagi ditutup Ibu. Tunggu putaran berikutnya ya.',
  usul_sudah_ada: 'Kamu sudah punya usul di putaran ini. Tarik dulu kalau mau ganti.',
  usul_tidak_ada: 'Usul itu sudah tidak ada di papan.',
  /* Upgrade Kamar (5 Des) — saldo_kurang memakai pesan khusus di upgradeBeli */
  upgrade_sudah: 'Tingkat itu sudah kamu punya.',
  upgrade_urut: 'Ambil tingkat sebelumnya dulu ya.',
  upgrade_harga: 'Harganya baru saja berubah — cek lagi ya.',
  upgrade_tutup: 'Upgrade kamar lagi ditutup dulu sama Ibu Kos.',
  tingkat_beda: 'Kamarmu baru saja naik tingkat — buka ulang kamarnya ya.',
  usul_sendiri: 'Usul sendiri tidak bisa didukung sendiri, ya.'
};

const PESAN = {
  belumTerdaftar: 'Nama ini belum terdaftar sebagai penghuni — daftar dulu, atau masuk sebagai tamu.',
  pinSalah: 'PIN salah. Coba lagi ya.',
  pinSamaUsername: 'PIN tidak boleh sama dengan username.',
  namaTamu: 'Nama itu dipakai untuk tamu — pilih nama lain.',
  terkunci: 'Terlalu banyak percobaan — coba lagi sekitar 20 menit lagi.',
  batas: 'Terlalu banyak percobaan — coba lagi nanti.'
};

function balas(status, body, cookies) { return cookies ? { status, body, cookies } : { status, body }; }
const galat = (status, kode, pesan) => balas(status, { galat: kode, pesan });

/* CSRF: cookie sudah SameSite=Strict; tambahan: POST wajib JSON (memaksa
   preflight lintas origin) dan origin/fetch-site harus sama. */
function cekPermintaan(ctx) {
  const h = ctx.headers || {};
  const ct = String(h['content-type'] || '');
  if (ct.split(';')[0].trim().toLowerCase() !== 'application/json') return galat(415, 'format', 'Format permintaan salah.');
  const site = h['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return galat(403, 'origin', 'Permintaan ditolak.');
  const origin = h.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch (e) { return galat(403, 'origin', 'Permintaan ditolak.'); }
    if (!h.host || host !== h.host) return galat(403, 'origin', 'Permintaan ditolak.');
  }
  if (!ctx.body || typeof ctx.body !== 'object' || Array.isArray(ctx.body)) return galat(400, 'format', 'Format permintaan salah.');
  return null;
}
const pinSah = (pin) => typeof pin === 'string' && /^\d{6}$/.test(pin);

/* Validasi foto profil (18 Nov): JPEG/PNG/WebP dari magic bytes, maks 500 KB */
function fotoValidasi(buf) {
  if (!buf || !buf.length) return { ok: false, pesan: 'Foto tidak ditemukan — coba unggah ulang.' };
  if (buf.length > 500 * 1024) return { ok: false, pesan: 'Foto maksimal 500 KB.' };
  const jpg = buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
  const png = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
  const webp = buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
    && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50;
  if (!jpg && !png && !webp) return { ok: false, pesan: 'Foto harus JPEG, PNG, atau WebP.' };
  return { ok: true, tipe: jpg ? 'image/jpeg' : (png ? 'image/png' : 'image/webp') };
}
/* Perbaikan 11 (M4): pola nama tamu otomatis (Tamu-N) tidak boleh didaftarkan. */
const namaPolaTamu = (nama) => /^tamu-[0-9]+$/.test(I.normalize(nama));
const genderDari = (g) => (g === 'Cowok' || g === 'cowok' ? 'cowok' : 'cewek');

/* Gedung C & D (15 Nov): 40 kamar; kunci KOSANC/KOSAND lewat RPC kosan_register_cd.
   Gedung E & F (Opsi D, 17 Nov): 60 kamar; kunci KOSANE/KOSANF lewat RPC kosan_register_ef. */
/* Gedung G & H (1 Des): 80 kamar; kunci KOSANG/KOSANH lewat RPC kosan_register_gh (K61-70 / K71-80),
   dikunci bendera gedung_gh_open di database (tertutup -> 'gedung belum dibuka'). */
/* Gedung I & J (11 Des): 100 kamar; kunci KUNCI_IJ lewat RPC kosan_register_ij (K81-90 / K91-100),
   dikunci bendera gedung_ij_open di database — supabase/migrations/20261211_kamar_100.sql. */
const JUMLAH_KAMAR = 100;
const KUNCI_CD = ['KOSANC', 'KOSAND'];
const KUNCI_EF = ['KOSANE', 'KOSANF'];
/* 2 Des (pemilik: "KOSANBARU aja kodenya"): SATU kode G/H = KOSANBARU (G dulu, penuh -> H; diatur RPC). KOSANG/KOSANH tetap diterima.
   KOSANBARU tidak lagi ke kosan_register lama (Gedung B K11-20 sudah penuh). */
const KUNCI_GH = ['KOSANBARU', 'KOSANG', 'KOSANH'];
/* 16 Des: kode daftar kamar baru LOTUS100 (keputusan pemilik; I dulu K81-90, penuh -> J K91-100).
   Harus sama dengan c_kunci_i di fungsi SQL kosan_register_ij. */
const KUNCI_IJ = ['LOTUS100'];
const KAMAR_IJ = [81, 100]; /* rentang kamar gedung terbaru (I + J) */
const KUNCI_LAMA = ['KOSAN', 'KOSANC', 'KOSAND', 'KOSANE', 'KOSANF']; /* gedung A-F; penuh -> pesan 'gedung lama penuh' */

function buatApp({ db, rahasia, sekarang = () => Date.now(), aman = true }) {
  if (!db) throw new Error('db wajib');
  if (typeof rahasia !== 'string' || rahasia.length < 32) throw new Error('KOSAN_SECRET minimal 32 karakter');

  const kunciBatas = (jenis, ctx) => jenis + ':' + I.kunciBatasIp(rahasia, ctx.ip);
  async function lewatBatas(jenis, ctx) {
    const n = await db.batasTambah(kunciBatas(jenis, ctx), 3600);
    return n > BATAS[jenis];
  }
  /* Perbaikan 11 (P1): yang BERHASIL mengembalikan satu unit jatah IP-nya,
     jadi batas per jaringan (CGNAT) hanya menghitung percobaan gagal /
     ditolak. Nilai BATAS tidak berubah. Best-effort: kalau pengembalian
     gagal (mis. fungsi SQL belum dipasang), login tetap sukses — perilaku
     jatuh ke cara lama (sukses ikut terhitung), tidak pernah lebih buruk. */
  async function kembalikanBatas(jenis, ctx) {
    try { await db.batasKembali(kunciBatas(jenis, ctx), 3600); }
    catch (e) { console.warn('[kosan] batasKembali gagal:', e && e.status, e && e.message); }
  }
  /* Verifikasi PIN lewat RPC lama kosan_login, di belakang gerbang per kamar. */
  async function cekPin(penghuni, pin) {
    if (!(await db.gerbangAmbil('pin:' + penghuni.room, GERBANG))) return 'terkunci';
    let r;
    try {
      r = await db.loginPin(penghuni.name, I.pinHash(pin));
    } catch (e) {
      /* Perbaikan 11 (M1): DB error/timeout bukan percobaan pengguna — kembalikan jatahnya, lalu lempar ulang (503 generik). */
      try { await db.gerbangLepas('pin:' + penghuni.room); } catch (e2) { /* abaikan */ }
      throw e;
    }
    if (r.ok) { await db.gerbangLepas('pin:' + penghuni.room); return { row: r.row }; }
    return r.terkunci ? 'terkunci' : 'salah';
  }
  async function catat(peristiwa, room, ctx) {
    const ip = I.ipHmac(rahasia, ctx.ip);
    try {
      await db.logPerangkat({ room, peristiwa, perangkat: I.perangkatSah(ctx.body && ctx.body.perangkat),
        ip_hmac: ip.ip_hmac, ip_prefiks_hmac: ip.ip_prefiks_hmac });
    } catch (e) { /* log gagal tidak boleh menggagalkan login */ }
  }
  /* Buka sesi + simpan gender terdaftar di kosan_akun (tabel Fase A; kolom
     password di sana tidak dipakai lagi) supaya /api/sesi bisa
     mengembalikannya. Data penghuni lama tidak disentuh. */
  async function bukaSesi(penghuni, gender, ingat) {
    const nama_norm = I.normalize(penghuni.name);
    await db.akunSimpan({ room: penghuni.room, nama_norm, gender });
    const token = I.tokenAcak();
    const now = sekarang();
    await db.sesiBuat({ room: penghuni.room, nama_norm, token_sha256: I.sha256hex(token),
      ingat: !!ingat, kedaluwarsa: new Date(now + (ingat ? UMUR_INGAT : UMUR_BIASA)).toISOString() });
    return I.cookieSesi(token, { ingat: !!ingat, aman, maxAgeDetik: UMUR_INGAT / 1000 });
  }
  /* Sesi sah = token cocok, belum dicabut/kedaluwarsa, dan kamar masih
     milik nama yang sama. (Reset/pencabutan oleh pemilik = dicabut.) */
  async function sesiDari(ctx) {
    const token = I.bacaCookie((ctx.headers || {}).cookie, I.namaCookie(aman));
    if (!token) return { ada: false };
    const s = await db.sesiAmbil(I.sha256hex(token));
    if (!s || s.dicabut || Date.parse(s.kedaluwarsa) <= sekarang()) return { ada: true };
    const penghuni = I.penghuniKamar(await db.occupants(), s.room);
    if (!penghuni || I.normalize(penghuni.name) !== s.nama_norm) return { ada: true };
    const akun = await db.akunAmbil(s.room);
    const gender = akun && akun.nama_norm === s.nama_norm ? akun.gender : 'cewek';
    return { ada: true, sah: { sesi: s, token, penghuni, gender } };
  }
  const hasilMasuk = (penghuni, gender) => ({ room: penghuni.room, name: penghuni.name, gender });

  /* POST /api/masuk {username, pin, ingat, perangkat} — login penghuni:
     PIN benar -> sesi langsung dibuat. (/api/setup/pin = alias yang sama.) */
  async function masuk(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const { username, pin, ingat } = ctx.body;
    /* Perbaikan 11 (P3): di LOGIN tidak ada cek charset — cukup normalize +
       panjang, lalu cocokkan ke daftar penghuni. Charset hanya saat DAFTAR. */
    const namaNorm = typeof username === 'string' ? I.normalize(username) : '';
    if (!namaNorm) return galat(400, 'format', 'Isi username dulu ya.');
    if (!pinSah(pin)) return galat(400, 'format', 'Masukkan PIN 6 digit.');
    if (await lewatBatas('masuk', ctx)) return galat(429, 'terkunci', PESAN.batas);
    const penghuni = namaNorm.length <= 30 ? I.cariPenghuni(await db.occupants(), username) : null;
    if (!penghuni) return galat(401, 'tidak_terdaftar', PESAN.belumTerdaftar);
    /* Catatan: aturan PIN != username TIDAK berlaku di login (penghuni lama
       yang PIN-nya kebetulan sama dengan username tetap bisa masuk). */
    const r = await cekPin(penghuni, pin);
    if (r === 'terkunci') return galat(429, 'terkunci', PESAN.terkunci);
    if (r === 'salah') return galat(401, 'pin_salah', PESAN.pinSalah);
    const gender = genderDari(r.row && r.row.gender);
    const cookie = await bukaSesi(penghuni, gender, ingat === true);
    await catat('masuk', penghuni.room, ctx);
    await kembalikanBatas('masuk', ctx);
    return balas(200, hasilMasuk(penghuni, gender), [cookie]);
  }

  /* POST /api/daftar {username, gender, kunci, pin, ingat, perangkat} —
     daftar penghuni baru lewat server (aturan PIN != username ditegakkan di
     sini), lalu memanggil RPC lama kosan_register dengan service role
     (definisinya tidak diubah) dan langsung membuat sesi. */
  async function daftar(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const { username, gender, kunci, pin, ingat } = ctx.body;
    if (!I.usernameValid(username)) return galat(400, 'username_tidak_valid', 'Username hanya boleh huruf, angka, spasi, _ . - (maks 30 karakter).');
    if (namaPolaTamu(username)) return galat(400, 'nama_tamu', PESAN.namaTamu);
    if (gender !== 'cewek' && gender !== 'cowok') return galat(400, 'format', 'Pilih gender dulu ya.');
    if (typeof kunci !== 'string' || !kunci.trim() || kunci.length > 20) return galat(400, 'kunci_salah', 'Kode kunci salah, cek lagi kode di caption terbaru @ibu__kos.');
    if (!pinSah(pin)) return galat(400, 'format', 'PIN harus 6 digit angka.');
    const pinHash = I.pinHash(pin);
    if (pinHash === I.pinHash(I.normalize(username))) return galat(400, 'pin_sama_username', PESAN.pinSamaUsername);
    if (await lewatBatas('daftar', ctx)) return galat(429, 'terkunci', PESAN.batas);
    try {
      const kunciUp = kunci.trim().toUpperCase();
      const args = { p_name: username.trim(), p_gender: gender === 'cowok' ? 'Cowok' : 'Cewek',
        p_key: kunciUp, p_pin_hash: pinHash, p_room: I.roomFor(username) };
      /* Gedung C & D: kunci KOSANC/KOSAND -> RPC baru (kamar kosong terendah
         di K21-30 / K31-40; p_room null). Gedung E & F: kunci KOSANE/KOSANF
         -> RPC kosan_register_ef (K41-50 / K51-60). Kunci lain tetap ke kosan_register lama. */
      if (KUNCI_CD.indexOf(kunciUp) !== -1) await db.registerCd(Object.assign(args, { p_room: null }));
      else if (KUNCI_EF.indexOf(kunciUp) !== -1) await db.registerEf(Object.assign(args, { p_room: null }));
      else if (KUNCI_GH.indexOf(kunciUp) !== -1) await db.registerGh(Object.assign(args, { p_room: null })); /* Gedung G & H (1 Des) */
      else if (KUNCI_IJ.indexOf(kunciUp) !== -1) await db.registerIj(Object.assign(args, { p_room: null })); /* Gedung I & J (11 Des) */
      else await db.register(args);
    } catch (e) {
      /* pesan RPC (mis. "nama sudah terdaftar", "kunci salah", "Gedung B
         penuh") diteruskan; klien memetakan ke teks yang ramah. */
      if (e && e.status && e.status < 500) {
        /* 2 Des / 11 Des: kode gedung lama (A-F atau G/H) yang sudah penuh -> bukan 'kunci salah'/'gedung X penuh', tapi arahkan ke
           gedung terbaru (I/J, K81-100) selama masih ada kamar kosong di sana: gedung_ij_open buka -> 'gedung lama penuh';
           tertutup -> 'gedung baru belum dibuka'. Kalau 100 kamar terisi semua, pesan RPC diteruskan apa adanya.
           Gagal baca daftar penghuni -> pesan RPC; gagal baca bendera -> dianggap tertutup. */
        const psn = String(e.message || '');
        const kunciUp2 = String(kunci).trim().toUpperCase();
        if ((KUNCI_LAMA.indexOf(kunciUp2) !== -1 || KUNCI_GH.indexOf(kunciUp2) !== -1) && /penuh/.test(psn)) {
          const kapIj = KAMAR_IJ[1] - KAMAR_IJ[0] + 1;
          let isiIj = kapIj, isiGh = 20;
          try {
            const occ = await db.occupants();
            isiIj = occ.filter((x) => x.room >= KAMAR_IJ[0] && x.room <= KAMAR_IJ[1]).length;
            isiGh = occ.filter((x) => x.room >= 61 && x.room <= 80).length;
          } catch (e2) { /* biarkan pesan RPC */ }
          /* perilaku 2 Des dipertahankan: kode A-F penuh selagi G/H masih punya kamar kosong -> 'gedung lama penuh' (KOSANBARU masih bisa) */
          if (KUNCI_GH.indexOf(kunciUp2) === -1 && isiGh < 20) return galat(400, 'daftar_ditolak', 'gedung lama penuh');
          if (isiIj < kapIj) {
            let buka = false;
            try { buka = (await db.gedungIjBuka()) === true; } catch (e3) { buka = false; }
            return galat(400, 'daftar_ditolak', buka ? 'gedung lama penuh' : 'gedung baru belum dibuka');
          }
        }
        return galat(400, 'daftar_ditolak', psn.slice(0, 200));
      }
      throw e;
    }
    const penghuni = I.cariPenghuni(await db.occupants(), username);
    if (!penghuni) return galat(503, 'server', 'Server lagi sibuk, coba lagi ya.');
    const cookie = await bukaSesi(penghuni, gender, ingat === true);
    await catat('setup', penghuni.room, ctx); /* 'setup' = daftar baru (lihat runbook; tanpa migrasi CHECK) */
    await kembalikanBatas('daftar', ctx);
    return balas(200, hasilMasuk(penghuni, gender), [cookie]);
  }

  /* GET /api/sesi — "Ingat saya": cek cookie, perpanjang kalau perlu */
  async function sesi(ctx) {
    const s = await sesiDari(ctx);
    if (!s.sah) return s.ada ? balas(401, { galat: 'perlu_login' }, [I.cookieHapus(aman)]) : galat(401, 'perlu_login', '');
    const { sesi: row, token, penghuni, gender } = s.sah;
    const now = sekarang();
    let cookies;
    if (row.ingat && now - Date.parse(row.dipakai) >= PERPANJANG_TIAP) {
      await db.sesiPerbarui(row.id, { dipakai: new Date(now).toISOString(), kedaluwarsa: new Date(now + UMUR_INGAT).toISOString() });
      cookies = [I.cookieSesi(token, { ingat: true, aman, maxAgeDetik: UMUR_INGAT / 1000 })];
    }
    return balas(200, hasilMasuk(penghuni, gender), cookies);
  }

  /* POST /api/keluar — cabut sesi + hapus cookie (selalu 200) */
  async function keluar(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const token = I.bacaCookie((ctx.headers || {}).cookie, I.namaCookie(aman));
    if (token) {
      const s = await db.sesiAmbil(I.sha256hex(token));
      if (s && !s.dicabut) await db.sesiPerbarui(s.id, { dicabut: new Date(sekarang()).toISOString() });
    }
    return balas(200, { ok: true }, [I.cookieHapus(aman)]);
  }

  /* POST /api/kamar/masuk {room, pin} — PIN dicek di server, tiap kali */
  async function kamarMasuk(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const s = await sesiDari(ctx);
    if (!s.sah) return galat(401, 'perlu_login', 'Masuk sebagai penghuni dulu ya.');
    const { room, pin } = ctx.body;
    if (!Number.isInteger(room) || room < 1 || room > JUMLAH_KAMAR) return galat(400, 'format', 'Kamar tidak valid.'); /* Gedung C & D: 20 -> 40 */
    if (room !== s.sah.penghuni.room) return galat(403, 'bukan_kamarmu', 'Ini bukan kamarmu.');
    if (!pinSah(pin)) return galat(400, 'format', 'Masukkan PIN kamar 6 digit.');
    if (await lewatBatas('kamar', ctx)) return galat(429, 'terkunci', PESAN.batas);
    const r = await cekPin(s.sah.penghuni, pin);
    if (r === 'terkunci') return galat(429, 'terkunci', PESAN.terkunci);
    if (r === 'salah') return galat(401, 'pin_salah', PESAN.pinSalah);
    await kembalikanBatas('kamar', ctx);
    return balas(200, { ok: true });
  }

  /* ================= Kerja & Belanja (Ryan 16 Nov) =================
     Rupiah HANYA untuk penghuni (sesi cookie) dan disimpan di server. Setiap perubahan
     saldo lewat fungsi SQL atomik (supabase/migrations/20261116_kerja_belanja.sql). Upah
     dihitung di sini dari hasil kerja yang dilaporkan klien (dijepit, kerja.js), harga
     dari katalog server: klien tidak pernah mengirim angka uang. Durasi minimum shift,
     jatah 3 shift sehari, jeda 10 menit dan "satu shift aktif" ditegakkan di database. */
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  async function penghuniSesi(ctx, jenis) {
    const s = await sesiDari(ctx);
    if (!s.sah) return { tolak: galat(401, 'perlu_login', 'Masuk sebagai penghuni dulu ya.') };
    const room = s.sah.penghuni.room, nama = s.sah.sesi.nama_norm;
    if ((await db.batasTambah(jenis + ':kamar:' + room, 3600)) > BATAS_PENGHUNI[jenis]) return { tolak: galat(429, 'terkunci', 'Terlalu sering — tunggu sebentar ya.') };
    return { room, nama };
  }
  function galatKerja(e) { /* pesan RAISE dari fungsi SQL ('saldo_kurang', 'jeda:120', ...) -> 409 ramah; galat lain dilempar ulang (503) */
    const m = /^([a-z_]+)(?::(\d{1,6}))?$/.exec(String((e && e.message) || ''));
    if (!e || !e.status || e.status >= 500 || !m || !Object.prototype.hasOwnProperty.call(PESAN_KERJA, m[1])) return null;
    const body = { galat: m[1], pesan: PESAN_KERJA[m[1]] };
    if (m[2]) body.detik = +m[2];
    return balas(409, body);
  }
  function bentukDompet(d) {
    const pek = {};
    Object.keys(K.PEKERJAAN).forEach((id) => { pek[id] = { terdaftar: false, shift: 0, pangkat: 0 }; });
    (Array.isArray(d.pekerjaan) ? d.pekerjaan : []).forEach((p) => {
      const n = Number(p && p.shift_total) || 0;
      if (p && K.pekerjaanDari(p.pekerjaan)) pek[p.pekerjaan] = { terdaftar: true, shift: n, pangkat: K.pangkatDari(n) };
    });
    const pekKota = {};
    KK.KK_IDS.forEach((id) => { pekKota[id] = { terdaftar: false, shift: 0, pangkat: 0 }; });
    (Array.isArray(d.pekerjaan) ? d.pekerjaan : []).forEach((p) => {
      const n = Number(p && p.shift_total) || 0;
      if (p && KK.kkPekerjaan(p.pekerjaan)) pekKota[p.pekerjaan] = { terdaftar: true, shift: n, pangkat: KK.kkPangkat(n) };
    });
    const nowDb = Date.parse(d.sekarang) || sekarang();
    const terakhir = d.terakhir_selesai ? Date.parse(d.terakhir_selesai) : 0;
    const a = d.shift_aktif && typeof d.shift_aktif.id === 'string' ? d.shift_aktif : null;
    return {
      saldo: Number(d.saldo) || 0,
      pekerjaan: pek,
      pekerjaanKota: pekKota, /* Kerja di Kota (field terpisah: bentuk `pekerjaan` lama tidak berubah) */
      hariIni: { shift: Number(d.shift_hari_ini) || 0, maks: K.BATAS_KERJA.shiftHari },
      jedaDetik: terakhir ? Math.max(0, Math.ceil((terakhir + K.BATAS_KERJA.jedaDetik * 1000 - nowDb) / 1000)) : 0,
      shiftAktif: a ? { id: a.id, pekerjaan: a.pekerjaan, detik: Math.max(0, Math.floor((nowDb - Date.parse(a.mulai)) / 1000)) } : null,
      rondaBuka: K.rondaBuka(sekarang()),
      sewa: { bulan: d.sewa_bulan || K.bulanWib(sekarang()), label: K.bulanLabel(d.sewa_bulan || K.bulanWib(sekarang())), lunas: !!d.sewa_lunas, harga: K.SEWA_HARGA },
      barang: (Array.isArray(d.barang) ? d.barang : []).filter((b) => !!K.barangDari(b) || b === A.HADIAH.barang || b === AB.ABSEN_BARANG.barang), /* + boneka hadiah Arkade Ria (bukan barang katalog: tidak bisa dibeli) */
      riwayat: (Array.isArray(d.riwayat) ? d.riwayat : []).slice(0, 10).map((r) => ({
        jumlah: Number(r.jumlah) || 0, jenis: String(r.jenis || ''), ket: String(r.keterangan || '').slice(0, 80),
        saldo: Number(r.saldo_sesudah) || 0, waktu: r.dibuat || null }))
    };
  }

  /* GET /api/dompet — saldo, status kerja, uang kos bulan ini, barang, 10 mutasi terakhir */
  async function dompet(ctx) {
    const p = await penghuniSesi(ctx, 'dompet'); if (p.tolak) return p.tolak;
    const now = sekarang();
    /* Warna Kamar: pilihan warna ikut dibaca (paralel). Gagal dibaca (mis. tabel belum dimigrasi) = null -> kamar bawaan; dompet TIDAK ikut gagal. */
    /* Upgrade Kamar: tingkat + harga + buka/tutup. Gagal dibaca (mis. belum dimigrasi) = null -> kamar standar, tombol upgrade tidak tampil; dompet TIDAK ikut gagal. */
    const upgrade = await Promise.resolve().then(() => db.upgradeBaca({ room: p.room, nama: p.nama })).then(bentukUpgrade, () => null);
    const [d, gaya, tata, absen] = await Promise.all([
      db.dompetBaca({ room: p.room, nama: p.nama, tanggal: K.tanggalWib(now), bulan: K.bulanWib(now), maksDetik: K.BATAS_KERJA.maksDetik }),
      Promise.resolve().then(() => db.gayaBaca({ room: p.room, nama: p.nama })).then(G.rapikan, () => null),
      /* Tata Kamar: gagal dibaca (mis. belum dimigrasi) = null -> tata letak bawaan. Dengan Upgrade Kamar: simpanan dikirim dalam koordinat tingkat kamar SEKARANG */
      upgrade ? Promise.resolve().then(() => tataTingkat(p, upgrade.tingkat)).catch(() => null)
        : Promise.resolve().then(() => db.tataBaca({ room: p.room, nama: p.nama })).then(TATA.tataDariDb, () => null),
      /* Absen harian: gagal dibaca (mis. tabel belum dimigrasi) = null -> klien tidak menampilkan absen; dompet TIDAK ikut gagal */
      Promise.resolve().then(() => db.absenBaca({ room: p.room, nama: p.nama })).then((c) => AB.absenStatus(c, K.tanggalWib(now)), () => null)
    ]);
    return balas(200, Object.assign(bentukDompet(d || {}), { gaya, tata, absen, upgrade }));
  }

  /* ================= Upgrade Kamar (5 Des) =================
     Tingkat kamar 0..3 dibeli BERURUTAN pakai saldo dompet. Tingkat + saldo hanya berubah di fungsi SQL atomik kosan_upgrade_beli
     (baris dompet dikunci: ketuk ganda / dua HP tidak bisa membayar dua kali). Harga dari tabel kosan_config (bukan dari klien: angka
     `harga` di badan hanyalah "harga yang kulihat" — beda dengan harga yang berlaku = ditolak, tidak ada yang dipotong). */
  function bentukUpgrade(r) {
    if (!r || typeof r !== 'object') throw new Error('upgrade kosong');
    return { tingkat: UG.upgTingkatSah(Number(r.tingkat)), harga: UG.upgHargaSah(Array.isArray(r.harga) ? r.harga.map(Number) : null), buka: r.buka === true };
  }
  /* tata letak penghuni dalam koordinat kamar bertingkat `tingkat` (simpanan lama = koordinat kamar 8 m, digeser ikut dinding; yang tersimpan tidak diubah) */
  async function tataTingkat(p, tingkat) {
    const r = await db.tataBaca2({ room: p.room, nama: p.nama });
    if (!r || !r.tata) return null;
    return UG.tataPindahTingkat(r.tata, UG.upgTingkatSah(Number(r.tingkat)), tingkat);
  }
  /* POST /api/belanja {aksi:'upgrade', tingkat, harga} — beli SATU tingkat berikutnya untuk kamar SENDIRI (kamar + nama dari sesi). */
  async function upgradeBeli(ctx) {
    const b = ctx.body || {};
    const tingkat = b.tingkat, harga = b.harga;
    if (!(Number.isInteger(tingkat) && tingkat >= 1 && tingkat <= UG.UPG_MAKS)) return galat(400, 'format', 'Tingkat tidak dikenal.');
    if (!(Number.isInteger(harga) && harga >= 1000 && harga <= 1000000)) return galat(400, 'format', 'Harga tidak sah.');
    const p = await penghuniSesi(ctx, 'upgrade'); if (p.tolak) return p.tolak;
    try {
      const r = (await db.upgradeBeli({ room: p.room, nama: p.nama, tingkat, harga, keterangan: 'Upgrade kamar: ' + UG.UPG_NAMA[tingkat] })) || {};
      petaTingkat.ms = 0; /* plakat pemain lain ikut segar pada baca berikutnya */
      let tata = null;
      try { tata = await tataTingkat(p, tingkat); } catch (e) { tata = null; }
      return balas(200, { saldo: Number(r.saldo) || 0, tingkat, harga: Number(r.harga) || harga, tata });
    } catch (e) {
      const g = galatKerja(e); if (!g) throw e;
      if (g.body.galat === 'saldo_kurang') g.body.pesan = 'Uangmu belum cukup buat upgrade ini — kerja dulu yuk.';
      /* ditolak aturan: kirim keadaan terbaru supaya kartu ikut segar (tingkat sudah naik di HP lain, harga berubah, ditutup) */
      try { g.body.upgrade = bentukUpgrade(await db.upgradeBaca({ room: p.room, nama: p.nama })); } catch (e2) { /* menyusul di baca dompet berikutnya */ }
      return g;
    }
  }
  /* POST /api/skor {aksi:'tingkat'} — tingkat semua kamar yang sudah upgrade { "<kamar>": 1..3 } (untuk plakat SUITE di pintu; tamu boleh,
     dibatasi per jaringan). Tanpa nama, tanpa saldo. Disangga 20 detik di memori supaya ramai pemain = tetap satu baca database. */
  const petaTingkat = { ms: 0, data: {} };
  async function tingkatSemua(ctx) {
    if (await lewatBatas('tingkat', ctx)) return galat(429, 'terkunci', PESAN.batas);
    const now = sekarang();
    if (!petaTingkat.ms || now - petaTingkat.ms > 20000 || now < petaTingkat.ms) {
      const r = await db.upgradeDaftar(), o = {};
      if (r && typeof r === 'object' && !Array.isArray(r)) Object.keys(r).forEach((k) => {
        const n = Number(k), t = UG.upgTingkatSah(Number(r[k]));
        if (Number.isInteger(n) && n >= 1 && n <= JUMLAH_KAMAR && t > 0) o[n] = t;
      });
      petaTingkat.data = o; petaTingkat.ms = now;
    }
    return balas(200, { kamar: petaTingkat.data });
  }

  /* POST /api/foto-profil {aksi: 'lihat'|'minta'|'selesai'} — foto profil
     penghuni (18 Nov, Ryan 19:31). 'lihat': URL foto sendiri saat ini.
     'minta': signed upload URL (file TIDAK lewat Vercel — klien PUT langsung
     ke Storage, karena bacaBody di jalankan.js membatasi body stream 8 KB).
     'selesai': server mengunduh objek + validasi magic bytes + ukuran
     (maks 500 KB); kalau tidak valid objek dihapus + 400. Kunci objek =
     nomor kamar (1 foto per pemain, menimpa yang lama). Hanya sesi
     penghuni — jadi hanya pemilik yang bisa pasang fotonya sendiri. */
  async function fotoProfil(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const p = await penghuniSesi(ctx, 'foto');
    if (p.tolak) return p.tolak;
    const aksi = ctx.body && ctx.body.aksi;
    if (aksi === 'lihat') {
      const row = await db.fotoAmbil(p.room);
      return balas(200, { url: row ? row.url : null });
    }
    if (aksi === 'minta') {
      const u = await db.fotoMintaUrl(p.room);
      return balas(200, { unggah: u.unggah });
    }
    if (aksi === 'selesai') {
      const buf = await db.fotoUnduh(p.room);
      const v = fotoValidasi(buf);
      if (!v.ok) { try { await db.fotoHapus(p.room); } catch (e) {}
        return galat(400, 'foto_tidak_valid', v.pesan); }
      const url = db.fotoUrlPublik(p.room) + '?v=' + Date.now();
      await db.fotoSimpan(p.room, url);
      return balas(200, { url });
    }
    return galat(400, 'format', 'Aksi tidak dikenal.');
  }

  /* Kerja di Kota: benih soal per shift (32 bit) dari sub-kunci rahasia server + id shift — tidak disimpan, tidak bisa ditebak sebelum shift dibuat */
  const benihKota = (shift) => parseInt(I.sha256hex(I.subKunci(rahasia, 'kerjakota').toString('hex') + '|' + shift).slice(0, 8), 16);
  /* jawaban dari klien dibersihkan: larik maks `n`, tiap isi [teks pendek, ms] — selain itu dianggap tamu tidak dilayani */
  const sahkanJawab = (jawab, n) => {
    const a = Array.isArray(jawab) ? jawab.slice(0, n) : [], h = [];
    for (let i = 0; i < n; i++) {
      const e = a[i];
      h.push(Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && e[0].length <= 24 && /^[a-z0-9|]*$/.test(e[0]) && Number.isFinite(e[1]) && e[1] >= 0 && e[1] <= 600000 ? [e[0], Math.floor(e[1])] : null);
    }
    return h;
  };
  /* POST /api/kerja {aksi: 'daftar'|'mulai'|'selesai'|'batal', pekerjaan?, shift?, hasil?} */
  async function kerja(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const { aksi, pekerjaan, shift, hasil, jawab } = ctx.body;
    if (['daftar', 'mulai', 'selesai', 'batal'].indexOf(aksi) === -1) return galat(400, 'format', 'Aksi tidak dikenal.');
    const kota = KK.kkPekerjaan(pekerjaan); /* Kerja di Kota: barista / resepsionis / pramuniaga */
    if ((aksi === 'daftar' || aksi === 'mulai') && !K.pekerjaanDari(pekerjaan) && !kota) return galat(400, 'format', 'Pekerjaan tidak dikenal.');
    if ((aksi === 'selesai' || aksi === 'batal') && !(typeof shift === 'string' && UUID_RE.test(shift))) return galat(400, 'format', 'Shift tidak valid.');
    const p = await penghuniSesi(ctx, 'kerja'); if (p.tolak) return p.tolak;
    const now = sekarang();
    try {
      if (aksi === 'daftar') {
        await db.kerjaDaftar({ room: p.room, nama: p.nama, pekerjaan });
        return balas(200, { ok: true, pekerjaan });
      }
      if (aksi === 'mulai') {
        if (pekerjaan === 'ronda' && !K.rondaBuka(now)) return balas(409, { galat: 'belum_buka', pesan: PESAN_KERJA.belum_buka });
        const r = await db.kerjaMulai({ room: p.room, nama: p.nama, pekerjaan, tanggal: K.tanggalWib(now),
          maksHari: K.BATAS_KERJA.shiftHari, jedaDetik: K.BATAS_KERJA.jedaDetik, maksDetik: K.BATAS_KERJA.maksDetik });
        if (kota) { /* soal shift ini = turunan rahasia server + id shift: klien menampilkan, server membangkitkan ulang saat menilai */
          const sk = await db.kerjaShift({ room: p.room, nama: p.nama, shift: r.id });
          return balas(200, { shift: r.id, pekerjaan, pesanan: kota.pesanan, minDetik: kota.minDetik, benih: benihKota(r.id), pangkat: KK.kkPangkat(Number(sk && sk.shift_total) || 0) });
        }
        const job = K.PEKERJAAN[pekerjaan];
        return balas(200, { shift: r.id, pekerjaan, pesanan: job.pesanan, minDetik: job.minDetik });
      }
      if (aksi === 'batal') {
        await db.kerjaBatal({ room: p.room, nama: p.nama, shift });
        return balas(200, { ok: true });
      }
      /* selesai: pekerjaan + jumlah shift sebelum ini (pangkat) dari DB, upah dihitung di sini,
         lalu DB mengunci atomik: status aktif, milik kamar ini, durasi >= minDetik, < 20 menit */
      const s = await db.kerjaShift({ room: p.room, nama: p.nama, shift });
      if (!s) return balas(409, { galat: 'shift_tidak_ada', pesan: PESAN_KERJA.shift_tidak_ada });
      const jobKota = KK.kkPekerjaan(s.pekerjaan);
      if (jobKota) {
        /* Kerja di Kota: klien mengirim JAWABAN mentah (bukan nilai). Server membangkitkan ulang soal dari benih shift,
           menilai sendiri (benar / setengah / salah / tamu pergi / kecepatan), mencocokkan dengan umur shift menurut jam DB,
           lalu menghitung upah. Durasi minimal + status + pemilik shift tetap dikunci atomik di DB. */
        const total0 = Number(s.shift_total) || 0, pk = KK.kkPangkat(total0);
        const nl = KK.kkNilai(s.pekerjaan, benihKota(shift), pk, sahkanJawab(jawab, jobKota.pesanan), Number(s.detik) || 0);
        const uk = KK.kkUpah(s.pekerjaan, total0, nl);
        const rk = await db.kerjaSelesai({ room: p.room, nama: p.nama, shift, gaji: uk.gaji, tip: uk.tip, benar: nl.sempurna, salah: nl.salah,
          minDetik: jobKota.minDetik, maksDetik: K.BATAS_KERJA.maksDetik, keterangan: 'Gaji ' + jobKota.nama + (uk.tip ? ' + tip' : '') });
        const tk = Number(rk.shift_total) || 0;
        return balas(200, { gaji: uk.gaji, tip: uk.tip, saldo: Number(rk.saldo) || 0, pekerjaan: s.pekerjaan, shift: tk, pangkat: KK.kkPangkat(tk), naikPangkat: KK.kkPangkat(tk) > uk.pangkat,
          nilai: { sempurna: nl.sempurna, setengah: nl.setengah, salah: nl.salah, lewat: nl.lewat, sah: nl.sah } });
      }
      const job = K.pekerjaanDari(s.pekerjaan);
      if (!job) throw new Error('pekerjaan shift tidak dikenal');
      const u = K.upahShift(s.pekerjaan, Number(s.shift_total) || 0, hasil);
      const r = await db.kerjaSelesai({ room: p.room, nama: p.nama, shift, gaji: u.gaji, tip: u.tip, benar: u.benar, salah: u.salah,
        minDetik: job.minDetik, maksDetik: K.BATAS_KERJA.maksDetik, keterangan: 'Gaji ' + job.nama + (u.tip ? ' + tip' : '') });
      const total = Number(r.shift_total) || 0;
      return balas(200, { gaji: u.gaji, tip: u.tip, saldo: Number(r.saldo) || 0, pekerjaan: s.pekerjaan, shift: total,
        pangkat: K.pangkatDari(total), naikPangkat: K.pangkatDari(total) > u.pangkat });
    } catch (e) {
      const g = galatKerja(e); if (g) return g;
      throw e;
    }
  }

  /* POST /api/belanja {aksi: 'beli', barang} | {aksi: 'sewa'} — harga dari katalog server */
  /* POST /api/belanja {aksi:'gaya', dinding, lantai, selimut} — Warna Kamar: simpan pilihan warna kamar SENDIRI.
     Menumpang endpoint belanja (batas 12 fungsi Vercel). Kamar + nama dari SESI (badan tidak bisa menunjuk kamar lain);
     pilihan wajib ada di daftar putih (api/_lib/gaya.js); gratis (saldo tidak disentuh); batas laju sendiri per kamar. */
  async function gayaSimpan(ctx) {
    const pilih = G.sahkan(ctx.body);
    if (!pilih) return galat(400, 'format', 'Pilihan warna tidak dikenal.');
    const p = await penghuniSesi(ctx, 'gaya'); if (p.tolak) return p.tolak;
    await db.gayaSimpan({ room: p.room, nama: p.nama, dinding: pilih.dinding, lantai: pilih.lantai, selimut: pilih.selimut });
    return balas(200, { gaya: pilih });
  }
  /* POST /api/belanja {aksi:'tata', tata} — Tata Kamar: simpan tata letak perabot kamar SENDIRI (tata null = balikin ke awal).
     Menumpang endpoint belanja (batas 12 fungsi Vercel). Kamar + nama dari SESI (badan tidak bisa menunjuk kamar lain);
     id barang daftar putih, koordinat dijepit dalam kamar, putaran 0..3, tidak boleh tabrakan / menutup pintu (api/_lib/tata.js);
     gratis (saldo tidak disentuh); batas laju sendiri per kamar. */
  async function tataSimpan(ctx) {
    const b = ctx.body;
    const bentuk = !!(b && typeof b === 'object' && Object.prototype.hasOwnProperty.call(b, 'tata'));
    let sah = null, muat = false;
    try { muat = bentuk && JSON.stringify(b.tata).length <= 700; } catch (e) { muat = false; }
    /* bentuk dasar ditolak SEBELUM menyentuh database (aturan kamar terlebar = saringan murah; aturan tingkat sebenarnya di bawah) */
    try { if (muat) sah = UG.tataSahkanTingkat(0, b.tata) || UG.tataSahkanTingkat(1, b.tata) || UG.tataSahkanTingkat(2, b.tata) || UG.tataSahkanTingkat(3, b.tata); } catch (e) { sah = null; }
    if (!sah) return galat(400, 'format', 'Tata letak tidak sah.');
    const p = await penghuniSesi(ctx, 'tata'); if (p.tolak) return p.tolak;
    /* Upgrade Kamar: area tambahan hanya sah bila tingkat kamar penghuni ini cukup. Tingkat tidak terbaca (belum dimigrasi) = kamar standar, jalur lama. */
    let tingkat = null;
    try { tingkat = bentukUpgrade(await db.upgradeBaca({ room: p.room, nama: p.nama })).tingkat; } catch (e) { tingkat = null; }
    try { sah = UG.tataSahkanTingkat(tingkat || 0, b.tata); } catch (e) { sah = null; }
    if (!sah) return galat(400, 'format', 'Tata letak tidak sah.');
    if (tingkat === null) { await db.tataSimpan({ room: p.room, nama: p.nama, tata: sah.tata }); return balas(200, { tata: sah.tata }); }
    try {
      await db.tataSimpan2({ room: p.room, nama: p.nama, tata: sah.tata, tingkat });
    } catch (e) {
      const g = galatKerja(e); if (g) return g; /* tingkat_beda: kamar naik tingkat di HP lain tepat saat menyimpan */
      throw e;
    }
    return balas(200, { tata: sah.tata });
  }
  /* POST /api/belanja {aksi: 'absen'} — absen harian ke Ibu Kos (menumpang endpoint belanja: batas 12 fungsi Vercel).
     Penghuni saja (tamu 401). Hari = tanggal WIB server; sekali per hari (atomik di DB: 'sudah_absen' -> 409).
     Hadiah dihitung server dari hari beruntun (api/_lib/absen.js); klien tidak mengirim angka apa pun. */
  async function absenHarian(ctx) {
    const p = await penghuniSesi(ctx, 'absen'); if (p.tolak) return p.tolak;
    const tanggal = K.tanggalWib(sekarang());
    try {
      const r = (await db.absen({ room: p.room, nama: p.nama, tanggal, hadiah: AB.ABSEN_HADIAH, barang: AB.ABSEN_BARANG.barang })) || {};
      const hari = Math.max(1, Math.min(7, Number(r.hari) || 1));
      return balas(200, { hari, jumlah: Number(r.jumlah) || 0, saldo: Number(r.saldo) || 0, barang: r.barang_baru === true ? AB.ABSEN_BARANG.barang : null,
        absen: AB.absenStatus({ terakhir: tanggal, beruntun: hari, total: Number(r.total) || 1 }, tanggal) });
    } catch (e) {
      const g = galatKerja(e); if (g) return g;
      throw e;
    }
  }
  async function belanja(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const { aksi, barang } = ctx.body;
    if (aksi === 'tata') return tataSimpan(ctx); /* Tata Kamar */
    if (aksi === 'gaya') return gayaSimpan(ctx); /* Warna Kamar */
    if (aksi === 'absen') return absenHarian(ctx); /* Absen harian ke Ibu Kos */
    if (aksi === 'upgrade') return upgradeBeli(ctx); /* Upgrade Kamar */
    if (aksi !== 'beli' && aksi !== 'sewa') return galat(400, 'format', 'Aksi tidak dikenal.');
    const item = aksi === 'beli' ? K.barangDari(barang) : null;
    if (aksi === 'beli' && !item) return galat(400, 'format', 'Barang tidak dikenal.');
    const p = await penghuniSesi(ctx, 'belanja'); if (p.tolak) return p.tolak;
    try {
      if (aksi === 'beli') {
        const r = await db.beli({ room: p.room, nama: p.nama, barang, harga: item.harga, unik: item.jenis !== 'kafe', keterangan: 'Beli ' + item.nama });
        return balas(200, { saldo: Number(r.saldo) || 0, barang });
      }
      const bulan = K.bulanWib(sekarang());
      const r = await db.sewaBayar({ room: p.room, nama: p.nama, bulan, jumlah: K.SEWA_HARGA, keterangan: 'Uang kos ' + K.bulanLabel(bulan) });
      return balas(200, { saldo: Number(r.saldo) || 0, bulan, label: K.bulanLabel(bulan) });
    } catch (e) {
      const g = galatKerja(e); if (g) return g;
      throw e;
    }
  }

  /* ================= Arkade Ria (Ryan 26 Nov) =================
     POST /api/skor {aksi: 'papan'} — papan skor minggu ini (Senin–Minggu WIB), 5 teratas per
       game. Boleh tanpa sesi (tamu ikut melihat); dibatasi per jaringan.
     POST /api/skor {aksi: 'mulai', game} — penghuni saja: tiket main (HMAC server atas kamar +
       nama + game + waktu mulai). Tanpa tabel: tiket tidak bisa dibuat/diubah klien.
     POST /api/skor {aksi: 'kirim', tiket, skor, dapat?} — penghuni saja: skor dijepit ke batas
       yang mungkin dicapai dalam waktu yang berlalu sejak tiket dibuat (api/_lib/arkade.js),
       durasi minimum ditegakkan, lalu disimpan sebagai skor TERBAIK minggu ini (atomik di DB).
       Tiket yang sama boleh dikirim ulang: hasilnya tetap dijepit dan hanya yang terbaik disimpan.
     Tidak ada uang. Hadiah: boneka pajangan kamar, sekali per penghuni (capit, >= 3 boneka). */
  const tiketMac = (room, nama, game, mulai) => I.sha256hex(I.subKunci(rahasia, 'arkade').toString('hex') + '|' + room + '|' + nama + '|' + game + '|' + mulai).slice(0, 32);
  function bentukPapan(rows, now) {
    const papan = {};
    A.GAME_ID.forEach((id) => { papan[id] = []; });
    (Array.isArray(rows) ? rows : []).forEach((r) => {
      if (!r || !A.gameDari(r.game) || papan[r.game].length >= 5) return;
      papan[r.game].push({ nama: String(r.nama || '').slice(0, 30), skor: Number(r.skor) || 0 });
    });
    return { minggu: A.mingguWib(now), sisaDetik: A.mingguSisaDetik(now), papan };
  }
  /* ---------- Papan Usul (3 Des 2026) — menumpang POST /api/skor (jumlah fungsi Vercel tetap) ----------
     {aksi: 'usul'} — baca papan putaran berjalan; tamu boleh (dibatasi per jaringan), penghuni dapat tanda dukungan/usulnya.
     {aksi: 'usul_tulis', teks} — penghuni saja; teks dibersihkan + dinilai api/_lib/usul.js; satu usul aktif per kamar per putaran.
     {aksi: 'usul_dukung', id, dukung: true|false} — penghuni saja; satu dukungan per kamar per usul, bukan usul sendiri; false = cabut.
     {aksi: 'usul_tarik'} — penghuni saja; menarik usulnya sendiri (boleh menulis lagi, dalam batas tulis per jam).
     Semua balasan sukses membawa papan terbaru. Kamar + nama SELALU dari sesi, tidak pernah dari badan permintaan. */
  function bentukUsul(d, room) {
    const daftar = (d && Array.isArray(d.usul) ? d.usul : []).slice(0, JUMLAH_KAMAR).map((u) => ({
      id: Number(u.id) || 0, teks: String(u.teks || '').slice(0, 160), nama: String(u.nama || '').slice(0, 30), kamar: Number(u.room) || 0,
      suara: Math.max(0, Number(u.suara) || 0), aku: room !== null && u.aku === true, milikku: room !== null && Number(u.room) === room }));
    return { putaran: Number(d && d.putaran) || 1, buka: !!(d && d.buka === true), penghuni: room !== null, kamar: room, maks: U.USUL_MAKS, usul: daftar };
  }
  async function usul(ctx, aksi) {
    if (aksi === 'usul') {
      if (await lewatBatas('usul', ctx)) return galat(429, 'terkunci', PESAN.batas);
      const s = await sesiDari(ctx), room = s.sah ? s.sah.penghuni.room : null;
      return balas(200, bentukUsul(await db.usulBaca({ room }), room));
    }
    let teks = null, id = null;
    if (aksi === 'usul_dukung') {
      id = ctx.body.id;
      if (!Number.isInteger(id) || id < 1 || id > 2147483647 || typeof ctx.body.dukung !== 'boolean') return galat(400, 'format', 'Format permintaan salah.');
    }
    const p = await penghuniSesi(ctx, 'usul'); if (p.tolak) return p.tolak;
    if (aksi === 'usul_tulis') {
      const b = U.usulBersih(ctx.body.teks);
      if (!b.ok) return galat(400, 'usul_' + b.kode, b.pesan);
      teks = b.teks;
    }
    if (aksi === 'usul_tulis' && (await db.batasTambah('usultulis:kamar:' + p.room, 3600)) > BATAS_USUL.tulis) return galat(429, 'terkunci', 'Terlalu sering ganti usul — coba lagi sejam lagi ya.');
    try {
      if (aksi === 'usul_tulis') await db.usulTulis({ room: p.room, nama: p.nama, teks });
      else if (aksi === 'usul_dukung') await db.usulDukung({ room: p.room, nama: p.nama, usul: id, dukung: ctx.body.dukung });
      else await db.usulTarik({ room: p.room, nama: p.nama });
    } catch (e) {
      const g = galatKerja(e); if (!g) throw e;
      /* ditolak aturan: tetap kirim papan terbaru supaya layar ikut segar (mis. usul yang didukung ternyata sudah ditarik) */
      try { g.body.papan = bentukUsul(await db.usulBaca({ room: p.room }), p.room); } catch (e2) { /* papan menyusul di baca berikutnya */ }
      return g;
    }
    return balas(200, bentukUsul(await db.usulBaca({ room: p.room }), p.room));
  }
  async function skor(ctx) {
    const tolak = cekPermintaan(ctx); if (tolak) return tolak;
    const { aksi, game, tiket, dapat } = ctx.body;
    const now = sekarang();
    if (aksi === 'papan') {
      if (await lewatBatas('papan', ctx)) return galat(429, 'terkunci', PESAN.batas);
      return balas(200, bentukPapan(await db.skorPapan({ minggu: A.mingguWib(now), batas: 5 }), now));
    }
    if (aksi === 'usul' || aksi === 'usul_tulis' || aksi === 'usul_dukung' || aksi === 'usul_tarik') return usul(ctx, aksi);
    if (aksi === 'tingkat') return tingkatSemua(ctx); /* Upgrade Kamar: tingkat semua kamar (plakat SUITE) */
    if (aksi !== 'mulai' && aksi !== 'kirim') return galat(400, 'format', 'Aksi tidak dikenal.');
    if (aksi === 'mulai' && !A.gameDari(game)) return galat(400, 'format', 'Game tidak dikenal.');
    let t = null;
    if (aksi === 'kirim') {
      const m = typeof tiket === 'string' ? /^(capit|balap|dansa)\.(\d{13})\.([0-9a-f]{32})$/.exec(tiket) : null;
      if (!m) return galat(400, 'format', 'Tiket main tidak valid.');
      if (!Number.isInteger(ctx.body.skor) || ctx.body.skor < 0 || ctx.body.skor > 1000000) return galat(400, 'format', 'Skor tidak valid.');
      t = { game: m[1], mulai: +m[2], mac: m[3] };
    }
    const p = await penghuniSesi(ctx, 'skor'); if (p.tolak) return p.tolak;
    if (aksi === 'mulai') return balas(200, { tiket: game + '.' + now + '.' + tiketMac(p.room, p.nama, game, now), game, minDetik: A.GAME[game].minDetik });
    if (!I.samaAman(t.mac, tiketMac(p.room, p.nama, t.game, t.mulai))) return galat(400, 'format', 'Tiket main tidak valid.');
    const detik = (now - t.mulai) / 1000, G = A.GAME[t.game];
    if (detik < G.minDetik) return balas(409, { galat: 'terlalu_cepat', pesan: 'Mainnya belum selesai.' });
    if (detik > G.maksDetik) return balas(409, { galat: 'kedaluwarsa', pesan: 'Tiket main sudah kedaluwarsa — main lagi ya.' });
    const nilai = A.skorJepit(t.game, ctx.body.skor, detik);
    const hadiah = t.game === 'capit' && A.capitHadiah(nilai, dapat) ? A.HADIAH.barang : null;
    const r = (await db.skorKirim({ room: p.room, nama: p.nama, game: t.game, minggu: A.mingguWib(now), skor: nilai, hadiah })) || {};
    const papan = bentukPapan(await db.skorPapan({ minggu: A.mingguWib(now), batas: 5 }), now);
    return balas(200, Object.assign({ game: t.game, skor: nilai, terbaik: Number(r.terbaik) || nilai, rekor: r.rekor === true, hadiah: r.hadiah_baru === true ? A.HADIAH.barang : null }, papan));
  }

  return { masuk, setupPin: masuk, daftar, sesi, keluar, kamarMasuk, dompet, kerja, belanja, fotoProfil, skor };
}

module.exports = { buatApp, UMUR_INGAT, UMUR_BIASA, BATAS, GERBANG, PESAN, JUMLAH_KAMAR, KUNCI_CD, KUNCI_EF, KUNCI_GH, KUNCI_IJ, KUNCI_LAMA, BATAS_PENGHUNI, BATAS_USUL, PESAN_KERJA, fotoValidasi };
