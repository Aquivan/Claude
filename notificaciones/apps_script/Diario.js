/**
 * Diario.js — descarga diaria PUNTUAL (patron recomendado por GitHub para cron).
 *
 * El programador de GitHub (cron) se atrasa horas o se salta dias. Por eso el
 * disparador diario de esta hoja (el que ya existia, misma funcion) ahora:
 *   1) Pregunta a GitHub si la descarga de hoy ya corrio.
 *   2) Si no, la PIDE en ese momento (workflow_dispatch: arranca en segundos).
 *   3) Revisa cada 8 minutos y, cuando GitHub termina, importa a la hoja.
 * El cron de GitHub queda solo de respaldo y no repite lo que ya corrio
 * (ambas corridas se llaman "Notificaciones · diario").
 */

var NOT_WORKFLOW_DIARIO_ = 'notificaciones-descargar.yml';
var NOT_TITULO_DIARIO_ = 'Notificaciones · diario';
var NOT_MAX_REVISIONES_ = 12;  // 12 x 8 min = hasta ~1.5 horas esperando a GitHub

/** Disparador diario (mismo nombre de siempre: los activadores ya instalados siguen funcionando). */
function NOT_actualizacionAutomatica__reg() {
  var estado = 'nada', props = PropertiesService.getScriptProperties();
  try {
    var cfg = NOT_leerConfig_();
    if (NOT_motorAS_(cfg)) {   // ⚙️ motor Apps Script: la hoja misma revisa SUNAT (por tramos) y al final rehace las pestañas
      try { NOT_motorEncolar_(cfg, 'todas', cfg.bajarPdf, NOT_mesesAtras_(2), false); return; }
      catch (e) { console.warn('Motor Apps Script: ' + e.message + ' · se usa GitHub esta vez.'); }
    }
    estado = NOT_estadoDiario_(cfg);
    if (estado === 'nada') {
      NOT_pedirDiario_(cfg);
      estado = 'corriendo';
    }
  } catch (e) {
    console.warn('Descarga diaria: no se pudo consultar/pedir a GitHub (' + e.message + '). Se importa lo que haya.');
    estado = 'listo';
  }
  if (estado === 'corriendo') {
    PropertiesService.getScriptProperties().setProperty('NOT_revisiones', '0');
    NOT_programarRevision_();
    return;
  }
  try { NOT_importarAhora_(); }
  catch (e) {
    // Choque con otra actualización que justo estaba corriendo (pasó el 01/12/2026 08:12 con NOT_trasDescarga):
    // en vez de fallar, se vuelve a intentar en 3 minutos (hasta 3 veces).
    var choques = parseInt(props.getProperty('NOT_choques') || '0', 10);
    if (/actualización en curso/i.test(String(e.message)) && choques < 3) {
      props.setProperty('NOT_choques', String(choques + 1));
      ScriptApp.newTrigger('NOT_importarTrasDescarga').timeBased().after(3 * 60 * 1000).create();
      return;
    }
    props.deleteProperty('NOT_choques');
    throw e;
  }
  props.deleteProperty('NOT_choques');
}

/** Revision cada 8 min hasta que GitHub termine; entonces importa. */
function NOT_importarTrasDescarga__reg() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'NOT_importarTrasDescarga') ScriptApp.deleteTrigger(t);
  });
  var props = PropertiesService.getScriptProperties();
  var n = parseInt(props.getProperty('NOT_revisiones') || '0', 10) + 1;
  props.setProperty('NOT_revisiones', String(n));
  var estado = 'listo';
  try { estado = NOT_estadoDiario_(NOT_leerConfig_()); } catch (e) { console.warn(e.message); }
  if ((estado === 'corriendo' || estado === 'nada') && n < NOT_MAX_REVISIONES_) {
    NOT_programarRevision_();
    return;
  }
  try { NOT_importarAhora_(); }
  catch (e) {
    // Otra actualización (la de «tras descarga» o la diaria) ya está importando lo mismo: no es una falla.
    if (!/en curso/.test(String(e.message))) throw e;
    if (n < NOT_MAX_REVISIONES_) NOT_programarRevision_();
    console.log('Importación tras descarga: otra actualización estaba trabajando; ' + (n < NOT_MAX_REVISIONES_ ? 'se vuelve a revisar en unos minutos' : 'esa ya trae lo nuevo'));
  }
}

function NOT_programarRevision_() {
  ScriptApp.newTrigger('NOT_importarTrasDescarga').timeBased().after(8 * 60 * 1000).create();
}

/** 'listo' (ya corrio bien), 'corriendo' (en curso o en cola) o 'nada' (todavia no corre). */
function NOT_estadoDiario_(cfg) {
  var p = NOT_api_(cfg, '/actions/workflows/' + NOT_WORKFLOW_DIARIO_ + '/runs?per_page=30');
  var r = UrlFetchApp.fetch(p.url, p);
  if (r.getResponseCode() !== 200) throw new Error('GitHub respondio HTTP ' + r.getResponseCode());
  var desde = NOT_inicioVentana_();
  var estado = 'nada';
  (JSON.parse(r.getContentText()).workflow_runs || []).forEach(function (run) {
    if (run.display_title !== NOT_TITULO_DIARIO_ || new Date(run.created_at).getTime() < desde) return;
    if (run.status !== 'completed') estado = 'corriendo';
    else if (run.conclusion === 'success' && estado === 'nada' && NOT_descargoDeVerdad_(cfg, run.id)) estado = 'listo';
  });
  return estado;
}

/** true si la corrida descargó de verdad (sus trabajos "descargar" no se saltaron por haber otra reciente). */
function NOT_descargoDeVerdad_(cfg, runId) {
  try {
    var p = NOT_api_(cfg, '/actions/runs/' + runId + '/jobs?per_page=100');
    var r = UrlFetchApp.fetch(p.url, p);
    if (r.getResponseCode() !== 200) return true;
    return (JSON.parse(r.getContentText()).jobs || []).some(function (j) {
      return /^descargar/.test(j.name) && j.conclusion === 'success';
    });
  } catch (e) { return true; }
}

/** Desde cuando una corrida diaria cuenta como "la de ahora". */
function NOT_inicioVentana_() {
  // Las ultimas 3 horas (esta hoja descarga tres veces al dia: 8, 13 y 17 h; la ventana es menor que el
  // espacio entre horarios para que una corrida no haga saltar a la siguiente, pero sí frena una repetida).
  return Date.now() - 3 * 3600 * 1000;
}

function NOT_pedirDiario_(cfg) {
  var p = NOT_api_(cfg, '/actions/workflows/' + NOT_WORKFLOW_DIARIO_ + '/dispatches');
  p.method = 'post';
  p.contentType = 'application/json';
  var w = NOT_nuevaLlave_();   // el robot manda lo bajado a esta hoja (Web.js), no al repositorio
  p.payload = JSON.stringify({ ref: cfg.rama, inputs: { empresa: 'todas', desde: NOT_mesesAtras_(2), pdf: cfg.bajarPdf ? 'true' : 'false', diario: 'true', destino: w.destino, llave: w.llave } });
  var r = UrlFetchApp.fetch(p.url, p);
  if (r.getResponseCode() !== 204) throw new Error('GitHub respondio HTTP ' + r.getResponseCode() +
    ' (el token necesita permiso "Actions: Read and write").');
}

function NOT_mesesAtras_(n) {
  var hoy = new Date();
  return Utilities.formatDate(new Date(hoy.getFullYear(), hoy.getMonth() - n, 1), 'America/Lima', 'yyyyMM');
}
