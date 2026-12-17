/* Fechas y horarios (la pizarra): junta masculino y mixto, ordena por fecha, «¿?» sin fecha,
   ✓ y resultado si se jugó, crece con más de 6, guarda la fecha, fallo de red sin borrar,
   menú, portada y enlace desde «Mis partidos del mes». */
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://127.0.0.1:8111';
const SNAP = fs.readFileSync(__dirname + '/fixtures/league-snapshot.json', 'utf8');
const ok = [], bad = [];
const check = (n, c, e) => (c ? ok : bad).push(n + (e ? ' → ' + e : ''));
const J = (r, o, st) => r.fulfill({ status: st || 200, contentType: 'application/json', body: JSON.stringify(o) });

const FX = (id, rival, when, status, sets) => ({ id, rivalTeamId: null, rivalLabel: rival, scheduledAt: when || null,
  status: status || 'pendiente', sets: sets || null });
const MASC = (extra) => ({ id: 40, label: 'Diciembre', monthStart: '2026-12-01', leagueMonth: null, group: 7, myTeamId: 81,
  status: 'en_curso', source: 'manual', fixtures: [
    FX(401, 'Pérez / Gil', '2026-12-19T19:30:00Z'),
    FX(402, 'Ruiz / Sanz', null),
    FX(403, 'Mora / Vela', '2026-12-04T17:00:00Z', 'jugado', [[6, 3], [6, 4]])
  ].concat(extra || []) });
const MIXTO = { id: 50, label: 'Diciembre', monthStart: '2026-12-01', leagueMonth: null, group: 3, myTeamId: 91,
  status: 'en_curso', source: 'manual', fixtures: [
    FX(501, 'Ana / Leo', '2026-12-10T18:00:00Z'),
    FX(502, 'Eva / Hugo', '2026-12-02T20:30:00Z', 'jugado', [[3, 6], [4, 6]])
  ] };

async function mockApp(page, o) {
  const S = { masc: o.masc || MASC(), mixto: o.mixto === undefined ? MIXTO : o.mixto, updates: [], slugs: [], failRound: false, failUpdate: false };
  await page.route('**/rest/v1/rpc/get_league_snapshot', r => J(r, JSON.parse(SNAP)));
  await page.route('**/rest/v1/rpc/list_seasons', r => J(r, [
    { slug: '2026-s2', name: 'Temporada 2026 · segundo semestre', kind: 'masculina', matches: 100 },
    { slug: '2026-s1', name: 'Temporada 2026 · primer semestre', kind: 'masculina', matches: 561 },
    { slug: 'mixto-2026-s2', name: 'Mixto 2026 · segundo semestre', kind: 'mixta', matches: 50 }]));
  await page.route('**/rest/v1/rpc/get_my_profile', r => J(r, { label: 'Francisco', category: 'masculina', playsMixed: true, defaultKind: 'masculina' }));
  await page.route('**/rest/v1/rpc/get_my_round', r => {
    if (S.failRound) return J(r, { message: 'sin red' }, 503);
    const a = JSON.parse(r.request().postData()); S.slugs.push(a.season_slug);
    J(r, /^mixto/.test(a.season_slug) ? S.mixto : S.masc);
  });
  await page.route('**/rest/v1/rpc/update_fixture', r => {
    const a = JSON.parse(r.request().postData()); S.updates.push(a);
    if (S.failUpdate) return J(r, { message: 'sin red' }, 503);
    J(r, { id: a.p_id, scheduled_at: a.patch.scheduledAt || null, status: 'pendiente', sets: null, record_id: null, confirmed: false });
  });
  await page.route('**/rest/v1/rpc/list_my_records', r => J(r, []));
  await page.route('**/rest/v1/rpc/push_my_records', r => J(r, 0));
  await page.route('**/rest/v1/rpc/get_pair_availability', r => J(r, [
    { player_id: 1, name: 'Francisco Márquez', is_me: true, has_account: true, status: 'pendiente', scope: 'general', days: {} },
    { player_id: 2, name: 'Marta Ruiz', is_me: false, has_account: true, status: 'pendiente', scope: 'general', days: {} }]));
  await page.addInitScript(() => localStorage.setItem('padel-scouting.session.v1', JSON.stringify({
    access_token: 't', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { email: 'test@example.com' } })));
  await page.addInitScript(n => { window.__PADEL_NOW__ = n; }, '2026-12-08T10:00:00Z');
  return S;
}

