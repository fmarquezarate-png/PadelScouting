/* ============================================================
   2026-12-17b · Ajustes del club
   Lo que antes estaba fijo en el código pasa a la base, y los administradores
   lo cambian desde la app (Panel del club → Ajustes del club):
     · courts         número de pistas (antes 10 fijas)
     · court_names    nombre de cada pista (vacío = su número)
     · match_minutes  lo que ocupa un partido de liga, para ver choques (75)
     · reminder_hour  hora de España a la que salen los recordatorios (20)
   Los valores de partida viven en club_settings_defaults(); la tabla solo
   guarda lo que un administrador ha cambiado.
   Se puede repetir sin romper nada.
   ============================================================ */

create table if not exists public.club_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.club_settings enable row level security;
/* Se lee y se escribe con las funciones de abajo; directamente, solo los administradores leen. */
drop policy if exists "ajustes: admin lee" on public.club_settings;
create policy "ajustes: admin lee" on public.club_settings for select to authenticated using (public.is_admin());

create or replace function public.club_settings_defaults()
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('courts', 10, 'court_names', '[]'::jsonb, 'match_minutes', 75, 'reminder_hour', 20);
$$;

/* Todos los ajustes: los de partida, pisados por los que haya cambiado el club. */
create or replace function public.club_settings()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.club_settings_defaults() || coalesce((select jsonb_object_agg(key, value) from club_settings), '{}'::jsonb);
$$;

create or replace function public.club_setting(p_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.club_settings() -> p_key;
$$;

/* «3» o el nombre que le haya puesto el club. */
create or replace function public.club_court_name(p_court int)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(public.club_setting('court_names') ->> (p_court - 1)), ''), p_court::text);
$$;

