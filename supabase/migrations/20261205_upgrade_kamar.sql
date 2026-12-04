-- Upgrade Kamar (pemilik 4 Des 2026: "bikin sistem upgrade kamar penghuni pake uang hasil kerja mereka"; contoh r8+r9 diterima 4 Des 23:43
-- "Semua oke, lanjut bikin versi beneran"). Tiga tingkat dibeli BERURUTAN pakai saldo dompet:
--   1 Perluas kamar, 2 Kamar mandi dalam, 3 Kamar suite (+ plakat SUITE di pintu, terlihat pemain lain).
--
-- Yang dibuat / diubah:
--   * tabel BARU kosan_kamar_upgrade (room, nama_norm) -> tingkat 1..3 (tanpa baris = tingkat 0). RLS aktif, 0 policy, CHECK room 1..80.
--   * kosan_config: baris upgrade_kamar (value = fitur terbuka) + upgrade_harga_1..3 (kolom angka = harga Rupiah).
--   * 3 fungsi BARU: kosan_upgrade_baca, kosan_upgrade_beli (atomik), kosan_upgrade_daftar (tingkat semua kamar, untuk plakat).
--   * Tata Kamar ikut tingkat: kolom BARU kosan_kamar_tata.tingkat (0..3, bawaan 0 = koordinat kamar lama), batas x kosan_tata_sah
--     dilebarkan -4000..4000 -> -5500..5500 (kamar suite 11 m), 2 fungsi BARU kosan_tata_baca2 / kosan_tata_simpan2.
--     Fungsi lama kosan_tata_baca / kosan_tata_simpan TETAP ADA (kode lama tetap jalan; simpan lewat fungsi lama = tingkat 0).
--   Tabel dompet / mutasi / barang TIDAK diubah bentuknya: pembayaran dicatat sebagai mutasi jenis 'beli' (jenis yang sudah ada).
--
-- Ganti harga TANPA deploy (berlaku seketika; pembeli yang sedang membuka kartu harga lama ditolak 'upgrade_harga' lalu kartunya memuat harga baru):
--     update public.kosan_config set angka = 50000 where key = 'upgrade_harga_1';   -- 1.000..1.000.000
-- Tutup / buka fitur (yang sudah dibeli tetap berlaku; hanya pembelian baru yang ditolak):
--     update public.kosan_config set value = false where key = 'upgrade_kamar';     -- true = buka lagi
-- Lihat siapa sudah upgrade:
--     select room, nama_norm, tingkat, dibayar, diperbarui from public.kosan_kamar_upgrade order by diperbarui desc;
--
-- Angka batas di berkas ini: room 1..80 (= JUMLAH_KAMAR; pelajaran bug E/F 24 Nov: kalau kapasitas naik lagi, CHECK kosan_kamar_upgrade.room
--   + cek p_room di kosan_upgrade_beli / kosan_tata_simpan2 WAJIB ikut naik).
-- Semua fungsi SECURITY DEFINER, search_path kosong, EXECUTE hanya service_role. Idempoten: aman dijalankan ulang. Rollback: blok paling bawah.

begin;

-- ---------- config ----------
alter table public.kosan_config add column if not exists angka int; -- sudah ada sejak 20261203_papan_usul.sql; diulang supaya berkas ini berdiri sendiri
insert into public.kosan_config (key, value, angka) values
  ('upgrade_kamar', true, null),
  ('upgrade_harga_1', true, 40000),
  ('upgrade_harga_2', true, 80000),
  ('upgrade_harga_3', true, 150000)
on conflict (key) do nothing;

-- ---------- tingkat kamar ----------
create table if not exists public.kosan_kamar_upgrade (
  room       int      not null check (room >= 1 and room <= 80),
  nama_norm  text     not null check (length(nama_norm) between 1 and 30),
  tingkat    smallint not null check (tingkat between 1 and 3),
  dibayar    int      not null default 0 check (dibayar >= 0 and dibayar <= 3000000), -- total Rupiah yang sudah dibayar untuk semua tingkat
  dibuat     timestamptz not null default now(),
  diperbarui timestamptz not null default now(),
  primary key (room, nama_norm)
);
alter table public.kosan_kamar_upgrade enable row level security; -- tanpa policy: anon/authenticated tidak bisa baca/tulis
revoke all on table public.kosan_kamar_upgrade from public, anon, authenticated;
grant select, insert, update, delete on table public.kosan_kamar_upgrade to service_role;

-- harga yang berlaku: [0, h1, h2, h3]; baris config hilang / di luar batas -> bawaan
create or replace function public.kosan_upgrade_harga()
returns int[] language sql stable security definer set search_path = '' as $$
  select array[0,
    coalesce((select c.angka from public.kosan_config c where c.key = 'upgrade_harga_1' and c.angka between 1000 and 1000000), 40000),
    coalesce((select c.angka from public.kosan_config c where c.key = 'upgrade_harga_2' and c.angka between 1000 and 1000000), 80000),
    coalesce((select c.angka from public.kosan_config c where c.key = 'upgrade_harga_3' and c.angka between 1000 and 1000000), 150000)];