(async () => {
  const browser = await chromium.launch({ executablePath: require('./chrome-path') });
  const errors = [];
  const open = async (o, vp) => {
    const p = await browser.newPage({ viewport: vp || { width: 390, height: 844 }, timezoneId: 'Europe/Madrid' });
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    const S = await mockApp(p, o || {});
    await p.goto(BASE); await p.waitForTimeout(1800);
    await p.evaluate(() => { document.getElementById('modal-root').innerHTML = ''; document.body.classList.remove('has-modal'); window.PadelApp.go('pizarra'); });
    await p.waitForTimeout(1200);
    return { p, S };
  };
  const rows = p => p.$$eval('.pz-row', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));

  /* ---------- la pizarra ---------- */
  {
    const { p, S } = await open();
    const r = await rows(p);
    check('Título con el mes', (await p.textContent('.pz-title')).trim() === 'Mis partidos · Diciembre', await p.textContent('.pz-title'));
    check('Junta masculino y mixto (5 partidos) y rellena hasta 8 filas', r.length === 8 && r.filter(Boolean).length === 5, JSON.stringify(r));
    check('Orden por fecha: primero el 2 (mixto jugado)', /^Mié 2/.test(r[0]), r[0]);
    check('Jugado: ✓ y el resultado', r[0].includes('✓') && r[0].includes('3-6 4-6') && r[1].includes('✓') && r[1].includes('6-3 6-4'), r[0] + ' | ' + r[1]);
    check('Con fecha: día y hora en hora de aquí', r[2].includes('Jue 10') && r[2].includes('19:00') && r[2].includes('Mixto'), r[2]);
    check('Sin fecha: al final con «¿?»', r[4].includes('¿?') && r[4].includes('Ruiz / Sanz'), r[4]);
    check('Filas vacías al final', r[5] === '' && r[7] === '');
    check('Aviso de lo que falta por fijar', (await p.textContent('.pz-note')).includes('te falta 1 por fijar'));
    check('Pide la ronda de cada competición, de su temporada más reciente', S.slugs.includes('2026-s2') && S.slugs.includes('mixto-2026-s2') && !S.slugs.includes('2026-s1'), JSON.stringify(S.slugs));
    check('El título cabe entero', await p.$eval('.pz-title', e => e.scrollWidth <= e.clientWidth + 1));
    check('Debajo, «Nuestros horarios»', (await p.textContent('#pz-horarios')).includes('Nuestros horarios'));
    check('Elegir de qué pareja ver horarios (Masculino / Mixto)', await p.locator('[data-pz-kind]').count() === 2);
    const hit = await p.$eval('.pz-hit', b => { const r = b.getBoundingClientRect(); return r.height; });
    check('Cada fila se puede tocar con el dedo (≥ 30 px)', hit >= 30, hit);
    const fs_ = await p.$eval('.pz-hit', b => parseFloat(getComputedStyle(b).fontSize));
    check('Letra de 13 px o más', fs_ >= 13, fs_);

    /* poner fecha al de sin fecha */
    await p.click('.pz-row:nth-child(5) .pz-hit');
    await p.waitForTimeout(300);
    check('Tocar una fila abre su ventana', (await p.textContent('#modal-root')).includes('Contra Ruiz / Sanz'));
    await p.fill('#pz-when', '2026-12-22T20:30');
    await p.click('[data-pzm="save"]');
    await p.waitForTimeout(500);
    check('Guarda la fecha en la base', S.updates.length === 1 && S.updates[0].p_id === 402 && /^2026-12-22T19:30/.test(S.updates[0].patch.scheduledAt),
      JSON.stringify(S.updates));
    const r2 = await rows(p);
    check('Con fecha ya no sale «¿?» y se recoloca', !r2.join('|').includes('¿?') && r2[4].includes('Mar 22') && r2[4].includes('20:30'), JSON.stringify(r2));
    check('La ventana se cierra al guardar', (await p.textContent('#modal-root')).trim() === '');

    /* fallo al guardar: no se da por guardado */
    S.failUpdate = true;
    await p.click('.pz-row:nth-child(3) .pz-hit');
    await p.fill('#pz-when', '2026-12-11T20:30');
    await p.click('[data-pzm="save"]');
    await p.waitForTimeout(500);
    const t = await p.textContent('#modal-root');
    check('Sin red al guardar: lo dice y no cierra', t.includes('No se ha guardado'), t.slice(0, 120));
    check('Sin red al guardar: la pizarra no cambia', (await rows(p))[2].includes('Jue 10'));
    await p.click('[data-pzm="close"]');

    /* fila jugada */
    await p.click('.pz-row:nth-child(1) .pz-hit');
    await p.waitForTimeout(300);
    check('Jugado: la ventana enseña el resultado', (await p.textContent('#modal-root')).includes('Perdido · 3-6 4-6'));
    await p.click('[data-pzm="close"]');

    await p.screenshot({ path: process.env.SHOT || '/tmp/pizarra.png', fullPage: true });
    await p.close();
  }

  /* ---------- crece con más de 6 ---------- */
  {
    const extra = [FX(404, 'A / B', '2026-12-23T18:00:00Z'), FX(405, 'C / D', '2026-12-24T18:00:00Z'),
      FX(406, 'E / F', '2026-12-26T18:00:00Z'), FX(407, 'G / H', '2026-12-27T18:00:00Z')];
    const { p } = await open({ masc: MASC(extra) });
    const r = await rows(p);
    check('Con 9 partidos la pizarra crece a 9 filas', r.length === 9 && r.every(Boolean), r.length);
    await p.close();
  }

  /* ---------- sin red: no se inventa una pizarra vacía ---------- */
  {
    const { p, S } = await open();
    S.failRound = true;
    await p.evaluate(() => window.PadelPizarra.load(true));
    await p.waitForTimeout(600);
    const txt = await p.textContent('#view');
    check('Sin red: lo dice', txt.includes('No se pudo actualizar la pizarra'));
    check('Sin red: se queda la última copia', (await rows(p)).filter(Boolean).length === 5);
    await p.close();
  }

  /* ---------- menú, portada y «Mis partidos del mes» ---------- */
  {
    const { p } = await open();
    check('En el menú: «Fechas y horarios»', await p.locator('[data-drawer-go="pizarra"]').count() === 1);
    await p.evaluate(() => window.PadelApp.go('inicio'));
    await p.waitForTimeout(1200);
    const easel = await p.textContent('.court [data-zone="pizarra"]').catch(() => '');
    check('Portada: la pizarra está en el jardín de la pista, con el próximo partido', easel.includes('FECHAS Y') && /JUE 10/.test(easel), easel);
    check('Portada: con la foto, la tarjeta de la izquierda no sale', !(await p.locator('#pzCard').isVisible().catch(() => false)));
    await p.click('.court [data-zone="pizarra"] .zone-hit', { force: true });
    await p.waitForTimeout(1500);
    check('Tocar la pizarra del jardín lleva a «Fechas y horarios»', await p.evaluate(() => window.PadelApp.state.view) === 'pizarra');
    await p.evaluate(() => window.PadelApp.go('estemes'));
    await p.waitForTimeout(900);
    check('«Mis partidos del mes» ya no tiene los horarios', await p.locator('#em-av').count() === 0);
    const link = p.locator('[data-em-pz]');
    check('«Mis partidos del mes» enlaza a «Fechas y horarios»', await link.count() === 1);
    if (await link.count()) { await link.click(); await p.waitForTimeout(500); }
    check('El enlace lleva a la pizarra', await p.evaluate(() => window.PadelApp.state.view) === 'pizarra');
    await p.close();
  }

  /* ---------- en ancho: nombres largos ---------- */
  {
    const { p } = await open({}, { width: 1200, height: 900 });
    await p.screenshot({ path: (process.env.SHOT || '/tmp/pizarra.png').replace('.png', '-ancho.png') });
    const vis = await p.$eval('.pz-row:nth-child(3) .pz-l', e => getComputedStyle(e).display !== 'none');
    check('En pantalla ancha pone «Mixto» / «Masculino» entero', vis);
    await p.close();
  }

  check('Sin errores de JavaScript', errors.length === 0, errors.join(' | '));
  await browser.close();
  ok.forEach(x => console.log('  ok  ' + x));
  bad.forEach(x => console.log('FALLA ' + x));
  console.log('\n' + ok.length + ' ok / ' + bad.length + ' fallos');
  process.exit(bad.length ? 1 : 0);
})();
