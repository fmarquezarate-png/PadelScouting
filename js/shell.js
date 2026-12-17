/* ============================================================
   shell.js · el marco de la app
   Barra fija de arriba (⚙ · 🏠 · ☰ · tu inicial o foto), el
   panel con todas las secciones, Mi perfil, Configuración y la
   bienvenida de 3 datos al estrenar cuenta.
   ============================================================ */
(function (global) {
  'use strict';

  var go = null;
  var PL = function () { return global.PadelLiga; };
  var DB = function () { return global.PadelDB; };

  /* El mismo orden que la pista: portada; lo que toca ahora (la red y la
     puerta); la liga (el fondo); tu scouting (vuestro lado); tu cuenta. */
  var SECTIONS = [
    { group: '', items: [['inicio', 'inicio']] },
    { group: 'Ahora', items: [['pizarra', 'pizarra'], ['torneos', 'torneos'], ['estemes', 'estemes'], ['rival', 'rival']] },
    { group: 'La liga', items: [['liga', 'liga'], ['temporada', 'temporada'], ['cronica', 'cronica']] },
    { group: 'Tu libreta de scouting', items: [['registro', 'registro'], ['historial', 'historial'], ['analisis', 'analisis']] },
    { group: 'Tu cuenta', items: [['perfil', 'perfil'], ['config', 'config']] }
  ];
  /* El nombre de cada entrada sale de PadelData.NAMES: igual que en la pista y el título. */
  SECTIONS.forEach(function (g) {
    g.items = g.items.map(function (it) { return [it[0], global.PadelData.NAMES[it[0]], it[1]]; });
  });

  var KIND = { masculina: 'Masculina', mixta: 'Mixta', femenina: 'Femenina' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function icon(n) { return global.PadelCourt ? global.PadelCourt.icon(n) : ''; }
  function user() { return global.PadelAuth && global.PadelAuth.user(); }
  function me() { return DB().myPlayer() || null; }
  function norm(x) {
    return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  /* ============================================================
     barra y panel
     ============================================================ */
  function init(goFn) {
    go = goFn;
    var nav = document.getElementById('drawer-nav');
    nav.innerHTML = SECTIONS.map(function (g) {
      return '<div class="dr-group' + (g.group ? '' : ' first') + '">' +
        (g.group ? '<div class="dr-title">' + esc(g.group) + '</div>' : '') +
        g.items.map(function (it) {
          return '<button type="button" class="dr-item" data-drawer-go="' + it[0] + '">' +
            icon(it[2]) + '<span>' + esc(it[1]) + '</span></button>';
        }).join('') + '</div>';
    }).join('') + '<div class="dr-group"><button type="button" class="dr-item dr-install" data-shell="instalar">' +
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7.5v7M9 11.5l3 3 3-3M10 18.5h4"/></svg><span>Descarga la app</span></button>' +
      '<button type="button" class="dr-item" data-shell="recorrido">' +
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.6M12 16.8v.2"/></svg><span>¿Cómo funciona?</span></button></div>';

    document.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-shell]');
      if (b) {
        var a = b.getAttribute('data-shell');
        if (a === 'menu') { isOpen() ? closeDrawer() : openDrawer(); return; }
        if (a === 'close') { closeDrawer(); return; }
        if (a === 'home') { closeDrawer(); go('inicio'); return; }
        if (a === 'config') { closeDrawer(); go('config'); return; }
        if (a === 'perfil') {
          closeDrawer();
          /* Sin sesión, el «?» de arriba ofrece las dos cosas: aprender a usarla o entrar. */
          if (b.id === 'avatar-btn' && !user()) { openHelp(); return; }
          go('perfil'); return;
        }
        if (a === 'help-tour') { closeModal(); if (global.PadelRecorrido) global.PadelRecorrido.replay(); return; }
        if (a === 'help-login') { closeModal(); go('perfil'); return; }
        if (a === 'instalar') { closeDrawer(); if (global.PadelInstalar) global.PadelInstalar.openWizard('menu'); return; }
        if (a === 'recorrido') { closeDrawer(); if (global.PadelRecorrido) global.PadelRecorrido.replay(); return; }
      }
      var d = ev.target.closest('[data-drawer-go]');
      if (d) { closeDrawer(); go(d.getAttribute('data-drawer-go')); }
    });
    document.getElementById('scrim').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (document.querySelector('.modal')) { closeModal(); return; }
      if (isOpen()) { closeDrawer(); document.getElementById('menu-btn').focus(); }
    });
    paintAvatar();
  }

  function isOpen() { return !document.getElementById('drawer').hidden; }

  function openDrawer() {
    var d = document.getElementById('drawer'), s = document.getElementById('scrim');
    d.hidden = false; s.hidden = false;
    global.requestAnimationFrame(function () { d.classList.add('open'); s.classList.add('open'); });
    document.getElementById('menu-btn').setAttribute('aria-expanded', 'true');
    var cur = d.querySelector('[aria-current="page"]') || d.querySelector('.dr-item');
    if (cur) cur.focus();
  }

  function closeDrawer() {
    var d = document.getElementById('drawer'), s = document.getElementById('scrim');
    if (d.hidden) return;
    d.classList.remove('open'); s.classList.remove('open');
    document.getElementById('menu-btn').setAttribute('aria-expanded', 'false');
    setTimeout(function () { if (!d.classList.contains('open')) { d.hidden = true; s.hidden = true; } }, 220);
  }

  function onNavigate(view) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-drawer-go]'), function (b) {
      if (b.getAttribute('data-drawer-go') === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.topbar [data-shell]'), function (b) {
      var a = b.getAttribute('data-shell');
      b.classList.toggle('is-on', (a === 'home' && view === 'inicio') || a === view);
    });
  }

  /* Tu inicial, o tu foto si la has subido. Sin sesión, un interrogante. */
  function paintAvatar() {
    var btn = document.getElementById('avatar-btn');
    if (!btn) return;
    var p = me(), u = user();
    btn.classList.toggle('guest', !u);
    if (u && p && p.avatar) {
      btn.innerHTML = '<img src="' + esc(p.avatar) + '" alt="">';
    } else {
      var name = (p && p.label) || (u && u.email) || '';
      btn.innerHTML = '<span id="avatar-initial">' + esc(u ? (name.charAt(0) || '?').toUpperCase() : '?') + '</span>';
    }
    btn.setAttribute('aria-label', u ? 'Mi perfil' : 'Entrar');
    btn.title = u ? 'Mi perfil' : 'Entrar';
  }

  function needsWelcome(p) {
    return !p || !p.label || !p.category || p.playsMixed == null;
  }

  var welcomeSkipped = false;
  function onProfile(p) {
    paintAvatar();
    if (user() && global.PadelEsteMes) global.PadelEsteMes.boot();
    if (user() && global.PadelPizarra) global.PadelPizarra.load(false);
    if (user() && global.PadelAjustes) global.PadelAjustes.load();
    if (user() && global.PadelAmericanas) global.PadelAmericanas.load(false);
    if (user() && global.PadelSync) global.PadelSync.syncAll();
    if (user() && needsWelcome(p) && !welcomeSkipped) openWelcome(p || {});
  }

  /* ============================================================
     bienvenida: 3 datos y listo
     ============================================================ */
  var wz = null;

  function openWelcome(p, editing) {
    wz = {
      label: p.label || '', category: p.category || null,
      playsMixed: p.playsMixed == null ? null : !!p.playsMixed,
      defaultKind: p.defaultKind || null, query: '', players: null, busy: false, error: null,
      side: p.side || null, hand: p.hand || null,
      editing: !!editing
    };
    paintWelcome();
    DB().listPlayers().then(function (list) { if (wz) { wz.players = list || []; paintWelcome(); } });
  }

  function welcomeHtml() {
    var h = ['<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="wz-title">'];
    h.push('<img class="wz-crest" src="assets/logo.png" alt="" width="54" height="54">');
    h.push('<h2 id="wz-title">' + (wz.editing ? 'Tus datos' : 'Bienvenido a la pista') + '</h2>');
    h.push('<p class="field-note">' + (wz.editing ? 'Cámbialos cuando quieras.'
      : 'Tres datos y la app se ajusta a ti: tu pareja, tu competición y lo que ves al abrir.') + '</p>');

    /* 1 · quién eres */
    h.push('<div class="wz-step"><span class="wz-n">1</span><div class="wz-body">' +
      '<label class="field-label" for="wz-q">¿Quién eres en la liga?</label>');
    if (wz.label) {
      h.push('<p class="wz-picked"><b>' + esc(wz.label) + '</b> · <button class="linkish" data-wz="relabel">cambiar</button></p>');
    } else {
      h.push('<input type="search" id="wz-q" autocomplete="off" placeholder="Tu nombre como sale en la clasificación" value="' +
        esc(wz.query) + '">');
      var q = norm(wz.query);
      if (!wz.players) h.push('<p class="field-note">Cargando jugadores…</p>');
      else if (q.length >= 2) {
        var hits = wz.players.filter(function (x) { return norm(x.label).indexOf(q) >= 0; }).slice(0, 8);
        h.push(hits.length ? '<div class="me-hits">' + hits.map(function (x) {
          return '<button type="button" class="chip" data-wz-player="' + esc(x.label) + '">' + esc(x.label) +
            (x.kinds ? ' <small>' + x.kinds.map(function (k) { return (KIND[k] || k).charAt(0); }).join('·') + '</small>' : '') +
            '</button>';
        }).join('') + '</div>' : '<p class="field-note">No sale nadie así. La liga corta los nombres a 10 letras: prueba con menos.</p>');
      } else h.push('<p class="field-note">Escribe al menos dos letras.</p>');
    }
    h.push('</div></div>');

    /* 2 · categoría */
    h.push('<div class="wz-step"><span class="wz-n">2</span><div class="wz-body">' +
      '<span class="field-label">Tu categoría</span><div class="chips tight">' +
      ['masculina', 'femenina'].map(function (k) {
        return '<button type="button" class="chip" data-wz-cat="' + k + '" aria-pressed="' + (wz.category === k) + '">' + KIND[k] + '</button>';
      }).join('') + '</div></div></div>');

    /* 3 · mixto */
    h.push('<div class="wz-step"><span class="wz-n">3</span><div class="wz-body">' +
      '<span class="field-label">¿Juegas también mixto?</span><div class="chips tight">' +
      '<button type="button" class="chip" data-wz-mix="1" aria-pressed="' + (wz.playsMixed === true) + '">Sí</button>' +
      '<button type="button" class="chip" data-wz-mix="0" aria-pressed="' + (wz.playsMixed === false) + '">No</button></div>');
    if (wz.playsMixed && wz.category) {
      h.push('<span class="field-label" style="margin-top:12px">Al abrir la app, ver</span><div class="chips tight">' +
        [wz.category, 'mixta'].map(function (k) {
          return '<button type="button" class="chip" data-wz-def="' + k + '" aria-pressed="' + (defaultKind() === k) + '">' + KIND[k] + '</button>';
        }).join('') + '</div>');
    }
    h.push('</div></div>');

    /* 4 · opcional: cómo juegas (sirve para el scouting; se puede dejar en blanco) */
    h.push('<div class="wz-step"><span class="wz-n opt">+</span><div class="wz-body">' +
      '<span class="field-label">Opcional · ¿de qué lado juegas?</span>' + sideHandChips('wz', wz.side, wz.hand) + '</div></div>');

    if (wz.error) h.push('<div class="notice bad">' + esc(wz.error) + '</div>');
    var ready = wz.label && wz.category && wz.playsMixed != null;
    h.push('<div class="btn-row">' +
      '<button class="btn primary" data-wz="save"' + (ready && !wz.busy ? '' : ' disabled') + '>' +
      (wz.busy ? 'Guardando…' : (wz.editing ? 'Guardar' : 'Entrar a la pista')) + '</button>' +
      '<button class="btn ghost" data-wz="later">' + (wz.editing ? 'Cancelar' : 'Luego') + '</button></div>');
    h.push('</div>');
    return h.join('');
  }

  /* Lado y mano: tocar el elegido otra vez lo quita (son opcionales). */
  var SIDES = [['derecha', 'Derecha'], ['izquierda', 'Izquierda'], ['indiferente', 'Me da igual']];
  var HANDS = [['diestro', 'Diestro'], ['zurdo', 'Zurdo']];
  function sideHandChips(prefix, side, hand) {
    return '<div class="chips tight">' + SIDES.map(function (o) {
      return '<button type="button" class="chip" data-' + prefix + '-side="' + o[0] + '" aria-pressed="' + (side === o[0]) + '">' + o[1] + '</button>';
    }).join('') + '</div><span class="field-label" style="margin-top:10px">Opcional · ¿diestro o zurdo?</span><div class="chips tight">' +
      HANDS.map(function (o) {
        return '<button type="button" class="chip" data-' + prefix + '-hand="' + o[0] + '" aria-pressed="' + (hand === o[0]) + '">' + o[1] + '</button>';
      }).join('') + '</div>';
  }
  function sideLabel(v) { var o = SIDES.filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : '—'; }
  function handLabel(v) { var o = HANDS.filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : '—'; }

  function defaultKind() {
    if (!wz.playsMixed) return wz.category;
    return wz.defaultKind === 'mixta' ? 'mixta' : wz.category;
  }

  function paintWelcome() {
    var root = document.getElementById('modal-root');
    var focusId = document.activeElement && document.activeElement.id;
    var pos = focusId === 'wz-q' ? document.activeElement.selectionStart : null;
    root.innerHTML = '<div class="modal">' + welcomeHtml() + '</div>';
    document.body.classList.add('has-modal');
    var q = document.getElementById('wz-q');
    if (q) {
      if (focusId === 'wz-q' || !wz.label) { q.focus(); if (pos != null) try { q.setSelectionRange(pos, pos); } catch (e) {} }
      q.addEventListener('input', function () { wz.query = q.value; paintWelcome(); });
    }
    root.querySelectorAll('[data-wz-player]').forEach(function (b) {
      b.addEventListener('click', function () { wz.label = b.getAttribute('data-wz-player'); wz.query = ''; paintWelcome(); });
    });
    root.querySelectorAll('[data-wz-cat]').forEach(function (b) {
      b.addEventListener('click', function () { wz.category = b.getAttribute('data-wz-cat'); paintWelcome(); });
    });
    root.querySelectorAll('[data-wz-mix]').forEach(function (b) {
      b.addEventListener('click', function () { wz.playsMixed = b.getAttribute('data-wz-mix') === '1'; paintWelcome(); });
    });
    root.querySelectorAll('[data-wz-def]').forEach(function (b) {
      b.addEventListener('click', function () { wz.defaultKind = b.getAttribute('data-wz-def'); paintWelcome(); });
    });
    root.querySelectorAll('[data-wz-side]').forEach(function (b) {
      b.addEventListener('click', function () { var v = b.getAttribute('data-wz-side'); wz.side = wz.side === v ? null : v; paintWelcome(); });
    });
    root.querySelectorAll('[data-wz-hand]').forEach(function (b) {
      b.addEventListener('click', function () { var v = b.getAttribute('data-wz-hand'); wz.hand = wz.hand === v ? null : v; paintWelcome(); });
    });
    root.querySelectorAll('[data-wz]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-wz');
        if (a === 'relabel') { wz.label = ''; paintWelcome(); }
        else if (a === 'later') { if (!wz.editing) welcomeSkipped = true; closeModal(); }
        else if (a === 'save') saveWelcome();
      });
    });
  }

  function saveWelcome() {
    wz.busy = true; wz.error = null; paintWelcome();
    var kind = defaultKind();
    DB().updateProfile({ label: wz.label, category: wz.category, playsMixed: wz.playsMixed, defaultKind: kind,
      side: wz.side || '', hand: wz.hand || '' })
      .then(function (p) {
        var editing = wz.editing;
        closeModal();
        paintAvatar();
        var m = PL().state.model;
        if (m) PL().applyMe(m);
        /* Te lleva a tu competición por defecto. */
        global.PadelApp.refreshSeasons().then(function () {
          var A = global.PadelApp, list = PL().state.seasons || [];
          var has = list.some(function (x) { return x.kind === kind; });
          if (has && A.kindOfSlug(DB().currentSeason()) !== kind) A.switchTo(A.latestSlugOfKind(kind), false);
          else go(global.PadelApp.state.view);
        });
        global.PadelApp.toast(editing ? 'Datos guardados.' : '¡Bienvenido, ' + (p && p.label ? p.label.split(' ')[0] : '') + '!');
      }).catch(function (err) {
        if (!wz) return;
        wz.busy = false; wz.error = err.message;
        /* Jugador ya vinculado a otra cuenta: se vuelve a elegir. */
        if (err.code === 'player_taken') { wz.label = ''; wz.query = ''; }
        paintWelcome();
      });
  }

  function openHelp() {
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="modal"><div class="modal-card help-card" role="dialog" aria-modal="true" aria-labelledby="help-t">' +
      '<h2 id="help-t">¿En qué te ayudo?</h2>' +
      '<div class="btn-row"><button type="button" class="btn primary" data-shell="help-tour">¿Cómo funciona?</button>' +
      '<button type="button" class="btn" data-shell="help-login">Entrar o crear cuenta</button></div>' +
      '<div class="btn-row tight"><button type="button" class="btn small ghost" data-shell="help-close">Cerrar</button></div></div></div>';
    document.body.classList.add('has-modal');
    root.querySelector('[data-shell="help-close"]').addEventListener('click', closeModal);
  }

  function closeModal() {
    wz = null;
    document.getElementById('modal-root').innerHTML = '';
    document.body.classList.remove('has-modal');
  }

  /* ============================================================
     MI PERFIL
     ============================================================ */
  var photo = { busy: false, error: null };
  var pw = { open: false, busy: false, error: null, ok: false };
  /* Mi ranking del club (lo mismo que se importa en «Nuestra temporada»). null = sin cargar. */
  var rk = { data: null, loading: false, error: false };

  function fmtDay(at) { return at ? at.slice(8, 10) + '/' + at.slice(5, 7) + '/' + at.slice(0, 4) : ''; }
  function lastLevel(src) {
    var r = src && src.rows && src.rows[src.rows.length - 1];
    return r ? { level: String(r[2]).replace('.', ','), at: r[0] } : null;
  }
  function rankingCard(p) {
    var h = '<section class="card pf-rank" id="pf-rank"><h3>Mi ranking del club</h3>';
    if (rk.error) {
      return h + '<div class="notice bad">No he podido cargar tu ranking. Revisa la conexión.</div>' +
        '<div class="btn-row"><button class="btn" data-rk="retry">Reintentar</button></div></section>';
    }
    if (!rk.data) return h + '<p class="field-note">Cargando…</p></section>';
    var mine = rk.data.me || {}, last = lastLevel(mine);
    var pa = rk.data['partner:' + (p.category || 'masculina')] || {};
    if (!mine.ranking && !last) {
      h += '<p class="field-note">Aún no lo has puesto. En la web del club, copia tu «Histórico del nivel de juego» ' +
        'y pégalo aquí: el ranking y el nivel salen solos.</p>' +
        '<div class="btn-row"><button class="btn primary" data-rk="open">Poner mi ranking</button></div>';
    } else {
      h += '<div class="pf-rank-row"><div><div class="pf-rank-n">' + (mine.ranking ? esc(mine.ranking) : '—') + '</div>' +
        '<div class="pf-rank-k">Ranking</div></div>' +
        (last ? '<div><div class="pf-rank-n">' + esc(last.level) + '</div><div class="pf-rank-k">Nivel</div></div>' : '') + '</div>' +
        (last ? '<p class="field-note">Con tus partidos hasta el ' + fmtDay(last.at) + '.</p>' : '') +
        (pa.ranking ? '<p class="field-note">' + esc(pa.name || 'Tu pareja') + ': ranking <b>' + esc(pa.ranking) + '</b></p>' : '') +
        '<div class="btn-row"><button class="btn" data-rk="open">Actualizar mi ranking</button></div>';
    }
    return h + '</section>';
  }
  function loadRanking(redraw) {
    if (rk.loading) return;
    rk.loading = true; rk.error = false;
    DB().callAuthed('get_my_club_levels').then(function (r) {
      rk.data = r || {}; rk.loading = false; still();
    }).catch(function () {
      /* Un fallo de red no es «no tienes ranking»: se dice y se puede reintentar. */
      rk.loading = false; rk.error = true; still();
    });
    /* Si ya te has ido del perfil, no se repinta encima de otra pantalla. */
    function still() { if (document.getElementById('pf-rank')) redraw(); }
  }

  function renderPerfil(view, bind) {
    function redraw() { renderPerfil(view, bind); }
    var u = user(), p = me() || {};
    var h = ['<div class="page-narrow">'];

    if (!u) {
      pw.open = false; pw.ok = false; pw.error = null;
      h.push('<section class="card profile-card"><div class="pf-head">' +
        '<span class="avatar big guest"><span>?</span></span><div><h2>Entra en tu cuenta</h2>' +
        '<p class="field-note">Con cuenta, la app sabe quién eres y guarda en la nube tu grupo del mes, tus partidos y tus notas.</p></div></div>' +
        PL().authForm() + '</section>');
      h.push('</div>');
      view.innerHTML = h.join('');
      PL().bindAuth(view, redraw, function () { redraw(); });
      bind();
      return;
    }

    h.push('<section class="card profile-card"><div class="pf-head">' +
      (p.avatar ? '<button type="button" class="avatar big zoomable" data-pf="zoom" aria-label="Ver tu foto en grande">' +
        '<img src="' + esc(p.avatar) + '" alt="Tu foto"></button>'
        : '<span class="avatar big"><span>' + esc(((p.label || u.email || '?').charAt(0)).toUpperCase()) + '</span></span>') +
      '<div><h2>' + esc(p.label || 'Sin jugador') + '</h2><p class="field-note">' + esc(u.email || '') + '</p>' +
      '<div class="btn-row tight"><button class="btn ghost small" data-pf="photo">' +
      (photo.busy ? 'Subiendo…' : (p.avatar ? 'Cambiar foto' : 'Subir foto')) + '</button>' +
      (p.avatar ? '<button class="btn ghost small" data-pf="nophoto">Quitar</button>' : '') + '</div>' +
      '<input type="file" id="pf-file" accept="image/*" hidden></div></div>' +
      (photo.error ? '<div class="notice bad">' + esc(photo.error) + '</div>' : '') + '</section>');

    if (rk.user !== u.email) { rk.data = null; rk.error = false; rk.user = u.email; }
    h.push(rankingCard(p));

    h.push('<section class="card"><h3>Tus datos</h3><dl class="pf-list">' +
      '<dt>En la liga</dt><dd>' + esc(p.label || '—') + '</dd>' +
      '<dt>Categoría</dt><dd>' + esc(KIND[p.category] || '—') + '</dd>' +
      '<dt>Mixto</dt><dd>' + (p.playsMixed == null ? '—' : (p.playsMixed ? 'Sí' : 'No')) + '</dd>' +
      '<dt>Al abrir</dt><dd>' + esc(KIND[p.defaultKind] || '—') + '</dd>' +
      '<dt>Lado</dt><dd>' + esc(sideLabel(p.side)) + '</dd>' +
      '<dt>Mano</dt><dd>' + esc(handLabel(p.hand)) + '</dd></dl>' +
      '<div class="btn-row"><button class="btn" data-pf="edit">Editar mis datos</button>' +
      '<button class="btn ghost" data-action="sign-out">Cerrar sesión</button></div></section>');
    /* Seguridad: cambiar la contraseña (pide la actual). */
    h.push('<section class="card" id="pf-security"><h3>Seguridad</h3>' +
      (pw.ok ? '<div class="notice good">Contraseña cambiada.</div>' : '') +
      (pw.open
        ? '<div class="field"><label for="pw-cur">Contraseña actual</label><input type="password" id="pw-cur" autocomplete="current-password"></div>' +
          '<div class="field"><label for="pw-new">Contraseña nueva</label><input type="password" id="pw-new" autocomplete="new-password">' +
          '<p class="field-note">Al menos 8 caracteres. Mejor una frase o mezcla de letras y números.</p></div>' +
          '<div class="field"><label for="pw-new2">Repite la nueva</label><input type="password" id="pw-new2" autocomplete="new-password"></div>' +
          (pw.error ? '<div class="notice bad">' + esc(pw.error) + '</div>' : '') +
          '<div class="btn-row"><button class="btn primary" data-pw="save"' + (pw.busy ? ' disabled' : '') + '>' +
          (pw.busy ? 'Guardando…' : 'Cambiar contraseña') + '</button><button class="btn ghost" data-pw="cancel">Cancelar</button></div>'
        : '<p class="field-note">Tu contraseña protege tus notas y tu scouting. Si crees que alguien la sabe, cámbiala.</p>' +
          '<div class="btn-row"><button class="btn" data-pw="open">Cambiar contraseña</button></div>') +
      '</section>');
    h.push('</div>');
    view.innerHTML = h.join('');

    view.querySelectorAll('[data-pw]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-pw');
        if (a === 'open') { pw.open = true; pw.ok = false; pw.error = null; redraw(); return; }
        if (a === 'cancel') { pw.open = false; pw.error = null; redraw(); return; }
        var cur = view.querySelector('#pw-cur').value, nx = view.querySelector('#pw-new').value, rp = view.querySelector('#pw-new2').value;
        var bad = !cur ? 'Escribe tu contraseña actual.' : global.PadelAuth.checkNewPassword(nx, rp, cur);
        if (bad) { pw.error = bad; redraw(); return; }
        pw.busy = true; pw.error = null; redraw();
        global.PadelAuth.changePassword(cur, nx).then(function () {
          pw.busy = false; pw.open = false; pw.ok = true; redraw();
        }).catch(function (err) { pw.busy = false; pw.error = err.message; redraw(); });
      });
    });

    view.querySelectorAll('[data-rk]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-rk') === 'retry') { loadRanking(redraw); redraw(); return; }
        global.PadelTemporada.openClubImport({ kind: p.category || 'masculina', onClose: function (changed) {
          if (changed) { rk.data = null; loadRanking(redraw); }
          redraw();
        } });
      });
    });
    if (!rk.data && !rk.error) loadRanking(redraw);

    var file = document.getElementById('pf-file');
    view.querySelectorAll('[data-pf]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-pf');
        if (a === 'photo') file.click();
        else if (a === 'nophoto') saveAvatar('', redraw);
        else if (a === 'edit') openWelcome(me() || {}, true);
        else if (a === 'zoom') openPhoto(p.avatar);
      });
    });
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      photo.busy = true; photo.error = null; redraw();
      shrink(f, 640).then(function (url) { saveAvatar(url, redraw); })
        .catch(function () { photo.busy = false; photo.error = 'No he podido leer esa imagen.'; redraw(); });
    });
    PL().bindAuth(view, function () { go('inicio'); });
    bind();
  }

  /* Foto en grande: toca fuera, la X o Escape para cerrar. */
  function openPhoto(src) {
    if (!src) return;
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="modal photo-zoom" role="dialog" aria-label="Tu foto"><img src="' + esc(src) + '" alt="Tu foto">' +
      '<button type="button" class="pz-close" aria-label="Cerrar">×</button></div>';
    document.body.classList.add('has-modal');
    function close() { root.innerHTML = ''; document.body.classList.remove('has-modal'); document.removeEventListener('keydown', esc1); }
    function esc1(e) { if (e.key === 'Escape') close(); }
    root.querySelector('.photo-zoom').addEventListener('click', close);
    document.addEventListener('keydown', esc1);
  }

  function saveAvatar(url, redraw) {
    photo.busy = true; photo.error = null;
    DB().updateProfile({ avatar: url }).then(function () {
      photo.busy = false; paintAvatar(); redraw();
    }).catch(function (err) { photo.busy = false; photo.error = err.message; redraw(); });
  }

  /* La foto se reduce en el móvil (cuadrada, 256 px) antes de subirla. */
  function shrink(file, size) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onerror = reject;
      r.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var s = Math.min(img.width, img.height);
          var c = document.createElement('canvas');
          c.width = c.height = size;
          c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
          resolve(c.toDataURL('image/jpeg', 0.82));
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }

  /* ============================================================
     CONFIGURACIÓN
     ============================================================ */
  function renderConfig(view, bind) {
    view.innerHTML = PL().loadingHtml('Cargando…');
    var A = global.PadelApp, seq = A && A.navSeq ? A.navSeq() : null;
    PL().ensureLoaded(function () { if (seq == null || A.still(seq)) paintConfig(view, bind); });
  }

  function paintConfig(view, bind) {
    function redraw() { paintConfig(view, bind); }
    var p = me() || {}, u = user();
    var list = PL().state.seasons || [];
    var slug = DB().currentSeason();
    var h = ['<div class="page-narrow">'];

    var th = global.PadelTheme ? global.PadelTheme.get() : 'auto';
    h.push('<section class="card"><h3>Apariencia</h3><span class="field-label">Tema</span>' +
      '<div class="chips tight theme-chips" id="cfg-theme">' +
      [['auto', 'Como el móvil'], ['light', 'Claro'], ['dark', 'Oscuro']].map(function (o) {
        return '<button type="button" class="chip" data-theme-set="' + o[0] + '" aria-pressed="' + (th === o[0]) + '">' + o[1] + '</button>';
      }).join('') + '</div><p class="field-note">«Como el móvil» cambia solo cuando tu móvil pasa a modo claro u oscuro. ' +
      'En claro, la pista de inicio se ve de día; en oscuro, de noche.</p></section>');

    h.push('<section class="card"><h3>Ayuda</h3><p class="field-note">Un paseo de un minuto por la pista: para qué sirve cada parte.</p>' +
      '<div class="btn-row"><button type="button" class="btn" data-shell="help-tour">Ver el tutorial otra vez</button></div>' +
      '<p class="field-note" id="app-version">Versión de la app: ' + ((global.PadelData && global.PadelData.VERSION) || '—') + '</p></section>');

    h.push(avisosCard(u, p));
    if (u && global.PadelClubAdmin) h.push(global.PadelClubAdmin.panelLinkHtml());

    h.push('<section class="card"><h3>Competición</h3>' +
      '<p class="field-note">Estás viendo <b>' + esc((global.PadelApp.KIND[global.PadelApp.kindOfSlug(slug)] || '') + ' · ' +
      global.PadelApp.seasonName(slug)) + '</b>. La competición se cambia arriba, junto al título; el semestre, dentro de cada página.</p>');
    if (u) {
      var kinds = [];
      list.forEach(function (x) { if (kinds.indexOf(x.kind) < 0) kinds.push(x.kind); });
      if (kinds.length > 1) {
        h.push('<span class="field-label">Al abrir la app, ver</span><div class="chips tight" id="cfg-def">' +
          kinds.map(function (k) {
            return '<button type="button" class="chip" data-kind="' + k + '" aria-pressed="' + (p.defaultKind === k) + '">' + esc(KIND[k] || k) + '</button>';
          }).join('') + '</div>');
      }
    }
    h.push('</section>');

    h.push('<section class="card"><h3>Datos de la liga</h3>' + PL().sourceNote() + PL().loaderCard() + '</section>');

    h.push('<section class="card"><h3>Tu registro de scouting</h3>' +
      '<p class="field-note">Tus notas de partido se guardan con tu cuenta. Si quieres una copia en un archivo, está en «Mis notas».</p>' +
      '<div class="btn-row"><button class="btn" data-goto="historial">Ir a Mis notas</button></div></section>');

    h.push('<p class="note center">Padel Scouting · Club Tennis El Molí</p></div>');
    view.innerHTML = h.join('');

    var tc = document.getElementById('cfg-theme');
    if (tc) tc.addEventListener('click', function (ev) {
      var c = ev.target.closest('[data-theme-set]');
      if (!c || !global.PadelTheme) return;
      global.PadelTheme.set(c.getAttribute('data-theme-set'));
      redraw();
    });
    var def = document.getElementById('cfg-def');
    if (def) def.addEventListener('click', function (ev) {
      var c = ev.target.closest('[data-kind]');
      if (!c) return;
      DB().updateProfile({ defaultKind: c.getAttribute('data-kind') }).then(function () {
        global.PadelApp.toast('Guardado: al abrir verás ' + (KIND[c.getAttribute('data-kind')] || '') + '.');
        redraw();
      }).catch(function (err) { global.PadelApp.toast(err.message, true); });
    });
    bindAvisos(u, redraw);
    PL().bindLoader(view, redraw);
    bind();
  }

  /* ---------- Avisos (notificaciones en el móvil) ---------- */
  var AVISO_TIPOS = [
    ['notifyReminders', 'La víspera de un partido', 'A las {hora} del día antes, si tenéis partido o americana.'],
    ['notifyResults', 'Tu pareja apunta un resultado', 'Cuando tu pareja guarda un marcador vuestro.'],
    ['notifyLoads', 'Nueva clasificación cargada', 'Cuando se sube la clasificación de tu competición, con vuestro puesto.'],
    ['notifyAmericanas', 'Americana nueva', 'Cuando el club publica una americana. (Los avisos de las americanas en las que estáis apuntados llegan siempre.)']
  ];
  function reminderHour() {
    var h = global.PadelAjustes ? global.PadelAjustes.get().reminder_hour : 20;
    return String(h == null ? 20 : h).padStart(2, '0') + ':00';
  }
  function avisosCard(u, p) {
    var h = '<section class="card" id="cfg-avisos"><h3>Avisos</h3>';
    if (!u) return h + '<p class="field-note">Inicia sesión para recibir avisos en el móvil.</p>' +
      '<div class="btn-row"><button class="btn" data-goto="perfil">Iniciar sesión</button></div></section>';
    h += '<p class="field-note" id="av-state">Mirando este aparato…</p><div class="btn-row" id="av-actions"></div>';
    h += '<span class="field-label">Qué avisos quieres</span><div class="av-list" id="av-prefs">' +
      AVISO_TIPOS.map(function (t) {
        var on = p[t[0]] !== false;
        return '<label class="av-row"><input type="checkbox" data-pref="' + t[0] + '"' + (on ? ' checked' : '') + '>' +
          '<span><b>' + t[1] + '</b><small>' + t[2].replace('{hora}', reminderHour()) + '</small></span></label>';
      }).join('') + '</div>' +
      '<p class="field-note">Estas preferencias van con tu cuenta: valen para todos tus aparatos con avisos activados.</p></section>';
    return h;
  }
  function bindAvisos(u, redraw) {
    var AV = global.PadelAvisos, st = document.getElementById('av-state'), act = document.getElementById('av-actions');
    if (!u || !AV || !st) return;
    function paint(s) {
      if (!document.body.contains(st)) return;
      var msg, btns = '';
      if (s.reason === 'install') {
        msg = 'En iPhone los avisos solo funcionan con la app en la pantalla de inicio: en Safari, botón Compartir → «Añadir a pantalla de inicio», y ábrela desde ahí.';
      } else if (s.reason === 'unsupported') {
        msg = 'Este navegador no admite avisos. Prueba con Chrome, Edge, Firefox o Safari al día.';
      } else if (s.reason === 'denied') {
        msg = 'Tienes los avisos bloqueados para esta web. Desbloquéalos en los ajustes del navegador y vuelve aquí.';
      } else if (s.on) {
        msg = '✅ Este aparato recibe avisos.';
        btns = '<button class="btn" data-av="test">Enviar aviso de prueba</button><button class="btn ghost" data-av="off">Desactivar en este aparato</button>';
      } else {
        msg = 'Este aparato no recibe avisos.';
        btns = '<button class="btn primary" data-av="on">Activar avisos en este aparato</button>';
      }
      st.textContent = msg;
      act.innerHTML = btns;
    }
    AV.status().then(paint).catch(function () { paint({ on: false }); });
    act.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-av]');
      if (!b || b.disabled) return;
      var what = b.getAttribute('data-av');
      b.disabled = true;
      var job = what === 'on' ? AV.enable() : what === 'off' ? AV.disable() : AV.test();
      job.then(function (r) {
        if (what === 'test') {
          global.PadelApp.toast('Aviso de prueba enviado: debería llegarte en unos segundos. Si no llega, desactiva y vuelve a activar.');
          b.disabled = false;
          return;
        }
        global.PadelApp.toast(what === 'on' ? 'Avisos activados en este aparato.' : 'Avisos desactivados en este aparato.');
        return AV.status().then(paint);
      }).catch(function (err) { b.disabled = false; global.PadelApp.toast(err.message, true); });
    });
    document.getElementById('av-prefs').addEventListener('change', function (ev) {
      var c = ev.target.closest('[data-pref]');
      if (!c) return;
      var patch = {}; patch[c.getAttribute('data-pref')] = c.checked;
      DB().updateProfile(patch).then(function () {
        global.PadelApp.toast(c.checked ? 'Aviso activado.' : 'Aviso desactivado.');
      }).catch(function (err) { c.checked = !c.checked; global.PadelApp.toast(err.message, true); });
    });
  }

  global.PadelShell = {
    init: init, onNavigate: onNavigate, onProfile: onProfile, paintAvatar: paintAvatar,
    openWelcome: openWelcome, closeModal: closeModal, closeDrawer: closeDrawer,
    renderPerfil: renderPerfil, renderConfig: renderConfig,
    resetRanking: function () { rk.data = null; rk.error = false; }
  };
})(window);
