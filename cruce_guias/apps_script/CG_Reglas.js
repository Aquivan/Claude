/**
 * 🔗 Cruce Facturas y Guías — CG_Reglas.js: el «contador» del proyecto. Lógica pura (sin hojas ni Drive), para poder
 * probarla aparte. Recibe facturas (compras y ventas) y guías ya leídas y devuelve, por cada factura, sus guías, cómo se
 * unieron, el estado (semáforo) y las observaciones; además las guías que quedaron sin factura y los fletes.
 *
 *   Factura F: {clave, lib:'compra'|'venta', fecha:'AAAA-MM-DD', tipo:'01', serie, numero, ruc (contraparte), nombre,
 *               emisor (RUC que emite), total (S/), det (texto detracción), validez, mod, prods:[{desc, um, cant}],
 *               refs:[{tipo, serie, numero}] (guías que la factura cita en su XML), xml:bool, idPdf}
 *   Guía G:    {clave, tipo:'09'|'31', sentido:'Emitida'|'Recibida', estado, baja:bool, serie, numero, fecha, inicio,
 *               emisor, emisorNom, dest, destNom, rem, motivo, motivoTxt, modal:'01'|'02'|'', m1l:bool, peso, pesoUm,
 *               partidaUb, partida, llegadaUb, llegada, transp, transpNom, mtc, placas:[], conductores:[],
 *               pagador (RUC de quien paga el flete, si lo dice), docs:[{tipo, serie, numero, ruc}],
 *               lineas:[{cant, um, desc}], pdf, xml}
 */

var CG_MOTIVO_ = {
  '01': 'Venta', '02': 'Compra', '03': 'Venta con entrega a terceros', '04': 'Traslado entre establecimientos de la misma empresa',
  '05': 'Consignación', '06': 'Devolución', '07': 'Recojo de bienes transformados', '08': 'Importación', '09': 'Exportación',
  '13': 'Otros', '14': 'Venta sujeta a confirmación del comprador', '17': 'Traslado de bienes para transformación',
  '18': 'Traslado emisor itinerante CP', '19': 'Traslado a zona primaria'
};
var CG_DOC_ = { '01': 'Factura', '03': 'Boleta', '04': 'Liquidación de compra', '07': 'N. crédito', '08': 'N. débito', '09': 'GRE Remitente',
  '12': 'Ticket', '31': 'GRE Transportista', '49': 'Constancia de detracción', '50': 'DUA', '52': 'DSI', '80': 'Constancia de depósito' };

/** Parámetros por defecto (la hoja ⚙️ Configuración los puede cambiar). */
var CG_DEF_ = {
  diasGuia: 15,          // ventana para unir una factura con una guía por cercanía de fecha
  diasFlete: 45,         // ventana para unir un flete con las guías transportista del mismo transportista
  tolCant: 3,            // % de diferencia aceptada en cantidades
  minDesc: 34,           // % mínimo de palabras en común entre la factura y la guía
  diasEmision: 3,        // ventas: días que puede pasar entre el inicio del traslado y la factura sin observarlo
  topeDetFlete: 400,     // flete mayor a esto (S/) debería tener detracción
  topeXml: 8000,
  leerXml: 'GITHUB',     // GITHUB = siempre en GitHub · AUTO = GitHub si faltan 300+ · HOJA = solo la hoja, como antes         // XML que se leen por día como máximo (Google da ~20 000 conexiones al día a TODAS las hojas juntas)
  aproximar: true,       // unir por cercanía de fecha cuando no hay referencia exacta
  palServicio: 'SERVICIO,SERV.,CONSUMO,LICENCIA,MEMBRESIA,SUSCRIPCION,ALQUILER,ARRENDAMIENTO,ASESORIA,CONSULTORIA,HONORARIO,COMISION,' +
    'MANTENIMIENTO,REPARACION,INSTALACION,CAPACITACION,PUBLICIDAD,HOSTING,SERVIDOR,DOMINIO,SOFTWARE,INTERNET,TELEFONIA,ENERGIA,AGUA POTABLE,' +
    'SEGURO,POLIZA,PEAJE,HOSPEDAJE,ALOJAMIENTO,MANO DE OBRA,ANALISIS,CERTIFICADO,INSPECCION,LIMPIEZA,VIGILANCIA,MOVILIDAD,PASAJE',
  palFlete: 'TRANSPORTE,FLETE,TRANSP.,ACARREO,SERVICIO DE CARGA,TRASLADO DE CARGA,TRASLADO DE MERCADERIA,TRASLADO DE BIENES',
  palAnticipo: 'ANTICIPO,PAGO ANTICIPADO,ADELANTO DE PAGO,ADELANTO',
  palSinGuia: 'GASOHOL,GASOLINA,DIESEL,PETROLEO,GLP,GNV,COMBUSTIBLE,MENU,ALMUERZO,DESAYUNO,CENA,BEBIDA,GASEOSA,REFRIGERIO,ESTACIONAMIENTO,COCHERA'
};

/* ---------------------------------------------------------------- utilidades */

function CG_lista_(s) { return String(s || '').toUpperCase().split(',').map(function (x) { return x.trim(); }).filter(String); }

