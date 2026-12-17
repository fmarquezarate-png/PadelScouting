# Changelog

Todos los cambios relevantes de PADEL SCOUTING se documentan en este archivo.
Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Unreleased]

### Security
- **Nivel del club privado de verdad**: `player_club_json` (pieza interna) se podía llamar directamente y devolvía el
  nivel de cualquier jugador sin comprobar permiso. Ya solo se usa a través de `get_team_club` / `get_my_club_levels`,
  que sí comprueban. Migración `2026-12-01b_nivel_club_privado.sql` (aplicada con el conector). La app no cambia.
- **¿Olvidaste la contraseña?** en el formulario de entrar: correo con enlace → ventana «Contraseña nueva». No revela
  si un email tiene cuenta. Si el enlace caducó, ofrece pedir otro.
- **Mi perfil → Seguridad → Cambiar contraseña**: pide la actual, la nueva dos veces (mínimo 8 caracteres, distinta).
- **Cabeceras de seguridad** (`vercel.json`): CSP estricta (solo código propio; el script del tema por su huella),
  no se puede meter en otra web, HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP.
- `docs/seguridad.md`: qué control de la ISO 27001 cubre cada cosa y qué queda fuera de la app.
- `test/qa-seguridad.js` + `test/serve-headers.py` (sirve en local con las cabeceras de Vercel).

### Added
- **Americanas y torneos** (menú «Ahora», v6): las americanas del club, en la app en lugar de listas en WhatsApp.
  - Jugadores: «Me apunto» con su pareja (escrita a mano si no tiene la app; si la tiene, también le sale como suya).
    Si está completa, entran en **lista de espera** y suben solos cuando alguien se borra (con aviso). Pueden borrarse
    hasta el plazo de esa americana; desde la lista de espera, siempre.
  - Cada americana tiene sus ajustes: duración, plazas, formato, categoría, niveles, precio, plazo para borrarse,
    **quién ve los nombres** (todos / solo los apuntados / solo administradores), pistas que ocupa y una nota.
  - Administradores: crear, editar, cerrar o reabrir, cancelar (avisa a los apuntados), apuntar o quitar parejas a mano y
    **compartir en WhatsApp** (o copiar) la lista ya ordenada por pistas, como se hacía en el grupo.
  - Los valores de partida de una americana nueva se cambian en **Panel del club → Ajustes del club**.
  - Sale en la pizarra (fila de tu americana y el rincón «Próximos torneos», que lleva a la pantalla) y en
    **Pistas de la semana**, que avisa si un partido de liga cae en una pista de una americana.
  - Avisos: nuevo interruptor «Americana nueva»; además, aviso a la pareja apuntada, al subir de la lista de espera, si
    cambia la fecha o se cancela, y recordatorio el día antes.
  - Base: migraciones `2026-12-17c_americanas.sql` y `2026-12-17d_americanas_pistas_lista.sql` (aplicadas con el
    conector); función de avisos `notify` v4. Pruebas: `test/qa-americanas.js`.
- **Panel del club** (menú → solo administradores; también desde Configuración): toda la gestión junta. Pistas de la
  semana, **Ajustes del club** y Administradores (la tarjeta pasa de Configuración al panel). Hueco reservado para las
  americanas, que llegan en el siguiente paso.
- **Ajustes del club**: lo que antes estaba fijo en el código lo decide el club desde la app. Número de pistas (1–40) y
  el nombre de cada una (vacía = su número; sale en la pizarra, en «Este mes», en «Pistas de la semana» y en los
  avisos), lo que dura un partido de liga (para ver choques de pista) y la hora de los recordatorios. Botón «Volver a los
  de partida» (10 pistas, 75 min, 20:00). La base comprueba el permiso y cada valor; sin red no se da nada por guardado.
  Migración `2026-12-17b_ajustes_del_club.sql` (aplicada con el conector) y función `notify` v3 (lee la hora del ajuste).
- **Administradores desde la app** (`js/club-admin.js`): en Configuración, quien ya es administrador ve la tarjeta
  «Administradores»: añadir a alguien por su correo (tiene que haber entrado en la app al menos una vez) y quitarlo
  (con confirmación; el último no se puede quitar). Ya no hace falta la IA para dar permisos.
- **Pistas de la semana** (menú → solo administradores): los partidos con fecha de lunes a domingo, agrupados por día.
  Para cada uno se elige la pista (1–10). Avisa si dos partidos chocan en la misma pista (un partido dura 75 min), si
  las dos parejas apuntaron horas distintas o si el rival no está identificado.
- **La pista en la pizarra y en «Este mes»**: los jugadores ven «Pista N» en su partido. Si cambian la fecha, la pista
  se libera sola.
- **Avisos de pistas**: al asignar o quitar una pista, aviso a los cuatro jugadores; si una pareja cambia la fecha y la
  pista se libera, aviso a los jugadores y a los administradores. Migración
  `2026-12-17_administradores_y_pistas.sql` (aplicada con el conector) y función `notify` (tipo `court`, desplegada).
  Prueba: `test/qa-pistas.js`.
- **La pizarra en la pista**: en la portada, la pizarra del club está de pie en el jardín (abajo a la izquierda, junto
  a la farola), con su rótulo «Fechas y horarios» y el próximo partido. Tocarla abre la pizarra. Es una zona más de la
  pista (`js/court.js · easelMarkup`), así que se coloca bien en ordenador y en móvil, de día y de noche. Con la foto,
  sustituye a la tarjeta de la izquierda. Imagen: `assets/pizarra-mini.webp`.
- **Pizarra nueva, con sus proporciones reales**: imagen nueva de Fran (de frente, recta, 8 filas). Ya no se estira:
  en pantalla ancha se ve tal cual; en el móvil cada fila mide al menos 34 px para tocarla. Con más de 8 partidos,
  crece. Piezas: `assets/pizarra-{arriba,fila-vacia,fila-linea,abajo}.webp`.
- **Fechas y horarios · la pizarra del club** (`js/pizarra.js`): apartado propio en el menú («Ahora») y tarjeta en la
  portada con el próximo partido. La pizarra de El Molí con **todos tus partidos del mes** de todas tus competiciones
  (masculino, mixto…), escritos a mano: fecha, hora y categoría. Se llena sola con las rondas en curso. Sin fecha →
  «¿?» en naranja al final; jugado → ✓ y el resultado. Con más de 6, la pizarra crece. Tocar un partido: poner o
  cambiar fecha y hora, o ir al resultado. Sin red no se borra: se queda la última copia y lo avisa.
  La columna «Pista» y «Próximos torneos» (americanas) llegan en las fases siguientes.
