/* ============================================================
   2026-12-01 · «Nunca puedo»: bloques horarios que una persona no puede nunca
   · Cada regla es de la PERSONA (jugador) y vale para todas sus parejas.
   · dow = día de la semana (0 domingo … 6 sábado) o null = «todos los días entre semana».
   · blocks = máscara de los 4 bloques (bit0 18:00, bit1 19:15, bit2 20:30, bit3 21:45).
     Sábado y domingo no tienen bloques: su regla es el día entero (15).
   · since = primer día del mes en que se creó: se aplica de ese mes en adelante;
     los meses anteriores no cambian.
   · No borra horarios guardados: get_pair_availability los oculta al leerlos.
     Si se quita la regla, vuelve a verse lo que había.
   · La regla la ve también la pareja (get_pair_availability la devuelve en «never»).
   · Sin políticas en la tabla: solo se usa a través de las funciones de abajo.
   No elimina ni modifica datos existentes. Se puede repetir sin romper.
   ============================================================ */

create table if not exists public.availability_never (
  id bigint generated always as identity primary key,
  player_id bigint not null references public.players(id),
  dow smallint check (dow between 0 and 6),
  blocks smallint not null check (blocks between 1 and 15),
  since date not null check (since = date_trunc('month', since)::date),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (dow is null or dow between 1 and 5 or blocks = 15)
);
create unique index if not exists availability_never_uniq
  on public.availability_never (player_id, coalesce(dow, -1), blocks);

alter table public.availability_never enable row level security;
revoke all on public.availability_never from anon, authenticated;

/* Máscara de bloques que la persona NUNCA puede ese día (vista desde el mes p_month). */
create or replace function public.never_mask(p_player bigint, p_day date, p_month date)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(bit_or(n.blocks::int), 0)
  from availability_never n
  where n.player_id = p_player and n.since <= p_month
    and (n.dow = extract(dow from p_day)::int
         or (n.dow is null and extract(isodow from p_day)::int <= 5))
$$;

/* Igual que la de 2026-11-27, pero quita los bloques «nunca» y devuelve las reglas. */
create or replace function public.get_pair_availability(p_team_id bigint, p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_month date := date_trunc('month', p_month)::date; v_out jsonb;
begin
  if auth.uid() is null or not public.i_am_in_team(p_team_id) then
    raise exception 'No perteneces a esta pareja' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'player_id', pl.id,
      'name', coalesce(pl.display_name, pl.label),
      'is_me', pl.id = public.my_player_id(),
      'has_account', exists (select 1 from profiles pr where pr.player_id = pl.id),
      'status', case when s.id is null then 'pendiente' else 'marcado' end,
      'scope', case when s.team_id is not null then 'pareja' else 'general' end,
      'days', coalesce((
        select jsonb_object_agg(x.day::text, x.m) from (
          select d.day, d.blocks::int & ~public.never_mask(pl.id, d.day, v_month) as m
          from availability_days d where d.set_id = s.id
        ) x where x.m <> 0), '{}'::jsonb),
      'never', coalesce((
        select jsonb_agg(jsonb_build_object('id', n.id, 'dow', n.dow, 'blocks', n.blocks)
                         order by coalesce(n.dow, -1), n.blocks)
        from availability_never n where n.player_id = pl.id and n.since <= v_month), '[]'::jsonb)
    ) order by (pl.id = public.my_player_id()) desc, pl.id), '[]'::jsonb)
  into v_out
  from teams t
  join players pl on pl.id in (t.player_a_id, t.player_b_id)
  left join lateral (
    select s2.* from availability_sets s2
    where s2.player_id = pl.id and s2.month_start = v_month
      and (s2.team_id = t.id or s2.team_id is null)
    order by (s2.team_id is not null) desc
    limit 1
  ) s on true
  where t.id = p_team_id;
  return v_out;
end $$;

/* Añade MI regla «nunca puedo». p_dow: null (todos los días entre semana) o 0-6. */
create or replace function public.add_never_block(p_dow int, p_blocks int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me bigint := public.my_player_id(); v_id bigint;
  v_blocks int := case when p_dow in (0, 6) then 15 else p_blocks end;
begin
  if auth.uid() is null or v_me is null then
    raise exception 'Necesitas iniciar sesión y tener tu jugador asignado' using errcode = '42501';
  end if;
  if (p_dow is not null and (p_dow < 0 or p_dow > 6)) or v_blocks is null or v_blocks < 1 or v_blocks > 15 then
    raise exception 'Regla no válida' using errcode = '22023';
  end if;
  if (select count(*) from availability_never where player_id = v_me) >= 30 then
    raise exception 'Demasiadas reglas' using errcode = '22023';
  end if;
  insert into availability_never (player_id, dow, blocks, since)
    values (v_me, p_dow, v_blocks, date_trunc('month', (now() at time zone 'Europe/Madrid'))::date)
    on conflict (player_id, coalesce(dow, -1), blocks) do nothing
    returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

/* Quita una regla MÍA (vuelve a verse lo que había guardado). */
create or replace function public.delete_never_block(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.my_player_id() is null then
    raise exception 'Necesitas iniciar sesión' using errcode = '42501';
  end if;
  delete from availability_never where id = p_id and player_id = public.my_player_id();
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.never_mask(bigint, date, date) from public, anon, authenticated;
revoke execute on function public.add_never_block(int, int) from public, anon;
revoke execute on function public.delete_never_block(bigint) from public, anon;
grant execute on function public.add_never_block(int, int) to authenticated;
grant execute on function public.delete_never_block(bigint) to authenticated;
