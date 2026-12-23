// La ventana en un navegador, unida al simulador: node cobros/pruebas/probar_ventana.js [carpeta para capturas]
process.env.TZ = 'America/Lima';
const { crear } = require('./simulador.js'), assert = require('assert'), { chromium } = require('playwright'), out = process.argv[2];
(async () => {
  const S = crear(), g = S.g, K = d => `20000000001|01|${d.replace('-', '|')}`, fac = d => g.CO_estado_().F[K(d)]; g.CO_actualizar_('prueba'); S.props.CO_IA_CLAVE = 'x';
  const tk = g.CO_llaveNueva_('Prueba'), html = g.CO_html_(tk, 'hoja').h, b = await chromium.launch(), er = [];
  const cx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }), p = await cx.newPage(); p.on('pageerror', e => er.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load|ERR_/.test(m.text()) && er.push(m.text())); p.on('dialog', d => d.accept());
  await p.exposeFunction('puente', (f, a) => { try { return { r: g[f](...a) }; } catch (e) { return { e: e.message }; } });
  await p.addInitScript(() => { const mk = (ok, no) => new Proxy({}, { get: (_, f) => f === 'withSuccessHandler' ? x => mk(x, no) : f === 'withFailureHandler' ? x => mk(ok, x) : (...a) => { puente(f, a).then(r => r.e ? no({ message: r.e }) : ok(r.r)); } }); window.google = { script: { run: mk() } }; });
  await p.route('**/*', r => r.request().url().startsWith('http://cobros') ? r.fulfill({ body: html, contentType: 'text/html' }) : r.abort()); await p.goto('http://cobros/'); await p.waitForSelector('#lis tr');
  const foto = async n => { if (out) await p.screenshot({ path: `${out}/${n}.png`, fullPage: true }); }, listo = () => p.waitForFunction(() => !document.body.classList.contains('ocup')), ancho = async n => { const x = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(x <= 0, `${n}: se sale ${x}px`); };
  await foto('lista');
  const caja = m => p.locator('#lis tr', { hasText: m }).locator('input');
  await caja('3,000.00').fill('F001-999'); await caja('3,000.00').press('Enter'); await listo(); assert.match(await p.textContent('#aviso'), /No encuentro/);
  await caja('3,000.00').fill('F001-229'); await caja('3,000.00').press('Enter'); await listo(); assert.equal(fac('F001-229').sal, 1000); await p.click('#und'); await listo(); assert.equal(fac('F001-229').sal, 4000);
  await p.click('#seg'); await listo(); assert.equal(fac('F001-234').sal, 0);
  await p.click('[data-v=emparejar]'); await p.locator('.dep', { hasText: '2,500.00' }).click(); await p.fill('#dcli', 'limasur'); await p.press('#dcli', 'Tab'); await p.locator('.fac', { hasText: 'F001-229' }).locator('input').check(); await foto('emparejar'); await p.click('#apl'); await listo(); assert.equal(fac('F001-229').sal, 1500, await p.textContent('#aviso'));
  await p.click('[data-v=registrar]'); S.L.ia = { monto: 900, moneda: 'PEN', fecha: '2026-12-01', banco: 'BCP', operacion: '9127', paga: 'JUAN PEREZ', recibe: 'EMPRESA ALFA PRUEBA', facturas: ['F001-239'] };
  await p.setInputFiles('#arch', [1, 2].map(i => ({ name: i + '.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }))); await p.waitForFunction(() => /1 de 2. Leído/.test(document.getElementById('cola').textContent)); assert.equal(await p.inputValue('#fmon'), '900.00'); assert(await p.locator('[data-r]:checked').count() === 1); await foto('registrar');
  await p.click('#f .go'); await listo(); assert.equal(fac('F001-239').st, 'avisada'); await p.waitForFunction(() => /2 de 2. Leído/.test(document.getElementById('cola').textContent)); assert.match(await p.textContent('#cola'), /repetido/); await p.click('#salta'); assert.equal(await p.inputValue('#fmon'), ''); assert.equal(await p.inputValue('#ffec'), '2026-12-02');
  await p.click('[data-m=caja]'); await p.fill('#fcli', 'rosita'); await p.press('#fcli', 'Tab'); await p.fill('#fmon', '640'); await p.locator('[data-r]').first().check(); await p.click('#f .go'); await listo(); assert.equal(fac('F001-238').sal, 0, await p.textContent('#aviso'));
  await p.click('[data-v=cliente]'); await foto('clientes'); await p.fill('#ccli', 'limasur'); await p.press('#ccli', 'Tab'); await foto('cliente'); await ancho('cliente');
  await p.click('[data-v=reportes]'); await p.selectOption('#rver', ''); const d = p.waitForEvent('download'); await p.click('#pdf'); assert.match((await d).suggestedFilename(), /\.pdf$/); await listo();
  for (const t of ['fac', 'cli', 'emp']) for (const w of [1920, 1366, 1024, 800, 390]) { await p.setViewportSize({ width: w, height: 900 }); await p.click(`[data-rm=${t}]`); await ancho(t + ' ' + w); if (w === 1366 || w === 390) await foto(`rep_${t}_${w}`); }
  for (const v of ['lista', 'emparejar', 'registrar', 'cliente']) { await p.click(`[data-v=${v}]`); await ancho(v + ' 390'); await foto('cel_' + v); }
  assert.deepEqual(er, []); await b.close(); console.log('✔ ventana: escribir, deshacer, seguras, emparejar, voucher con IA (2 fotos), efectivo, clientes, PDF y 5 anchos');
})().catch(e => { console.error(String(e.stack).slice(0, 900)); process.exit(1); });
