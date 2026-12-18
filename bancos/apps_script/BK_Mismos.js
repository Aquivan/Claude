/**
 * 🏦 Bancos · Grupo — BK_Mismos.js: el MISMO estado de cuenta en dos (o más) archivos.
 *
 * Pasa cuando se sube dos veces el mismo PDF, o el mismo mes en PDF y en Excel/CSV de la banca por internet.
 *   · Se reconoce: misma empresa, mismo banco, misma moneda, misma cuenta (solo dígitos: «191-1234567-0-12» = «1911234567012»)
 *     y casi los mismos movimientos (fecha, cargo y abono; el 90 % o más de los dos lados). Así un mes suelto y un
 *     trimestre que lo incluye NO son «el mismo»: esos los cuida la marca de repetidos de cada movimiento.
 *   · De cada grupo queda UNO como principal: el que ✅ cuadra; si empatan, el leído con texto (no OCR), luego el PDF
 *     (documento oficial del banco), luego el de más movimientos, luego el nombre sin «(1)» / «copia» y por último el que se subió primero.
 *   · Los demás se marcan en _Arch (columna «mismo»): no se suman en ningún lado (sus movimientos quedan como repetidos)
 *     y en 📂 Archivos salen «📑 Repetido».
 *   · En Drive (solo con 📂 Ordenar, que muestra la lista y pregunta antes): si es del MISMO formato (otra copia) va a la
 *     papelera; si es de OTRO formato (PDF y Excel) se guarda en la subcarpeta «📑 Otros formatos» junto al principal.
 *     «↩️ Deshacer el último ordenar» los saca de la papelera y los regresa a donde estaban.
 * Se apaga en ⚙️ Config → mismos = NO (entonces nada se marca ni se mueve).
 */
var BK_MIS_ = { CARPETA: '📑 Otros formatos', PARECIDO: 0.9 };

/** Formato del archivo por su extensión: pdf · excel · texto · web · zip. */
function BK_formatoDe_(nombre) {
  var e = (String(nombre || '').match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
  if (e === 'pdf') return 'pdf';
  if (/^(xlsx|xlsm|xls|csv)$/.test(e)) return 'excel';
  if (/^(htm|html)$/.test(e)) return 'web';
  return e || 'otro';
}

/**
 * Motor (sin hoja ni Drive, se puede probar solo). Sin empresa reconocida también se compara (empresa vacía con empresa vacía). A = renglones de _Arch, M = movimientos ({arch, fecha, cargo, abono}).
 * Devuelve {idSecundario: {id: idPrincipal, tipo: 'copia' | 'formato', nombre: nombre del principal}}.
 */
function BK_mismosMotor_(A, M) {
  var filasPorId = {};
  A.forEach(function (a) { filasPorId[a.id] = (filasPorId[a.id] || 0) + 1; });
  var F = {};
  A.forEach(function (a) {
    // solo archivos de UN estado de cuenta (un PDF con varios meses se cuida movimiento por movimiento) y bien leídos
    if (filasPorId[a.id] !== 1 || a.estado === 'error' || a.estado === 'otro_doc') return;   // sin empresa reconocida también (siguen en 📥 Entrada)
    F[a.id] = { a: a, cta: BK_normCuenta_(a.cuenta), mov: {}, n: 0 };
  });
  M.forEach(function (m) {
    var f = F[m.arch];
    if (!f) return;
    var fe = m.fecha instanceof Date ? Utilities.formatDate(m.fecha, BK_.ZONA, 'yyyy-MM-dd') : String(m.fecha || '');
    var k = fe + '|' + (Math.round((Number(m.cargo) || 0) * 100)) + '|' + (Math.round((Number(m.abono) || 0) * 100));
    f.mov[k] = (f.mov[k] || 0) + 1; f.n++;
  });
  var grupos = {};
  Object.keys(F).forEach(function (id) {
    var a = F[id].a, g = [a.empresa_ruc, a.banco, a.moneda || ''].join('|');
    (grupos[g] = grupos[g] || []).push(id);
  });
  var jefe = {};
  var raiz = function (x) { while (jefe[x] && jefe[x] !== x) x = jefe[x]; return x; };
  var iguales = function (x, y) {
    var X = F[x], Y = F[y];
    if (X.cta && Y.cta && X.cta !== Y.cta) return false;
    var mismasFechas = String(X.a.desde) !== '' && String(X.a.desde) === String(Y.a.desde) && String(X.a.hasta) === String(Y.a.hasta);
    if (!X.cta || !Y.cta) { if (!mismasFechas) return false; }   // sin número de cuenta: además deben ser las mismas fechas
    if (!X.n && !Y.n) return mismasFechas && Math.abs((Number(X.a.sf) || 0) - (Number(Y.a.sf) || 0)) < 0.01;   // sin movimientos: mismo saldo
    if (!X.n || !Y.n) return false;
    var comun = 0;
    Object.keys(X.mov).forEach(function (k) { if (Y.mov[k]) comun += Math.min(X.mov[k], Y.mov[k]); });
    return comun >= BK_MIS_.PARECIDO * Math.max(X.n, Y.n);
  };
  Object.keys(grupos).forEach(function (g) {
    var ids = grupos[g];
    for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) {
      if (raiz(ids[i]) === raiz(ids[j])) continue;
      if (iguales(ids[i], ids[j])) { jefe[ids[i]] = jefe[ids[i]] || ids[i]; jefe[ids[j]] = jefe[ids[j]] || ids[j]; jefe[raiz(ids[j])] = raiz(ids[i]); }
    }
  });
  var clusters = {};
  Object.keys(jefe).forEach(function (id) { (clusters[raiz(id)] = clusters[raiz(id)] || []).push(id); });
  var puntos = function (id) {
    var a = F[id].a;
    var copia = /\(\d+\)|\bcopia\b|\bcopy\b|\bcopy of\b|- copia/i.test(String(a.nombre)) ? 0 : 1;   // «x (1).pdf», «Copia de x»: se prefiere el original
    return [{ cuadra: 3, sin_saldo: 1 }[a.estado] || 0, /ocr|ia/i.test(String(a.metodo)) ? 0 : 1, BK_formatoDe_(a.nombre) === 'pdf' ? 1 : 0, F[id].n, copia];
  };
  var out = {};
  Object.keys(clusters).forEach(function (r) {
    var ids = clusters[r].sort(function (x, y) {
      var px = puntos(x), py = puntos(y);
      for (var k = 0; k < px.length; k++) if (px[k] !== py[k]) return py[k] - px[k];
      var lx = String(F[x].a.leido), ly = String(F[y].a.leido);
      return lx < ly ? -1 : lx > ly ? 1 : (x < y ? -1 : 1);
    });
    var p = ids[0], fp = BK_formatoDe_(F[p].a.nombre);
    ids.slice(1).forEach(function (s) {
      out[s] = { id: p, tipo: BK_formatoDe_(F[s].a.nombre) === fp ? 'copia' : 'formato', nombre: String(F[p].a.nombre) };
    });
  });
  return out;
}

