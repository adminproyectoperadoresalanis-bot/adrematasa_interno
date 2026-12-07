# ##########################################################################
# PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
# RUTA:     /workspaces/adrematasa_interno/scripts/agregar_regla_demoras_lw.py
# ##########################################################################
# Atención al Cliente › Demoras LW (2026-12-07). En firestore.rules, la regla
# atencion_cliente permite tres documentos nuevos: demoras (último pegado),
# demorasCaptura (factura, revisado, estatus y observaciones por caja) y
# demorasParametros (horas libres, $ por día, litros por hora, precio diésel).
# No cambia nada más. Se corre desde la RAÍZ del repo:
#   python3 scripts/agregar_regla_demoras_lw.py
import sys

RUTA = "firestore.rules"
VIEJO = "id in ['despacho', 'transito', 'cliente', 'clientes', 'paradas']"
NUEVO = "id in ['despacho', 'transito', 'cliente', 'clientes', 'paradas', 'demoras', 'demorasCaptura', 'demorasParametros']"

try:
    texto = open(RUTA, encoding="utf-8").read()
except FileNotFoundError:
    print("ERROR: no encontré firestore.rules. ¿Estás en la raíz del repo?")
    sys.exit(1)
if NUEVO in texto:
    print("YA_EXISTE: la regla ya permitía Demoras LW. No se cambió nada.")
    sys.exit(0)
if texto.count(VIEJO) != 1:
    print("ERROR: no encontré la regla de atencion_cliente (¿ya corriste agregar_atencion_cliente.py?). No se cambió nada.")
    sys.exit(1)
open(RUTA, "w", encoding="utf-8").write(texto.replace(VIEJO, NUEVO))
print("OK: firestore.rules listo (Demoras LW).")
