// Google Sheets de mentira para probar 💰 Cobros completo sin tocar nada real. Todos los datos son inventados.
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const DIR = path.join(__dirname, '../apps_script');
class Rango {
  constructor(h, r, c, n = 1, m = 1) { Object.assign(this, { h, r, c, n, m }); if (r < 1 || c < 1 || n < 1 || m < 1) throw new Error(`rango inválido ${h.n} ${r},${c},${n},${m}`); if (r + n - 1 > h.mr || c + m - 1 > h.mc) throw new Error(`fuera de la hoja ${h.n}: ${r}+${n} > ${h.mr} o ${c}+${m} > ${h.mc}`); }
  getValues() { return Array.from({ length: this.n }, (_, i) => Array.from({ length: this.m }, (_, j) => (this.h.v[this.r - 1 + i] || [])[this.c - 1 + j] ?? '')); }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) { if (v.length !== this.n || v.some(f => f.length !== this.m)) throw new Error(`setValues ${this.h.n}: ${v.length}x${(v[0] || []).length} en ${this.n}x${this.m}`); v.forEach((f, i) => f.forEach((x, j) => { if (x === undefined || (typeof x === 'number' && isNaN(x)) || (typeof x === 'string' && x.length > 50000)) throw new Error('valor malo en ' + this.h.n + ' ' + (this.r + i) + ',' + (this.c + j)); (this.h.v[this.r - 1 + i] = this.h.v[this.r - 1 + i] || [])[this.c - 1 + j] = x === null ? '' : x; })); return this; }
  setValue(x) { return this.setValues([[x]]); }
  clearContent() { return this.setValues(Array.from({ length: this.n }, () => Array(this.m).fill(''))); }
  getRow() { return this.r; } getColumn() { return this.c; } getNumRows() { return this.n; } getNumColumns() { return this.m; } getSheet() { return this.h; }
  setNumberFormats(f) { if (f.length !== this.n || f[0].length !== this.m) throw new Error('formatos'); return this; }
  setFontColors(f) { if (f.length !== this.n || f[0].length !== this.m) throw new Error('colores'); return this; }
  setDataValidations(f) { if (f.length !== this.n || f[0].length !== this.m) throw new Error('validaciones'); return this; }
  createFilter() { if (this.h.f) throw new Error('ya hay filtro'); this.h.f = { remove: () => { this.h.f = null; } }; return this.h.f; }
}
['setNumberFormat', 'setFontWeight', 'setBackground', 'setFontColor', 'setFontSize', 'setWrap', 'setVerticalAlignment', 'clearDataValidations', 'setDataValidation', 'merge', 'clearNote'].forEach(k => { Rango.prototype[k] = function () { return this; }; });
Rango.prototype.setNote = function (t) { this.h.nota = t; return this; };
class Hoja {
  constructor(n) { this.n = n; this.v = []; this.mr = 1000; this.mc = 26; }
  getName() { return this.n; } getMaxRows() { return this.mr; } getMaxColumns() { return this.mc; }
  getLastRow() { for (let i = this.v.length; i > 0; i--) if ((this.v[i - 1] || []).some(x => x !== '' && x != null)) return i; return 0; }
  getLastColumn() { return this.v.reduce((m, f) => { let k = (f || []).length; while (k && (f[k - 1] === '' || f[k - 1] == null)) k--; return Math.max(m, k); }, 0); }
  getRange(a, c, n, m) { if (typeof a === 'string') { const x = a.match(/^([A-Z])(\d+)$/); return new Rango(this, +x[2], x[1].charCodeAt(0) - 64); } return new Rango(this, a, c, n, m); }
  getRangeList() { return { setFontWeight() { return this; }, setBackground() { return this; } }; }
  insertRowsAfter(i, n) { if (!(n > 0)) throw new Error('insertar ' + n); this.v.splice(i, 0, ...Array.from({ length: Math.max(0, Math.min(n, this.v.length - i)) }, () => [])); this.mr += n; } insertRowAfter(i) { this.v.splice(i, 0, []); this.mr++; }
  insertColumnsAfter(i, n) { this.mc += n; } deleteRows(i, n) { this.v.splice(i - 1, n); this.mr -= n; }
  clear() { this.v = []; return this; } clearContents() { this.v = []; return this; } getFilter() { return this.f || null; } hideSheet() {} setName() {} 
}
['setColumnWidth', 'setRowHeight', 'setFrozenRows', 'hideColumns', 'setHiddenGridlines'].forEach(k => { Hoja.prototype[k] = function () {}; });
class Libro {
  constructor(id, hojas) { this.id = id; this.h = hojas; this.md = []; this.tostadas = []; }
  getSheetByName(n) { return this.h.find(x => x.n === n) || null; } insertSheet(n) { if (this.getSheetByName(n)) throw new Error('ya existe ' + n); const h = new Hoja(n); this.h.push(h); return h; }
  getSheets() { return this.h; } deleteSheet(h) { this.h = this.h.filter(x => x !== h); } toast(t, a) { this.tostadas.push(a + ': ' + t); } getId() { return this.id; } setActiveSheet() {}
  addDeveloperMetadata(k, v) { this.md.push({ k, v }); } createDeveloperMetadataFinder() { let k; const f = { withKey: x => (k = x, f), find: () => this.md.filter(m => m.k === k).map(m => ({ getValue: () => m.v, setValue: v => { m.v = v; } })) }; return f; }
}
const tabla = (n, filas) => { const h = new Hoja(n); h.v = filas; h.mr = filas.length + 5; return h; };
const f = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
function datos() {
  const E = '20000000001', E2 = '20000000002', AN = '20111111111', SO = '20222222222', RO = '20333333333', SU = '20444444444', N = { [AN]: 'COMERCIAL ANDINA S.A.C.', [SO]: 'DISTRIBUIDORA EL SOLAR DORADO E.I.R.L.', [RO]: 'BODEGA ROSITA <b>', [SU]: 'TRANSPORTES LIMASUR S.A.C.' };
  const enc = ['Empresa', 'Tipo', 'RUC contraparte', 'Contraparte', 'Documento', 'Emisión', 'Vence', 'Moneda', 'Total', 'N/C', 'Retención', 'Detracción', 'Otros desc.', 'Pagado', 'Saldo', 'Estado', 'Días vencido', 'Último pago', 'Producto', '¿Retener? (IGV 3%)', 'Retención esperada S/', 'Registro SIRE', 'PDF', 'Clave', 'T.C.'];
  const d = (doc, c, a, b, t, o = {}) => { const e = o.e || E, r = Array(25).fill(''); [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12], r[18], r[23], r[24]] = [e, o.tipo || 'Por cobrar', c, N[c] || 'PROVEEDOR X', '01_' + doc, f(a), f(b), o.mo || 'PEN', t, o.nc || 0, 0, o.det || 0, 0, o.gl || 'Cajas de cartón x 500 und', `${e}|01|${doc.replace('-', '|')}`, o.tc || '']; return r; };
  const docs = [enc, d('F001-229', SU, '2026-10-20', '2026-11-04', 4000), d('F001-234', AN, '2026-11-05', '2026-11-20', 2100), d('F001-235', AN, '2026-11-08', '2026-11-23', 3200), d('F001-236', SO, '2026-11-10', '2026-12-10', 11800, { det: 1416 }), d('F001-238', RO, '2026-11-14', '2026-11-29', 640), d('F001-239', SU, '2026-11-15', '2026-11-30', 900), d('F001-241', AN, '2026-11-28', '2026-12-13', 1450),
    d('F002-18', SO, '2026-11-06', '2026-11-21', 1200, { mo: 'USD', tc: 3.75, e: E2 }), d('F002-19', AN, '2026-11-20', '2026-12-05', 850, { mo: 'USD', tc: 3.7, e: E2, nc: 50 }), d('F777-1', AN, '2026-11-20', '2026-12-05', 9, { tipo: 'Por pagar' }), d('F001-9', AN, '2025-11-20', '2025-12-05', 99)];
  const movs = [['Fecha', 'Empresa que paga', 'RUC beneficiario', 'Beneficiario', 'Documento', 'Modalidad', 'Monto aplicado', 'Moneda', 'N° operación', 'Banco', 'Monto del voucher', 'Origen', 'Nota', 'Fuente', 'Clave', 'ID pago'],
    [f('2026-11-19'), '', '', '', '', 'Detracción', 1416, 'PEN', '902114', '', '', '', '', '', `${E}|01|F001|236`, ''], [f('2026-11-19'), '', '', '', '', 'Pago', 999, 'PEN', '1', '', '', '', '', '', `${E}|01|F001|236`, ''], [f('2026-11-27'), '', '', '', '', 'N/C', 50, 'USD', 'FC02-7', '', '', '', '', '', `${E2}|01|F002|19`, '']];
  const cols = ['arch', 'empresa_ruc', 'empresa', 'banco', 'cuenta', 'moneda', 'fecha', 'fvalor', 'descripcion', 'operacion', 'cargo', 'abono', 'saldo', 'itf', 'tipo', 'ruc', 'pagina', 'avisos', 'periodo', 'dup', 'cruce'];
  const m = (a, b, cu, g, op, abono, o = {}) => ['x', o.e || E, 'X', b, cu, o.mo || 'PEN', f(a), '', g, op, o.cargo || '', abono, '', '', o.tipo || 'Transferencia', '', 1, '', '', o.dup || '', ''];
  const mov = [cols, m('2026-11-12', 'BCP', '191-0001111', 'TRAN COMERCIAL ANDINA SAC', '00004512', 5300), m('2026-11-18', 'BCP', '191-0001111', 'ABONO DISTRIB EL SOLAR DORADO', '771203', 10384), m('2026-11-21', 'BANBIF', '7000222', 'DEP EFECTIVO AGENTE', '330981', 640, { tipo: 'Depósito' }), m('2026-11-25', 'BCP', '191-0001111', 'TRANSF TERCERO JUAN PEREZ', '120457', 2500), m('2026-11-27', 'BBVA', '0011-333', 'DEP EFECTIVO', '558120', 3000, { tipo: 'Depósito' }),
    m('2026-11-20', 'BCP', '193-0009999', 'TRAN DISTRIB EL SOLAR DORADO', '664310', 700, { mo: 'USD', e: E2 }), m('2026-11-26', 'BBVA', '0011-333', 'TRASPASO', '9', 5000), m('2026-11-26', 'BCP', '191-0001111', 'TRASPASO', '9', '', { cargo: 5000 }), m('2026-11-26', 'BCP', '191-0001111', 'ITF', '', 1, { tipo: 'ITF' }), m('2026-11-19', 'NACION', '00-1', 'DETRACCION', '1', 1416), m('2026-11-12', 'BCP', '191-0001111', 'TRAN COMERCIAL ANDINA SAC', '4512', 5300, { dup: 1 }), m('2026-11-30', 'BCP', '191-0001111', 'COMISION', '', '', { cargo: 3, tipo: 'Comisión' })];
  return { cob: new Libro('cob', [tabla('📋 Documentos', docs), tabla('💳 Movimientos', movs)]), ban: new Libro('ban', [tabla('_Mov', mov)]) };
}
function crear(hoy = '2026-12-02') {
  const F = datos(), ss = new Libro('cobros', [new Hoja('Hoja 1')]), props = {}, cache = {}, L = { ia: null, pdf: [], drive: [], creados: [] };
  const blob = (b, mime, n) => ({ b: Buffer.isBuffer(b) ? b : Buffer.from(b), mime, n, getBytes() { return [...this.b]; }, getContentType() { return this.mime; }, getName() { return this.n; }, setName(x) { this.n = x; return this; }, getDataAsString() { return this.b.toString('utf8'); }, getAs(m) { L.pdf.push(this.b.toString('utf8')); return blob(this.b, m, this.n); } });
  const carpeta = n => ({ n, h: [], getId: () => 'carp' + n, isTrashed: () => false, getUrl: () => 'https://drive/' + n, getFoldersByName(x) { const l = this.h.filter(y => y.n === x); return { hasNext: () => l.length > 0, next: () => l.shift() }; }, createFolder(x) { const c = carpeta(x); this.h.push(c); return c; }, createFile(b) { L.drive.push(n + '/' + b.n); return { getUrl: () => 'https://drive/archivo' }; } });
  const raiz = carpeta('raiz'), it = l => ({ hasNext: () => l.length > 0, next: () => l.shift() });
  const DateHoy = class extends Date { constructor(...a) { if (a.length) super(...a); else super(hoy + 'T15:00:00Z'); } };
  DateHoy.now = () => Date.now(); Object.defineProperty(DateHoy, Symbol.hasInstance, { value: x => Object.prototype.toString.call(x) === '[object Date]' });
  const g = { console, JSON, Math, Date: DateHoy, EMPRESAS_PRIVADAS_: { empresas: [{ ruc: '20000000001', nombre: 'EMPRESA ALFA PRUEBA S.A.C.', corto: 'EMPRESA A' }, { ruc: '20000000002', nombre: 'EMPRESA BETA PRUEBA S.A.C.', corto: 'EMPRESA B' }] },
    EMP_abrirSobre_: s => JSON.parse(s),
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: id => { if (!F[id]) throw new Error('no existe ' + id); return F[id]; }, flush() {}, newDataValidation: () => { const o = { requireValueInList: () => o, setAllowInvalid: () => o, requireCheckbox: () => o, build: () => ({}) }; return o; }, create: () => { const l = new Libro('tmp', [new Hoja('x')]); L.creados.push(l); return l; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (L.lock) throw new Error('candado dentro de candado'); L.lock = 1; return true; }, releaseLock: () => { L.lock = 0; } }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }), getOAuthToken: () => 't' },
    DriveApp: { searchFiles: q => it([{ getName: () => /Bancos/.test(q) ? '🏦 Bancos · Grupo' : 'Cuentas por Cobrar y Pagar · Grupo', getId: () => /Bancos/.test(q) ? 'ban' : 'cob', getLastUpdated: () => 1 }]), getFolderById: () => raiz, createFolder: () => raiz, getFileById: () => ({ setTrashed() {}, getBlob: () => blob('foto', 'image/jpeg', 'foto.jpg') }) },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d, z, p) => { const x = new Date(d.getTime()), t = n => String(n).padStart(2, '0'); return p.replace('yyyy', x.getFullYear()).replace('MM', t(x.getMonth() + 1)).replace('dd', t(x.getDate())).replace('HH', t(x.getHours())).replace('mm', t(x.getMinutes())); }, base64Encode: b => Buffer.from(b).toString('base64'), base64Decode: s => Buffer.from(s, 'base64'), newBlob: blob, sleep() {}, computeDigest: (a, s) => [...crypto.createHash('sha256').update(s).digest()], DigestAlgorithm: {}, Charset: {} },
    UrlFetchApp: { fetch: u => /generativelanguage/.test(u) ? { getResponseCode: () => L.ia ? 200 : 503, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(L.ia) }] } }] }) } : { getResponseCode: () => 200, getBlob: () => blob('xlsx', 'application/xlsx', 'x') } },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return this; } }), MimeType: {} },
    HtmlService: { createTemplateFromFile: n => { const t = { evaluate: () => { const h = fs.readFileSync(path.join(DIR, n + '.html'), 'utf8').replace(/<\?!= MOTOR \?>/, () => t.MOTOR).replace(/<\?!= JSON\.stringify\(TK\) \?>/, () => JSON.stringify(t.TK)); const o = { h, setTitle: () => o, addMetaTag: () => o, setWidth: () => o, setHeight: () => o }; return o; } }; return t; } } };
  const cx = vm.createContext(g);
  fs.readdirSync(DIR).filter(x => /^CO_.*\.js$/.test(x)).forEach(x => vm.runInContext(fs.readFileSync(path.join(DIR, x), 'utf8'), cx, { filename: x }));
  return { g: cx, ss, props, cache, L, F };
}
module.exports = { crear };
