# ##########################################################################
# PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
# RUTA:     /workspaces/adrematasa_interno/scripts/regla_capacidad.py
# ##########################################################################
# 2026-12-28: agrega a firestore.rules la regla de trafico_capacidad/{expo|parametros}
# (Tráfico → Análisis de capacidad). Se puede correr varias veces: si ya está, no hace nada.
# Uso: cd /workspaces/adrematasa_interno && python3 scripts/regla_capacidad.py
import sys
RUTA = "firestore.rules"
s = open(RUTA, encoding="utf-8").read()
if "match /trafico_capacidad/{id}" in s:
    print("La regla de trafico_capacidad ya estaba. No cambié nada."); sys.exit(0)
ANCLA = "    match /bitacora_acciones_operadores/{id} {"
if s.count(ANCLA) != 1:
    print("No encontré el lugar para insertar la regla (match /bitacora_acciones_operadores). No cambié nada."); sys.exit(1)
REGLA = """    // Tráfico → Análisis de capacidad (2026-12-28): último pegado de Tránsito
    // Exportación (expo) y parámetros del cálculo de llegada a Nuevo Laredo.
    match /trafico_capacidad/{id} {
      allow read: if usuarioActivoValido() && tieneAccesoUtilidad('trafico');
      allow write: if usuarioActivoValido() && tieneAccesoUtilidad('trafico')
        && id in ['expo', 'parametros']
        && request.resource.data.keys().hasOnly(['texto', 'importadoMs', 'importadoPor', 'mapa'])
        && request.resource.data.importadoPor.uid == request.auth.uid
        && (!('texto' in request.resource.data) || (request.resource.data.texto is string && request.resource.data.texto.size() < 900000));
    }

"""
s = s.replace(ANCLA, REGLA + ANCLA)
open(RUTA, "w", encoding="utf-8").write(s)
print("Listo: regla de trafico_capacidad agregada a firestore.rules.")
