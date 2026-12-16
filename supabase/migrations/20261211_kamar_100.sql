-- Kamar 100 (perluasan Gedung I & J, 11 Des 2026): 20 kamar baru
-- K81-K90 (Gedung I) + K91-K100 (Gedung J). Kapasitas 80 -> 100.
-- ATURAN KAPASITAS 24 Nov (bug kerja E/F): SEMUA tempat angka batas lama (80) ikut naik. Daftar di bawah diambil dari
-- produksi 11 Des 2026 (pg_constraint + pg_get_functiondef SEMUA fungsi public kosan_*), bukan dari ingatan:
--   (1) 17 CHECK kamar 1..80 -> 1..100: kosan_absen, kosan_akun, kosan_barang, kosan_dompet, kosan_foto_profil, kosan_kamar_gaya, kosan_kamar_tata, kosan_kamar_upgrade, kosan_mutasi, kosan_pekerjaan, kosan_residents, kosan_sesi, kosan_sewa, kosan_shift, kosan_skor, kosan_usul, kosan_usul_suara;
--   (2) 10 fungsi yang menolak p_room > 80 (definisi = pg_get_functiondef produksi 11 Des, hanya angka batas yang diganti):
--       kosan_absen, kosan_gaya_simpan, kosan_skor_kirim, kosan_tata_simpan, kosan_tata_simpan2, kosan_upgrade_beli, kosan_usul_baca, kosan_usul_dukung, kosan_usul_tarik, kosan_usul_tulis;
--       + kosan_usul_baca: "limit 80" -> "limit 100" (satu usul aktif per kamar per putaran, jadi 80 itu = jumlah kamar);
--   (2b) kosan_gerbang_ambil: pola '^pin:[0-9]{1,2}$' -> '{1,3}'. Tanpa ini kamar 100 (3 digit) TIDAK PERNAH dibersihkan
--        hitungan salah-PIN lamanya saat gerbang sepi (batas tersembunyi; kamar 1-99 tidak terpengaruh);
--   (3) bendera gedung_ij_open = false: pendaftaran I/J DITOLAK ('gedung belum dibuka') sampai dibuka;
--   (4) fungsi daftar BARU kosan_register_ij (salinan kosan_register_gh produksi 11 Des).
-- TIDAK disentuh: kosan_register, kosan_register_cd, kosan_register_ef, kosan_register_gh, data penghuni K1-K80,
--   bendera gedung lain. kosan_perangkat_log.room memang tanpa CHECK. Panjang keterangan 80 / teks usul 80 BUKAN batas kamar.
--
-- KUNCI (kode daftar): LOTUS100, kode final keputusan pemilik 16 Des 2026 (satu kode: Gedung I dulu, penuh -> J).
--   Harus sama dengan KUNCI_IJ di api/_lib/app.js.
--   Kunci ini ADA di source server saja; gerbangnya tetap bendera gedung_ij_open di sini.
-- Membuka nanti (tanpa deploy): update kosan_config set value = true where key = 'gedung_ij_open';
-- Menutup lagi:                 update kosan_config set value = false where key = 'gedung_ij_open';
-- Idempoten: aman dijalankan ulang. Satu transaksi. Jalankan SEBELUM deploy klien/server yang mengenal kamar 81-100.
-- Catatan kunci tabel: ALTER TABLE ... CHECK mengunci tiap tabel sebentar (tabel kecil; validasi memindai semua baris).

begin;

-- ---------- 1. CHECK kamar: 1..80 -> 1..100 (17 tabel) ----------
-- Buang CHECK kamar apa pun namanya (dicari lewat definisi), lalu pasang yang baru bernama baku.
do $$
declare c record; t text; v_sisa text;
  tabel text[] := array['kosan_absen', 'kosan_akun', 'kosan_barang', 'kosan_dompet', 'kosan_foto_profil', 'kosan_kamar_gaya', 'kosan_kamar_tata', 'kosan_kamar_upgrade', 'kosan_mutasi', 'kosan_pekerjaan', 'kosan_residents', 'kosan_sesi', 'kosan_sewa', 'kosan_shift', 'kosan_skor', 'kosan_usul', 'kosan_usul_suara'];