- **«Nuestros horarios» se muda** de «Mis partidos del mes» a «Fechas y horarios», debajo de la pizarra, con un botón
  para elegir pareja (masculino / mixto). En «Mis partidos del mes» queda un enlace.
- Imagen en tres piezas ligeras (`assets/pizarra-*.webp`, ~70 KB en total) hechas con `tools/pizarra/construir.py`
  desde el PNG original. Pruebas: `test/qa-pizarra.js`.
- **Nuestros horarios · «Bloques que nunca puedo»**: eliges un bloque (18:00 · 19:15 · 20:30 · 21:45) para todos los
  días entre semana o para un día concreto, o un sábado/domingo entero. Se guarda en tu cuenta y se quita de tus
  horarios de ese mes en adelante, en todas tus parejas (los meses pasados no cambian). Tu pareja ve la regla
  («Marta nunca puede…»). En el editor esos bloques salen con candado. Quitar la regla devuelve lo que había.
  Base: tabla `availability_never` y `add_never_block` / `delete_never_block` (migración `2026-12-01_horarios_nunca.sql`).
- **Volver atrás sin pasar por la pista**: el «atrás» del móvil (botón o gesto) vuelve a la pantalla anterior, a la
  misma altura y, en «El rival», con la pareja que mirabas. Si hay una ventana o el menú abiertos, primero los cierra.
  Botón **«‹» (Volver)** arriba a la izquierda en todas las pantallas menos la pista (en iPhone, con la app instalada,
  no hay «atrás» del sistema). Sin pantalla anterior (abriste un aviso), lleva a la pista. Pruebas: `test/qa-volver.js`.
- **Este mes → «Nuestros horarios»** (`js/horarios.js`): cada jugador marca en su móvil cuándo puede jugar la ronda
  y la app cruza los de la pareja. Calendario mensual: en verde los días que podéis los dos, con los 4 bloques
  de 1 h 15 (18:00 · 19:15 · 20:30 · 21:45) encendidos y el rango («19:15–21:45»); fin de semana, día entero («Libre»).
  - Editor en dos pasos: **días** (modo «Días que puedo» o «Días que NO puedo», que parte de todo el mes libre) y
    **horas** de cada día entre semana, con «Mismo horario a todos los días entre semana».
  - Los horarios son de la persona y valen para todas sus parejas (mixto y no mixto); «Distinto para esta pareja»
    guarda unos propios solo para esa.
  - Pareja que no usa la app: el calendario son tus horarios y lo dice. Pareja que aún no ha marcado: lo avisa.
  - **Compartir con los rivales**: imagen del calendario común (se dibuja en el móvil) al menú de compartir
    (WhatsApp); en el ordenador se descarga.
  - Las rondas de julio y diciembre cubren también agosto y enero.
  - Arriba del bloque, **«Este mes» / «Siguiente»**: el calendario del periodo que viene, para tenerlo listo el día 1
    (cuando salen los rivales). Tras julio va septiembre; tras diciembre, febrero. Si la ronda ya terminó, se abre
    directamente el siguiente.
  - La imagen sale en **tema claro u oscuro**, el mismo que tenga la persona en la app.
  - Sin red no se enseña un calendario vacío: avisa y deja reintentar; no se edita hasta tener los datos.
  - Base: `db/migrations/2026-11-27_horarios_disponibles.sql` (tablas cerradas; solo se accede por funciones que
    comprueban que eres de la pareja). Pruebas: `test/qa-horarios.js`.
- **Escalera: métrica «Grupo»** junto a «Puesto en la liga»: en qué grupo estabais en cada partido (el 1 arriba,
  en escalones; el eje solo marca grupos enteros).

### Fixed
- **Nuestros horarios · la ronda de diciembre es solo diciembre** (antes enseñaba diciembre y enero). El periodo
  siguiente a diciembre es enero.
- **Cargar la ronda nueva el día 1**: una clasificación con grupos pero sin ningún resultado ya se acepta; se guardan
  los grupos (quién juega contra quién) y los resultados llegan con la siguiente carga.
- Importar histórico: lee también el formato americano de la web del club (`10/22/2026 2:54:26 PM`, nivel
  `2.99`) y las observaciones partidas en dos líneas; antes decía «No encuentro filas». Mismo resultado
  que con el formato de siempre (39 partidos, 5 correcciones con el histórico de Fran).
- Los botones desactivados se ven apagados (antes «Guardar» parecía activo y no hacía nada).
- Importar histórico: pegar o escribir ya no rehace toda la ventana (solo la vista previa), así el botón
  «Guardar» no cambia bajo el dedo. La versión de la app se ve en la ventana y en Configuración → Ayuda
  (`PadelData.VERSION`, se sube en cada cambio).
- Importar histórico (móvil): al tocar «Guardar» la ventana saltaba arriba y el «Guardando…» o el aviso de error
  quedaban fuera de la pantalla, sin ninguna confirmación a la vista. Ahora se queda donde estabas, el error se
  ve sin bajar y lo guardado se confirma con «✓ Hecho» (también si la base responde vacío).
- **Histórico del nivel del club, lectura inteligente** (`js/club.js`): cuando el club corrige un resultado
  («Restaurar nivel… por corrección»), se quita también el apunte erróneo de antes y el bueno conserva la fecha
  del partido. Ya no salen puntos falsos en la gráfica. Lee horas de una cifra (8:49), da igual el orden en que
  se pegue y sin «Ranking:» en el texto deja escribirlo a mano. Con el histórico real de Fran: 39 partidos,
  5 correcciones.
- Al volver a subir el histórico, los apuntes erróneos guardados antes se ocultan (migración
  `2026-11-19b_nivel_club_correcciones.sql`, sin eliminar nada). Con la base sin actualizar, la app sigue guardando.

