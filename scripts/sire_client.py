"""
sire_client.py
Cliente de la API SIRE de SUNAT. Corre dentro de GitHub Actions (no Apps
Script) por velocidad y para mantener todo el proyecto en un solo lugar.

Contiene los mismos detalles reales descubiertos por depuracion contra
produccion que ya estaban documentados en la version de Apps Script:

  - El header Accept debe ser "*/*" al descargar el archivo binario; con
    "application/json" SUNAT responde 422 "El archivo solicitado no existe"
    aunque el archivo SI exista.
  - El manual vigente (v30, jun-2026) exige perTributario, codProceso y
    numTicket como parametros OBLIGATORIOS al descargar el archivo - el
    manual viejo (v22) solo documentaba 3 parametros y sin los otros 3
    SUNAT responde 200 con el archivo vacio (0 bytes).
  - Compras (RCE) usa un endpoint dedicado distinto al de Ventas (RVIE), y
    el codProceso real que funciona es 70, no 00/01/02 como dice el manual.
  - codOrigen debe ser "2", no "1" (el manual viejo lo tenia mal).
  - El estado "terminado" del ticket se detecta por texto en la
    descripcion, no por el codigo numerico documentado (que esta mal).

Manual de referencia (usar siempre la version vigente): https://cpe.sunat.gob.pe/node/158
"""
import argparse
import http.client
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

TOKEN_URL = "https://api-seguridad.sunat.gob.pe/v1/clientessol/{client_id}/oauth2/token/"
SIRE_BASE = "https://api-sire.sunat.gob.pe/v1/contribuyente/migeigv/libros"
COD_LIBRO_RVIE = "140000"
COD_LIBRO_RCE = "080000"
DEFAULT_TIMEOUT = 25  # Segundos por peticion para evitar cuelgues prolongados de socket

# Paciencia con SUNAT cuando esta lenta (ver esperar_ticket / descargar_archivo).
# "larga" (por defecto): la descarga diaria, que puede esperar. "corta": el
# reporte rapido (sire-solo-reporte.yml, varios meses en un job de 45 min).
_CORTA = os.environ.get("SIRE_PACIENCIA", "").strip().lower() == "corta"
ESPERA_TICKET_MIN = 6 if _CORTA else 20
ESPERAS_DESCARGA_SEG = (8, 15, 30) if _CORTA else (15, 30, 60, 90, 120, 180)


def autenticar(cfg, reintentos=4):
    url = TOKEN_URL.format(client_id=cfg["client_id"])
    payload = urllib.parse.urlencode({
        "grant_type": "password",
        "scope": "https://api-sire.sunat.gob.pe",
        "client_id": cfg["client_id"],
        "client_secret": cfg["client_secret"],
        "username": cfg["ruc"] + cfg["usuario_sol"],
        "password": cfg["clave_sol"],
    }).encode("utf-8")

    ultimo_error = None
    for intento in range(1, reintentos + 1):
        req = urllib.request.Request(
            url, data=payload, method="POST",
            headers={"Content-Type": "application/x-www-form-urlencoded"}
        )
        try:
            with urllib.request.urlopen(req, timeout=DEFAULT_TIMEOUT) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if "access_token" not in data:
                raise RuntimeError(f"Respuesta de autenticacion sin access_token: {data}")
            return data["access_token"]
        except urllib.error.HTTPError as e:
            if e.code in (400, 401):
                # Error de credenciales no recuperable con reintentos
                raise RuntimeError(f"Credenciales SUNAT rechazadas ({e.code}): {e.read()[:500]}")
            ultimo_error = f"HTTP {e.code}: {e.read()[:200]}"
        except (urllib.error.URLError, TimeoutError, socket.timeout, ConnectionResetError, http.client.RemoteDisconnected) as e:
            ultimo_error = f"Error de red / Timeout ({e})"
        except Exception as e:
            ultimo_error = str(e)

        if intento < reintentos:
            espera = intento * 3  # 3s, 6s, 9s (reintento rapido e inteligente sin largas esperas)
            print(f"AVISO: Fallo conexion con servidor de autenticacion SUNAT ({ultimo_error}). "
                  f"Reintentando en {espera}s (intento {intento + 1}/{reintentos})...")
            time.sleep(espera)

    raise RuntimeError(f"No se pudo autenticar contra SUNAT tras {reintentos} intentos. Ultimo error: {ultimo_error}")


