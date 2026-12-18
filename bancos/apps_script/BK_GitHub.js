/**
 * 🏦 Bancos · Grupo — BK_GitHub.js: pedir al robot que lea YA lo nuevo (sin esperar la vuelta automática).
 * El robot de GitHub (bancos-leer.yml) además pasa solo cada hora y trabaja cuando toca (⚙️ Config → cadaHoras y horario) y, si no hay
 * nada nuevo, termina en segundos sin instalar nada. Para el botón «📥 Leer ahora» hace falta guardar un token de
 * GitHub (menú 🔑). Solo viaja el pedido: los archivos los baja el robot directo de Drive con el permiso que le da la hoja.
 */
function BK_pedirRobot_(motivo) {
  var tok = BK_props_().getProperty('BK_GITHUB_TOKEN');
  if (!tok) throw new Error('Falta el token de GitHub (menú 🏦 Bancos → 🔑 Guardar token de GitHub). Mientras tanto, el robot lee solo cada «cadaHoras» de ⚙️ Config.');
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + BK_.GH.OWNER + '/' + BK_.GH.REPO + '/actions/workflows/' + BK_.GH.WORKFLOW + '/dispatches', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ ref: BK_.GH.RAMA, inputs: { motivo: motivo || 'hoja' } })
  });
  var c = r.getResponseCode();
  if (c !== 204) throw new Error('GitHub respondió HTTP ' + c + (c === 401 || c === 403 || c === 404 ? ' (revise el token: necesita «Actions: Read and write»)' : ''));
  BK_props_().setProperty('BK_ROBOT_PEDIDO', String(Date.now()));
}

function BK_menuLeer() {
  var ui = SpreadsheetApp.getUi();
  try {
    BK_carpetaRaiz_();
    var n = BK_porLeer_('').length;
    if (!n) { ui.alert('📥 No hay archivos nuevos ni cambiados en la carpeta. (Si mejoró el lector, use «🔁 Volver a leer TODO».)'); return; }
    BK_pedirRobot_('hoja');
    BK_log_('📥 Leer ahora', n + ' archivo(s) por leer: pedido enviado al robot');
    ui.alert('📥 Pedido enviado: el robot leerá ' + n + ' archivo(s). Tarda unos minutos (los escaneados un poco más). ' +
      'Lo leído llega solo y las pestañas se rehacen al terminar. Puede cerrar la hoja.');
  } catch (e) { ui.alert('❌ ' + e.message); }
}

function BK_menuReleer() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('🔁 Volver a leer TODOS los archivos', 'Sirve después de una mejora del lector. Lo ya guardado se reemplaza archivo por archivo (no se duplica). ¿Seguir?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  BK_props_().setProperty('BK_RELEER', String(Date.now()));
  BK_log_('🔁 Volver a leer todo', 'marcado: en la próxima vuelta del robot');
  try { BK_pedirRobot_('releer'); ui.alert('✅ Pedido enviado al robot.'); } catch (e) { ui.alert('Marcado. ' + e.message); }
}
