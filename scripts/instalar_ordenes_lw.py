# ##########################################################################
# PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
# RUTA:     /workspaces/adrematasa_interno/scripts/instalar_ordenes_lw.py
# ##########################################################################
# Órdenes LW desde Outlook (2026-12-17). Hace dos cambios y nada más:
#  1) firestore.rules: colección ordenes_lw = solo lectura para usuarios con
#     sesión (Demoras LW). La escribe únicamente la Cloud Function.
#     config_macros no se abre (queda cerrada para el navegador).
#  2) functions/index.js: exporta recibirCorreoLW desde functions/correoLW.cjs
#     (sirve igual si index.js usa require o import).
# Se corre desde la RAÍZ del repo:
#   python3 scripts/instalar_ordenes_lw.py
import os, re, sys

def leer(ruta):
    try:
        return open(ruta, encoding="utf-8").read()
    except FileNotFoundError:
        print(f"ERROR: no encontré {ruta}. ¿Estás en la raíz del repo?"); sys.exit(1)

# ---- 1) reglas
REGLAS = "firestore.rules"
BLOQUE = """
    // Órdenes LW capturadas desde Outlook (Cloud Function recibirCorreoLW, 2026-12-17)
    match /ordenes_lw/{ordenId} {
      allow read: if request.auth != null;
      allow write: if false;
    }
"""
t = leer(REGLAS)
if "match /ordenes_lw/" in t:
    print("YA_EXISTE: firestore.rules ya tenía ordenes_lw.")
else:
    m = re.search(r"match\s+/databases/\{database\}/documents\s*\{[^\n]*\n", t)
    if not m:
        print("ERROR: no encontré 'match /databases/{database}/documents {' en firestore.rules. No se cambió nada."); sys.exit(1)
    open(REGLAS, "w", encoding="utf-8").write(t[:m.end()] + BLOQUE + t[m.end():])
    print("OK: firestore.rules listo (ordenes_lw).")

# ---- 2) export de la función
INDEX = os.path.join("functions", "index.js")
if not os.path.exists(os.path.join("functions", "correoLW.cjs")):
    print("ERROR: falta functions/correoLW.cjs (¿descomprimiste el zip en la raíz?)."); sys.exit(1)
t = leer(INDEX)
if "recibirCorreoLW" in t:
    print("YA_EXISTE: functions/index.js ya exportaba recibirCorreoLW.")
else:
    esm = bool(re.search(r"^\s*import\s.+from\s", t, re.M)) or bool(re.search(r"^\s*export\s", t, re.M))
    if esm:
        extra = ('\n// Órdenes LW desde Outlook (2026-12-17)\n'
                 'import { createRequire as crearRequireLW } from "module";\n'
                 'export const recibirCorreoLW = crearRequireLW(import.meta.url)("./correoLW.cjs").recibirCorreoLW;\n')
    else:
        extra = ('\n// Órdenes LW desde Outlook (2026-12-17)\n'
                 'exports.recibirCorreoLW = require("./correoLW.cjs").recibirCorreoLW;\n')
    open(INDEX, "w", encoding="utf-8").write(t.rstrip("\n") + "\n" + extra)
    print("OK: functions/index.js exporta recibirCorreoLW (" + ("import" if esm else "require") + ").")
