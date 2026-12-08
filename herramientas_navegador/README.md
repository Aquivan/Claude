# Herramientas de navegador (RESERVA)

Caja de herramientas para **investigar pantallas nuevas de SUNAT** cuando se quiera
convertir una consulta al método **directo** (sin navegador).

**No son parte de ninguna descarga ni de los workflows de producción.** Hoy las descargas
(facturas, CRE, SIRE/Kontaflux, notificaciones, honorarios, detracciones y declaraciones)
funcionan **100 % directas, sin navegador**. Esto se guarda solo como referencia y como
llave para el día que SUNAT saque una pantalla nueva que convenga pasar a directo.

Todas **solo LEEN** y van con los datos enmascarados (nunca imprimen claves, montos ni RUC
de terceros). Necesitan Chrome (Playwright) y las claves por variables de entorno
`SUNAT_RUC`, `SUNAT_USUARIO`, `SUNAT_CLAVE`. Se corren **a mano**, nunca solas.

## Qué hay

| Archivo | Para qué sirve |
|---|---|
| `detracciones_explorar.py` | Recorre el menú SOL de la Plataforma Única y abre opciones, para hallar el **código** de una consulta. |
| `declaraciones_explorar.py` | Igual, para el menú de Declaraciones y Pagos. |
| `detracciones_espiar_token.py` | Observa **cómo nace el token** y qué dirección/cabecera manda la pantalla al pedir los datos (para replicarlo sin navegador). |
| `declaraciones_espiar.py` | Igual, para declaraciones: mira el POST a `factoriaConsulta` y cómo baja el PDF. |
| `motor_decla_navegador.py` | Motor de navegador (entrar a SOL + manejar el formulario) que usa `declaraciones_espiar.py`. No se corre solo. |

## Cómo usarlas (a mano)

```bash
pip install playwright==1.47.0 && python -m playwright install --with-deps chromium
export SUNAT_RUC=... SUNAT_USUARIO=... SUNAT_CLAVE=...

python herramientas_navegador/detracciones_explorar.py --modo menu
python herramientas_navegador/detracciones_espiar_token.py --codigo 55.2.1.1.4 --periodo 202610
python herramientas_navegador/declaraciones_explorar.py --modo menu
python herramientas_navegador/declaraciones_espiar.py
```

## Receta para pasar una pantalla nueva a "directo"

1. `..._explorar.py --modo menu` → ubicar el **código** de la opción.
2. `..._espiar...py` → ver la **dirección (URL)**, el **cuerpo** y las **cabeceras** que manda
   la pantalla, y de dónde sale el token/cookies.
3. Replicar ese pedido con `requests`/`urllib` reutilizando la sesión SOL (ver la clase
   `Sol` en `retenciones/scripts/descargar_cre.py` y los `ConsultaDirecta` de cada proyecto).
