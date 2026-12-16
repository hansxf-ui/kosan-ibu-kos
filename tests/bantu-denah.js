'use strict';
/* Pembantu tes denah (11 Des 2026 — Gedung I & J + alun-alun + taman).
   Sejak perluasan 2b, sebagian benda padat halaman TIDAK lagi tertulis di daftar statis PLAZA_SOLIDS: bangunAlunAlun()
   (gapura The Lotus Court, planter, bangku, kolam, pilar lentera, pagar tanaman z -18, blok penutup luar pagar) dan
   bangunTaman() (batang pohon, bedeng, pot, lampu taman, lampion, tiang pergola) MENAMBAHKAN kotak ke PLAZA_SOLIDS saat
   game dimuat. Tes yang memeriksa "bebas tabrakan / bisa dilalui" harus memakai daftar SAAT MAIN, bukan daftar statis.
   Pembantu ini menjalankan blok murni + kedua fungsi itu VERBATIM dari index.html di dalam kotak pasir: semua nama
   yang tidak didefinisikan blok itu (THREE, scene, KotaGeo, bahanGedung, teksturLukis, ...) diganti benda bisu, jadi
   yang benar-benar dihitung hanya angka tapak benda padat (argumen tetap di kode, bukan hasil geometri).
   Pakai: const { muatDenah } = require('./bantu-denah'); const D = muatDenah(HTML);
   D.P = isi blok murni (PLAZA_SOLIDS = daftar saat main), D.statis = jumlah kotak statis, D.dinamis = kotak tambahan,
   D.pohon = pohon taman yang ditanam [{jenis,x,z,s}], D.langkah/bebas/jalanKe = tabrakan halaman, D.jangkauan = banjir kisi. */
const assert = require('node:assert/strict');

function bisu() { /* benda bisu: bisa dipanggil, di-new, dibaca sifatnya, dipakai dalam hitungan (= 0) */
  const f = function () {};
  const p = new Proxy(f, {
    get(t, k) { if (k === Symbol.toPrimitive) return () => 0; if (k === 'then') return undefined; return p; },
    set() { return true; }, apply() { return p; }, construct() { return p; }, has() { return true; },
    ownKeys() { return ['prototype']; }, getOwnPropertyDescriptor(t, k) { return Object.getOwnPropertyDescriptor(t, k); }
  });
  return p;
}

