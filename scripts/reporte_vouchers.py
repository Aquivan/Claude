"""📊 Reporte de vouchers en Excel con la IMAGEN de cada voucher dentro de su celda (proyecto Cobranzas:
cobranzas/telegram/TG_ReporteVouchers.js + .github/workflows/reporte-vouchers.yml).

El bot de Telegram / WhatsApp deja un «lote»; este robot le pide (canal=gh, accion rvo_datos) las filas filtradas de la hoja
Sistema de Vouchers, el archivo de Drive de cada voucher y un permiso temporal de Drive (enmascarado). Baja cada foto (o la
página del PDF de ese voucher), arma el Excel con openpyxl (la imagen anclada a su celda y del tamaño de la celda) y lo sube
a Drive («Reportes de vouchers»); luego avisa (rvo_fin) y el bot lo manda al chat. No guarda nada en el repositorio.
"""
import io
import json
import os
import sys
import tempfile
import time
import urllib.request

ALTO_FILA_PT = 105          # alto de la fila con imagen (puntos)
ANCHO_COL_IMG = 26          # ancho de la columna de imagen (caracteres)
MAX_IMG_PX = (180, 138)     # la imagen entra en la celda


def bot(cuerpo):
    url = os.environ["BOT_URL"]
    cuerpo = dict(cuerpo, run=os.environ.get("GITHUB_RUN_ID", ""), lote=os.environ["LOTE"])
    req = urllib.request.Request(url + ("&" if "?" in url else "?") + "canal=gh", data=json.dumps(cuerpo).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=300) as r:
        return json.loads(r.read().decode() or "{}")


def drive(token, metodo, url, datos=None, cabeceras=None):
    h = {"Authorization": "Bearer " + token}
    h.update(cabeceras or {})
    req = urllib.request.Request(url, data=datos, headers=h, method=metodo)
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read(), r.headers


def imagen_de(token, info, cache):
    """PNG/JPEG (bytes) del voucher: la foto, o la página del PDF de donde salió."""
    from PIL import Image
    fid = info["id"]
    if fid not in cache:
        datos, _ = drive(token, "GET", "https://www.googleapis.com/drive/v3/files/%s?alt=media&supportsAllDrives=true" % fid)
        cache[fid] = datos
    datos = cache[fid]
    if "pdf" in (info.get("mime") or "").lower() or datos[:4] == b"%PDF":
        import fitz  # PyMuPDF
        doc = fitz.open(stream=datos, filetype="pdf")
        pag = max(1, min(int(info.get("pag") or 1), doc.page_count)) - 1
        pix = doc[pag].get_pixmap(dpi=90)
        im = Image.open(io.BytesIO(pix.tobytes("png")))
    else:
        im = Image.open(io.BytesIO(datos))
    im = im.convert("RGB")
    im.thumbnail((900, 900))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=72)
    return out.getvalue()


def armar_excel(d, token, ruta):
    from openpyxl import Workbook
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    from PIL import Image

    wb = Workbook()
    ws = wb.active
    ws.title = "Vouchers"
    cols = d["cols"] + ["Fila en la hoja"]
    ws.append(cols)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1A237E")
        c.alignment = Alignment(wrap_text=True, vertical="center")
    ws.freeze_panes = "A2"
    i_img = d.get("iImg", -1)
    cache, n_img, t0 = {}, 0, time.time()
    for k, fila in enumerate(d["filas"]):
        r = k + 2
        ws.append(list(fila) + [d["origen"][k]])
        for c in ws[r]:
            c.alignment = Alignment(wrap_text=True, vertical="top")
        info = d["imgs"][k] if k < len(d["imgs"]) else None
        if i_img >= 0 and info:
            try:
                b = imagen_de(token, info, cache)
                im = Image.open(io.BytesIO(b))
                esc = min(MAX_IMG_PX[0] / im.width, MAX_IMG_PX[1] / im.height, 1)
                xi = XLImage(io.BytesIO(b))
                xi.width, xi.height = int(im.width * esc), int(im.height * esc)
                ws.add_image(xi, "%s%d" % (get_column_letter(i_img + 1), r))
                ws.row_dimensions[r].height = ALTO_FILA_PT
                n_img += 1
            except Exception as e:  # noqa: BLE001
                ws.cell(row=r, column=i_img + 1, value="(sin imagen: %s)" % str(e)[:60])
        if k % 25 == 0:
            print("Fila %d de %d · %d imágenes · %d s" % (k + 1, len(d["filas"]), n_img, time.time() - t0))
    for j, nombre in enumerate(cols):
        ancho = ANCHO_COL_IMG if j == i_img else min(45, max(10, len(str(nombre)) + 2,
                                                              *[len(str(f[j])) * 0.9 for f in d["filas"][:200] if j < len(f)] or [10]))
        ws.column_dimensions[get_column_letter(j + 1)].width = ancho
    ws.auto_filter.ref = ws.dimensions
    wb.save(ruta)
    return n_img


def main():
    t0 = time.time()
    try:
        d = bot({"accion": "rvo_datos"})
        if not d.get("ok"):
            raise RuntimeError(d.get("error") or "el bot no entregó los datos")
        print("::add-mask::" + d["drive"])
        print("Filas: %d · columnas: %d · con imagen: %s" % (len(d["filas"]), len(d["cols"]), d.get("iImg", -1) >= 0))
        with tempfile.TemporaryDirectory() as tmp:
            ruta = os.path.join(tmp, "reporte.xlsx")
            n_img = armar_excel(d, d["drive"], ruta)
            peso = os.path.getsize(ruta)
            mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            meta = json.dumps({"name": d["titulo"] + ".xlsx", "parents": [d["carpeta"]], "mimeType": mime}).encode()
            _, cab = drive(d["drive"], "POST", "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true", meta,
                           {"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mime, "X-Upload-Content-Length": str(peso)})
            with open(ruta, "rb") as fh:
                cuerpo, _ = drive(d["drive"], "PUT", cab["Location"], fh, {"Content-Type": mime, "Content-Length": str(peso)})
            fid = json.loads(cuerpo.decode() or "{}").get("id")
            if not fid:
                raise RuntimeError("Drive no devolvió el archivo subido")
        print("Excel subido: %.1f MB · %d imágenes · %d s" % (peso / 1048576, n_img, time.time() - t0))
        bot({"accion": "rvo_fin", "ok": True, "id": fid, "imgs": n_img, "seg": int(time.time() - t0)})
        return 0
    except Exception as e:  # noqa: BLE001
        msg = str(e)[:300]
        print("::error::" + msg)
        try:
            bot({"accion": "rvo_fin", "ok": False, "error": msg})
        except Exception:  # noqa: BLE001
            pass
        return 1


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--fallo":
        try:
            bot({"accion": "rvo_fin", "ok": False, "error": sys.argv[2]})
        except Exception:  # noqa: BLE001
            pass
        sys.exit(0)
    sys.exit(main())
