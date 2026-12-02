-- Satu kode Gedung G/H (perintah pemilik 2 Des 2026 16:08: "boleh, KOSANBARU aja kodenya").
-- HANYA mengganti fungsi kosan_register_gh (tanpa tabel/CHECK/data/bendera):
--   KOSANBARU dan KOSANG -> kamar kosong terendah di Gedung G (K61-70); G penuh -> Gedung H (K71-80);
--   KOSANH (tetap diterima diam-diam) -> H dulu; H penuh -> G;
--   G dan H dua-duanya penuh -> 'kosan penuh'.
-- Gerbang gedung_gh_open TIDAK berubah (tertutup -> 'gedung belum dibuka'); bendera TIDAK disentuh di sini.
-- kosan_register lama (KOSAN / KOSANBARU = Gedung A/B) TIDAK diubah: server kini mengarahkan KOSANBARU ke fungsi ini.
-- Idempoten: aman dijalankan ulang. Jalankan SEBELUM deploy server yang mengarahkan KOSANBARU ke sini.

begin;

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
  -- gerbang: G&H tertutup sampai pemilik buka (bendera hilang = tertutup).
  if not coalesce((select value from kosan_config where key = 'gedung_gh_open'), false) then
    raise exception 'gedung belum dibuka';
  end if;
  v_name := trim(ltrim(v_name, '@'));
  if v_key is distinct from 'KOSANBARU' and v_key is distinct from 'KOSANG' and v_key is distinct from 'KOSANH' then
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
  -- 2 Des: gedung pilihan dulu (KOSANH -> H, selain itu G); penuh -> gedung satunya.
  if v_key = 'KOSANH' then v_lo := 71; v_hi := 80; else v_lo := 61; v_hi := 70; end if;
  if p_room between v_lo and v_hi and not exists (select 1 from kosan_residents where room = p_room) then
    v_room := p_room;
  else
    select r into v_room from generate_series(v_lo::int, v_hi::int) as r
     where not exists (select 1 from kosan_residents where room = r)
     order by r limit 1;
  end if;
  if v_room is null then
    if v_key = 'KOSANH' then v_lo := 61; v_hi := 70; else v_lo := 71; v_hi := 80; end if;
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
      -- kamar direbut pendaftar lain: cari lagi di seluruh G+H (urutan gedung pilihan dulu).
      select r into v_room from generate_series(61, 80) as r
       where not exists (select 1 from kosan_residents where room = r)
       order by (case when v_key = 'KOSANH' then (r < 71) else (r > 70) end), r limit 1;
      if v_room is null then
        raise exception 'kamar sudah terisi';
      end if;
    end;
  end loop;
  raise exception 'kamar sudah terisi';
end;
$function$;

-- Hanya server (service_role).
revoke all on function public.kosan_register_gh(text, text, text, text, smallint) from public, anon, authenticated;
grant execute on function public.kosan_register_gh(text, text, text, text, smallint) to service_role;

commit;
