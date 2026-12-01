-- Gedung G & H (perintah pemilik 1 Des 2026 18:47: "Gas 20 kamar di barat"): 20 kamar baru
-- K61-K70 (Gedung G, kunci KOSANG) + K71-K80 (Gedung H, kunci KOSANH).
-- ATURAN KAPASITAS 24 Nov (bug kerja E/F): SEMUA tempat angka batas lama (60) ikut naik —
--   (1) 13 CHECK kamar 1..60 -> 1..80 (daftar diambil dari pg_constraint produksi 1 Des);
--   (2) 3 fungsi yang menolak p_room > 60: kosan_gaya_simpan, kosan_skor_kirim, kosan_tata_simpan
--       (definisi = pg_get_functiondef produksi 1 Des, hanya angka 60 -> 80);
--   (3) fungsi daftar BARU kosan_register_gh (salinan kosan_register_ef; KOSANG -> 61-70, KOSANH -> 71-80);
--   (4) bendera gedung_gh_open = false: pendaftaran G/H DITOLAK ('gedung belum dibuka') sampai dibuka.
-- TIDAK disentuh: kosan_register, kosan_register_cd, kosan_register_ef, data penghuni K1-K60.
-- Kunci KOSANG/KOSANH ADA di source klien -> gerbangnya HARUS di sini (pola KUNCI E&F 19 Nov).
-- Membuka nanti (tanpa deploy): update kosan_config set value = true where key = 'gedung_gh_open';
-- Idempoten: aman dijalankan ulang. Jalankan SEBELUM deploy klien/server yang mengenal kamar 61-80.

begin;

-- ---------- 1. CHECK kamar: 1..60 -> 1..80 (13 tabel) ----------
-- Buang CHECK kamar apa pun namanya (dicari lewat definisi), lalu pasang yang baru bernama baku.
do $$
declare c record; t text;
  tabel text[] := array['kosan_residents', 'kosan_akun', 'kosan_sesi', 'kosan_dompet', 'kosan_mutasi', 'kosan_pekerjaan', 'kosan_shift', 'kosan_barang', 'kosan_sewa', 'kosan_foto_profil', 'kosan_skor', 'kosan_kamar_gaya', 'kosan_kamar_tata'];
begin
  for c in
    select r.relname as tabel, k.conname as nama
      from pg_constraint k join pg_class r on r.oid = k.conrelid join pg_namespace s on s.oid = r.relnamespace
     where s.nspname = 'public' and r.relname = any(tabel) and k.contype = 'c'
       and pg_get_constraintdef(k.oid) ~ '\mroom\M' and pg_get_constraintdef(k.oid) ~ '\m(40|60|80)\M'
  loop
    execute format('alter table public.%I drop constraint %I', c.tabel, c.nama);
  end loop;
  foreach t in array tabel loop
    execute format('alter table public.%I add constraint %I check (room >= 1 and room <= 80)', t, t || '_room_check');
  end loop;
end $$;

