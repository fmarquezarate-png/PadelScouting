/* ============================================================
   Fase 2 · administradores desde la app y pistas asignadas por el club
   · admin_list / admin_add / admin_remove: solo administradores; nunca se
     queda el club sin ninguno.
   · court_assignments: la pista (1–10) de un partido = dos parejas + fecha y hora
     exactas. Si una pareja cambia la fecha, la pista se libera (trigger) y se avisa.
   · club_week_matches / set_court: la pantalla «Pistas de la semana» (solo admin).
   · get_my_round devuelve también la pista de cada partido.
   · notify_court_messages: textos de los avisos (los envía la función notify, tipo «court»).
   Se puede repetir sin romper nada. No borra ni pisa datos.
   ============================================================ */

/* ---------- administradores ---------- */
create or replace function public.admin_check()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Solo para administradores.'; end if;
end $$;

create or replace function public.admin_list()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
begin
  perform public.admin_check();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'userId', a.user_id, 'email', u.email,
      'name', (select pl.label from profiles pr join players pl on pl.id = pr.player_id where pr.user_id = a.user_id),
      'me', a.user_id = auth.uid()) order by a.created_at)
    from admins a left join auth.users u on u.id = a.user_id), '[]'::jsonb);
end $$;

create or replace function public.admin_add(p_email text)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  perform public.admin_check();
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then
    raise exception 'No hay ninguna cuenta con ese correo. Primero tiene que entrar una vez en la app.';
  end if;
  insert into admins (user_id) values (uid) on conflict do nothing;
  return public.admin_list();
end $$;

create or replace function public.admin_remove(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
begin
  perform public.admin_check();
  if (select count(*) from admins) <= 1 then
    raise exception 'No se puede quitar al último administrador: el club se quedaría sin ninguno.';
  end if;
  delete from admins where user_id = p_user;
  return public.admin_list();
end $$;

/* ---------- pistas ---------- */
create table if not exists public.court_assignments (
  id bigserial primary key,
  team_lo bigint not null references public.teams(id),
  team_hi bigint not null references public.teams(id),
  scheduled_at timestamptz not null,
  court smallint not null check (court between 1 and 10),
  assigned_by uuid,
  assigned_at timestamptz not null default now(),
  constraint court_pair_order check (team_lo < team_hi),
  constraint court_unique unique (team_lo, team_hi, scheduled_at)
);
alter table public.court_assignments enable row level security;
revoke all on public.court_assignments from anon;
/* Leer: el admin, todo; cada jugador, las de sus parejas. Escribir: solo con set_court. */
drop policy if exists "pistas: admin lee" on public.court_assignments;
create policy "pistas: admin lee" on public.court_assignments for select to authenticated
  using ((select public.is_admin()));
drop policy if exists "pistas: jugador lee las suyas" on public.court_assignments;
create policy "pistas: jugador lee las suyas" on public.court_assignments for select to authenticated
  using (team_lo in (select public.my_team_ids()) or team_hi in (select public.my_team_ids()));

create or replace function public.court_for(p_a bigint, p_b bigint, p_at timestamptz)
returns smallint language sql stable security definer set search_path = public as $$
  select court from court_assignments
  where p_a is not null and p_b is not null and p_at is not null
    and team_lo = least(p_a, p_b) and team_hi = greatest(p_a, p_b) and scheduled_at = p_at;
$$;
revoke all on function public.court_for(bigint, bigint, timestamptz) from public, anon;
grant execute on function public.court_for(bigint, bigint, timestamptz) to authenticated;

/* La ronda, ahora con la pista de cada partido. */
create or replace function public.get_my_round(season_slug text)
returns jsonb language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', r.id, 'label', r.label, 'monthStart', r.month_start, 'leagueMonth', r.league_month,
    'group', r.group_number, 'myTeamId', r.my_team_id, 'status', r.status, 'source', r.source,
    'season', rs.slug, 'shared', r.user_id <> auth.uid(),
    'fixtures', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'rivalTeamId', f.rival_team_id, 'rivalLabel', f.rival_label,
        'scheduledAt', f.scheduled_at, 'status', f.status, 'sets', f.sets,
        'resultAt', f.result_at, 'recordId', f.record_id, 'confirmed', f.confirmed, 'updatedAt', f.updated_at,
        'court', public.court_for(r.my_team_id, f.rival_team_id, f.scheduled_at)) order by f.id)
      from fixtures f where f.round_id = r.id), '[]'::jsonb))
  from rounds r
  join seasons rs on rs.id = r.season_id
  join seasons s on s.slug = season_slug and s.kind = rs.kind
  where r.status = 'en_curso'
    and (r.user_id = auth.uid() or r.my_team_id in (select public.my_team_ids()))
  order by r.updated_at desc nulls last, r.created_at desc limit 1;
$$;

