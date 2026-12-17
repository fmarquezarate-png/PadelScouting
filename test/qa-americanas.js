/* Fase 3 · Americanas: apuntarse por parejas, lista de espera, nombres según la americana,
   la americana en la pizarra, herramientas de administrador, WhatsApp, ajustes y pistas. */
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:8111';
const SNAP = fs.readFileSync(__dirname + '/fixtures/league-snapshot.json', 'utf8');
const ok = [], bad = [];
const check = (n, c, e) => (c ? ok : bad).push(n + (e ? ' → ' + e : ''));
const J = (r, o, st) => r.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });
const ME = 'Francisco';

const AMS = () => ([
  { id: 1, title: 'Americana Navidad', startsAt: '2026-12-20T11:00:00Z', minutes: 120, format: 'Pozo', category: 'mixta',
    levels: 'Oro + Plata', price: '10 €', note: 'Sorteo al acabar', pairs: 4, courts: [1, 2], cancelHours: 24,
    namesVisible: 'todos', status: 'abierta', entries: [{ id: 11, p1: 'Ana Pons', p2: 'Leo Gil', user: 'x' }, { id: 12, p1: 'Eva Ruiz', p2: 'Hugo Sanz', user: 'y' }] },
  { id: 2, title: 'Test Head', startsAt: '2026-12-27T10:30:00Z', minutes: 120, format: 'Pozo', category: 'mixta',
    levels: '', price: '', note: '', pairs: 2, courts: [], cancelHours: 24, namesVisible: 'admins', status: 'abierta',
    entries: [{ id: 21, p1: 'Mar Sol', p2: 'Pau Vila', user: 'x' }, { id: 22, p1: 'Luz Paz', p2: 'Toni Mas', user: 'y' }, { id: 23, p1: 'Rita Gil', p2: 'Ot Pons', user: 'z' }] }
]);

function view(a, admin) {
  const ents = a.entries.map((e, i) => ({ ...e, pos: i + 1, waiting: i + 1 > a.pairs }));
  const mineE = ents.find(e => e.user === 'me' || e.p1 === ME || e.p2 === ME);
  const see = admin || a.namesVisible === 'todos' || (a.namesVisible === 'apuntados' && !!mineE);
  const leave = new Date(Date.parse(a.startsAt) - a.cancelHours * 3600000).toISOString();
  return {
    id: a.id, title: a.title, startsAt: a.startsAt, minutes: a.minutes, format: a.format, category: a.category, levels: a.levels,
    price: a.price, note: a.note, pairs: a.pairs, courts: a.courts, cancelHours: a.cancelHours, namesVisible: a.namesVisible,
    status: a.status, leaveUntil: a.cancelHours > 0 ? leave : a.startsAt, canSeeNames: see,
    taken: ents.filter(e => !e.waiting).length, waiting: ents.filter(e => e.waiting).length,
    mine: mineE ? { id: mineE.id, pos: mineE.pos, waiting: mineE.waiting, p1: mineE.p1, p2: mineE.p2, iRegistered: mineE.user === 'me' } : null,
    entries: ents.map(e => ({ id: e.id, pos: e.pos, waiting: e.waiting, mine: e === mineE, manual: e.user == null,
      p1: see || e === mineE ? e.p1 : null, p2: see || e === mineE ? e.p2 : null }))
  };
}

