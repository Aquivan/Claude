/**
 * 🏦 Bancos · Grupo — 🔓 PDF que quedan SIN contraseña (⚙️ Config → desbloquear).
 *
 * Cuando el robot abre un PDF con contraseña (la de ⚙️ Config o el RUC de la empresa), lo vuelve a guardar en el MISMO
 * archivo de Drive ya sin contraseña: mismo nombre, misma carpeta, mismos enlaces. Antes marca en Drive la versión con
 * contraseña para que se guarde para siempre; aquí se anota cuál era, en la pestaña oculta «_Claves».
 * Deshacer (menú 🏦 Bancos → 🔐 Volver a poner la contraseña): devuelve a cada archivo su versión con contraseña y
 * apaga «desbloquear» para que no se los vuelva a quitar.
 */
var BK_KCOLS_ = ['cuando', 'id', 'rev', 'nombre', 'deshecho'];

/** El robot dejó un PDF sin contraseña: se anota para poder deshacer y queda en 🩺 Registro. */
function BK_desbloqGuardar_(id, rev, nombre) {
  try {
    var h = BK_hojaDatos_('_Claves', BK_KCOLS_);
    h.appendRow([BK_ahora_(), id, rev, nombre || id, '']);
    BK_log_('🔓 PDF sin contraseña', (nombre || id) + ' · la versión con contraseña queda guardada en Drive (se deshace con 🔐)');
  } catch (e) { console.warn('desbloqueo: ' + e.message); }
}

/** Cuántos PDF quedaron sin contraseña (y no se deshicieron). */
function BK_desbloqCuantos_() {
  var h = BK_ss_().getSheetByName('_Claves');
  if (!h || h.getLastRow() < 2) return 0;
  return h.getRange(2, 1, h.getLastRow() - 1, BK_KCOLS_.length).getValues().filter(function (r) { return r[1] && !r[4]; }).length;
}

/** Pone una opción de ⚙️ Config (columna B de la fila de esa clave). */
function BK_cfgPoner_(clave, valor) {
  var h = BK_hojaCfg_(), v = h.getRange(2, 1, BK_CFG_.length + 2, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === clave) { h.getRange(i + 2, 2).setValue(valor); return true; }
  return false;
}

/** Devuelve a cada PDF desbloqueado su versión con contraseña. Devuelve {n, fallas}. */
function BK_deshacerDesbloqueo_() {
  var h = BK_ss_().getSheetByName('_Claves');
  if (!h || h.getLastRow() < 2) return { n: 0, fallas: 0 };
  var v = h.getRange(2, 1, h.getLastRow() - 1, BK_KCOLS_.length).getValues();
  var tok = ScriptApp.getOAuthToken(), api = 'https://www.googleapis.com/drive/v3/files/', n = 0, fallas = 0, hechos = {};
  BK_cfgPoner_('desbloquear', 'NO');       // si no, el robot se la volvería a quitar
  v.forEach(function (r, i) {
    if (!r[1] || r[4] || hechos[r[1]]) return;
    try {
      var b = UrlFetchApp.fetch(api + r[1] + '/revisions/' + r[2] + '?alt=media', { headers: { Authorization: 'Bearer ' + tok } }).getBlob();
      UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files/' + r[1] + '?uploadType=media&supportsAllDrives=true',
        { method: 'patch', contentType: 'application/pdf', payload: b.getBytes(), headers: { Authorization: 'Bearer ' + tok } });
      h.getRange(i + 2, 5).setValue(BK_ahora_());
      hechos[r[1]] = 1;
      n++;
    } catch (e) { fallas++; console.warn('deshacer desbloqueo: ' + e.message); }
  });
  // su huella nueva, para que no se vuelvan a leer solo por esto
  try {
    var hA = BK_hojaDatos_(BK_.H_DARCH, BK_ACOLS_), I = {}, na = hA.getLastRow() - 1;
    BK_ACOLS_.forEach(function (c, k) { I[c] = k; });
    if (na > 0 && n) {
      var ids = hA.getRange(2, I.id + 1, na, 1).getValues(), hu = hA.getRange(2, I.huella + 1, na, 1).getValues(), cambio = false;
      ids.forEach(function (x, k) {
        if (hechos[x[0]]) { try { hu[k][0] = BK_huella_(DriveApp.getFileById(x[0])); cambio = true; } catch (e2) { /* sin acceso */ } }
      });
      if (cambio) hA.getRange(2, I.huella + 1, na, 1).setNumberFormat('@').setValues(hu);
    }
  } catch (e3) { console.warn('huellas: ' + e3.message); }
  if (n || fallas) BK_log_('🔐 Contraseña devuelta', n + ' PDF vuelven a tener contraseña' + (fallas ? ' · ' + fallas + ' no se pudieron' : '') + ' · desbloquear = NO');
  return { n: n, fallas: fallas };
}

function BK_menuDeshacerDesbloqueo() {
  var ui = SpreadsheetApp.getUi(), n = BK_desbloqCuantos_();
  if (!n) { ui.alert('No hay PDF desbloqueados para devolverles la contraseña.'); return; }
  if (ui.alert('🔐 Volver a poner la contraseña a ' + n + ' PDF que el robot dejó sin contraseña?\n\n' +
    'Quedan como los mandó el banco y «desbloquear» pasa a NO en ⚙️ Config.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = BK_deshacerDesbloqueo_();
  ui.alert('✅ ' + r.n + ' PDF vuelven a tener su contraseña.' + (r.fallas ? '\n⚠️ ' + r.fallas + ' no se pudieron (ver 🩺 Registro).' : ''));
}