begin
  for c in
    select r.relname as tabel, k.conname as nama
      from pg_constraint k join pg_class r on r.oid = k.conrelid join pg_namespace s on s.oid = r.relnamespace
     where s.nspname = 'public' and r.relname = any(tabel) and k.contype = 'c'
       and pg_get_constraintdef(k.oid) ~ '\mroom\M' and pg_get_constraintdef(k.oid) ~ '\m(40|60|80|100)\M'
  loop
    execute format('alter table public.%I drop constraint %I', c.tabel, c.nama);
  end loop;
  foreach t in array tabel loop
    execute format('alter table public.%I add constraint %I check (room >= 1 and room <= 100)', t, t || '_room_check');
  end loop;
  -- PENGAMAN (pelajaran 24 Nov): kalau ada tabel public LAIN yang masih punya CHECK kamar dengan batas berbeda
  -- (mis. tabel fitur baru yang dibuat sesudah daftar ini disusun), migrasi GAGAL di sini — jangan lolos diam-diam.
  select string_agg(r.relname || '.' || k.conname, ', ') into v_sisa
    from pg_constraint k join pg_class r on r.oid = k.conrelid join pg_namespace s on s.oid = r.relnamespace
   where s.nspname = 'public' and k.contype = 'c' and pg_get_constraintdef(k.oid) ~ '\mroom\M'
     and pg_get_constraintdef(k.oid) <> 'CHECK (((room >= 1) AND (room <= 100)))';
  if v_sisa is not null then raise exception 'masih ada CHECK kamar di luar daftar: %', v_sisa; end if;
end $$;