async function mockApp(page, o) {
  const S = { admin: !!o.admin, ams: o.ams || AMS(), calls: [], fail: {}, saved: [], opened: [], nextId: 100,
    week: o.week || [], weekAms: o.weekAms || [] };
  const body = r => JSON.parse(r.request().postData() || '{}');
  const amOut = id => view(S.ams.find(a => a.id === id), S.admin);
  const rpc = (name, fn) => page.route('**/rest/v1/rpc/' + name, r => {
    const a = body(r); S.calls.push([name, a]);
    if (S.fail[name]) return J(r, { message: S.fail[name] }, 400);
    return fn(r, a);
  });
  await page.route('**/rest/v1/rpc/get_league_snapshot', r => J(r, JSON.parse(SNAP)));
  await page.route('**/rest/v1/rpc/list_seasons', r => J(r, [{ slug: '2026-s2', name: 'Temporada 2026 · segundo semestre', kind: 'masculina', matches: 100 }]));
  await page.route('**/rest/v1/rpc/get_my_profile', r => J(r, { label: ME, category: 'masculina', playsMixed: true, defaultKind: 'masculina', isAdmin: S.admin }));
  await page.route('**/rest/v1/rpc/get_my_round', r => J(r, null));
  await page.route('**/rest/v1/rpc/list_my_records', r => J(r, []));
  await page.route('**/rest/v1/rpc/push_my_records', r => J(r, 0));
  await page.route('**/rest/v1/rpc/list_club_links', r => J(r, []));
  await page.route('**/rest/v1/rpc/list_players', r => J(r, [{ label: 'Ana Pons' }, { label: 'Nora Vidal' }, { label: ME }]));
  await page.route('**/rest/v1/rpc/admin_list', r => J(r, [{ userId: 'u1', email: 'fran@example.com', name: ME, me: true }]));
  await page.route('**/rest/v1/rpc/club_settings', r => J(r, { courts: 10, court_names: [], match_minutes: 75, reminder_hour: 20,
    am_defaults: { minutes: 120, pairs: 16, format: 'Pozo', category: 'mixta', levels: '', price: '', cancel_hours: 24, names_visible: 'todos' } }));
  await rpc('club_settings_set', (r, a) => { S.saved.push(a.p); J(r, Object.assign({ courts: 10, court_names: [], match_minutes: 75, reminder_hour: 20 }, a.p)); });
  await rpc('am_list', r => J(r, S.ams.map(a => view(a, S.admin))));
  await rpc('am_join', (r, a) => {
    const am = S.ams.find(x => x.id === a.p_id);
    am.entries.push({ id: S.nextId++, p1: ME, p2: a.p_partner, user: 'me' }); J(r, amOut(a.p_id));
  });
  await rpc('am_leave', (r, a) => {
    const am = S.ams.find(x => x.id === a.p_id);
    am.entries = am.entries.filter(e => !(e.user === 'me' || e.p1 === ME || e.p2 === ME)); J(r, amOut(a.p_id));
  });
  await rpc('am_save', (r, a) => {
    const p = a.p;
    if (p.id) { const am = S.ams.find(x => x.id === p.id); Object.assign(am, { title: p.title, startsAt: p.starts_at, pairs: p.pairs, courts: p.courts }); return J(r, amOut(p.id)); }
    const am = { id: S.nextId++, title: p.title, startsAt: p.starts_at, minutes: p.minutes, format: p.format, category: p.category,
      levels: p.levels, price: p.price, note: p.note, pairs: p.pairs, courts: p.courts, cancelHours: p.cancel_hours,
      namesVisible: p.names_visible, status: 'abierta', entries: [] };
    S.ams.push(am); J(r, amOut(am.id));
  });
  await rpc('am_set_status', (r, a) => { S.ams.find(x => x.id === a.p_id).status = a.p_status; J(r, amOut(a.p_id)); });
  await rpc('am_entry_add', (r, a) => { S.ams.find(x => x.id === a.p_id).entries.push({ id: S.nextId++, p1: a.p_p1, p2: a.p_p2, user: null }); J(r, amOut(a.p_id)); });
  await rpc('am_entry_remove', (r, a) => {
    const am = S.ams.find(x => x.entries.some(e => e.id === a.p_entry));
    am.entries = am.entries.filter(e => e.id !== a.p_entry); J(r, amOut(am.id));
  });
  await rpc('club_week_matches', r => J(r, S.week));
  await rpc('club_week_americanas', r => J(r, S.weekAms));
  await page.addInitScript(() => localStorage.setItem('padel-scouting.session.v1', JSON.stringify({
    access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: 'test@example.com' } })));
  await page.addInitScript(n => { window.__PADEL_NOW__ = n; }, o.now || '2026-12-16T10:00:00Z');
  await page.addInitScript(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
  return S;
}

