// Pruebas del motor de 💰 Cobros con datos inventados: node cobros/pruebas/probar_motor.js
const M = require('../apps_script/CO_Motor.js'), assert = require('assert');
const E = '20000000001', E2 = '20000000002', AN = '20111111111', SO = '20222222222', RO = '20333333333', SU = '20444444444';
const N = { [AN]: 'COMERCIAL ANDINA S.A.C.', [SO]: 'DISTRIBUIDORA EL SOLAR DORADO E.I.R.L.', [RO]: 'BODEGA ROSITA', [SU]: 'TRANSPORTES LIMASUR S.A.C.' };
const fac = (doc, c, f, v, t, o = {}) => ({ k: `${o.e || E}|01|${doc.replace('-', '|')}`, e: o.e || E, en: o.e ? 'EMPRESA B' : 'EMPRESA A', c, cn: N[c], doc, f, v, mo: 'PEN', t, nc: 0, ret: 0, det: 0, ot: 0, tc: 3.4, mv: [], ...o });
const dep = (k, f, b, g, m, op, o = {}) => ({ k, e: E, en: 'EMPRESA A', b, mo: 'PEN', f, m, op, g, r: '', ...o });
const datos = () => ({ hoy: '2026-12-02', apls: [], reglas: [], cobertura: { [E + '|BCP']: '2026-11-30' },
  facs: [fac('F001-229', SU, '2026-10-20', '2026-11-04', 4000), fac('F001-234', AN, '2026-11-05', '2026-11-20', 2100), fac('F001-235', AN, '2026-11-08', '2026-11-23', 3200),
    fac('F001-236', SO, '2026-11-10', '2026-12-10', 11800), fac('F001-238', RO, '2026-11-14', '2026-11-29', 640), fac('F001-239', SU, '2026-11-15', '2026-11-30', 900),
    fac('F001-241', AN, '2026-11-28', '2026-12-13', 1450), fac('F002-18', SO, '2026-11-06', '2026-11-21', 1200, { mo: 'USD' }), fac('F001-234', SU, '2026-11-01', '2026-11-20', 777, { e: E2 }), fac('F009-1', SU, '2026-11-01', '2026-11-20', 777, { e: E2 })],
  deps: [dep('d1', '2026-11-12', 'BCP', 'TRAN COMERCIAL ANDINA SAC', 5300, '00004512'), dep('d2', '2026-11-18', 'BCP', 'ABONO DISTRIB EL SOLAR DORADO', 10384, '771203'),
    dep('d3', '2026-11-21', 'BanBif', 'DEP EFECTIVO AGENTE', 640, '330981'), dep('d4', '2026-11-25', 'BCP', 'TRANSF TERCERO JUAN PEREZ', 2500, '120457'), dep('d5', '2026-11-27', 'BBVA', 'DEP EFECTIVO', 3000, '558120')],
  avisos: [{ id: 'a1', t: 'voucher', e: E, c: AN, m: 5300, mo: 'PEN', f: '2026-11-12', b: 'BCP', op: '4512', fs: [`${E}|01|F001|234`, `${E}|01|F001|235`] }, { id: 'a2', t: 'aviso', e: E, c: SU, m: 2500, mo: 'PEN', f: '2026-11-23', b: 'BCP', op: '', fs: [`${E}|01|F001|229`] },
    { id: 'a3', t: 'voucher', e: E, c: AN, m: 1450, mo: 'PEN', f: '2026-11-20', b: 'BCP', op: '8830', fs: [`${E}|01|F001|241`] }, { id: 'a4', t: 'aviso', e: E, c: AN, m: 99, mo: 'PEN', f: '2026-12-01', b: 'BCP', op: '', fs: [] }] });
const ok = {}; const t = (n, f) => { f(); ok[n] = 1; console.log('✔ ' + n); };
const D = datos(); const R = M.CO_mCalcular_(D); M.CO_mSugerir_(R); const F = d => R.F[`${E}|01|${d.replace('-', '|')}`];
const poner = (d, txt, o = {}) => { const l = M.CO_mLeer_(txt); return l.malo.length ? { error: 'malo ' + l.malo } : M.CO_mAplicar_(R, R.P[d], l.refs, { tc: l.tc, ...o }); };

