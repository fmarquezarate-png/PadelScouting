/* ============================================================
   club-admin.js · lo que solo ven los administradores
   1. Configuración → «Administradores»: lista, añadir por correo y quitar.
      La base no deja quitar al último (admin_list / admin_add / admin_remove).
   2. «Pistas de la semana»: los partidos con fecha de la semana, cada uno una
      vez, con un desplegable de pista. Avisa si dos partidos chocan en la misma
      pista y si las dos parejas apuntaron fechas distintas. Al guardar, la base
      avisa a los cuatro jugadores. Base: club_week_matches, set_court.
   3. «Panel del club»: todo lo de gestión junto (pistas, ajustes del club y
      administradores). Los ajustes (número y nombre de las pistas, lo que dura
      un partido, la hora de los recordatorios) se guardan con club_settings_set.
   El número de pistas y los minutos salen de los ajustes (js/ajustes.js).
   ============================================================ */
(function (global) {
  'use strict';

  function AJ() { return global.PadelAjustes; }
  function courts() { return AJ() ? +AJ().get().courts || 10 : 10; }
  function matchMin() { return AJ() ? +AJ().get().match_minutes || 75 : 75; }
  function courtLabel(n) { return AJ() ? AJ().courtLabel(n) : 'Pista ' + n; }
  var LOAD_TIMEOUT_MS = 15000;
  var KSHORT = { masculina: 'Masculino', mixta: 'Mixto', femenina: 'Femenino' };
  var DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  var DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
    'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function DB() { return global.PadelDB; }
  function app() { return global.PadelApp; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function now() { return global.__PADEL_NOW__ ? new Date(global.__PADEL_NOW__) : new Date(); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoDay(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('La base no responde. Prueba otra vez.')); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  function errText(err) { return (err && err.message) || 'error de red'; }

  /* ============================================================
     1 · ADMINISTRADORES (tarjeta en Configuración)
     ============================================================ */
  var ad = { list: null, loading: false, error: null, msg: null, busy: false, confirm: null };

  function adminCardHtml() {
    if (!DB().isAdmin()) return '';
    return '<section class="card" id="cfg-admins">' + adminInner() + '</section>';
  }

  function adminInner() {
    var h = ['<h3>Administradores</h3><p class="field-note">Pueden asignar pistas, cargar la clasificación y editar los ' +
      'enlaces del club. Solo lo ves porque eres administrador.</p>'];
    if (ad.error) h.push('<div class="notice bad">' + esc(ad.error) + '</div>');
    if (ad.msg) h.push('<div class="notice good">' + esc(ad.msg) + '</div>');
    if (!ad.list) {
      h.push('<p class="note">' + (ad.loading ? 'Cargando…' : '') + '</p>');
      if (!ad.loading && ad.error) h.push('<div class="btn-row"><button class="btn ghost" data-adm="retry">Reintentar</button></div>');
      return h.join('');
    }
    var only = ad.list.length <= 1;
    h.push('<ul class="adm-list">' + ad.list.map(function (a) {
      var conf = ad.confirm === a.userId;
      return '<li><span><b>' + esc(a.name || a.email || 'Sin nombre') + (a.me ? ' (tú)' : '') + '</b>' +
        (a.name && a.email ? '<small>' + esc(a.email) + '</small>' : '') + '</span>' +
        (only ? '<small class="adm-only">Único: no se puede quitar</small>'
          : '<button class="btn small ' + (conf ? 'danger' : 'ghost') + '" data-adm="del" data-id="' + esc(a.userId) + '"' +
            (ad.busy ? ' disabled' : '') + '>' + (conf ? (a.me ? '¿Seguro? Dejarás de serlo' : '¿Seguro? Quitar') : 'Quitar') + '</button>') +
        '</li>';
    }).join('') + '</ul>');
    h.push('<div class="field"><label for="adm-email">Añadir por correo</label>' +
      '<input id="adm-email" type="email" autocomplete="off" placeholder="correo@ejemplo.com"></div>' +
      '<p class="field-note">Tiene que haber entrado al menos una vez en la app con ese correo.</p>' +
      '<div class="btn-row"><button class="btn" data-adm="add"' + (ad.busy ? ' disabled' : '') + '>' +
      (ad.busy ? 'Guardando…' : 'Añadir administrador') + '</button></div>');
    return h.join('');
  }

  function paintAdmin() {
    var box = document.getElementById('cfg-admins');
    if (!box) return;
    var keep = box.querySelector('#adm-email');
    var typed = keep ? keep.value : '';
    box.innerHTML = adminInner();
    var inp = box.querySelector('#adm-email');
    if (inp && typed) inp.value = typed;
    box.querySelectorAll('[data-adm]').forEach(function (b) {
      b.addEventListener('click', function () { adminAction(b.getAttribute('data-adm'), b.getAttribute('data-id')); });
    });
  }

  function bindAdminCard() {
    if (!document.getElementById('cfg-admins')) return;
    paintAdmin();
    loadAdmins();
  }

  function loadAdmins() {
    ad.loading = true; ad.error = null; paintAdmin();
    withTimeout(DB().callAuthed('admin_list'), LOAD_TIMEOUT_MS).then(function (l) {
      ad.list = Array.isArray(l) ? l : [];
    }, function (err) {
      /* Sin red no se enseña una lista vacía: se dice y se puede reintentar. */
      ad.error = 'No se pudo cargar la lista: ' + errText(err) + '.';
    }).then(function () { ad.loading = false; paintAdmin(); });
  }

  function adminAction(a, id) {
    ad.msg = null;
    if (a === 'retry') { loadAdmins(); return; }
    if (a === 'del') {
      if (ad.confirm !== id) { ad.confirm = id; ad.error = null; paintAdmin(); return; }
      var self = (ad.list || []).some(function (x) { return x.userId === id && x.me; });
      run('admin_remove', { p_user: id }, self ? 'Ya no eres administrador.' : 'Administrador quitado.', self);
      return;
    }
    if (a === 'add') {
      var inp = document.getElementById('adm-email');
      var email = inp ? inp.value.trim() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { ad.error = 'Escribe un correo válido.'; paintAdmin(); return; }
      run('admin_add', { p_email: email }, 'Añadido: ' + email + ' ya es administrador.', false, true);
    }
  }

  function run(fn, args, okMsg, self, clear) {
    ad.busy = true; ad.error = null; paintAdmin();
    DB().callAuthed(fn, args).then(function (l) {
      ad.list = Array.isArray(l) ? l : ad.list;
      ad.msg = okMsg; ad.confirm = null;
      if (clear) { var inp = document.getElementById('adm-email'); if (inp) inp.value = ''; }
      if (self) {
        /* Te has quitado tú: se recarga tu perfil y Configuración ya no enseña esto. */
        DB().fetchProfile().then(function () { app().go('config', { keep: true }); }, function () {});
      }
    }, function (err) {
      ad.error = 'No se ha guardado: ' + errText(err);
      ad.confirm = null;
    }).then(function () { ad.busy = false; paintAdmin(); });
  }

  /* ============================================================
     2 · PISTAS DE LA SEMANA
     ============================================================ */
  var pt = { week: null, list: null, ams: [], amError: null, loading: false, error: null, seq: 0, saving: {}, view: null };

  function mondayOf(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var w = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - w);
    return x;
  }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function weekTitle(mon) {
    var sun = addDays(mon, 6);
    return mon.getMonth() === sun.getMonth()
      ? 'Del ' + mon.getDate() + ' al ' + sun.getDate() + ' de ' + MESES[sun.getMonth()]
      : 'Del ' + mon.getDate() + ' de ' + MESES[mon.getMonth()] + ' al ' + sun.getDate() + ' de ' + MESES[sun.getMonth()];
  }
  function hhmm(iso) { var d = new Date(iso); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function shortWhen(iso) { var d = new Date(iso); return DIAS_C[d.getDay()] + ' ' + d.getDate() + ' · ' + hhmm(iso); }
  function keyOf(x) { return x.lo + '-' + x.hi + '-' + x.at; }

  /* Choques: misma pista y menos de lo que dura un partido entre las horas de empezar. */
  function conflicts(list, minutes) {
    var mm = minutes || matchMin();
    var out = {};
    (list || []).forEach(function (a, i) {
      if (!a.court) return;
      (list || []).forEach(function (b, j) {
        if (i === j || b.court !== a.court) return;
        if (Math.abs(Date.parse(a.at) - Date.parse(b.at)) < mm * 60000) (out[i] = out[i] || []).push(b);
      });
    });
    return out;
  }

  /* Un partido choca con una americana si comparten pista y se solapan en el tiempo. */
  function amClashes(x, ams, minutes) {
    if (!x.court) return [];
    var m0 = Date.parse(x.at), m1 = m0 + (minutes || matchMin()) * 60000;
    return (ams || []).filter(function (a) {
      var s0 = Date.parse(a.at), s1 = s0 + (a.minutes || 0) * 60000;
      return (a.courts || []).indexOf(x.court) >= 0 && m0 < s1 && s0 < m1;
    });
  }

  function renderPistas(view) {
    pt.view = view;
    if (!DB().isAdmin()) {
      view.innerHTML = '<div class="page-narrow"><div class="notice">Esta pantalla es solo para administradores del club.</div></div>';
      return;
    }
    if (!pt.week) pt.week = mondayOf(now());
    paintPistas();
    loadWeek();
    if (AJ()) AJ().load().then(function () { if (!pt.loading) paintPistas(); });
  }

  function loadWeek() {
    var from = isoDay(pt.week), to = isoDay(addDays(pt.week, 6));
    var seq = ++pt.seq;
    pt.loading = true; pt.error = null;
    paintPistas();
    /* Las americanas van aparte: si fallan, se dice, pero los partidos se ven igual. */
    withTimeout(DB().callAuthed('club_week_americanas', { p_from: from, p_to: to }), LOAD_TIMEOUT_MS).then(function (l) {
      if (seq !== pt.seq) return;
      pt.ams = Array.isArray(l) ? l : []; pt.amError = null;
      if (!pt.loading) paintPistas();
    }, function (err) {
      if (seq !== pt.seq) return;
      pt.ams = []; pt.amError = 'No se pudieron cargar las americanas de la semana: ' + errText(err) + '.';
      if (!pt.loading) paintPistas();
    });
    withTimeout(DB().callAuthed('club_week_matches', { p_from: from, p_to: to }), LOAD_TIMEOUT_MS).then(function (l) {
      if (seq !== pt.seq) return;
      pt.list = Array.isArray(l) ? l : [];
    }, function (err) {
      if (seq !== pt.seq) return;
      pt.list = null;
      pt.error = 'No se pudieron cargar los partidos: ' + errText(err) + '.';
    }).then(function () {
      if (seq !== pt.seq) return;
      pt.loading = false; paintPistas();
    });
  }

  function paintPistas() {
    var view = pt.view;
    if (!view || !view.isConnected || !app() || app().state.view !== 'pistas') return;
    var h = ['<div class="page-narrow pt-page">'];
    h.push('<div class="pt-week"><button class="btn small ghost" data-pt-week="-1" aria-label="Semana anterior">‹</button>' +
      '<h2>' + esc(weekTitle(pt.week)) + '</h2>' +
      '<button class="btn small ghost" data-pt-week="1" aria-label="Semana siguiente">›</button></div>');
    if (isoDay(pt.week) !== isoDay(mondayOf(now()))) {
      h.push('<div class="btn-row center"><button class="btn small ghost" data-pt-week="0">Ir a esta semana</button></div>');
    }
    if (pt.amError && !pt.error) h.push('<div class="notice warn">' + esc(pt.amError) + '</div>');
    if (pt.error) {
      h.push('<div class="notice bad">' + esc(pt.error) + '</div><div class="btn-row"><button class="btn ghost" data-pt-retry>Reintentar</button></div>');
    } else if (!pt.list) {
      h.push('<p class="note">Cargando los partidos…</p>');
    } else if (!pt.list.length && !pt.ams.length) {
      h.push('<p class="note">Esta semana no hay partidos con fecha. Salen aquí en cuanto una pareja pone fecha en la app.</p>');
    } else {
      var conf = conflicts(pt.list);
      /* Partidos y americanas, juntos y por orden de hora. */
      var rows = pt.list.map(function (x, i) { return { at: x.at, m: x, i: i }; })
        .concat(pt.ams.map(function (a) { return { at: a.at, a: a }; }))
        .sort(function (p, q) { return Date.parse(p.at) - Date.parse(q.at) || (p.a ? -1 : 1); });
      var day = null;
      rows.forEach(function (r) {
        var d = new Date(r.at), dk = isoDay(d);
        if (dk !== day) {
          if (day) h.push('</div>');
          day = dk;
          h.push('<h3 class="pt-day">' + DIAS[d.getDay()] + ' ' + d.getDate() + '</h3><div class="pt-list">');
        }
        h.push(r.a ? amRowHtml(r.a) : rowHtml(r.m, r.i, conf[r.i]));
      });
      h.push('</div>');
      var n = pt.list.filter(function (x) { return x.assignable && !x.played && !x.court; }).length;
      h.push('<p class="note pt-sum">' + (n ? (n === 1 ? 'Falta 1 partido por asignar.' : 'Faltan ' + n + ' partidos por asignar.')
        : 'Todos los partidos de la semana tienen pista.') + ' Al asignar una pista, avisamos a los cuatro jugadores.</p>');
    }
    h.push('<p class="note">Solo salen los partidos que alguna pareja ha fechado en la app. Un partido ocupa la pista ' + matchMin() + ' minutos.</p>');
    h.push('</div>');
    view.innerHTML = h.join('');
    bindPistas(view);
  }

  function amRowHtml(a) {
    var end = new Date(Date.parse(a.at) + (a.minutes || 0) * 60000).toISOString();
    return '<article class="pt-row pt-am"><div class="pt-when"><b>' + esc(hhmm(a.at)) + '</b><span>a ' + esc(hhmm(end)) + '</span></div>' +
      '<div class="pt-teams"><span>Americana</span><i>' + esc(a.title) + '</i></div>' +
      '<button class="btn small ghost" data-pt-am="' + a.id + '">Editar</button>' +
      '<div class="pt-notes"><span class="pt-n">' + ((a.courts || []).length
        ? 'Ocupa: ' + a.courts.map(function (c) { return esc(courtLabel(c)); }).join(', ') + '.'
        : 'Sin pistas marcadas: márcalas al editarla para que avise de choques.') + '</span></div></article>';
  }

  function rowHtml(x, i, clash) {
    var k = keyOf(x), busy = !!pt.saving[k];
    var h = ['<article class="pt-row' + (clash || amClashes(x, pt.ams).length ? ' is-clash' : '') + (x.played ? ' is-played' : '') + '">'];
    h.push('<div class="pt-when"><b>' + esc(hhmm(x.at)) + '</b><span>' + esc(KSHORT[x.kind] || '') + '</span></div>');
    h.push('<div class="pt-teams"><span>' + esc(x.a || '—') + '</span><i>contra</i><span>' + esc(x.b || '—') + '</span></div>');
    if (x.assignable) {
      var opts = ['<option value="">Sin pista</option>'];
      var nc = Math.max(courts(), x.court || 0);
      for (var c = 1; c <= nc; c++) {
        opts.push('<option value="' + c + '"' + (x.court === c ? ' selected' : '') + '>' + esc(courtLabel(c)) + '</option>');
      }
      h.push('<label class="pt-court"><span class="sr-only">Pista para ' + esc(x.a) + ' contra ' + esc(x.b) + '</span>' +
        '<select data-pt-i="' + i + '"' + (busy ? ' disabled' : '') + '>' + opts.join('') + '</select></label>');
    }
    var notes = [];
    if (x.played) notes.push('<span class="pt-n">Ya jugado.</span>');
    if (!x.assignable) notes.push('<span class="pt-n warn">Rival sin identificar en la liga: no se puede poner pista.</span>');
    if (clash) clash.forEach(function (o) {
      notes.push('<span class="pt-n bad">⚠ Choca en la ' + esc(courtLabel(o.court).toLowerCase()) + ' con ' + esc(o.a) + ' contra ' + esc(o.b) +
        ' (' + esc(hhmm(o.at)) + ').</span>');
    });
    amClashes(x, pt.ams).forEach(function (a) {
      notes.push('<span class="pt-n bad">⚠ Choca con la americana «' + esc(a.title) + '» en la ' + esc(courtLabel(x.court).toLowerCase()) + '.</span>');
    });
    if (x.otherTimes && x.otherTimes.length) {
      notes.push('<span class="pt-n warn">Ojo: la otra pareja tiene apuntado ' +
        x.otherTimes.map(function (t) { return esc(shortWhen(t)); }).join(' y ') + '. Confirmad la fecha antes de reservar.</span>');
    }
    if (busy) notes.push('<span class="pt-n">Guardando…</span>');
    if (notes.length) h.push('<div class="pt-notes">' + notes.join('') + '</div>');
    h.push('</article>');
    return h.join('');
  }

  function bindPistas(view) {
    view.querySelectorAll('[data-pt-week]').forEach(function (b) {
      b.addEventListener('click', function () {
        var n = +b.getAttribute('data-pt-week');
        pt.week = n === 0 ? mondayOf(now()) : addDays(pt.week, 7 * n);
        pt.list = null;
        loadWeek();
      });
    });
    view.querySelectorAll('[data-pt-am]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (global.PadelAmericanas) global.PadelAmericanas.focus(+b.getAttribute('data-pt-am'));
        app().go('torneos');
      });
    });
    var r = view.querySelector('[data-pt-retry]');
    if (r) r.addEventListener('click', loadWeek);
    view.querySelectorAll('[data-pt-i]').forEach(function (s) {
      s.addEventListener('change', function () { saveCourt(+s.getAttribute('data-pt-i'), s.value ? +s.value : null); });
    });
  }

  function saveCourt(i, court) {
    var x = pt.list && pt.list[i];
    if (!x) return;
    var k = keyOf(x), before = x.court || null;
    pt.saving[k] = true;
    paintPistas();
    DB().callAuthed('set_court', { p_lo: x.lo, p_hi: x.hi, p_at: x.at, p_court: court }).then(function () {
      x.court = court;
      app().toast(court ? courtLabel(court) + ' asignada. Avisamos a los cuatro jugadores.' : 'Pista quitada. Avisamos a los jugadores.');
    }, function (err) {
      /* No se da por guardado: el desplegable vuelve a lo que había. */
      x.court = before;
      app().toast('No se ha guardado la pista: ' + errText(err), true);
    }).then(function () { delete pt.saving[k]; paintPistas(); });
  }

  /* ============================================================
     3 · PANEL DEL CLUB (gestión junta) Y AJUSTES DEL CLUB
     ============================================================ */
  var cs = { draft: null, busy: false, error: null, msg: null, confirmReset: false };

  /* Tarjeta corta en Configuración que lleva al panel. */
  function panelLinkHtml() {
    if (!DB().isAdmin()) return '';
    return '<section class="card" id="cfg-panel"><h3>Panel del club</h3><p class="field-note">Solo administradores: ' +
      'pistas de la semana, ajustes del club y quién es administrador.</p>' +
      '<div class="btn-row"><button class="btn" data-goto="clubpanel">Abrir el panel del club</button></div></section>';
  }

  function renderPanel(view) {
    if (!DB().isAdmin()) {
      view.innerHTML = '<div class="page-narrow"><div class="notice">Esta pantalla es solo para administradores del club.</div></div>';
      return;
    }
    cs.draft = null; cs.msg = null; cs.error = null; cs.confirmReset = false;
    view.innerHTML = '<div class="page-narrow cp-page">' +
      '<section class="card cp-nav"><h3>Gestión</h3><div class="cp-tiles">' +
      '<button type="button" class="cp-tile" data-cp-go="pistas"><b>' + esc(global.PadelData.NAMES.pistas) + '</b>' +
      '<span>Elegir la pista de cada partido con fecha.</span></button>' +
      '<button type="button" class="cp-tile" data-cp-go="torneos"><b>Americanas</b>' +
      '<span>Crear, cerrar o cancelar americanas, apuntar parejas a mano y compartir la lista en WhatsApp.</span></button>' +
      '</div></section>' +
      '<section class="card" id="cfg-club"></section>' +
      adminCardHtml() + '</div>';
    view.querySelectorAll('[data-cp-go]').forEach(function (b) {
      b.addEventListener('click', function () { app().go(b.getAttribute('data-cp-go')); });
    });
    paintSettings();
    bindAdminCard();
    /* Lo último de la base; si no llega, se queda lo guardado (y se dice al guardar si falla). */
    if (AJ()) AJ().load().then(function () { if (!cs.draft) paintSettings(); });
  }

  function draftFromSaved() {
    var g = AJ() ? AJ().get() : { courts: 10, court_names: [], match_minutes: 75, reminder_hour: 20 };
    var am = global.PadelAmericanas ? global.PadelAmericanas.defaults() : null;
    return { courts: +g.courts || 10, names: (g.court_names || []).slice(), minutes: +g.match_minutes || 75,
      hour: g.reminder_hour == null ? 20 : +g.reminder_hour, am: am };
  }

  /* Lo que hay escrito ahora en el formulario (para no perderlo al repintar). */
  function readForm(box) {
    var d = cs.draft || draftFromSaved();
    var c = box.querySelector('#cs-courts'), m = box.querySelector('#cs-min'), hr = box.querySelector('#cs-hour');
    if (c) d.courts = Math.max(1, Math.min(40, parseInt(c.value, 10) || d.courts));
    if (m) d.minutes = parseInt(m.value, 10) || d.minutes;
    if (hr) d.hour = +hr.value;
    box.querySelectorAll('[data-cs-name]').forEach(function (i) { d.names[+i.getAttribute('data-cs-name')] = i.value; });
    if (d.am && box.querySelector('#csa-minutes')) d.am = global.PadelAmericanas.readFields(box, 'csa-');
    cs.draft = d;
    return d;
  }

  function settingsInner() {
    var d = cs.draft || draftFromSaved();
    var D = AJ() ? AJ().DEFAULTS : { courts: 10, match_minutes: 75, reminder_hour: 20 };
    var h = ['<h3>Ajustes del club</h3><p class="field-note cs-intro">Lo que decidís en el club. Al guardar, cambia al momento para ' +
      'todos. Los de partida: ' + D.courts + ' pistas, partidos de ' + D.match_minutes + ' minutos y recordatorios a las ' +
      pad(D.reminder_hour) + ':00.</p>'];
    if (cs.error) h.push('<div class="notice bad">' + esc(cs.error) + '</div>');
    if (cs.msg) h.push('<div class="notice good">' + esc(cs.msg) + '</div>');
    h.push('<div class="field"><label for="cs-courts">Número de pistas</label>' +
      '<input id="cs-courts" type="number" inputmode="numeric" min="1" max="40" value="' + d.courts + '"></div>');
    var names = [];
    for (var i = 0; i < d.courts; i++) {
      names.push('<label class="cs-name"><span class="sr-only">Nombre de la pista ' + (i + 1) + '</span>' +
        '<input type="text" maxlength="20" data-cs-name="' + i + '" placeholder="' + (i + 1) + '" value="' + esc(d.names[i] || '') + '"></label>');
    }
    h.push('<div class="field"><span class="field-label">Nombre de cada pista</span><div class="cs-names">' + names.join('') + '</div>' +
      '<p class="field-note">Vacía = su número. Si una se llama distinto (por ejemplo «Central»), escríbelo y así sale en la app y en los avisos.</p></div>');
    h.push('<div class="field"><label for="cs-min">Lo que dura un partido de liga (minutos)</label>' +
      '<input id="cs-min" type="number" inputmode="numeric" min="30" max="240" step="5" value="' + d.minutes + '">' +
      '<p class="field-note">Sirve para avisar en «Pistas de la semana» si dos partidos chocan en la misma pista.</p></div>');
    var opts = [];
    for (var hh = 0; hh < 24; hh++) opts.push('<option value="' + hh + '"' + (hh === d.hour ? ' selected' : '') + '>' + pad(hh) + ':00</option>');
    h.push('<div class="field"><label for="cs-hour">Hora de los recordatorios</label><select id="cs-hour">' + opts.join('') + '</select>' +
      '<p class="field-note">El día antes de cada partido, a esta hora (de España), avisamos a los jugadores.</p></div>');
    if (d.am && global.PadelAmericanas) {
      h.push('<div class="field cs-am"><span class="field-label">Una americana nueva sale con…</span>' +
        '<p class="field-note">Los valores con los que se rellena el formulario de «Crear una americana». En cada americana se pueden cambiar.</p>' +
        global.PadelAmericanas.fieldsHtml('csa-', d.am) + '</div>');
    }
    h.push('<div class="btn-row"><button class="btn" data-cs="save"' + (cs.busy ? ' disabled' : '') + '>' +
      (cs.busy ? 'Guardando…' : 'Guardar los ajustes') + '</button>' +
      '<button class="btn ' + (cs.confirmReset ? 'danger' : 'ghost') + '" data-cs="reset"' + (cs.busy ? ' disabled' : '') + '>' +
      (cs.confirmReset ? '¿Seguro? Volver a los de partida' : 'Volver a los de partida') + '</button></div>');
    return h.join('');
  }

  function paintSettings() {
    var box = document.getElementById('cfg-club');
    if (!box) return;
    box.innerHTML = settingsInner();
    var c = box.querySelector('#cs-courts');
    if (c) c.addEventListener('change', function () { readForm(box); cs.msg = null; paintSettings(); });
    box.querySelectorAll('[data-cs]').forEach(function (b) {
      b.addEventListener('click', function () { settingsAction(b.getAttribute('data-cs'), box); });
    });
  }

  function settingsAction(a, box) {
    cs.msg = null; cs.error = null;
    if (a === 'reset') {
      if (!cs.confirmReset) { readForm(box); cs.confirmReset = true; paintSettings(); return; }
      var D = AJ().DEFAULTS;
      saveSettings({ courts: D.courts, court_names: [], match_minutes: D.match_minutes, reminder_hour: D.reminder_hour,
        am_defaults: D.am_defaults },
        'Hecho: vuelven a estar los ajustes de partida.');
      return;
    }
    var d = readForm(box);
    cs.confirmReset = false;
    if (d.minutes < 30 || d.minutes > 240) { cs.error = 'La duración va de 30 a 240 minutos.'; paintSettings(); return; }
    var amErr = d.am && global.PadelAmericanas ? global.PadelAmericanas.checkFields(d.am) : null;
    if (amErr) { cs.error = 'Americanas: ' + amErr; paintSettings(); return; }
    var names = d.names.slice(0, d.courts).map(function (x) { return String(x || '').trim().slice(0, 20); });
    while (names.length && !names[names.length - 1]) names.pop();
    var patch = { courts: d.courts, court_names: names, match_minutes: d.minutes, reminder_hour: d.hour };
    if (d.am) patch.am_defaults = d.am;
    saveSettings(patch,
      'Guardado. Ya lo ve todo el club.');
  }

  function saveSettings(patch, okMsg) {
    cs.busy = true; paintSettings();
    AJ().save(patch).then(function () {
      cs.draft = null; cs.msg = okMsg; cs.confirmReset = false;
    }, function (err) {
      /* No se da por guardado: lo escrito se queda en el formulario para reintentar. */
      cs.error = 'No se ha guardado: ' + errText(err);
      cs.confirmReset = false;
    }).then(function () { cs.busy = false; paintSettings(); });
  }

  global.PadelClubAdmin = {
    adminCardHtml: adminCardHtml, bindAdminCard: bindAdminCard, renderPistas: renderPistas,
    panelLinkHtml: panelLinkHtml, renderPanel: renderPanel,
    _pure: { conflicts: conflicts, amClashes: amClashes, mondayOf: mondayOf, weekTitle: weekTitle }, _state: { ad: ad, pt: pt, cs: cs }
  };
})(window);
