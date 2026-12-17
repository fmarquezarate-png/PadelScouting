/* ============================================================
   2026-12-17d · Americanas: las pistas, siempre en una lista
   Si las pistas de una americana no llegaban como lista ([1, 2]), la base
   devolvía un error técnico. Ahora lo dice claro. Se puede repetir.
   ============================================================ */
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
  if v ? 'courts' and (jsonb_typeof(v->'courts') <> 'array'
      or exists (select 1 from jsonb_array_elements(v->'courts') c where jsonb_typeof(c) <> 'number')) then
    raise exception 'Las pistas de la americana van en una lista de números.'; end if;
end $$;