function CG_norm_(s) {
  return String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** 'EG07 - 00000011' → {serie:'EG07', numero:11}. */
function CG_sn_(id) {
  var s = String(id || '').replace(/\s+/g, '').toUpperCase(), m = s.match(/^([A-Z0-9]{1,4})-0*(\d+)$/);
  return m ? { serie: m[1], numero: Number(m[2]) } : null;
}
function CG_id_(x) { return x ? x.serie + '-' + x.numero : ''; }
function CG_dia_(iso) { var m = String(iso || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null; }
function CG_dias_(a, b) { var x = CG_dia_(a), y = CG_dia_(b); return x == null || y == null ? null : y - x; }
function CG_r2_(x) { return Math.round(x * 100) / 100; }
function CG_fmt_(x) { return (Math.round(x * 1000) / 1000).toLocaleString ? String(Math.round(x * 1000) / 1000) : String(x); }

var CG_STOP_ = { X: 1, DE: 1, LA: 1, EL: 1, LOS: 1, LAS: 1, Y: 1, CON: 1, UND: 1, UN: 1, UNA: 1, PARA: 1, POR: 1, DEL: 1, AL: 1, EN: 1, SIN: 1, SEGUN: 1,
  KG: 1, KGS: 1, UNID: 1, UNIDAD: 1, UNIDADES: 1, CAJA: 1, CAJAS: 1, BOLSA: 1, BOLSAS: 1, SACO: 1, SACOS: 1, NIU: 1, KGM: 1, TNE: 1, ZZ: 1 };

function CG_tokens_(descs) {
  var t = {};
  descs.forEach(function (d) { CG_norm_(d).split(' ').forEach(function (w) { if (w.length >= 3 && !CG_STOP_[w] && !/^\d+$/.test(w)) t[w] = 1; }); });
  return Object.keys(t);
}

/**
 * Unidad de medida → familia y factor a la unidad base (kilos, litros, metros, unidades). Acepta el código de SUNAT
 * (catálogo 03: KGM, TNE, NIU…) o la descripción («KILOGRAMO», «UNIDAD (BIENES)»…).
 */
var CG_UM_ = [
  [/^(KGM|KG|KGS|KILO|KILOS|KILOGRAMO|KILOGRAMOS)\b/, 'kg', 1], [/^(TNE|TM|TON|TONELADA|TONELADAS|TONELADAS METRICAS)\b/, 'kg', 1000],
  [/^(GRM|GR|GRAMO|GRAMOS)\b/, 'kg', 0.001], [/^(LBR|LIBRA|LIBRAS)\b/, 'kg', 0.45359237], [/^(STN|TONELADA CORTA)\b/, 'kg', 907.18474],
  [/^(LTR|LT|LITRO|LITROS)\b/, 'l', 1], [/^(MLT|ML|MILILITRO)/, 'l', 0.001], [/^(GLL|GLI|GAL|GALON|GALONES)\b/, 'l', 3.78541],
  [/^(MTQ|M3|METRO CUBICO|METROS CUBICOS)\b/, 'm3', 1], [/^(MTR|MT|METRO|METROS)\b/, 'm', 1], [/^(CMT|CENTIMETRO)/, 'm', 0.01],
  [/^(MTK|M2|METRO CUADRADO)/, 'm2', 1], [/^(ZZ|SERVICIOS?|UNIDAD SERVICIOS?|SERV)\b/, 'serv', 1],
  [/^(NIU|UND|UNID|UNIDAD|UNIDADES|U|PZA|PIEZA|PIEZAS|C62)\b/, 'u', 1], [/^(DZN|DOCENA)/, 'u', 12], [/^(MIL|MILLAR)\b/, 'u', 1000],
  [/^(BX|CAJA|CAJAS)\b/, 'caja', 1], [/^(BG|BOLSA|BOLSAS)\b/, 'bolsa', 1], [/^(SA|SACO|SACOS)\b/, 'saco', 1], [/^(PK|PAQUETE|PAQUETES)\b/, 'paq', 1],
  [/^(BLL|BARRIL)/, 'barril', 1], [/^(CY|CILINDRO)/, 'cilindro', 1], [/^(BJ|BALDE)/, 'balde', 1], [/^(RO|ROLLO)/, 'rollo', 1], [/^(SET|JUEGO|JGO)\b/, 'juego', 1],
  [/^(PR|PAR|PARES)\b/, 'par', 1], [/^(BO|BOTELLA)/, 'botella', 1], [/^(CA|LATA)\b/, 'lata', 1], [/^(TU|TUBO)/, 'tubo', 1], [/^(PF|PALETA|PALLET)/, 'paleta', 1]
];
function CG_um_(um) {
  var s = CG_norm_(um).replace(/^\d+\s*/, '');
  if (!s) return { fam: '?', f: 1, txt: '' };
  for (var i = 0; i < CG_UM_.length; i++) if (CG_UM_[i][0].test(s)) return { fam: CG_UM_[i][1], f: CG_UM_[i][2], txt: s };
  return { fam: s, f: 1, txt: s };
}
var CG_FAM_TXT_ = { kg: 'kg', l: 'litros', m3: 'm³', m: 'metros', m2: 'm²', u: 'unidades', serv: 'servicio', caja: 'cajas', bolsa: 'bolsas', saco: 'sacos',
  paq: 'paquetes', barril: 'barriles', cilindro: 'cilindros', balde: 'baldes', rollo: 'rollos', juego: 'juegos', par: 'pares', botella: 'botellas',
  lata: 'latas', tubo: 'tubos', paleta: 'paletas' };

function CG_sumas_(lineas) {
  var t = {};
  (lineas || []).forEach(function (l) {
    var c = Number(l.cant);
    if (!isFinite(c) || l.cant === '' || l.cant == null) return;
    var u = CG_um_(l.um);
    t[u.fam] = (t[u.fam] || 0) + Math.abs(c) * u.f;
  });
  return t;
}

/* ---------------------------------------------------------------- clase de comprobante */

var CG_DET_SERV_ = { '012': 1, '019': 1, '020': 1, '021': 1, '022': 1, '024': 1, '025': 1, '026': 1, '030': 1, '035': 1, '037': 1 };

/**
 * ¿Qué es la factura? → {clase, por}: BIEN (requiere guía), SERVICIO, FLETE (servicio de transporte), ANTICIPO,
 * SIN_GUIA (consumo al paso: combustible, comida…), NOTA (crédito/débito), NO_APLICA (otros tipos), ANULADO.
 * regla = regla por proveedor/cliente de la pestaña 📌 Reglas (si la hay).
 */
function CG_clase_(F, cfg, regla) {
  cfg = cfg || CG_DEF_;
  if (/❌/.test(F.validez || '')) return { clase: 'ANULADO', por: 'SUNAT: ' + String(F.validez).replace(/❌\s*/, '') };
  if (F.tipo === '07' || F.tipo === '08') return { clase: 'NOTA', por: F.tipo === '07' ? 'Nota de crédito' : 'Nota de débito' };
  if (['01', '03', '04', '12'].indexOf(F.tipo) < 0) return { clase: 'NO_APLICA', por: 'Tipo ' + F.tipo + ' (no se le pide guía)' };
  if (regla) {
    var R = { 'REQUIERE GUIA': 'BIEN', 'BIEN': 'BIEN', 'SERVICIO': 'SERVICIO', 'FLETE': 'FLETE', 'NO REQUIERE': 'SIN_GUIA' }[CG_norm_(regla)];
    if (R) return { clase: R, por: '📌 regla de la pestaña Reglas' };
  }
  var det = String(F.det || '').match(/^(\d{3})/);
  if (det && det[1] === '027') return { clase: 'FLETE', por: 'detracción 027 (transporte de carga)' };
  var descs = (F.prods || []).map(function (p) { return CG_norm_(p.desc); }).filter(String);
  var todo = descs.join(' | ');
  var tiene = function (lista) { return lista.some(function (k) { k = CG_norm_(k); return k && (' ' + todo + ' ').indexOf(' ' + k) >= 0; }); };
  var todas = function (lista) { return descs.length && descs.every(function (d) { return lista.some(function (k) { k = CG_norm_(k); return k && (' ' + d + ' ').indexOf(' ' + k) >= 0; }); }); };
  if (tiene(CG_lista_(cfg.palFlete)) && !(F.prods || []).some(function (p) { var u = CG_um_(p.um).fam; return u !== 'serv' && u !== 'u' && u !== '?'; }))
    return { clase: 'FLETE', por: 'la descripción dice transporte / flete' };
  if (todas(CG_lista_(cfg.palAnticipo))) return { clase: 'ANTICIPO', por: 'todas sus líneas son anticipo' };
  if (det && CG_DET_SERV_[det[1]]) return { clase: 'SERVICIO', por: 'detracción ' + det[1] + ' (servicio)' };
  var prods = F.prods || [];
  if (prods.length && prods.every(function (p) { return CG_um_(p.um).fam === 'serv'; })) return { clase: 'SERVICIO', por: 'unidad «servicio» (ZZ) en todas sus líneas' };
  if (todas(CG_lista_(cfg.palSinGuia))) return { clase: 'SIN_GUIA', por: 'consumo al paso (combustible, comida, cochera…)' };
  if (todas(CG_lista_(cfg.palServicio))) return { clase: 'SERVICIO', por: 'la descripción dice servicio' };
  if (det) return { clase: 'BIEN', por: 'detracción ' + det[1] + ' (bien)' };
  if (!prods.length) return { clase: 'BIEN', por: 'sin detalle de productos: se supone bien' , sinDetalle: true };
  return { clase: 'BIEN', por: 'venta de bienes' };
}

/* ---------------------------------------------------------------- comparación de productos */

/** Factura vs guías: cantidades por unidad, peso y descripción. → {obs:[], cobertura, resumen} */
function CG_comparar_(F, guias, cfg) {
  cfg = cfg || CG_DEF_;
  var obs = [], lf = (F.prods || []).filter(function (p) { return p.desc; }), lg = [];
  guias.forEach(function (g) { (g.lineas || []).forEach(function (l) { if (l.desc) lg.push(l); }); });
  var out = { obs: obs, cobertura: null, cant: '' };
  if (!lf.length || !lg.length) {
    if (lf.length && !lg.length) obs.push('ℹ️ La guía no trae el detalle de bienes en su XML: no se compararon cantidades.');
    return out;
  }
  var tf = CG_tokens_(lf.map(function (l) { return l.desc; })), tg = CG_tokens_(lg.map(function (l) { return l.desc; }));
  if (tf.length && tg.length) {
    var mapa = {}; tg.forEach(function (w) { mapa[w] = 1; });
    var com = tf.filter(function (w) { return mapa[w] || tg.some(function (x) { return x.length >= 5 && w.length >= 5 && (x.indexOf(w) === 0 || w.indexOf(x) === 0); }); });
    out.cobertura = Math.round(100 * com.length / tf.length);
    if (out.cobertura < cfg.minDesc)
      obs.push('⚠️ Los productos de la guía no se parecen a los de la factura (' + out.cobertura + '% de palabras en común). Factura: «' +
        lf.slice(0, 2).map(function (l) { return String(l.desc).slice(0, 40); }).join('; ') + '» · Guía: «' +
        lg.slice(0, 2).map(function (l) { return String(l.desc).slice(0, 40); }).join('; ') + '».');
  }
  var sf = CG_sumas_(lf), sg = CG_sumas_(lg), partes = [];
  var fams = Object.keys(sf).filter(function (k) { return k !== 'serv'; });
  var comunes = fams.filter(function (k) { return sg[k] != null; });
  comunes.forEach(function (k) {
    var a = sf[k], b = sg[k], txt = CG_FAM_TXT_[k] || k.toLowerCase();
    partes.push(CG_fmt_(a) + ' / ' + CG_fmt_(b) + ' ' + txt);
    if (!a) return;
    var d = (b - a) / a * 100;
    if (Math.abs(d) <= cfg.tolCant) return;
    if (b < a) obs.push('⚠️ Entrega parcial: la factura tiene ' + CG_fmt_(a) + ' ' + txt + ' y la(s) guía(s) ' + CG_fmt_(b) + ' (falta ' +
      CG_fmt_(a - b) + ', ' + Math.round(-d) + '%). ¿Hay otra guía? ¿Se entregará después?');
    else obs.push('⚠️ La(s) guía(s) trasladan MÁS de lo facturado: ' + CG_fmt_(b) + ' ' + txt + ' contra ' + CG_fmt_(a) + ' en la factura (+' + Math.round(d) + '%).');
  });
  if (!comunes.length && fams.length && Object.keys(sg).length) {
    // sin unidad común: si la factura está en peso, comparar con el peso bruto de la guía
    if (sf.kg != null) {
      var peso = guias.reduce(function (s, g) { var u = CG_um_(g.pesoUm || 'KGM'); return s + (Number(g.peso) || 0) * u.f; }, 0);
      if (peso) {
        partes.push(CG_fmt_(sf.kg) + ' kg / peso bruto ' + CG_fmt_(peso) + ' kg');
        if (peso < sf.kg * (1 - cfg.tolCant / 100))
          obs.push('⚠️ El peso bruto de la(s) guía(s) (' + CG_fmt_(peso) + ' kg) es MENOR que lo facturado (' + CG_fmt_(sf.kg) + ' kg): el peso bruto incluye envases, no puede ser menor.');
      }
    } else obs.push('ℹ️ No se compararon cantidades: la factura está en ' + fams.map(function (k) { return CG_FAM_TXT_[k] || k; }).join(', ') +
      ' y la guía en ' + Object.keys(sg).map(function (k) { return CG_FAM_TXT_[k] || k; }).join(', ') + '.');
  } else if (sf.kg != null && sg.kg == null) {
    var p2 = guias.reduce(function (s, g) { var u = CG_um_(g.pesoUm || 'KGM'); return s + (Number(g.peso) || 0) * u.f; }, 0);
    if (p2 && p2 < sf.kg * (1 - cfg.tolCant / 100))
      obs.push('⚠️ El peso bruto de la(s) guía(s) (' + CG_fmt_(p2) + ' kg) es MENOR que los kilos facturados (' + CG_fmt_(sf.kg) + ' kg).');
  }
  out.cant = partes.join(' · ');
  return out;
}

/* ---------------------------------------------------------------- el cruce */

/**
 * Cruza una empresa. ruc = RUC propio. facturas = compras y ventas del año; guias = guías (de ese año ± los bordes).
 * reglas = {RUC: 'Servicio' | 'Flete' | 'Requiere guía' | 'No requiere'}.
 * → {filas: [resultado por factura], huerfanas: [guías sin factura], fletes: [...], otras: [guías que no van con factura]}
 */
function CG_cruzar_(ruc, facturas, guias, cfg, reglas) {
  cfg = cfg || CG_DEF_; reglas = reglas || {};
  var vivas = guias.filter(function (g) { return !g.baja; });
  var porId = {};            // 'emisor|serie-numero' → guía
  var porSN = {};            // 'serie-numero' → [guías]
  guias.forEach(function (g) {
    var id = g.serie + '-' + g.numero;
    porId[g.emisor + '|' + g.tipo + '|' + id] = g;
    (porSN[g.tipo + '|' + id] = porSN[g.tipo + '|' + id] || []).push(g);
  });
  // guía → facturas que ella misma cita (Documento relacionado)
  var citaFactura = {};      // 'rucEmisorFactura|tipo|serie-numero' → [guías]
  guias.forEach(function (g) {
    (g.docs || []).forEach(function (d) {
      if (['01', '03', '04', '12'].indexOf(d.tipo) < 0) return;
      var k = d.tipo + '|' + d.serie + '-' + d.numero;
      (citaFactura[(d.ruc || '?') + '|' + k] = citaFactura[(d.ruc || '?') + '|' + k] || []).push(g);
    });
  });
  // GRT que citan una GRR
  var grtDe = {};            // 'serie-numero de la GRR' → [GRT]
  guias.forEach(function (g) {
    if (g.tipo !== '31') return;
    (g.docs || []).forEach(function (d) { if (d.tipo === '09') (grtDe[d.serie + '-' + d.numero] = grtDe[d.serie + '-' + d.numero] || []).push({ g: g, ruc: d.ruc }); });
  });
  var usadas = {};           // clave de guía → claves de factura

  var res = facturas.map(function (F) {
    var regla = reglas[F.ruc] || '';
    var c = CG_clase_(F, cfg, regla), R = { F: F, clase: c.clase, por: c.por, grr: [], grt: [], como: '', obs: [], fletes: [], cant: '', cob: null };
    var dueno = F.emisor, id = F.tipo + '|' + F.serie + '-' + F.numero;
    // 1) la factura cita la guía (exacto)
    var exactas = [];
    (F.refs || []).forEach(function (r) {
      ['09', '31'].forEach(function (t) {
        if (r.tipo && r.tipo !== t) return;
        var cand = (porSN[t + '|' + r.serie + '-' + r.numero] || []).filter(function (g) { return t === '31' || g.emisor === dueno || g.emisor === ruc || g.emisor === F.ruc; });
        if (!cand.length && t === '09') cand = porSN[t + '|' + r.serie + '-' + r.numero] || [];
        cand.forEach(function (g) { if (exactas.indexOf(g) < 0) exactas.push(g); });
      });
    });
    if (exactas.length) R.como = '🎯 Exacta: la factura cita la guía';
    // 2) la guía cita la factura (exacto)
    var citan = (citaFactura[dueno + '|' + id] || []).concat(citaFactura['?|' + id] || []);
    citan.forEach(function (g) { if (exactas.indexOf(g) < 0) exactas.push(g); });
    if (citan.length && !R.como) R.como = '🎯 Exacta: la guía cita la factura';
    else if (citan.length) R.como = '🎯 Exacta (la factura y la guía se citan)';
    R.grr = exactas.filter(function (g) { return g.tipo === '09'; });
    R.grt = exactas.filter(function (g) { return g.tipo === '31'; });
    // las referencias que la factura cita y no se encontraron
    R.refsFaltan = (F.refs || []).filter(function (r) {
      return !exactas.some(function (g) { return g.serie === r.serie && g.numero === r.numero; });
    }).map(CG_id_);
    R._exacta = exactas.length > 0;
    return R;
  });

  // 3) por cercanía de fecha, solo bienes sin guía exacta; cada guía se da a la factura más parecida (no a todas)
  if (cfg.aproximar) {
    var pend = res.filter(function (R) { return R.clase === 'BIEN' && !R.grr.length; });
    var tomadas = {};
    res.forEach(function (R) { R.grr.forEach(function (g) { tomadas[g.clave] = 1; }); });
    var pares = [];
    // guías candidatas, agrupadas por quién la emite y a quién va (antes se recorrían TODAS por cada factura: lento con miles)
    var cands = [], porEm = {}, porEmDest = {}, terceros = {};
    vivas.forEach(function (g, i) {
      if (g.tipo !== '09' || tomadas[g.clave]) return;
      if ((g.docs || []).some(function (d) { return ['01', '03', '04', '12'].indexOf(d.tipo) >= 0; })) return;   // ya dice a qué factura pertenece
      if (['01', '03', '14', '02'].indexOf(g.motivo || '01') < 0) return;
      var x = { g: g, i: i };
      (porEm[g.emisor] = porEm[g.emisor] || []).push(x);
      (porEmDest[g.emisor + '>' + g.dest] = porEmDest[g.emisor + '>' + g.dest] || []).push(x);
      if (g.motivo === '03') (terceros[g.emisor] = terceros[g.emisor] || []).push(x);
    });
    var unir = function (listas) {   // sin repetir y en el orden original (así el resultado es el mismo de antes)
      var vis = {}, out = [];
      listas.forEach(function (l) { (l || []).forEach(function (x) { if (!vis[x.i]) { vis[x.i] = 1; out.push(x); } }); });
      return out.sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.g; });
    };
    var propias02 = (porEm[ruc] || []).filter(function (x) { return x.g.motivo === '02'; });
    pend.forEach(function (R) {
      var F = R.F;
      var lista = F.lib === 'compra'
        ? unir([porEmDest[F.ruc + '>' + ruc], terceros[F.ruc], propias02])
        : unir([porEmDest[ruc + '>' + F.ruc], terceros[ruc]]);
      lista.forEach(function (g) {
        var propia = F.lib === 'compra' && g.emisor === ruc && g.motivo === '02';   // la empresa recogió la compra con su guía
        var ok = F.lib === 'compra' ? ((g.emisor === F.ruc && (g.dest === ruc || g.motivo === '03')) || propia) : (g.emisor === ruc && (g.dest === F.ruc || g.motivo === '03'));
        if (!ok || ['01', '03', '14', '02'].indexOf(g.motivo || '01') < 0) return;
        var d = CG_dias_(F.fecha, g.fecha);
        if (d == null || Math.abs(d) > cfg.diasGuia) return;
        var cmp = CG_comparar_(F, [g], cfg);
        var pd = cmp.cobertura == null ? 50 : cmp.cobertura;
        var puntos = pd * 2 + (cfg.diasGuia - Math.abs(d)) * 3 + (cmp.obs.some(function (o) { return /parcial|MÁS de lo/.test(o); }) ? 0 : 40);
        if (cmp.cobertura != null && cmp.cobertura < 15) return;   // nada que ver
        if (propia && (cmp.cobertura == null || cmp.cobertura < cfg.minDesc)) return;   // guía propia: solo si los productos se parecen
        pares.push({ R: R, g: g, p: puntos, d: d });
      });
    });
    pares.sort(function (a, b) { return b.p - a.p; });
    var asign = {};
    pares.forEach(function (x) {
      if (tomadas[x.g.clave]) return;
      // una factura puede quedarse con varias guías (entregas parciales) mientras sigan faltando cantidades
      var ya = asign[x.R.F.clave] || [];
      if (ya.length) {
        var cmp = CG_comparar_(x.R.F, ya, cfg);
        if (!cmp.obs.some(function (o) { return /Entrega parcial/.test(o); })) return;
      }
      ya.push(x.g); asign[x.R.F.clave] = ya; tomadas[x.g.clave] = 1;
      x.R.grr.push(x.g);
      x.R.como = '🔎 Aproximada por fecha (±' + cfg.diasGuia + ' días) y productos: revisar';
    });
  }

  // 4) por cada factura: GRT, flete, observaciones y estado
  var fletesPorRuc = {};
  res.forEach(function (R) { if (R.clase === 'FLETE' && R.F.lib === 'compra') (fletesPorRuc[R.F.ruc] = fletesPorRuc[R.F.ruc] || []).push(R); });
  res.forEach(function (R) {
    R.grr.forEach(function (g) { (usadas[g.clave] = usadas[g.clave] || []).push(R.F.clave); });
    R.grt.forEach(function (g) { (usadas[g.clave] = usadas[g.clave] || []).push(R.F.clave); });
  });

  // primero los fletes (así las compras de bienes ya ven qué guías transportista tiene cada flete)
  res.filter(function (R) { return R.clase === 'FLETE'; }).forEach(function (R) { CG_revisar_(R, ruc, cfg, grtDe, fletesPorRuc, vivas, usadas, guias); });
  res.filter(function (R) { return R.clase !== 'FLETE'; }).forEach(function (R) { CG_revisar_(R, ruc, cfg, grtDe, fletesPorRuc, vivas, usadas, guias); });

  // 5) guías sin factura y otras
  var huerfanas = [], otras = [];
  var periodos = {};
  facturas.forEach(function (F) { if (F.fecha) periodos[F.fecha.slice(0, 7)] = 1; });
  var ultimo = Object.keys(periodos).sort().pop() || '';
  guias.forEach(function (g) {
    if (usadas[g.clave]) return;
    if (!periodos[String(g.fecha).slice(0, 7)]) return;   // de un mes sin registro cargado: no se juzga
    var o = { g: g, que: '', obs: '' };
    if (g.baja) return;
    if (g.tipo === '09') {
      var compra = g.dest === ruc && g.emisor !== ruc && ['01', '03', '14'].indexOf(g.motivo) >= 0;
      var venta = g.emisor === ruc && ['01', '03', '14'].indexOf(g.motivo) >= 0;
      var compraPropia = g.emisor === ruc && g.motivo === '02';
      var fin = String(g.fecha).slice(0, 7) === ultimo && Number(String(g.fecha).slice(8, 10)) >= 20;
      if (compra) { o.que = '🛒 Guía de un proveedor sin factura de compra'; o.obs = '¿Falta registrar la compra? ¿Llegó la factura en otro mes?' + (fin ? ' (es de fin de mes: puede facturarse el mes siguiente)' : ''); huerfanas.push(o); }
      else if (venta) { o.que = '💰 Guía emitida sin factura de venta'; o.obs = '¿Falta facturar? Revise si se facturó con otra serie o en otro mes.' + (fin ? ' (es de fin de mes: puede facturarse el mes siguiente)' : ''); huerfanas.push(o); }
      else if (compraPropia) { o.que = '🛒 Guía propia por compra sin factura'; o.obs = 'La empresa trasladó una compra: ¿está registrada la factura del proveedor?'; huerfanas.push(o); }
      else { o.que = '📦 ' + (CG_MOTIVO_[g.motivo] || 'Motivo ' + g.motivo); o.obs = 'Traslado que no va con una factura (es normal para este motivo).'; otras.push(o); }
    } else {
      o.que = '🚛 GRE Transportista sin factura unida';
      o.obs = g.emisor === ruc ? 'La empresa transportó con sus propios medios como transportista: ¿se facturó el flete?' :
        'Del transportista ' + (g.emisorNom || g.emisor) + ': ¿llegó su factura de flete? (o la paga otro)';
      if (g.pagador && g.pagador !== ruc) o.obs = 'El flete lo paga otro (' + g.pagador + '): no tiene por qué llegar a esta empresa.';
      otras.push(o);
    }
  });
  // 6) meses SIN ninguna guía descargada: no se puede decir «falta guía» (lo más probable es que no se bajaron)
  var conGuias = {};
  guias.forEach(function (g) { if (g.fecha) conGuias[String(g.fecha).slice(0, 7)] = 1; });
  res.forEach(function (R) {
    if (!/^❌ Falta guía/.test(R.estado || '') || conGuias[String(R.F.fecha).slice(0, 7)]) return;
    R.estado = '⏳ Sin guías del mes';
    R.obs.unshift('⏳ Ese mes no tiene NINGUNA guía descargada (ni emitida ni recibida): primero descargue las guías del mes (🚚 Guías SUNAT) y vuelva a cruzar.');
  });
  return { filas: res, huerfanas: huerfanas, otras: otras, mesesSinGuias: Object.keys(periodos).filter(function (m) { return !conGuias[m]; }).sort() };
}

