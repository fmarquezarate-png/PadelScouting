/* ============================================================
   club-admin.js · lo que solo ven los administradores
   1. Configuración → «Administradores»: lista, añadir por correo y quitar.
      La base no deja quitar al último (admin_list / admin_add / admin_remove).
   2. «Pistas de la semana»: los partidos con fecha de la semana, cada uno una
      vez, con un desplegable de pista (1–10). Avisa si dos partidos chocan en
      la misma pista (un partido dura 75 min) y si las dos parejas apuntaron
      fechas distintas. Al guardar, la base avisa a los cuatro jugadores.
      Base: club_week_matches, set_court.
   ============================================================ */
(function (global) {
  'use strict';

  var COURTS = 10;
  var MATCH_MIN = 75;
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
  var pt = { week: null, list: null, loading: false, error: null, seq: 0, saving: {}, view: null };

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

  /* Choques: misma pista y menos de 75 min entre las horas de empezar. */
  function conflicts(list) {
    var out = {};
    (list || []).forEach(function (a, i) {
      if (!a.court) return;
      (list || []).forEach(function (b, j) {
        if (i === j || b.court !== a.court) return;
        if (Math.abs(Date.parse(a.at) - Date.parse(b.at)) < MATCH_MIN * 60000) (out[i] = out[i] || []).push(b);
      });
    });
    return out;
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
  }

  function loadWeek() {
    var from = isoDay(pt.week), to = isoDay(addDays(pt.week, 6));
    var seq = ++pt.seq;
    pt.loading = true; pt.error = null;
    paintPistas();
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
    if (pt.error) {
      h.push('<div class="notice bad">' + esc(pt.error) + '</div><div class="btn-row"><button class="btn ghost" data-pt-retry>Reintentar</button></div>');
    } else if (!pt.list) {
      h.push('<p class="note">Cargando los partidos…</p>');
    } else if (!pt.list.length) {
      h.push('<p class="note">Esta semana no hay partidos con fecha. Salen aquí en cuanto una pareja pone fecha en la app.</p>');
    } else {
      var conf = conflicts(pt.list);
      var day = null;
      pt.list.forEach(function (x, i) {
        var d = new Date(x.at), dk = isoDay(d);
        if (dk !== day) {
          if (day) h.push('</div>');
          day = dk;
          h.push('<h3 class="pt-day">' + DIAS[d.getDay()] + ' ' + d.getDate() + '</h3><div class="pt-list">');
        }
        h.push(rowHtml(x, i, conf[i]));
      });
      h.push('</div>');
      var n = pt.list.filter(function (x) { return x.assignable && !x.played && !x.court; }).length;
      h.push('<p class="note pt-sum">' + (n ? (n === 1 ? 'Falta 1 partido por asignar.' : 'Faltan ' + n + ' partidos por asignar.')
        : 'Todos los partidos de la semana tienen pista.') + ' Al asignar una pista, avisamos a los cuatro jugadores.</p>');
    }
    h.push('<p class="note">Solo salen los partidos que alguna pareja ha fechado en la app. Un partido ocupa la pista ' + MATCH_MIN + ' minutos.</p>');
    h.push('</div>');
    view.innerHTML = h.join('');
    bindPistas(view);
  }

  function rowHtml(x, i, clash) {
    var k = keyOf(x), busy = !!pt.saving[k];
    var h = ['<article class="pt-row' + (clash ? ' is-clash' : '') + (x.played ? ' is-played' : '') + '">'];
    h.push('<div class="pt-when"><b>' + esc(hhmm(x.at)) + '</b><span>' + esc(KSHORT[x.kind] || '') + '</span></div>');
    h.push('<div class="pt-teams"><span>' + esc(x.a || '—') + '</span><i>contra</i><span>' + esc(x.b || '—') + '</span></div>');
    if (x.assignable) {
      var opts = ['<option value="">Sin pista</option>'];
      for (var c = 1; c <= COURTS; c++) {
        opts.push('<option value="' + c + '"' + (x.court === c ? ' selected' : '') + '>Pista ' + c + '</option>');
      }
      h.push('<label class="pt-court"><span class="sr-only">Pista para ' + esc(x.a) + ' contra ' + esc(x.b) + '</span>' +
        '<select data-pt-i="' + i + '"' + (busy ? ' disabled' : '') + '>' + opts.join('') + '</select></label>');
    }
    var notes = [];
    if (x.played) notes.push('<span class="pt-n">Ya jugado.</span>');
    if (!x.assignable) notes.push('<span class="pt-n warn">Rival sin identificar en la liga: no se puede poner pista.</span>');
    if (clash) clash.forEach(function (o) {
      notes.push('<span class="pt-n bad">⚠ Choca en la pista ' + o.court + ' con ' + esc(o.a) + ' contra ' + esc(o.b) +
        ' (' + esc(hhmm(o.at)) + ').</span>');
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
      app().toast(court ? 'Pista ' + court + ' asignada. Avisamos a los cuatro jugadores.' : 'Pista quitada. Avisamos a los jugadores.');
    }, function (err) {
      /* No se da por guardado: el desplegable vuelve a lo que había. */
      x.court = before;
      app().toast('No se ha guardado la pista: ' + errText(err), true);
    }).then(function () { delete pt.saving[k]; paintPistas(); });
  }

  global.PadelClubAdmin = {
    adminCardHtml: adminCardHtml, bindAdminCard: bindAdminCard, renderPistas: renderPistas,
    _pure: { conflicts: conflicts, mondayOf: mondayOf, weekTitle: weekTitle }, _state: { ad: ad, pt: pt }
  };
})(window);