-- ---------- 2. fungsi yang menolak p_room > 60 -> 80 ----------
CREATE OR REPLACE FUNCTION public.kosan_gaya_simpan(p_room integer, p_nama text, p_dinding text, p_lantai text, p_selimut text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  if p_tata is null or jsonb_typeof(p_tata) = 'null' then
    delete from public.kosan_kamar_tata where room = p_room and nama_norm = p_nama;
    return null;
  end if;
  if not public.kosan_tata_sah(p_tata) then raise exception 'tata tidak valid'; end if;
  insert into public.kosan_kamar_tata (room, nama_norm, tata)
  values (p_room, p_nama, p_tata)
  on conflict (room, nama_norm) do update set tata = excluded.tata, diperbarui = now();
  return p_tata;
end $function$;

-- ---------- 3. bendera gedung_gh_open = false ----------
insert into public.kosan_config (key, value) values ('gedung_gh_open', false)
on conflict (key) do nothing;

-- ---------- 4. kosan_register_gh (salinan kosan_register_ef produksi; gerbang gedung_gh_open) ----------
CREATE OR REPLACE FUNCTION public.kosan_register_gh(p_name text, p_gender text, p_key text, p_pin_hash text, p_room smallint)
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
begin
  -- KUNCI E&F 19 Nov — gerbang: E&F tertutup sampai Ryan buka (flag hilang = tertutup).
  if not coalesce((select value from kosan_config where key = 'gedung_gh_open'), false) then
    raise exception 'gedung belum dibuka';
  end if;
  v_name := trim(ltrim(v_name, '@'));
  if v_key is distinct from 'KOSANG' and v_key is distinct from 'KOSANH' then
    raise exception 'kunci salah';
  end if;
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
  if v_key = 'KOSANG' then v_lo := 61; v_hi := 70; else v_lo := 71; v_hi := 80; end if;
  if p_room between v_lo and v_hi and not exists (select 1 from kosan_residents where room = p_room) then
    v_room := p_room;
  else
    select r into v_room from generate_series(v_lo::int, v_hi::int) as r
     where not exists (select 1 from kosan_residents where room = r)
     order by r limit 1;
  end if;
  if v_room is null then
    if v_key = 'KOSANG' then
      if (select count(*) from kosan_residents where room between 71 and 80) < 10 then
        raise exception 'Gedung G penuh — kode Gedung H ada di caption video terbaru';
      end if;
    else
      if (select count(*) from kosan_residents where room between 61 and 70) < 10 then
        raise exception 'Gedung H penuh — kode Gedung G ada di caption video terbaru';
      end if;
    end if;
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
      select r into v_room from generate_series(v_lo::int, v_hi::int) as r
       where not exists (select 1 from kosan_residents where room = r)
       order by r limit 1;
      if v_room is null then
        raise exception 'kamar sudah terisi';
      end if;
    end;
  end loop;
  raise exception 'kamar sudah terisi';
end;
$function$;

-- Hanya server (service_role). Hak EXECUTE bawaan PUBLIC ikut dicabut.
revoke all on function public.kosan_register_gh(text, text, text, text, smallint) from public, anon, authenticated;
grant execute on function public.kosan_register_gh(text, text, text, text, smallint) to service_role;

commit;

-- ---------- Cek sesudah migrasi (harus lolos) ----------
--   select t.relname, pg_get_constraintdef(k.oid) from pg_constraint k join pg_class t on t.oid = k.conrelid
--    where k.contype = 'c' and pg_get_constraintdef(k.oid) ~ 'room' order by 1;        -- 13 baris, semuanya <= 80
--   select proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
--    where s.nspname = 'public' and pg_get_functiondef(p.oid) ~ 'p_room > 60';          -- 0 baris
--   select key, value from kosan_config where key = 'gedung_gh_open';                   -- false
--   select has_function_privilege('anon', 'public.kosan_register_gh(text,text,text,text,smallint)', 'execute');          -- false
--   select has_function_privilege('service_role', 'public.kosan_register_gh(text,text,text,text,smallint)', 'execute');  -- true
--   select count(*) from kosan_residents;                                               -- tidak berubah
-- Uji di transaksi yang dibatalkan (data asli tidak berubah):
--   begin;
--   select public.kosan_register_gh('uji g', 'Cewek', 'KOSANG', '0123abcd', null);   -- galat: gedung belum dibuka
--   update kosan_config set value = true where key = 'gedung_gh_open';
--   select public.kosan_register_gh('uji g', 'Cewek', 'KOSANG', '0123abcd', null);   -- 61
--   select public.kosan_register_gh('uji h', 'Cowok', 'KOSANH', '0123abcd', null);   -- 71
--   select public.kosan_register_gh('uji x', 'Cewek', 'KOSANE', '0123abcd', null);   -- galat: kunci salah
--   insert into kosan_dompet (room, nama_norm) values (61, 'uji g');                  -- lolos CHECK (sesuaikan kolom)
--   rollback;