/** ¿Está encendido? (⚙️ Config → mismos; vacío = SI) */
function BK_mismosSi_() {
  var v = BK_cfg_().mismos;
  return v === undefined || v === '' || BK_si_(v);
}

/** Guarda la marca «mismo» en _Arch («copia:ID» / «formato:ID»). Lo llama BK_marcarDup_ con lo que ya leyó. */
function BK_mismosGuardar_(sec) {
  var h = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), n = h.getLastRow() - 1;
  if (n < 1) return;
  var iId = BK_ACOLS_.indexOf('id'), iM = BK_ACOLS_.indexOf('mismo');
  var ids = h.getRange(2, iId + 1, n, 1).getValues();
  h.getRange(2, iM + 1, n, 1).setNumberFormat('@').setValues(ids.map(function (r) { var s = sec[r[0]]; return [s ? s.tipo + ':' + s.id : '']; }));
}

/**
 * Qué hacer en Drive con los repetidos: [{id, nombre, accion: 'papelera' | 'mover', destino: [ruta] | null, carpeta: idCarpeta, igualA}].
 * 'mover' = a «📑 Otros formatos» junto al principal (si el principal sigue en 📥 Entrada: Empresa / Año / Banco / 📑 Otros formatos).
 */
function BK_mismosPlan_() {
  if (!BK_mismosSi_()) return [];
  var A = BK_arch_(), por = {}, out = [];
  A.forEach(function (a) { por[a.id] = a; });
  A.forEach(function (a) {
    var m = String(a.mismo || '').match(/^(copia|formato):(.+)$/);
    if (!m) return;
    var p = por[m[2]];
    if (!p) return;
    var f;
    try { f = DriveApp.getFileById(a.id); if (f.isTrashed()) return; } catch (e) { return; }
    var x = { id: a.id, nombre: a.nombre, igualA: p.nombre, accion: m[1] === 'copia' ? 'papelera' : 'mover', destino: null, carpeta: '' };
    if (x.accion === 'mover') {
      try {
        var padreP = DriveApp.getFileById(p.id).getParents().next();
        if (padreP.getName() === BK_.ENTRADA && p.empresa_ruc) {
          var emp = BK_empresaPorRuc_(p.empresa_ruc);
          x.destino = [emp ? emp.nombre : p.empresa_ruc, String(p.periodo || '').slice(0, 4) || String(new Date().getFullYear()), BK_nombreBanco_(p.banco), BK_MIS_.CARPETA];
        } else { x.carpeta = padreP.getId(); x.destino = null; }
        var padreS = f.getParents().next();
        if (padreS.getName() === BK_MIS_.CARPETA) return;   // ya está guardado en «📑 Otros formatos»
      } catch (e2) { return; }
    }
    out.push(x);
  });
  return out;
}