-- ---------- 2. fungsi yang menolak p_room > 80 -> 100 ----------
CREATE OR REPLACE FUNCTION public.kosan_absen(p_room integer, p_nama text, p_tanggal date, p_hadiah integer[], p_barang text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t date; v_b int; v_hari int := 1; v_total int := 1; v_jumlah int; v_saldo bigint; v_baru boolean := false; v_n int;
  v_kini date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  -- tanggal dari server harus cocok dengan jam database (toleransi 1 hari untuk selisih jam di tengah malam)
  if p_tanggal is null or p_tanggal < v_kini - 1 or p_tanggal > v_kini + 1 then raise exception 'tanggal tidak valid'; end if;
  if p_hadiah is null or array_length(p_hadiah, 1) is distinct from 7 then raise exception 'hadiah tidak valid'; end if;
  if exists (select 1 from unnest(p_hadiah) h where h is null or h < 1 or h > 5000) then raise exception 'hadiah tidak valid'; end if;
  if p_barang is null or p_barang !~ '^[a-z0-9_]{2,30}$' then raise exception 'barang tidak valid'; end if;
  -- hanya penghuni terdaftar di kamar itu (server sudah memeriksa sesi; ini sabuk pengaman)
  if not exists (select 1 from public.kosan_residents r where r.room = p_room) then raise exception 'kamar tidak valid'; end if;

  insert into public.kosan_absen (room, nama_norm, terakhir, beruntun, total) values (p_room, p_nama, p_tanggal, 1, 1)
  on conflict (room, nama_norm) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    -- baris dikunci: dua permintaan bersamaan antre di sini, yang kedua melihat terakhir = hari ini -> sudah_absen
    select a.terakhir, a.beruntun, a.total into v_t, v_b, v_total from public.kosan_absen a
     where a.room = p_room and a.nama_norm = p_nama for update;
    if v_t >= p_tanggal then raise exception 'sudah_absen'; end if;
    if v_t = p_tanggal - 1 and v_b < 7 then v_hari := v_b + 1; else v_hari := 1; end if;
    v_total := v_total + 1;
    update public.kosan_absen set terakhir = p_tanggal, beruntun = v_hari, total = v_total, diperbarui = now()
     where room = p_room and nama_norm = p_nama;
  end if;

  v_jumlah := p_hadiah[v_hari];
  insert into public.kosan_dompet as d (room, nama_norm, saldo) values (p_room, p_nama, v_jumlah)
  on conflict (room, nama_norm) do update set saldo = d.saldo + excluded.saldo, diperbarui = now()
  returning d.saldo into v_saldo;
  insert into public.kosan_mutasi (room, nama_norm, jumlah, jenis, keterangan, saldo_sesudah)
  values (p_room, p_nama, v_jumlah, 'absen', 'Uang jajan absen hari ke-' || v_hari, v_saldo);
  if v_hari = 7 then
    insert into public.kosan_barang (room, nama_norm, barang) values (p_room, p_nama, p_barang)
    on conflict (room, nama_norm, barang) do nothing;
    get diagnostics v_n = row_count;
    v_baru := v_n > 0;
  end if;
  return jsonb_build_object('hari', v_hari, 'jumlah', v_jumlah, 'saldo', v_saldo, 'barang_baru', v_baru, 'total', v_total);
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_gaya_simpan(p_room integer, p_nama text, p_dinding text, p_lantai text, p_selimut text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_dinding is null or p_dinding !~ '^d[0-9]{1,2}$' or p_lantai is null or p_lantai !~ '^l[0-9]{1,2}$'
     or p_selimut is null or p_selimut !~ '^s[0-9]{1,2}$' then raise exception 'pilihan tidak valid'; end if;
  insert into public.kosan_kamar_gaya (room, nama_norm, dinding, lantai, selimut)
  values (p_room, p_nama, p_dinding, p_lantai, p_selimut)
  on conflict (room, nama_norm) do update
     set dinding = excluded.dinding, lantai = excluded.lantai, selimut = excluded.selimut, diperbarui = now();
  return jsonb_build_object('dinding', p_dinding, 'lantai', p_lantai, 'selimut', p_selimut);
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_skor_kirim(p_room integer, p_nama text, p_game text, p_minggu date, p_skor integer, p_hadiah text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lama int;
  v_terbaik int;
  v_hadiah boolean := false;
  v_n int;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_game is null or p_game not in ('capit', 'balap', 'dansa') then raise exception 'game tidak valid'; end if;
  if p_skor is null or p_skor < 0 or p_skor > 100000 then raise exception 'skor tidak valid'; end if;
  if p_hadiah is not null and p_hadiah !~ '^[a-z0-9_]{2,30}$' then raise exception 'hadiah tidak valid'; end if;
  select s.skor into v_lama from public.kosan_skor s
   where s.room = p_room and s.nama_norm = p_nama and s.game = p_game and s.minggu = p_minggu for update;
  insert into public.kosan_skor (room, nama_norm, game, minggu, skor) values (p_room, p_nama, p_game, p_minggu, p_skor)
  on conflict (room, nama_norm, game, minggu) do update
     set main = public.kosan_skor.main + 1,
         diperbarui = case when excluded.skor > public.kosan_skor.skor then now() else public.kosan_skor.diperbarui end,
         skor = greatest(public.kosan_skor.skor, excluded.skor)
  returning skor into v_terbaik;
  if p_hadiah is not null then
    insert into public.kosan_barang (room, nama_norm, barang) values (p_room, p_nama, p_hadiah) on conflict do nothing;
    get diagnostics v_n = row_count;
    v_hadiah := v_n > 0;
  end if;
  return jsonb_build_object('terbaik', v_terbaik, 'rekor', v_lama is null or p_skor > v_lama, 'hadiah_baru', v_hadiah);
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_tata_simpan(p_room integer, p_nama text, p_tata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_tata is null or jsonb_typeof(p_tata) = 'null' then
    delete from public.kosan_kamar_tata where room = p_room and nama_norm = p_nama;
    return null;
  end if;
  if not public.kosan_tata_sah(p_tata) then raise exception 'tata tidak valid'; end if;
  insert into public.kosan_kamar_tata (room, nama_norm, tata, tingkat)
  values (p_room, p_nama, p_tata, 0)
  on conflict (room, nama_norm) do update set tata = excluded.tata, tingkat = 0, diperbarui = now();
  return p_tata;
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_tata_simpan2(p_room integer, p_nama text, p_tata jsonb, p_tingkat integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_kini int;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_tingkat is null or p_tingkat < 0 or p_tingkat > 3 then raise exception 'tingkat tidak valid'; end if;
  select coalesce((select u.tingkat from public.kosan_kamar_upgrade u where u.room = p_room and u.nama_norm = p_nama), 0) into v_kini;
  if v_kini <> p_tingkat then raise exception 'tingkat_beda'; end if;
  if p_tata is null or jsonb_typeof(p_tata) = 'null' then
    delete from public.kosan_kamar_tata where room = p_room and nama_norm = p_nama;
    return null;
  end if;
  if not public.kosan_tata_sah(p_tata) then raise exception 'tata tidak valid'; end if;
  insert into public.kosan_kamar_tata (room, nama_norm, tata, tingkat)
  values (p_room, p_nama, p_tata, p_tingkat)
  on conflict (room, nama_norm) do update set tata = excluded.tata, tingkat = excluded.tingkat, diperbarui = now();
  return p_tata;
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_upgrade_beli(p_room integer, p_nama text, p_tingkat integer, p_harga integer, p_keterangan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_kini int; v_harga int; v_saldo bigint; v_buka boolean;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_tingkat is null or p_tingkat < 1 or p_tingkat > 3 then raise exception 'tingkat tidak valid'; end if;
  if p_harga is null or p_harga < 1000 or p_harga > 1000000 then raise exception 'harga tidak valid'; end if;
  select c.value into v_buka from public.kosan_config c where c.key = 'upgrade_kamar';
  if not coalesce(v_buka, false) then raise exception 'upgrade_tutup'; end if;
  -- kunci: semua pembelian upgrade penghuni ini antre di baris dompetnya (belum punya dompet = belum pernah kerja = saldo 0)
  perform 1 from public.kosan_dompet d where d.room = p_room and d.nama_norm = p_nama for update;
  if not found then raise exception 'saldo_kurang'; end if;
  select coalesce((select u.tingkat from public.kosan_kamar_upgrade u where u.room = p_room and u.nama_norm = p_nama), 0) into v_kini;
  if p_tingkat <= v_kini then raise exception 'upgrade_sudah'; end if;
  if p_tingkat <> v_kini + 1 then raise exception 'upgrade_urut'; end if;
  v_harga := (public.kosan_upgrade_harga())[p_tingkat + 1];
  if p_harga <> v_harga then raise exception 'upgrade_harga'; end if;
  update public.kosan_dompet set saldo = saldo - v_harga, diperbarui = now()
   where room = p_room and nama_norm = p_nama and saldo >= v_harga
  returning saldo into v_saldo;
  if not found then raise exception 'saldo_kurang'; end if;
  insert into public.kosan_kamar_upgrade (room, nama_norm, tingkat, dibayar) values (p_room, p_nama, p_tingkat, v_harga)
  on conflict (room, nama_norm) do update set tingkat = excluded.tingkat, dibayar = public.kosan_kamar_upgrade.dibayar + excluded.dibayar, diperbarui = now();
  insert into public.kosan_mutasi (room, nama_norm, jumlah, jenis, keterangan, saldo_sesudah)
  values (p_room, p_nama, -v_harga, 'beli', left(coalesce(p_keterangan, 'Upgrade kamar'), 80), v_saldo);
  return jsonb_build_object('saldo', v_saldo, 'tingkat', p_tingkat, 'harga', v_harga);
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_usul_baca(p_room integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_putaran int;
  v_buka boolean;
begin
  if p_room is not null and (p_room < 1 or p_room > 100) then raise exception 'kamar tidak valid'; end if;
  select c.angka, c.value into v_putaran, v_buka from public.kosan_config c where c.key = 'usul_putaran';
  v_putaran := coalesce(v_putaran, 1); v_buka := coalesce(v_buka, false);
  return jsonb_build_object(
    'putaran', v_putaran, 'buka', v_buka,
    'usul', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'teks', x.teks, 'nama', x.nama_norm, 'room', x.room, 'suara', x.suara,
                                                         'aku', x.aku, 'milikku', coalesce(x.room = p_room, false)) order by x.suara desc, x.dibuat asc, x.id asc), '[]'::jsonb)
               from (select u.id, u.teks, u.nama_norm, u.room, u.dibuat,
                            (select count(*) from public.kosan_usul_suara s where s.usul_id = u.id)::int as suara,
                            (p_room is not null and exists (select 1 from public.kosan_usul_suara s where s.usul_id = u.id and s.room = p_room)) as aku
                       from public.kosan_usul u where u.putaran = v_putaran and u.status = 'aktif'
                      order by 6 desc, u.dibuat asc, u.id asc limit 100) x));
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_usul_dukung(p_room integer, p_nama text, p_usul bigint, p_dukung boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_putaran int;
  v_buka boolean;
  v_pemilik int;
  v_suara int;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_usul is null or p_usul < 1 or p_dukung is null then raise exception 'usul tidak valid'; end if;
  select c.angka, c.value into v_putaran, v_buka from public.kosan_config c where c.key = 'usul_putaran' for share;
  if not coalesce(v_buka, false) then raise exception 'usul_tutup'; end if;
  select u.room into v_pemilik from public.kosan_usul u
   where u.id = p_usul and u.putaran = coalesce(v_putaran, 1) and u.status = 'aktif' for share;
  if not found then raise exception 'usul_tidak_ada'; end if;
  if v_pemilik = p_room then raise exception 'usul_sendiri'; end if;
  if p_dukung then
    insert into public.kosan_usul_suara (usul_id, room, nama_norm) values (p_usul, p_room, p_nama) on conflict do nothing;
  else
    delete from public.kosan_usul_suara s where s.usul_id = p_usul and s.room = p_room;
  end if;
  select count(*)::int into v_suara from public.kosan_usul_suara s where s.usul_id = p_usul;
  return jsonb_build_object('id', p_usul, 'suara', v_suara, 'dukung', p_dukung);
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_usul_tarik(p_room integer, p_nama text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_putaran int;
  v_id bigint;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  select coalesce(c.angka, 1) into v_putaran from public.kosan_config c where c.key = 'usul_putaran';
  update public.kosan_usul u set status = 'ditarik', diubah = now()
   where u.putaran = coalesce(v_putaran, 1) and u.room = p_room and u.status = 'aktif' returning u.id into v_id;
  if v_id is null then raise exception 'usul_tidak_ada'; end if;
  return jsonb_build_object('id', v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.kosan_usul_tulis(p_room integer, p_nama text, p_teks text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_putaran int;
  v_buka boolean;
  v_id bigint;
begin
  if p_room is null or p_room < 1 or p_room > 100 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_teks is null or length(p_teks) < 4 or length(p_teks) > 80 or p_teks ~ '[<>[:cntrl:]]' or p_teks <> btrim(p_teks) then raise exception 'teks tidak valid'; end if;
  select c.angka, c.value into v_putaran, v_buka from public.kosan_config c where c.key = 'usul_putaran' for share;
  if not coalesce(v_buka, false) then raise exception 'usul_tutup'; end if;
  v_putaran := coalesce(v_putaran, 1);
  begin
    insert into public.kosan_usul (putaran, room, nama_norm, teks) values (v_putaran, p_room, p_nama, p_teks) returning id into v_id;
  exception when unique_violation then
    raise exception 'usul_sudah_ada';
  end;
  return jsonb_build_object('id', v_id, 'putaran', v_putaran);
end $function$;

-- ---------- 2b. kosan_gerbang_ambil: pola kunci PIN menerima nomor kamar 3 digit ----------
CREATE OR REPLACE FUNCTION public.kosan_gerbang_ambil(p_kunci text, p_maks integer, p_jendela integer, p_kunci_detik integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g public.kosan_gerbang%rowtype; v_baru boolean; v_n int; v_room int;
begin
  insert into public.kosan_gerbang (kunci) values (p_kunci) on conflict (kunci) do nothing;
  get diagnostics v_n = row_count;
  v_baru := v_n = 1;
  select * into g from public.kosan_gerbang where kunci = p_kunci for update;
  if not found then return false; end if; -- baris terhapus di antara 2 perintah: tolak (aman)
  if g.kunci_sampai is not null and g.kunci_sampai > now() then return false; end if;
  if v_baru or g.terakhir < now() - make_interval(secs => p_jendela) then
    -- sepi: mulai dari nol, termasuk hitungan PIN lama kamar ini
    if p_kunci ~ '^pin:[0-9]{1,3}$' then
      v_room := substr(p_kunci, 5)::int;
      delete from public.kosan_login_attempts
        where name in (select r.name from public.kosan_residents r where r.room = v_room); -- kamar kosong = no-op
    end if;
    g.jumlah := 0; g.kunci_sampai := null;
  elsif g.kunci_sampai is not null then
    g.jumlah := 0; g.kunci_sampai := null;
  end if;
  g.jumlah := g.jumlah + 1;
  if g.jumlah > p_maks then g.kunci_sampai := now() + make_interval(secs => p_kunci_detik); end if;
  update public.kosan_gerbang set jumlah = g.jumlah, terakhir = now(), kunci_sampai = g.kunci_sampai where kunci = p_kunci;
  return g.kunci_sampai is null;
end $function$;

-- ---------- 3. bendera gedung_ij_open = false ----------
insert into public.kosan_config (key, value) values ('gedung_ij_open', false)
on conflict (key) do nothing;

-- ---------- 4. kosan_register_ij (salinan kosan_register_gh produksi 11 Des; gerbang gedung_ij_open) ----------
-- LOTUS100 -> kamar kosong terendah di Gedung I (K81-90); I penuh -> Gedung J (K91-100);
-- dua-duanya penuh -> 'kosan penuh'.
CREATE OR REPLACE FUNCTION public.kosan_register_ij(p_name text, p_gender text, p_key text, p_pin_hash text, p_room smallint)
 RETURNS smallint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_name text := lower(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')));
  v_key text := upper(trim(coalesce(p_key, '')));
  v_room smallint;
  v_lo smallint;
  v_hi smallint;
  v_attempt int;
  -- Kode final LOTUS100 (pemilik 16 Des 2026): Gedung I dulu (K81-90), penuh -> J. Sama dengan KUNCI_IJ di app.js.
  c_kunci_i constant text[] := array['LOTUS100'];
  c_kunci_j constant text[] := array[]::text[];
  v_j boolean;
begin
  -- gerbang: I&J tertutup sampai pemilik buka (bendera hilang = tertutup).
  if not coalesce((select value from kosan_config where key = 'gedung_ij_open'), false) then
    raise exception 'gedung belum dibuka';
  end if;
  v_name := trim(ltrim(v_name, '@'));
  if not (v_key = any(c_kunci_i) or v_key = any(c_kunci_j)) then
    raise exception 'kunci salah';
  end if;
  v_j := v_key = any(c_kunci_j) and not v_key = any(c_kunci_i);
  if v_name = '' or length(v_name) > 30 then
    raise exception 'nama tidak valid';
  end if;
  if v_name !~ '^[a-z0-9 _.-]+$' or v_name !~ '[a-z0-9]' then
    raise exception 'username tidak valid';
  end if;
  if p_gender is null or p_gender not in ('Cewek', 'Cowok') then
    raise exception 'gender tidak valid';
  end if;
  if p_pin_hash is null or p_pin_hash !~ '^[0-9a-f]{8}$' then
    raise exception 'pin tidak valid';
  end if;
  if exists (select 1 from kosan_residents r
              where lower(trim(regexp_replace(ltrim(trim(r.name), '@'), '\s+', ' ', 'g'))) = v_name) then
    raise exception 'nama sudah terdaftar';
  end if;
  -- gedung pilihan dulu (kunci J -> J, selain itu I); penuh -> gedung satunya.
  if v_j then v_lo := 91; v_hi := 100; else v_lo := 81; v_hi := 90; end if;
  if p_room between v_lo and v_hi and not exists (select 1 from kosan_residents where room = p_room) then
    v_room := p_room;
  else
    select r into v_room from generate_series(v_lo::int, v_hi::int) as r
     where not exists (select 1 from kosan_residents where room = r)
     order by r limit 1;
  end if;
  if v_room is null then
    if v_j then v_lo := 81; v_hi := 90; else v_lo := 91; v_hi := 100; end if;
    select r into v_room from generate_series(v_lo::int, v_hi::int) as r
     where not exists (select 1 from kosan_residents where room = r)
     order by r limit 1;
  end if;
  if v_room is null then
    raise exception 'kosan penuh';
  end if;
  for v_attempt in 1..3 loop
    begin
      insert into kosan_residents (room, name, gender, pin_hash)
      values (v_room, v_name, p_gender, p_pin_hash);
      return v_room;
    exception when unique_violation then
      if exists (select 1 from kosan_residents r
                  where lower(trim(regexp_replace(ltrim(trim(r.name), '@'), '\s+', ' ', 'g'))) = v_name) then
        raise exception 'nama sudah terdaftar';
      end if;
      -- kamar direbut pendaftar lain: cari lagi di seluruh I+J (urutan gedung pilihan dulu).
      select r into v_room from generate_series(81, 100) as r
       where not exists (select 1 from kosan_residents where room = r)
       order by (case when v_j then (r < 91) else (r > 90) end), r limit 1;
      if v_room is null then
        raise exception 'kamar sudah terisi';
      end if;
    end;
  end loop;
  raise exception 'kamar sudah terisi';
end;
$function$;

-- Hanya server (service_role). Hak EXECUTE bawaan PUBLIC ikut dicabut.
revoke all on function public.kosan_register_ij(text, text, text, text, smallint) from public, anon, authenticated;
grant execute on function public.kosan_register_ij(text, text, text, text, smallint) to service_role;

commit;

-- ---------- Cek sesudah migrasi (harus lolos) ----------
--   select t.relname, pg_get_constraintdef(k.oid) from pg_constraint k join pg_class t on t.oid = k.conrelid
--     join pg_namespace s on s.oid = t.relnamespace
--    where s.nspname = 'public' and k.contype = 'c' and pg_get_constraintdef(k.oid) ~ '\mroom\M' order by 1;   -- 17 baris, semuanya <= 100
--   select proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
--    where s.nspname = 'public' and p.prosrc ~ 'p_room > (40|60|80)\M';                                         -- 0 baris
--   select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace
--    where s.nspname = 'public' and p.prosrc ~ 'p_room > 100';                                                   -- 10
--   select prosrc ~ 'pin:\[0-9\]\{1,3\}' from pg_proc where proname = 'kosan_gerbang_ambil';                     -- true
--   select key, value from kosan_config where key like 'gedung%';                                               -- gedung_ij_open false, lainnya tidak berubah
--   select has_function_privilege('anon', 'public.kosan_register_ij(text,text,text,text,smallint)', 'execute');          -- false
--   select has_function_privilege('authenticated', 'public.kosan_register_ij(text,text,text,text,smallint)', 'execute'); -- false
--   select has_function_privilege('service_role', 'public.kosan_register_ij(text,text,text,text,smallint)', 'execute');  -- true
--   select count(*), max(room) from kosan_residents;                                                            -- tidak berubah (80, 80)
-- Uji di transaksi yang dibatalkan (data asli tidak berubah):
--   begin;
--   select public.kosan_register_ij('uji i', 'Cewek', 'LOTUS100', '0123abcd', null);   -- galat: gedung belum dibuka
--   update kosan_config set value = true where key = 'gedung_ij_open';
--   select public.kosan_register_ij('uji i', 'Cewek', 'LOTUS100', '0123abcd', null);   -- 81
--   select public.kosan_register_ij('uji j', 'Cowok', 'LOTUS100', '0123abcd', null); -- 82
--   select public.kosan_register_ij('uji x', 'Cewek', 'KOSANG', '0123abcd', null);   -- galat: kunci salah
--   insert into kosan_dompet (room, nama_norm) values (100, 'uji j');                 -- lolos CHECK
--   insert into kosan_dompet (room, nama_norm) values (101, 'uji j');                 -- galat: check constraint
--   rollback;
-- Uji lengkap (Postgres lokal): denah-perluasan/pg/uji-100.sql.
