/**
 * 🚚 Guías SUNAT desde ⚡ Kontaflux.
 * El mismo robot de GitHub de siempre (gre-descarga.yml): baja XML y PDF de las guías de remisión a Drive
 * («🚚 Guías de remisión SUNAT») y arma el reporte «📊 Guías Empresa AAAA». Aquí solo se piden las descargas
 * y se ve cómo van; el menú del Panel SIRE sigue funcionando igual (no se quitó nada).
 * Si GitHub falla, avisa y no toca nada más.
 */
var CP_GRE_ = { WF: 'gre-descarga.yml', CARPETA: '🚚 Guías de remisión SUNAT' };

function CP_greFecha_(d) { return Utilities.formatDate(d, CP_.ZONA, 'yyyy-MM-dd'); }

/** Pide la descarga a GitHub. o = {empresa:'todas'|RUC, desde, hasta (AAAA-MM-DD), modo}. */
function CP_grePedir_(o) {
  CP_gh_('/actions/workflows/' + CP_GRE_.WF + '/dispatches', 'post', { ref: CP_.RAMA, inputs: {
    empresa: o.empresa || 'todas', desde: o.desde || '', hasta: o.hasta || '', modo: o.modo || 'dias', paralelo: String(o.paralelo || 20) } });
  try { CP_log_('🚚 Guías', o.empresa === 'todas' ? 'todas' : '1 empresa', o.modo + ' · ' + (o.desde || '') + ' a ' + (o.hasta || '')); } catch (e) {}
}

function CP_greAviso_(o) {
  try { CP_grePedir_(o); }
  catch (e) { SpreadsheetApp.getUi().alert('🚚 Guías SUNAT', '⚠️ GitHub no aceptó el pedido: ' + e.message, SpreadsheetApp.getUi().ButtonSet.OK); return; }
  SpreadsheetApp.getActive().toast('GitHub ya está bajando las guías (' + (o.desde || '…') + ' a ' + (o.hasta || 'hoy') + '). En unos minutos quedan en Drive y en el reporte. Menú → «📋 Ver cómo va».', '🚚 Guías SUNAT', 15);
}

/** Elige una empresa de 🏢 Empresas (o todas). Devuelve 'todas', un RUC o null si se canceló. */
function CP_greElegirEmpresa_() {
  var ui = SpreadsheetApp.getUi(), emp = CP_empresas_(true);
  var r = ui.prompt('🚚 Guías SUNAT · empresa', '0. Todas las empresas\n' + emp.map(function (e, i) { return (i + 1) + '. ' + e.nombre; }).join('\n') +
    '\n\nEscriba el número (vacío = todas):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var n = parseInt(r.getResponseText(), 10) || 0;
  if (n < 0 || n > emp.length) { ui.alert('Ese número no está en la lista.'); return null; }
  return n ? emp[n - 1].ruc : 'todas';
}

function CP_menuGreDias() {
  var hoy = new Date();
  CP_greAviso_({ empresa: 'todas', desde: CP_greFecha_(new Date(hoy.getTime() - 14 * 864e5)), hasta: CP_greFecha_(hoy), modo: 'dias' });
}

function CP_menuGreMeses() {
  var ui = SpreadsheetApp.getUi(), emp = CP_greElegirEmpresa_();
  if (!emp) return;
  var anio = CP_anioPanel_();
  var r = ui.prompt('🚚 Guías SUNAT · meses', 'Desde qué mes hasta qué mes (AAAAMM-AAAAMM o un solo AAAAMM).\nVacío = todo ' + anio + ':', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = String(r.getResponseText() || '').match(/(20\d\d)(\d\d)(?:\D+(20\d\d)(\d\d))?/), hoy = new Date();
  var a1 = m ? m[1] : anio, m1 = m ? m[2] : '01', a2 = m ? (m[3] || m[1]) : anio, m2 = m ? (m[4] || m[2]) : '12';
  var fin = new Date(Number(a2), Number(m2), 0);
  if (fin > hoy) fin = hoy;
  CP_greAviso_({ empresa: emp, desde: a1 + '-' + m1 + '-01', hasta: CP_greFecha_(fin), modo: 'mes' });
}

function CP_menuGreVerificar() {
  var hoy = new Date();
  CP_greAviso_({ empresa: 'todas', desde: CP_greFecha_(new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1)), hasta: CP_greFecha_(hoy), modo: 'verificar' });
}

function CP_menuGreReporte() {
  var emp = CP_greElegirEmpresa_();
  if (!emp) return;
  var anio = CP_anioPanel_(), hoy = new Date(), fin = new Date(Number(anio), 12, 0);
  CP_greAviso_({ empresa: emp, desde: anio + '-01-01', hasta: CP_greFecha_(fin > hoy ? hoy : fin), modo: 'reporte' });
}

/** Últimas corridas del robot de guías. */
function CP_menuGreEstado() {
  var ui = SpreadsheetApp.getUi(), t;
  try {
    var r = CP_gh_('/actions/workflows/' + CP_GRE_.WF + '/runs?per_page=6');
    t = (r.workflow_runs || []).map(function (x) {
      var e = x.status !== 'completed' ? '⏳ en curso' : x.conclusion === 'success' ? '✅ terminó bien' : '❌ ' + x.conclusion;
      return e + ' · ' + Utilities.formatDate(new Date(x.created_at), CP_.ZONA, 'dd/MM HH:mm') + ' · ' + x.display_title.replace(/^Guías SUNAT · /, '');
    }).join('\n') || 'Todavía no hay corridas.';
  } catch (e) { t = '⚠️ ' + e.message; }
  ui.alert('🚚 Guías SUNAT · últimas descargas', t + '\n\nEl detalle de cada empresa queda en su reporte «📊 Guías Empresa AAAA».', ui.ButtonSet.OK);
}

function CP_menuGreCarpeta() {
  var it = DriveApp.searchFolders("title = '" + CP_GRE_.CARPETA + "' and trashed = false"), ui = SpreadsheetApp.getUi();
  if (!it.hasNext()) { ui.alert('Todavía no existe la carpeta «' + CP_GRE_.CARPETA + '». Se crea con la primera descarga.'); return; }
  var f = it.next();
  ui.alert('🚚 Guías de remisión SUNAT', 'Carpeta con las guías (XML y PDF) y los reportes por empresa:\n' + f.getUrl(), ui.ButtonSet.OK);
}
