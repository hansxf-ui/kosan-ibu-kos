-- Absen harian ke Ibu Kos (perintah pemilik 1 Des 2026 18:59: "Gas absen harian bareng kamar baru").
-- Penghuni absen SEKALI per hari (hari = tanggal WIB yang dikirim SERVER dan dicocokkan dengan jam database);
-- hadiah uang kecil naik menurut hari beruntun (angkanya dari server: api/_lib/absen.js, dijepit di sini 1..5000);
-- hari ke-7 beruntun: + barang khusus (kosan_barang), lalu hitungan mulai lagi; bolos sehari = balik ke hari 1.
-- PRASYARAT: 20261201_gedung_g_h.sql sudah dijalankan (CHECK kamar 1..80 di kosan_dompet / kosan_mutasi / kosan_barang).
-- Yang dibuat/diubah: tabel BARU kosan_absen (RLS aktif, 0 policy), jenis mutasi + 'absen',
--   fungsi BARU kosan_absen + kosan_absen_baca (hanya service_role). Data penghuni/dompet yang ada TIDAK diubah.
-- Idempoten: aman dijalankan ulang. Boleh dijalankan sebelum deploy: server lama tidak memanggil fungsi ini.

begin;

create table if not exists public.kosan_absen (
  room       int  not null check (room >= 1 and room <= 80),
  nama_norm  text not null check (length(nama_norm) between 1 and 30),
  terakhir   date not null,                                   -- tanggal WIB absen terakhir
  beruntun   int  not null check (beruntun between 1 and 7),  -- hari ke- pada absen terakhir
  total      int  not null default 1 check (total >= 1),      -- jumlah absen sepanjang masa
  diperbarui timestamptz not null default now(),
  primary key (room, nama_norm)
);
alter table public.kosan_absen enable row level security;
-- Tanpa policy = anon/authenticated tidak bisa baca/tulis walau punya grant; grant bawaan dicabut juga.
revoke all on table public.kosan_absen from public, anon, authenticated;
grant select, insert, update, delete on table public.kosan_absen to service_role;

-- jenis mutasi: + 'absen' (riwayat dompet menampilkan "Uang jajan absen hari ke-N")
alter table public.kosan_mutasi drop constraint if exists kosan_mutasi_jenis_check;
alter table public.kosan_mutasi add constraint kosan_mutasi_jenis_check check (jenis in ('gaji', 'beli', 'sewa', 'absen'));

create or replace function public.kosan_absen(p_room int, p_nama text, p_tanggal date, p_hadiah int[], p_barang text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_t date; v_b int; v_hari int := 1; v_total int := 1; v_jumlah int; v_saldo bigint; v_baru boolean := false; v_n int;
  v_kini date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
end $$;

create or replace function public.kosan_absen_baca(p_room int, p_nama text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('terakhir', a.terakhir, 'beruntun', a.beruntun, 'total', a.total)
    from public.kosan_absen a where a.room = p_room and a.nama_norm = p_nama;
$$;

revoke all on function public.kosan_absen(int, text, date, int[], text) from public, anon, authenticated;
revoke all on function public.kosan_absen_baca(int, text) from public, anon, authenticated;
grant execute on function public.kosan_absen(int, text, date, int[], text) to service_role;
grant execute on function public.kosan_absen_baca(int, text) to service_role;

commit;

-- ---------- Cek sesudah migrasi ----------
--   select relrowsecurity from pg_class where relname = 'kosan_absen';                         -- true
--   select count(*) from pg_policies where tablename = 'kosan_absen';                          -- 0
--   select has_function_privilege('anon', 'public.kosan_absen(int,text,date,int[],text)', 'execute');   -- false
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'kosan_mutasi_jenis_check';     -- + 'absen'
-- Uji di transaksi yang dibatalkan (ganti 10 + 'nama' dengan penghuni yang ada):
--   begin;
--   select public.kosan_absen(10, 'nama', (now() at time zone 'Asia/Jakarta')::date, array[2000,2000,2500,2500,3000,3500,4500], 'jaket_rajin');  -- hari 1, 2000
--   select public.kosan_absen(10, 'nama', (now() at time zone 'Asia/Jakarta')::date, array[2000,2000,2500,2500,3000,3500,4500], 'jaket_rajin');  -- galat: sudah_absen
--   rollback;