def sire_get(url, params, token, accept="application/json", intentos=4):
    qs = urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
    url_completa = f"{url}?{qs}" if qs else url
    req = urllib.request.Request(url_completa, headers={
        "Content-Type": "application/json",
        "Accept": accept,
        "Authorization": f"Bearer {token}",
    })

    ultimo_error = None
    for intento in range(1, intentos + 1):
        try:
            return urllib.request.urlopen(req, timeout=DEFAULT_TIMEOUT)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                espera = 10 * intento  # 10s, 20s, 30s
                print(f"AVISO: Limite 429 alcanzado en SUNAT. Esperando {espera}s (intento {intento}/{intentos})...")
                time.sleep(espera)
                continue
            elif e.code in (500, 502, 503, 504):
                ultimo_error = f"HTTP {e.code} (error temporal del servidor SUNAT)"
                espera = intento * 3  # 3s, 6s, 9s
                print(f"AVISO: Servidor SUNAT devolvio error temporal {e.code}. Reintentando en {espera}s (intento {intento}/{intentos})...")
                time.sleep(espera)
                continue
            else:
                detalle = e.read()[:300]
                raise RuntimeError(f"Error SUNAT {e.code} en {url_completa}: {detalle}")
        except (urllib.error.URLError, TimeoutError, socket.timeout, ConnectionResetError, http.client.RemoteDisconnected) as e:
            ultimo_error = f"Error de red / Timeout ({e})"
            if intento < intentos:
                espera = intento * 3  # 3s, 6s, 9s
                print(f"AVISO: Timeout/fallo de red en llamada a SUNAT ({e}). Reintentando en {espera}s (intento {intento + 1}/{intentos})...")
                time.sleep(espera)
                continue
        except Exception as e:
            ultimo_error = str(e)
            if intento < intentos:
                time.sleep(intento * 3)
                continue

    raise RuntimeError(f"Error comunicando con SUNAT en {url_completa} tras {intentos} intentos. Ultimo error: {ultimo_error}")


def solicitar_descarga_rvie(token, periodo, cod_tipo_archivo="0", cod_proceso="23"):
    url = f"{SIRE_BASE}/rvierce/gestionlibro/web/registroslibros/descarga"
    data = json.loads(sire_get(url, {
        "perTributario": periodo, "codOrigenEnvio": "2",
        "codTipoArchivo": cod_tipo_archivo, "codProceso": cod_proceso,
        "codLibro": COD_LIBRO_RVIE,
    }, token).read())
    return data["numTicket"]


def solicitar_descarga_rce(token, periodo, cod_tipo_archivo="0", cod_proceso="70", cod_moneda="PEN"):
    url = f"{SIRE_BASE}/rce/ajustesposteriores/web/ajustesposteriores/{periodo}/solicitardescarga"
    data = json.loads(sire_get(url, {
        "codTipoArchivo": cod_tipo_archivo, "codMoneda": cod_moneda,
        "codProceso": cod_proceso, "codOrigen": "2", "lisPeriodos": periodo,
    }, token).read())
    return data["numTicket"]


def solicitar_propuesta_rvie(token, periodo, cod_tipo_archivo="0"):
    url = f"{SIRE_BASE}/rvie/propuesta/web/propuesta/{periodo}/exportapropuesta"
    data = json.loads(sire_get(url, {"codTipoArchivo": cod_tipo_archivo}, token).read())
    return data["numTicket"]


def solicitar_propuesta_rce(token, periodo, cod_tipo_archivo="0"):
    url = f"{SIRE_BASE}/rce/propuesta/web/propuesta/{periodo}/exportacioncomprobantepropuesta"
    data = json.loads(sire_get(url, {"codTipoArchivo": cod_tipo_archivo, "codOrigenEnvio": "2"}, token).read())
    return data["numTicket"]


