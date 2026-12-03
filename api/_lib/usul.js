'use strict';
/* Papan Usul (3 Des 2026): penghuni menulis usul "Ibu bangun apa berikutnya" dan saling mendukung dari dalam game.
   Aturan: hanya penghuni (bukan tamu) yang menulis/mendukung; tamu hanya membaca. Satu usul aktif per kamar per putaran,
   4..80 karakter, tanpa HTML/tautan/nomor telepon/kata kasar dasar; satu dukungan per kamar per usul, tidak bisa mendukung
   usul sendiri, dukungan bisa dicabut. SERVER yang menentukan semuanya (teks dibersihkan + dinilai di sini, lalu dijaga lagi
   di fungsi SQL); klien memakai blok yang sama hanya untuk memberi tahu lebih awal.
   Blok di antara penanda disalin VERBATIM ke index.html (tes memeriksa kesamaannya). */
/* ==== USUL-START ==== */
var USUL_MIN = 4, USUL_MAKS = 80;
var USUL_KASAR_POTONG = ['kontol', 'memek', 'ngentot', 'ngewe', 'bangsat', 'bajingan', 'jancok', 'jancuk', 'goblok', 'tolol', 'lonte', 'pepek', 'pantek', 'peler', 'bokep']; /* dicari di mana pun dalam teks rapat */
var USUL_KASAR_KATA = ['asu', 'puki', 'perek', 'tai', 'jembut', 'titit', 'toket', 'ngocok', 'coli']; /* hanya sebagai kata utuh ("masuk", "pantai" tetap boleh) */
function usulRapat(s) { /* huruf kecil, angka/simbol pengganti huruf dibalikkan, huruf berulang dirapatkan -> untuk saringan kata kasar */
  return String(s).toLowerCase().replace(/0/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/[4@]/g, 'a').replace(/[5$]/g, 's').replace(/7/g, 't')
    .replace(/(.)\1+/g, '$1');
}
function usulKasar(teks) {
  var r = usulRapat(teks), kata = r.split(/[^a-z]+/), lekat = r.replace(/[^a-z]/g, ''), i;
  for (i = 0; i < USUL_KASAR_POTONG.length; i++) if (lekat.indexOf(usulRapat(USUL_KASAR_POTONG[i])) >= 0) return true;
  for (i = 0; i < USUL_KASAR_KATA.length; i++) if (kata.indexOf(usulRapat(USUL_KASAR_KATA[i])) >= 0) return true;
  return false;
}
/* teks mentah -> { ok: true, teks } | { ok: false, kode, pesan }. Teks yang lolos: satu baris, spasi dirapikan, tanpa karakter kendali. */
function usulBersih(mentah) {
  if (typeof mentah !== 'string') return { ok: false, kode: 'format', pesan: 'Tulis usulnya dulu ya.' };
  var t = mentah.normalize ? mentah.normalize('NFKC') : mentah;
  t = t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  var n = Array.from(t).length;
  if (n < USUL_MIN) return { ok: false, kode: 'pendek', pesan: 'Usulnya kependekan — minimal ' + USUL_MIN + ' huruf.' };
  if (n > USUL_MAKS) return { ok: false, kode: 'panjang', pesan: 'Usulnya kepanjangan — maksimal ' + USUL_MAKS + ' huruf.' };
  if (/[<>]|&#|&[a-z]+;/i.test(t)) return { ok: false, kode: 'kode', pesan: 'Usul tidak boleh berisi tanda < > atau kode.' };
  if (/https?:|www\.|:\/\/|\b[a-z0-9-]{2,}\.(com|net|org|id|xyz|io|co|me|ly|gg|tv|app|site|shop|link|online|store|info|biz)\b|\b(wa|t)\.me\b/i.test(t)) return { ok: false, kode: 'tautan', pesan: 'Usul tidak boleh berisi tautan.' };
  if (/(\d[\s.\-]?){8,}/.test(t)) return { ok: false, kode: 'nomor', pesan: 'Usul tidak boleh berisi nomor telepon.' };
  if (!/[a-z]/i.test(t)) return { ok: false, kode: 'format', pesan: 'Tulis usulnya pakai kata-kata ya.' };
  if (usulKasar(t)) return { ok: false, kode: 'kasar', pesan: 'Bahasanya dijaga ya, Nak. Coba tulis ulang.' };
  return { ok: true, teks: t };
}
/* ==== USUL-END ==== */
module.exports = { USUL_MIN, USUL_MAKS, usulRapat, usulKasar, usulBersih };
