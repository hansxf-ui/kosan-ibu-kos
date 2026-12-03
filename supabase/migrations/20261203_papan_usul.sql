-- Papan Usul (3 Des 2026) — penghuni menulis usul "Ibu bangun apa berikutnya" dan saling mendukung dari dalam game.
--
-- Aturan (ditegakkan DI SINI, bukan di klien):
--   * satu usul AKTIF per kamar per putaran (indeks unik sebagian), teks 4..80 karakter tanpa < > dan karakter kendali
--     (pembersihan + saringan kata kasar di server: api/_lib/usul.js; di sini penjaga terakhir bentuk teks);
--   * satu dukungan per kamar per usul (kunci utama), tidak bisa mendukung usul sendiri, dukungan bisa dicabut;
--   * hanya usul aktif di PUTARAN BERJALAN yang bisa didukung / ditarik;
--   * papan bisa ditutup (tulis + dukung ditolak, baca tetap jalan).
--
-- Putaran: baris `usul_putaran` di kosan_config — kolom baru `angka` = nomor putaran (mulai 1), `value` = papan terbuka.
--   Kosongkan papan untuk episode baru (data lama TIDAK dihapus):
--     update public.kosan_config set angka = angka + 1 where key = 'usul_putaran';
--   Tutup / buka papan:
--     update public.kosan_config set value = false where key = 'usul_putaran';   -- true = buka lagi
--   Sembunyikan satu usul (moderasi pemilik; kamar itu boleh menulis usul baru):
--     update public.kosan_usul set status = 'disembunyikan' where id = <id>;
--
-- Semua tabel: RLS aktif TANPA policy; fungsi SECURITY DEFINER, search_path kosong, EXECUTE hanya service_role.
-- Idempoten: aman dijalankan ulang (tabel/indeks IF NOT EXISTS, fungsi CREATE OR REPLACE, baris config ON CONFLICT DO NOTHING).
-- Rollback: lihat blok paling bawah.

begin;

alter table public.kosan_config add column if not exists angka int;
insert into public.kosan_config (key, value, angka) values ('usul_putaran', true, 1)
  on conflict (key) do nothing;
update public.kosan_config set angka = 1 where key = 'usul_putaran' and angka is null;

create table if not exists public.kosan_usul (
  id         bigint generated always as identity primary key,
  putaran    int  not null check (putaran between 1 and 100000),
  room       int  not null check (room >= 1 and room <= 80),
  nama_norm  text not null check (length(nama_norm) between 1 and 30),
  teks       text not null check (length(teks) between 4 and 80 and teks !~ '[<>[:cntrl:]]'),
  status     text not null default 'aktif' check (status in ('aktif', 'ditarik', 'disembunyikan')),
  dibuat     timestamptz not null default now(),
  diubah     timestamptz not null default now()
);
create unique index if not exists kosan_usul_satu_aktif_idx on public.kosan_usul (putaran, room) where status = 'aktif';
create index if not exists kosan_usul_putaran_idx on public.kosan_usul (putaran, status);

create table if not exists public.kosan_usul_suara (
  usul_id    bigint not null references public.kosan_usul (id) on delete cascade,
  room       int  not null check (room >= 1 and room <= 80),
  nama_norm  text not null check (length(nama_norm) between 1 and 30),
  dibuat     timestamptz not null default now(),
  primary key (usul_id, room)
);
create index if not exists kosan_usul_suara_room_idx on public.kosan_usul_suara (room);

alter table public.kosan_usul enable row level security;       -- tanpa policy: anon/authenticated tidak bisa baca/tulis
alter table public.kosan_usul_suara enable row level security;
revoke all on table public.kosan_usul from public, anon, authenticated;
revoke all on table public.kosan_usul_suara from public, anon, authenticated;
grant select, insert, update, delete on table public.kosan_usul to service_role;
grant select, insert, update, delete on table public.kosan_usul_suara to service_role;

