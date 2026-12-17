/* ============================================================
   pizarra.js · «Fechas y horarios»
   La pizarra del club con TUS partidos del mes, de todas tus
   competiciones (masculino, mixto…), escritos a mano sobre ella.
   · Se llena sola con las rondas en curso (get_my_round de cada
     competición): no se escribe nada dos veces.
   · Orden: por fecha; los que aún no tienen fecha van al final con «¿?».
   · Jugados: ✓ y el resultado.
   · Si hay más de 8, la pizarra crece (se repite una fila de la imagen).
   · Tocar una fila: poner o cambiar fecha y hora, o ir al resultado.
   · Debajo, «Nuestros horarios» (js/horarios.js) de la competición elegida.
   Imagen: assets/pizarra-{arriba,fila-vacia,fila-linea,abajo}.webp (tools/pizarra/construir.py).
   ============================================================ */
(function (global) {
  'use strict';

  /* «Pista 3» o el nombre que le haya puesto el club (js/ajustes.js). */
  function courtName(n) { return global.PadelAjustes ? global.PadelAjustes.courtName(n) : String(n); }
  function courtLabel(n) { return global.PadelAjustes ? global.PadelAjustes.courtLabel(n) : 'Pista ' + n; }

  var KINDS = ['masculina', 'mixta', 'femenina'];
  var KNAME = { masculina: 'Masculino', mixta: 'Mixto', femenina: 'Femenino' };
  var KSHORT = { masculina: 'Masc.', mixta: 'Mixto', femenina: 'Fem.' };
  var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
               'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  var DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  var MIN_ROWS = 8;
  var LOAD_TIMEOUT_MS = 15000;
  var STALE_MS = 60000;
  var CACHE_KEY = 'padel-scouting.pizarra.v1';

  function DB() { return global.PadelDB; }
  function PL() { return global.PadelLiga; }
  function app() { return global.PadelApp; }
  function user() { return global.PadelAuth && global.PadelAuth.user(); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function now() { return global.__PADEL_NOW__ ? new Date(global.__PADEL_NOW__) : new Date(); }
  function pad(n) { return String(n).padStart(2, '0'); }

  /* rounds: { masculina: ronda|null, mixta: … } tal como la devuelve get_my_round. */
  var state = { rounds: null, loading: false, error: null, at: 0, seq: 0, sel: null, view: null };
  var md = null;   /* ventana abierta: { kind, id, when, busy, error } */

  function cacheWrite() { try { global.localStorage.setItem(CACHE_KEY, JSON.stringify(state.rounds)); } catch (e) {} }
  function cacheRead() { try { return JSON.parse(global.localStorage.getItem(CACHE_KEY)); } catch (e) { return null; } }

  /* ---------- lógica pura (se prueba en test/qa-pizarra.js) ---------- */

  /* La temporada más reciente de cada competición que existe. */
  function latestSlugs(seasons) {
    var out = {};
    (seasons || []).forEach(function (s) {
      if (KINDS.indexOf(s.kind) < 0 || !s.slug) return;
      if (!out[s.kind] || s.slug > out[s.kind]) out[s.kind] = s.slug;
    });
    return out;
  }

  /* Todas las filas: dato de la ronda + partido. */
  function items(rounds) {
    var out = [];
    KINDS.forEach(function (k) {
      var r = rounds && rounds[k];
      if (!r) return;
      (r.fixtures || []).forEach(function (f) {
        out.push({ kind: k, round: r, f: f });
      });
    });
    return sortItems(out);
  }

  /* Primero lo que tiene fecha (de antes a después); lo jugado sin fecha arriba;
     lo pendiente sin fecha, al final («¿?»). */
  function sortItems(out) {
    function rank(it) {
      if (it.f.scheduledAt) return 1;
      return it.f.status === 'pendiente' ? 2 : 0;
    }
    return out.sort(function (a, b) {
      var ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra - rb;
      if (ra === 1) return Date.parse(a.f.scheduledAt) - Date.parse(b.f.scheduledAt);
      return a.f.id - b.f.id;
    });
  }

  /* Mis americanas (js/americanas.js) como filas de la pizarra. */
  function amItems() {
    var A = global.PadelAmericanas;
    return (A ? A.mine() : []).map(function (a) {
      return { kind: 'americana', am: a, f: { id: a.id, scheduledAt: a.startsAt, status: 'pendiente' } };
    });
  }
  function allItems(rounds) { return sortItems(items(rounds).concat(amItems())); }

  function played(f) { return f.status !== 'pendiente'; }
  function won(f) {
    if (f.status === 'wo_favor') return true;
    if (f.status === 'wo_contra') return false;
    return (f.sets || []).filter(function (s) { return s[0] > s[1]; }).length >= 2;
  }
  function resultText(f) {
    if (f.status === 'wo_favor') return 'WO a favor';
    if (f.status === 'wo_contra') return 'WO en contra';
    return (f.sets || []).map(function (s) { return s[0] + '-' + s[1]; }).join(' ');
  }
  function dayText(iso) {
    var d = new Date(iso);
    return DIAS[d.getDay()] + ' ' + d.getDate();
  }
  function hourText(iso) {
    var d = new Date(iso);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function localValue(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* El próximo partido con fecha (para la portada). */
  function nextItem(rounds) {
    var t = now().getTime() - 2 * 3600 * 1000;
    return items(rounds).filter(function (it) {
      return it.f.status === 'pendiente' && it.f.scheduledAt && Date.parse(it.f.scheduledAt) >= t;
    })[0] || null;
  }
  function undatedCount(rounds) {
    return items(rounds).filter(function (it) { return it.f.status === 'pendiente' && !it.f.scheduledAt; }).length;
  }

  /* ---------- carga ---------- */
  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('La base no responde. Prueba otra vez.')); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function load(force) {
    if (!user()) return Promise.resolve();
    if (!state.rounds) state.rounds = cacheRead();
    if (!force && (state.loading || (state.at && Date.now() - state.at < STALE_MS))) return Promise.resolve();
    var slugs = latestSlugs(PL() && PL().state.seasons);
    var kinds = Object.keys(slugs);
    if (!kinds.length) return Promise.resolve();
    state.loading = true;
    var seq = ++state.seq;
    paint();
    return withTimeout(Promise.all(kinds.map(function (k) {
      return DB().callAuthed('get_my_round', { season_slug: slugs[k] });
    })), LOAD_TIMEOUT_MS).then(function (list) {
      if (seq !== state.seq) return;
      var r = {};
      kinds.forEach(function (k, i) { r[k] = list[i] || null; });
      state.rounds = r; state.error = null; state.at = Date.now();
      cacheWrite();
    }, function (err) {
      if (seq !== state.seq) return;
      /* Sin red no se borra la pizarra: se queda la última copia y se avisa. */
      state.error = (err && err.message) || 'No se pudo cargar la pizarra.';
    }).then(function () {
      if (seq !== state.seq) return;
      state.loading = false;
      paint();
      var a = app();
      if (a && a.state.view === 'inicio' && global.PadelGeneral && global.PadelGeneral.paintPizarraCard) {
        global.PadelGeneral.paintPizarraCard();
      }
    });
  }

  /* Tras guardar en «Mis partidos del mes», la pizarra se vuelve a pedir. */
  function invalidate() { state.at = 0; }

  /* ---------- pantalla ---------- */
  function render(view) {
    state.view = view;
    if (!state.rounds) state.rounds = cacheRead();
    paint();
    load(false);
    if (global.PadelAmericanas) global.PadelAmericanas.load(false);
  }
  /* Cuando llegan las americanas (o cambian), la pizarra se repinta. */
  global.addEventListener('padel:americanas', function () { paint(); });

  function paint() {
    var view = state.view;
    if (!view || !view.isConnected || !app() || app().state.view !== 'pizarra') return;
    var y = global.scrollY || 0;
    view.innerHTML = html();
    bindView(view);
    if (global.scrollY !== y) global.scrollTo({ top: y });
  }

  function amRowHtml(it) {
    var a = it.am, f = it.f, wait = a.mine && a.mine.waiting;
    return '<button type="button" class="pz-hit pz-am" data-pz-am="' + a.id + '" aria-label="' +
      esc('Americana ' + a.title + ': ' + dayText(f.scheduledAt) + ' a las ' + hourText(f.scheduledAt) + (wait ? ', en lista de espera' : '')) + '">' +
      '<span class="pz-c">' + esc(dayText(f.scheduledAt)) + '</span>' +
      '<span class="pz-c">' + esc(hourText(f.scheduledAt)) + '</span>' +
      '<span class="pz-c pz-cat"><span class="pz-main"><span class="pz-s">Amer.</span><span class="pz-l">Americana</span></span>' +
      '<span class="pz-sub">' + esc(a.title + (wait ? ' · en espera' : '')) + '</span></span>' +
      '<span class="pz-c pz-court">' + (a.courts && a.courts.length === 1 ? esc(courtName(a.courts[0])) : '') + '</span></button>';
  }

  function rowHtml(it) {
    if (it.kind === 'americana') return amRowHtml(it);
    var f = it.f;
    var cat = '<span class="pz-main"><span class="pz-s">' + esc(KSHORT[it.kind]) + '</span><span class="pz-l">' + esc(KNAME[it.kind]) + '</span></span>';
    var lab = (KNAME[it.kind] + ' contra ' + (f.rivalLabel || 'rival')) + (f.court ? ', ' + courtLabel(f.court).toLowerCase() : '');
    if (played(f)) {
      var w = won(f);
      return '<button type="button" class="pz-hit is-done" data-pz="' + it.kind + ':' + f.id + '" aria-label="' +
        esc(lab + ': ' + (w ? 'ganado' : 'perdido') + ' ' + resultText(f)) + '">' +
        '<span class="pz-c">' + (f.scheduledAt ? esc(dayText(f.scheduledAt)) : '—') + '</span>' +
        '<span class="pz-c pz-tick" aria-hidden="true">✓</span>' +
        '<span class="pz-c pz-cat">' + cat + '<span class="pz-sub ' + (w ? 'w' : 'l') + '">' + esc(resultText(f)) + '</span></span>' +
        courtCell(f) + '</button>';
    }
    var dated = !!f.scheduledAt;
    return '<button type="button" class="pz-hit" data-pz="' + it.kind + ':' + f.id + '" aria-label="' +
      esc(lab + ': ' + (dated ? dayText(f.scheduledAt) + ' a las ' + hourText(f.scheduledAt) : 'sin fecha')) + '">' +
      '<span class="pz-c' + (dated ? '' : ' pz-q') + '">' + (dated ? esc(dayText(f.scheduledAt)) : '¿?') + '</span>' +
      '<span class="pz-c' + (dated ? '' : ' pz-q') + '">' + (dated ? esc(hourText(f.scheduledAt)) : '¿?') + '</span>' +
      '<span class="pz-c pz-cat">' + cat + '<span class="pz-sub">' + esc(f.rivalLabel || '') + '</span></span>' +
      courtCell(f) + '</button>';
  }

  /* La pista la pone el club (court_assignments); sin pista, la casilla queda en blanco. */
  function courtCell(f) {
    return '<span class="pz-c pz-court">' + (f.court ? esc(courtName(f.court)) : '') + '</span>';
  }

  function boardHtml(list) {
    var n = Math.max(MIN_ROWS, list.length);
    var rows = [];
    for (var i = 0; i < n; i++) {
      rows.push('<li class="pz-row">' + (list[i] ? rowHtml(list[i]) : '') + '</li>');
    }
    return '<div class="pz">' +
      '<div class="pz-top"><img src="assets/pizarra-arriba.webp" alt="" width="720" height="347">' +
        '<h2 class="pz-title">Mis partidos · ' + esc(MESES[now().getMonth()]) + '</h2>' +
        '<div class="pz-heads" aria-hidden="true"></div></div>' +
      '<ol class="pz-rows" aria-label="Tus partidos">' + rows.join('') + '</ol>' +
      '<div class="pz-foot"><img src="assets/pizarra-abajo.webp" alt="" width="720" height="255">' +
        torneosCorner() + '</div>' +
      '</div>';
  }

  /* El rincón «Próximos torneos»: la próxima americana; tocarlo abre «Americanas y torneos». */
  function torneosCorner() {
    var a = global.PadelAmericanas && global.PadelAmericanas.nextOne();
    var txt = a ? '<span>' + esc(a.title) + '</span><span>' + esc(dayText(a.startsAt)) + '</span>' : '<span>Ver americanas</span>';
    return '<button type="button" class="pz-torneos" data-pz-act="torneos" aria-label="Próximos torneos: ' +
      esc(a ? 'americana ' + a.title + ', ' + dayText(a.startsAt) : 'ver las americanas') + '">' + txt + '</button>';
  }

  /* Competiciones con ronda en curso y pareja: las que tienen horarios. */
  function horarioKinds() {
    return KINDS.filter(function (k) { var r = state.rounds && state.rounds[k]; return r && r.myTeamId && r.monthStart; });
  }

  function horariosHtml() {
    var ks = horarioKinds();
    if (!ks.length || !global.PadelHorarios) return '';
    if (ks.indexOf(state.sel) < 0) {
      /* Por defecto, la competición que estás mirando en la app. */
      var cur = app() && app().kindOfSlug ? app().kindOfSlug(DB().currentSeason()) : null;
      state.sel = ks.indexOf(cur) >= 0 ? cur : ks[0];
    }
    var r = state.rounds[state.sel];
    var h = [];
    if (ks.length > 1) {
      h.push('<div class="chips tight pz-kinds" role="group" aria-label="Horarios de qué pareja">' + ks.map(function (k) {
        return '<button type="button" class="chip" data-pz-kind="' + k + '" aria-pressed="' + (k === state.sel) + '">' +
          esc(KNAME[k]) + '</button>';
      }).join('') + '</div>');
    }
    h.push(global.PadelHorarios.sectionHtml(r, pseudoModel(state.sel, r)));
    return '<div id="pz-horarios">' + h.join('') + '</div>';
  }

  /* Horarios necesita el nombre de la pareja y la competición: si la app está
     en esa competición se usa el modelo de la liga; si no, un nombre genérico. */
  function pseudoModel(kind, r) {
    var m = PL() && PL().state.model;
    if (m && m.season && m.season.kind === kind && m.teams && m.teams[r.myTeamId]) return m;
    var teams = {};
    teams[r.myTeamId] = { label: 'tu pareja de ' + KNAME[kind].toLowerCase() };
    return { teams: teams, season: { kind: kind } };
  }

  function html() {
    var h = ['<div class="pz-page">'];
    if (state.error) {
      h.push('<div class="notice bad">' + (state.rounds ? 'No se pudo actualizar la pizarra (ves la última copia): '
        : 'No se pudo cargar la pizarra: ') + esc(state.error) +
        '</div><div class="btn-row"><button class="btn ghost" data-pz-act="retry">Reintentar</button></div>');
    }
    if (!state.rounds) {
      h.push('<p class="note">' + (state.loading ? 'Cargando tus partidos…' : '') + '</p>');
      h.push(boardHtml([]));
      h.push('</div>');
      return h.join('');
    }
    var list = allItems(state.rounds);
    h.push(boardHtml(list));
    var und = undatedCount(state.rounds);
    if (!list.length) {
      h.push('<p class="note pz-note">Aún no tienes partidos este mes. Empieza la ronda en «Mis partidos del mes» y saldrán aquí solos.</p>' +
        '<div class="btn-row"><button class="btn primary" data-pz-act="estemes">Ir a Mis partidos del mes</button></div>');
    } else {
      h.push('<p class="note pz-note">Toca un partido para ponerle fecha y hora' +
        (und ? ' · ' + (und === 1 ? 'te falta 1 por fijar' : 'te faltan ' + und + ' por fijar') : '') + '.</p>');
    }
    h.push(horariosHtml());
    h.push('</div>');
    return h.join('');
  }

  function bindView(view) {
    view.querySelectorAll('[data-pz]').forEach(function (b) {
      b.addEventListener('click', function () {
        var p = b.getAttribute('data-pz').split(':');
        openFixture(p[0], +p[1]);
      });
    });
    view.querySelectorAll('[data-pz-am]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (global.PadelAmericanas) global.PadelAmericanas.focus(+b.getAttribute('data-pz-am'));
        app().go('torneos');
      });
    });
    view.querySelectorAll('[data-pz-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-pz-act');
        if (a === 'retry') load(true);
        if (a === 'estemes') app().go('estemes');
        if (a === 'torneos') app().go('torneos');
      });
    });
    bindHorarios(view);
  }
  function bindHorarios(view) {
    if (global.PadelHorarios && view.querySelector('#em-av')) global.PadelHorarios.bind(view);
    view.querySelectorAll('[data-pz-kind]').forEach(function (b) {
      if (b._pz) return;
      b._pz = true;
      b.addEventListener('click', function () {
        state.sel = b.getAttribute('data-pz-kind');
        var box = document.getElementById('pz-horarios');
        if (box) { box.outerHTML = horariosHtml(); bindHorarios(view); }
      });
    });
  }

  /* ---------- ventana de un partido ---------- */
  function find(kind, id) {
    var r = state.rounds && state.rounds[kind];
    var f = r && (r.fixtures || []).filter(function (x) { return x.id === id; })[0];
    return f ? { kind: kind, round: r, f: f } : null;
  }

  function openFixture(kind, id) {
    var it = find(kind, id);
    if (!it) return;
    md = { kind: kind, id: id, when: localValue(it.f.scheduledAt), busy: false, error: null };
    paintModal();
  }

  function paintModal() {
    var it = md && find(md.kind, md.id);
    if (!it) { closeModal(); return; }
    var f = it.f, r = it.round;
    var h = ['<div class="modal-card em-modal" role="dialog" aria-modal="true" aria-labelledby="pz-t">'];
    h.push('<div class="eyebrow">' + esc(KNAME[it.kind]) + ' · Ronda de ' + esc(r.label || '') + (r.group ? ' · Grupo ' + r.group : '') + '</div>');
    h.push('<h2 id="pz-t">Contra ' + esc(f.rivalLabel || 'rival') + '</h2>');
    if (played(f)) {
      var w = won(f);
      h.push('<p class="lede">' + (f.scheduledAt ? esc(dayText(f.scheduledAt)) + ' · ' : '') + (f.court ? esc(courtLabel(f.court)) + ' · ' : '') +
        '<b class="pz-res ' + (w ? 'w' : 'l') + '">✓ ' + (w ? 'Ganado' : 'Perdido') + ' · ' + esc(resultText(f)) + '</b></p>');
      h.push('<div class="btn-row"><button class="btn" data-pzm="result">Cambiar el resultado</button>' +
        '<button class="btn ghost" data-pzm="close">Cerrar</button></div></div>');
    } else {
      if (f.court) h.push('<p class="lede">El club os ha puesto en la <b>' + esc(courtLabel(f.court).toLowerCase()) + '</b>.</p>');
      h.push('<label class="em-date">Fecha y hora<input type="datetime-local" id="pz-when" value="' + esc(md.when) + '"></label>');
      if (f.court) h.push('<div class="notice warn">Si cambias la fecha, la ' + esc(courtLabel(f.court).toLowerCase()) +
        ' se libera y el club tendrá que asignar otra (les avisamos).</div>');
      if (md.error) h.push('<div class="notice bad">' + esc(md.error) + '</div>');
      h.push('<div class="btn-row"><button class="btn primary" data-pzm="save"' + (md.busy ? ' disabled' : '') + '>' +
        (md.busy ? 'Guardando…' : 'Guardar fecha') + '</button>' +
        '<button class="btn ghost" data-pzm="close">Cerrar</button></div>' +
        '<p class="note">¿Cuándo podéis? Debajo de la pizarra tienes vuestros horarios cruzados.</p>' +
        '<div class="btn-row tight"><button class="btn small ghost" data-pzm="horarios">Ver nuestros horarios</button>' +
        '<button class="btn small ghost" data-pzm="result">Apuntar el resultado</button></div></div>');
    }
    var root = document.getElementById('modal-root');
    root.innerHTML = '<div class="modal">' + h.join('') + '</div>';
    document.body.classList.add('has-modal');
    var inp = root.querySelector('#pz-when');
    if (inp) inp.addEventListener('input', function () { md.when = inp.value; });
    root.querySelectorAll('[data-pzm]').forEach(function (b) {
      b.addEventListener('click', function () { modalAction(b.getAttribute('data-pzm'), it); });
    });
  }

  function closeModal() {
    md = null;
    var root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('has-modal');
  }

  function modalAction(a, it) {
    if (a === 'close') { closeModal(); return; }
    if (a === 'horarios') {
      closeModal();
      if (horarioKinds().indexOf(it.kind) >= 0 && state.sel !== it.kind) { state.sel = it.kind; paint(); }
      var box = document.getElementById('pz-horarios');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (a === 'result') { closeModal(); goResult(it); return; }
    if (a === 'save') saveWhen(it);
  }

  /* El resultado se apunta en «Mis partidos del mes» (allí está todo lo del grupo).
     Si la app está en otra competición, se cambia a la del partido. */
  function goResult(it) {
    var em = global.PadelEsteMes;
    var r = em && em.state.round;
    var f = r && (r.fixtures || []).filter(function (x) { return x.id === it.f.id; })[0];
    app().go('estemes');
    if (f) { em.openResultModal(f, false); return; }
    var slug = latestSlugs(PL().state.seasons)[it.kind];
    if (slug) app().switchTo(slug, true);
  }

  function saveWhen(it) {
    if (md.busy) return;
    var v = md.when;
    var iso = v ? new Date(v).toISOString() : '';
    if (v && isNaN(Date.parse(iso))) { md.error = 'Esa fecha no se entiende.'; paintModal(); return; }
    md.busy = true; md.error = null; paintModal();
    DB().callAuthed('update_fixture', { p_id: it.f.id, patch: { scheduledAt: iso } }).then(function (row) {
      var moved = Date.parse(it.f.scheduledAt || 0) !== Date.parse((row ? row.scheduled_at : iso) || 0);
      it.f.scheduledAt = row ? row.scheduled_at : (iso || null);
      /* Fecha nueva = la pista se ha liberado en la base (trigger). */
      if (moved) it.f.court = null;
      if (row) { it.f.status = row.status; it.f.sets = row.sets; }
      cacheWrite();
      /* «Mis partidos del mes» comparte el partido: se le avisa para que no enseñe la fecha vieja. */
      var em = global.PadelEsteMes;
      var er = em && em.state.round;
      var ef = er && (er.fixtures || []).filter(function (x) { return x.id === it.f.id; })[0];
      if (ef) ef.scheduledAt = it.f.scheduledAt;
      closeModal();
      app().toast(v ? 'Fecha guardada.' : 'Fecha quitada.');
      paint();
    }, function (err) {
      /* No se cierra ni se da por guardado: se dice y se puede reintentar. */
      if (!md) return;
      md.busy = false;
      md.error = 'No se ha guardado: ' + ((err && err.message) || 'error de red') + '. Vuelve a intentarlo.';
      paintModal();
    });
  }

  global.PadelPizarra = {
    state: state, render: render, load: load, invalidate: invalidate,
    latestSlugs: latestSlugs, items: items, nextItem: function () { return nextItem(state.rounds || cacheRead()); },
    undated: function () { return undatedCount(state.rounds || cacheRead()); },
    dayText: dayText, hourText: hourText, resultText: resultText, KNAME: KNAME,
    _pure: { items: items, nextItem: nextItem, undatedCount: undatedCount, latestSlugs: latestSlugs }
  };
})(window);
