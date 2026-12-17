/* ============================================================
   2026-12-17c · Americanas
   El club crea americanas (Panel del club → Americanas) y la gente se apunta
   por parejas desde la app. Cada americana lleva sus propios ajustes (plazas,
   hasta cuándo se puede borrar una pareja, quién ve los nombres, pistas que
   ocupa…); al crearla salen rellenos con los de partida del club
   (club_settings → am_defaults), que también se cambian desde la app.
   · Lista de espera: entran las N primeras parejas por orden de inscripción;
     si una se borra, sube la siguiente y se le avisa.
   · El compañero puede no tener la app: se escribe su nombre; si coincide con
     un jugador de la liga, se le avisa (si tiene cuenta).
   · Todo pasa por funciones que comprueban quién eres; las tablas no se tocan
     directamente (solo los administradores las leen).
   Se puede repetir sin romper nada.
   ============================================================ */

/* ---------- avisos: preferencia propia para «americana nueva» ---------- */
alter table public.profiles add column if not exists notify_americanas boolean not null default true;

create or replace function public.notify_targets(p_users uuid[], p_pref text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
  from push_subscriptions s join profiles p on p.user_id = s.user_id
  where s.user_id = any(p_users)
    and case p_pref when 'reminders' then p.notify_reminders when 'results' then p.notify_results
                    when 'loads' then p.notify_loads when 'americanas' then p.notify_americanas else true end;
$$;

create or replace function public.get_my_profile()
returns jsonb language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('playerId', p.id, 'label', p.label,
    'category', pr.category, 'playsMixed', pr.plays_mixed,
    'defaultKind', pr.default_kind, 'avatar', pr.avatar,
    'side', pr.side, 'hand', pr.hand, 'isAdmin', public.is_admin(),
    'notifyReminders', pr.notify_reminders, 'notifyResults', pr.notify_results, 'notifyLoads', pr.notify_loads,
    'notifyAmericanas', pr.notify_americanas)
  from profiles pr left join players p on p.id = pr.player_id
  where pr.user_id = auth.uid();
$$;

create or replace function public.update_my_profile(patch jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare v_pid bigint;
begin
  if auth.uid() is null then raise exception 'Hace falta iniciar sesión'; end if;
  if patch ? 'label' then
    select id into v_pid from players where label = patch->>'label';
    if v_pid is null then raise exception 'No encuentro a "%" en la liga', patch->>'label'; end if;
  end if;
  insert into profiles (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  begin
    update profiles set
      player_id    = case when patch ? 'label' then v_pid else player_id end,
      category     = case when patch ? 'category' then patch->>'category' else category end,
      plays_mixed  = case when patch ? 'playsMixed' then (patch->>'playsMixed')::boolean else plays_mixed end,
      default_kind = case when patch ? 'defaultKind' then patch->>'defaultKind' else default_kind end,
      avatar       = case when patch ? 'avatar' then nullif(patch->>'avatar', '') else avatar end,
      side         = case when patch ? 'side' then nullif(patch->>'side', '') else side end,
      hand         = case when patch ? 'hand' then nullif(patch->>'hand', '') else hand end,
      notify_reminders = case when patch ? 'notifyReminders' then (patch->>'notifyReminders')::boolean else notify_reminders end,
      notify_results   = case when patch ? 'notifyResults' then (patch->>'notifyResults')::boolean else notify_results end,
      notify_loads     = case when patch ? 'notifyLoads' then (patch->>'notifyLoads')::boolean else notify_loads end,
      notify_americanas = case when patch ? 'notifyAmericanas' then (patch->>'notifyAmericanas')::boolean else notify_americanas end,
      updated_at   = now()
    where user_id = auth.uid();
  exception when unique_violation then
    raise exception 'JUGADOR_OCUPADO: % ya está vinculado a otra cuenta. Cada jugador de la liga solo puede tener una. Si eres tú, escribe al administrador.', patch->>'label';
  end;
  return get_my_profile();
end $$;

/* ---------- ajustes: los de partida de una americana nueva ---------- */
create or replace function public.club_settings_defaults()
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('courts', 10, 'court_names', '[]'::jsonb, 'match_minutes', 75, 'reminder_hour', 20,
    'am_defaults', jsonb_build_object('minutes', 120, 'pairs', 16, 'format', 'Pozo', 'category', 'mixta',
      'levels', '', 'price', '', 'cancel_hours', 24, 'names_visible', 'todos'));
$$;

/* Valida los ajustes de una americana (los de partida o los de una en concreto). */
create or replace function public.am_check_fields(v jsonb)
returns void language plpgsql immutable set search_path = public as $$
declare n int;
begin
  if v is null or jsonb_typeof(v) <> 'object' then raise exception 'Faltan los datos de la americana.'; end if;
  if v ? 'minutes' then n := (v->>'minutes')::int;
    if n is null or n < 30 or n > 480 then raise exception 'La duración va de 30 a 480 minutos.'; end if; end if;
  if v ? 'pairs' then n := (v->>'pairs')::int;
    if n is null or n < 2 or n > 64 then raise exception 'Las plazas van de 2 a 64 parejas.'; end if; end if;
  if v ? 'cancel_hours' then n := (v->>'cancel_hours')::int;
    if n is null or n < 0 or n > 168 then raise exception 'El plazo para borrarse va de 0 a 168 horas.'; end if; end if;
  if v ? 'names_visible' and coalesce(v->>'names_visible', '') not in ('todos', 'apuntados', 'admins') then
    raise exception 'Quién ve los nombres: todos, apuntados o admins.'; end if;
  if v ? 'category' and coalesce(v->>'category', '') not in ('mixta', 'masculina', 'femenina', 'libre') then
    raise exception 'Categoría: mixta, masculina, femenina o libre.'; end if;
  if length(coalesce(v->>'format', '')) > 40 or length(coalesce(v->>'levels', '')) > 60 or length(coalesce(v->>'price', '')) > 30 then
    raise exception 'Formato, niveles o precio demasiado largos.'; end if;
end $$;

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
    elsif k = 'am_defaults' then
      perform public.am_check_fields(v);
      v := (public.club_settings_defaults() -> 'am_defaults') || v;
    else
      raise exception 'Ajuste desconocido: %', k;
    end if;
    insert into club_settings (key, value, updated_by, updated_at) values (k, v, auth.uid(), now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  end loop;
  return public.club_settings();
end $$;

/* ---------- tablas ---------- */
create table if not exists public.americanas (
  id bigserial primary key,
  title text not null check (length(btrim(title)) between 1 and 60),
  starts_at timestamptz not null,
  minutes int not null default 120 check (minutes between 30 and 480),
  format text not null default '' check (length(format) <= 40),
  category text not null default 'mixta' check (category in ('mixta', 'masculina', 'femenina', 'libre')),
  levels text not null default '' check (length(levels) <= 60),
  price text not null default '' check (length(price) <= 30),
  note text not null default '' check (length(note) <= 500),
  pairs int not null default 16 check (pairs between 2 and 64),
  courts smallint[] not null default '{}',
  cancel_hours int not null default 24 check (cancel_hours between 0 and 168),
  names_visible text not null default 'todos' check (names_visible in ('todos', 'apuntados', 'admins')),
  status text not null default 'abierta' check (status in ('abierta', 'cerrada', 'cancelada')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists americanas_starts on public.americanas (starts_at);

create table if not exists public.americana_entries (
  id bigserial primary key,
  americana_id bigint not null references public.americanas(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,      /* quien se apuntó (null: lo apuntó el club a mano) */
  registered_by uuid references auth.users(id) on delete set null,
  p1_label text not null check (length(btrim(p1_label)) between 1 and 60),
  p2_label text not null check (length(btrim(p2_label)) between 1 and 60),
  p1_player_id bigint references public.players(id) on delete set null,
  p2_player_id bigint references public.players(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists americana_entries_am on public.americana_entries (americana_id, created_at, id);

alter table public.americanas enable row level security;
alter table public.americana_entries enable row level security;
drop policy if exists "americanas: admin lee" on public.americanas;
create policy "americanas: admin lee" on public.americanas for select to authenticated using (public.is_admin());
drop policy if exists "inscripciones: admin lee" on public.americana_entries;
create policy "inscripciones: admin lee" on public.americana_entries for select to authenticated using (public.is_admin());

/* ---------- piezas internas ---------- */
create or replace function public.am_when(p_at timestamptz, p_minutes int)
returns text language sql immutable set search_path = public as $$
  select (array['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'])[extract(dow from p_at at time zone 'Europe/Madrid')::int + 1]
    || ' ' || extract(day from p_at at time zone 'Europe/Madrid')::int || ' '
    || (array['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'])[extract(month from p_at at time zone 'Europe/Madrid')::int]
    || ' · ' || to_char(p_at at time zone 'Europe/Madrid', 'HH24:MI')
    || '–' || to_char((p_at + make_interval(mins => p_minutes)) at time zone 'Europe/Madrid', 'HH24:MI');
$$;

/* Las inscripciones de una americana que están dentro (no en lista de espera). */
create or replace function public.am_inside(p_id bigint)
returns bigint[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from (
    select e.id from americana_entries e where e.americana_id = p_id
    order by e.created_at, e.id limit (select pairs from americanas where id = p_id)) x;
$$;

/* Las cuentas de una inscripción: quien se apuntó y los dos jugadores, si tienen cuenta. */
create or replace function public.am_entry_users(p_entry bigint)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct u), '{}') from (
    select e.user_id u from americana_entries e where e.id = p_entry and e.user_id is not null
    union all
    select pr.user_id from americana_entries e join profiles pr on pr.player_id in (e.p1_player_id, e.p2_player_id)
    where e.id = p_entry) x where u is not null;
$$;

create or replace function public.am_all_users(p_id bigint, p_only_inside boolean)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct u), '{}') from (
    select unnest(public.am_entry_users(e.id)) u from americana_entries e
    where e.americana_id = p_id and (not p_only_inside or e.id = any(public.am_inside(p_id)))) x;
$$;

create or replace function public.am_player_by_name(p_name text)
returns bigint language sql stable security definer set search_path = public as $$
  select id from players where lower(btrim(label)) = lower(btrim(p_name)) order by id limit 1;
$$;

/* Tras borrar o ampliar: a quien acaba de entrar desde la lista de espera, se le avisa. */
create or replace function public.am_promote_notice(p_id bigint, p_before bigint[])
returns void language plpgsql security definer set search_path = public as $$
declare ids bigint[];
begin
  select coalesce(array_agg(x), '{}') into ids from unnest(public.am_inside(p_id)) x where not (x = any(p_before));
  if array_length(ids, 1) > 0 then
    perform notify_call(jsonb_build_object('type', 'am', 'event', 'promoted', 'id', p_id, 'entries', to_jsonb(ids), 'actor', auth.uid()));
  end if;
end $$;

/* Lo que ve cada uno de una americana. Los nombres, según la americana: todos,
   solo los apuntados o solo los administradores (tu propia pareja, siempre). */
create or replace function public.am_json(p_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a americanas; adm boolean := public.is_admin(); myp bigint; mine_id bigint; see boolean; out jsonb;
begin
  select * into a from americanas where id = p_id;
  if not found then return null; end if;
  select player_id into myp from profiles where user_id = auth.uid();
  select e.id into mine_id from americana_entries e
  where e.americana_id = p_id and (e.user_id = auth.uid() or (myp is not null and myp in (e.p1_player_id, e.p2_player_id)))
  order by e.created_at, e.id limit 1;
  see := adm or a.names_visible = 'todos' or (a.names_visible = 'apuntados' and mine_id is not null);
  with e as (
    select x.*, row_number() over (order by x.created_at, x.id) pos from americana_entries x where x.americana_id = p_id
  )
  select jsonb_build_object(
    'id', a.id, 'title', a.title, 'startsAt', a.starts_at, 'minutes', a.minutes, 'format', a.format,
    'category', a.category, 'levels', a.levels, 'price', a.price, 'note', a.note, 'pairs', a.pairs,
    'courts', to_jsonb(a.courts), 'cancelHours', a.cancel_hours, 'namesVisible', a.names_visible, 'status', a.status,
    'leaveUntil', case when a.cancel_hours > 0 then a.starts_at - make_interval(hours => a.cancel_hours) else a.starts_at end,
    'canSeeNames', see,
    'taken', (select count(*) from e where pos <= a.pairs),
    'waiting', (select count(*) from e where pos > a.pairs),
    'mine', (select jsonb_build_object('id', id, 'pos', pos, 'waiting', pos > a.pairs, 'p1', p1_label, 'p2', p2_label,
               'iRegistered', user_id = auth.uid())
             from e where id = mine_id),
    'entries', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'pos', pos, 'waiting', pos > a.pairs, 'mine', id is not distinct from mine_id, 'manual', user_id is null,
        'p1', case when see or id = mine_id then p1_label end,
        'p2', case when see or id = mine_id then p2_label end) order by pos) from e), '[]'::jsonb)
  ) into out;
  return out;
end $$;

/* ---------- jugadores ---------- */

/* Las próximas americanas (y las de hoy). Los administradores ven también las
   canceladas y las del último mes. */
create or replace function public.am_list()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare adm boolean := public.is_admin();
begin
  if auth.uid() is null then raise exception 'Hace falta iniciar sesión'; end if;
  return coalesce((select jsonb_agg(public.am_json(a.id) order by a.starts_at) from americanas a
    where case when adm then a.starts_at >= now() - interval '30 days'
               else a.status <> 'cancelada' and a.starts_at + make_interval(mins => a.minutes) >= now() end), '[]'::jsonb);
end $$;

create or replace function public.am_join(p_id bigint, p_partner text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a americanas; myp bigint; my_label text; pp bigint; partner text := btrim(coalesce(p_partner, '')); eid bigint;
begin
  if auth.uid() is null then raise exception 'Hace falta iniciar sesión'; end if;
  select * into a from americanas where id = p_id for update;
  if not found then raise exception 'Esa americana ya no existe.'; end if;
  if a.status = 'cancelada' then raise exception 'Esta americana se ha cancelado.'; end if;
  if a.status <> 'abierta' then raise exception 'Las inscripciones están cerradas. Si queréis entrar, hablad con el club.'; end if;
  if a.starts_at <= now() then raise exception 'Esta americana ya ha empezado.'; end if;
  select pr.player_id, p.label into myp, my_label from profiles pr left join players p on p.id = pr.player_id where pr.user_id = auth.uid();
  if my_label is null then raise exception 'Primero dinos quién eres en «Mi perfil» (tu nombre en la liga).'; end if;
  if length(partner) < 2 or length(partner) > 60 then raise exception 'Escribe el nombre de tu pareja.'; end if;
  pp := public.am_player_by_name(partner);
  if pp is not null and pp = myp then raise exception 'Tu pareja no puedes ser tú.'; end if;
  if exists (select 1 from americana_entries e where e.americana_id = p_id
             and (e.user_id = auth.uid() or myp in (e.p1_player_id, e.p2_player_id))) then
    raise exception 'Ya estás apuntado en esta americana.';
  end if;
  if pp is not null and exists (select 1 from americana_entries e where e.americana_id = p_id and pp in (e.p1_player_id, e.p2_player_id)) then
    raise exception '% ya está apuntado en esta americana con otra pareja.', partner;
  end if;
  insert into americana_entries (americana_id, user_id, registered_by, p1_label, p2_label, p1_player_id, p2_player_id)
  values (p_id, auth.uid(), auth.uid(), my_label, coalesce((select label from players where id = pp), partner), myp, pp)
  returning id into eid;
  if pp is not null then
    perform notify_call(jsonb_build_object('type', 'am', 'event', 'partner', 'id', p_id, 'entry', eid, 'actor', auth.uid()));
  end if;
  return public.am_json(p_id);
end $$;

create or replace function public.am_leave(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a americanas; myp bigint; eid bigint; before bigint[];
begin
  if auth.uid() is null then raise exception 'Hace falta iniciar sesión'; end if;
  select * into a from americanas where id = p_id for update;
  if not found then raise exception 'Esa americana ya no existe.'; end if;
  select player_id into myp from profiles where user_id = auth.uid();
  select x.id into eid from americana_entries x where x.americana_id = p_id
    and (x.user_id = auth.uid() or (myp is not null and myp in (x.p1_player_id, x.p2_player_id)))
  order by x.created_at, x.id limit 1;
  if eid is null then raise exception 'No estás apuntado en esta americana.'; end if;
  before := public.am_inside(p_id);
  /* En lista de espera, uno se puede borrar siempre; dentro, hasta el plazo de esta americana. */
  if eid = any(before) and now() > a.starts_at - make_interval(hours => a.cancel_hours) then
    raise exception 'Ya no podéis borraros desde la app: faltan menos de % h. Hablad con el club.', a.cancel_hours;
  end if;
  delete from americana_entries where id = eid;
  perform public.am_promote_notice(p_id, before);
  return public.am_json(p_id);
end $$;

/* ---------- administradores ---------- */
create or replace function public.am_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := public.club_setting('am_defaults'); v jsonb; a americanas; nid bigint; before bigint[];
  maxc int := (public.club_setting('courts') #>> '{}')::int; cs smallint[]; old_at timestamptz;
begin
  perform public.admin_check();
  perform public.am_check_fields(p);
  if p ? 'id' and p->>'id' is not null then
    select * into a from americanas where id = (p->>'id')::bigint for update;
    if not found then raise exception 'Esa americana ya no existe.'; end if;
    v := jsonb_build_object('title', a.title, 'starts_at', a.starts_at, 'minutes', a.minutes, 'format', a.format,
      'category', a.category, 'levels', a.levels, 'price', a.price, 'note', a.note, 'pairs', a.pairs,
      'courts', to_jsonb(a.courts), 'cancel_hours', a.cancel_hours, 'names_visible', a.names_visible) || p;
  else
    v := coalesce(d, '{}'::jsonb) || jsonb_build_object('note', '', 'courts', '[]'::jsonb) || p;
  end if;
  if length(btrim(coalesce(v->>'title', ''))) = 0 then raise exception 'Ponle un nombre a la americana.'; end if;
  if v->>'starts_at' is null then raise exception 'Falta el día y la hora.'; end if;
  if length(coalesce(v->>'note', '')) > 500 then raise exception 'La nota es demasiado larga (máximo 500 letras).'; end if;
  select coalesce(array_agg(distinct (c #>> '{}')::smallint order by (c #>> '{}')::smallint), '{}') into cs
  from jsonb_array_elements(coalesce(v->'courts', '[]'::jsonb)) c;
  if exists (select 1 from unnest(cs) c where c < 1 or c > maxc) then raise exception 'El club tiene % pistas.', maxc; end if;
  if a.id is null then
    if (v->>'starts_at')::timestamptz <= now() then raise exception 'La fecha tiene que ser futura.'; end if;
    insert into americanas (title, starts_at, minutes, format, category, levels, price, note, pairs, courts, cancel_hours, names_visible, created_by)
    values (btrim(v->>'title'), (v->>'starts_at')::timestamptz, (v->>'minutes')::int, coalesce(v->>'format', ''), v->>'category',
      coalesce(v->>'levels', ''), coalesce(v->>'price', ''), coalesce(v->>'note', ''), (v->>'pairs')::int, cs,
      (v->>'cancel_hours')::int, v->>'names_visible', auth.uid())
    returning id into nid;
    perform notify_call(jsonb_build_object('type', 'am', 'event', 'new', 'id', nid, 'actor', auth.uid()));
  else
    nid := a.id; old_at := a.starts_at;
    before := public.am_inside(nid);
    update americanas set title = btrim(v->>'title'), starts_at = (v->>'starts_at')::timestamptz, minutes = (v->>'minutes')::int,
      format = coalesce(v->>'format', ''), category = v->>'category', levels = coalesce(v->>'levels', ''),
      price = coalesce(v->>'price', ''), note = coalesce(v->>'note', ''), pairs = (v->>'pairs')::int, courts = cs,
      cancel_hours = (v->>'cancel_hours')::int, names_visible = v->>'names_visible', updated_at = now()
    where id = nid;
    if old_at is distinct from (v->>'starts_at')::timestamptz then
      perform notify_call(jsonb_build_object('type', 'am', 'event', 'moved', 'id', nid, 'actor', auth.uid()));
    end if;
    perform public.am_promote_notice(nid, before);
  end if;
  return public.am_json(nid);
end $$;

create or replace function public.am_set_status(p_id bigint, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare old text;
begin
  perform public.admin_check();
  if p_status not in ('abierta', 'cerrada', 'cancelada') then raise exception 'Estado: abierta, cerrada o cancelada.'; end if;
  select status into old from americanas where id = p_id for update;
  if old is null then raise exception 'Esa americana ya no existe.'; end if;
  update americanas set status = p_status, updated_at = now() where id = p_id;
  if p_status = 'cancelada' and old <> 'cancelada' then
    perform notify_call(jsonb_build_object('type', 'am', 'event', 'cancelled', 'id', p_id, 'actor', auth.uid()));
  end if;
  return public.am_json(p_id);
end $$;

/* El club apunta a una pareja a mano (por ejemplo, quien no tiene la app). */
create or replace function public.am_entry_add(p_id bigint, p_p1 text, p_p2 text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a1 text := btrim(coalesce(p_p1, '')); a2 text := btrim(coalesce(p_p2, '')); i1 bigint; i2 bigint;
begin
  perform public.admin_check();
  perform 1 from americanas where id = p_id for update;
  if not found then raise exception 'Esa americana ya no existe.'; end if;
  if length(a1) < 2 or length(a2) < 2 or length(a1) > 60 or length(a2) > 60 then raise exception 'Escribe los dos nombres de la pareja.'; end if;
  i1 := public.am_player_by_name(a1); i2 := public.am_player_by_name(a2);
  if exists (select 1 from americana_entries e where e.americana_id = p_id and
             ((i1 is not null and i1 in (e.p1_player_id, e.p2_player_id)) or (i2 is not null and i2 in (e.p1_player_id, e.p2_player_id)))) then
    raise exception 'Alguno de los dos ya está apuntado en esta americana.';
  end if;
  insert into americana_entries (americana_id, user_id, registered_by, p1_label, p2_label, p1_player_id, p2_player_id)
  values (p_id, null, auth.uid(), coalesce((select label from players where id = i1), a1), coalesce((select label from players where id = i2), a2), i1, i2);
  return public.am_json(p_id);
end $$;

create or replace function public.am_entry_remove(p_entry bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare aid bigint; before bigint[];
begin
  perform public.admin_check();
  select americana_id into aid from americana_entries where id = p_entry;
  if aid is null then raise exception 'Esa pareja ya no está apuntada.'; end if;
  perform 1 from americanas where id = aid for update;
  before := public.am_inside(aid);
  delete from americana_entries where id = p_entry;
  perform public.am_promote_notice(aid, before);
  return public.am_json(aid);
end $$;

/* Para «Pistas de la semana»: las americanas que ocupan pistas esa semana. */
create or replace function public.club_week_americanas(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.admin_check();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'at', starts_at, 'minutes', minutes,
      'courts', to_jsonb(courts)) order by starts_at)
    from americanas where status <> 'cancelada'
      and (starts_at at time zone 'Europe/Madrid')::date between p_from and p_to), '[]'::jsonb);
end $$;

/* ---------- avisos ---------- */
create or replace function public.notify_am_messages(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a americanas; ev text := p->>'event'; actor uuid := nullif(p->>'actor', '')::uuid; e americana_entries;
  w text; out jsonb := '[]'::jsonb; users uuid[]; x bigint; free int;
begin
  select * into a from americanas where id = (p->>'id')::bigint;
  if not found then return out; end if;
  w := public.am_when(a.starts_at, a.minutes);
  if ev = 'new' then
    select coalesce(array_agg(user_id), '{}') into users from profiles where user_id is distinct from actor;
    out := jsonb_build_array(jsonb_build_object('targets', notify_targets(users, 'americanas'),
      'title', 'Nueva americana: ' || a.title,
      'body', w || case when a.format <> '' then ' · ' || a.format else '' end || ' · ' || a.pairs || ' parejas. Apuntaos desde la app.',
      'url', './#torneos'));
  elsif ev = 'partner' then
    select * into e from americana_entries where id = (p->>'entry')::bigint;
    if found then
      select coalesce(array_agg(pr.user_id), '{}') into users from profiles pr
      where pr.player_id = e.p2_player_id and pr.user_id is distinct from actor;
      out := jsonb_build_array(jsonb_build_object('targets', notify_targets(users, 'am'),
        'title', 'Te han apuntado a ' || a.title,
        'body', e.p1_label || ' os ha apuntado como pareja. ' || w || '.', 'url', './#torneos'));
    end if;
  elsif ev = 'promoted' then
    for x in select (jsonb_array_elements_text(p->'entries'))::bigint loop
      out := out || jsonb_build_array(jsonb_build_object('targets', notify_targets(public.am_entry_users(x), 'am'),
        'title', '¡Entráis en ' || a.title || '!',
        'body', 'Se ha liberado una plaza: ya no estáis en lista de espera. ' || w || '.', 'url', './#torneos'));
    end loop;
  elsif ev = 'cancelled' then
    out := jsonb_build_array(jsonb_build_object('targets', notify_targets(
        array(select unnest(public.am_all_users(a.id, false)) except select actor), 'am'),
      'title', 'Cancelada: ' || a.title, 'body', 'El club ha cancelado la americana del ' || w || '.', 'url', './#torneos'));
  elsif ev = 'moved' then
    out := jsonb_build_array(jsonb_build_object('targets', notify_targets(
        array(select unnest(public.am_all_users(a.id, false)) except select actor), 'am'),
      'title', 'Cambio en ' || a.title, 'body', 'Nueva fecha: ' || w || '.', 'url', './#torneos'));
  end if;
  return out;
end $$;

/* Recordatorios de la víspera: partidos de liga (como antes) y, ahora, americanas. */
create or replace function public.notify_reminder_messages()
returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb := '[]'::jsonb; x record; users uuid[]; k text;
begin
  for x in
    select f.id, f.scheduled_at, coalesce(t.label, f.rival_label) as rival, r.my_team_id
    from fixtures f join rounds r on r.id = f.round_id
    left join teams t on t.id = f.rival_team_id
    where r.status = 'en_curso' and f.status = 'pendiente' and f.scheduled_at is not null
      and (f.scheduled_at at time zone 'Europe/Madrid')::date = ((now() at time zone 'Europe/Madrid')::date + 1)
  loop
    k := 'reminder:' || x.id || ':' || to_char(x.scheduled_at at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI');
    continue when exists (select 1 from push_log where key = k);
    insert into push_log (key) values (k);
    select array_agg(distinct pr.user_id) into users
    from profiles pr join teams t on pr.player_id in (t.player_a_id, t.player_b_id) where t.id = x.my_team_id;
    out := out || jsonb_build_array(jsonb_build_object(
      'targets', notify_targets(coalesce(users, '{}'), 'reminders'),
      'title', 'Mañana juegas',
      'body', 'Contra ' || x.rival || ' a las ' || to_char(x.scheduled_at at time zone 'Europe/Madrid', 'HH24:MI') || '. Repasa el rival antes.',
      'url', './#estemes'));
  end loop;
  for x in
    select a.id, a.title, a.starts_at, a.minutes from americanas a
    where a.status <> 'cancelada'
      and (a.starts_at at time zone 'Europe/Madrid')::date = ((now() at time zone 'Europe/Madrid')::date + 1)
  loop
    k := 'am-reminder:' || x.id || ':' || to_char(x.starts_at at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI');
    continue when exists (select 1 from push_log where key = k);
    insert into push_log (key) values (k);
    out := out || jsonb_build_array(jsonb_build_object(
      'targets', notify_targets(public.am_all_users(x.id, true), 'reminders'),
      'title', 'Mañana: ' || x.title,
      'body', public.am_when(x.starts_at, x.minutes) || '. ¡A por todas!', 'url', './#torneos'));
  end loop;
  return out;
end $$;

/* ---------- permisos ---------- */
revoke all on function public.am_check_fields(jsonb) from public, anon;
revoke all on function public.am_when(timestamptz, int) from public, anon;
revoke all on function public.am_inside(bigint) from public, anon, authenticated;
revoke all on function public.am_entry_users(bigint) from public, anon, authenticated;
revoke all on function public.am_all_users(bigint, boolean) from public, anon, authenticated;
revoke all on function public.am_player_by_name(text) from public, anon, authenticated;
revoke all on function public.am_promote_notice(bigint, bigint[]) from public, anon, authenticated;
revoke all on function public.am_json(bigint) from public, anon, authenticated;
revoke all on function public.am_list() from public, anon;
revoke all on function public.am_join(bigint, text) from public, anon;
revoke all on function public.am_leave(bigint) from public, anon;
revoke all on function public.am_save(jsonb) from public, anon;
revoke all on function public.am_set_status(bigint, text) from public, anon;
revoke all on function public.am_entry_add(bigint, text, text) from public, anon;
revoke all on function public.am_entry_remove(bigint) from public, anon;
revoke all on function public.club_week_americanas(date, date) from public, anon;
revoke all on function public.notify_am_messages(jsonb) from public, anon, authenticated;
revoke all on function public.notify_reminder_messages() from public, anon, authenticated;
grant execute on function public.am_list(), public.am_join(bigint, text), public.am_leave(bigint), public.am_save(jsonb),
  public.am_set_status(bigint, text), public.am_entry_add(bigint, text, text), public.am_entry_remove(bigint),
  public.club_week_americanas(date, date) to authenticated;
grant execute on function public.notify_am_messages(jsonb), public.notify_reminder_messages(), public.am_entry_users(bigint),
  public.am_all_users(bigint, boolean), public.am_inside(bigint) to service_role;