-- Baca papan putaran berjalan. p_room null = tamu (tanpa tanda "dukunganku"/"usulku").
create or replace function public.kosan_usul_baca(p_room int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_putaran int;
  v_buka boolean;
begin
  if p_room is not null and (p_room < 1 or p_room > 80) then raise exception 'kamar tidak valid'; end if;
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
                      order by 6 desc, u.dibuat asc, u.id asc limit 80) x));
end $$;

-- Tulis usul (satu usul aktif per kamar per putaran).
create or replace function public.kosan_usul_tulis(p_room int, p_nama text, p_teks text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_putaran int;
  v_buka boolean;
  v_id bigint;
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
end $$;

-- Dukung (p_dukung true) / cabut dukungan (false). Idempoten: dukung dua kali tetap satu suara.
create or replace function public.kosan_usul_dukung(p_room int, p_nama text, p_usul bigint, p_dukung boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_putaran int;
  v_buka boolean;
  v_pemilik int;
  v_suara int;
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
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
end $$;

-- Tarik usul sendiri di putaran berjalan (baris + suaranya tetap tersimpan, hanya tidak tampil; kamar boleh menulis usul baru).
create or replace function public.kosan_usul_tarik(p_room int, p_nama text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_putaran int;
  v_id bigint;
begin
  if p_room is null or p_room < 1 or p_room > 80 then raise exception 'kamar tidak valid'; end if;
  if p_nama is null or length(p_nama) < 1 or length(p_nama) > 30 then raise exception 'nama tidak valid'; end if;
  select coalesce(c.angka, 1) into v_putaran from public.kosan_config c where c.key = 'usul_putaran';
  update public.kosan_usul u set status = 'ditarik', diubah = now()
   where u.putaran = coalesce(v_putaran, 1) and u.room = p_room and u.status = 'aktif' returning u.id into v_id;
  if v_id is null then raise exception 'usul_tidak_ada'; end if;
  return jsonb_build_object('id', v_id);
end $$;

revoke all on function public.kosan_usul_baca(int) from public, anon, authenticated;
revoke all on function public.kosan_usul_tulis(int, text, text) from public, anon, authenticated;
revoke all on function public.kosan_usul_dukung(int, text, bigint, boolean) from public, anon, authenticated;
revoke all on function public.kosan_usul_tarik(int, text) from public, anon, authenticated;
grant execute on function public.kosan_usul_baca(int) to service_role;
grant execute on function public.kosan_usul_tulis(int, text, text) to service_role;
grant execute on function public.kosan_usul_dukung(int, text, bigint, boolean) to service_role;
grant execute on function public.kosan_usul_tarik(int, text) to service_role;

commit;

-- Cek sesudah migrasi (SQL Editor, baca saja):
--   select key, value, angka from public.kosan_config where key = 'usul_putaran';                        -- true, 1
--   select relname, relrowsecurity from pg_class where relname in ('kosan_usul', 'kosan_usul_suara');     -- keduanya true
--   select count(*) from pg_policies where tablename in ('kosan_usul', 'kosan_usul_suara');               -- 0
--   select public.kosan_usul_baca(null);                                                                 -- {"buka": true, "usul": [], "putaran": 1}
--   select has_function_privilege('anon', 'public.kosan_usul_tulis(int, text, text)', 'execute');        -- false
--
-- Rollback (fitur dicabut total; data usul ikut hilang — ekspor dulu kalau mau disimpan):
--   begin;
--   drop function if exists public.kosan_usul_baca(int), public.kosan_usul_tulis(int, text, text),
--                           public.kosan_usul_dukung(int, text, bigint, boolean), public.kosan_usul_tarik(int, text);
--   drop table if exists public.kosan_usul_suara, public.kosan_usul;
--   delete from public.kosan_config where key = 'usul_putaran';
--   alter table public.kosan_config drop column if exists angka;
--   commit;