(async () => {
  const browser = await chromium.launch({ executablePath: require('./chrome-path') });
  const errors = [];
  const open = async (o, v) => {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Madrid' });
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    const S = await mockApp(p, o || {});
    await p.goto(BASE); await p.waitForTimeout(1800);
    await p.evaluate(x => { document.getElementById('modal-root').innerHTML = ''; document.body.classList.remove('has-modal'); window.PadelApp.go(x); }, v);
    await p.waitForTimeout(1000);
    return { p, S };
  };
  const card = id => '[data-am-card="' + id + '"]';
  const txt = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, ' ');

  /* ---------- lógica pura ---------- */
  {
    const { p } = await open({}, 'inicio');
    const r = await p.evaluate(v => {
      const P = window.PadelAmericanas._pure;
      const a = v[0], b = v[1];
      return {
        slots: P.slots(a).map(x => x ? x.p1 : null), share: P.shareText(a), shareHidden: P.shareText(b),
        when: P.whenText(a), free: P.free(a)
      };
    }, [view(AMS()[0], true), view(AMS()[1], true)]);
    check('Huecos: tantos como plazas, los libres en blanco', JSON.stringify(r.slots) === JSON.stringify(['Ana Pons', 'Eva Ruiz', null, null]), JSON.stringify(r.slots));
    check('Fecha y horas en hora de España', r.when === 'Dom 20 dic · 12:00–14:00', r.when);
    check('WhatsApp: título, fecha, parejas y huecos', r.share.startsWith('*AMERICANA NAVIDAD*') && r.share.includes('🎾 Ana Pons - Leo Gil') &&
      r.share.includes('Formato Pozo · Mixta · Oro + Plata · 10 €') && /🎾 \n🎾 /.test(r.share), r.share);
    check('WhatsApp: plazas que quedan y enlace a la app', r.share.includes('¡Últimas 2 plazas!') && r.share.includes('padel-scouting.vercel.app/#torneos'));
    check('WhatsApp: si los nombres no son públicos, no se comparten', !r.shareHidden.includes('Mar Sol') && r.shareHidden.includes('✔ ocupada') &&
      r.shareHidden.includes('Lista de espera') && r.shareHidden.includes('*CERRADA*'), r.shareHidden);
    await p.close();
  }

  /* ---------- jugador ---------- */
  {
    const { p, S } = await open({}, 'torneos');
    let t = await txt(p, '#view');
    check('Lista de americanas', t.includes('Americana Navidad') && t.includes('Test Head'));
    check('Plazas libres a la vista', t.includes('2 de 4 parejas · quedan 2 plazas'), t.slice(0, 300));
    check('Completa: lo dice con la lista de espera', t.includes('Completa · 1 en lista de espera'));
    check('Quien no es admin no puede crear', await p.locator('[data-am-new]').count() === 0);
    check('Completa: el botón ofrece la lista de espera', (await txt(p, card(2))).includes('Apuntarme a la lista de espera'));

    await p.click(card(1) + ' [data-am-toggle]'); await p.waitForTimeout(200);
    t = await txt(p, card(1));
    check('La lista de dos en dos, con su pista y los huecos libres', t.includes('Pista 1') && t.includes('Pista 2') &&
      t.includes('Ana Pons - Leo Gil') && await p.locator(card(1) + ' .am-slot.is-free').count() === 2);
    await p.click(card(2) + ' [data-am-toggle]'); await p.waitForTimeout(200);
    t = await txt(p, card(2));
    check('Nombres solo para administradores: no se ven', !t.includes('Mar Sol') && t.includes('Pareja apuntada') && t.includes('solo los ven los administradores'));

    await p.click(card(1) + ' [data-am-join-open]'); await p.waitForTimeout(200);
    check('Al apuntarse, pide la pareja (con la lista de jugadores)', await p.locator('#am-partner-1').count() === 1 &&
      await p.locator('#am-players option').count() >= 2);
    await p.click('[data-am-join="1"]'); await p.waitForTimeout(200);
    check('Sin pareja escrita, no se manda', !S.calls.some(c => c[0] === 'am_join') && (await txt(p, card(1))).includes('Escribe el nombre de tu pareja'));
    S.fail.am_join = 'sin red';
    await p.fill('#am-partner-1', 'Nora Vidal');
    await p.click('[data-am-join="1"]'); await p.waitForTimeout(500);
    t = await txt(p, card(1));
    check('Sin red: no se da por apuntado y se queda lo escrito', t.includes('No se ha podido') && !t.includes('Estáis dentro') &&
      await p.$eval('#am-partner-1', i => i.value) === 'Nora Vidal', t.slice(0, 300));
    delete S.fail.am_join;
    await p.click('[data-am-join="1"]'); await p.waitForTimeout(500);
    const j = S.calls.filter(c => c[0] === 'am_join').pop();
    t = await txt(p, card(1));
    check('Apuntarse manda la americana y la pareja', j && j[1].p_id === 1 && j[1].p_partner === 'Nora Vidal', JSON.stringify(j));
    check('Apuntados: lo dice y sale vuestra pareja', t.includes('¡Apuntados!') && t.includes('Estáis dentro') && t.includes('Francisco - Nora Vidal'), t.slice(0, 400));
    check('Hasta cuándo os podéis borrar', t.includes('Os podéis borrar desde la app hasta el Sáb 19 · 12:00'), t);

    await p.click('[data-am-leave="1"]'); await p.waitForTimeout(150);
    check('Borrarse pide confirmación', (await txt(p, card(1))).includes('¿Seguro? Borrarnos') && !S.calls.some(c => c[0] === 'am_leave'));
    await p.click('[data-am-leave="1"]'); await p.waitForTimeout(500);
    check('Borrarse tras confirmar', S.calls.some(c => c[0] === 'am_leave') && !(await txt(p, card(1))).includes('Estáis dentro'));

    await p.click(card(2) + ' [data-am-join-open]'); await p.waitForTimeout(150);
    await p.fill('#am-partner-2', 'Ana Pons');
    await p.click('[data-am-join="2"]'); await p.waitForTimeout(500);
    t = await txt(p, card(2));
    check('Completa: entráis en lista de espera y lo dice con el puesto', t.includes('lista de espera (puesto 2)') && t.includes('entráis solos'), t.slice(0, 400));
    await p.close();
  }
  {
    /* Dentro y a menos de 24 h: ya no se puede borrar desde la app. */
    const ams = AMS(); ams[0].entries.push({ id: 30, p1: ME, p2: 'Nora Vidal', user: 'me' });
    const { p } = await open({ ams, now: '2026-12-19T20:00:00Z' }, 'torneos');
    const t = await txt(p, card(1));
    check('Pasado el plazo: sin botón y lo explica', await p.locator('[data-am-leave="1"]').count() === 0 && t.includes('Ya no podéis borraros desde la app'));
    await p.close();
  }
  {
    /* La pizarra: mi americana es una fila más y el rincón muestra la próxima. */
    const ams = AMS(); ams[0].entries.push({ id: 30, p1: ME, p2: 'Nora Vidal', user: 'me' });
    const { p } = await open({ ams }, 'pizarra');
    await p.waitForTimeout(600);
    const row = await p.$eval('[data-pz-am="1"]', e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
    check('Pizarra: mi americana como fila (día, hora y nombre)', row.includes('Dom 20') && row.includes('12:00') && row.includes('Americana Navidad'), row);
    const corner = await p.textContent('.pz-torneos');
    check('Pizarra: «Próximos torneos» dice la próxima americana', corner.includes('Americana Navidad') && corner.includes('Dom 20'), corner);
    await p.click('[data-pz-am="1"]'); await p.waitForTimeout(700);
    check('Tocar la fila abre las americanas', await p.evaluate(() => window.PadelApp.state.view) === 'torneos');
    await p.close();
  }
  {
    const { p } = await open({}, 'inicio');
    await p.click('#menu-btn'); await p.waitForTimeout(300);
    check('Menú: «Americanas y torneos»', await p.locator('[data-drawer-go="torneos"]').count() === 1);
    await p.evaluate(() => window.PadelApp.go('config')); await p.waitForTimeout(700);
    check('Avisos: interruptor «Americana nueva»', await p.locator('[data-pref="notifyAmericanas"]').count() === 1);
    await p.close();
  }

  /* ---------- administrador ---------- */
  {
    const { p, S } = await open({ admin: true }, 'torneos');
    await p.click('[data-am-new]'); await p.waitForTimeout(200);
    check('Crear: el formulario sale con los valores de partida', await p.$eval('#amf-format', i => i.value) === 'Pozo' &&
      await p.$eval('#amf-pairs', i => i.value) === '16' && await p.$eval('#amf-minutes', i => i.value) === '120' &&
      await p.$eval('#amf-cancel', i => i.value) === '24' && await p.$eval('#amf-vis', i => i.value) === 'todos');
    check('Pistas para marcar (las del club)', await p.locator('[data-am-court]').count() === 10);
    await p.click('[data-am-save]'); await p.waitForTimeout(200);
    check('Sin nombre: no se publica', !S.calls.some(c => c[0] === 'am_save') && (await txt(p, '#am-form')).includes('Ponle un nombre'));
    await p.fill('#amf-title', 'Americana Reyes');
    await p.fill('#amf-when', '2027-01-06T11:30');
    await p.fill('#amf-pairs', '12');
    await p.selectOption('#amf-vis', 'apuntados');
    await p.check('[data-am-court="3"]'); await p.check('[data-am-court="4"]');
    await p.click('[data-am-save]'); await p.waitForTimeout(600);
    const sv = S.calls.filter(c => c[0] === 'am_save').pop();
    check('Publicar manda todo', sv && sv[1].p.title === 'Americana Reyes' && sv[1].p.pairs === 12 && sv[1].p.names_visible === 'apuntados' &&
      JSON.stringify(sv[1].p.courts) === '[3,4]' && sv[1].p.starts_at === '2027-01-06T10:30:00.000Z' && sv[1].p.format === 'Pozo', JSON.stringify(sv && sv[1]));
    check('Publicada: sale en la lista y lo dice', (await txt(p, '#view')).includes('Americana Reyes') && (await txt(p, '#view')).includes('Publicada'));

    await p.click(card(1) + ' [data-am-toggle]'); await p.waitForTimeout(200);
    check('Admin: herramientas al abrir la lista', await p.locator(card(1) + ' .am-admin').count() === 1);
    await p.click('[data-am-status="1:cerrada"]'); await p.waitForTimeout(400);
    check('Cerrar inscripciones', S.calls.some(c => c[0] === 'am_set_status' && c[1].p_status === 'cerrada') && (await txt(p, card(1))).includes('Inscripciones cerradas'));
    await p.click('[data-am-status="1:cancelada"]'); await p.waitForTimeout(150);
    check('Cancelar pide confirmación', !S.calls.some(c => c[0] === 'am_set_status' && c[1].p_status === 'cancelada') &&
      (await txt(p, card(1))).includes('¿Seguro? Cancelar y avisar'));
    await p.click('[data-am-add-open="1"]'); await p.waitForTimeout(150);
    await p.fill('#am-add1-1', 'Rosa Pla'); await p.fill('#am-add2-1', 'Joan Puig');
    await p.click('[data-am-add="1"]'); await p.waitForTimeout(400);
    check('Apuntar una pareja a mano', S.calls.some(c => c[0] === 'am_entry_add' && c[1].p_p1 === 'Rosa Pla' && c[1].p_p2 === 'Joan Puig') &&
      (await txt(p, card(1))).includes('Rosa Pla - Joan Puig'));
    await p.click(card(1) + ' [data-am-rm="11"]'); await p.waitForTimeout(150);
    await p.click(card(1) + ' [data-am-rm="11"]'); await p.waitForTimeout(400);
    check('Quitar una pareja (con confirmación)', S.calls.filter(c => c[0] === 'am_entry_remove').length === 1 && !(await txt(p, card(1))).includes('Ana Pons'));
    await p.click('[data-am-share="1"]'); await p.waitForTimeout(200);
    const url = (await p.evaluate(() => window.__opened))[0] || '';
    check('Compartir abre WhatsApp con la lista', url.startsWith('https://wa.me/?text=') && decodeURIComponent(url).includes('AMERICANA NAVIDAD'), url.slice(0, 80));
    await p.click(card(2) + ' [data-am-toggle]'); await p.waitForTimeout(200);
    check('El admin ve los nombres aunque sean privados', (await txt(p, card(2))).includes('Mar Sol - Pau Vila'));
    await p.click('[data-am-edit="2"]'); await p.waitForTimeout(200);
    check('Editar: el formulario sale con sus datos', await p.$eval('#amf-title', i => i.value) === 'Test Head' && await p.$eval('#amf-vis', i => i.value) === 'admins');
    await p.fill('#amf-pairs', '3');
    await p.click('[data-am-save]'); await p.waitForTimeout(500);
    const ed = S.calls.filter(c => c[0] === 'am_save').pop();
    check('Editar guarda con su id', ed[1].p.id === 2 && ed[1].p.pairs === 3 && (await txt(p, card(2))).includes('Cambios guardados'));
    await p.close();
  }
  {
    const { p, S } = await open({ admin: true }, 'clubpanel');
    await p.waitForTimeout(400);
    check('Ajustes: valores de partida de las americanas', await p.$eval('#csa-format', i => i.value) === 'Pozo' && await p.$eval('#csa-pairs', i => i.value) === '16');
    check('Panel: la tarjeta de Americanas ya funciona', await p.locator('[data-cp-go="torneos"]').count() === 1);
    await p.fill('#csa-pairs', '12'); await p.fill('#csa-price', '12 €');
    await p.click('[data-cs="save"]'); await p.waitForTimeout(500);
    const last = S.saved[S.saved.length - 1] || {};
    check('Guardar los ajustes incluye los de las americanas', last.am_defaults && last.am_defaults.pairs === 12 && last.am_defaults.price === '12 €' &&
      last.am_defaults.format === 'Pozo', JSON.stringify(last));
    await p.close();
  }
  {
    const week = [{ lo: 10, hi: 20, at: '2026-12-20T11:30:00Z', kind: 'masculina', played: false, assignable: true, a: 'Pérez / Gil', b: 'Ruiz / Sanz', court: 1, otherTimes: [] },
      { lo: 11, hi: 21, at: '2026-12-20T16:00:00Z', kind: 'mixta', played: false, assignable: true, a: 'Ana / Leo', b: 'Eva / Hugo', court: 1, otherTimes: [] }];
    const weekAms = [{ id: 1, title: 'Americana Navidad', at: '2026-12-20T11:00:00Z', minutes: 120, courts: [1, 2] }];
    const { p } = await open({ admin: true, week, weekAms }, 'pistas');
    await p.waitForTimeout(600);
    const t = await txt(p, '#view');
    check('Pistas: la americana sale con sus pistas', t.includes('Americana Navidad') && t.includes('Ocupa: Pista 1, Pista 2'), t.slice(0, 400));
    check('Pistas: un partido encima de la americana, avisa', t.includes('Choca con la americana «Americana Navidad» en la pista 1') &&
      await p.locator('.pt-row.is-clash').count() === 1, t.slice(0, 600));
    await p.click('[data-pt-am="1"]'); await p.waitForTimeout(700);
    check('«Editar» lleva a la americana', await p.evaluate(() => window.PadelApp.state.view) === 'torneos');
    await p.close();
  }

  check('Sin errores de JavaScript', errors.length === 0, errors.join(' | '));
  await browser.close();
  ok.forEach(x => console.log('  ok  ' + x));
  bad.forEach(x => console.log('FALLA ' + x));
  console.log('\n' + ok.length + ' ok / ' + bad.length + ' fallos');
  process.exit(bad.length ? 1 : 0);
})();