/** Observaciones y estado de una factura ya unida. */
function CG_revisar_(R, ruc, cfg, grtDe, fletesPorRuc, vivas, usadas, todas) {
  var F = R.F, o = R.obs;
  var venta = F.lib === 'venta';
  if (R.refsFaltan && R.refsFaltan.length && R.clase !== 'NOTA')
    o.push('ℹ️ La factura cita la(s) guía(s) ' + R.refsFaltan.join(', ') + ' pero no están entre las guías bajadas (¿falta descargarlas o son de otro año?).');
  switch (R.clase) {
    case 'ANULADO': R.estado = '🚫 Anulado'; return;
    case 'NO_APLICA': R.estado = '➖ No requiere'; return;
    case 'SERVICIO': R.estado = R.grr.length ? '⚠️ Revisar' : '➖ No requiere';
      if (R.grr.length) o.push('⚠️ Parece un servicio pero tiene guía: ¿incluye bienes? Revise la clase.'); return;
    case 'SIN_GUIA': R.estado = '➖ No requiere'; o.push('ℹ️ Consumo al paso: normalmente no lleva guía (el bien no se traslada o se consume en el local).'); return;
    case 'ANTICIPO': R.estado = '➖ No requiere';
      o.push('ℹ️ Anticipo: todavía no hay traslado. La factura que entregue el bien (y aplique este anticipo) sí debe tener guía.'); return;
    case 'NOTA':
      var dev = (F.prods || []).some(function (p) { return /DEVOLU/.test(CG_norm_(p.desc)); }) || /DEVOLU|^0?7\b/.test(CG_norm_(F.mod_motivo || ''));
      if (dev) {
        var g6 = vivas.filter(function (g) {
          if (g.tipo !== '09' || g.motivo !== '06') return false;
          var dd = CG_dias_(F.fecha, g.fecha);
          return dd != null && Math.abs(dd) <= 30 && (venta ? g.emisor === F.ruc && g.dest === ruc : g.emisor === ruc && g.dest === F.ruc);
        });
        if (g6.length) { R.grr = g6; R.como = '🔎 Guía por devolución cercana'; R.estado = '✅ Conforme'; o.push('ℹ️ Devolución con guía (motivo 06).'); }
        else { R.estado = '⚠️ Revisar'; o.push('⚠️ La nota parece una DEVOLUCIÓN física: el retorno de los bienes debe ir con guía (motivo 06 Devolución). No se encontró.'); }
      } else { R.estado = '➖ No requiere'; o.push('ℹ️ Nota de ' + (F.tipo === '07' ? 'crédito' : 'débito') + (F.mod ? ' de ' + F.mod : '') + ': ajusta otro comprobante, no lleva guía propia.'); }
      return;
    case 'FLETE': CG_revisarFlete_(R, ruc, cfg, vivas, usadas); return;
  }
  // ===== BIEN
  if (!R.grr.length && (F.tipo === '03' || F.tipo === '12')) {
    R.estado = '➖ No requiere';
    o.push('ℹ️ ' + (F.tipo === '03' ? 'Boleta' : 'Ticket') + ' sin guía: si el cliente se llevó los bienes en el momento, no lleva guía; si la empresa los trasladó, sí debe tenerla.');
    return;
  }
  if (!R.grr.length) {
    R.estado = '❌ Falta guía';
    if (venta) o.push('❌ Venta de bienes sin guía de remisión emitida. Si el cliente recogió en el local con sus propios medios, la guía la emite él (motivo Compra); si no, falta emitirla.');
    else o.push('❌ Compra de bienes sin guía. Pídale al proveedor su GRE Remitente, o si usted trasladó la mercadería, debe existir su propia guía (motivo Compra).');
    if (F.sinDetalle) o.push('ℹ️ No hay detalle de productos (falta el XML/JSON): verifique que no sea un servicio.');
    return;
  }
  var aprox = /Aproximada/.test(R.como);
  R.grr.forEach(function (g) {
    var nom = 'Guía ' + g.serie + '-' + g.numero;
    if (g.baja) o.push('❌ ' + nom + ' está DE BAJA en SUNAT (' + (g.estado || 'anulada') + '): la factura queda sin sustento de traslado.');
    if (venta) {
      if (g.emisor === ruc && ['01', '03', '14'].indexOf(g.motivo) < 0) o.push('⚠️ ' + nom + ': motivo «' + (g.motivoTxt || g.motivo) + '»; para una venta se espera 01 Venta o 03 Venta con entrega a terceros.');
      if (g.emisor === ruc && g.dest && g.dest !== F.ruc && g.motivo !== '03') o.push('⚠️ ' + nom + ': el destinatario (' + (g.destNom || g.dest) + ') no es el cliente de la factura.');
      if (g.emisor === F.ruc && g.motivo !== '02') o.push('ℹ️ ' + nom + ' la emitió el cliente.');
      var ini = g.inicio || g.fecha, d = CG_dias_(ini, F.fecha);
      if (d != null && d > cfg.diasEmision)
        o.push('⚠️ La factura se emitió ' + d + ' días DESPUÉS de iniciado el traslado (' + nom + '). En la venta de bienes la factura se emite cuando se entrega el bien o se cobra, lo que ocurra primero (Reglamento de Comprobantes de Pago, art. 5).');
    } else {
      if (g.emisor === F.ruc && ['01', '03', '14'].indexOf(g.motivo) < 0) o.push('⚠️ ' + nom + ' del proveedor con motivo «' + (g.motivoTxt || g.motivo) + '»; se espera 01 Venta.');
      if (g.emisor === F.ruc && g.dest && g.dest !== ruc && g.motivo !== '03') o.push('⚠️ ' + nom + ': el destinatario (' + (g.destNom || g.dest) + ') no es la empresa. ¿La compra es de otra empresa del grupo?');
      if (g.emisor === ruc && g.motivo !== '02') o.push('⚠️ ' + nom + ' es de la empresa con motivo «' + (g.motivoTxt || g.motivo) + '»; para recoger una compra se usa 02 Compra.');
      if (g.motivo === '03') o.push('ℹ️ ' + nom + ': venta con entrega a terceros (los bienes fueron a otro destinatario por encargo de la empresa).');
    }
    if (g.partidaUb && g.llegadaUb && g.partidaUb === g.llegadaUb && CG_norm_(g.partida) === CG_norm_(g.llegada)) o.push('⚠️ ' + nom + ': punto de partida y de llegada son el mismo.');
    if (g.modal === '02' && !g.m1l) {
      if (!(g.placas || []).length) o.push('⚠️ ' + nom + ': transporte PRIVADO sin placa del vehículo.');
      if (!(g.conductores || []).length) o.push('⚠️ ' + nom + ': transporte PRIVADO sin conductor (DNI y licencia).');
    }
    if (g.modal === '01') {
      if (!g.transp) o.push('⚠️ ' + nom + ': transporte PÚBLICO sin RUC del transportista.');
      var grts = (grtDe[g.serie + '-' + g.numero] || []).filter(function (x) { return !x.ruc || x.ruc === g.emisor; }).map(function (x) { return x.g; });
      grts.forEach(function (t) { if (R.grt.indexOf(t) < 0) R.grt.push(t); });
      if (!R.grt.length) o.push('⚠️ ' + nom + ': transporte PÚBLICO y no se encontró la GRE Transportista de ' + (g.transpNom || g.transp || 'el transportista') +
        '. El transportista también debe emitir su guía (puede que aún no se haya descargado).');
    }
    if (!g.modal && g.m1l) o.push('ℹ️ ' + nom + ': traslado en vehículo M1 o L (no pide placa ni conductor).');
  });
  R.grt.forEach(function (t) {
    if (t.baja) o.push('❌ GRE Transportista ' + t.serie + '-' + t.numero + ' está DE BAJA en SUNAT.');
    (usadas[t.clave] = usadas[t.clave] || []).indexOf(F.clave) < 0 && usadas[t.clave].push(F.clave);
  });
  // ¿quién pagó el flete? → factura de flete del transportista
  if (!venta) {
    var transp = {};
    R.grt.forEach(function (t) { transp[t.emisor] = t; });
    R.grr.forEach(function (g) { if (g.modal === '01' && g.transp) transp[g.transp] = transp[g.transp] || g; });
    Object.keys(transp).forEach(function (rt) {
      var cands = (fletesPorRuc[rt] || []).map(function (x) { return x; });
      if (!cands.length) {
        var paga = transp[rt].pagador;
        if (!paga || paga === ruc) o.push('ℹ️ No hay factura de flete del transportista ' + (transp[rt].transpNom || transp[rt].emisorNom || rt) + ' en las compras (si el flete lo pagó el proveedor, está bien).');
        return;
      }
      cands.sort(function (a, b) { return Math.abs(CG_dias_(F.fecha, a.F.fecha) || 999) - Math.abs(CG_dias_(F.fecha, b.F.fecha) || 999); });
      var ex = cands.filter(function (c) { return c.grt.some(function (t) { return R.grt.indexOf(t) >= 0; }) || c.grr.some(function (g) { return R.grr.indexOf(g) >= 0; }); });
      var usa = ex.length ? ex : cands.filter(function (c) { var d = CG_dias_(F.fecha, c.F.fecha); return d != null && Math.abs(d) <= cfg.diasFlete; }).slice(0, 1);
      usa.forEach(function (c) { R.fletes.push({ id: c.F.serie + '-' + c.F.numero, exacta: ex.indexOf(c) >= 0, clave: c.F.clave }); });
    });
  }
  var cmp = CG_comparar_(F, R.grr, cfg);
  R.cant = cmp.cant; R.cob = cmp.cobertura;
  cmp.obs.forEach(function (x) { o.push(x); });
  if (R.grr.length > 1) o.push('ℹ️ ' + R.grr.length + ' guías para esta factura (entregas en varios envíos).');
  var compartida = R.grr.filter(function (g) { return (usadas[g.clave] || []).length > 1; });
  if (compartida.length) o.push('ℹ️ La guía ' + compartida.map(function (g) { return g.serie + '-' + g.numero; }).join(', ') + ' sustenta también otra(s) factura(s).');
  var graves = o.some(function (x) { return /^❌/.test(x); }), avisos = o.some(function (x) { return /^⚠️/.test(x); });
  R.estado = graves ? '❌ Guía con problemas' : avisos ? '⚠️ Revisar' : aprox ? '🔎 Aproximada' : '✅ Conforme';
}