create or replace function public.club_settings_set(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text; v jsonb; n int; busy int;
begin
  perform public.admin_check();
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'No hay nada que guardar.'; end if;
  for k, v in select * from jsonb_each(p) loop
    if k = 'courts' then
      n := (v #>> '{}')::int;
      if n is null or n < 1 or n > 40 then raise exception 'El número de pistas va de 1 a 40.'; end if;
      select min(court) into busy from court_assignments where court > n and scheduled_at >= now();
      if busy is not null then
        raise exception 'La pista % tiene partidos asignados a partir de hoy. Quítalos en «Pistas de la semana» antes de bajar el número.', busy;
      end if;
    elsif k = 'court_names' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 40
         or exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or length(e #>> '{}') > 20) then
        raise exception 'Los nombres de pista son textos de hasta 20 letras.';
      end if;
    elsif k = 'match_minutes' then
      n := (v #>> '{}')::int;
      if n is null or n < 30 or n > 240 then raise exception 'La duración va de 30 a 240 minutos.'; end if;
    elsif k = 'reminder_hour' then
      n := (v #>> '{}')::int;
      if n is null or n < 0 or n > 23 then raise exception 'La hora va de 0 a 23.'; end if;
    else
      raise exception 'Ajuste desconocido: %', k;
    end if;
    insert into club_settings (key, value, updated_by, updated_at) values (k, v, auth.uid(), now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  end loop;
  return public.club_settings();
end $$;

/* ---------- las pistas ya no van fijas de la 1 a la 10 ---------- */
alter table public.court_assignments drop constraint if exists court_assignments_court_check;
alter table public.court_assignments drop constraint if exists court_assignments_court_range;
alter table public.court_assignments add constraint court_assignments_court_range check (court between 1 and 40);

create or replace function public.set_court(p_lo bigint, p_hi bigint, p_at timestamptz, p_court smallint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lo bigint := least(p_lo, p_hi); hi bigint := greatest(p_lo, p_hi); old smallint;
  maxc int := (public.club_setting('courts') #>> '{}')::int;
begin
  perform public.admin_check();
  if lo is null or hi is null or p_at is null then raise exception 'Faltan las parejas o la fecha del partido.'; end if;
  if p_court is not null and (p_court < 1 or p_court > maxc) then raise exception 'El club tiene % pistas.', maxc; end if;
  select court into old from court_assignments where team_lo = lo and team_hi = hi and scheduled_at = p_at;
  if p_court is null then
    delete from court_assignments where team_lo = lo and team_hi = hi and scheduled_at = p_at;
  else
    insert into court_assignments (team_lo, team_hi, scheduled_at, court, assigned_by)
    values (lo, hi, p_at, p_court, auth.uid())
    on conflict (team_lo, team_hi, scheduled_at)
    do update set court = excluded.court, assigned_by = excluded.assigned_by, assigned_at = now();
  end if;
  if old is distinct from p_court then
    perform notify_call(jsonb_build_object('type', 'court',
      'event', case when p_court is null then 'removed' else 'assigned' end,
      'lo', lo, 'hi', hi, 'at', p_at, 'court', coalesce(p_court, old), 'actor', auth.uid()));
  end if;
  return jsonb_build_object('ok', true, 'court', p_court);
end $$;

/* Los avisos dicen el nombre de la pista que ha puesto el club. */
create or replace function public.notify_court_messages(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare lo bigint := (p->>'lo')::bigint; hi bigint := (p->>'hi')::bigint; ev text := p->>'event';
  at timestamptz := (p->>'at')::timestamptz; c text := public.club_court_name((p->>'court')::int);
  actor uuid := nullif(p->>'actor', '')::uuid;
  la text; lb text; out jsonb := '[]'::jsonb; admins_u uuid[]; mover_l text;
begin
  select label into la from teams where id = lo;
  select label into lb from teams where id = hi;
  if ev = 'assigned' then
    out := jsonb_build_array(
      jsonb_build_object('targets', notify_targets(team_users(lo), 'court'), 'title', 'Pista ' || c || ' para vuestro partido',
        'body', court_when(at) || ' contra ' || coalesce(lb, 'vuestro rival') || '. Lo ha puesto el club.', 'url', './#pizarra'),
      jsonb_build_object('targets', notify_targets(team_users(hi), 'court'), 'title', 'Pista ' || c || ' para vuestro partido',
        'body', court_when(at) || ' contra ' || coalesce(la, 'vuestro rival') || '. Lo ha puesto el club.', 'url', './#pizarra'));
  elsif ev = 'removed' then
    out := jsonb_build_array(
      jsonb_build_object('targets', notify_targets(team_users(lo), 'court'), 'title', 'El club ha quitado la pista',
        'body', 'Vuestro partido del ' || court_when(at) || ' contra ' || coalesce(lb, 'vuestro rival') || ' ya no tiene la pista ' || c || '.', 'url', './#pizarra'),
      jsonb_build_object('targets', notify_targets(team_users(hi), 'court'), 'title', 'El club ha quitado la pista',
        'body', 'Vuestro partido del ' || court_when(at) || ' contra ' || coalesce(la, 'vuestro rival') || ' ya no tiene la pista ' || c || '.', 'url', './#pizarra'));
  elsif ev = 'freed' then
    select label into mover_l from teams where id = (p->>'mover')::bigint;
    select coalesce(array_agg(user_id), '{}') into admins_u from admins where user_id is distinct from actor;
    out := jsonb_build_array(
      jsonb_build_object('targets', notify_targets(admins_u, 'court'), 'title', 'Se ha liberado la pista ' || c,
        'body', coalesce(mover_l, 'Una pareja') || ' ha movido su partido del ' || court_when(at) ||
          case when p->>'newAt' is not null then ' al ' || court_when((p->>'newAt')::timestamptz) else '' end ||
          '. Hay que asignar pista otra vez.', 'url', './#pistas'),
      jsonb_build_object('targets', notify_targets(array(select unnest(team_users(lo) || team_users(hi)) except select actor), 'court'),
        'title', 'Vuestro partido ya no tiene pista',
        'body', 'Al cambiar la fecha (era el ' || court_when(at) || ') se ha liberado la pista ' || c || '. El club os asignará otra.',
        'url', './#pizarra'));
  end if;
  return out;
end $$;

/* ---------- permisos ---------- */
revoke all on function public.club_settings() from public, anon;
revoke all on function public.club_setting(text) from public, anon;
revoke all on function public.club_court_name(int) from public, anon;
revoke all on function public.club_settings_set(jsonb) from public, anon;
revoke all on function public.notify_court_messages(jsonb) from public, anon, authenticated;
grant execute on function public.club_settings(), public.club_setting(text), public.club_court_name(int),
  public.club_settings_set(jsonb) to authenticated;
grant execute on function public.club_settings(), public.club_setting(text), public.club_court_name(int) to service_role;
grant execute on function public.notify_court_messages(jsonb) to service_role;
