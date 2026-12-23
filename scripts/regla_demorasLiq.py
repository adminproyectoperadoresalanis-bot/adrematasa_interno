# ##########################################################################
# PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
# RUTA:     /workspaces/adrematasa_interno/scripts/regla_demorasLiq.py
# ##########################################################################
# Agrega 'demorasLiq' (tabla de viajes: viaje, kms, liquidación) a los
# documentos permitidos de atencion_cliente en firestore.rules.
# Se puede correr varias veces: si ya está, no cambia nada.
import re, sys
p = "firestore.rules"
s = open(p, encoding="utf-8").read()
if "'demorasLiq'" in s:
    print("firestore.rules ya tiene 'demorasLiq'. Nada que cambiar."); sys.exit(0)
viejo = "'demorasParametros', 'demorasViajes']"
if s.count(viejo) != 1:
    print("No encontré la lista de documentos de atencion_cliente. No se cambió nada."); sys.exit(1)
s = s.replace(viejo, "'demorasParametros', 'demorasViajes', 'demorasLiq']")
open(p, "w", encoding="utf-8").write(s)
print("Listo: 'demorasLiq' agregado a atencion_cliente en firestore.rules.")