/* Los partidos con fecha entre dos días (hora de España), cada uno una vez. */
create or replace function public.club_week_matches(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.admin_check();
  return coalesce((
    with fx as (
      select f.id, f.scheduled_at, f.status, f.sets, f.rival_team_id, f.rival_label, r.my_team_id, s.kind,
             /* least/greatest se saltan los null: sin rival identificado no hay par. */
             case when f.rival_team_id is null then null else least(r.my_team_id, f.rival_team_id) end lo,
             case when f.rival_team_id is null then null else greatest(r.my_team_id, f.rival_team_id) end hi
      from fixtures f join rounds r on r.id = f.round_id join seasons s on s.id = r.season_id
      where r.status = 'en_curso' and f.scheduled_at is not null
        and (f.scheduled_at at time zone 'Europe/Madrid')::date between p_from and p_to
    ), g as (
      select lo, hi, scheduled_at, min(kind) kind, min(id) fixture_id, bool_or(status <> 'pendiente') played,
             min(my_team_id) a_team, min(rival_team_id) b_team, min(rival_label) b_label
      from fx group by lo, hi, scheduled_at, case when hi is null then id end
    )
    select jsonb_agg(jsonb_build_object(
      'lo', g.lo, 'hi', g.hi, 'at', g.scheduled_at, 'kind', g.kind, 'played', g.played,
      'assignable', g.hi is not null,
      'a', (select label from teams where id = coalesce(g.lo, g.a_team)),
      'b', coalesce((select label from teams where id = g.hi), g.b_label),
      'court', public.court_for(g.lo, g.hi, g.scheduled_at),
      /* Otras fechas que tiene apuntadas el mismo partido (la otra pareja puso otra). */
      'otherTimes', (select coalesce(jsonb_agg(distinct f2.scheduled_at), '[]'::jsonb)
        from fixtures f2 join rounds r2 on r2.id = f2.round_id
        where g.hi is not null and r2.status = 'en_curso' and f2.scheduled_at is not null
          and f2.scheduled_at <> g.scheduled_at
          and least(r2.my_team_id, f2.rival_team_id) = g.lo and greatest(r2.my_team_id, f2.rival_team_id) = g.hi)
    ) order by g.scheduled_at)
    from g), '[]'::jsonb);
end $$;

create or replace function public.set_court(p_lo bigint, p_hi bigint, p_at timestamptz, p_court smallint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lo bigint := least(p_lo, p_hi); hi bigint := greatest(p_lo, p_hi); old smallint;
begin
  perform public.admin_check();
  if lo is null or hi is null or p_at is null then raise exception 'Faltan las parejas o la fecha del partido.'; end if;
  if p_court is not null and (p_court < 1 or p_court > 10) then raise exception 'La pista va de la 1 a la 10.'; end if;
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

/* Si una pareja cambia la fecha de un partido con pista, la pista se libera y se avisa. */
create or replace function public.trg_fixture_court_free()
returns trigger language plpgsql security definer set search_path = public as $$
declare t bigint; c smallint;
begin
  if old.scheduled_at is null or old.rival_team_id is null or old.scheduled_at is not distinct from new.scheduled_at then
    return null;
  end if;
  select my_team_id into t from rounds where id = new.round_id;
  delete from court_assignments
  where team_lo = least(t, old.rival_team_id) and team_hi = greatest(t, old.rival_team_id) and scheduled_at = old.scheduled_at
  returning court into c;
  if c is not null then
    perform notify_call(jsonb_build_object('type', 'court', 'event', 'freed',
      'lo', least(t, old.rival_team_id), 'hi', greatest(t, old.rival_team_id), 'at', old.scheduled_at,
      'newAt', new.scheduled_at, 'court', c, 'mover', t, 'actor', auth.uid()));
  end if;
  return null;
end $$;
drop trigger if exists fixture_court_free on public.fixtures;
create trigger fixture_court_free after update of scheduled_at on public.fixtures
  for each row execute function public.trg_fixture_court_free();

/* ---------- textos de los avisos ---------- */
create or replace function public.court_when(p_at timestamptz)
returns text language sql immutable set search_path = public as $$
  select (array['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'])[extract(dow from p_at at time zone 'Europe/Madrid')::int + 1]
    || ' ' || extract(day from p_at at time zone 'Europe/Madrid')::int
    || ' · ' || to_char(p_at at time zone 'Europe/Madrid', 'HH24:MI');
$$;

create or replace function public.team_users(p_team bigint)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct pr.user_id), '{}') from profiles pr
  join teams t on pr.player_id in (t.player_a_id, t.player_b_id) where t.id = p_team;
$$;

create or replace function public.notify_court_messages(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare lo bigint := (p->>'lo')::bigint; hi bigint := (p->>'hi')::bigint; ev text := p->>'event';
  at timestamptz := (p->>'at')::timestamptz; c text := p->>'court'; actor uuid := nullif(p->>'actor', '')::uuid;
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

/* Lo que solo usa la base o la función de avisos no se abre a nadie más. */
revoke all on function public.notify_court_messages(jsonb) from public, anon, authenticated;
revoke all on function public.team_users(bigint) from public, anon, authenticated;
revoke all on function public.trg_fixture_court_free() from public, anon, authenticated;
revoke all on function public.admin_check() from public, anon;
revoke all on function public.admin_list() from public, anon;
revoke all on function public.admin_add(text) from public, anon;
revoke all on function public.admin_remove(uuid) from public, anon;
revoke all on function public.club_week_matches(date, date) from public, anon;
revoke all on function public.set_court(bigint, bigint, timestamptz, smallint) from public, anon;
grant execute on function public.admin_list(), public.admin_add(text), public.admin_remove(uuid),
  public.club_week_matches(date, date), public.set_court(bigint, bigint, timestamptz, smallint) to authenticated;
grant execute on function public.notify_court_messages(jsonb), public.team_users(bigint) to service_role;
