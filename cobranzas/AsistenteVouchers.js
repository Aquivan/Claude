/**
 * AsistenteVouchers.js — el 🧠 Asistente IA abierto desde la hoja de Vouchers (vouchers_ia/AsistenteIA.js).
 *
 * La hoja de Vouchers no tiene el código de Cobranzas: su 💬 Chat, su 📰 Resumen y su 📋 Analizar vouchers
 * procesados le piden a Cobranzas por su aplicación web (?canal=vch), con una clave propia que la hoja de
 * Vouchers registra sola la primera vez (como la app de WhatsApp). Así ambas hojas usan exactamente las mismas
 * funciones y lo que se mejora aquí sirve allá sin copiar nada. Funciones VCH_.
 */

var VCH_PROP_ = 'VCH_CLAVE';
var CIA_RESUMEN_TXT_ = 'Dame un resumen ejecutivo de cuentas por cobrar y por pagar del grupo: qué empresa tiene más por cobrar ' +
  'y por pagar, qué clientes están más atrasados, a qué proveedores debemos más (y qué vence esta semana), vouchers sin cruzar, retenciones y detracciones ' +
  'pendientes, y los riesgos que debo atender esta semana. Con cifras exactas.';

function VCH_doPost_(e) {
  var p = (e && e.parameter) || {}, props = PropertiesService.getScriptProperties(), guardada = props.getProperty(VCH_PROP_);
  if (p.accion === 'registrar') {
    if (!p.token || String(p.token).length < 24) return TGW_json_({ ok: false, error: 'clave inválida' });
    if (guardada && guardada !== p.token) return TGW_json_({ ok: false, error: 'ya hay otra clave registrada (borre VCH_CLAVE en Cobranzas para cambiarla)' });
    props.setProperty(VCH_PROP_, p.token);
    return TGW_json_({ ok: true });
  }
  if (!guardada || p.token !== guardada) return TGW_json_({ ok: false, error: 'Forbidden' });
  var q = {};
  try { q = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) {}
  var ss = TG_ss_();
  try {
    switch (p.accion) {
      case 'chat':   // 💬 lo mismo que CHAT_enviar, sobre la hoja de Cobranzas
        var op = {};
        try { op = { extraHerr: CHAT_herrExtra_(), extraSistema: CHAT_sistemaExtra_(), origen: '🧾 hoja de Vouchers' }; } catch (err) {}
        var r = CHAT_enviarEn_(ss, q.msg || {}, op);
        delete r.c; delete r.final;
        return TGW_json_(r);
      case 'avance': return TGW_json_(AVT_recibir_(q));
      case 'rucvervoucher': return TGW_json_(RUCV_rucVerVoucher(q.fuente));   // 🖼 ver el voucher en 🔎 Identificar RUC (RucVentana.js)   // ⏳ avance en vivo de un archivo (TG_Avance.js)
      case 'aplicar': return TGW_json_(ANX_aplicarDet_(ss, q.ids || [], !!q.reemplazar));
      case 'deshacer': return TGW_json_({ mensaje: ANX_deshacer_(ss) });
      case 'resumen': return TGW_json_({ pedido: CIA_RESUMEN_TXT_ });
      case 'procesados':   // 📋 el mismo pedido que arma la hoja de Cobranzas
        var t = TGQ_buscar_(ss, String(q.texto || '').trim() || 'hoy');
        if (!t.tandas.length) return TGW_json_({ error: TGQ_texto_(t, false).replace(/\*/g, '') });
        return TGW_json_({ pedido: TGQ_promptAnalisis_(t.tandas.map(function (x) { return x.nombre; }), TGQ_filasIA_(t.tandas)) });
      case 'rucfilas':   // 🔎 Identificar RUC de las filas seleccionadas en la hoja de Vouchers
        return TGW_json_(TGQ_rucDeFilas_(ss, (q.filas || []).slice(0, 2000)));
      case 'rucexternos': return TGW_json_(TGQ_rucExternos_(ss, (q.filas || []).slice(0, 2000), !!q.todos));   // 🏛 padrón + internet
      case 'cambiartipo': return TGW_json_(CTV_vch_(ss, q));   // 🔁 Original ↔ Foto (TG_CambiarTipo.js)
      case 'tgverificar': return TGW_json_(TG_verificarInitData_(ss, q.initData));   // 🧾 Mini App del portal: ¿quién abrió? (TG_Api.js)
      case 'rucopciones': return TGW_json_(TGQ_rucOpciones_(ss, q.nombre));   // 📋 otras opciones en las fuentes propias
      case 'rucestado': return TGW_json_(TGQ_rucEstado_(String(q.id || '')));
      case 'rucaliasborrar': return TGW_json_(TGQ_aliasBorrar_(ss, q.prov));   // 🗑 borrar el alias de un nombre
      case 'lectores': return TGW_json_(LECT_paraVouchers_());   // 🧾 qué IA lee los vouchers y en qué orden, con sus claves (TG_Lectores.js)
      case 'lect_ver': return TGW_json_(LECT_ver());   // 🧾 ventana «Lectores de vouchers» de la hoja de Vouchers (sin claves)
      case 'lect_guardar': return TGW_json_(LECT_guardarHoja(q.cfg, 'Vouchers · ' + String(q.quien || '').slice(0, 60)));
      case 'lect_buscar': return TGW_json_(LECT_buscarHoja());   // 🔭 vigía de modelos desde la hoja de Vouchers (TG_Vigia.js)
      case 'lect_probar': return TGW_json_(LECT_probarHoja(!!q.soloNuevos));
      case 'iat_ver': return TGW_json_(IAT_ver());   // 🤖 IA de cada tarea desde la hoja de Vouchers (TG_IATareas.js)
      case 'iat_guardar': return TGW_json_(IAT_guardarHoja(q.cfg, 'Vouchers · ' + String(q.quien || '').slice(0, 60)));
      case 'iat_modelos': return TGW_json_({ ids: IAT_modelosHoja(String(q.t || ''), String(q.p || '')) });
      case 'lect_agregar': return TGW_json_(LECT_agregarHoja(q.d || {}));   // ➕ IA nueva desde la hoja de Vouchers (TG_LectoresExtra.js)
      case 'lect_quitar': return TGW_json_(LECT_quitarHoja(String(q.id || '')));
      case 'lect_modelos': return TGW_json_({ ids: LECT_modelosHoja(String(q.p || '')) });
      case 'rucandidatos': return TGW_json_(TGQ_rucCandidatos_(ss));   // 📋 vouchers sin RUC para elegir (RucVentana.js)
      case 'rucultimas': return TGW_json_(TGQ_rucUltimas_());   // 📂 búsquedas anteriores (6 h)
      case 'rucotro': return TGW_json_(TGQ_rucOtroNombre_(ss, q.nombre, q.filas));   // 🔎 buscar con otro nombre
      case 'rucelegir': return TGW_json_(TGQ_rucElegirFilas_(ss, q.prov, q.filas, q.ruc, q.det, q.reemplazarAlias));
      case 'rucelegirvarios': return TGW_json_(TGQ_rucElegirVarios_(ss, q.lista));   // ✍️ varios de una vez, un solo recálculo
      case 'mesa':   // 🧩 Mesa de conciliación abierta desde la hoja de Vouchers (Mesa.js): enlace con llave temporal
        return TGW_json_({ url: MESA_enlace_('Vouchers · ' + String(q.quien || '').slice(0, 60)) });
      case 'vco_ver': return TGW_json_(VCO_ver_());   // 🔗 Completar Originales con lo trabajado en Fotos (VcoCopias.js)
      case 'vco_copiar': return TGW_json_(VCO_copiar_(q.id, 'Vouchers · ' + String(q.quien || '').slice(0, 60)));
      case 'vco_deshacer': return TGW_json_(VCO_deshacer_('Vouchers · ' + String(q.quien || '').slice(0, 60)));
      case 'hoja':   // enlace a la hoja de Cobranzas (y a una pestaña) para lo que se trabaja allá
        var sh = q.pestana ? ss.getSheetByName(q.pestana) : null;
        return TGW_json_({ url: ss.getUrl() + (sh ? '#gid=' + sh.getSheetId() : '') });
    }
    return TGW_json_({ ok: false, error: 'accion desconocida' });
  } catch (err) {
    console.error('Asistente desde Vouchers: ' + (err && err.stack || err));
    return TGW_json_({ error: '❌ ' + (err && err.message || err) });
  }
}
