// La hoja completa (guardar, deshacer, escribir al costado, voucher, caja, Telegram, PDF y Excel): node cobros/pruebas/probar_hoja.js
const { crear } = require('./simulador.js'), assert = require('assert');
process.env.TZ = 'America/Lima';
const S = crear(), g = S.g, A = '20000000001', K = (d, e = A) => `${e}|01|${d.replace('-', '|')}`; let n = 0; const t = (x, f) => { f(); n++; console.log('✔ ' + x); };
S.props.CO_IA_CLAVE = 'x'; S.props.TZ = 1;
const fac = d => { const R = g.CO_estado_(); return R.F[K(d)] || R.F[K(d, '20000000002')]; }, dep = m => g.CO_estado_().D.deps.find(d => d.m === m).k, H = x => S.ss.getSheetByName(x), copia = () => JSON.stringify(['_Apl', '_Avi', '_Rgl'].map(x => g.CO_leerT_(x).sort((a, b) => a.id < b.id ? -1 : 1)));
t('actualizar: solo lo que corresponde', () => {
  const r = g.CO_actualizar_('prueba'); assert.equal(JSON.stringify(r.avisos), '[]'); assert.equal(r.facs, 9); assert.equal(r.deps, 7);
  assert.equal(fac('F001-236').sal, 10384); assert.equal(fac('F002-19').sal, 800); assert.equal(g.CO_estado_().D.deps.find(d => d.m === 5000).no, 'Entre cuentas propias'); assert(!S.ss.getSheetByName('Hoja 1'));
});
t('escribir al costado en la hoja (onEdit)', () => {
  const h = H('💰 Lista de cobros'), fila = m => h.v.findIndex(f => f && f[6] === m) + 1; S.props.CO_PINTADO = 0;
  const poner = (m, v) => { const f = fila(m); h.getRange(f, 9).setValue(v); g.onEdit({ range: h.getRange(f, 9), value: v || undefined }); return h.v[f - 1]; };
  let f = poner(5300, 'F001-234, 235'); assert.equal(f[7], 'COMERCIAL ANDINA S.A.C.'); assert.equal(f[8], 'F001-234, F001-235'); assert.equal(f[9], 'Aplicado'); assert.equal(fac('F001-234').st, 'ok');
  f = poner(5300, 'F001-999'); assert.equal(f[8], 'F001-234, F001-235'); assert.match(S.ss.tostadas.at(-1), /No encuentro/);
  f = poner(5300, ''); assert.equal(f[8], ''); assert.equal(fac('F001-234').sal, 2100);
  f = poner(3000, 'a cuenta rosita'); assert.equal(f[8], 'A cuenta'); f = poner(3000, 'no'); assert.equal(f[9], 'No es cobro'); poner(3000, '');
  S.props.CO_PINTADO = Date.now(); poner(5300, 'F001-234'); assert.equal(fac('F001-234').sal, 2100); assert.match(S.ss.tostadas.at(-1), /otra vez/); S.props.CO_PINTADO = 0;
});
t('deshacer deja todo como estaba, varias veces', () => {
  const a = copia(); g.CO_aplicar_(dep(2500), { texto: 'F001-229' }, 'yo'); const b = copia(); assert.equal(g.CO_leerT_('_Rgl').length, 1); g.CO_aplicar_(dep(2500), { texto: 'F001-239' }, 'yo'); assert.equal(g.CO_leerT_('_Apl').filter(x => !x.k).length, 1);
  g.CO_deshacer_('yo'); assert.equal(copia(), b); g.CO_deshacer_('yo'); assert.equal(copia(), a);
});
t('voucher leído por IA, imagen a Drive y confirmación al aplicar', () => {
  S.L.ia = { monto: '5,300.00', moneda: 'PEN', fecha: '2026-11-12', banco: 'BANCO DE CREDITO DEL PERU', operacion: '4512', paga: 'COMERCIAL ANDINA SAC', recibe: 'EMPRESA ALFA PRUEBA', facturas: [] };
  const v = g.CO_leerVoucher_('x', 'image/jpeg'); assert.equal(v.c, '20111111111'); assert.equal(v.e, A); assert.equal(JSON.stringify(v.docs), '["F001-234","F001-235"]'); assert.equal(v.b, 'BCP');
  const r = g.CO_registrar_({ t: 'voucher', e: v.e, c: v.c, m: v.m, mo: v.mo, f: v.f, b: v.b, op: v.op, fs: v.fs, arch: { b64: 'eA==', mime: 'image/jpeg', nombre: 'a.jpg' } }, 'yo'); assert(r.ok, r.error); assert.match(S.L.drive[0], /^11 Noviembre\/2026-11-12/);
  assert(g.CO_registrar_({ t: 'voucher', c: v.c, m: v.m, f: v.f, op: '004512', e: v.e }, 'yo').repetido); assert.equal(fac('F001-234').st, 'avisada'); const R = g.CO_estado_(); assert(R.sug[dep(5300)].seguro); assert.equal(R.D.avisos[0].st, 'banco');
});
t('aplicar las seguras', () => { const r = g.CO_aplicarSeguras_('', 'yo'); assert(r.n >= 2, r.msg); assert.equal(fac('F001-236').st, 'ok'); assert.equal(g.CO_estado_().D.avisos[0].st, 'ok'); });
t('efectivo: cuenta una sola vez aunque lo depositen', () => {
  const r = g.CO_registrar_({ t: 'caja', c: '20333333333', m: 640, f: '2026-11-20', fs: [K('F001-238')] }, 'yo'); assert.equal(r.n, 1, r.error); assert.equal(fac('F001-238').st, 'ok');
  const s = g.CO_estado_().sug[dep(640)]; assert(s.caja); g.CO_aplicar_(dep(640), { sug: 1 }, 'yo'); assert.equal(g.CO_mDeposito_(g.CO_estado_(), g.CO_estado_().P[dep(640)]).st, 'no'); assert.equal(fac('F001-238').pag, 640);
  const id = g.CO_leerT_('_Avi').find(a => a.t === 'caja').id; g.CO_borrarAviso_(id, 'yo'); assert.equal(fac('F001-238').sal, 640); assert(!g.CO_estado_().porDep[dep(640)]); g.CO_deshacer_('yo'); assert.equal(fac('F001-238').sal, 0);
});
t('ya cobradas antes', () => { const l = g.CO_facturasAntes_(g.CO_estado_(), '2026-11-01', ''); assert.equal(l.length, 1); g.CO_darPorCobradas_(l.map(f => f.k), '2026-11-01', 'yo'); assert.equal(fac('F001-229').sal, 0); g.CO_deshacer_('yo'); assert.equal(fac('F001-229').sal, 4000); });
t('volver a actualizar no pierde nada; un depósito releído se vuelve a unir', () => {
  const a = fac('F001-234').sal; S.F.ban.h[0].v[1][9] = '99994512'; g.CO_actualizar_('x'); assert.equal(fac('F001-234').sal, a); assert(!Object.values(g.CO_estado_().P).some(d => d.perdido));
  const g0 = S.F.ban; S.F.ban = null; const r = g.CO_actualizar_('x'); assert.equal(r.avisos.length, 1); assert.equal(r.deps, 7); S.F.ban = g0; g.CO_actualizar_('x');
});
t('reportes: los tres dicen lo mismo; PDF y Excel', () => {
  const R = g.CO_estado_(), T = g.CO_rTotales_(R, ''), P = g.CO_rPorFactura_(R, { mon: '' }), sum = (m) => R.D.facs.filter(f => f.mo === m).reduce((s, f) => s + f.sal, 0);
  assert(Math.abs(T.PEN.pc - sum('PEN')) < .01); const C = g.CO_rPorCliente_(R, {}); assert(Math.abs(C.filter(c => c.mo === 'PEN').reduce((s, c) => s + c.sal, 0) - sum('PEN')) < .01); assert(Math.abs(g.CO_rPorEmpresa_(R, {}).filter(x => x.mo === 'PEN').reduce((s, x) => s + x.t[2], 0) - sum('PEN')) < .01);
  P.cl.forEach(c => c.facs.forEach(f => { const u = f.movs.length ? f.movs.at(-1).v : f.ini; assert(Math.abs(u[f.mo][2] - f.tot[f.mo][2]) < .02, f.doc); }));
  ['fac', 'cli', 'emp'].forEach(t => { const q = { t, c: '', e: '', ver: '', mon: '', res: false }; g.CO_pdf_(R, q); assert(!/undefined|NaN|<b>'/.test(S.L.pdf.at(-1))); assert(!S.L.pdf.at(-1).includes('ROSITA <b>')); g.CO_excel_(R, q); });
});
t('Telegram', () => {
  const tg = o => JSON.parse(g.doPost({ postData: { contents: JSON.stringify({ accion: 'cobros', sobre: JSON.stringify({ chat: '7', quien: 'Ana', ...o }) }) } }).t);
  const bien = r => { assert(r.ok, JSON.stringify(r)); assert(!/undefined|NaN/.test(JSON.stringify(r)), JSON.stringify(r)); return r; };
  let r = bien(tg({ txt: 'cobros' })); assert.match(r.html, /Por cobrar/); r = bien(tg({ txt: 'depósitos' })); assert(r.espera); for (let i = 0; i < 9 && !/S\/ 3,000.00/.test(r.html); i++) r = bien(tg({ a: r.b.flat().find(b => b.t === 'Ver otro').a }));
  r = bien(tg({ txt: 'F001-999' })); assert.match(r.html, /No encuentro/); r = bien(tg({ txt: 'F001-229=1000' })); assert.match(r.html, /F001-229: S\/ 1,000.00, falta S\/ 3,000.00/); assert.equal(fac('F001-229').sal, 3000);
  assert(tg({ txt: 'buenos días, cómo está' }).paso); r = bien(tg({ txt: 'cuenta andina' })); assert.match(r.html, /COMERCIAL ANDINA/); r = bien(tg({ a: r.b[0][0].a })); assert.match(r.html, /Facturas/); r = bien(tg({ a: { x: 'cta', c: '20333333333', t: 'fac', ver: '' } })); assert(!r.html.includes('ROSITA <b>'));
  r = bien(tg({ txt: 'avisó rosita 640' })); assert.match(r.html, /ROSITA/); r = bien(tg({ txt: 'monto 650.50' })); assert.match(r.html, /650.50/); r = bien(tg({ a: { x: 'fg' } })); assert.match(r.html, /Guardado/);
  S.L.ia = { monto: 900, moneda: 'PEN', fecha: '2026-12-01', banco: 'BCP', operacion: '9127', paga: 'JUAN X', recibe: '', facturas: ['F001-239'] }; r = bien(tg({ a: { x: 'foto', arch: 'z' } })); assert.match(r.html, /F001-239/); r = bien(tg({ a: { x: 'fg' } })); assert.equal(fac('F001-239').st, 'avisada');
  for (const x of ['deben', 'avisos', 'des', 'menu']) bien(tg({ a: { x } })); r = bien(tg({ a: { x: 'pdf', c: '20111111111', t: 'cli' } })); assert(r.arch.b64); r = bien(tg({ a: { x: 'des2', id: 'viejo' } })); assert.match(r.html, /otra cosa/);
});
t('puertas cerradas sin llave', () => {
  assert.match(g.doGet({ parameter: {} }).t, /Pida un enlace/); assert.match(g.doGet({ parameter: { k: 'a'.repeat(64) } }).t, /venció/); assert.throws(() => g.CO_wDatos('nada'), /venció/); assert.throws(() => g.CO_wHacer('', 'deshacer'), /venció/);
  assert.match(g.doPost({ postData: { contents: '{"accion":"tarea","tarea":"estado","clave":"x"}' } }).t, /incorrecta/); const e = g.CO_tarea_('estado'); assert(Object.values(e).every(v => typeof v !== 'string'));
});
t('el primer uso prepara la hoja y deja la dirección para el bot', () => { g.CO_DEPLOYMENT_ID_ = 'ABC'; S.ss.md = []; g.CO_preparar_(); g.CO_preparar_(); assert.equal(S.ss.md.length, 1); assert.equal(S.ss.md[0].v, 'ABC'); });
t('actualizar desde una fecha', () => { assert(!g.CO_tarea_('actualizar', '1/11').ok); const r = g.CO_tarea_('actualizar', '2026-11-20'); assert(r.ok); assert.equal(g.CO_cfg_().depositosDesde, '2026-11-20'); assert(g.CO_leerT_('_Dep').every(d => d.k === '#INFO' || d.f >= '2026-11-20')); g.CO_tarea_('actualizar', '2026-01-01'); });
t('diagnóstico: solo cantidades', () => { const d = g.CO_tarea_('diagnostico'); assert(d.ok && d.clientes === 4); assert(!/ANDINA|ROSITA|PEREZ|2\d{10}/.test(JSON.stringify(d))); });
console.log(n + ' pruebas bien');