def consultar_periodos(token, cod_libro):
    url = f"{SIRE_BASE}/rvierce/padron/web/omisos/{cod_libro}/periodos"
    data = json.loads(sire_get(url, {}, token).read())
    estados = {}
    for ejercicio in data or []:
        for p in ejercicio.get("lisPeriodos", []):
            estados[p["perTributario"]] = p.get("desEstado", "")
    return estados


def periodo_presentado(token, periodo, cod_libro):
    estados = consultar_periodos(token, cod_libro)
    estado = estados.get(periodo, "").strip().lower()
    return estado.startswith("presentado")


def consultar_estado_ticket(token, num_ticket, periodo):
    url = f"{SIRE_BASE}/rvierce/gestionprocesosmasivos/web/masivo/consultaestadotickets"
    data = json.loads(sire_get(url, {
        "perIni": periodo, "perFin": periodo, "page": 1, "perPage": 50, "numTicket": num_ticket,
    }, token).read())
    for r in data.get("registros", []):
        if r.get("numTicket") == num_ticket or r.get("detalleTicket", {}).get("numTicket") == num_ticket:
            return r
    return None


def esperar_ticket(token, num_ticket, periodo, max_minutos=None):
    """Espera a que SUNAT termine de armar el reporte del ticket.

    De madrugada (1-3 a. m. de Lima) SUNAT tarda mucho mas en procesar los
    tickets: el 2026-11-05 seis de siete empresas se cortaron porque el
    limite viejo (40 x 8 s = 5 min 20 s) se agotaba con el ticket todavia
    "en proceso", y el reintento pedia OTRO ticket que volvia a la cola.
    Ahora se espera el MISMO ticket hasta max_minutos, con pausas que crecen
    (8 s -> 60 s) para no saturar a SUNAT, y un error 500/red al consultar el
    estado no corta la espera (se vuelve a consultar en la siguiente vuelta).
    """
    max_minutos = max_minutos or ESPERA_TICKET_MIN
    limite = time.time() + max_minutos * 60
    intervalo = 8
    consultas = 0
    ultimo_error = None
    while True:
        consultas += 1
        try:
            registro = consultar_estado_ticket(token, num_ticket, periodo)
            ultimo_error = None
        except RuntimeError as e:
            # Error SUNAT 4xx real (credenciales, parametros): no se arregla esperando.
            if str(e).startswith("Error SUNAT 4"):
                raise
            registro = None
            ultimo_error = e
            print(f"AVISO: no se pudo consultar el ticket {num_ticket} ({e}). Se vuelve a consultar...")
        if registro is not None:
            detalle = registro.get("detalleTicket", {}) or {}
            desc = f"{detalle.get('desEstadoEnvio', '')} {registro.get('desEstadoProceso', '')}".lower()

            if "error" in desc:
                raise RuntimeError(f"SUNAT reporto error procesando el ticket {num_ticket}: {registro}")
            if "terminado" in desc:
                archivos = registro.get("archivoReporte") or detalle.get("archivoReporte") or []
                return [{
                    "nombre": a["nomArchivoReporte"],
                    "codTipoArchivo": a.get("codTipoAchivoReporte") or a.get("codTipoArchivoReporte"),
                    "perTributario": registro.get("perTributario", periodo),
                    "codProceso": registro.get("codProceso"),
                    "numTicket": registro.get("numTicket", num_ticket),
                } for a in archivos if a.get("nomArchivoReporte")]
        if time.time() + intervalo > limite:
            break
        if consultas % 10 == 0:
            print(f"Ticket {num_ticket}: SUNAT sigue procesando ({consultas} consultas). Se sigue esperando...")
        time.sleep(intervalo)
        intervalo = min(60, intervalo + 4)
    extra = f" Ultimo error al consultar: {ultimo_error}" if ultimo_error else ""
    raise RuntimeError(f"Timeout esperando el ticket {num_ticket} (sigue en proceso en SUNAT "
                       f"tras {max_minutos} min y {consultas} consultas).{extra}")


