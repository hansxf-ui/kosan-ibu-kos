'use strict';
/* Tes Tombol Dekat (9 Des): tombol aksi yang muncul saat tokoh mendekati benda interaktif. Kabel ke runtime + aturan label +
   pindai (terdekat, histeresis, tinggi lantai, benda tersembunyi) dengan dunia tiruan. Tanpa jaringan, tanpa peramban. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const antara = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j + b.length); };
const BLOK = antara(HTML, '/* ==== TOMBOL-DEKAT (9 Des) ====', '/* ==== TOMBOL-DEKAT-END ==== */');
const TAP = antara(HTML, 'function canvasTap(e, wasPinch) {', "    showLaundryCard();\n  }\n}");
/* dunia tiruan: kotak = [minX, minY, minZ, maxX, maxY, maxZ] */
function dunia(o) {
  o = o || {};
  const G = {
    panggil: [], avatarPos: { x: 0, z: 0 }, avatar: { position: { y: 0 }, parent: { add() {} } }, myRealm: o.realm || 'yard', entered: true,
    KERJA: o.kerja || null, kerjaJangkar: null, kotaMuat: null, flyTarget: null, roomPose: null, penghuni: o.penghuni !== false, pemilik: o.pemilik !== false,
    daftar: [], badanCd: { visible: true, parent: null }, depanCd: { visible: true, parent: null }, UPG: { X: 4, tingkat: 3 }, bodyKelas: new Set(), terbuka: false, dapurStoveOn: false, dapurFaucetOn: false, lampuTumblr: true, roomLampOn: true
  };
  const src = `
    var THREE = { Box3: function () { this.min = {}; this.max = {}; this.copy = function (b) { this.min = { x: b[0], y: b[1], z: b[2] }; this.max = { x: b[3], y: b[4], z: b[5] }; return this; }; this.applyMatrix4 = function () { return this; }; },
      Vector3: function () {}, Mesh: function () { this.add = function () {}; this.rotation = {}; this.userData = {}; this.position = { set: function () {} }; this.scale = { setScalar: function () {}, set: function () {} }; }, OctahedronGeometry: function () {}, MeshBasicMaterial: function () {}, SpriteMaterial: function () {}, Group: function () { this.add = function () {}; this.rotation = {}; this.userData = {}; this.position = { set: function () {} }; this.scale = { setScalar: function () {}, set: function () {} }; }, Sprite: function (m) { this.material = m; this.scale = { set: function () {} }; } };
    var document = { hidden: false, body: { classList: { contains: function (c) { return G.bodyKelas.has(c); } }, appendChild: function () {} }, querySelector: function () { return G.terbuka ? {} : null; },
      createElement: function () { var k = new Set(); return { setAttribute: function () {}, addEventListener: function () {}, classList: { contains: function (c) { return k.has(c); }, add: function (c) { k.add(c); }, remove: function (c) { k.delete(c); }, toggle: function (c, v) { if (v) k.add(c); else k.delete(c); } }, innerHTML: '' }; } };
    var performance = { now: function () { return 0; } }, setInterval = function () {}, setTimeout = function () {};
    var avatarPos = G.avatarPos, avatar = G.avatar, entered = true, kerjaJangkar = null, kotaMuat = null, flyTarget = null;
    var ARK = { aktif: false }, KK = { aktif: false }, LUNA = { aktif: false }, MS = {}, KL = {}, CT = {}, UPG = G.UPG, TD = {}, TK = { aktif: false }, KMD = {};
    var KMD_BILIK = [{ j: 'shower', x: -2.25 }, { j: 'shower', x: -0.75 }, { j: 'kloset', x: 0.75 }, { j: 'kloset', x: 2.25 }], KMD_Q = { X: 4.5, W: 6.6, D: 5.4, cz: -0.35, zd: -0.8 }; var window = { innerWidth: 360, innerHeight: 800 }; function ctW() { return null; }
    var KOTA_KURSI = [{ bangku: 'b1', bangun: { x: 0, z: 0 } }], KOTA_RUANG_OBJEK = { hotel: [{ id: 'bel', x: 0, z: 0, jarak: 2.6 }, { id: 'pianoLobi', x: 0, z: 0, jarak: 2.8 }], butik: [{ id: 'cermin', x: 0, z: 0, jarak: 2.8 }, { id: 'tas', x: 0, z: 0, jarak: 2.8 }], arkade: [{ id: 'balap', x: 0, z: 0, jarak: 2.6 }] };
    var KK_RUANG = { kafe: 'barista', hotel: 'resepsionis', butik: 'pramuniaga' }, KK_OBJEK = { mesinKopi: 'barista', bel: 'resepsionis', tas: 'pramuniaga' };
    var GAZEBO_BANGKU = { utara: {} }, TOKO_KOTAK = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, JALAN_JARAK = 3, DEKOR = { lampu: { visible: true }, bean_bag: { visible: true } };
    var isResidentSession = true, sesiPenghuni = { room: 10 }, visitorRoom = 10, visitorId = 'x';
    function ktaIsResident() { return G.penghuni; } function tkDiKamarSendiri() { return G.pemilik; }
    function kmdDi(x) { return x > KMD_Q.X + 0.02; } function kotaPintuCari(id) { return { id: id, nama: 'Hotel Kencana' }; } function kotaObjekCari(id) { return { id: id, x: 0, z: 0, jarak: 4 }; }
    function kotaDekat(o) { return Math.hypot(avatarPos.x - o.x, avatarPos.z - o.z) <= o.jarak; } function lampuHiasNyala() { return G.lampuTumblr; }
    function jarakKeKotak(x, z, k) { var dx = Math.max(k.minX - x, 0, x - k.maxX), dz = Math.max(k.minZ - z, 0, z - k.maxZ); return Math.sqrt(dx * dx + dz * dz); }
    function aksiKetukPintu(room, s) { return s.resident && s.sesiRoom === room ? 'masuk' : 'kartu'; } function residentOf() { return null; }
    var GEDUNG_CD = [{ badan: G.badanCd, depan: G.depanCd }]; function kotaRealmIni(r) { return r === 'kota' || String(r).indexOf('kota-') === 0; } function kotaKlikKini() { return G.daftar; }
    function iconSvg(n) { return '<i>' + n + '</i>'; } function escapeHtml(s) { return String(s); }
    var tokoClickables = G.daftar, livingClickables = G.daftar, dapurClickables = G.daftar, roomClickables = G.daftar, jalanClickables = G.daftar, clickables = G.daftar;
    function ketukUd(ud) { G.panggil.push(['ketukUd', ud]); }
    function tidurDiKasur() { G.panggil.push(['tidurDiKasur']); } function dudukDiKasur() { G.panggil.push(['dudukDiKasur']); } function dudukBeanBag() { G.panggil.push(['dudukBeanBag']); }
    function gazeboDuduk(a) { G.panggil.push(['gazeboDuduk', a]); } function dudukRuangTamu(a) { G.panggil.push(['dudukRuangTamu', a]); } function elusKucing() { G.panggil.push(['elusKucing']); }
    function exitJalan() { G.panggil.push(['exitJalan']); } function enterJalan() { G.panggil.push(['enterJalan']); } function enterToko() { G.panggil.push(['enterToko']); }
    ` + BLOK.replace(/\bmyRealm\b/g, 'G.myRealm').replace(/\broomPose\b/g, 'G.roomPose').replace(/\bKERJA\b/g, 'G.KERJA').replace(/\bkotaRuangKini\b/g, 'G.ruang').replace(/\bdapurStoveOn\b/g, 'G.dapurStoveOn').replace(/\bdapurFaucetOn\b/g, 'G.dapurFaucetOn').replace(/\broomLampOn\b/g, 'G.roomLampOn') + `
    tbSiap();
    return { TB, tbZonaBilik, tbDepanWastafel, tbBebas, tbHud, TB_PX_MIN, TB_PX_MAKS, tbKunci, tbAturan, tbPindai, tbBoleh, tbSegar, tbTampil, ketukSasaran, TB_TAHAN, TB_REBUT, TB_SELANG, TB_KOTA, TB_RUANG, TB_MS };`;
  const M = new Function('G', src)(G);
  G.benda = (ud, kotak) => { const m = { geometry: { boundingBox: kotak }, userData: ud, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, visible: true, parent: null }; G.daftar.push(m); return m; };
  G.di = (x, z, y) => { G.avatarPos.x = x; G.avatarPos.z = z; G.avatar.position.y = y || 0; };
  return { G, M };
}
const label = (c) => c ? (c.A.a || [c.A]).map((q) => q.t) : null;

