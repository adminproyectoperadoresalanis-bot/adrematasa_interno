# ##########################################################################
# PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
# RUTA:     /workspaces/adrematasa_interno/scripts/agregar_atencion_cliente.py
# ##########################################################################
# Utilidades › "Atención al Cliente" (2026-12-02). Conecta atencionCliente.js:
#   1) public/js/navegacion.js: opción en OPCIONES_UTILIDADES (tabla de accesos
#      por área), ícono, tarjeta OPCION_ATENCION y la agrega a Utilidades de
#      empleado, supervisor y admin (después de Tráfico).
#   2) public/js/auth.js: import y la pantalla atencionCliente en los 3 roles.
#   3) firestore.rules: colección atencion_cliente (leer/escribir quien tenga
#      acceso a Atención al Cliente en la tabla de accesos; admin siempre).
# Revisa todo ANTES de escribir: si algún punto no se encuentra, no cambia nada.
# Si ya estaba, lo avisa y no duplica.
# Se corre desde la RAÍZ del repo:  python3 scripts/agregar_atencion_cliente.py

import re
import sys

NAV = "public/js/navegacion.js"
AUTH = "public/js/auth.js"
RULES = "firestore.rules"

try:
    nav = open(NAV, encoding="utf-8").read()
    auth = open(AUTH, encoding="utf-8").read()
    rules = open(RULES, encoding="utf-8").read()
except FileNotFoundError as e:
    print(f"ERROR: no encontré {e.filename}. ¿Estás en la raíz del repo?")
    sys.exit(1)

if "atencionCliente" in nav and "atencionCliente" in auth and "match /atencion_cliente/" in rules:
    print("Ya estaba conectado. No se cambió nada.")
    sys.exit(0)

errores = []

# ---- navegacion.js ----
if "atencionCliente" not in nav:
    anc1 = '  { id: "trafico", etiqueta: "Tráfico" },'
    if nav.count(anc1) != 1:
        errores.append(f"{NAV}: no encontré la opción trafico en OPCIONES_UTILIDADES.")
    else:
        nav = nav.replace(anc1, anc1 + '\n  { id: "atencionCliente", etiqueta: "Atención al Cliente" },', 1)

    anc2 = re.search(r'\n  trafico: SVG\(`[^`]*`\),', nav)
    if not anc2:
        errores.append(f"{NAV}: no encontré el ícono de trafico.")
    else:
        icono = '\n  atencionCliente: SVG(`<path d="M3 11a9 9 0 0 1 18 0v5a2 2 0 0 1-2 2h-2v-6h4"/><path d="M3 12h4v6H5a2 2 0 0 1-2-2z"/><path d="M19 18a4 4 0 0 1-4 3h-2"/>`),'
        nav = nav[:anc2.end()] + icono + nav[anc2.end():]

    anc3 = re.search(r'const OPCION_TRAFICO = \{.*?\n\};\n', nav, re.S)
    if not anc3:
        errores.append(f"{NAV}: no encontré la definición de OPCION_TRAFICO.")
    else:
        tarjeta = '''
// Atención al Cliente (2026-12-02): despacho, tránsito con ETA, en cliente y WhatsApp (atencionCliente.js).
const OPCION_ATENCION = {
  id: "atencionCliente",
  etiqueta: "Atención al Cliente",
  descripcion: "Despacho · Tránsito y ETA · En cliente · WhatsApp",
  pantalla: "atencionCliente"
};
'''
        nav = nav[:anc3.end()] + tarjeta + nav[anc3.end():]

    n_listas = len(re.findall(r'OPCION_TRAFICO(?=[,\]])', nav))
    if n_listas < 1:
        errores.append(f"{NAV}: OPCION_TRAFICO no aparece en ninguna lista de Utilidades.")
    else:
        nav = re.sub(r'OPCION_TRAFICO(?=[,\]])', 'OPCION_TRAFICO, OPCION_ATENCION', nav)
else:
    n_listas = 0

# ---- auth.js ----
n_pant = 0
if "atencionCliente" not in auth:
    anc5 = re.search(r'import \{ iniciarAnalisisOperaciones \} from "\./analisisOperaciones\.js";[^\n]*\n', auth)
    if not anc5:
        errores.append(f"{AUTH}: no encontré el import de analisisOperaciones.js.")
    else:
        auth = auth[:anc5.end()] + 'import { iniciarAtencionCliente } from "./atencionCliente.js"; // 2026-12-02\n' + auth[anc5.end():]

    patron6 = re.compile(r'(\n([ \t]*)analisisOperaciones: \(c\) => iniciarAnalisisOperaciones\([^\n]*\),)')
    n_pant = len(patron6.findall(auth))
    if n_pant < 1:
        errores.append(f"{AUTH}: no encontré la pantalla analisisOperaciones.")
    else:
        auth = patron6.sub(lambda m: m.group(1) + "\n" + m.group(2) + "atencionCliente: (c) => iniciarAtencionCliente(c, datosUsuario, user.uid),", auth)

# ---- firestore.rules ----
if "match /atencion_cliente/" not in rules:
    ancla = "    match /bitacora_acciones_operadores/{id} {"
    bloque = '''    // Atención al Cliente (2026-12-02): último pegado de Despacho, Tránsito y
    // En cliente del Adrematasa oficial, catálogo cliente → cliente 2 y paradas
    // de reparto corregidas. Lo leen y lo reemplazan quienes tienen acceso a
    // Atención al Cliente (tabla de accesos por área); admin siempre.
    match /atencion_cliente/{id} {
      allow read: if usuarioActivoValido() && tieneAccesoUtilidad('atencionCliente');
      allow write: if usuarioActivoValido() && tieneAccesoUtilidad('atencionCliente')
        && id in ['despacho', 'transito', 'cliente', 'clientes', 'paradas']
        && request.resource.data.keys().hasOnly(['texto', 'filas', 'importadoMs', 'importadoEn', 'importadoPor', 'mapa'])
        && request.resource.data.importadoPor.uid == request.auth.uid
        && (!('texto' in request.resource.data) || (request.resource.data.texto is string && request.resource.data.texto.size() < 900000));
    }

'''
    if rules.count(ancla) != 1:
        errores.append(f"{RULES}: no encontré el punto de inserción (bitacora_acciones_operadores).")
    elif "function tieneAccesoUtilidad" not in rules:
        errores.append(f"{RULES}: no encontré la función tieneAccesoUtilidad.")
    else:
        rules = rules.replace(ancla, bloque + ancla, 1)

if errores:
    print("No se cambió nada:")
    for e in errores:
        print("  - " + e)
    print("Pégale a Claude esta salida.")
    sys.exit(1)

open(NAV, "w", encoding="utf-8").write(nav)
open(AUTH, "w", encoding="utf-8").write(auth)
open(RULES, "w", encoding="utf-8").write(rules)
print(f"{NAV}: listo (opción, ícono, tarjeta y {n_listas} lista(s) de Utilidades).")
print(f"{AUTH}: listo (import y {n_pant} pantalla(s)).")
print(f"{RULES}: listo (regla atencion_cliente).")
