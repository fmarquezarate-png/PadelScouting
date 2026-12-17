/* ============================================================
   ajustes.js · los ajustes del club (PadelAjustes)
   Lo que decide el club y cambia desde Panel del club → Ajustes del club:
   número de pistas y su nombre, lo que dura un partido de liga, la hora de
   los recordatorios y los valores de partida de una americana nueva. Viven en la base (club_settings); aquí se guarda la
   última copia para que la app funcione sin red. Sin red y sin copia, valen
   los de partida (los mismos que club_settings_defaults() en la base).
   ============================================================ */
(function (global) {
  'use strict';

  var KEY = 'padel-scouting.ajustes.v1';
  var TIMEOUT_MS = 15000;
  var DEFAULTS = { courts: 10, court_names: [], match_minutes: 75, reminder_hour: 20,
    am_defaults: { minutes: 120, pairs: 16, format: 'Pozo', category: 'mixta', levels: '', price: '', cancel_hours: 24, names_visible: 'todos' } };
  var cur = read();

  function read() {
    try {
      var s = JSON.parse(global.localStorage.getItem(KEY) || 'null');
      return s && typeof s === 'object' ? merge(s) : merge({});
    } catch (e) { return merge({}); }
  }
  function merge(s) {
    var o = {};
    Object.keys(DEFAULTS).forEach(function (k) { o[k] = s[k] != null ? s[k] : DEFAULTS[k]; });
    Object.keys(s).forEach(function (k) { if (!(k in o)) o[k] = s[k]; });
    return o;
  }
  function store(s) {
    cur = merge(s || {});
    try { global.localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) { /* sin espacio: vale la copia en memoria */ }
    try { global.dispatchEvent(new CustomEvent('padel:ajustes', { detail: cur })); } catch (e) { /* navegador antiguo */ }
    return cur;
  }
  function withTimeout(p) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('La base no responde. Prueba otra vez.')); }, TIMEOUT_MS);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function get() { return cur; }

  /* Trae los ajustes. Si falla, se queda con la última copia (no se inventa nada). */
  function load() {
    var DB = global.PadelDB;
    if (!DB || !global.PadelAuth || !global.PadelAuth.user()) return Promise.resolve(cur);
    return withTimeout(DB.callAuthed('club_settings')).then(function (s) {
      return s && typeof s === 'object' ? store(s) : cur;
    }, function () { return cur; });
  }

  /* Solo administradores: la base comprueba el permiso y cada valor. */
  function save(patch) {
    return withTimeout(global.PadelDB.callAuthed('club_settings_set', { p: patch })).then(function (s) { return store(s); });
  }

  function courtName(n) {
    var names = cur.court_names || [];
    var x = names[n - 1];
    return x && String(x).trim() ? String(x).trim() : String(n);
  }
  function courtLabel(n) { return 'Pista ' + courtName(n); }

  global.PadelAjustes = {
    DEFAULTS: DEFAULTS, get: get, load: load, save: save, courtName: courtName, courtLabel: courtLabel,
    _store: store
  };
})(window);
