/* Fase 2 y 3 · Panel del club (administradores y ajustes del club) y «Pistas de la semana»; la pista en la pizarra
   y en «Mis partidos del mes»; aviso al cambiar la fecha de un partido con pista. */
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:8111';
const SNAP = fs.readFileSync(__dirname + '/fixtures/league-snapshot.json', 'utf8');
const ok = [], bad = [];
const check = (n, c, e) => (c ? ok : bad).push(n + (e ? ' → ' + e : ''));
const J = (r, o, st) => r.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });

const WEEK = () => ([
  { lo: 10, hi: 20, at: '2026-12-15T18:00:00Z', kind: 'masculina', played: false, assignable: true, a: 'Pérez / Gil', b: 'Ruiz / Sanz', court: null, otherTimes: [] },
  { lo: 11, hi: 21, at: '2026-12-15T18:30:00Z', kind: 'mixta', played: false, assignable: true, a: 'Ana / Leo', b: 'Eva / Hugo', court: 3, otherTimes: [] },
  { lo: 12, hi: 22, at: '2026-12-17T19:30:00Z', kind: 'femenina', played: false, assignable: true, a: 'Mar / Sol', b: 'Luz / Paz', court: null, otherTimes: ['2026-12-18T19:30:00Z'] },
  { lo: 13, hi: null, at: '2026-12-19T09:00:00Z', kind: 'masculina', played: false, assignable: false, a: 'Toni / Pau', b: 'Pareja nueva', court: null, otherTimes: [] }
]);
const ROUND = { id: 40, label: 'Diciembre', monthStart: '2026-12-01', group: 7, myTeamId: 81, status: 'en_curso', source: 'manual',
  fixtures: [{ id: 401, rivalTeamId: 5, rivalLabel: 'Pérez / Gil', scheduledAt: '2026-12-19T19:30:00Z', status: 'pendiente', sets: null, court: 4 }] };

async function mockApp(page, o) {
  const S = { admin: o.admin !== false, admins: [{ userId: 'u1', email: 'fran@example.com', name: 'Francisco', me: true }],
    courts: [], updates: [], failCourt: false, week: WEEK(), weekCalls: [],
    settings: Object.assign({ courts: 10, court_names: [], match_minutes: 75, reminder_hour: 20 }, o.settings || {}),
    saved: [], failSettings: false };
  await page.route('**/rest/v1/rpc/club_settings', r => J(r, S.settings));
  await page.route('**/rest/v1/rpc/club_settings_set', r => {
    const a = JSON.parse(r.request().postData()); S.saved.push(a.p);
    if (S.failSettings) return J(r, { message: 'sin red' }, 503);
    if (!S.admin) return J(r, { message: 'Solo para administradores.' }, 400);
    Object.assign(S.settings, a.p); J(r, S.settings);
  });
  await page.route('**/rest/v1/rpc/get_league_snapshot', r => J(r, JSON.parse(SNAP)));
  await page.route('**/rest/v1/rpc/list_seasons', r => J(r, [{ slug: '2026-s2', name: 'Temporada 2026 · segundo semestre', kind: 'masculina', matches: 100 }]));
  await page.route('**/rest/v1/rpc/get_my_profile', r => J(r, { label: 'Francisco', category: 'masculina', playsMixed: false, defaultKind: 'masculina', isAdmin: S.admin }));
  await page.route('**/rest/v1/rpc/get_my_round', r => J(r, JSON.parse(JSON.stringify(ROUND))));
  await page.route('**/rest/v1/rpc/list_my_records', r => J(r, []));
  await page.route('**/rest/v1/rpc/push_my_records', r => J(r, 0));
  await page.route('**/rest/v1/rpc/list_club_links', r => J(r, []));
  await page.route('**/rest/v1/rpc/get_pair_availability', r => J(r, []));
  await page.route('**/rest/v1/rpc/update_fixture', r => {
    const a = JSON.parse(r.request().postData()); S.updates.push(a);
    J(r, { id: a.p_id, scheduled_at: a.patch.scheduledAt || null, status: 'pendiente', sets: null });
  });
  await page.route('**/rest/v1/rpc/admin_list', r => S.admin ? J(r, S.admins) : J(r, { message: 'Solo para administradores.' }, 400));
  await page.route('**/rest/v1/rpc/admin_add', r => {
    const a = JSON.parse(r.request().postData());
    if (a.p_email === 'nadie@example.com') return J(r, { message: 'No hay ninguna cuenta con ese correo. Primero tiene que entrar una vez en la app.' }, 400);
    S.admins.push({ userId: 'u2', email: a.p_email, name: 'Albert', me: false }); J(r, S.admins);
  });
  await page.route('**/rest/v1/rpc/admin_remove', r => {
    const a = JSON.parse(r.request().postData());
    if (S.admins.length <= 1) return J(r, { message: 'No se puede quitar al último administrador: el club se quedaría sin ninguno.' }, 400);
    S.admins = S.admins.filter(x => x.userId !== a.p_user); J(r, S.admins);
  });
  await page.route('**/rest/v1/rpc/club_week_americanas', r => J(r, []));
  await page.route('**/rest/v1/rpc/club_week_matches', r => { S.weekCalls.push(JSON.parse(r.request().postData())); J(r, S.week); });
  await page.route('**/rest/v1/rpc/set_court', r => {
    const a = JSON.parse(r.request().postData()); S.courts.push(a);
    if (S.failCourt) return J(r, { message: 'sin red' }, 503);
    J(r, { ok: true, court: a.p_court });
  });
  await page.addInitScript(() => localStorage.setItem('padel-scouting.session.v1', JSON.stringify({
    access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: 'test@example.com' } })));
  await page.addInitScript(n => { window.__PADEL_NOW__ = n; }, '2026-12-16T10:00:00Z');
  return S;
}