test('kabel: canvasTap memakai daftar sasaran + jalur benda yang sama dengan tombol (ketukSasaran + ketukUd), tanpa salinan logika', () => {
  assert.match(TAP, /^function canvasTap\(e, wasPinch\) \{\n  if \(!\(e && e\.tbUd\)\) \{ [^\n]*\n  if \(wasPinch\) return;/);
  assert.match(TAP, /  var ud = hits\[0\]\.object\.userData;\n  \} else ud = e\.tbUd;\n  if \(ud\.kota\) \{ kotaKetuk\(ud\); return; \}/);
  assert.match(BLOK, /function ketukUd\(ud\) \{ canvasTap\(\{ tbUd: ud \}\); \}/);
  const ungkap = TAP.match(/var targets = ([^\n]+);\n/)[1]; assert.ok(BLOK.includes('  return ' + ungkap + ';\n'), 'ketukSasaran = ungkapan targets canvasTap');
  for (const n of ['showBedCard()', 'kmdKetuk(ud.bilik)', 'ctKetuk(ud.w)', 'usulBuka()', "startWash('wm')", 'enterRoom(ud.room)', 'exitRoom()', 'showIbuCard()', 'msKetuk(ud.ms)']) assert.ok(TAP.slice(TAP.indexOf('} else ud = e.tbUd;')).includes(n), n);
  assert.equal((HTML.match(/function ketukUd\(/g) || []).length, 1); assert.equal((HTML.match(/function ketukSasaran\(/g) || []).length, 1);
  assert.match(BLOK, /if \(a\) a\.f\(\); else ketukUd\(K\.ud\);/);
  /* blok tombol tidak menyentuh jaringan / penyimpanan / aturan lama */
  for (const t of ['fetch(', 'mpKirim', 'mqtt', 'localStorage', 'jedaTolak', 'kmdPesan', 'ctTerisi', 'toastKosan', 'misiSelesai', 'bunyi(']) assert.ok(!BLOK.includes(t), 'blok tidak boleh memuat ' + t);
});
test('kabel: satu pindai tiap 200 md (bukan tiap bingkai), tanpa raycast; cincin penanda digerakkan di animate', () => {
  assert.match(BLOK, /setInterval\(function \(\) \{ if \(!document\.hidden\) tbSegar\(\); \}, TB_SELANG\);/);
  assert.match(BLOK, /TB_SELANG = 200/); assert.ok(!/raycaster|intersectObjects/.test(BLOK));
  assert.equal((HTML.match(/tbTandaTick\(\);/g) || []).length, 1);
  const an = antara(HTML, 'function animate() {', '\nanimate();'); assert.match(an, /tbTandaTick\(\); \/\* Tombol Dekat/); assert.ok(!/tbSegar|tbPindai/.test(an));
});
test('gaya: kaca tipis + satu aksen kuning merek, pudar 0,15 dtk, tersembunyi saat kartu / Tata Kamar / butik / absen; adegan (upg-bioskop) menyembunyikan lewat aturan umum', () => {
  const css = antara(HTML, '/* ===== Tombol Dekat (9 Des)', '#tbDekat .tb-ik svg { width: 20px; height: 20px; } }');
  assert.match(css, /#tbDekat \{ position: fixed; z-index: 27;/); assert.match(css, /transition: opacity \.15s ease/);
  assert.match(css, /background: rgba\(14,36,66,\.64\)/); assert.match(css, /#tbDekat \.tb-ik \{[^}]*color: #ffd11a; \}/); assert.ok(!/linear-gradient/.test(css), 'tanpa cakram penuh');
  assert.match(css, /body\.card-open #tbDekat, body\.tata-aktif #tbDekat, body\.luna-aktif #tbDekat, body\.absen-open #tbDekat \{ display: none; \}/);
  assert.match(css, /@media \(orientation: portrait\) \{ #tbDekat \{ bottom: calc\(228px/); assert.match(css, /#tbDekat\.tb-naik \{ bottom: calc\(326px/);
  assert.match(css, /right: calc\(14px/); assert.match(css, /white-space: nowrap/); assert.ok(!/white-space: normal/.test(css), 'label selalu satu baris');
  /* putaran 3: rebah = tepat di kanan tokoh (posisi layar tetap), setinggi pinggang-dada; kiri hanya dipakai di aturan rebah dan selalu di kanan tengah layar */
  assert.match(css, /@media \(orientation: landscape\) \{ #tbDekat \{ right: auto; bottom: auto; left: calc\(50vw \+ max\(56px, 7vw\)\); top: 55vh;/);
  assert.equal((css.match(/left:/g) || []).length, 1);
  assert.match(HTML, /body\.upg-bioskop > \*:not\(#scene\):not\(#upgSorak\):not\(#msSorak\):not\(#klSorak\) \{ visibility: hidden !important;/);
  assert.match(BLOK, /document\.body\.appendChild\(el\)/); /* anak langsung body -> ikut aturan upg-bioskop */
});
test('kunci benda: urutan sama dengan jalur ketuk (kota > ms > interact > card); bilik 0 tidak tertukar', () => {
  const { M } = dunia();
  assert.equal(M.tbKunci({ kota: 'ruang', id: 'bel' }), 'kota:ruang:bel'); assert.equal(M.tbKunci({ ms: 'mandi' }), 'ms:mandi');
  assert.equal(M.tbKunci({ card: 'room-in', interact: 'bed' }), 'i:bed:'); assert.equal(M.tbKunci({ interact: 'kmdBilik', bilik: 0 }), 'i:kmdBilik:0');
  assert.equal(M.tbKunci({ interact: 'kmdBilik', bilik: 3 }), 'i:kmdBilik:3'); assert.equal(M.tbKunci({ interact: 'ctWastafel', w: 2 }), 'i:ctWastafel:2');
  assert.equal(M.tbKunci({ card: 'living', interact: 'duduk', kursi: 'sofa' }), 'i:duduk:sofa'); assert.equal(M.tbKunci({ card: 'room', room: 41 }), 'c:room:41'); assert.equal(M.tbKunci({}), '');
});
test('label: kasur = dua tombol Tidur / Duduk yang memanggil fungsi tombol kartu kasur; benda satu aksi = satu tombol', () => {
  const { G, M } = dunia({ realm: 'room-10' });
  const A = M.tbAturan({ card: 'room-in', interact: 'bed' });
  assert.deepEqual(A.a.map((q) => q.t), ['Tidur', 'Duduk']); A.a[0].f(); A.a[1].f(); assert.deepEqual(G.panggil, [['tidurDiKasur'], ['dudukDiKasur']]);
  assert.equal(M.tbAturan({ interact: 'papanUsul' }).t, 'Lihat usul'); assert.equal(M.tbAturan({ interact: 'kentongan' }).t, 'Pukul');
  assert.equal(M.tbAturan({ card: 'room', room: 10 }).t, 'Masuk kamar'); assert.equal(M.tbAturan({ card: 'room', room: 11 }).t, 'Kamar 11');
  assert.equal(M.tbAturan({ card: 'exit-room' }).t, 'Keluar'); assert.equal(M.tbAturan({ card: 'ibu' }).t, 'Sapa');
  assert.equal(M.tbAturan({ interact: 'stove' }).t, 'Nyalakan'); G.dapurStoveOn = true; assert.equal(M.tbAturan({ interact: 'stove' }).t, 'Matikan');
  assert.equal(M.tbAturan({ interact: 'lampuHias' }).t, 'Matikan'); G.lampuTumblr = false; assert.equal(M.tbAturan({ interact: 'lampuHias' }).t, 'Nyalakan');
  /* putaran 3b: lampu tidur (nakas) ikut keadaan, ikon tetap lampu */
  assert.equal(M.tbAturan({ interact: 'lamp' }).t, 'Matikan'); assert.equal(M.tbAturan({ interact: 'lamp' }).ik, 'lampu'); G.roomLampOn = false; assert.equal(M.tbAturan({ interact: 'lamp' }).t, 'Nyalakan'); assert.equal(M.tbAturan({ interact: 'lamp' }).ik, 'lampu'); G.roomLampOn = true;
  assert.equal(M.tbAturan({ card: 'living' }), null); assert.equal(M.tbAturan({ card: 'room-in' }), null);
});
test('hak: tamu tidak mendapat tombol bilik / wastafel bersama; shower + kloset kamar hanya pemilik dan hanya dari dalam kamar mandi', () => {
  let d = dunia({ realm: 'dapur', penghuni: false }); d.G.di(8, 0);
  assert.equal(d.M.tbAturan({ interact: 'kmdBilik', bilik: 0 }), null); assert.equal(d.M.tbAturan({ interact: 'ctWastafel', w: 0 }), null);
  assert.equal(d.M.tbAturan({ interact: 'ctWastafel', w: 2 }).t, 'Cuci tangan');
  d = dunia({ realm: 'dapur' }); d.G.di(8, 0);
  assert.equal(d.M.tbAturan({ interact: 'kmdBilik', bilik: 0 }).t, 'Mandi'); assert.equal(d.M.tbAturan({ interact: 'kmdBilik', bilik: 2 }).t, 'Kloset');
  d.G.di(1, 0); assert.equal(d.M.tbAturan({ interact: 'kmdBilik', bilik: 0 }), null, 'dari dapur (belum lewat pintu) tidak ada tombol');
  d = dunia({ realm: 'room-10', pemilik: false }); d.G.di(6, 0);
  assert.equal(d.M.tbAturan({ ms: 'mandi' }), null); assert.equal(d.M.tbAturan({ ms: 'kloset' }), null); assert.equal(d.M.tbAturan({ ms: 'cuci' }).t, 'Cuci tangan');
  d = dunia({ realm: 'room-10' }); d.G.di(6, 0);
  assert.equal(d.M.tbAturan({ ms: 'mandi' }).t, 'Mandi'); assert.equal(d.M.tbAturan({ ms: 'kloset' }).t, 'Kloset');
  d.G.di(2, 0); assert.equal(d.M.tbAturan({ ms: 'mandi' }), null, 'dari kamar tidur (balik dinding) tidak ada tombol');
  d.G.di(-6, 0); assert.deepEqual(d.M.tbAturan({ ms: 'baca' }).a.map((q) => q.t), ['Baca', 'Ngopi']); assert.deepEqual(d.M.tbAturan({ ms: 'ngopi' }).a.map((q) => q.t), ['Baca', 'Ngopi']); assert.equal(d.M.tbKunci({ ms: 'baca' }), d.M.tbKunci({ ms: 'ngopi' })); assert.equal(d.M.tbAturan({ ms: 'rebah' }).t, 'Rebahan');
});
test('kota: benda kerja ruang itu + cermin / manekin butik tidak diberi tombol kedua (sudah ada "Kerja di ..." / "Belanja di ...")', () => {
  const { G, M } = dunia({ realm: 'kota-hotel' }); G.ruang = 'hotel';
  assert.equal(M.tbAturan({ kota: 'ruang', id: 'bel' }), null); assert.equal(M.tbAturan({ kota: 'ruang', id: 'pianoLobi' }).t, 'Main piano');
  G.ruang = 'butik'; assert.equal(M.tbAturan({ kota: 'ruang', id: 'cermin' }), null); assert.equal(M.tbAturan({ kota: 'ruang', id: 'tas' }), null);
  G.ruang = 'arkade'; assert.equal(M.tbAturan({ kota: 'ruang', id: 'balap' }).t, 'Main balap');
  assert.equal(M.tbAturan({ kota: 'pintu', id: 'hotel' }).t, 'Masuk'); assert.equal(M.tbAturan({ kota: 'objek', id: 'stasiun' }).t, 'Pulang');
});
test('shift kerja: tombol minggir, kecuali meja + mesin saat shift laundry di dapur', () => {
  let d = dunia({ realm: 'jalan', kerja: { id: 'ronda', beres: false } });
  assert.equal(d.M.tbAturan({ interact: 'warung' }), null); assert.equal(d.M.tbAturan({ interact: 'kentongan' }), null);
  d = dunia({ realm: 'dapur', kerja: { id: 'laundry', beres: false } });
  assert.equal(d.M.tbAturan({ interact: 'kiloan' }).t, 'Kiloan'); assert.equal(d.M.tbAturan({ interact: 'washer' }).t, 'Mesin cuci'); assert.equal(d.M.tbAturan({ interact: 'stove' }), null);
  d = dunia({ realm: 'dapur', kerja: { id: 'laundry', beres: true } }); assert.equal(d.M.tbAturan({ interact: 'stove' }).t, 'Nyalakan');
});
test('pindai: muncul hanya dalam jangkauan, pilih yang terdekat, hilang saat menjauh', () => {
  const { G, M } = dunia({ realm: 'jalan' });
  G.benda({ interact: 'kentongan' }, [0, 0, 0, 0.4, 1.2, 0.4]); G.benda({ interact: 'warung' }, [5, 0, 0, 9, 2.4, 3]);
  G.di(-3, 0.2); assert.equal(M.tbPindai(), null);
  G.di(-1.4, 0.2); assert.deepEqual(label(M.tbPindai()), ['Pukul']);
  G.di(3.6, 0.2); assert.deepEqual(label(M.tbPindai()), ['Jajan']);
  G.di(1.9, 0.2); assert.deepEqual(label(M.tbPindai()), ['Pukul'], 'dua-duanya dalam jangkauan: yang terdekat');
  G.di(2.4, 6); assert.equal(M.tbPindai(), null);
});
test('pindai: histeresis, tombol tidak kedip di antara dua benda dan tidak kedip di tepi jangkauan', () => {
  const { G, M } = dunia({ realm: 'jalan' });
  G.benda({ interact: 'warung' }, [0, 0, 0, 0.4, 1.2, 0.4]); G.benda({ interact: 'lowongan' }, [2.4, 0, 0, 2.8, 1.9, 0.4]);
  G.di(1.3, 0.2); let c = M.tbPindai(); assert.equal(c.k, 'i:warung:'); M.TB.kini = c;
  G.di(1.45, 0.2); c = M.tbPindai(); assert.equal(c.k, 'i:warung:', 'lowongan baru 0,1 m lebih dekat: tetap'); M.TB.kini = c;
  G.di(1.6, 0.2); c = M.tbPindai(); assert.equal(c.k, 'i:lowongan:', 'jelas lebih dekat: pindah'); M.TB.kini = c;
  G.di(1.5, 0.2); c = M.tbPindai(); assert.equal(c.k, 'i:lowongan:', 'mundur sedikit: tidak balik'); M.TB.kini = c;
  const d2 = dunia({ realm: 'jalan' }); d2.G.benda({ interact: 'kentongan' }, [0, 0, 0, 0.4, 1.2, 0.4]);
  d2.G.di(-1.6, 0.2); assert.equal(d2.M.tbPindai(), null, 'di luar 1,5 m: belum muncul');
  d2.G.di(-1.45, 0.2); d2.M.TB.kini = d2.M.tbPindai(); assert.ok(d2.M.TB.kini);
  d2.G.di(-1.7, 0.2); assert.ok(d2.M.tbPindai(), 'sudah tampil: bertahan sampai 1,5 + 0,35 m'); d2.G.di(-1.95, 0.2); assert.equal(d2.M.tbPindai(), null);
});
test('pindai: pintu lantai atas tidak memunculkan tombol dari halaman; benda di grup tersembunyi dilewati; dua palang tidak digabung', () => {
  const { G, M } = dunia({ realm: 'yard' });
  const atas = G.benda({ card: 'room', room: 41 }, [0, 3.2, -0.1, 1, 5.3, 0.1]); const bawah = G.benda({ card: 'room', room: 11 }, [0, 0, -0.1, 1, 2.1, 0.1]);
  G.di(0.5, 0.8, 0); assert.equal(M.tbPindai().k, 'c:room:11'); G.di(0.5, 0.8, 3.2); assert.equal(M.tbPindai().k, 'c:room:41');
  const dekor = { visible: false, parent: null }; bawah.parent = dekor; G.di(0.5, 0.8, 0); assert.equal(M.tbPindai(), null, 'grup dekor tersembunyi -> tanpa tombol');
  bawah.parent = G.badanCd; G.badanCd.visible = false; assert.equal(M.tbPindai().k, 'c:room:11', 'gedung C-H disembunyikan hanya karena kamera -> tombol tetap');
  G.badanCd.visible = true; bawah.parent = null; void atas;
  const d = dunia({ realm: 'jalan' }); d.G.benda({ interact: 'palang' }, [-40, 0, 0, -39.6, 1.5, 6]); d.G.benda({ interact: 'palang' }, [40, 0, 0, 40.4, 1.5, 6]);
  d.G.di(0, 3); assert.equal(d.M.tbPindai(), null, 'di tengah jalan, jauh dari kedua palang'); d.G.di(-38.5, 3); assert.deepEqual(label(d.M.tbPindai()), ['Baca']);
});
test('keadaan terlarang: adegan, tidur / duduk, Tata Kamar, kartu / panel, layar 2D, belum masuk, ditambat kerja', () => {
  const { G, M } = dunia({ realm: 'room-10' });
  assert.equal(M.tbBoleh(), true);
  for (const k of ['card-open', 'upg-bioskop', 'tata-aktif', 'luna-aktif', 'absen-open']) { G.bodyKelas.add(k); assert.equal(M.tbBoleh(), false, k); G.bodyKelas.delete(k); }
  G.terbuka = true; assert.equal(M.tbBoleh(), false, 'panel terbuka'); G.terbuka = false;
  G.roomPose = 'sleep'; assert.equal(M.tbBoleh(), false); G.roomPose = 'sit'; assert.equal(M.tbBoleh(), false); G.roomPose = null; assert.equal(M.tbBoleh(), true);
  const pemilih = BLOK.match(/document\.querySelector\('([^']+)'\)\) return false;/)[1].split(',');
  for (const s of ['#roomCard.open', '#dompetPanel.open', '#kerjaPanel.open', '#rupaPanel.open', '#usulPanel.open', '#upgPanel.open', '#warnaPanel.open', '#pgtPanel.open', '#absenOverlay.open', '#profilOverlay.open', '#ktaOverlay.open', '#pinOverlay.open', '#entryOverlay.open', '#misiOverlay.open', '#sendalOverlay.open', '#masukMenu.open', '#menuDrop.open', '#emoteMenu.open', '#kkLayar.buka']) assert.ok(pemilih.includes(s), s);
  const b = antara(BLOK, 'function tbBoleh() {', '\n}');
  for (const s of ['ARK.aktif', 'KK.aktif', 'LUNA.aktif', 'roomPose', 'kerjaJangkar', 'kotaMuat', 'MS.mandi', 'MS.jalan', 'MS.aksi', 'KL.main', 'CT.main', 'CT.jalan', 'UPG.anim', 'TD.main', 'TK.aktif', 'KMD.sesi', 'KMD.ktx', '!entered']) assert.ok(b.includes(s), s);
});
test('segar: keadaan terlarang menyembunyikan tombol; label berubah mengikuti keadaan benda', () => {
  const { G, M } = dunia({ realm: 'dapur' });
  G.benda({ interact: 'stove' }, [0, 0, 0, 0.6, 0.9, 0.6]); G.di(-0.5, 0.3);
  M.tbSegar(); assert.ok(M.TB.el.classList.contains('tampil')); assert.match(M.TB.el.innerHTML, /Nyalakan/); assert.match(M.TB.el.innerHTML, /data-tb="0"/);
  G.dapurStoveOn = true; M.tbSegar(); assert.match(M.TB.el.innerHTML, /Matikan/);
  G.bodyKelas.add('card-open'); M.tbSegar(); assert.ok(!M.TB.el.classList.contains('tampil')); assert.equal(M.TB.kini, null);
  G.bodyKelas.delete('card-open'); M.tbSegar(); assert.ok(M.TB.el.classList.contains('tampil'));
  G.di(-4, 0.3); M.tbSegar(); assert.ok(!M.TB.el.classList.contains('tampil'));
});

test('pindai: benda kecil di dalam jangkauan benda besar diutamakan (kentongan di pos ronda, Oyen di depan kedai), sisi jauhnya tetap milik benda besar', () => {
  const { G, M } = dunia({ realm: 'jalan' });
  G.benda({ interact: 'posronda' }, [0, 0, 0, 3, 2.5, 2]); G.benda({ interact: 'kentongan' }, [3.05, 0.8, 0.2, 3.25, 1.6, 0.4]);
  G.di(3.4, -0.4); assert.equal(M.tbPindai().k, 'i:kentongan:', 'pos ronda 0,4 m lebih dekat, kentongan tetap menang');
  G.di(0.5, -0.5); assert.equal(M.tbPindai().k, 'i:posronda:', 'jauh dari kentongan: pos ronda');
  assert.ok(M.tbAturan({ interact: 'kentongan' }).kecil && M.tbAturan({ interact: 'kucing' }).kecil && !M.tbAturan({ interact: 'warung' }).kecil);
});

/* ---------- putaran 2 ---------- */
test('putaran 2: di depan pintu bilik kamar mandi bersama selalu tombol bilik itu, walau wastafel lebih dekat; Cuci tangan hanya dari depan wastafel', () => {
  const { G, M } = dunia({ realm: 'dapur' });
  /* bilik: bidang ketuk di muka pintu (z -1,0); wastafel 0 dan 1 di dinding timur */
  for (let n = 0; n < 4; n++) G.benda({ interact: 'kmdBilik', bilik: n }, [4.5 + 3.3 + [-2.25, -0.75, 0.75, 2.25][n] - 0.7, 0.25, -1.05, 4.5 + 3.3 + [-2.25, -0.75, 0.75, 2.25][n] + 0.7, 2.45, -0.95]);
  G.benda({ interact: 'ctWastafel', w: 0 }, [10.49, 0.2, -0.5, 11.11, 1.9, 0.5]); G.benda({ interact: 'ctWastafel', w: 1 }, [10.49, 0.2, 0.7, 11.11, 1.9, 1.7]);
  const di = (x, z) => { G.di(x, z); M.TB.kini = null; return label(M.tbPindai()); };
  /* depan bilik kloset paling timur (C = 10,05): wastafel 0 lebih dekat, tetapi tombolnya tetap bilik */
  assert.deepEqual(di(10.05, -0.5), ['Kloset']); assert.deepEqual(di(10.6, -0.3), ['Kloset']); assert.deepEqual(di(9.5, -0.9), ['Kloset']);
  assert.equal(M.tbPindai().ud.bilik, 3);
  assert.deepEqual(di(8.55, -0.6), ['Kloset']); assert.equal(M.tbPindai().ud.bilik, 2);
  assert.deepEqual(di(7.05, -0.6), ['Mandi']); assert.equal(M.tbPindai().ud.bilik, 1); assert.deepEqual(di(5.55, -0.4), ['Mandi']); assert.equal(M.tbPindai().ud.bilik, 0);
  /* depan wastafel: Cuci tangan */
  assert.deepEqual(di(10.4, 0.05), ['Cuci tangan']); assert.equal(M.tbPindai().ud.w, 0); assert.deepEqual(di(10.4, 1.25), ['Cuci tangan']); assert.equal(M.tbPindai().ud.w, 1);
  /* jauh dari wastafel (tengah lorong barat): tidak ada Cuci tangan */
  assert.equal(di(6.0, 1.0), null); assert.notDeepEqual(di(9.0, 0.3), ['Cuci tangan']);
  /* zona murni */
  assert.equal(M.tbZonaBilik(10.05, -0.5, -1), 3); assert.equal(M.tbZonaBilik(10.05, 0.0, -1), -1); assert.equal(M.tbZonaBilik(10.05, -0.05, 3), 3, 'lekat: tidak kedip di tepi zona');
  assert.equal(M.tbZonaBilik(9.3, -0.5, -1), 2, 'tepat di batas dua bilik: salah satu'); assert.equal(M.tbZonaBilik(9.2, -0.5, 3), 3, 'lekat menang di batas');
  assert.equal(M.tbDepanWastafel(0, 10.4, 0.05), true); assert.equal(M.tbDepanWastafel(0, 9.0, 0.05), false); assert.equal(M.tbDepanWastafel(1, 10.4, 0.05), false); assert.equal(M.tbDepanWastafel(1, 10.4, 1.9), true);
  /* histeresis lama tidak menahan wastafel saat tokoh masuk zona pintu */
  G.di(10.4, 0.05); M.TB.kini = null; M.TB.kini = M.tbPindai(); assert.equal(M.TB.kini.k, 'i:ctWastafel:0'); G.di(10.3, -0.3); assert.equal(M.tbPindai().k, 'i:kmdBilik:3');
});
test('putaran 2: permata — ukuran tetap di layar, uji tumpang badan tokoh + HUD + tepi layar tiap bingkai, satu mesh pejal', () => {
  assert.match(BLOK, /TB_PX_MIN = 11, TB_PX_MAKS = 14, TB_PX_RASIO = 0\.035/);
  assert.match(BLOK, /if \(!tbTandaLetak\(t\)\) \{ if \(t\.visible\) t\.visible = false; continue; \}/);
  assert.match(BLOK, /var TB_BENTUK = \{ kecil: 0\.8, lebar: 0\.5, kanvas: 28, garis: 12\.35, periode: 1\.8/); assert.match(BLOK, /TB_BENTUK\.gerak\(t, s\)/); assert.ok(!BLOK.includes('OctahedronGeometry'), 'permata diganti titik + cincin');
  assert.ok(!BLOK.includes('ay + 1.85'), 'tidak lagi dinaikkan ke atas kepala');
  const { M } = dunia(); M.TB.hud.length = 0; M.TB.bd[0] = 150; M.TB.bd[1] = 300; M.TB.bd[2] = 210; M.TB.bd[3] = 520;
  assert.equal(M.tbBebas(180, 400, 7, 9, 2, true), false, 'di badan'); assert.equal(M.tbBebas(214, 400, 7, 9, 2, true), false, 'menyentuh tepi badan');
  assert.equal(M.tbBebas(240, 400, 7, 9, 2, true), true); assert.equal(M.tbBebas(180, 400, 7, 9, 2, false), true, 'kotak badan tak terhitung');
  assert.equal(M.tbBebas(5, 400, 7, 9, 2, true), false, 'tepi layar'); assert.equal(M.tbBebas(300, 795, 7, 9, 2, true), false);
  M.TB.hud.push([10, 10, 350, 200]); assert.equal(M.tbBebas(300, 190, 7, 9, 2, true), false, 'HUD atas'); assert.equal(M.tbBebas(300, 215, 7, 9, 2, true), true);
});

test('putaran 3: label pendek (maks 12 huruf, satu baris), ikon garis buatan sendiri untuk semua aksi, pil Mandi lama dicabut', () => {
  const lab = new Set(); let m; const re = /(?:\bt: |\? |: |\[)'([A-Z][^']{1,30})'/g;
  const at = antara(BLOK, 'var TB_KOTA', 'function tbZonaBilik'); while ((m = re.exec(at))) lab.add(m[1]);
  assert.ok(lab.size >= 30, 'label terkumpul ' + lab.size);
  for (const t of lab) assert.ok(t.replace(/ $/, '').length <= 12, 'label kepanjangan: ' + t);
  for (const t of ['Ngopi', 'Jajan', 'Masuk', 'Keluar', 'Ke jalan', 'Duduk', 'Lihat usul', 'Nyalakan', 'Kloset', 'Sapa', 'Elus']) assert.ok(lab.has(t), t);
  const ik = antara(BLOK, 'var TB_IK = {', 'function tbIkon'); const ada = new Set((ik.match(/^  (\w+): '</gm) || []).map((q) => q.trim().split(':')[0]));
  const pakai = new Set(); const r2 = /ik: '(\w+)'|\['[^']+', '(\w+)'/g; while ((m = r2.exec(at))) pakai.add(m[1] || m[2]);
  for (const n of pakai) assert.ok(ada.has(n), 'ikon belum digambar: ' + n);
  for (const n of ada) assert.ok(pakai.has(n), 'ikon tak terpakai: ' + n);
  assert.ok(!/fill=|stroke-width=/.test(ik), 'ikon mengikuti gaya garis bersama');
  assert.match(BLOK, /tbIkon\(D\[i\]\.ik\)/); assert.ok(!/iconSvg/.test(BLOK));
  assert.match(HTML, /#topbtns #msMandiBtn \{ display: none !important; \}/);
});

/* ---------- putaran 3b ---------- */
test('putaran 3b: satu benda = satu penanda — mesh berkunci sama yang berdekatan digabung (sofa), yang berjauhan tidak (dua alas, dua palang); titik penanda tetap di tengah benda', () => {
  const { G, M } = dunia({ realm: 'living' });
  /* sofa: alas + 3 bantal dudukan (satu kunci) */
  G.benda({ card: 'living', interact: 'duduk', kursi: 'sofa' }, [-1.5, 0.1, 0.55, 1.5, 0.3, 1.45]);
  for (const x of [-0.87, 0, 0.87]) G.benda({ card: 'living', interact: 'duduk', kursi: 'sofa' }, [x - 0.42, 0.3, 0.55, x + 0.42, 0.47, 1.21]);
  G.benda({ card: 'living', interact: 'duduk', kursi: 'bantal1' }, [-2.12, 0, -3.52, -1.28, 0.18, -2.68]); G.benda({ card: 'living', interact: 'duduk', kursi: 'bantal2' }, [1.28, 0, -3.52, 2.12, 0.18, -2.68]);
  const titik = new Set(), gid = new Set();
  for (let x = -1.6; x <= 1.6; x += 0.2) { G.di(x, 0.1); M.TB.kini = null; const c = M.tbPindai(); assert.equal(c.k, 'i:duduk:sofa'); titik.add(c.kotak.join()); gid.add(c.gid); }
  assert.equal(titik.size, 1, 'mondar-mandir di depan sofa: kotak penanda selalu sama'); assert.equal(gid.size, 1);
  assert.deepEqual([...titik][0].split(',').map(Number), [-1.5, 0.1, 0.55, 1.5, 0.47, 1.45]);
  const t2 = new Set();
  for (let x = -2.6; x <= -0.9; x += 0.1) { G.di(x, -2.3); M.TB.kini = null; const c = M.tbPindai(); assert.equal(c.k, 'i:duduk:bantal1'); t2.add(c.kotak.join()); }
  assert.equal(t2.size, 1, 'alas kiri: satu kotak penanda');
  G.di(1.7, -2.3); M.TB.kini = null; const kn = M.tbPindai(); assert.equal(kn.k, 'i:duduk:bantal2'); assert.deepEqual(kn.kotak, [1.28, 0, -3.52, 2.12, 0.18, -2.68], 'alas kanan: kotak sendiri');
  const d = dunia({ realm: 'jalan' }); d.G.benda({ interact: 'palang' }, [-40, 0, 0, -39.6, 1.5, 6]); d.G.benda({ interact: 'palang' }, [40, 0, 0, 40.4, 1.5, 6]);
  d.G.di(-38.5, 3); const a = d.M.tbPindai(); d.G.di(38.5, 3); d.M.TB.kini = null; const b = d.M.tbPindai(); assert.notEqual(a.gid, b.gid); assert.equal(a.kotak[3], -39.6); assert.equal(b.kotak[0], 40);
  assert.ok(!/TB_GESER/.test(BLOK.replace(/\/\*[\s\S]*?\*\//g, '')), 'tempat geser menyamping dicabut');
  assert.match(BLOK, /U\.bx = \(K\[0\] \+ K\[3\]\) \/ 2; U\.bz = \(K\[2\] \+ K\[5\]\) \/ 2;/);
  /* di antara dua alas: yang terdekat dapat tombol, alas satunya ikut diberi penanda kecil (tiap alas satu tanda) */
  G.di(0.1, -2.6); M.TB.kini = null; const tg = M.tbPindai(); assert.equal(tg.k, 'i:duduk:bantal2'); assert.deepEqual(tg.lain.map((q) => q.k), ['i:duduk:bantal1']);
  G.di(-1.7, -2.3); M.TB.kini = null; assert.deepEqual(M.tbPindai().lain, [], 'jauh dari alas kanan: hanya satu penanda');
});
test('putaran 3b: meja Ruang santai = Baca + Ngopi dari sisi mana pun dan tidak kalah dari sofa; benda kecil (tapak <= 0,9 m) otomatis diutamakan', () => {
  const { G, M } = dunia({ realm: 'room-10' });
  G.benda({ ms: 'sofa' }, [-9.2, 0.05, -1.0, -7.4, 0.95, -0.1]); G.benda({ ms: 'baca' }, [-8.2, 0.39, 0.9, -7.9, 0.55, 1.2]); G.benda({ ms: 'ngopi' }, [-7.87, 0.38, 0.78, -7.67, 0.56, 0.98]);
  for (const p of [[-8.0, 0.2], [-8.9, 1.0], [-7.0, 1.0], [-8.0, 1.9], [-7.2, 0.3], [-8.8, 1.7]]) { G.di(p[0], p[1]); M.TB.kini = null; const c = M.tbPindai(); assert.deepEqual(label(c), ['Baca', 'Ngopi'], 'dari ' + p); assert.equal(c.k, 'ms:meja'); }
  G.di(-8.3, -1.4); M.TB.kini = null; assert.deepEqual(label(M.tbPindai()), ['Duduk'], 'di balik sofa (jauh dari meja): sofa');
  assert.match(BLOK, /t: 'Baca', ik: 'baca', f: function \(\) \{ ketukUd\(\{ ms: 'baca' \}\); \}/); assert.match(BLOK, /t: 'Ngopi', ik: 'ngopi', f: function \(\) \{ ketukUd\(\{ ms: 'ngopi' \}\); \}/);
  const d = dunia({ realm: 'room-10' }); d.G.benda({ interact: 'bed' }, [-4, 0, -3.4, -2.6, 0.6, -1.2]); d.G.benda({ interact: 'lamp' }, [-2.5, 0.5, -3.4, -2.2, 1.0, -3.1]);
  d.G.di(-2.0, -2.6); assert.equal(d.M.tbPindai().k, 'i:lamp:', 'lampu nakas (kecil) menang walau kasur 0,1 m lebih dekat');
  d.G.di(-2.3, -1.3); d.M.TB.kini = null; assert.equal(d.M.tbPindai().k, 'i:bed:', 'di sisi kasur jauh dari lampu: kasur');
});
