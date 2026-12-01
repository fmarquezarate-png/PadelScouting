/* ============================================================
   views-liga.js · pantallas Liga y Rival
   La Liga resume nuestra temporada sobre datos consolidados.
   Rival responde a una sola pregunta: qué puede pasar el sábado.
   ============================================================ */
(function (global) {
  'use strict';

  var L = global.Liga;

  var state = {
    model: null, calibration: null, source: null, savedAt: null, error: null,
    rivalId: null, rivalQuery: '', loading: false, seasons: null, gen: 0, waiting: [],
    me: { query: '', busy: false, error: null, editing: false },
    auth: { email: '', password: '', mode: 'in', busy: false, error: null, message: null },
    loader: { open: false, text: '', kind: 'masculina', slug: '', name: '', firstMonth: null,
              parsed: null, result: null, error: null, busy: false }
  };

  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
               'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  /* Coma decimal: es lo que se lee en castellano. */
  function pct(x, digits) {
    return (100 * x).toFixed(digits == null ? 0 : digits).replace('.', ',') + '%';
  }

  /* ---------- carga ---------- */
  function ensureLoaded(onDone) {
    if (state.model) { onDone(); return; }
    if (state.loading) { state.waiting.push(onDone); return; }
    state.loading = true;
    var gen = state.gen;
    global.PadelDB.load().then(function (res) {
      if (gen !== state.gen) return;   /* llegó tarde: ya estás en otra competición */
      state.loading = false;
      state.source = res.from;
      state.savedAt = res.savedAt;
      state.error = res.error || null;
      if (res.snapshot) setModel(res.snapshot);
      var waiting = state.waiting; state.waiting = [];
      onDone();
      waiting.forEach(function (f) { f(); });
    });
  }

  function setModel(snapshot) {
    state.snapshot = snapshot;
    /* Tus resultados de «Este mes», provisionales hasta que la liga los publique. */
    var extra = global.PadelEsteMes ? global.PadelEsteMes.provisionalMatches(snapshot) : [];
    if (extra.length) {
      snapshot = Object.assign({}, snapshot, { matches: snapshot.matches.concat(extra) });
    }
    state.model = L.build(snapshot);
    applyMe(state.model);
    state.calibration = L.calibrate(state.model);
    state.model.scale = state.calibration.scale;
    if (global.PadelApp && global.PadelApp.paintPairBtn) global.PadelApp.paintPairBtn();
  }

  /* Dos parejas distintas:
     · ownTeamId: la TUYA, solo si te has identificado en tu perfil. Sin perfil
       no hay ninguna: quien entra con el link ve la liga, no a Francisco.
     · myTeamId: la que estás MIRANDO. Por defecto la tuya; puedes elegir
       cualquiera y todas las pantallas de análisis la usan. */
  function applyMe(m) {
    var me = global.PadelDB.myPlayer();
    var found = null;
    if (me && me.label) {
      m.order.forEach(function (id) {
        var t = m.teams[id];
        if (!found && (t.playerA === me.label || t.playerB === me.label)) found = id;
      });
    }
    m.ownTeamId = found;
    applyView(m);
  }

  var VIEW_KEY = 'padel-scouting.viewpair.v1:';
  function viewKind(m) { return (m && m.season && m.season.kind) || 'masculina'; }
  function storedView(kind) {
    try { var v = global.localStorage.getItem(VIEW_KEY + kind); return v == null ? null : v; } catch (e) { return null; }
  }
  /* La pareja que miras vive en la temporada: si no juega en esta, vuelves a la tuya. */
  function inSeason(m, id) {
    return !!(id && m.teams[id] && m.matches.some(function (x) { return x.home === id || x.away === id; }));
  }
  function applyView(m) {
    var v = storedView(viewKind(m)), id = null;
    if (v === 'none') id = null;
    else if (v && inSeason(m, Number(v))) id = Number(v);
    else id = m.ownTeamId || null;
    Object.keys(m.teams).forEach(function (k) { m.teams[k].isMine = false; });
    m.myTeamId = id;
    if (id) m.teams[id].isMine = true;
  }
  /* id: número = esa pareja · null = vista general · 'own' = la tuya. */
  function setViewPair(id) {
    var m = state.model, kind = viewKind(m);
    try {
      if (id === 'own') global.localStorage.removeItem(VIEW_KEY + kind);
      else global.localStorage.setItem(VIEW_KEY + kind, id == null ? 'none' : String(id));
    } catch (e) {}
    if (global.PadelTemporada) global.PadelTemporada.softReset();
    if (m) applyView(m);
    if (m && state.rivalId === m.myTeamId) state.rivalId = null;
    if (global.PadelApp && global.PadelApp.paintPairBtn) global.PadelApp.paintPairBtn();
  }

  /* Cambiar de competición: otra temporada, otra foto, otro «nosotros». */
  function switchSeason(slug, done) {
    global.PadelDB.setSeason(slug);
    state.gen++; state.loading = false; state.waiting = [];
    /* Filtro, no navegación: se conservan el rival abierto y los ajustes de la
       pantalla; solo se olvida lo que depende del número de partidos. */
    var keepRival = state.rivalId;
    state.model = null; state.calibration = null;
    state.loader.result = null; state.loader.parsed = null;
    if (global.PadelTemporada) global.PadelTemporada.softReset();
    ensureLoaded(function () {
      var m = state.model;
      state.rivalId = m && keepRival && inSeason(m, keepRival) && keepRival !== m.myTeamId ? keepRival : null;
      (done || function () {})();
    });
  }

  function sourceNote() {
    if (!state.model) return '';
    if (state.error) {
      return '<div class="notice warn">Sin conexión con la base de datos. Estás viendo la última ' +
        'descarga' + (state.savedAt ? ' del ' + shortDate(state.savedAt) : '') + '.</div>';
    }
    if (state.source === 'cache') {
      return '<p class="field-note">Datos guardados en el móvil · ' + esc(shortDate(state.savedAt)) +
        ' · <button class="linkish" data-action="refresh">actualizar</button></p>';
    }
    return '<p class="field-note">Datos al día desde la liga · ' +
      '<button class="linkish" data-action="refresh">actualizar</button></p>';
  }

  function shortDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') +
      ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function loadingHtml(text) {
    return '<div class="empty"><img class="mark" src="assets/logo.png" alt=""><p>' +
      esc(text) + '</p></div>';
  }

  /* ============================================================
     Cargar un mes de liga
     ============================================================ */
  /* Meses pegados con su mes jugado (lo que elijas manda sobre lo propuesto). */
  function calMonths() {
    var l = state.loader, CAL = global.PadelCalendario;
    if (!l.parsed) return [];
    l.played = l.played || {};
    return l.parsed.months.map(function (M) {
      var def = M.label ? CAL.playedIdx(M.label, l.kind) : -1;
      var v = l.played[M.n];
      return { n: M.n, label: M.label, played: v == null ? def : v };
    });
  }

  function loaderCard() {
    var l = state.loader;
    var u = global.PadelAuth.user();

    var h = ['<div class="section" style="margin-top:26px"><div class="section-head">' +
      '<h2>Cargar datos</h2><span class="hint">' +
      (u ? esc(u.email || 'sesión iniciada') : 'hace falta sesión') + '</span></div>'];

    if (!l.open) {
      h.push('<button class="btn block" data-action="open-loader">Cargar una clasificación</button></div>');
      return h.join('');
    }

    h.push('<div class="card">');

    if (!u) {
      h.push(authForm());
      h.push('</div></div>');
      return h.join('');
    }

    h.push('<div class="btn-row" style="margin-bottom:16px">' +
      '<button class="btn ghost" data-action="sign-out">Cerrar sesión</button></div>');

    if (!global.PadelDB.isAdmin()) {
      h.push('<div class="notice"><b>Las cargas masivas solo las hace el administrador.</b> ' +
        'Así nadie puede romper la liga pegando cualquier cosa. Tus partidos y tus notas los apuntas en ' +
        '<button class="linkish" data-goto="registro">Registrar</button>.</div>');
      h.push('</div></div>');
      return h.join('');
    }

    h.push('<div class="field"><span class="field-label">Competición</span>' +
      '<div class="chips tight" data-chips="kind">' +
      [['masculina', 'Masculina'], ['mixta', 'Mixta'], ['femenina', 'Femenina']].map(function (k) {
        return '<button type="button" class="chip" data-value="' + k[0] + '" aria-pressed="' +
          (l.kind === k[0] ? 'true' : 'false') + '">' + k[1] + '</button>';
      }).join('') + '</div></div>');

    h.push('<p class="field-note">La temporada la decide el mes en que se jugó: <b>S1</b> febrero→julio ' +
      '(julio hasta agosto) y <b>S2</b> septiembre→enero (enero cuenta en el S2 del año anterior). ' +
      'Cargar dos veces lo mismo no duplica nada.</p>');

    h.push('<div class="field"><label for="ld-text">Clasificación</label>' +
      '<textarea id="ld-text" rows="6" placeholder="Pega aquí la clasificación completa, con los MES y los Grupo">' +
      esc(l.text) + '</textarea></div>');

    if (l.error) h.push('<div class="notice bad">' + esc(l.error) + '</div>');

    if (l.parsed) {
      var p = l.parsed;
      h.push('<div class="notice good"><b>He leído esto:</b>' +
        '<ul><li><b>' + p.months.length + ' meses</b>: ' +
        p.months.map(function (M) {
          return esc(M.label || ('Mes ' + M.n)) + ' (' + M.groups.length + ')';
        }).join(' · ') + '</li>' +
        '<li>' + p.teams.length + ' parejas</li>' +
        (p.matches.length ? '<li>' + p.matches.length + ' partidos, ' +
          p.matches.filter(function (m) { return m.walkover; }).length + ' de ellos WO</li>'
          : '<li>Aún sin resultados: se guardan los grupos de la ronda nueva</li>') +
        '<li>' + (p.warnings.length ? p.warnings.length + ' descuadres' : 'sin descuadres') + '</li>' +
        '<li>' + ((p.schedules || []).length ? p.schedules.length + ' partidos por jugar con fecha' : 'ningún partido por jugar con fecha') + '</li>' +
        '</ul><p class="field-note">Los partidos por jugar con fecha salen en La liga → Grupos y, si un partido vuestro aún no ' +
        'tenía fecha en Este mes, la coge de aquí.</p></div>');

      if (p.warnings.length) {
        h.push('<div class="notice warn">' + p.warnings.slice(0, 4).map(esc).join('<br>') + '</div>');
      }

      /* Calendario: mes de la web → mes en que se jugó → temporada. */
      var CAL = global.PadelCalendario, rowsCal = calMonths();
      h.push('<div class="card cal-card"><b>¿Cuándo se jugó cada mes?</b>' +
        '<p class="field-note">Propongo el mes con el nombre de la web. Cámbialo si no cuadra. Si pegas una ronda ya ' +
          'guardada (aunque la web le haya cambiado el nombre), la base la reconoce por sus grupos y no la duplica.</p>' +
        '<table class="table cal-t"><thead><tr><th>En la web</th><th>Se jugó en</th><th>Temporada</th></tr></thead><tbody>' +
        rowsCal.map(function (M) {
          var sem = CAL.semesterOf(M.played), yr = CAL.seasonYear(M.played);
          return '<tr><td>' + esc(M.label || ('Mes ' + M.n)) + '</td><td><select data-played="' + M.n + '">' +
            '<option value="">—</option>' + CAL.MESES.map(function (mm, i) {
              return '<option value="' + i + '"' + (M.played === i ? ' selected' : '') + '>' + mm + '</option>';
            }).join('') + '</select></td><td>' + (M.played >= 0 ? esc(CAL.slugFor(yr, sem, l.kind)) : '<i>elige el mes</i>') + '</td></tr>';
        }).join('') + '</tbody></table></div>');

      /* Nombres que se van a unir, dentro del texto y contra la base. */
      /* Siempre «corto → largo», una línea por nombre corto. */
      var mergeMap = {}, mergeOrder = [];
      function addMerge(short, long, inBase) {
        if (!mergeMap[short]) { mergeMap[short] = { long: long, inBase: false }; mergeOrder.push(short); }
        if (inBase) mergeMap[short].inBase = true;
      }
      (p.aliases || []).forEach(function (a) { addMerge(a.from, a.to, false); });
      var known = knownPlayerNames();
      (global.LigaParser.mergesAgainstKnown(global.LigaParser.playerNames(p), known) || [])
        .forEach(function (m) {
          var short = m.keeps === m.existing ? m.incoming : m.existing;
          addMerge(short, m.keeps, true);
        });
      var merges = mergeOrder.map(function (k) {
        return esc(k) + ' → ' + esc(mergeMap[k].long) +
          (mergeMap[k].inBase ? ' <span class="tag">ya en la base</span>' : '');
      });
      if (merges.length) {
        h.push('<div class="notice warn"><b>Voy a tratar estos nombres como la misma persona</b>' +
          '<p class="field-note" style="margin:7px 0">La liga corta los nombres a 10 letras. ' +
          'Solo uno cuando el corto mide justo 10 y es el principio del largo. ' +
          'Si alguno no te cuadra, dímelo antes de guardar.</p>' +
          '<ul><li>' + merges.join('</li><li>') + '</li></ul></div>');
      }
      if ((p.suspicious || []).length) {
        h.push('<div class="notice"><b>Estos se parecen pero NO los uno</b>' +
          '<p class="field-note" style="margin:7px 0">El corto no mide 10 letras, así que puede ser ' +
          'un nombre completo de otra persona. Lo dejo como está.</p><ul><li>' +
          p.suspicious.slice(0, 6).map(function (x) {
            return esc(x.shorter) + ' ~ ' + esc(x.longer);
          }).join('</li><li>') + '</li></ul></div>');
      }
    }

    (l.results || []).forEach(function (r) {
      var viewing = global.PadelDB.currentSeason() === r.season;
      h.push('<div class="notice good"><b>Guardado en la base: ' + esc(r.season) + ' (' + esc(r.kind) + ').</b><ul>' +
        '<li>' + r.monthsUpserted + ' meses · ' + r.groupsAdded + ' grupos nuevos</li>' +
        '<li>' + r.matchesAdded + ' partidos nuevos</li>' +
        '<li>' + r.teamsAdded + ' parejas nuevas · ' + r.playersAdded + ' jugadores nuevos</li>' +
        '<li>' + r.standingsUpserted + ' posiciones de clasificación</li>' +
        '</ul><p class="field-note">Si vuelves a cargar el mismo texto, «partidos nuevos» sale 0: ' +
        'eso confirma que ya estaba todo dentro.</p>' +
        (viewing ? '' : '<div class="btn-row"><button class="btn primary" data-action="view-season" data-slug="' +
          esc(r.season) + '">Verla ahora</button></div>') + '</div>');
    });

    h.push('<div class="btn-row">' +
      '<button class="btn" data-action="parse"' + (l.busy ? ' disabled' : '') + '>' +
      (l.busy ? 'Leyendo…' : 'Analizar') + '</button>' +
      (l.parsed ? '<button class="btn primary" data-action="save-league"' +
        (l.busy ? ' disabled' : '') + '>Guardar en la base</button>' : '') +
      '</div>');

    h.push('</div></div>');
    return h.join('');
  }

  /* Nombres de jugador que ya están cargados, para avisar de enlaces. */
  /* Quién eres en la liga: una vez por cuenta, vale para todas las competiciones. */
  function meBlock() {
    var me = global.PadelDB.myPlayer(), st = state.me;
    var h = ['<div class="me-block" id="me-block">'];
    if (me && me.label && !st.editing) {
      h.push('<p class="me-line">En la liga eres <b>' + esc(me.label) + '</b> · ' +
        '<button class="linkish" data-action="me-edit">cambiar</button></p>');
      if (state.model && !state.model.ownTeamId) {
        h.push('<p class="field-note">En esta competición no apareces todavía.</p>');
      }
      h.push('</div>');
      return h.join('');
    }
    h.push('<label for="me-q" class="field-label">¿Quién eres en la liga?</label>' +
      '<input type="search" id="me-q" placeholder="Escribe tu nombre como sale en la liga" value="' +
      esc(st.query) + '" autocomplete="off">');
    var q = PadelNorm(st.query);
    if (q.length >= 2) {
      var hits = knownPlayerNames().filter(function (n) { return PadelNorm(n).indexOf(q) >= 0; })
        .sort().slice(0, 8);
      h.push(hits.length
        ? '<div class="me-hits">' + hits.map(function (n) {
            return '<button type="button" class="chip" data-me="' + esc(n) + '">' + esc(n) + '</button>';
          }).join('') + '</div>'
        : '<p class="field-note">No sale nadie así en esta competición.</p>');
    } else {
      h.push('<p class="field-note">Así la app sabe cuál es tu pareja en cada competición.</p>');
    }
    if (st.error) h.push('<div class="notice bad">' + esc(st.error) + '</div>');
    h.push('</div>');
    return h.join('');
  }

  function PadelNorm(x) {
    return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function bindMe(view, redraw) {
    var edit = view.querySelector('[data-action="me-edit"]');
    if (edit) edit.addEventListener('click', function () { state.me.editing = true; redraw(); });
    var q = document.getElementById('me-q');
    if (q) q.addEventListener('input', function () {
      state.me.query = q.value;
      var pos = q.selectionStart;
      redraw();
      var again = document.getElementById('me-q');
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) {} }
    });
    view.querySelectorAll('[data-me]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.me.busy = true; state.me.error = null;
        global.PadelDB.saveProfile(b.getAttribute('data-me')).then(function () {
          state.me = { query: '', busy: false, error: null, editing: false };
          if (state.model) applyMeAgain();
          redraw();
        }).catch(function (err) {
          state.me.busy = false; state.me.error = err.message; redraw();
        });
      });
    });
  }

  function applyMeAgain() {
    applyMe(state.model);
  }

  function knownPlayerNames() {
    if (!state.model) return [];
    var names = {};
    state.model.order.forEach(function (id) {
      var t = state.model.teams[id];
      if (t.playerA) names[t.playerA] = true;
      if (t.playerB) names[t.playerB] = true;
    });
    return Object.keys(names);
  }

  function authForm() {
    var a = state.auth;
    var up = a.mode === 'up';
    if (a.mode === 'forgot') {
      return '<p class="field-note" style="margin-bottom:14px">Escribe el email de tu cuenta y te mandamos un enlace ' +
        'para poner una contraseña nueva.</p>' +
        (a.error ? '<div class="notice bad">' + esc(a.error) + '</div>' : '') +
        (a.message ? '<div class="notice good">' + esc(a.message) + '</div>' : '') +
        '<div class="field"><label for="au-email">Email</label>' +
        '<input type="email" id="au-email" autocomplete="username" value="' + esc(a.email) + '"></div>' +
        '<div class="btn-row"><button class="btn primary" data-action="auth-recover"' + (a.busy ? ' disabled' : '') + '>' +
        (a.busy ? 'Un momento…' : 'Enviarme el enlace') + '</button>' +
        '<button class="btn ghost" data-action="auth-back">Volver a entrar</button></div>';
    }
    return '<p class="field-note" style="margin-bottom:14px">Leer la liga no pide nada. ' +
      'Para <b>escribir</b> sí hace falta tu cuenta: así puedes enseñar el enlace a quien quieras ' +
      'sin que nadie pueda tocar los datos.</p>' +
      (a.error ? '<div class="notice bad">' + esc(a.error) + '</div>' : '') +
      (a.message ? '<div class="notice good">' + esc(a.message) + '</div>' : '') +
      (a.pendingEmail ? '<p class="field-note">¿No te llega? <button class="linkish" data-action="auth-resend">' +
        'Enviarme otro correo</button></p>' : '') +
      '<div class="field"><label for="au-email">Email</label>' +
      '<input type="email" id="au-email" autocomplete="username" value="' + esc(a.email) + '"></div>' +
      '<div class="field"><label for="au-pass">Contraseña</label>' +
      '<input type="password" id="au-pass" autocomplete="' + (up ? 'new-password' : 'current-password') + '" value="' + esc(a.password) + '">' +
      (up ? '' : '<p class="field-note"><button class="linkish" data-action="auth-forgot">¿Olvidaste la contraseña?</button></p>') + '</div>' +
      '<div class="btn-row"><button class="btn primary" data-action="auth-go"' +
      (a.busy ? ' disabled' : '') + '>' +
      (a.busy ? 'Un momento…' : (up ? 'Crear cuenta' : 'Entrar')) + '</button>' +
      '<button class="btn ghost" data-action="auth-mode">' +
      (up ? 'Ya tengo cuenta' : 'Crear cuenta') + '</button></div>';
  }

  function bindLoader(view, redraw) {
    var l = state.loader;

    var open = view.querySelector('[data-action="open-loader"]');
    if (open) open.addEventListener('click', function () { l.open = true; redraw(); });

    bindAuth(view, redraw);
    bindLoaderBody(view, redraw);
  }

  /* Entrar / crear cuenta / salir. Lo usan la carga, Mi perfil y la bienvenida. */
  function bindAuth(view, redraw, onSignedIn) {
    var a = state.auth;
    var email = document.getElementById('au-email');
    if (email) email.addEventListener('input', function () { a.email = email.value; });
    var pass = document.getElementById('au-pass');
    if (pass) pass.addEventListener('input', function () { a.password = pass.value; });

    var mode = view.querySelector('[data-action="auth-mode"]');
    if (mode) mode.addEventListener('click', function () {
      a.mode = a.mode === 'in' ? 'up' : 'in';
      a.error = null; a.message = null;
      redraw();
    });

    var fg = view.querySelector('[data-action="auth-forgot"]');
    if (fg) fg.addEventListener('click', function () { a.mode = 'forgot'; a.error = null; a.message = null; a.password = ''; redraw(); });
    var bk = view.querySelector('[data-action="auth-back"]');
    if (bk) bk.addEventListener('click', function () { a.mode = 'in'; a.error = null; a.message = null; redraw(); });
    var rc = view.querySelector('[data-action="auth-recover"]');
    if (rc) rc.addEventListener('click', function () {
      var to = String(a.email || '').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { a.error = 'Escribe bien tu email.'; a.message = null; redraw(); return; }
      a.busy = true; a.error = null; a.message = null; redraw();
      global.PadelAuth.recover(to).then(function () {
        a.busy = false;
        a.message = 'Si ' + to + ' tiene cuenta, te llegará un correo con un enlace para poner una contraseña nueva. ' +
          'Ábrelo en este mismo aparato. Si no lo ves en unos minutos, mira en spam o promociones.';
        redraw();
      }).catch(function (err) { a.busy = false; a.error = err.message; redraw(); });
    });

    var rs = view.querySelector('[data-action="auth-resend"]');
    if (rs) rs.addEventListener('click', function () {
      var to = a.pendingEmail || a.email;
      if (!to) { a.error = 'Escribe tu email arriba.'; redraw(); return; }
      global.PadelAuth.resend(to).then(function () {
        a.error = null; a.message = 'Te he enviado otro correo a ' + to + '.'; redraw();
      }).catch(function (err) { a.error = err.message; redraw(); });
    });

    var go = view.querySelector('[data-action="auth-go"]');
    if (go) go.addEventListener('click', function () {
      a.busy = true; a.error = null; a.message = null;
      redraw();
      var op = a.mode === 'up'
        ? global.PadelAuth.signUp(a.email, a.password)
        : global.PadelAuth.signIn(a.email, a.password);
      op.then(function (data) {
        a.busy = false;
        a.password = '';
        if (a.mode === 'up' && !(data && data.access_token)) {
          a.message = '¡Cuenta creada! Te hemos enviado un correo a ' + a.email + '. Toca el botón «Confirmar mi cuenta» ' +
            'y volverás aquí ya dentro. Si no lo ves en unos minutos, mira en spam o promociones.';
          a.pendingEmail = a.email;
          a.mode = 'in';
          redraw(); return;
        }
        /* Si la base no contesta no se sabe si faltan datos: no se molesta con la bienvenida. */
        global.PadelDB.fetchProfile().then(function (p) { return { ok: true, p: p }; },
          function () { return { ok: false, p: null }; }).then(function (r) {
          if (state.model) applyMe(state.model);
          redraw();
          if (global.PadelShell) {
            if (r.ok) global.PadelShell.onProfile(r.p); else global.PadelShell.paintAvatar();
          }
          if (onSignedIn) onSignedIn(r.p);
        });
      }).catch(function (err) {
        a.busy = false; a.error = err.message; redraw();
      });
    });

    var out = view.querySelector('[data-action="sign-out"]');
    if (out) out.addEventListener('click', function () {
      global.PadelAuth.signOut().then(function () {
        global.PadelDB.rememberMe(null);
        if (state.model) {
          /* Sin sesión no hay «tu» pareja. */
          var snap = null; try { snap = global.PadelDB.readCache().snapshot; } catch (e) {}
          if (snap) setModel(snap);
        }
        if (global.PadelShell) global.PadelShell.onProfile(null);
        redraw();
      });
    });
  }

  function bindLoaderBody(view, redraw) {
    var l = state.loader;

    /* Con sesión pero sin saber aún si eres admin: se pregunta una vez a la base. */
    if (global.PadelAuth.user() && !global.PadelDB.myPlayer() && !state.adminAsked) {
      state.adminAsked = true;
      global.PadelDB.fetchProfile().then(function () { redraw(); }).catch(function () {});
    }

    bindMe(view, redraw);

    view.querySelectorAll('[data-action="view-season"]').forEach(function (vs) {
      vs.addEventListener('click', function () {
        var slug = vs.getAttribute('data-slug');
        switchSeason(slug, function () {
          global.PadelApp.refreshSeasons().then(function () { global.PadelApp.go('temporada'); });
        });
      });
    });

    /* --- carga --- */
    ['slug', 'name', 'text'].forEach(function (f) {
      var el = document.getElementById('ld-' + f);
      if (el) el.addEventListener('input', function () { l[f] = el.value; });
    });
    var first = document.getElementById('ld-first');
    if (first) first.addEventListener('change', function () {
      l.firstMonth = first.value === '' ? null : Number(first.value);
    });
    var kinds = view.querySelector('[data-chips="kind"]');
    if (kinds) kinds.addEventListener('click', function (ev) {
      var chip = ev.target.closest('.chip');
      if (!chip) return;
      var prevSuggestion = suggestSlug(l.kind);
      l.kind = chip.getAttribute('data-value');
      if (!l.slug.trim() || normSlug(l.slug) === prevSuggestion) l.slug = suggestSlug(l.kind);
      redraw();
    });

    view.querySelectorAll('[data-played]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        l.played = l.played || {};
        l.played[sel.getAttribute('data-played')] = sel.value === '' ? -1 : Number(sel.value);
        redraw();
      });
    });

    var parseBtn = view.querySelector('[data-action="parse"]');
    if (parseBtn) parseBtn.addEventListener('click', function () {
      l.error = null; l.results = null; l.parsed = null; l.played = {};
      if (!l.text.trim()) { l.error = 'Pega primero la clasificación.'; redraw(); return; }
      try {
        var parsed = global.LigaParser.parse(l.text);
        /* Una ronda recién publicada (el día 1) aún no tiene resultados, pero sí grupos:
           vale igual, porque sirve para saber quién juega contra quién. */
        var conGrupos = parsed.months.some(function (M) {
          return M.groups.some(function (G) { return G.teams.length >= 2; });
        });
        if (!parsed.matches.length && !conGrupos) {
          l.error = 'No he encontrado ningún grupo ni resultado. ¿Se han copiado las tabulaciones de la tabla?';
        } else {
          l.parsed = parsed;
        }
      } catch (e) {
        l.error = 'No he podido leerlo: ' + e.message;
      }
      redraw();
    });

    var saveBtn = view.querySelector('[data-action="save-league"]');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      if (!l.parsed) return;
      var CAL = global.PadelCalendario, cal = calMonths();
      if (cal.some(function (M) { return M.played == null || M.played < 0; })) {
        l.error = 'Dime en qué mes se jugó cada ronda (tabla de arriba).'; redraw(); return;
      }
      var groups = CAL.plan(cal, l.kind);
      /* Un identificador no puede ser de dos competiciones. */
      for (var gi = 0; gi < groups.length; gi++) {
        var cur = (state.seasons || []).filter(function (x) { return x.slug === groups[gi].slug; })[0];
        if (cur && (cur.kind || 'masculina') !== l.kind) {
          l.error = '«' + groups[gi].slug + '» ya es de la competición ' + cur.kind + '.'; redraw(); return;
        }
      }
      l.busy = true; l.error = null; redraw();

      var payload = global.LigaParser.toPayload(l.parsed, {
        slug: 'x', name: 'x', kind: l.kind, source: 'paste'
      }, l.text);
      var playedOf = {};
      cal.forEach(function (M) { playedOf[M.n] = CAL.MESES[M.played]; });
      /* Un mes sin nombre en la web toma el del mes en que se jugó. */
      payload.months = payload.months.map(function (m) {
        var generic = /^\s*mes\s+\d+\s*$/i.test(m[1] || '');
        return [m[0], generic ? playedOf[m[0]] : m[1], playedOf[m[0]]];
      });

      /* Un envío por temporada, uno detrás de otro. */
      var results = [];
      var chain = Promise.resolve();
      groups.forEach(function (G) {
        var ns = {};
        G.months.forEach(function (M) { ns[M.n] = true; });
        var pick = function (arr) { return arr.filter(function (r) { return ns[r[0]]; }); };
        var sub = Object.assign({}, payload, {
          season: { slug: G.slug, name: G.name, kind: l.kind, startsOn: G.year + (G.sem === 1 ? '-02-01' : '-09-01') },
          months: pick(payload.months), groups: pick(payload.groups),
          standings: pick(payload.standings), matches: pick(payload.matches), schedules: pick(payload.schedules || [])
        });
        chain = chain.then(function () {
          return global.PadelDB.callAuthed('ingest_league', { payload: sub }).then(function (res) { results.push(res); });
        });
      });
      chain.then(function () {
        l.busy = false; l.results = results; l.parsed = null; l.text = '';
        global.PadelDB.clearCache();
        if (global.PadelApp && global.PadelApp.refreshSeasons) global.PadelApp.refreshSeasons();
        module_reload(redraw);
      }).catch(function (err) {
        l.busy = false; l.results = results.length ? results : null; l.error = err.message; redraw();
      });
    });
  }

  function seasonsNote() {
    var list = state.seasons || [];
    if (!list.length) return '';
    return ' (ya cargadas: ' + list.map(function (x) {
      return '<b>' + esc(x.slug) + '</b> ' + esc(x.kind);
    }).join(', ') + ')';
  }

  function currentSeasonSlug() {
    var m = state.model, slug = (m && m.season && m.season.slug) || '2026-s1';
    /* En «todo el recorrido» se sugiere la temporada más reciente. */
    if (/^all:/.test(slug) && global.PadelApp) slug = global.PadelApp.latestSlugOfKind(slug.slice(4));
    return slug.replace(/-(mixta|femenina|mixto)$/, '');
  }

  /* Minúsculas y guiones: «2026-S1 Mixta» y «2026-s1-mixta» son lo mismo. */
  function normSlug(v) {
    return String(v || '').trim().toLowerCase().replace(/\s+/g, '-');
  }

  function suggestSlug(kind) {
    var base = currentSeasonSlug();
    return kind === 'masculina' ? base : base + '-' + kind;
  }

  function module_reload(done) {
    var gen = state.gen;
    global.PadelDB.load({ force: true }).then(function (res) {
      if (gen !== state.gen) return;
      state.source = res.from; state.savedAt = res.savedAt; state.error = res.error || null;
      if (res.snapshot) setModel(res.snapshot);
      done();
    });
  }

  function calibrationCard() {
    var c = state.calibration;
    if (!c) return '';
    return '<div class="section"><div class="section-head"><h2>Fiabilidad de la proyección</h2></div>' +
      '<div class="card"><p class="field-note">' +
      'El motor acierta quién gana en el <b>' + pct(c.accuracy, 1) + '</b> de los ' + c.matches +
      ' partidos ya jugados de la liga. Tirar una moneda sería 50%. ' +
      'Es una ayuda para preparar, no un pronóstico fiable.</p>' +
      '<div style="margin-top:12px">' + c.buckets.map(function (b) {
        return '<div class="freq"><span>Cuando dice ' + pct(b.predicted) + '</span>' +
          '<span class="c">gana el ' + pct(b.observed) + ' · n=' + b.n + '</span></div>';
      }).join('') + '</div>' +
      '<p class="field-note" style="margin-top:12px">Dato aparte, por si alguna vez cuadra algo raro: ' +
      'en la tabla de la liga el equipo listado primero gana el ' + pct(c.orderBias, 1) +
      ' de los partidos. Ese orden depende del resultado, así que no se usa para nada.</p>' +
      '</div></div>';
  }

  function stat(value, key, sub) {
    return '<div class="stat"><div class="n">' + value + '</div>' +
      '<div class="k">' + esc(key) + '</div>' +
      (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
  }

  /* ============================================================
     RIVAL
     ============================================================ */
  function renderRival(view, bind) {
    var A = global.PadelApp, seq = A && A.navSeq ? A.navSeq() : null;
    ensureLoaded(function () { if (seq == null || A.still(seq)) paintRival(view, bind); });
    if (!state.model) view.innerHTML = loadingHtml('Cargando la liga…');
  }

  function paintRival(view, bind) {
    if (!state.model) {
      view.innerHTML = '<div class="notice bad">No he podido cargar la liga.</div>';
      return;
    }
    var m = state.model;
    var h = [];
    if (!m.myTeamId) {
      view.innerHTML = '<div class="notice">El rival se mira desde una pareja: elige primero cuál ' +
        '(arriba, «Pareja»). Si juegas en la liga, dinos quién eres en <button class="linkish" data-goto="perfil">Mi perfil</button>.</div>';
      bind(); return;
    }

    h.push('<div class="field"><input type="text" id="rival-search" placeholder="Buscar pareja o jugador" ' +
      'autocomplete="off" value="' + esc(state.rivalQuery) + '"></div>');

    if (!state.rivalId) {
      h.push(rivalList(m));
      view.innerHTML = h.join('');
      bind();
      return;
    }

    h.push(rivalReport(m, state.rivalId));
    view.innerHTML = h.join('');
    bind();
  }

  function rivalList(m) {
    var q = state.rivalQuery.trim().toLowerCase();
    var last = m.lastMonth;
    var rows = m.order.filter(function (id) { return id !== m.myTeamId; })
      .map(function (id) {
        var t = m.teams[id];
        var l = m.ladder[last] && m.ladder[last][id];
        return { id: id, label: t.label, place: l ? l.place : null, group: l ? l.group : null,
                 rating: t.rating };
      })
      .filter(function (r) { return !q || r.label.toLowerCase().indexOf(q) >= 0; })
      .sort(function (a, b) {
        if (a.place == null && b.place == null) return b.rating - a.rating;
        if (a.place == null) return 1;
        if (b.place == null) return -1;
        return a.place - b.place;
      });

    if (!rows.length) return '<div class="notice">Ninguna pareja coincide.</div>';

    var mine = m.ladder[last] && m.ladder[last][m.myTeamId];
    return '<p class="field-note" style="margin-bottom:10px">' + rows.length +
      ' parejas · ordenadas por puesto</p>' +
      rows.map(function (r) {
        var rel = (mine && r.place != null)
          ? (r.place < mine.place ? 'arriba' : (r.place > mine.place ? 'abajo' : 'igual'))
          : '';
        return '<button class="rival-line" data-rival="' + r.id + '">' +
          '<span class="rl-place">' + (r.place == null ? '—' : '#' + r.place) + '</span>' +
          '<span class="rl-name">' + esc(r.label) + '</span>' +
          (rel ? '<span class="rl-rel is-' + rel + '">' + rel + '</span>' : '') +
          '</button>';
      }).join('');
  }

  function rivalReport(m, id) {
    var me = L.teamStats(m, m.myTeamId);
    var them = L.teamStats(m, id);
    var h2h = L.headToHead(m, m.myTeamId, id);
    var proj = L.project(m, m.myTeamId, id, { scale: m.scale });
    var monthLabel = {};
    m.months.forEach(function (x) { monthLabel[x.n] = x.label; });

    var h = ['<button class="btn ghost" data-action="clear-rival" style="margin-bottom:16px">← Otra pareja</button>'];

    h.push('<div class="card card-top"><h3>' + esc(them.label) + '</h3>' +
      '<p class="field-note">' + esc(them.playerA) + ' · ' + esc(them.playerB) + '</p></div>');

    /* --- Proyección --- */
    var strong = proj.winProbability >= 0.5;
    h.push('<div class="section" style="margin-top:20px"><div class="section-head">' +
      '<h2>Qué puede pasar</h2><span class="hint">' + proj.simulations + ' simulaciones</span></div>');
    h.push('<div class="card projection">' +
      '<div class="proj-main"><div class="proj-n ' + (strong ? 'good' : 'bad') + '">' +
      pct(proj.winProbability) + '</div>' +
      '<div class="proj-k">probabilidad de que ganemos</div></div>' +
      '<div class="proj-bars">' + proj.setOutcomes.map(function (o) {
        var mineWin = o.label === '2-0' || o.label === '2-1';
        return '<div class="bar-row"><span class="lab">' + o.label + '</span>' +
          '<span class="track"><i class="' + (mineWin ? '' : 'low') + '" style="width:' +
          Math.max(2, Math.round(o.p * 100)) + '%"></i></span>' +
          '<span class="val">' + pct(o.p) + '</span></div>';
      }).join('') + '</div>' +
      '<p class="field-note">Juegos esperados ' + proj.expectedGamesFor.toFixed(1) + '–' +
      proj.expectedGamesAgainst.toFixed(1) + ' · a tres sets ' + pct(proj.threeSetProbability) +
      '. El motor acierta el ' + pct(state.calibration.accuracy, 1) + ' de las veces: ' +
      'úsalo para decidir el plan, no para dar el partido por hecho.</p>' +
      '</div></div>');

    /* --- Historial directo --- */
    h.push('<div class="section"><div class="section-head"><h2>¿Ya hemos jugado?</h2></div><div class="card">');
    if (!h2h.played) {
      h.push('<p class="field-note">Nunca os habéis cruzado en esta temporada.</p>');
    } else {
      h.push('<p class="lede" style="margin-bottom:12px"><b>' + h2h.aWon + '–' + h2h.bWon +
        '</b> a nuestro favor en ' + h2h.played + (h2h.played === 1 ? ' partido' : ' partidos') + '.</p>');
      h.push(h2h.matches.map(function (x) {
        return '<div class="freq"><span>' + esc(monthLabel[x.month] || ('Mes ' + x.month)) +
          (x.superTieBreak ? ' <span class="tag tb">TB</span>' : '') + '</span><span class="c">' +
          (x.walkover ? 'WO' : x.sets.map(function (s) { return s[0] + '-' + s[1]; }).join('  ')) +
          ' · ' + (x.aWon ? 'ganamos' : 'perdimos') + '</span></div>';
      }).join(''));
    }
    h.push('</div></div>');

    /* --- Comparativa --- */
    h.push('<div class="section"><div class="section-head"><h2>Ellos vs nosotros</h2></div>');
    h.push('<div class="card">' + compareRow('Puesto en la liga',
        them.last ? '#' + them.last.place : '—', me.last ? '#' + me.last.place : '—',
        them.last && me.last ? (them.last.place < me.last.place ? 'them' : 'me') : null) +
      compareRow('Grupo', them.last ? 'G' + them.last.group : '—', me.last ? 'G' + me.last.group : '—',
        them.last && me.last ? (them.last.group < me.last.group ? 'them' : 'me') : null) +
      compareRow('Balance', them.won + '–' + them.lost, me.won + '–' + me.lost,
        (them.won - them.lost) > (me.won - me.lost) ? 'them' : 'me') +
      compareRow('% de juegos', them.gamePct == null ? '—' : Math.round(them.gamePct) + '%',
        me.gamePct == null ? '—' : Math.round(me.gamePct) + '%',
        (them.gamePct || 0) > (me.gamePct || 0) ? 'them' : 'me') +
      compareRow('Super tie-breaks', them.superTieBreaksWon + '/' + them.superTieBreaks,
        me.superTieBreaksWon + '/' + me.superTieBreaks, null) +
      compareRow('Movimiento', climbText(them.climb), climbText(me.climb),
        (them.climb || 0) > (me.climb || 0) ? 'them' : 'me') +
      '</div></div>');

    /* --- Su trayectoria --- */
    h.push('<div class="section"><div class="section-head"><h2>Cómo vienen</h2>' +
      '<span class="hint">forma: ' + (them.form.length ? them.form.join(' ') : 'sin datos') +
      '</span></div><div class="card">' +
      them.byMonth.map(function (x) {
        return '<div class="freq"><span>' + esc(x.label) + '</span><span class="c">' +
          (x.played ? x.won + '–' + x.lost : '—') +
          (x.group ? ' · G' + x.group + ' · #' + x.place : ' · no jugó') + '</span></div>';
      }).join('') + '</div></div>');

    /* --- Las otras parejas de esos jugadores --- */
    var others = L.playerTeams(m, them.playerA, id).concat(L.playerTeams(m, them.playerB, id));
    if (others.length) {
      h.push('<div class="section"><div class="section-head"><h2>Los mismos jugadores, otra pareja</h2>' +
        '<span class="hint">en esta liga se cambia de compañero</span></div><div class="card">' +
        others.map(function (o) {
          var st = L.teamStats(m, o.id);
          return '<button class="rival-line" data-rival="' + o.id + '">' +
            '<span class="rl-place">' + (st.last ? '#' + st.last.place : '—') + '</span>' +
            '<span class="rl-name">' + esc(o.label) + '<br>' +
            '<small style="color:var(--mute);font:400 11px/1.5 var(--mono)">' +
            st.won + '–' + st.lost + ' · ' + o.months.map(function (n) {
              return (monthLabel[n] || n).slice(0, 3);
            }).join(' ') + '</small></span></button>';
        }).join('') +
        '<p class="field-note">Si el que te preocupa es el jugador y no la pareja, mira también ' +
        'cómo le ha ido aquí.</p></div></div>');
    }

    /* --- Lectura --- */
    h.push('<div class="section"><div class="section-head"><h2>Lectura</h2></div>' +
      readings(m, me, them, h2h, proj).map(function (t, i) {
        return '<div class="brief-bullet"><span class="i">' + (i + 1) + '</span><div><p>' +
          t + '</p></div></div>';
      }).join('') + '</div>');

    return h.join('');
  }

  function climbText(c) {
    if (c == null) return '—';
    if (c > 0) return '↑ ' + c;
    if (c < 0) return '↓ ' + (-c);
    return '=';
  }

  function compareRow(label, them, mine, winner) {
    return '<div class="cmp"><span class="cmp-them' + (winner === 'them' ? ' win' : '') + '">' +
      esc(them) + '</span><span class="cmp-k">' + esc(label) + '</span>' +
      '<span class="cmp-me' + (winner === 'me' ? ' win' : '') + '">' + esc(mine) + '</span></div>';
  }

  /* Frases derivadas de los datos. Ninguna se inventa: si el dato no
     está, la frase no aparece. */
  function readings(m, me, them, h2h, proj) {
    var out = [];
    var gap = (them.last && me.last) ? me.last.place - them.last.place : null;

    if (gap != null && gap > 0) {
      out.push('Hoy están <b>' + gap + ' puesto' + (gap === 1 ? '' : 's') + ' por encima</b> ' +
        'en la escalera. Tus ' + me.lost + ' derrotas fueron todas contra equipos que, ' +
        'el mes en que jugasteis, estaban por encima (' + lossesAbove(m, me) + ' de ' + me.lost + ').');
    } else if (gap != null && gap < 0) {
      out.push('Hoy están <b>' + (-gap) + ' puesto' + (gap === -1 ? '' : 's') + ' por debajo</b>. ' +
        'Ojo: lo que cuenta es dónde estaban <b>el mes que os cruzáis</b>; contra quien estaba por ' +
        'debajo en ese momento tu balance es ' + recordBelow(m, me) + '.');
    }

    if (h2h.played) {
      var tight = h2h.matches.filter(function (x) { return x.superTieBreak; }).length;
      out.push('Ya os habéis cruzado ' + h2h.played + (h2h.played === 1 ? ' vez' : ' veces') +
        ': ' + h2h.aWon + '–' + h2h.bWon +
        (tight ? ', con ' + tight + ' partido' + (tight === 1 ? '' : 's') + ' decidido en super tie-break' : '') +
        '.');
    } else {
      out.push('No os habéis cruzado todavía, así que la proyección solo se apoya en cómo le ha ido ' +
        'a cada uno contra el resto.');
    }

    var f = them.form.slice(0, 3);
    if (f.length === 3) {
      var w = f.filter(function (x) { return x === 'V'; }).length;
      if (w === 3) out.push('Vienen lanzados: <b>han ganado los últimos 3</b>. Cuenta con que salgan enchufados.');
      else if (w === 0) out.push('Vienen de <b>perder los últimos 3</b>. Un arranque sólido puede hundirles el partido.');
      else out.push('Forma irregular: ' + f.join(' ') + ' en sus últimos tres. El arranque va a pesar.');
    }

    if (proj.threeSetProbability > 0.45) {
      out.push('El motor da <b>' + pct(proj.threeSetProbability) + ' de que se vaya al super tie-break</b>. ' +
        'Prepárate para un partido largo: el físico y las decisiones del final cuentan.');
    }

    return out.slice(0, 4);
  }

  function lossesAbove(m, me) {
    var n = 0;
    m.matches.forEach(function (x) {
      if (x.home !== m.myTeamId && x.away !== m.myTeamId) return;
      if (x.walkover) return;
      var mine = x.home === m.myTeamId;
      if (mine === x.homeWon) return;
      var rivalId = mine ? x.away : x.home;
      var l = m.ladder[x.month];
      if (l && l[rivalId] && l[m.myTeamId] && l[rivalId].place < l[m.myTeamId].place) n++;
    });
    return n;
  }

  function recordBelow(m, me) {
    var w = 0, l = 0;
    m.matches.forEach(function (x) {
      if (x.home !== m.myTeamId && x.away !== m.myTeamId) return;
      if (x.walkover) return;
      var mine = x.home === m.myTeamId;
      var rivalId = mine ? x.away : x.home;
      var lad = m.ladder[x.month];
      if (!lad || !lad[rivalId] || !lad[m.myTeamId]) return;
      if (lad[rivalId].place <= lad[m.myTeamId].place) return;
      if (mine === x.homeWon) w++; else l++;
    });
    return w + '–' + l;
  }

  /* Vuelve a calcular con la última foto (p. ej. tras apuntar un resultado). */
  function rebuild() {
    if (state.snapshot) setModel(state.snapshot);
  }

  global.PadelLiga = {
    state: state, switchSeason: switchSeason, applyMe: applyMe, rebuild: rebuild, setViewPair: setViewPair,
    esc: esc, pct: pct, stat: stat,
    loaderCard: loaderCard, bindLoader: bindLoader, authForm: authForm, bindAuth: bindAuth,
    knownPlayerNames: knownPlayerNames, meBlock: meBlock, bindMe: bindMe,
    calibrationCard: calibrationCard, sourceNote: sourceNote,
    loadingHtml: loadingHtml, shortDate: shortDate,
    renderRival: renderRival,
    ensureLoaded: ensureLoaded,
    reload: function (onDone) {
      state.loading = true;
      global.PadelDB.load({ force: true }).then(function (res) {
        state.loading = false;
        state.source = res.from; state.savedAt = res.savedAt; state.error = res.error || null;
        if (res.snapshot) {
          state.model = L.build(res.snapshot);
          state.calibration = L.calibrate(state.model);
          state.model.scale = state.calibration.scale;
        }
        onDone();
      });
    }
  };
})(window);
