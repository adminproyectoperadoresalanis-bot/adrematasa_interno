# ##########################################################################
# PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
# RUTA:     /workspaces/adrematasa_interno/scripts/agregar_regla_demoras_viajes.py
# ##########################################################################
# Atención al Cliente › Demoras LW (2026-12-09). En firestore.rules, la regla
# atencion_cliente permite un documento nuevo: demorasViajes (viajes de
# Seguimiento › Terminados que se van acumulando por id de viaje).
# No cambia nada más. Se corre desde la RAÍZ del repo:
#   python3 scripts/agregar_regla_demoras_viajes.py
import sys

RUTA = "firestore.rules"
VIEJO = "'demorasCaptura', 'demorasParametros']"
NUEVO = "'demorasCaptura', 'demorasParametros', 'demorasViajes']"

try:
    texto = open(RUTA, encoding="utf-8").read()
except FileNotFoundError:
    print("ERROR: no encontré firestore.rules. ¿Estás en la raíz del repo?")
    sys.exit(1)
if NUEVO in texto:
    print("YA_EXISTE: la regla ya permitía demorasViajes. No se cambió nada.")
    sys.exit(0)
if texto.count(VIEJO) != 1:
    print("ERROR: no encontré la regla de Demoras LW (¿corriste agregar_regla_demoras_lw.py?). No se cambió nada.")
    sys.exit(1)
open(RUTA, "w", encoding="utf-8").write(texto.replace(VIEJO, NUEVO))
print("OK: firestore.rules listo (demorasViajes).")