def descargar_archivo(token, archivo, cod_libro, esperas_seg=None):
    """Baja el archivo de un ticket ya terminado.

    El 2026-11-05 (1-2 a. m. de Lima) SUNAT respondio HTTP 500 a la descarga
    de archivos de tickets YA terminados durante ~1-2 min seguidos; el limite
    viejo (3 intentos con 8 s de pausa) se rendia antes de que SUNAT se
    recuperara. Ahora se insiste sobre el MISMO archivo ~8 min en total, con
    pausas crecientes, antes de rendirse.
    """
    url = f"{SIRE_BASE}/rvierce/gestionprocesosmasivos/web/masivo/archivoreporte"
    params = {
        "nomArchivoReporte": archivo["nombre"],
        "codTipoArchivoReporte": archivo["codTipoArchivo"],
        "codLibro": cod_libro,
        "perTributario": archivo["perTributario"],
        "codProceso": archivo["codProceso"],
        "numTicket": archivo["numTicket"],
    }
    esperas_seg = esperas_seg or ESPERAS_DESCARGA_SEG
    ultimo_error = None
    intentos = len(esperas_seg) + 1
    for n in range(1, intentos + 1):
        try:
            resp = sire_get(url, params, token, accept="*/*")
            contenido = resp.read()
            if len(contenido) > 0:
                return contenido
            ultimo_error = RuntimeError("SUNAT devolvio el archivo vacio (0 bytes)")
        except Exception as e:
            ultimo_error = e
        if n < intentos:
            espera = esperas_seg[n - 1]
            print(f"AVISO: no se pudo bajar '{archivo['nombre']}' (intento {n}/{intentos}). "
                  f"Se reintenta en {espera}s...")
            time.sleep(espera)
    raise RuntimeError(f"No se pudo descargar '{archivo['nombre']}' tras {intentos} intentos. "
                        f"Ultimo error: {ultimo_error}")