function muatDenah(HTML, opsi) {
  opsi = opsi || {};
  const antara = (a, b) => { const i = HTML.indexOf(a), j = HTML.indexOf(b, i); assert.ok(i > 0 && j > i, a); return HTML.slice(i, j); };
  const fungsi = (n) => { const a = HTML.indexOf('\nfunction ' + n + '('); assert.ok(a > 0, n); return HTML.slice(a + 1, HTML.indexOf('\n}\n', a) + 3); };
  const varBaris = (n) => { const i = HTML.indexOf('var ' + n + ' = '); assert.ok(i > 0, n); return HTML.slice(i, HTML.indexOf(';', i) + 1); };
  const murni = antara('/* ==== PURE-START ==== */', '/* ==== PURE-END ==== */') + antara('/* ==== MP-PURE-START ==== */', '/* ==== MP-PURE-END ==== */');
  /* alun.js + taman.js dipasang tepat sebelum bangunGedungCD */
  const lanskap = antara('var ALUN = {', 'var GEDUNG_CD = [];\nfunction bangunGedungCD(');
  assert.match(lanskap, /\nfunction bangunAlunAlun\(\) \{/); assert.match(lanskap, /\nfunction bangunTaman\(\) \{/);
  const simpan = Object.create(null), B = bisu();
  const kotak = new Proxy(simpan, {
    has(t, k) { return typeof k === 'string'; },
    get(t, k) { if (typeof k !== 'string') return undefined; if (k in t) return t[k]; if (k in globalThis) return globalThis[k]; return B; },
    set(t, k, v) { t[k] = v; return true; }
  });
  const kode = 'with (S) {\n' + murni + '\n' + varBaris('BALCONY_Y') + '\nvar avatarLevel = 0;\n' + fungsi('lantaiY') + fungsi('clampBalcony') + fungsi('acak') + '\n' + lanskap
    + '\nvar __statis = PLAZA_SOLIDS.length;\n'
    + 'var __pohon = [], __tp = tmnPohon; tmnPohon = function (Z, q) { if (!TMN_R) __pohon.push({ jenis: q[0], x: +q[1], z: +q[2], s: +(q[3] || 1) }); return __tp(Z, q); };\n'
    + (opsi.tanpaLanskap ? '' : 'bangunAlunAlun();\nvar __alun = PLAZA_SOLIDS.length;\nbangunTaman();\n')
    + 'return { P: { previewFor: previewFor, roomFor: roomFor, collideBuilding: collideBuilding, resolveAABB: resolveAABB, mpRealmDikenal: mpRealmDikenal, mpValidasiPos: mpValidasiPos,'
    + ' lantaiY: lantaiY, clampBalcony: clampBalcony, gedungDariKamar: gedungDariKamar, spawnGedung: spawnGedung, SPAWN_GEDUNG: SPAWN_GEDUNG, YARD: YARD, STAIR_SOLIDS: STAIR_SOLIDS, PLAZA_SOLIDS: PLAZA_SOLIDS,'
    + ' JUMLAH_KAMAR: JUMLAH_KAMAR, BALCONY_Y: BALCONY_Y, ALUN: ALUN, GAPURA_NAMA: GAPURA_NAMA, ALUN_GENANG: ALUN_GENANG, TMN: TMN,'
    + ' setLevel: function (l) { avatarLevel = l; },'
    + ' B: { A: BUILDING, B: BUILDING_B, C: BUILDING_C, D: BUILDING_D, E: BUILDING_E, F: BUILDING_F, G: BUILDING_G, H: BUILDING_H, I: BUILDING_I, J: BUILDING_J } },'
    + ' statis: __statis, alun: typeof __alun === "number" ? __alun : __statis, pohon: __pohon };\n}';
  const h = new Function('S', kode)(kotak);
  /* fungsi murni untuk dipakai tes dievaluasi SEKALI LAGI di luar kotak pasir (di dalam `with` tiap nama lewat Proxy = lambat sekali);
     kotak padat hasil bangunAlunAlun/bangunTaman disalin ke PLAZA_SOLIDS-nya. Data (ALUN, GAPURA_NAMA, TMN, ALUN_GENANG) diambil dari kotak pasir. */
  const P = new Function(murni + '\n' + varBaris('BALCONY_Y') + '\nvar avatarLevel = 0;\n' + fungsi('lantaiY') + fungsi('clampBalcony')
    + '\nreturn { previewFor: previewFor, roomFor: roomFor, collideBuilding: collideBuilding, resolveAABB: resolveAABB, mpRealmDikenal: mpRealmDikenal, mpValidasiPos: mpValidasiPos,'
    + ' lantaiY: lantaiY, clampBalcony: clampBalcony, gedungDariKamar: gedungDariKamar, spawnGedung: spawnGedung, SPAWN_GEDUNG: SPAWN_GEDUNG, YARD: YARD, STAIR_SOLIDS: STAIR_SOLIDS, PLAZA_SOLIDS: PLAZA_SOLIDS,'
    + ' JUMLAH_KAMAR: JUMLAH_KAMAR, BALCONY_Y: BALCONY_Y, setLevel: function (l) { avatarLevel = l; },'
    + ' B: { A: BUILDING, B: BUILDING_B, C: BUILDING_C, D: BUILDING_D, E: BUILDING_E, F: BUILDING_F, G: BUILDING_G, H: BUILDING_H, I: BUILDING_I, J: BUILDING_J } };')();
  assert.equal(P.PLAZA_SOLIDS.length, h.statis, 'daftar statis sama di dalam dan di luar kotak pasir');
  for (const s of h.P.PLAZA_SOLIDS.slice(h.statis)) P.PLAZA_SOLIDS.push({ minX: +s.minX, maxX: +s.maxX, minZ: +s.minZ, maxZ: +s.maxZ });
  P.ALUN = h.P.ALUN; P.GAPURA_NAMA = h.P.GAPURA_NAMA; P.ALUN_GENANG = h.P.ALUN_GENANG; P.TMN = h.P.TMN;
  for (const s of P.PLAZA_SOLIDS) {
    for (const k of ['minX', 'maxX', 'minZ', 'maxZ']) assert.ok(typeof s[k] === 'number' && isFinite(s[k]), 'kotak padat berangka sah ' + JSON.stringify(s));
    assert.ok(s.maxX > s.minX && s.maxZ > s.minZ, 'kotak padat tidak terbalik ' + JSON.stringify(s));
  }
  const D = { P, pohon: h.pohon, statis: h.statis, jumlahAlun: h.alun - h.statis, dinamis: P.PLAZA_SOLIDS.slice(h.statis), dariAlun: P.PLAZA_SOLIDS.slice(h.statis, h.alun), dariTaman: P.PLAZA_SOLIDS.slice(h.alun) };
  /* satu langkah halaman = urutan tabrakan cabang halaman di animate() (level 0) */
  D.langkah = function (x, z) {
    let c = P.collideBuilding(x, z); x = c.x; z = c.z;
    for (const s of P.PLAZA_SOLIDS) { c = P.resolveAABB(x, z, s, 0.4, P.YARD); x = c.x; z = c.z; }
    for (const s of P.STAIR_SOLIDS) { c = P.resolveAABB(x, z, s, 0.4, P.YARD); x = c.x; z = c.z; }
    return { x: Math.max(P.YARD.minX, Math.min(P.YARD.maxX, x)), z: Math.max(P.YARD.minZ, Math.min(P.YARD.maxZ, z)) };
  };
  D.bebas = function (x, z) { const c = D.langkah(x, z); return Math.hypot(c.x - x, c.z - z) < 1e-9 && P.lantaiY(x, z) === 0; };
  /* jalan kaki lurus ke target (langkah 0,1 m); -> posisi akhir (berhenti kalau tersangkut) */
  D.jalanKe = function (x, z, tx, tz) {
    for (let i = 0; i < 6000; i++) {
      const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz); if (d < 0.12) break;
      const c = D.langkah(x + dx / d * 0.1, z + dz / d * 0.1);
      if (Math.hypot(c.x - x, c.z - z) < 1e-6) break;
      x = c.x; z = c.z;
    }
    return { x, z };
  };
  /* JANGKAUAN jalan kaki: banjiri kisi 0,2 m dari (x0,z0) lewat sel yang bebas tabrakan (gedung + benda padat saat main, badan r 0,4).
     -> { bisa(x,z): ada sel terjangkau <= 0,3 m dari titik; jarak(x,z): panjang jalan terpendek (m, 4 arah) atau Infinity }.
     Dipakai tes "bisa jalan kaki dari A ke B tanpa tersangkut" supaya tidak bergantung pada titik belok yang dikunci di tes. */
  const cacheJangkau = new Map();
  D.jangkauan = function (x0, z0) {
    const kunci = x0 + ',' + z0; if (cacheJangkau.has(kunci)) return cacheJangkau.get(kunci);
    const Y = P.YARD, h = 0.2, nx = Math.round((Y.maxX - Y.minX) / h) + 1, nz = Math.round((Y.maxZ - Y.minZ) / h) + 1;
    const bebasSel = new Uint8Array(nx * nz).fill(1);
    for (const s of P.PLAZA_SOLIDS.concat(P.STAIR_SOLIDS)) { /* sel yang pusatnya TEPAT di dalam kotak diperluas 0,4 (sama dengan resolveAABB) = tertutup */
      const q0 = s.minX - 0.4, q1 = s.maxX + 0.4, q2 = s.minZ - 0.4, q3 = s.maxZ + 0.4;
      for (let i = Math.max(0, Math.floor((q0 - Y.minX) / h)); i <= Math.min(nx - 1, Math.ceil((q1 - Y.minX) / h)); i++) { const x = Y.minX + i * h; if (!(x > q0 && x < q1)) continue;
        for (let j = Math.max(0, Math.floor((q2 - Y.minZ) / h)); j <= Math.min(nz - 1, Math.ceil((q3 - Y.minZ) / h)); j++) { const z = Y.minZ + j * h; if (z > q2 && z < q3) bebasSel[i * nz + j] = 0; } }
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (!bebasSel[i * nz + j]) continue; const x = Y.minX + i * h, z = Y.minZ + j * h, c = P.collideBuilding(x, z); if (c.x !== x || c.z !== z) bebasSel[i * nz + j] = 0; }
    const jr = new Float32Array(nx * nz).fill(Infinity);
    const i0 = Math.round((x0 - Y.minX) / h), j0 = Math.round((z0 - Y.minZ) / h);
    assert.ok(bebasSel[i0 * nz + j0], 'titik awal jangkauan bebas ' + kunci);
    let antre = [i0 * nz + j0]; jr[antre[0]] = 0;
    while (antre.length) {
      const lanjut = [];
      for (const c of antre) {
        const i = (c / nz) | 0, j = c % nz, d = jr[c] + h;
        if (i > 0 && bebasSel[c - nz] && jr[c - nz] === Infinity) { jr[c - nz] = d; lanjut.push(c - nz); }
        if (i < nx - 1 && bebasSel[c + nz] && jr[c + nz] === Infinity) { jr[c + nz] = d; lanjut.push(c + nz); }
        if (j > 0 && bebasSel[c - 1] && jr[c - 1] === Infinity) { jr[c - 1] = d; lanjut.push(c - 1); }
        if (j < nz - 1 && bebasSel[c + 1] && jr[c + 1] === Infinity) { jr[c + 1] = d; lanjut.push(c + 1); }
      }
      antre = lanjut;
    }
    const jarak = function (x, z) {
      let best = Infinity; const ic = Math.round((x - Y.minX) / h), jc = Math.round((z - Y.minZ) / h);
      for (let i = ic - 2; i <= ic + 2; i++) for (let j = jc - 2; j <= jc + 2; j++) {
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        if (Math.hypot(Y.minX + i * h - x, Y.minZ + j * h - z) <= 0.3 && jr[i * nz + j] < best) best = jr[i * nz + j];
      }
      return best;
    };
    const hasil = { jarak, bisa: (x, z) => jarak(x, z) < Infinity };
    cacheJangkau.set(kunci, hasil); return hasil;
  };
  /* penghalang terdekat dari sebuah titik (untuk pesan galat yang berguna) */
  D.penghalang = function (x, z) {
    const L = [];
    for (const s of P.PLAZA_SOLIDS.concat(P.STAIR_SOLIDS)) { const dx = Math.max(s.minX - x, 0, x - s.maxX), dz = Math.max(s.minZ - z, 0, z - s.maxZ); if (Math.max(dx, dz) < 0.4) L.push(s); }
    return JSON.stringify(L);
  };
  return D;
}
module.exports = { muatDenah, bisu };
