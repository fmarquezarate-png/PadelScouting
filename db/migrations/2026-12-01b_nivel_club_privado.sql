/* ============================================================
   2026-12-01b · El nivel del club no se puede leer saltándose el permiso
   · player_club_json(p_player) devuelve el nivel y el ranking del club de un
     jugador SIN comprobar quién pregunta. Es una pieza interna: la usan
     get_team_club y get_my_club_levels, que sí comprueban (can_see_player_club)
     y corren con los permisos de su dueño, así que no la necesitan accesible.
   · Se le quita el permiso de llamarla directamente desde la app (/rest/v1/rpc).
   No toca datos. Se puede repetir sin romper.
   ============================================================ */
revoke execute on function public.player_club_json(bigint) from public, anon, authenticated;