t('leer lo escrito', () => {
  assert.deepEqual(M.CO_mLeer_('F001-234, 235').refs.map(x => x.doc), ['F001-234', 'F001-235']);
  assert.deepEqual(M.CO_mLeer_('01_F001-000234=1,500.00 y f001 235 ; E001-7').refs.map(x => [x.doc, x.monto]), [['F001-234', 1500], ['F001-235', null], ['E001-7', null]]);
  const x = M.CO_mLeer_('F002-18=100 tc 3.75'); assert.equal(x.tc, 3.75); assert.equal(x.refs[0].monto, 100);
  assert.deepEqual(M.CO_mLeer_('0001-55').refs[0].doc, '1-55'); assert.equal(M.CO_mLeer_('234').malo.length, 1); assert.equal(M.CO_mLeer_('hola').malo.length, 1);
  assert.deepEqual(M.CO_mLeer_('F001-234,F001-235').refs.length, 2); assert.deepEqual(M.CO_mLeer_('F001-234=100, 235').refs.map(x => x.doc), ['F001-234', 'F001-235']); assert.equal(M.CO_mLeer_('F001-234=1,500,000.50').refs[0].monto, 1500000.5);
});
t('operación con ceros', () => { assert(M.CO_mismaOp_('00004512', '4512')); assert(!M.CO_mismaOp_('12', '12')); assert(!M.CO_mismaOp_('4512', '4513')); });
t('sugerencias', () => {
  assert.equal(R.sug.d1.txt, 'F001-234, F001-235'); assert(R.sug.d1.seguro);
  assert.equal(R.sug.d2.c, SO); assert.equal(R.sug.d2.txt, 'F001-236=10384.00'); assert(R.sug.d2.seguro);
  assert.equal(R.sug.d3.txt, 'F001-238'); assert(!R.sug.d3.seguro);
  assert.equal(R.sug.d4.c, SU); assert.equal(R.sug.d4.txt, 'F001-229=2500.00'); assert(!R.sug.d4.seguro); assert(!R.sug.d5);
});
t('avisos', () => { const a = Object.fromEntries(D.avisos.map(x => [x.id, x.st])); assert.deepEqual(a, { a1: 'banco', a2: 'banco', a3: 'no', a4: 'espera' }); assert.equal(F('F001-241').st, 'avisada'); });
t('aplicar y errores', () => {
  let r = poner('d1', 'F001-234, 235'); assert.deepEqual(r.filas.map(x => x.m), [2100, 3200]); assert.equal(r.sobra, 0);
  r = poner('d5', 'F001-229=2000'); assert.deepEqual(r.filas.map(x => [x.k ? 1 : 0, x.m]), [[1, 2000], [0, 1000]]);
  assert.match(poner('d5', 'F001-999').error, /No encuentro/); assert.match(poner('d5', 'F001-238, F001-239').error, /clientes distintos/); assert.match(poner('d5', 'F009-1').error, /EMPRESA B/);
  assert.match(poner('d3', 'F001-238=700').error, /solo debe/); assert.match(poner('d5', 'F002-18').error, /tipo de cambio/); assert.match(poner('d5', 'F001-238, 238').error, /dos veces/); assert.match(poner('d3', 'F001-234, 235').error || '', /ya se terminó/);
  assert.match(poner('d5', '').error, /cliente/); assert.equal(poner('d5', '', { c: RO }).filas[0].m, 3000);
  r = poner('d5', 'F002-18 tc 3.75'); assert.equal(r.filas[0].m, 800); assert.equal(r.filas[0].md, 3000); assert.equal(r.sobra, 0);
});
t('guardar, estados, cambiar y texto', () => {
  let i = 0; const g = r => r.filas.forEach(x => D.apls.push({ id: 'x' + ++i, ...x }));
  g(poner('d1', 'F001-234, 235')); g(M.CO_mAplicar_(R, R.P.d2, R.sug.d2.l.map(x => ({ k: x.k, monto: x.monto })), {})); g(poner('d4', 'F001-229'));
  const R2 = M.CO_mCalcular_(D); M.CO_mSugerir_(R2); const G = d => R2.F[`${E}|01|${d.replace('-', '|')}`];
  assert.equal(G('F001-234').st, 'ok'); assert.equal(G('F001-236').et, 'Falta la detracción'); assert.equal(G('F001-236').sal, 1416); assert.equal(G('F001-229').sal, 1500); assert.match(G('F001-229').et, /Pago parcial, vencida 28 días/);
  assert.equal(M.CO_mDeposito_(R2, R2.P.d1).txt, 'F001-234, F001-235'); assert.equal(M.CO_mDeposito_(R2, R2.P.d4).txt, 'F001-229=2500.00'); assert.equal(D.avisos[0].st, 'ok');
  assert.match(M.CO_mAplicar_(R2, R2.P.d5, [{ doc: 'F001-234' }], {}).error, /ya está cobrada/);
  assert(!M.CO_mAplicar_(R2, R2.P.d1, [{ doc: 'F001-234' }], {}).error);   // corregir su propio depósito
  D.deps = D.deps.filter(x => x.k !== 'd1'); const R3 = M.CO_mCalcular_(D); assert(R3.P.d1.perdido); assert.equal(R3.F[`${E}|01|F001|234`].st, 'ok');
});
t('aprende quién deposita y no sugiere dos veces', () => {
  const X = datos(); X.avisos = []; X.reglas = [{ p: M.CO_mPatron_('TRANSF TERCERO JUAN PEREZ 998'), c: SU }]; X.deps.push(dep('d6', '2026-11-26', 'BCP', 'TRANSF TERCERO JUAN PEREZ', 900, '1'), dep('d7', '2026-11-28', 'BanBif', 'DEP EFECTIVO AGENTE', 640, '77'));
  const Q = M.CO_mCalcular_(X); M.CO_mSugerir_(Q); assert.equal(Q.sug.d4.c, SU); assert.equal(Q.sug.d6.txt, 'F001-239'); assert(Q.sug.d6.seguro); assert(Q.sug.d3); assert(!Q.sug.d7);
  assert.equal(M.CO_mPatron_('DEP EFECTIVO AGENTE 0034'), '');
});
t('la oficina o el canal del banco no es un cliente', () => {
  ['EFECTIVO00123456789012 VEN SUC HUACHO', 'EFECTIVO00123456789012 VEN', 'DE OTRA CUENTA', 'INGRESO EN EFECTIVO O/P VEN 0011', 'Apertura Contrato 123456', 'ENTR.EFEC. 1234567', 'TRAN.CTAS.TERC.BM', 'P.P.: 00012345678901234567 VEN 0011', 'BCR-BANCO INTERAMERI', 'BCO.INTEABONO PROVEEDO VEN SUC LIMA'].forEach(g => assert.equal(M.CO_mPatron_(g), '', g));
  assert.equal(M.CO_mPatron_('*12345678901ESTABLO PRUEBITA BIN 0011'), 'ESTABLO PRUEBITA');
  const X = datos(); X.avisos = []; const a = dep('v1', '2026-11-26', 'BCP', 'JUAN PEREZ', 10, '1'), b = dep('v2', '2026-11-27', 'BCP', 'JUAN PEREZ', 900, '2'); X.deps.push(a, b); X.reglas = [{ p: 'JUAN PEREZ', c: SU }];
  let Q = M.CO_mCalcular_(X); M.CO_mSugerir_(Q); assert.equal(Q.sug.v2.c, SU); const otro = X.facs.find(f => f.c !== SU).c;
  X.apls.push({ id: 'p', d: 'd4', k: '', c: SU, m: 1, md: 1 }, { id: 'q', d: 'v1', k: '', c: otro, m: 10, md: 10 }); Q = M.CO_mCalcular_(X); M.CO_mSugerir_(Q); assert(!(Q.sug.v2 && Q.sug.v2.seguro));   // pagó por dos clientes: ya no se adivina
  assert.equal(M.CO_mQuien_({ r: '20999999999', g: 'X' }), 'RUC 20999999999');
});
t('muchos datos, rápido', () => {
  const X = datos(); let s = 7; const z = n => (s = (s * 16807) % 2147483647) % n;
  for (let i = 0; i < 4000; i++) { const c = String(20500000000 + z(300)); X.facs.push(fac('F100-' + (i + 1), c, '2026-0' + (1 + z(9)) + '-1' + z(9), '2026-11-01', 100 + z(900000) / 100, { cn: 'CLIENTE' + 'ABCDEFGHIJ'[z(10)] + 'QRSTUVWXYZ'[+c.slice(-1)] + 'KLMNOP'[+c.slice(-2, -1) % 6] + ' SAC' })); }
  for (let i = 0; i < 2000; i++) X.deps.push(dep('z' + i, '2026-1' + z(2) + '-1' + z(9), 'BCP', 'TRAN ' + X.facs[10 + z(4000)].cn, 100 + z(2000000) / 100, '9' + i));
  const a = Date.now(); const Q = M.CO_mCalcular_(X); M.CO_mSugerir_(Q); const ms = Date.now() - a; console.log('   4 010 facturas y 2 005 depósitos en ' + ms + ' ms'); assert(ms < 8000);
});
console.log(Object.keys(ok).length + ' pruebas bien');