### Added
- **Acción de GitHub para la base de datos** (`.github/workflows/db-migrations.yml` +
  `tools/apply-migrations.sh`): aplica en Supabase las migraciones nuevas de `db/migrations/` al subirlas
  a `main` (o a mano, con modo «solo mirar»). Probada contra un PostgreSQL 16 local: registrar lo aplicado
  a mano, aplicar, migración que falla (no entra nada y sale en rojo), archivo cambiado tras aplicarse
  (avisa y no lo repite), repetir sin cambios y «solo mirar» sin tocar nada.
- `CLAUDE.md`: cómo trabajar en el proyecto (y usar la acción si el conector de Supabase falla).

### Changed
- La migración del 19/11 (ranking por jugador y enlaces) la aplicó Fran a mano: queda en
  `db/migrations/APLICADAS-A-MANO.txt`.

### Added
- **El club**: pantalla con los enlaces oficiales y de interés (tarjetas grandes; el primero destaca)
  y grupo «El club» en el menú ☰. Solo el admin añade, edita, ordena y quita (quitar = ocultar).
  Solo se aceptan direcciones web (https://; si falta, se añade). `js/enlaces.js`.
- **Ranking y nivel del club, del jugador**: se guarda en el jugador, no en la cuenta; lo ven él y su
  pareja (y el admin). El admin, mirando cualquier pareja en «Nuestra temporada», ve su nivel y puede
  subir el histórico de cualquiera de sus dos jugadores.
- Pruebas: `test/qa-enlaces.js` (20).

Base: `db/migrations/2026-11-19_ranking_por_jugador_y_enlaces.sql` (aplicada a mano por Fran).

### Changed
- **La pista, por uso**: Clasificación, Nuestra temporada y Crónica pasan delante (botones grandes);
  Notas de un partido, Mis notas y Preparar partido, al fondo. El recorrido guiado lo cuenta igual.
- **«Confirmado» / «Provisional»** en cada resultado de «Mis partidos del mes»: confirmado = lo trae la
  liga; provisional = apuntado en la app. Cambiar a mano un resultado confirmado lo vuelve provisional.
  Base: `fixtures.confirmed`; `get_my_round` lo devuelve; `update_fixture` lo pone a falso; los
  resultados confirmados no mandan el aviso «tu pareja apuntó un resultado».
- **Cada carga masiva actualiza «Mis partidos del mes»** (`sync_month_from_league`, al final de
  `ingest_league`): para cada pareja con cuenta del último mes, se crea su grupo si no lo tenía, los
  rivales son los de la liga y las fechas y resultados de la liga pisan lo manual («Confirmado»). No se
  elimina nada: si un grupo tenía rivales que no son los de la liga, se cierra y se abre otro copiando
  lo apuntado para los rivales que coinciden. Los meses pasados no se tocan. Aplicado ya sobre octubre:
  8 resultados confirmados y 7 fechas corregidas.
- **Tutorial a mano**: Configuración → Ayuda → «Ver el tutorial otra vez»; sin sesión, el «?» de arriba
  pregunta «¿Cómo funciona?» o «Entrar o crear cuenta».
- «Cómo se cocina el próximo mes»: «Estimación» en vez de «Provisional» (no confundir).
- Pruebas: buscan solas el navegador instalado (`test/chrome-path.js`); `qa-guia` +7.

### Changed — Repaso de diseño y UX
- **Títulos completos**: en el móvil van en dos líneas equilibradas y solo se achican lo justo
  para caber; la tilde de «CLASIFICACIÓN» ya no se corta.
- **Nada se sale de lado**: en «Mis partidos del mes», la tabla «Cómo se cocina el próximo mes»
  cabe en la pantalla (en el móvil, «Comparar» es una flecha › de 40 px).
- **Textos coherentes**: fuera nombres viejos y palabras técnicas («Anotar un partido», «Guardar una
  copia» en vez de «Exportar JSON», «Plan según el tipo de rival» en vez de «Briefing por
  arquetipo», «consejos generales» en vez de «hipótesis»); sin explicaciones repetidas con la frase
  de cada pantalla; sin números de sección (01, 07, 09…).
- **Tamaños**: ninguna letra por debajo de 11 px; los botones pequeños de arriba (competición,
  pareja) y el enlace «actualizar» tienen una zona de toque invisible más grande; botones pequeños
  de 38 px de alto.
- **Orden**: la frase de cada pantalla va justo debajo del título, antes del selector de semestre.
- **Pista en móviles bajos y tableta vertical**: el marcador se compacta y «¿Qué hago ahora?» va en
  franja fina, para no tapar el fondo de la pista. La prueba de solapes también vigila esa franja.

### Fixed
- **El mixto de octubre salía con 7–8 parejas por grupo**: el 14 de octubre se cargó la clasificación
  masculina con «Mixta» seleccionada y la base la aceptó. Limpieza: fuera 75 parejas masculinas,
  13 partidos y 78 fechas del mixto de octubre, y los grupos 15–19 (solo tenían esas parejas). El
  mixto vuelve a tener 14 grupos de 3 (13 y 14, de 4, como en la web).
- **Blindaje** (`ingest_league`): si más de la mitad de las parejas del texto ya juegan en otra
  competición, no se guarda nada: «Esto parece la clasificación masculina… elige la competición
  correcta».

### Changed — Que la app se entienda
- **Mismos nombres en la pista, el menú y el título** (`PadelData.NAMES`): Mis partidos del mes ·
  Clasificación · Nuestra temporada · Crónica · Notas de un partido · Mis notas · Preparar partido ·
  Estudiar un rival. El menú agrupa «Tu libreta de scouting».
- **Una frase bajo el título** de cada pantalla: para qué sirve y qué hacer (`PadelData.INTRO`).
- **«¿Qué hago ahora?» en la pista**: un solo paso según dónde estés (crear cuenta → quién eres →
  montar el grupo del mes → apuntar el resultado → poner fechas → estudiar al próximo rival → todo al
  día). En móvil, una franja fina que se toca entera; en ordenador, texto y botón.
- **El botón de la red, más grande y con halo**: es el principal.
- **Recorrido guiado** de 5 paradas (la red, el fondo, tu lado, la puerta, la barra de arriba), la
  primera vez que se abre la pista; «Saltar», «Atrás», Escape; se repite desde el menú
  («¿Cómo funciona?»). Las invitaciones (descarga, avisos) esperan a que termine.
- Pruebas: `test/qa-guia.js` (25); nombres actualizados en las demás.

### Fixed
- **Al activar los avisos salía «Failed to execute 'json' on 'Response': Unexpected end of JSON
  input»** (aunque se activaban). Las funciones de la base que no devuelven nada (guardar o borrar
  el aparato, aviso de prueba) responden 204 sin contenido y la app intentaba leerlo como datos.
  Ahora una respuesta vacía es un «hecho». La prueba de avisos responde igual que la base real.
- **Alguien nuevo no veía los partidos de esta temporada**: la app abría por defecto en el
  semestre fijado en el código (2026 S1, febrero–julio). Además, cualquier cambio de semestre se
  quedaba guardado para siempre. Ahora, **al abrir la app siempre se ve el semestre más reciente
  de tu competición** (masculina o mixta); un cambio a mano vale durante la visita.
  Pruebas: `test/qa-abrir.js` (7).

### Added — Descarga la app e invitación a los avisos
- **Asistente «Descarga la app»** (menú ☰ y aviso al entrar desde el navegador): detecta aparato
  y navegador («Parece que usas iPhone con Safari, ¿es así?»), deja elegirlos a mano y da los
  pasos exactos: iPhone/iPad (Safari, Chrome, Edge, Firefox), Android (Chrome, Samsung Internet,
  Edge, Firefox), ordenador (Chrome, Edge, Safari en Mac, Firefox). En Chrome/Edge ofrece el botón
  nativo «Instalar ahora». Dentro de Instagram/Facebook/WhatsApp explica cómo abrirla en el
  navegador. En iPhone recuerda volver a entrar con la cuenta en la app instalada.
- **Invitación a activar los avisos**: con cuenta y sin avisos en ese aparato. En iPhone sin
  instalar, lleva a instalarla primero.
- Las dos invitaciones: como mucho una por visita, nunca encima de otra ventana; «Ahora no» las
  vuelve a ofrecer a los 7 días y «No, gracias» no vuelve a salir. `sw.js` se registra al abrir
  (ayuda a que la app sea instalable). Pruebas: `test/qa-instalar.js` (26).

### Added — La liga: Grupos | Clasif. general
- **Dos botones arriba en La liga**. **Grupos** (abre por defecto) enseña todos los grupos del mes:
  tabla (PJ, G, P, PT, ordenada por puntos; a igualdad, el orden de la web) y sus partidos:
  lo pendiente primero, con la fecha y hora de la web, y lo jugado con su marcador. Selector de
  mes (abre en el último), buscador de pareja y «Ir a nuestro grupo». **Clasif. general** es la
  tabla de siempre. La app recuerda la pestaña.
- **La carga lee las fechas de los partidos por jugar** («25 / viernes / sept2026 / 20:00h», también
  en catalán) y las manda en el paquete (`schedules`). La vista previa dice cuántas trae.
- Base: tabla `league_schedules` (una fecha por enfrentamiento y mes, hora de España; lectura
  pública, escritura solo admin). `ingest_league` guarda las `schedules` del paquete y llama a
  `apply_league_schedules`, que pone la fecha de la liga en los partidos de Este mes (rondas en
  curso) **solo si no tenían una**. `get_league_snapshot` devuelve `schedules` de lo que falta por
  jugar. Las funciones de disparador dejan de ser llamables desde la API.

### Added — Borrar un resultado
- En Este mes, un partido con resultado tiene **«Borrar resultado»**: vuelve a pendiente.
- **«Aún no se jugó»** sobre un partido con resultado avisa de que lo borra y guarda la nueva fecha.
- Si hay un registro de scouting completo tuyo enganchado, **pregunta cada vez** si borrarlo también
  (si no, se queda en el Historial, desenganchado).
- Pruebas: `test/qa-grupos.js` (19) y 8 comprobaciones nuevas en `qa-estemes`.

### Added — Avisos en el móvil
- **Configuración → Avisos**: activar o desactivar los avisos en cada aparato, botón de aviso de
  prueba y tres tipos que se encienden por separado (van con tu cuenta):
  - **La víspera de un partido**, a las 20:00 (hora de España), si el partido tiene fecha.
  - **Tu pareja apunta un resultado** (marcador provisional incluido).
  - **Nueva clasificación cargada** de tu competición, con vuestro grupo y puesto.
- iPhone: solo con la app en la pantalla de inicio; la tarjeta lo explica en vez de ofrecer activar.
- Tocar un aviso abre la app en su pantalla (`./#estemes`, `./#temporada`); cualquier `#pantalla`
  conocida funciona al abrir o con la app ya abierta.
- Al abrir la app con avisos activos se vuelve a guardar el aparato (los navegadores renuevan la
  suscripción de vez en cuando); los aparatos que ya no existen se olvidan solos.
- `sw.js` (solo recibe avisos; no guarda la app en caché) y `js/avisos.js`.
- Base: `push_subscriptions`, `push_log`, preferencias `notify_*` en `profiles`, disparadores en
  `fixtures` y `league_imports`, tarea horaria `padel-recordatorios` (pg_cron) y función `notify`
  (código en `db/functions/notify/`). Las claves de avisos se generan y guardan en la caja fuerte de
  la base; la privada no sale nunca de allí.
- Pruebas: `test/qa-avisos.js` (21 comprobaciones).

### Fixed
- **Seguían saliendo 3 partidos de septiembre en el mixto.** La base ya tenía 2; el tercero venía
  de la copia de la liga guardada en el móvil (se reutilizaba 3 horas sin preguntar). Ahora la base
  lleva una **versión** que sube sola con cualquier cambio (`data_version`, `league_version()`), y la
  app la consulta al abrir: si no coincide con su copia, descarga la liga nueva. Sin conexión, la copia.
- **Una pantalla que tardaba en cargar se pintaba encima de la siguiente** (p. ej. la pista encima de
  Registrar). Cada navegación lleva su número y una carga tardía solo se pinta si sigues en ella.
- Registrar espera a la liga para enseñar «tus últimos partidos».

### Changed
- **Barra de arriba con más aire**: 78 px en móvil y 96 px en ordenador, escudo y título más grandes.
  Todo lo que depende de su altura lee `--nav-h` (y la pista, su altura real).

### Changed — Este mes, compartido con tu pareja
- **Un solo grupo del mes por pareja**: lo ve y lo edita cualquiera de los dos (si los dos cambian
  lo mismo, vale lo último guardado). Los resultados apuntados cuentan como «Provisional» para
  los dos hasta que la liga los publica. Las notas de scouting siguen siendo de cada uno.
- Base: `my_team_ids()`; políticas «pareja» en `rounds` y `fixtures`; `get_my_round` devuelve el
  grupo de la pareja; `start_round` no abre un segundo grupo si tu pareja ya abrió el del mes y
  rechaza abrir uno para una pareja que no es la tuya.
- Al entrar en Este mes se trae lo último de la base y se repinta solo si cambió algo que importa.
  Una respuesta pedida antes de un cambio tuyo se descarta (no pisa lo que acabas de hacer).
- Datos: el grupo de Ana del mixto S2 (vacío, duplicado del tuyo) queda cerrado; se usa el tuyo.

### Security — un jugador, una cuenta
- Cada jugador de la liga solo puede estar vinculado a **una** cuenta (y cada cuenta es un email):
  índice único `profiles_player_unique` en la base. Si alguien elige un jugador que ya tiene cuenta,
  la base lo rechaza (también por `set_my_profile`) y la app lo explica y vuelve a preguntar quién eres.
  La app no enseña de antemano quién tiene cuenta: eso obligaría a exponer perfiles ajenos.

### Fixed — ronda duplicada en el mixto
- **Causa**: la ronda de septiembre del mixto se cargó cuando la web la llamaba «Julio»; hoy la
  llama «Septiembre». La base emparejaba los meses solo por el nombre y creó un mes nuevo:
  11 partidos repetidos (entre ellos el vuestro contra Sonia/Jordi).
- **Datos**: se queda «Septiembre» (19 partidos) y se borra la copia «Julio» tras comprobar que
  sus 11 partidos estaban idénticos en «Septiembre». Tu grupo de Este mes apunta al mes bueno.
- **Para que no vuelva a pasar** (`ingest_league`): una ronda ya guardada se reconoce por sus grupos
  (80 % o más de las parejas en el mismo grupo); si la web le cambia el nombre, se actualiza el
  nombre en vez de duplicarla. Si esa ronda ya está en otra temporada de la competición, se
  rechaza y se dice dónde está. Los meses distintos nunca se parecen tanto (en masculino cambian
  todas de grupo; en mixto se queda en su grupo alrededor de un tercio).
- El cargador ya no supone que la web del mixto va un mes adelantada (desde septiembre usa el mes
  real); se sigue pudiendo corregir en la tabla.

### Added
- **La pista de día en el tema claro** (`assets/pista-web-dia.webp`, `assets/pista-movil-dia.webp`) y de
  noche en el oscuro. Mismo encuadre que las de noche: los botones caen en el mismo sitio sin
  recalibrar. Al cambiar el tema, la portada cambia de foto al momento.

### Fixed — alta de cuenta
- **El enlace del correo de confirmación llevaba a una página rota.** Supabase tenía de fábrica la
  dirección `http://localhost:3000`. La app ahora pide volver a la propia web (`redirect_to`) y,
  al volver, entra sola y dice «¡Cuenta confirmada!». Si el enlace caducó o ya se usó, lo explica
  («tu cuenta está creada») y deja pedir otro correo. Tras crear la cuenta, instrucciones claras
  y botón «Enviarme otro correo».
- Correo de confirmación en castellano y con la imagen del club: `docs/emails/` (se pega en Supabase).

### Security
- **Solo el administrador escribe la liga.** Antes cualquier cuenta podía escribir directamente en
  partidos, parejas y temporadas. Ahora la base (RLS) solo deja escribir a quien esté en la tabla
  `admins` (tu cuenta); `ingest_league` e `ingest_league_matches` lo comprueban y avisan. El cargador
  solo aparece a los administradores. Los demás apuntan sus partidos y notas, nada más.

### Changed
- **Los filtros no navegan**: cambiar competición, temporada o pareja te deja en la misma pantalla,
  a la misma altura, con tus ajustes (métrica, filtros, rival abierto) y sin avisos.
- **Sin sesión**: La pista, La liga (solo la clasificación general), Temporada, El rival y Crónica.
  Este mes, Registrar, Historial y Análisis llevan a iniciar sesión.
- **Crónica con sus filtros**: competición, temporada (o todo el recorrido) y pareja arriba; sin
  pareja, la lista de parejas sale en la propia página.
- **10.000 escenarios** en todas las simulaciones (antes 4.000); «cómo se cocina el próximo mes»
  guarda el resultado y solo repite si cambia algún resultado.

### Added
- **«Comparar»** a la derecha de cada posible rival del mes que viene.
- **Tema claro / oscuro** en Configuración (por defecto, el del móvil). La pista sigue de noche.
- **Foto de perfil en grande** al tocarla (se guarda a 640 px para que se vea nítida).
- **Lado y mano** en tus datos (derecha / izquierda / me da igual · diestro / zurdo), opcionales.

### Changed — la app ya no es «de Francisco» por defecto
- **Quien entra con el link sin ser jugador ve la liga**, no a una pareja: la portada enseña un
  resumen (parejas, grupos, mes en juego, quién va arriba) y el botón «Elegir una pareja».
- **Tu pareja solo aparece si te identificas** en Mi perfil (antes salía la marca de la base).
- **Elegir cualquier pareja**: botón «Pareja ▾» en Temporada, La liga, Crónica y El rival. Se ve
  su temporada, su escalera, su crónica automática y sus rivales («Su temporada» en el título).
  Identificado, tienes «Mi pareja» y «Volver a la mía». Se recuerda por competición.
- Lo personal sigue siendo tuyo: Este mes, Registrar, Historial, Análisis, el nivel del club y los
  golpes escritos a mano solo salen con tu pareja y tu cuenta.

### Changed — calendario de la liga
- **La temporada la decide el mes en que se jugó**: S1 = febrero→julio (la ronda de julio se
  juega en julio y agosto); S2 = septiembre→diciembre (la de diciembre, en diciembre y enero).
  El cargador enseña «¿Cuándo se jugó cada mes?», propone la temporada y, si pegas meses de los
  dos semestres, guarda cada uno en la suya. En el mixto la web nombra cada ronda con un mes de
  adelanto y sin ronda de agosto («Julio» se jugó en septiembre): ya lo tiene en cuenta.
- La base lo vigila también: `ingest_league` rechaza meter un mes del S2 en un S1 y al revés
  (`month_index`, `semester_of_month`) y guarda el mes jugado (`played_label`).
- **Datos**: el septiembre del mixto estaba dentro del S1; pasa a `2026-s2-mixta` con sus grupos,
  sus 11 partidos y tu grupo de Este mes. El S1 mixto queda febrero→julio-agosto (220 partidos).
- El Master (torneo aparte, fuera del ranking) no entra en la liga. Su carga, pendiente de ver el formato.

### Added — segundo bloque de peticiones
- **Este mes · «Cómo va el grupo»**: la tabla del grupo con PJ, G, P, sets y puntos de la liga
  (4 · 2 · 1 · 0), marcando «Provisional» lo que has apuntado tú y la liga aún no publicó.
- **Este mes · «Cómo se cocina el próximo mes»**: se juega 1.200 veces lo que falta del mes en
  **todos** los grupos (lo jugado cuenta tal cual), se aplican las subidas y bajadas, y sale en qué
  grupo caes y la probabilidad de que te toque cada pareja. Necesita la clasificación del mes pegada.
- **Registrar pregunta cómo cargar**: *Carga masiva* (pegar la clasificación, lleva a Configuración)
  o *Carga detallada* (tus últimos 5 partidos: eliges uno y sale rellenado; o uno en blanco).
- **Competición arriba, semestre dentro**: arriba solo Masculina / Mixta (cambiar lleva a la
  temporada más reciente). En Nuestra temporada, La liga, Crónica y El rival hay un desplegable
  **S1 26 · S2 26 · Todo el recorrido** (los semestres encadenados, meses seguidos y nivel continuo).
- **Nivel del club igual en masculino y mixto**, sin distinguir liga, filtrado a las fechas de cada
  temporada. Botón **«Importar histórico de juego»** en la escalera: pegas la tabla de la web del
  club (tuya o de tu pareja de esa competición), descarta «Restaurar por corrección» y repetidas,
  guarda el Ranking y no duplica lo ya guardado. Tablas `club_levels` y `club_rankings` (privadas).
- **Crónica automática** para cualquier temporada (`js/cronica.js`): actos según el carácter de
  cada mes, el duelo contra el rival repetido, rachas, remontadas, super tie-breaks, mejor y peor
  mes, rival más duro, la victoria que más vale y los niveles del club. Los golpes de cada uno
  («Izquierda y derecha») los escribes tú y se guardan en el dispositivo. Probada con el mixto S1;
  con el masculino S1 saca los mismos tres actos que la escrita a mano.

### Fixed
- **Recargar un mes ya cargado no duplica partidos.** El orden de las parejas en la tabla cambia
  con los puestos, así que un partido podía llegar «al revés» y guardarse dos veces. Ahora la base
  lo reconoce en los dos sentidos (índice `matches_pair_unique`) y, si la liga corrige un resultado,
  lo actualiza (`matchesUpdated`).
- **Grupo del mes duplicado al cargar el S2.** El grupo iba con la temporada y al abrir el S2 pedía
  otro vacío. Ahora va con la competición: uno en curso para masculino y otro para mixto.
  Recuperados en el grupo del S2 los resultados y fechas apuntados en el del S1.
- **El rival** enseñaba solo 40 parejas: ahora todas.
- **Masculino y mixto no se mezclan en tu registro de scouting**: cada registro guarda su
  competición; los antiguos se asignan por los nombres de los rivales.
- Móvil: sin zoom automático al tocar un campo (letra de 16 px); tras hacer zoom con dos dedos,
  la pantalla vuelve sola a su tamaño; en la app instalada, tirar hacia abajo desde arriba recarga.
- Ordenador: el menú ☰ es más grande.

### Changed — orden del menú y la pista sin solapes
- **Orden lógico**, igual en la pista y en el menú ☰: al fondo, la liga (La liga · Temporada ·
  Crónica); en la red, **Este mes**; en vuestro lado, el scouting en el orden en que se usa
  (Registrar · Historial · Análisis); en la puerta, El rival. Menú: La pista · Ahora · La liga ·
  Tu scouting · Tu cuenta. La pelota recorre la pista en ese orden, cruzando la red.
- **«Este mes» ya no pisa otros botones**: en el ordenador va en la malla de la red, la fila del
  fondo muestra icono y título (sin subtítulo) y la de delante se equilibra; el texto de la red
  se acorta si no cabe en el ancho de la pista. Tablet en vertical: la foto se ve entera.
- Prueba permanente: en 5 tamaños (360 px a 1920 px) ningún botón, rótulo, «Este mes» ni el
  marcador se solapan.

### Added — Este mes
- **Este mes**: tu grupo en curso, con un botón iluminado en la red de la pista (enseña el
  próximo partido: «sáb 27 · 19:00 · Sonia/Annabelle») y en el menú ☰. Por rival: probabilidad de
  ganar, marcador más probable, puesto, si viene subiendo o bajando, historial directo, fecha y
  hora editables, «Comparar →» y «Al calendario» (.ics con aviso 2 h antes). Arriba, tu
  probabilidad de **subir, mantenerte o bajar** simulando el grupo entero con los puntos de la liga.
- **Nueva ronda**: al abrir la app en un mes nuevo, pregunta tus rivales ya propuestos. Si la
  liga ya publicó el grupo del mes, sale exacto de la liga; si no, se prevé con las reglas del
  histórico (masculino: 1.º sube 2, 2.º sube 1, 3.º baja 1, 4.º baja 2; mixto: 1.º sube 1, 2.º se
  queda, 3.º baja 1; aciertan el grupo el 97 % de las veces). «Sigue la misma ronda» para el verano.
- **Resultado al abrir**: 2 h después de la hora del partido pregunta «¿Cómo fue contra…?»:
  resultado básico (sets, con el super tie-break solo si hace falta), registro completo (el
  formulario ya relleno y enganchado al partido), WO a favor o en contra, o «aún no se jugó».
- **Resultados provisionales**: lo que apuntas cuenta ya en tus números, marcado como provisional;
  cuando pegas la clasificación oficial, manda la de la liga.
- **Registro de scouting en tu cuenta**: se sincroniza entre dispositivos (el más reciente gana)
  y la primera vez sube lo que ya había en el navegador.
- Base: tablas `rounds`, `fixtures`, `scouting_records` (cada cuenta solo ve lo suyo).

### Fixed
- **Mixto: cada ronda con el mes en que se jugó.** La web de la liga nombra las rondas un mes
  antes (su «Enero» se jugó en febrero; su «Junio», en julio-agosto; su «Julio», en septiembre).
  Ningún partido faltaba: estaban bajo el nombre de la web. Ahora la app enseña Febrero… Julio-Agosto,
  Septiembre (`league_months.played_label`) y por dentro conserva el nombre de la web, así que las
  próximas cargas pegadas tal cual siguen encajando. Copia local renovada (`liga.v2`).
- **Los WO no aparecían en Nuestra temporada.** Ahora salen en la lista de partidos (marcados
  «WO», a favor o en contra), en la ficha de cada rival y como nota bajo el balance
  («+ 1 WO a favor»). No cuentan en juegos, sets ni rating porque no se jugaron.

### Changed — la pelota
- La pelota naranja pasa a ser una **pelota de pádel de verdad** (`assets/pelota.webp`, 6 KB,
  recortada de la foto que pasó Fran). Tamaño proporcional a la profundidad (se mide con los
  botones: más grande delante, más pequeña al fondo), avance a velocidad constante con altura en
  parábola, sombra que se achica al subir, giro en el aire y aplastamiento al botar.
- El peloteo: la pelota cae desde arriba, bota una vez en cada botón cruzando la red, termina
  fuera de la pista en «El rival» y sale con un bote muy alto por arriba de la pantalla; a los
  pocos segundos vuelve a caer. Bote instantáneo, sin aplastarse ni pararse. Se detiene si la
  pestaña no se ve. Al tocar una zona, la pelota va hasta ese botón.

### Changed — la pista realista
- La portada usa las fotos del diseñador (`assets/pista-web.webp` y `assets/pista-movil.webp`,
  convertidas a WebP: 2,5 MB → 250 KB cada una). Los botones de la app van encima, colocados con
  la perspectiva calculada desde las líneas de la foto (esquinas del fondo y línea de saque
  cercana). En el móvil la foto llena la pantalla y el marcador flota sobre los árboles.
- Si la foto no carga, se ve la pista dibujada: la portada nunca queda vacía.
- Fotos provisionales a 1672 × 941: se sustituyen por los originales a tamaño completo cuando
  lleguen (mismos nombres de archivo; si cambia el encuadre hay que recalcular los 4 puntos en
  `js/court.js` → `PHOTOS`).

### Fixed
- **iPhone (app instalada)**: la barra de arriba quedaba debajo de la hora y la batería. Ahora cada
  borde reserva la zona segura que informa el móvil (muesca, isla dinámica, recortes de Android);
  en un ordenador no cambia nada. Hay una prueba que lo comprueba emulando un iPhone.

### Changed
- Botones de la pista más grandes (el círculo ocupa casi un tercio de cada zona).

### Added
- `docs/brief-pista-realista.md`: encargo para el diseñador de la versión realista de la pista
  (web y móvil), con `docs/referencia-pista-fran.webp` como referencia.

### Added — Fase 1: marco nuevo
- **Pista azul en perspectiva** como portada y menú: pista real de 10 × 20 m con cristales, malla,
  red, focos y la lona del club, dibujada con una cámara 3D. En pantalla ancha se ve desde detrás
  del fondo; en el móvil la cámara sube y la pista queda en vertical. Seis zonas en la pista y
  «El rival» esperando en la puerta. Los rótulos se dimensionan con el ancho real de cada zona.
- **Barra fija arriba**: escudo y club, título con la competición debajo (es el selector), y
  ⚙ Configuración · 🏠 Inicio · ☰ Menú · tu inicial o tu foto.
- **Panel ☰** con todas las secciones, agrupadas (La liga · Tu scouting · Tu cuenta).
- **Bienvenida de 3 datos** al estrenar cuenta: quién eres en la liga, tu categoría y si juegas
  mixto (y qué ver al abrir). La app te lleva a tu competición por defecto.
- **Mi perfil** (foto reducida a 256 px en el móvil antes de subirla) y **Configuración**
  (competición al abrir, carga de datos de la liga, copia de seguridad).

### Changed
- Fuera la barra de abajo, el botón «volver» y las tarjetas repetidas de la portada.
- La carga de datos pasa de «La liga» a Configuración.

### Fixed
- **Meses con nombre**: el lector los numeraba por orden de aparición, así que pegar un mes suelto
  lo metía en el mes 1. Ahora cada mes lleva su número de calendario y la base empareja por nombre.
- **Dos protecciones nuevas en la carga**: no deja renombrar un mes que ya existe, y no deja meter
  a una pareja en otro grupo del que ya tiene ese mes (señal de que el texto es de otro mes).
- **Mixto reparado**: una segunda carga (Junio con el título «Julio») había duplicado 25 partidos de
  Junio dentro de Enero y renombrado Enero. Se quitaron los duplicados y se restauraron 7 posiciones
  de Enero desde el texto original: el mixto vuelve a 7 meses y 231 partidos.

### Added
- **Competición arriba, para toda la app**: un botón en la barra superior cambia entre masculina,
  mixta (y femenina cuando exista). La pista, Temporada, Rival y Liga pasan a esa competición; la
  app la recuerda y guarda una copia por competición en el móvil.
- **Quién eres**: cada cuenta elige una vez su jugador y la app encuentra su pareja en cada
  competición. Sin sesión se usa la marca de la base (Francisco).
- Tras guardar una carga, la app dice en qué temporada y cuántos meses, grupos y partidos entraron,
  y ofrece «Verla ahora».
- Cada competición tiene su crónica: la del masculino sigue; la del mixto se escribirá con sus datos
  reales y mientras tanto se dice claro que falta.
- **La pista**, nueva portada: una pista de pádel dibujada que hace de menú. Cada zona es una
  pantalla; al tocarla la bola vuela hasta allí. Puesto animado (#67 → #50), forma reciente y
  tarjetas de acceso. Se maneja también con teclado.
- **Nuestra temporada**, **La liga** y **Crónica**: vuelven las 12 secciones del dashboard
  original (números, escalera animada con 5 métricas, mes a mes, acantilado, partidos con
  filtros, rivales, techo, clasificación ordenable, explorador, tres actos, Ernesto & Jordi,
  izquierda y derecha, niveles del club).
- Botón «volver» en la barra superior y navegación inferior de 5 botones.

### Fixed
- Guardar una temporada desde la app fallaba con «DELETE requires a WHERE clause»: Supabase
  bloquea ese tipo de borrado desde la API. Arreglado en la base; no se había escrito nada.
- Un identificador ya usado por otra competición se rechaza (antes el mixto podía acabar mezclado
  con el masculino). La app propone uno propio por competición (`2026-s1-mixta`).
- La vista previa mostraba uniones como «Alberto Lopez → Alberto Lopez» y repetía algunas: ahora
  siempre es «corto → largo», una línea por nombre.
- La forma reciente se lee siempre igual en toda la app: el más reciente primero.

### Fixed
- La liga mixta escribe los meses con su nombre (`Enero`) en lugar de `MES 1`. El lector no los
  reconocía y metía los siete meses en uno solo, con los grupos de meses distintos pisándose.
  Ahora entiende las dos formas, en castellano y en catalán.
- Los nombres llegan recortados a 10 letras en unas jornadas y completos en otras
  (`Carla Caye` / `Carla Cayero`), lo que duplicaba a la misma persona. Se unifican solo cuando el
  corto mide exactamente el ancho de corte, y **la vista previa enseña cada unión antes de guardar**.
  Lo que no cumple la regla se informa como «a revisar» en vez de decidirlo el programa.

### Changed
- Una pareja se identifica por **sus dos jugadores**, no por su etiqueta de texto: la misma pareja
  escrita de dos formas ya no crea dos registros.
- Unido en los datos existentes `Enric Cast` con `Enric Castillo`, que era la misma persona
  recortada.

### Added
- **La liga**, nueva pantalla de inicio: balance, puesto y grupo sobre los datos consolidados,
  escalera mes a mes, todos nuestros partidos y la fiabilidad medida del motor.
- **El rival**, nueva pantalla: eliges la pareja que te toca y devuelve proyección del partido,
  historial directo contra nosotros, comparativa lado a lado, su trayectoria y una lectura
  accionable. Incluye las otras parejas de esos mismos jugadores.
- Motor de liga (`js/liga.js`): rating por pareja anclado al grupo de entrada, probabilidad de
  ganar un juego calibrada contra los 480 partidos con señal, simulación de 4.000 partidos y
  matriz de marcadores de la que salen todos los números mostrados.
- Capa de datos (`js/db.js`): una llamada trae la temporada entera y se guarda en el móvil;
  si no hay cobertura, la app sigue con la última descarga.
- Suites de prueba en `test/`, con un fixture idéntico byte a byte a la base de datos.
- **Sesión** (`js/auth.js`): entrar, crear cuenta y salir contra Supabase, con los mensajes de error
  traducidos. Leer la liga no pide nada; escribir sí.
- **Carga de clasificaciones desde la app**: pegas la tabla, te dice qué ha leído (meses, grupos,
  parejas, partidos, WO y descuadres) y solo entonces ofrece guardar. Idempotente: cargar el mismo
  mes dos veces no duplica nada.
- Separación de competiciones: masculina y mixta viven como temporadas distintas, así los ratings
  de una no contaminan las proyecciones de la otra.

### Changed
- Navegación: Liga · Rival · Registrar · Historial · Análisis. El registro deja de ser la
  pantalla inicial.
- El briefing por arquetipo pasa a ser una sección dentro de Análisis; el plan por rival concreto
  vive ahora en El rival, donde sale de datos reales.
- Escudo del Club Tennis El Molí como identidad de la aplicación: icono de pestaña (favicon),
  icono de pantalla de inicio en iOS y Android, imagen al compartir el enlace, marca en la barra
  superior y en los estados vacíos.
- `manifest.webmanifest`: al añadirla a la pantalla de inicio se abre como app, a pantalla
  completa y con el fondo del sistema visual.

---

## [0.1.0] — 2026-09-22

### Added
- Estructura inicial del repositorio y documentación (`PROJECT_SPEC.md`, `README.md`, `CHANGELOG.md`).
- Sistema visual (`css/styles.css`): paleta oscura con sage y naranja, tipografía Archivo +
  IBM Plex, componentes reutilizables y navegación inferior fija. Mobile-first.
- Catálogos centralizados en `js/data.js`: arquetipos, estados, 11 patrones,
  8 acciones que funcionan, 8 que no, escalas de tres niveles y reglas del sistema.
- **Registro rápido**: fecha automática y editable, dos rivales con autocompletado derivado de
  partidos previos, arquetipo independiente por rival (se permite pareja mixta), estados
  normal/WO/abandono/otro, resultado por sets con cálculo automático de sets, resultado y juegos,
  juego de lectura por set + juego, máximo 3 patrones, selección múltiple de qué funcionó y qué no,
  estados físico y mental, y nota opcional de pareja.
- Confirmación y resumen inmediato tras guardar, con acciones de editar y registrar otro.
- **Persistencia** en `localStorage` bajo `padel-scouting.v1`, con edición y borrado (`js/storage.js`).
- **Historial** por tarjetas desplegables con filtros por resultado, arquetipo, rival y mes.
- **Backup**: exportación e importación JSON con validación y confirmación previa al reemplazo,
  en la tarjeta *Datos* del historial.
- **Análisis** (`js/analysis.js`): win rate por arquetipo contando cada partido una sola vez,
  juego medio de lectura con número de observaciones, evolución mensual y frecuencias de patrones
  y acciones.
- **Briefing** (`js/briefing.js`): máximo 3 bullets por arquetipo, partiendo de las hipótesis de
  trabajo y sustituyéndolas por datos reales cuando la muestra lo permite.

### Decisiones fijadas en esta versión
- Formato de liga: dos sets normales y super tie-break a 10 sin diferencia de dos.
  El super tie-break no suma a los juegos totales.
- Los WO y abandonos registran ganador o perdedor, pero quedan fuera del win rate por arquetipo.
- Umbrales de muestra: menos de 5 partidos, "datos insuficientes"; de 5 a 9, con aviso;
  10 o más, sin aviso.
- El juego de lectura se registra como set + juego, y el sistema deriva el juego acumulado
  del partido para poder promediar entre partidos.
- Export/import viven en el historial mientras se decide la automatización de carga de datos.