$$;

-- Baca tingkat satu penghuni + harga + buka/tutup. Belum pernah upgrade -> tingkat 0.
create or replace function public.kosan_upgrade_baca(p_room int, p_nama text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tingkat', coalesce((select u.tingkat from public.kosan_kamar_upgrade u where u.room = p_room and u.nama_norm = p_nama), 0),
    'harga', to_jsonb(public.kosan_upgrade_harga()),
    'buka', coalesce((select c.value from public.kosan_config c where c.key = 'upgrade_kamar'), false));
$$;

-- Beli SATU tingkat berikutnya. Atomik: baris dompet dikunci dulu (FOR UPDATE), jadi dua permintaan bersamaan (ketuk ganda /
-- dua HP) antre; yang kedua melihat tingkat yang sudah naik dan ditolak 'upgrade_sudah' TANPA memotong saldo.
-- p_harga = harga yang dilihat pembeli di layar; beda dengan harga yang berlaku -> 'upgrade_harga' (tidak ada yang dipotong).
create or replace function public.kosan_upgrade_beli(p_room int, p_nama text, p_tingkat int, p_harga int, p_keterangan text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_kini int; v_harga int; v_saldo bigint; v_buka boolean;
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
end $$;

-- Tingkat semua kamar yang sudah upgrade, HANYA untuk penghuni yang sekarang menempati kamar itu: { "<kamar>": tingkat }.
-- Dipakai klien (lewat server) untuk plakat SUITE di pintu; tidak membawa nama maupun saldo.
create or replace function public.kosan_upgrade_daftar()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(u.room::text, u.tingkat), '{}'::jsonb)
    from public.kosan_kamar_upgrade u
    join public.kosan_residents r on r.room = u.room and r.name = u.nama_norm;
$$;

-- ---------- Tata Kamar ikut tingkat ----------
-- batas x dilebarkan: kamar suite 11 m (x -5500..5500). Bentuk lain tidak berubah; baris lama (|x| <= 4000) tetap sah.
create or replace function public.kosan_tata_sah(p_tata jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; n int := 0;
begin
  if p_tata is null or jsonb_typeof(p_tata) <> 'object' then return false; end if;
  if length(p_tata::text) > 700 then return false; end if;
  for k, v in select * from jsonb_each(p_tata) loop
    n := n + 1;
    if n > 16 then return false; end if;
    if k !~ '^[a-z][a-z_]{1,19}$' then return false; end if;
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 3 then return false; end if;
    if jsonb_typeof(v->0) <> 'number' or jsonb_typeof(v->1) <> 'number' or jsonb_typeof(v->2) <> 'number' then return false; end if;
    if (v->>0) !~ '^-?[0-9]{1,4}$' or (v->>1) !~ '^-?[0-9]{1,4}$' or (v->>2) !~ '^[0-3]$' then return false; end if;
    if (v->>0)::int < -5500 or (v->>0)::int > 5500 or (v->>1)::int < -3500 or (v->>1)::int > 3500 then return false; end if;
  end loop;
  return n >= 1;
end $$;

-- tingkat kamar SAAT tata letak itu disimpan (= sistem koordinatnya). Baris lama = 0 = kamar 8 m: tidak ada perabot yang bergeser.
alter table public.kosan_kamar_tata add column if not exists tingkat smallint not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'kosan_kamar_tata_tingkat_check' and conrelid = 'public.kosan_kamar_tata'::regclass) then
    alter table public.kosan_kamar_tata add constraint kosan_kamar_tata_tingkat_check check (tingkat between 0 and 3);
  end if;
end $$;

