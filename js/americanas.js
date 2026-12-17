/* ============================================================
   americanas.js · «Americanas y torneos» (PadelAmericanas)
   · Jugadores: las próximas americanas del club, con sus plazas. Se apuntan
     por parejas (el compañero puede no tener la app: basta su nombre). Si está
     completa, entran en lista de espera y suben solos cuando alguien se borra.
     La lista se ve como en el grupo de WhatsApp: de dos en dos y con huecos.
   · Administradores: crear y editar (cada americana con sus propios ajustes,
     rellenos con los de partida del club), cerrar o abrir inscripciones,
     cancelar, apuntar o quitar parejas a mano y compartir la lista en WhatsApp.
   Base: am_list, am_join, am_leave, am_save, am_set_status, am_entry_add,
   am_entry_remove. Sin red no se da nada por hecho: se avisa y se puede reintentar.
   ============================================================ */
(function (global) {
  'use strict';

  var CACHE_KEY = 'padel-scouting.americanas.v1';
  var TIMEOUT_MS = 15000;
  var STALE_MS = 60000;
  var APP_URL = 'https://padel-scouting.vercel.app/#torneos';
  var DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  var MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var CATS = [['mixta', 'Mixta'], ['masculina', 'Masculina'], ['femenina', 'Femenina'], ['libre', 'Libre']];
  var VIS = [['todos', 'Todos'], ['apuntados', 'Solo los apuntados'], ['admins', 'Solo los administradores']];
  var FALLBACK_DEF = { minutes: 120, pairs: 16, format: 'Pozo', category: 'mixta', levels: '', price: '', cancel_hours: 24, names_visible: 'todos' };

  function DB() { return global.PadelDB; }
  function app() { return global.PadelApp; }
  function AJ() { return global.PadelAjustes; }
  function user() { return global.PadelAuth && global.PadelAuth.user(); }
  function isAdmin() { return !!(DB() && DB().isAdmin()); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function now() { return global.__PADEL_NOW__ ? new Date(global.__PADEL_NOW__) : new Date(); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function errText(e) { return (e && e.message) || 'error de red'; }
  function withTimeout(p) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('La base no responde. Prueba otra vez.')); }, TIMEOUT_MS);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  function courtLabel(n) { return AJ() ? AJ().courtLabel(n) : 'Pista ' + n; }
  function defaults() {
    var d = AJ() && AJ().get().am_defaults;
    var o = {};
    Object.keys(FALLBACK_DEF).forEach(function (k) { o[k] = d && d[k] != null ? d[k] : FALLBACK_DEF[k]; });
    return o;
  }

  /* ---------- lógica pura (se prueba en test/qa-americanas.js) ---------- */
  function hhmm(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function whenText(a) {
    var s = new Date(a.startsAt), e = new Date(s.getTime() + (a.minutes || 0) * 60000);
    return DIAS[s.getDay()] + ' ' + s.getDate() + ' ' + MES[s.getMonth()] + ' · ' + hhmm(s) + '–' + hhmm(e);
  }
  function shortWhen(iso) { var d = new Date(iso); return DIAS[d.getDay()] + ' ' + d.getDate() + ' · ' + hhmm(d); }
  function catName(c) { var x = CATS.filter(function (k) { return k[0] === c; })[0]; return x ? x[1] : ''; }
  function free(a) { return Math.max(0, (a.pairs || 0) - (a.taken || 0)); }
  function isPast(a) { return Date.parse(a.startsAt) <= now().getTime(); }

  /* ¿Puedo borrarme desde la app? En lista de espera, siempre; dentro, hasta el plazo. */
  function canLeave(a) {
    if (!a.mine || isPast(a)) return false;
    if (a.mine.waiting) return true;
    return now().getTime() <= Date.parse(a.leaveUntil || a.startsAt);
  }

  /* La lista de dos en dos (como en WhatsApp): huecos libres incluidos. */
  function slots(a) {
    var inside = (a.entries || []).filter(function (e) { return !e.waiting; });
    var out = [];
    for (var i = 0; i < (a.pairs || 0); i++) out.push(inside[i] || null);
    return out;
  }

  function pairText(e, showNames) {
    if (!e) return '';
    if (e.p1 && (showNames || e.mine)) return e.p1 + ' - ' + e.p2;
    return 'Pareja apuntada';
  }

  /* El mensaje para el grupo de WhatsApp. Si los nombres no son públicos en esta
     americana, no se comparten: salen los huecos ocupados sin nombre. */
  function shareText(a) {
    var pub = a.namesVisible === 'todos';
    var info = [a.format ? 'Formato ' + a.format : '', catName(a.category), a.levels, a.price].filter(Boolean).join(' · ');
    var L = ['*' + String(a.title).toUpperCase() + '*', '', '🗓️ ' + whenText(a)];
    if (info) L.push(info);
    if (a.note) L.push('', a.note);
    L.push('');
    slots(a).forEach(function (e, i) {
      L.push('🎾 ' + (e ? (pub ? e.p1 + ' - ' + e.p2 : '✔ ocupada') : ''));
      if (i % 2 === 1 && i < a.pairs - 1) L.push('');
    });
    var wait = (a.entries || []).filter(function (e) { return e.waiting; });
    if (wait.length) {
      L.push('', 'Lista de espera:');
      wait.forEach(function (e, i) { L.push((i + 1) + '. ' + (pub ? e.p1 + ' - ' + e.p2 : '✔ ocupada')); });
    }
    var f = free(a);
    L.push('');
    if (a.status === 'cancelada') L.push('*CANCELADA*');
    else if (a.status === 'cerrada' || !f) L.push('*CERRADA*' + (a.status === 'abierta' ? ' · se puede entrar en lista de espera' : ''));
    else if (f <= 3) L.push(f === 1 ? '¡Última plaza!' : '¡Últimas ' + f + ' plazas!');
    else L.push('Quedan ' + f + ' plazas');
    if (a.status !== 'cancelada') L.push('Apúntate en la app: ' + APP_URL);
    return L.join('\n');
  }

  /* ---------- estado y carga ---------- */
  var st = {
    list: null, loading: false, error: null, at: 0, seq: 0, view: null,
    open: {}, joinFor: null, busy: {}, msg: {}, err: {}, confirm: null, edit: null, addFor: null, focus: null
  };

  function cacheWrite() { try { global.localStorage.setItem(CACHE_KEY, JSON.stringify(st.list)); } catch (e) {} }
  function cacheRead() { try { return JSON.parse(global.localStorage.getItem(CACHE_KEY)); } catch (e) { return null; } }

  function load(force) {
    if (!user()) return Promise.resolve();
    if (!st.list) st.list = cacheRead();
    if (!force && (st.loading || (st.at && Date.now() - st.at < STALE_MS))) return Promise.resolve();
    st.loading = true;
    var seq = ++st.seq;
    paint();
    return withTimeout(DB().callAuthed('am_list')).then(function (l) {
      if (seq !== st.seq) return;
      st.list = Array.isArray(l) ? l : []; st.error = null; st.at = Date.now();
      cacheWrite();
    }, function (err) {
      if (seq !== st.seq) return;
      /* Sin red no se borra lo que había: se queda la última copia y se avisa. */
      st.error = errText(err);
    }).then(function () {
      if (seq !== st.seq) return;
      st.loading = false;
      paint();
      try { global.dispatchEvent(new CustomEvent('padel:americanas')); } catch (e) {}
    });
  }

  function replace(a) {
    if (!a || !st.list) return;
    var i = st.list.findIndex(function (x) { return x.id === a.id; });
    if (i >= 0) st.list[i] = a; else st.list.push(a);
    st.list.sort(function (x, y) { return Date.parse(x.startsAt) - Date.parse(y.startsAt); });
    cacheWrite();
    try { global.dispatchEvent(new CustomEvent('padel:americanas')); } catch (e) {}
  }

  /* Para la pizarra: mis americanas (dentro o en espera) que no han acabado. */
  function mine() {
    return (st.list || cacheRead() || []).filter(function (a) {
      return a.mine && a.status !== 'cancelada' && Date.parse(a.startsAt) + (a.minutes || 0) * 60000 >= now().getTime();
    });
  }
  /* La próxima americana abierta (para el rincón «Próximos torneos» de la pizarra). */
  function nextOne() {
    return (st.list || cacheRead() || []).filter(function (a) {
      return a.status !== 'cancelada' && !isPast(a);
    })[0] || null;
  }

  /* ---------- pantalla ---------- */
  function render(view) {
    st.view = view;
    if (!st.list) st.list = cacheRead();
    paint();
    load(false);
    if (AJ()) AJ().load();
  }

  function focus(id) { st.focus = id; st.open[id] = true; }

  function paint() {
    var view = st.view;
    if (!view || !view.isConnected || !app() || app().state.view !== 'torneos') return;
    var y = global.scrollY || 0;
    var keep = keepInputs(view);
    view.innerHTML = html();
    restoreInputs(view, keep);
    bind(view);
    if (st.focus != null) {
      var el = view.querySelector('[data-am-card="' + st.focus + '"]');
      st.focus = null;
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    } else if (global.scrollY !== y) global.scrollTo({ top: y });
  }

  /* Lo que se está escribiendo no se pierde al repintar. */
  function keepInputs(view) {
    var o = {};
    view.querySelectorAll('input[id],textarea[id],select[id]').forEach(function (i) {
      o[i.id] = i.type === 'checkbox' ? i.checked : i.value;
    });
    return o;
  }
  function restoreInputs(view, o) {
    Object.keys(o).forEach(function (id) {
      var i = view.querySelector('#' + id.replace(/[^\w-]/g, ''));
      if (!i || i.hasAttribute('data-fresh')) return;
      if (i.type === 'checkbox') i.checked = o[id]; else i.value = o[id];
    });
  }

  function html() {
    var h = ['<div class="page-narrow am-page">'];
    if (isAdmin()) {
      if (st.edit && st.edit.id == null) h.push(formHtml(st.edit));
      else h.push('<div class="btn-row"><button class="btn primary" data-am-new>Crear una americana</button></div>');
    }
    if (st.error) {
      h.push('<div class="notice bad">' + (st.list ? 'No se pudo actualizar (ves la última copia): ' : 'No se pudieron cargar las americanas: ') +
        esc(st.error) + '</div><div class="btn-row"><button class="btn ghost" data-am-retry>Reintentar</button></div>');
    }
    if (!st.list) {
      h.push('<p class="note">' + (st.loading ? 'Cargando las americanas…' : '') + '</p></div>');
      return h.join('');
    }
    if (!st.list.length) {
      h.push('<div class="card am-empty"><p>Ahora mismo no hay americanas a la vista.</p><p class="note">Cuando el club publique una, ' +
        'saldrá aquí y te avisaremos (si tienes los avisos activados).</p></div>');
    }
    st.list.forEach(function (a) { h.push(cardHtml(a)); });
    h.push('</div>');
    return h.join('');
  }

  function stateLine(a) {
    if (a.status === 'cancelada') return '<span class="am-chip bad">Cancelada</span>';
    if (isPast(a)) return '<span class="am-chip">Ya se jugó</span>';
    var f = free(a);
    var s = a.status === 'cerrada' ? '<span class="am-chip warn">Inscripciones cerradas</span>' : '';
    var p = f ? (a.taken + ' de ' + a.pairs + ' parejas · ' + (f === 1 ? 'queda 1 plaza' : 'quedan ' + f + ' plazas'))
      : 'Completa' + (a.waiting ? ' · ' + a.waiting + ' en lista de espera' : '');
    return s + '<span class="am-chip' + (f ? ' good' : ' warn') + '">' + esc(p) + '</span>';
  }

  function cardHtml(a) {
    var id = a.id, open = !!st.open[id];
    var h = ['<article class="card am-card' + (a.status === 'cancelada' ? ' is-cancel' : '') + (a.mine ? ' is-mine' : '') + '" data-am-card="' + id + '">'];
    if (st.edit && st.edit.id === id) { h.push(formHtml(st.edit), '</article>'); return h.join(''); }
    h.push('<h3>' + esc(a.title) + '</h3>');
    h.push('<p class="am-when">' + esc(whenText(a)) + '</p>');
    var info = [a.format, catName(a.category), a.levels, a.price].filter(Boolean);
    if (info.length) h.push('<p class="am-info">' + info.map(esc).join(' · ') + '</p>');
    if (a.courts && a.courts.length) h.push('<p class="am-info">' + a.courts.map(function (c) { return esc(courtLabel(c)); }).join(', ') + '</p>');
    if (a.note) h.push('<p class="am-note">' + esc(a.note) + '</p>');
    h.push('<div class="am-state">' + stateLine(a) + '</div>');
    if (st.err[id]) h.push('<div class="notice bad">' + esc(st.err[id]) + '</div>');
    if (st.msg[id]) h.push('<div class="notice good">' + esc(st.msg[id]) + '</div>');
    h.push(myBlock(a));
    h.push('<div class="btn-row"><button class="btn ghost small" data-am-toggle="' + id + '" aria-expanded="' + open + '">' +
      (open ? 'Ocultar la lista' : 'Ver la lista') + '</button></div>');
    if (open) h.push(listHtml(a));
    if (open && isAdmin()) h.push(adminTools(a));
    h.push('</article>');
    return h.join('');
  }

  function myBlock(a) {
    var id = a.id, busy = !!st.busy[id];
    if (a.status === 'cancelada' || (isPast(a) && !a.mine)) return '';
    if (a.mine) {
      var m = a.mine;
      var h = '<div class="am-mine"><b>' + (m.waiting ? 'Estáis en lista de espera (puesto ' + (m.pos - a.pairs) + ')' : '✅ Estáis dentro') +
        '</b><span>' + esc(m.p1 + ' - ' + m.p2) + '</span></div>';
      if (canLeave(a)) {
        var conf = st.confirm === 'leave:' + id;
        h += '<div class="btn-row"><button class="btn small ' + (conf ? 'danger' : 'ghost') + '" data-am-leave="' + id + '"' + (busy ? ' disabled' : '') + '>' +
          (busy ? 'Un momento…' : conf ? '¿Seguro? Borrarnos' : 'Borrarnos') + '</button></div>';
        if (!m.waiting && a.cancelHours > 0) h += '<p class="note">Os podéis borrar desde la app hasta el ' + esc(shortWhen(a.leaveUntil)) + '.</p>';
      } else if (!isPast(a)) {
        h += '<p class="note">Ya no podéis borraros desde la app. Si no podéis venir, hablad con el club.</p>';
      }
      return h;
    }
    if (a.status !== 'abierta' || isPast(a)) return '';
    if (st.joinFor === id) {
      return '<div class="am-join"><div class="field"><label for="am-partner-' + id + '">Tu pareja</label>' +
        '<input id="am-partner-' + id + '" type="text" list="am-players" autocomplete="off" maxlength="60" placeholder="Nombre y apellido">' +
        '<p class="field-note">Si está en la liga, elígela de la lista y le avisamos. Si no, escribe su nombre.</p></div>' +
        '<div class="btn-row"><button class="btn primary" data-am-join="' + id + '"' + (busy ? ' disabled' : '') + '>' +
        (busy ? 'Apuntando…' : (free(a) ? 'Apuntarnos' : 'Apuntarnos a la lista de espera')) + '</button>' +
        '<button class="btn ghost" data-am-join-cancel>Cancelar</button></div>' + playersList() + '</div>';
    }
    return '<div class="btn-row"><button class="btn primary" data-am-join-open="' + id + '">' +
      (free(a) ? 'Me apunto' : 'Apuntarme a la lista de espera') + '</button></div>';
  }

  /* Los jugadores de la liga, para elegir pareja (la misma lista pública que «¿quién eres?»). */
  var players = { names: null, loading: false };
  function ensurePlayers() {
    if (players.names || players.loading || !DB() || !DB().listPlayers) return;
    players.loading = true;
    DB().listPlayers().then(function (l) {
      players.names = (l || []).map(function (x) { return x && x.label; }).filter(Boolean).sort();
      document.querySelectorAll('#am-players').forEach(function (dl) { dl.innerHTML = optionsHtml(); });
    }, function () {}).then(function () { players.loading = false; });
  }
  function optionsHtml() {
    var names = players.names;
    if (!names) {
      /* Mientras llega la lista, los de la competición que estás mirando. */
      var m = global.PadelLiga && global.PadelLiga.state.model, seen = {};
      names = [];
      if (m && m.teams) Object.keys(m.teams).forEach(function (k) {
        [m.teams[k].playerA, m.teams[k].playerB].forEach(function (n) { if (n && !seen[n]) { seen[n] = 1; names.push(n); } });
      });
      names.sort();
    }
    return names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
  }
  function playersList() {
    ensurePlayers();
    return '<datalist id="am-players">' + optionsHtml() + '</datalist>';
  }

  function listHtml(a) {
    var see = a.canSeeNames || isAdmin();
    var h = ['<div class="am-list">'];
    if (!see) h.push('<p class="note">En esta americana los nombres solo los ven ' +
      (a.namesVisible === 'apuntados' ? 'las parejas apuntadas' : 'los administradores') + '.</p>');
    var sl = slots(a);
    for (var i = 0; i < sl.length; i += 2) {
      var court = a.courts && a.courts[i / 2];
      h.push('<div class="am-court"><span class="am-court-n">' + esc(court ? courtLabel(court) : 'Pista ' + (i / 2 + 1)) + '</span>');
      [sl[i], sl[i + 1]].forEach(function (e, k) {
        if (i + k >= sl.length) return;
        h.push('<div class="am-slot' + (e ? '' : ' is-free') + (e && e.mine ? ' is-me' : '') + '"><span aria-hidden="true">🎾</span>' +
          '<span>' + (e ? esc(pairText(e, see)) : '<i>libre</i>') + '</span>' + (e && isAdmin() ? removeBtn(e) : '') + '</div>');
      });
      h.push('</div>');
    }
    var wait = (a.entries || []).filter(function (e) { return e.waiting; });
    if (wait.length) {
      h.push('<h4 class="am-wait-t">Lista de espera</h4><ol class="am-wait">' + wait.map(function (e) {
        return '<li class="' + (e.mine ? 'is-me' : '') + '"><span>' + esc(pairText(e, see)) + '</span>' + (isAdmin() ? removeBtn(e) : '') + '</li>';
      }).join('') + '</ol>');
    }
    h.push('</div>');
    return h.join('');
  }

  function removeBtn(e) {
    var conf = st.confirm === 'rm:' + e.id;
    return '<button class="btn small ' + (conf ? 'danger' : 'ghost') + ' am-rm" data-am-rm="' + e.id + '" aria-label="Quitar a ' +
      esc(e.p1 || 'esta pareja') + '">' + (conf ? '¿Quitar?' : 'Quitar') + '</button>';
  }

  function adminTools(a) {
    var id = a.id, busy = !!st.busy[id];
    var dis = busy ? ' disabled' : '';
    var h = ['<div class="am-admin"><h4>Solo administradores</h4><div class="btn-row wrap">'];
    h.push('<button class="btn small" data-am-edit="' + id + '"' + dis + '>Editar</button>');
    h.push('<button class="btn small" data-am-share="' + id + '"' + dis + '>Compartir en WhatsApp</button>');
    h.push('<button class="btn small ghost" data-am-copy="' + id + '"' + dis + '>Copiar el texto</button>');
    if (a.status === 'abierta') h.push('<button class="btn small ghost" data-am-status="' + id + ':cerrada"' + dis + '>Cerrar inscripciones</button>');
    else h.push('<button class="btn small ghost" data-am-status="' + id + ':abierta"' + dis + '>Abrir inscripciones</button>');
    if (a.status !== 'cancelada') {
      var conf = st.confirm === 'cancel:' + id;
      h.push('<button class="btn small ' + (conf ? 'danger' : 'ghost') + '" data-am-status="' + id + ':cancelada"' + dis + '>' +
        (conf ? '¿Seguro? Cancelar y avisar' : 'Cancelar la americana') + '</button>');
    }
    h.push('</div>');
    if (st.addFor === id) {
      h.push('<div class="am-add"><div class="field"><label for="am-add1-' + id + '">Jugador 1</label><input id="am-add1-' + id +
        '" type="text" list="am-players" maxlength="60"></div><div class="field"><label for="am-add2-' + id + '">Jugador 2</label><input id="am-add2-' + id +
        '" type="text" list="am-players" maxlength="60"></div><div class="btn-row"><button class="btn" data-am-add="' + id + '"' + dis + '>Apuntar esta pareja</button>' +
        '<button class="btn ghost" data-am-add-cancel>Cancelar</button></div>' + playersList() + '</div>');
    } else {
      h.push('<div class="btn-row"><button class="btn small ghost" data-am-add-open="' + id + '">Apuntar una pareja a mano</button></div>');
    }
    h.push('</div>');
    return h.join('');
  }

  /* ---------- formulario (crear / editar) ---------- */
  function localValue(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* Los ajustes de una americana: los usan el formulario y «Ajustes del club». */
  function fieldsHtml(px, v) {
    var cancelOpts = [[0, 'Hasta que empiece'], [2, '2 h antes'], [6, '6 h antes'], [12, '12 h antes'], [24, '24 h antes'],
      [48, '48 h antes'], [72, '3 días antes'], [168, '1 semana antes']];
    if (!cancelOpts.some(function (o) { return o[0] === +v.cancel_hours; })) cancelOpts.push([+v.cancel_hours, v.cancel_hours + ' h antes']);
    function sel(id, opts, cur) {
      return '<select id="' + px + id + '">' + opts.map(function (o) {
        return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select>';
    }
    return '<div class="am-grid">' +
      '<div class="field"><label for="' + px + 'minutes">Duración (minutos)</label><input id="' + px + 'minutes" type="number" inputmode="numeric" min="30" max="480" step="15" value="' + esc(v.minutes) + '"></div>' +
      '<div class="field"><label for="' + px + 'pairs">Plazas (parejas)</label><input id="' + px + 'pairs" type="number" inputmode="numeric" min="2" max="64" value="' + esc(v.pairs) + '"></div>' +
      '<div class="field"><label for="' + px + 'format">Formato</label><input id="' + px + 'format" type="text" maxlength="40" placeholder="Pozo, rotaciones…" value="' + esc(v.format) + '"></div>' +
      '<div class="field"><label for="' + px + 'category">Categoría</label>' + sel('category', CATS, v.category) + '</div>' +
      '<div class="field"><label for="' + px + 'levels">Niveles</label><input id="' + px + 'levels" type="text" maxlength="60" placeholder="Oro + Plata" value="' + esc(v.levels) + '"></div>' +
      '<div class="field"><label for="' + px + 'price">Precio</label><input id="' + px + 'price" type="text" maxlength="30" placeholder="10 €" value="' + esc(v.price) + '"></div>' +
      '<div class="field"><label for="' + px + 'cancel">Una pareja se puede borrar sola</label>' + sel('cancel', cancelOpts, v.cancel_hours) + '</div>' +
      '<div class="field"><label for="' + px + 'vis">Quién ve los nombres</label>' + sel('vis', VIS, v.names_visible) + '</div>' +
      '</div>';
  }
  function readFields(box, px) {
    function val(id) { var i = box.querySelector('#' + px + id); return i ? i.value : ''; }
    return {
      minutes: parseInt(val('minutes'), 10), pairs: parseInt(val('pairs'), 10), format: val('format').trim(),
      category: val('category'), levels: val('levels').trim(), price: val('price').trim(),
      cancel_hours: parseInt(val('cancel'), 10), names_visible: val('vis')
    };
  }
  function checkFields(v) {
    if (!(v.minutes >= 30 && v.minutes <= 480)) return 'La duración va de 30 a 480 minutos.';
    if (!(v.pairs >= 2 && v.pairs <= 64)) return 'Las plazas van de 2 a 64 parejas.';
    return null;
  }

  function newDraft() {
    var d = defaults();
    d.id = null; d.title = ''; d.starts_at = ''; d.note = ''; d.courts = [];
    return d;
  }
  function draftFrom(a) {
    return { id: a.id, title: a.title, starts_at: a.startsAt, minutes: a.minutes, pairs: a.pairs, format: a.format,
      category: a.category, levels: a.levels, price: a.price, cancel_hours: a.cancelHours, names_visible: a.namesVisible,
      note: a.note, courts: (a.courts || []).slice() };
  }

  function formHtml(d) {
    var nc = AJ() ? +AJ().get().courts || 10 : 10;
    var chips = [];
    for (var c = 1; c <= nc; c++) {
      chips.push('<label class="am-cchip"><input type="checkbox" data-am-court="' + c + '"' + (d.courts.indexOf(c) >= 0 ? ' checked' : '') + '>' +
        '<span>' + esc(AJ() ? AJ().courtName(c) : String(c)) + '</span></label>');
    }
    return '<section class="card am-form" id="am-form"><h3>' + (d.id == null ? 'Nueva americana' : 'Editar la americana') + '</h3>' +
      (d.id == null ? '<p class="field-note">Sale rellena con los valores de partida del club (Panel del club → Ajustes). Cámbialos para esta si hace falta.</p>' : '') +
      (d.error ? '<div class="notice bad">' + esc(d.error) + '</div>' : '') +
      '<div class="field"><label for="amf-title">Nombre</label><input id="amf-title" data-fresh type="text" maxlength="60" placeholder="Americana de Navidad" value="' + esc(d.title) + '"></div>' +
      '<div class="field"><label for="amf-when">Día y hora</label><input id="amf-when" data-fresh type="datetime-local" value="' + esc(localValue(d.starts_at)) + '"></div>' +
      fieldsHtml('amf-', d) +
      '<div class="field"><span class="field-label">Pistas que ocupa</span><div class="am-cchips">' + chips.join('') + '</div>' +
      '<p class="field-note">Salen en «Pistas de la semana» y avisan si un partido de liga cae encima.</p></div>' +
      '<div class="field"><label for="amf-note">Nota (opcional)</label><textarea id="amf-note" data-fresh maxlength="500" rows="3" placeholder="Sorteo de material al acabar…">' + esc(d.note) + '</textarea></div>' +
      '<div class="btn-row"><button class="btn primary" data-am-save' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? 'Guardando…' : (d.id == null ? 'Publicar y avisar' : 'Guardar los cambios')) + '</button>' +
      '<button class="btn ghost" data-am-form-cancel>Cancelar</button></div>' +
      (d.id == null ? '<p class="note">Al publicarla, avisamos a todo el club (a quien tenga activado «Americana nueva»).</p>' : '') +
      '</section>';
  }

  function readForm(view) {
    var box = view.querySelector('#am-form');
    var d = st.edit;
    if (!box || !d) return d;
    var f = readFields(box, 'amf-');
    Object.keys(f).forEach(function (k) { d[k] = f[k]; });
    d.title = (box.querySelector('#amf-title').value || '').trim();
    var w = box.querySelector('#amf-when').value;
    d.starts_at = w ? new Date(w).toISOString() : '';
    d.note = (box.querySelector('#amf-note').value || '').trim();
    d.courts = [];
    box.querySelectorAll('[data-am-court]').forEach(function (c) { if (c.checked) d.courts.push(+c.getAttribute('data-am-court')); });
    return d;
  }

  function saveForm(view) {
    var d = readForm(view);
    d.error = null;
    if (!d.title) d.error = 'Ponle un nombre a la americana.';
    else if (!d.starts_at) d.error = 'Falta el día y la hora.';
    else d.error = checkFields(d);
    if (d.error) { paint(); return; }
    var p = { title: d.title, starts_at: d.starts_at, minutes: d.minutes, pairs: d.pairs, format: d.format, category: d.category,
      levels: d.levels, price: d.price, cancel_hours: d.cancel_hours, names_visible: d.names_visible, note: d.note, courts: d.courts };
    if (d.id != null) p.id = d.id;
    d.busy = true; paint();
    withTimeout(DB().callAuthed('am_save', { p: p })).then(function (a) {
      var created = d.id == null;
      st.edit = null;
      replace(a);
      if (a) { st.open[a.id] = true; st.msg[a.id] = created ? 'Publicada. Ya la ve todo el club.' : 'Cambios guardados.'; st.focus = a.id; }
    }, function (err) {
      /* No se da por guardada: el formulario sigue con lo escrito. */
      d.busy = false; d.error = 'No se ha guardado: ' + errText(err);
    }).then(paint);
  }

  /* ---------- acciones ---------- */
  function act(id, fn, args, okMsg) {
    st.busy[id] = true; st.err[id] = null; st.msg[id] = null; paint();
    return withTimeout(DB().callAuthed(fn, args)).then(function (a) {
      st.confirm = null;
      replace(a);
      if (okMsg) st.msg[id] = typeof okMsg === 'function' ? okMsg(a) : okMsg;
      return a;
    }, function (err) {
      st.confirm = null;
      st.err[id] = 'No se ha podido: ' + errText(err);
    }).then(function (a) { delete st.busy[id]; paint(); return a; });
  }

  function byId(id) { return (st.list || []).filter(function (a) { return a.id === id; })[0]; }

  function share(a, copyOnly) {
    var text = shareText(a);
    if (!copyOnly) {
      global.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
      return;
    }
    var done = function () { app().toast('Texto copiado. Pégalo en el grupo.'); };
    if (global.navigator.clipboard && global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(text).then(done, function () { app().toast('No se pudo copiar el texto.', true); });
    } else app().toast('Este navegador no deja copiar: usa «Compartir en WhatsApp».', true);
  }

  function bind(view) {
    function on(sel, fn) { view.querySelectorAll(sel).forEach(function (b) { b.addEventListener('click', function () { fn(b); }); }); }
    on('[data-am-retry]', function () { load(true); });
    on('[data-am-new]', function () { st.edit = newDraft(); paint(); var t = view.querySelector('#amf-title'); if (t) t.focus(); });
    on('[data-am-form-cancel]', function () { st.edit = null; paint(); });
    on('[data-am-save]', function () { saveForm(view); });
    on('[data-am-edit]', function (b) { var a = byId(+b.getAttribute('data-am-edit')); if (a) { st.edit = draftFrom(a); paint(); } });
    on('[data-am-toggle]', function (b) { var id = +b.getAttribute('data-am-toggle'); st.open[id] = !st.open[id]; paint(); });
    on('[data-am-join-open]', function (b) {
      st.joinFor = +b.getAttribute('data-am-join-open'); paint();
      var i = view.querySelector('#am-partner-' + st.joinFor); if (i) i.focus();
    });
    on('[data-am-join-cancel]', function () { st.joinFor = null; paint(); });
    on('[data-am-join]', function (b) {
      var id = +b.getAttribute('data-am-join');
      var inp = view.querySelector('#am-partner-' + id);
      var name = inp ? inp.value.trim() : '';
      if (name.length < 2) { st.err[id] = 'Escribe el nombre de tu pareja.'; paint(); return; }
      act(id, 'am_join', { p_id: id, p_partner: name }, function (a) {
        return a && a.mine && a.mine.waiting ? 'Apuntados a la lista de espera. Si se libera una plaza, entráis solos y os avisamos.'
          : '¡Apuntados! Ya salís en la lista' + (a && a.mine ? '' : '') + '.';
      }).then(function (a) { if (a) { st.joinFor = null; st.open[id] = true; paint(); } });
    });
    on('[data-am-leave]', function (b) {
      var id = +b.getAttribute('data-am-leave');
      if (st.confirm !== 'leave:' + id) { st.confirm = 'leave:' + id; paint(); return; }
      act(id, 'am_leave', { p_id: id }, 'Os habéis borrado. Si hay lista de espera, entra la siguiente pareja.');
    });
    on('[data-am-status]', function (b) {
      var p = b.getAttribute('data-am-status').split(':'), id = +p[0], s = p[1];
      if (s === 'cancelada' && st.confirm !== 'cancel:' + id) { st.confirm = 'cancel:' + id; paint(); return; }
      act(id, 'am_set_status', { p_id: id, p_status: s },
        s === 'cancelada' ? 'Cancelada. Avisamos a los apuntados.' : s === 'cerrada' ? 'Inscripciones cerradas.' : 'Inscripciones abiertas.');
    });
    on('[data-am-rm]', function (b) {
      var eid = +b.getAttribute('data-am-rm');
      var card = b.closest('[data-am-card]'), id = card ? +card.getAttribute('data-am-card') : null;
      if (st.confirm !== 'rm:' + eid) { st.confirm = 'rm:' + eid; paint(); return; }
      act(id, 'am_entry_remove', { p_entry: eid }, 'Pareja quitada. Si había lista de espera, ha entrado la siguiente (le avisamos).');
    });
    on('[data-am-add-open]', function (b) { st.addFor = +b.getAttribute('data-am-add-open'); paint(); });
    on('[data-am-add-cancel]', function () { st.addFor = null; paint(); });
    on('[data-am-add]', function (b) {
      var id = +b.getAttribute('data-am-add');
      var p1 = (view.querySelector('#am-add1-' + id) || {}).value || '', p2 = (view.querySelector('#am-add2-' + id) || {}).value || '';
      if (p1.trim().length < 2 || p2.trim().length < 2) { st.err[id] = 'Escribe los dos nombres de la pareja.'; paint(); return; }
      act(id, 'am_entry_add', { p_id: id, p_p1: p1.trim(), p_p2: p2.trim() }, 'Pareja apuntada.').then(function (a) {
        if (a) { st.addFor = null; var i1 = view.querySelector('#am-add1-' + id); if (i1) i1.value = ''; paint(); }
      });
    });
    on('[data-am-share]', function (b) { var a = byId(+b.getAttribute('data-am-share')); if (a) share(a, false); });
    on('[data-am-copy]', function (b) { var a = byId(+b.getAttribute('data-am-copy')); if (a) share(a, true); });
  }

  global.PadelAmericanas = {
    render: render, load: load, mine: mine, nextOne: nextOne, focus: focus, whenText: whenText,
    fieldsHtml: fieldsHtml, readFields: readFields, checkFields: checkFields, defaults: defaults,
    _pure: { slots: slots, shareText: shareText, whenText: whenText, canLeave: canLeave, free: free }, _state: st
  };
})(window);
