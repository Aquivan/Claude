/**
 * 📸 Copiar selección como imagen — igual en TODAS las hojas del grupo.
 * Se seleccionan filas o celdas (también sueltas, con Ctrl), se abre la ventana y queda una imagen
 * con los colores de la hoja, el encabezado y el total al pie, lista para pegar con Ctrl+V
 * (WhatsApp, correo, Word). La imagen se arma en el navegador: los datos no salen a ningún lado.
 * Opcional: se apaga y se vuelve a encender desde la misma ventana (propiedad CPI_APAGADO).
 * Solo lee la hoja: no cambia nada.
 * GENERADO por scripts/copiar_imagen.py desde scripts/copiar_imagen_plantilla.js: no editar aquí.
 */
var CPI_PROP_ = 'CPI_APAGADO';
var CPI_MAX_FILAS_ = 400;     // filas que entran en una imagen (lo demás se avisa)
var CPI_MAX_COLS_ = 40;

function CPI_encendido_() {
  try { return PropertiesService.getDocumentProperties().getProperty(CPI_PROP_) !== '1'; } catch (e) { return true; }
}

/** Menú: abre la ventana (si está apagado, pregunta si se enciende). */
function CPI_abrir() {
  var ui = SpreadsheetApp.getUi();
  if (!CPI_encendido_()) {
    if (ui.alert('📸 Copiar como imagen', 'Esta opción está apagada. ¿Encenderla?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    CPI_encender();
  }
  ui.showModelessDialog(HtmlService.createHtmlOutputFromFile('CPI_CopiarImagenVista').setWidth(1050).setHeight(660),
    '📸 Copiar selección como imagen');
}

function CPI_encender() {
  PropertiesService.getDocumentProperties().deleteProperty(CPI_PROP_);
  try { SpreadsheetApp.getActiveSpreadsheet().toast('📸 Copiar como imagen: encendido.', '📸', 5); } catch (e) {}
  return 'encendido';
}

function CPI_apagar() {
  PropertiesService.getDocumentProperties().setProperty(CPI_PROP_, '1');
  return 'apagado';
}

/** Lee la selección actual: valores como se ven, colores, negrita, alineación y ancho de columnas. */
function CPI_datos() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getActiveSheet();
  var rl = null;
  try { rl = sh.getActiveRangeList(); } catch (e) {}
  var rangos = rl ? rl.getRanges() : [sh.getActiveRange()];
  rangos = rangos.filter(function (r) { return r && r.getSheet().getSheetId() === sh.getSheetId(); });
  if (!rangos.length) throw new Error('Seleccione primero las filas o celdas que quiere copiar.');

  var ultF = Math.max(sh.getLastRow(), 1), ultC = Math.max(sh.getLastColumn(), 1);
  var filasSet = {}, colsSet = {};
  rangos.forEach(function (r) {
    var f0 = r.getRow(), f1 = Math.min(f0 + r.getNumRows() - 1, ultF);
    var c0 = r.getColumn(), c1 = Math.min(c0 + r.getNumColumns() - 1, ultC);
    for (var f = f0; f <= f1; f++) filasSet[f] = 1;
    for (var c = c0; c <= c1; c++) colsSet[c] = 1;
  });
  var numerico = function (a, b) { return a - b; };
  var filas = Object.keys(filasSet).map(Number).sort(numerico);
  var cols = Object.keys(colsSet).map(Number).sort(numerico);
  if (!filas.length || !cols.length) throw new Error('La selección está vacía.');

  // Fuera lo oculto (filtros o filas / columnas escondidas): la imagen muestra lo que se ve.
  var avisos = [];
  if (filas.length > 3000) { filas = filas.slice(0, 3000); }
  filas = filas.filter(function (f) {
    try { return !sh.isRowHiddenByFilter(f) && !sh.isRowHiddenByUser(f); } catch (e) { return true; }
  });
  cols = cols.filter(function (c) { try { return !sh.isColumnHiddenByUser(c); } catch (e) { return true; } });
  if (cols.length > CPI_MAX_COLS_) { avisos.push('Solo entran ' + CPI_MAX_COLS_ + ' columnas; se tomaron las primeras.'); cols = cols.slice(0, CPI_MAX_COLS_); }
  if (filas.length > CPI_MAX_FILAS_) { avisos.push('Seleccionó ' + filas.length + ' filas visibles; la imagen lleva las primeras ' + CPI_MAX_FILAS_ + '.'); filas = filas.slice(0, CPI_MAX_FILAS_); }
  if (!filas.length) throw new Error('Las filas seleccionadas están ocultas (filtro).');

  // Fila de encabezado: la última fila inmovilizada (o la 1 si no hay), si la selección empieza más abajo.
  var congeladas = sh.getFrozenRows(), filaEnc = congeladas > 0 ? congeladas : 1;
  var encSeparado = filas[0] > filaEnc;

  var cMin = cols[0], cMax = cols[cols.length - 1];
  var leer = function (f0, n) {
    var r = sh.getRange(f0, cMin, n, cMax - cMin + 1);
    var dv = r.getDisplayValues(), bg = r.getBackgrounds(), fc = r.getFontColors(), fw = r.getFontWeights(),
      fst = r.getFontStyles(), al = r.getHorizontalAlignments(), fs = r.getFontSizes(), ff = r.getFontFamilies(), vv = r.getValues();
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push(cols.map(function (c) {
        var j = c - cMin;
        return { v: dv[i][j], bg: bg[i][j], fc: fc[i][j], b: fw[i][j] === 'bold', it: fst[i][j] === 'italic', al: String(al[i][j] || ''), fs: fs[i][j], ff: ff[i][j], num: typeof vv[i][j] === 'number' || vv[i][j] instanceof Date };
      }));
    }
    return out;
  };

  // Se lee por tramos seguidos (pocas llamadas aunque haya filas sueltas).
  var celdas = [], i = 0;
  while (i < filas.length) {
    var j = i;
    while (j + 1 < filas.length && filas[j + 1] === filas[j] + 1) j++;
    var bloque = leer(filas[i], j - i + 1);
    for (var k = 0; k < bloque.length; k++) celdas.push({ fila: filas[i + k], enc: filas[i + k] <= congeladas, c: bloque[k] });
    i = j + 1;
  }
  var enc = null;
  if (encSeparado) { try { enc = leer(filaEnc, 1)[0]; } catch (e) {} }

  var letra = function (c) { var s = ''; while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = (c - m - 1) / 26; } return s; };
  return {
    hoja: sh.getName(),
    libro: ss.getName(),
    columnas: cols.map(function (c) { return { letra: letra(c), ancho: sh.getColumnWidth(c) }; }),
    encabezado: enc,
    filaEnc: filaEnc,
    filas: celdas,
    avisos: avisos
  };
}