-- fungsi LAMA (dipakai kode lama / rollback): simpanannya selalu koordinat kamar 8 m -> tingkat 0
create or replace function public.kosan_tata_simpan(p_room int, p_nama text, p_tata jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
end $$;

-- Baca tata letak + tingkat saat disimpan + tingkat kamar sekarang (satu panggilan): { tata, tingkat } ; belum pernah menata -> tata null.
create or replace function public.kosan_tata_baca2(p_room int, p_nama text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tata', (select t.tata from public.kosan_kamar_tata t where t.room = p_room and t.nama_norm = p_nama),
    'tingkat', coalesce((select t.tingkat from public.kosan_kamar_tata t where t.room = p_room and t.nama_norm = p_nama), 0));
$$;

-- Simpan tata letak yang sudah disahkan server untuk kamar bertingkat p_tingkat. Kalau tingkat kamar di database ternyata BUKAN p_tingkat
-- (penghuni baru saja upgrade di HP lain), simpanan ditolak 'tingkat_beda' supaya tata letak tidak tersimpan dengan sistem koordinat yang salah.
create or replace function public.kosan_tata_simpan2(p_room int, p_nama text, p_tata jsonb, p_tingkat int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_kini int;
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
end $$;

revoke all on function public.kosan_upgrade_harga() from public, anon, authenticated;
revoke all on function public.kosan_upgrade_baca(int, text) from public, anon, authenticated;
revoke all on function public.kosan_upgrade_beli(int, text, int, int, text) from public, anon, authenticated;
revoke all on function public.kosan_upgrade_daftar() from public, anon, authenticated;
revoke all on function public.kosan_tata_sah(jsonb) from public, anon, authenticated;
revoke all on function public.kosan_tata_simpan(int, text, jsonb) from public, anon, authenticated;
revoke all on function public.kosan_tata_baca2(int, text) from public, anon, authenticated;
revoke all on function public.kosan_tata_simpan2(int, text, jsonb, int) from public, anon, authenticated;
grant execute on function public.kosan_upgrade_harga() to service_role;
grant execute on function public.kosan_upgrade_baca(int, text) to service_role;
grant execute on function public.kosan_upgrade_beli(int, text, int, int, text) to service_role;
grant execute on function public.kosan_upgrade_daftar() to service_role;
grant execute on function public.kosan_tata_sah(jsonb) to service_role;
grant execute on function public.kosan_tata_simpan(int, text, jsonb) to service_role;
grant execute on function public.kosan_tata_baca2(int, text) to service_role;
grant execute on function public.kosan_tata_simpan2(int, text, jsonb, int) to service_role;

commit;

-- ---------- Cek sesudah migrasi (SQL Editor, baca saja; semua harus cocok) ----------
--   select key, value, angka from public.kosan_config where key like 'upgrade_%' order by key;      -- upgrade_harga_1 40000, _2 80000, _3 150000, upgrade_kamar true
--   select relrowsecurity from pg_class where oid = 'public.kosan_kamar_upgrade'::regclass;          -- true
--   select count(*) from pg_policies where tablename = 'kosan_kamar_upgrade';                        -- 0
--   select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.kosan_kamar_upgrade'::regclass and contype = 'c'; -- room 1..80, tingkat 1..3
--   select has_function_privilege('anon', 'public.kosan_upgrade_beli(int,text,int,int,text)', 'execute');          -- false
--   select has_function_privilege('authenticated', 'public.kosan_upgrade_beli(int,text,int,int,text)', 'execute'); -- false
--   select has_function_privilege('service_role', 'public.kosan_upgrade_beli(int,text,int,int,text)', 'execute');  -- true
--   select has_table_privilege('anon', 'public.kosan_kamar_upgrade', 'select');                      -- false
--   select public.kosan_upgrade_baca(1, 'zz_tidak_ada');                                            -- {"buka": true, "harga": [0, 40000, 80000, 150000], "tingkat": 0}
--   select public.kosan_upgrade_daftar();                                                           -- {}
--   select count(*), count(*) filter (where tingkat = 0) from public.kosan_kamar_tata;              -- sama (semua baris lama = tingkat 0)
--   select count(*) from public.kosan_residents; select count(*), sum(saldo) from public.kosan_dompet;  -- TIDAK berubah dari sebelum migrasi
--
-- ---------- Rollback ----------
-- Kode lama (sebelum fitur ini) tetap jalan dengan skema baru: tabel/kolom/fungsi tambahan tidak dipakainya. Cukup deploy ulang kode lama.
-- Penghuni yang SUDAH membayar upgrade: tingkatnya tetap tersimpan (kamar kembali tampil 8 m selama kode lama terpasang; uang tidak hilang dari catatan).
-- Cabut total (HANYA kalau fitur dibatalkan; kembalikan uang dulu — lihat kueri pengembalian):
--   -- pengembalian uang: update public.kosan_dompet d set saldo = d.saldo + u.dibayar from public.kosan_kamar_upgrade u where u.room = d.room and u.nama_norm = d.nama_norm;
--   --   (+ catat mutasi 'beli' positif bila mau tampil di riwayat)
--   drop function if exists public.kosan_upgrade_beli(int, text, int, int, text), public.kosan_upgrade_baca(int, text), public.kosan_upgrade_daftar(),
--                           public.kosan_upgrade_harga(), public.kosan_tata_baca2(int, text), public.kosan_tata_simpan2(int, text, jsonb, int);
--   drop table if exists public.kosan_kamar_upgrade;
--   delete from public.kosan_config where key like 'upgrade_%';
--   -- kolom kosan_kamar_tata.tingkat + batas x 5500 boleh dibiarkan (kode lama menjepit ke 4000 saat membaca).