/** Factura de flete (servicio de transporte): sus GRE Transportista y la detracción. */
function CG_revisarFlete_(R, ruc, cfg, vivas, usadas) {
  var F = R.F, o = R.obs;
  if (F.lib === 'compra') {
    if (!R.grt.length) {
      var cand = vivas.filter(function (g) {
        if (g.tipo !== '31' || g.emisor !== F.ruc) return false;
        if ((usadas[g.clave] || []).length) return false;
        var d = CG_dias_(F.fecha, g.fecha);
        return d != null && d <= 5 && d >= -cfg.diasFlete;
      });
      if (cand.length) { R.grt = cand; R.como = R.como || '🔎 Aproximada: GRE Transportista del mismo transportista (hasta ' + cfg.diasFlete + ' días antes)'; }
    }
    R.grt.forEach(function (g) { (usadas[g.clave] = usadas[g.clave] || []).push(F.clave); });
    if (!R.grt.length && !R.grr.length) o.push('⚠️ Flete sin GRE Transportista del transportista: todo transporte público de bienes va con su guía (puede que aún no se haya descargado).');
    var tot = Math.abs(Number(F.total) || 0);
    if (tot > cfg.topeDetFlete && !F.det) o.push('⚠️ Flete de S/ ' + CG_r2_(tot) + ' sin detracción registrada: el transporte de carga mayor a S/ ' + cfg.topeDetFlete + ' está sujeto a detracción (4%).');
    if (R.grt.length > 1) o.push('ℹ️ Une ' + R.grt.length + ' guías del transportista (flete por varios viajes).');
  } else {
    o.push('ℹ️ La empresa facturó un flete: debe existir su GRE Transportista como transportista.');
    var propias = vivas.filter(function (g) { var d = CG_dias_(F.fecha, g.fecha); return g.tipo === '31' && g.emisor === ruc && d != null && d <= 5 && d >= -cfg.diasFlete; });
    if (!R.grt.length && propias.length) { R.grt = propias; R.como = '🔎 Aproximada: GRE Transportista propias cercanas'; }
    if (!R.grt.length) o.push('⚠️ No se encontró una GRE Transportista emitida por la empresa para este flete.');
  }
  var graves = o.some(function (x) { return /^❌/.test(x); }), avisos = o.some(function (x) { return /^⚠️/.test(x); });
  R.estado = graves ? '❌ Guía con problemas' : avisos ? '⚠️ Revisar' : /Aproximada/.test(R.como) ? '🔎 Aproximada' : '✅ Conforme';
}

if (typeof module !== 'undefined') module.exports = { CG_cruzar_: CG_cruzar_, CG_clase_: CG_clase_, CG_comparar_: CG_comparar_, CG_um_: CG_um_, CG_sn_: CG_sn_, CG_DEF_: CG_DEF_ };