def descargar_periodo(token, periodo, tipo, formato="txt"):
    """tipo: 'venta' | 'compra'. Devuelve lista de (nombre_limpio, bytes)."""
    cod_tipo_archivo = "1" if formato == "csv" else "0"
    cod_libro = COD_LIBRO_RVIE if tipo == "venta" else COD_LIBRO_RCE

    def pedir_propuesta():
        return (solicitar_propuesta_rvie(token, periodo, cod_tipo_archivo) if tipo == "venta"
                else solicitar_propuesta_rce(token, periodo, cod_tipo_archivo))

    def pedir_oficial():
        return (solicitar_descarga_rvie(token, periodo, cod_tipo_archivo) if tipo == "venta"
                else solicitar_descarga_rce(token, periodo, cod_tipo_archivo))

    def es_error_sin_comprobantes(e):
        # SUNAT devuelve varios codigos distintos para decir lo mismo: "este
        # RUC no tiene comprobantes de este tipo en este periodo" (nada raro,
        # pasa seguido a mitad de mes, con RUCs de poco movimiento, o con el
        # primer periodo de un rango largo que todavia no tenia operaciones).
        # NO es un error real, en ninguno de los 2 puntos donde puede salir
        # (al pedir la descarga/ticket, o al consultar su estado):
        #   - 1070 "No se ha encontrado informacion de comprobantes..."
        #   - 1815 "No existen documentos para exportar." (confirmado real:
        #     EMPRESA D 20999000204 y EMPRESA E 20999000205, periodo 202601, venta,
        #     corrida del 2026-08-21 -- tumbaba el job entero por esto).
        texto = str(e)
        return any(marca in texto for marca in (
            "1070", "No se ha encontrado",
            "1815", "No existen documentos para exportar",
        ))

    usar_oficial = periodo_presentado(token, periodo, cod_libro)
    # modo_efectivo: de donde salieron realmente los archivos devueltos (no
    # necesariamente igual a usar_oficial, por el fallback de abajo). None si
    # termino sin archivos (periodo vacio, no hay nada que rotular).
    modo_efectivo = "oficial" if usar_oficial else "propuesta"
    try:
        num_ticket = pedir_oficial() if usar_oficial else pedir_propuesta()
        archivos = esperar_ticket(token, num_ticket, periodo)
    except RuntimeError as e:
        if not es_error_sin_comprobantes(e):
            raise
        if usar_oficial:
            # SUNAT a veces marca el periodo como "presentado" en el padron
            # pero el libro oficial todavia no tiene comprobantes generados.
            # En ese caso se cae a la propuesta como respaldo, igual que si
            # no estuviera presentado, sin reemplazar el intento oficial
            # cuando este SI tiene datos.
            print(f"AVISO: periodo {periodo} figura como presentado pero la descarga "
                  f"oficial de {tipo} no tiene comprobantes; se usa la propuesta como respaldo.")
            modo_efectivo = "propuesta"
            try:
                num_ticket = pedir_propuesta()
                archivos = esperar_ticket(token, num_ticket, periodo)
            except RuntimeError as e2:
                if not es_error_sin_comprobantes(e2):
                    raise
                print(f"AVISO: {periodo}/{tipo} no tiene comprobantes ni en oficial ni en "
                      "propuesta -- se trata como periodo vacio (0 comprobantes), no como error.")
                archivos = []
                modo_efectivo = None
        else:
            # Ya se estaba pidiendo la propuesta directamente (periodo no
            # presentado) y SUNAT confirma que no hay comprobantes: periodo
            # vacio, no hay a que otro endpoint caer.
            print(f"AVISO: {periodo}/{tipo} no tiene comprobantes en la propuesta -- "
                  "se trata como periodo vacio (0 comprobantes), no como error.")
            archivos = []
            modo_efectivo = None

    resultado = []
    for archivo in archivos:
        contenido = descargar_archivo(token, archivo, cod_libro)
        nombre = archivo["nombre"].split("__")[-1] if "__" in archivo["nombre"] else archivo["nombre"]
        resultado.append((nombre, contenido))
    return resultado, modo_efectivo


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ruc", required=True)
    ap.add_argument("--usuario-sol", required=True)
    ap.add_argument("--clave-sol", required=True)
    ap.add_argument("--client-id", required=True)
    ap.add_argument("--client-secret", required=True)
    ap.add_argument("--periodo", required=True, help="AAAAMM, ej. 202608")
    ap.add_argument("--tipo", choices=["venta", "compra"], required=True)
    ap.add_argument("--formato", choices=["txt", "csv"], default="txt")
    ap.add_argument("--out-dir", default="sire")
    args = ap.parse_args()

    import os
    os.makedirs(args.out_dir, exist_ok=True)

    print(f"Autenticando contra SUNAT (RUC {args.ruc})...")
    token = autenticar({
        "ruc": args.ruc, "usuario_sol": args.usuario_sol, "clave_sol": args.clave_sol,
        "client_id": args.client_id, "client_secret": args.client_secret,
    })
    print("Token OK. Solicitando descarga...")

    archivos, modo = descargar_periodo(token, args.periodo, args.tipo, args.formato)
    if not archivos:
        # SUNAT confirmo que no hay comprobantes de este tipo en este periodo
        # (0 comprobantes es un resultado valido, no un error) -- se sale sin
        # escribir ningun archivo y con exit 0, para que el resto del
        # pipeline lo trate como "periodo vacio" en vez de cortar todo el job.
        print(f"SUNAT confirma que no hay comprobantes de {args.tipo} en el periodo "
              f"{args.periodo}. No se escribe ningun archivo (periodo vacio, no es un error).")
        return

    for nombre, contenido in archivos:
        ruta = os.path.join(args.out_dir, nombre)
        with open(ruta, "wb") as f:
            f.write(contenido)
        print(f"OK: {ruta} ({len(contenido)} bytes)")

    # Linea de salida FIJA y facil de "grep-ear" desde el workflow (ver paso
    # "Guardar copia historica del periodo"), para saber sin ambiguedad si lo
    # que se acaba de descargar es la propuesta o el registro ya presentado.
    print(f"MODO_DESCARGA={modo}")


if __name__ == "__main__":
    main()