(async () => {
  const browser = await chromium.launch({ executablePath: require('./chrome-path') });
  const errors = [];
  const open = async (o, view) => {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Madrid' });
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    const S = await mockApp(p, o || {});
    await p.goto(BASE); await p.waitForTimeout(1800);
    await p.evaluate(v => { document.getElementById('modal-root').innerHTML = ''; document.body.classList.remove('has-modal'); window.PadelApp.go(v); }, view);
    await p.waitForTimeout(1200);
    return { p, S };
  };

  /* ---------- lógica pura ---------- */
  {
    const { p } = await open({}, 'inicio');
    const r = await p.evaluate(() => {
      const P = window.PadelClubAdmin._pure;
      const l = [{ court: 3, at: '2026-12-15T18:00:00Z' }, { court: 3, at: '2026-12-15T19:14:00Z' }, { court: 3, at: '2026-12-15T19:15:00Z' }, { court: 4, at: '2026-12-15T18:00:00Z' }];
      return { c: P.conflicts(l), c90: P.conflicts(l, 90), mon: P.mondayOf(new Date(2026, 11, 20)).getDate(), t: P.weekTitle(new Date(2026, 11, 28)) };
    });
    check('Choque: misma pista a menos de 75 min', !!r.c[0] && !!r.c[1] && r.c[0].length === 1, JSON.stringify(r.c));
    check('Sin choque: justo 75 min después', !(r.c[2]) || r.c[2].every(x => x.at !== '2026-12-15T18:00:00Z'));
    check('Sin choque: otra pista a la misma hora', !r.c[3]);
    check('Con partidos de 90 min (ajuste del club), 75 min después sí choca', !!r.c90[2] && r.c90[2].length === 2, JSON.stringify(r.c90[2]));
    check('La semana empieza en lunes', r.mon === 14, r.mon);
    check('Semana entre dos meses', r.t === 'Del 28 de diciembre al 3 de enero', r.t);
    await p.close();
  }

  /* ---------- administradores ---------- */
  {
    const { p, S } = await open({}, 'config');
    await p.waitForTimeout(500);
    check('Configuración: tarjeta «Panel del club» para el admin', await p.locator('#cfg-panel').count() === 1 && await p.locator('#cfg-admins').count() === 0);
    await p.click('#cfg-panel [data-goto="clubpanel"]'); await p.waitForTimeout(900);
    check('La tarjeta abre el Panel del club', await p.evaluate(() => window.PadelApp.state.view) === 'clubpanel');
    const t = await p.textContent('#cfg-admins').catch(() => '');
    check('Panel: bloque «Administradores»', t.includes('Administradores') && t.includes('fran@example.com'), t.slice(0, 80));
    check('Con un solo admin no se puede quitar', t.includes('Único: no se puede quitar') && await p.locator('[data-adm="del"]').count() === 0);
    await p.fill('#adm-email', 'nadie@example.com');
    await p.click('[data-adm="add"]'); await p.waitForTimeout(400);
    check('Correo sin cuenta: lo dice', (await p.textContent('#cfg-admins')).includes('No hay ninguna cuenta'));
    await p.fill('#adm-email', 'albert@example.com');
    await p.click('[data-adm="add"]'); await p.waitForTimeout(400);
    const t2 = await p.textContent('#cfg-admins');
    check('Añadir por correo', t2.includes('Albert') && t2.includes('ya es administrador'), t2.slice(0, 160));
    await p.click('[data-adm="del"][data-id="u2"]'); await p.waitForTimeout(200);
    check('Quitar pide confirmación', (await p.textContent('#cfg-admins')).includes('¿Seguro? Quitar'));
    await p.click('[data-adm="del"][data-id="u2"]'); await p.waitForTimeout(400);
    check('Quitar tras confirmar', S.admins.length === 1 && (await p.textContent('#cfg-admins')).includes('Administrador quitado'));
    await p.close();
  }
  {
    const { p } = await open({ admin: false }, 'config');
    check('Quien no es admin no ve el panel en Configuración', await p.locator('#cfg-panel').count() === 0 && await p.locator('#cfg-admins').count() === 0);
    await p.click('#menu-btn'); await p.waitForTimeout(300);
    check('Ni «Pistas de la semana» ni el panel en el menú', await p.locator('[data-drawer-go="pistas"]').count() === 0 &&
      await p.locator('[data-drawer-go="clubpanel"]').count() === 0);
    await p.evaluate(() => window.PadelApp.go('clubpanel')); await p.waitForTimeout(400);
    check('Si entra al panel, no ve nada', (await p.textContent('#view')).includes('solo para administradores') && await p.locator('#cfg-club').count() === 0);
    await p.evaluate(() => window.PadelApp.go('pistas')); await p.waitForTimeout(400);
    check('Y si entra a la pantalla, no ve nada', (await p.textContent('#view')).includes('solo para administradores'));
    await p.close();
  }

  /* ---------- ajustes del club ---------- */
  {
    const { p, S } = await open({}, 'clubpanel');
    if (process.env.SHOT2) await p.screenshot({ path: process.env.SHOT2, fullPage: true });
    const t = await p.textContent('#view');
    check('Panel: ajustes con los valores de partida', t.includes('Ajustes del club') && t.includes('10 pistas') &&
      await p.$eval('#cs-courts', i => i.value) === '10' && await p.$eval('#cs-min', i => i.value) === '75' &&
      await p.$eval('#cs-hour', i => i.value) === '20');
    check('Un hueco de nombre por pista', await p.locator('[data-cs-name]').count() === 10);
    check('Panel: acceso a «Pistas de la semana»', await p.locator('[data-cp-go="pistas"]').count() === 1);
    await p.fill('#cs-courts', '12'); await p.dispatchEvent('#cs-courts', 'change'); await p.waitForTimeout(200);
    check('Al subir el número, salen más huecos', await p.locator('[data-cs-name]').count() === 12);
    await p.fill('[data-cs-name="0"]', 'Central');
    await p.fill('#cs-min', '90');
    await p.selectOption('#cs-hour', '21');
    S.failSettings = true;
    await p.click('[data-cs="save"]'); await p.waitForTimeout(500);
    check('Sin red: no se da por guardado y no se pierde lo escrito', (await p.textContent('#cfg-club')).includes('No se ha guardado') &&
      await p.$eval('[data-cs-name="0"]', i => i.value) === 'Central' && await p.$eval('#cs-min', i => i.value) === '90');
    S.failSettings = false;
    await p.click('[data-cs="save"]'); await p.waitForTimeout(500);
    const last = S.saved[S.saved.length - 1];
    check('Guardar manda los ajustes', last.courts === 12 && last.court_names.length === 1 && last.court_names[0] === 'Central' &&
      last.match_minutes === 90 && last.reminder_hour === 21, JSON.stringify(last));
    check('Guardado: lo dice', (await p.textContent('#cfg-club')).includes('Guardado'));
    check('La app se queda con los ajustes nuevos', await p.evaluate(() => window.PadelAjustes.courtLabel(1)) === 'Pista Central' &&
      await p.evaluate(() => JSON.parse(localStorage.getItem('padel-scouting.ajustes.v1')).match_minutes) === 90);
    await p.click('[data-cs="reset"]'); await p.waitForTimeout(150);
    check('Volver a los de partida pide confirmación', (await p.textContent('#cfg-club')).includes('¿Seguro?') && S.saved.length === 2);
    await p.click('[data-cs="reset"]'); await p.waitForTimeout(500);
    const rs = S.saved[S.saved.length - 1];
    check('Volver a los de partida', rs.courts === 10 && rs.court_names.length === 0 && rs.match_minutes === 75 && rs.reminder_hour === 20, JSON.stringify(rs));
    await p.close();
  }
  {
    const { p } = await open({ settings: { courts: 12, court_names: ['Central'], match_minutes: 90 } }, 'pistas');
    await p.waitForTimeout(500);
    const n = await p.$$eval('select[data-pt-i="0"] option', o => o.map(x => x.textContent));
    check('Pistas: el desplegable sigue los ajustes (12 pistas y sus nombres)', n.length === 13 && n[1] === 'Pista Central' && n[12] === 'Pista 12', n.join(','));
    check('Pistas: dice lo que dura un partido según el ajuste', (await p.textContent('#view')).includes('ocupa la pista 90 minutos'));
    await p.close();
  }
  {
    const { p } = await open({ settings: { court_names: ['', '', '', 'Cristal'] } }, 'estemes');
    check('Mis partidos del mes: la pista con su nombre', (await p.textContent('#view')).includes('Pista Cristal'));
    await p.close();
  }

  /* ---------- pistas de la semana ---------- */
  {
    const { p, S } = await open({}, 'inicio');
    await p.click('#menu-btn'); await p.waitForTimeout(300);
    check('Menú: «Pistas de la semana» para el admin', await p.locator('[data-drawer-go="pistas"]').count() === 1);
    await p.click('[data-drawer-go="pistas"]'); await p.waitForTimeout(800);
    const t = await p.textContent('#view');
    check('Título de la semana', t.includes('Del 14 al 20 de diciembre'), t.slice(0, 120));
    check('Pide la semana de lunes a domingo', S.weekCalls[0] && S.weekCalls[0].p_from === '2026-12-14' && S.weekCalls[0].p_to === '2026-12-20', JSON.stringify(S.weekCalls));
    check('Agrupa por día', t.includes('Martes 15') && t.includes('Jueves 17') && t.includes('Sábado 19'));
    check('Cada partido una vez, con las dos parejas', t.includes('Pérez / Gil') && t.includes('Ruiz / Sanz') && await p.locator('.pt-row').count() === 4);
    check('Fechas distintas: avisa', t.includes('la otra pareja tiene apuntado Vie 18 · 20:30'));
    check('Rival sin identificar: sin desplegable', t.includes('no se puede poner pista') && await p.locator('select[data-pt-i]').count() === 3);
    check('Cuenta lo que falta', t.includes('Faltan 2 partidos por asignar'));
    const tall = await p.$eval('select[data-pt-i="0"]', s => s.getBoundingClientRect().height);
    check('Desplegable cómodo para el dedo (≥ 44 px)', tall >= 44, tall);

    await p.selectOption('select[data-pt-i="0"]', '3'); await p.waitForTimeout(500);
    check('Asignar pista: llama a la base', S.courts.length === 1 && S.courts[0].p_court === 3 && S.courts[0].p_lo === 10 && S.courts[0].p_hi === 20, JSON.stringify(S.courts));
    const t2 = await p.textContent('#view');
    check('Choque en la misma pista a menos de 75 min: lo avisa', t2.includes('Choca en la pista 3') && await p.locator('.pt-row.is-clash').count() === 2);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, fullPage: true });
    await p.selectOption('select[data-pt-i="0"]', '5'); await p.waitForTimeout(500);
    check('Al cambiar de pista, el choque desaparece', await p.locator('.pt-row.is-clash').count() === 0);
    await p.selectOption('select[data-pt-i="0"]', ''); await p.waitForTimeout(500);
    check('Quitar pista: manda «sin pista»', S.courts[S.courts.length - 1].p_court === null);

    S.failCourt = true;
    await p.selectOption('select[data-pt-i="2"]', '7'); await p.waitForTimeout(600);
    const val = await p.$eval('select[data-pt-i="2"]', s => s.value);
    check('Sin red: no se da por guardado (vuelve a «Sin pista»)', val === '', val);

    await p.click('[data-pt-week="1"]'); await p.waitForTimeout(500);
    check('Semana siguiente', (await p.textContent('#view')).includes('Del 21 al 27 de diciembre') && S.weekCalls.some(w => w.p_from === '2026-12-21'));
    await p.close();
  }

  /* ---------- la pista para los jugadores ---------- */
  {
    const { p, S } = await open({}, 'pizarra');
    const row = await p.$eval('.pz-row:nth-child(1)', e => e.textContent.replace(/\s+/g, ' ').trim());
    check('Pizarra: la pista sale en su columna', /4$/.test(row), row);
    await p.click('.pz-row:nth-child(1) .pz-hit'); await p.waitForTimeout(300);
    const m = await p.textContent('#modal-root');
    check('Pizarra: la ventana dice la pista y avisa antes de cambiar la fecha', m.includes('pista 4') && m.includes('se libera'), m.slice(0, 200));
    await p.fill('#pz-when', '2026-12-20T20:30');
    await p.click('[data-pzm="save"]'); await p.waitForTimeout(500);
    const row2 = await p.$eval('.pz-row:nth-child(1)', e => e.textContent.replace(/\s+/g, ' ').trim());
    check('Pizarra: al cambiar la fecha, la pista se quita', !/4$/.test(row2) && S.updates.length === 1, row2);
    await p.evaluate(() => window.PadelApp.go('estemes')); await p.waitForTimeout(900);
    await p.close();
  }
  {
    const { p } = await open({}, 'estemes');
    const t = await p.textContent('#view');
    check('Mis partidos del mes: la pista junto a la fecha', t.includes('Pista 4'));
    check('Mis partidos del mes: avisa de que se libera si cambiáis la fecha', t.includes('Si cambiáis la fecha, se libera'));
    await p.close();
  }

  check('Sin errores de JavaScript', errors.length === 0, errors.join(' | '));
  await browser.close();
  ok.forEach(x => console.log('  ok  ' + x));
  bad.forEach(x => console.log('FALLA ' + x));
  console.log('\n' + ok.length + ' ok / ' + bad.length + ' fallos');
  process.exit(bad.length ? 1 : 0);
})();
