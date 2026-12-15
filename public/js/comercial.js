// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/public/js/comercial.js
// ##########################################################################
import { db } from "./firebase-config.js";
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, runTransaction, query, where, arrayUnion
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-functions.js";
import { LOGO_ALANIS } from "./comercialLogo.js";
import { tomarFiltro } from "./navegacion.js"; // 2026-10-31: el Panel abre Comercial ya filtrado
import { abrirCargaFactura, esDuenoRentabilidad, servicioProbable } from "./comercialFactura.js"; // 2026-11-17: factura en la Calculadora

// ============================================================================
// Utilidades → Comercial (2026-10-30, pedido de Ivan). Reemplaza al CRM viejo
// (proyecto crm-alanis) DENTRO de ADREMATASA Interno: sin espejos ni funciones.
// Catálogo en cero; se replica la estructura de clientes y cotizaciones del CRM.
//
//   com_clientes/{id}        catálogo compartido entre quienes tienen Comercial.
//   com_cotizaciones/{folio} cada quien ve SOLO las suyas; el admin ve todas.
//   com_rutas/{id}           catálogo de rutas (origen, destino, km).
//   com_config/ajustes       semáforo de ingreso/km, TC sugerido, vigencia,
//                            condiciones del PDF (solo admin las cambia).
//   com_contadores/cotizaciones_<aa>  consecutivo ÚNICO para todos (no por
//                            persona): ATASA-00001-26. Se toma en una
//                            transacción del navegador; firestore.rules
//                            exige que el folio sea el siguiente del contador.
//
// Quién entra: Configuración → Utilidades, columna "Comercial" por área.
// Una cotización lleva varias rutas; dentro de su vigencia se le pueden agregar
// rutas nuevas (quedan marcadas con su fecha). VENCIDA se calcula por fecha.
// El PDF (jsPDF) lo firma quien hizo la cotización: nombre, puesto y correo.
//
// 2026-10-30: km con OpenRouteService (lo mismo que tenía el CRM publicado):
// autocompletado de ciudades (MX y EUA), ruta con perfil de CAMIÓN
// (driving-hgv), mapa (Leaflet + OpenStreetMap), puntos vía y "Guardar en
// catálogo". La clave de ORS va en Ajustes (com_config/ajustes.orsKey), no en
// el código. Si la ruta ya está en el catálogo, mandan los km del catálogo.
//
// 2026-10-30: umbrales como el CRM, por SERVICIO (expo / impo / nacional) y
// TRAMO (RC ≤ 350 km, RL ≥ 351), con verde y ámbar en MXN/km. Importe sugerido
// = km × umbral verde (en USD se divide entre el TC de la cotización). Se llena
// solo mientras no escribas un importe; si lo escribes, queda el tuyo y abajo
// aparece la sugerida con "usar".
//
// 2026-10-30: el PDF ya no muestra km (son internos). "Mi firma"
// (com_firmas/{uid}): cada quien define el puesto y teléfono con que firma sus
// cotizaciones, sin tocar el puesto del catálogo de usuarios (ese decide permisos).
// 2026-10-30: en BORRADOR se edita todo (cliente, moneda, vigencia, servicio,
// carga, rutas e importes). Desde ENVIADA queda bloqueada: solo se agregan rutas
// y se cambia el estado. La fecha de emisión es la de creación del folio.
// 2026-10-30: los ajustes (umbrales, TC, vigencia, clave de ORS y condiciones)
// se editan en Configuración → 2 · Utilidades → Comercial con
// iniciarAjustesComercial(); los datos siguen en com_config/ajustes.
// 2026-10-30: historial compacto (folio · fecha · vigencia · estado) y ENVÍO:
//   - Correo: la función enviarCotizacionComercial (functions/comercialCorreo.js)
//     lo manda por Brevo con el PDF adjunto, desde el correo de quien cotiza
//     (la clave de Brevo solo vive en la función). Pasa sola a ENVIADA.
//   - WhatsApp (solo celular): menú de compartir del teléfono con el PDF; al
//     compartir, pasa a ENVIADA. Cada envío queda en cot.envios.
// 2026-10-30: la misma pantalla se acomoda al celular (≤ 700 px): cada ruta es
// una tarjeta (origen/destino arriba, km e importe abajo, ingreso/km en color y
// borde de color). Sin recuadro de semáforo: el color va en cada ruta y al
// tocar/pasar el mouse dice el umbral aplicado.
// 2026-10-30: vigencia "Único evento" (vigenciaDias = 0): tarifa válida para un
// solo servicio; no tiene fecha de vencimiento (vencimientoMs = null) y nunca
// pasa a VENCIDA por fecha.
// 2026-11-02: CONDICIONES con casillas. En Configuración hay un catálogo
// ordenado (condicionesLista), el cruce por aduana (cruces: Nuevo Laredo y
// Colombia, NL, monto MXN y USD) y las demoras por lugar (Laredo TX, Patio,
// Origen, Destino, Aduana y Rojo). En cada cotización nueva salen todas
// marcadas; se desmarcan las que no aplican y se agregan las "solo para esta
// cotización" (reemplaza a "Notas para el cliente"). Se guardan como texto en
// cot.condicionesSel (el PDF de una cotización vieja no cambia si cambia el
// catálogo). Las de antes siguen usando ajustes.condiciones + cot.notas.
// CRUCE por ruta (Importación / Exportación): No aplica (por omisión),
// Incluido en el flete o Desglosado (total por viaje = flete + cruce). El
// ingreso por km cuenta solo el flete: si el cruce va incluido, se le resta.
// 2026-11-02b: "[moneda]" en una condición se vuelve "pesos mexicanos (MXN)" o
// "dólares americanos (USD)" (ya no se agrega el renglón de USD al final);
// impuestos en condición aparte; aduana "Nuevo Laredo, Tamps."; sin demora Rojo;
// en escritorio Km y Flete con ancho mínimo y Cruce con ancho máximo.
// 2026-11-02c: el cruce deja de ir por ruta. Es un dato de TODA la cotización
// (Importación / Exportación): "Incluye cruce" Sí/No y Aduana NLD/COL. Se
// cobra en la misma factura, pero solo aparece como condición automática:
// "No incluye cruce." / "Incluye cruce por la aduana Nuevo Laredo, Tamps.:
// $3,750.00 MXN." (monto de Configuración según la moneda). Se guarda en
// cot.cruce. El importe y el ingreso por km son solo flete. Las cotizaciones
// guardadas con cruce por ruta (versión 14) conservan su PDF; si siguen en
// borrador, al abrirlas el cruce pasa a la cotización.
// Condiciones en grupos plegables con interruptores; demoras en tabla corta.
// 2026-11-02d: demoras por día dicen "por día o fracción"; la demora en ADUANA
// solo sale si la cotización incluye cruce; en borrador las demoras se toman
// SIEMPRE de Configuración (se conserva qué estaba encendido). Ya enviada, no cambian.
// 2026-11-02e: botón "Calculadora" junto a "+ Nueva cotización" (abrirCalculadora):
// una ruta a la vez, mapa fijo, los tres servicios, "¿y si cobro…?", copiar
// resumen, guardar ruta en catálogo y convertir en cotización.
// 2026-11-02f: en la calculadora, el ing./km va en píldora bajo cada tarifa
// (verde bajo la sugerida, ámbar bajo la mínima); se quita la columna Verde / km.
// 2026-11-03: "Copiar resumen" en líneas (ruta · km/tramo/vía · servicio y carga ·
// sugerida · mínima · propuesta · cruce), sin ", México", con negritas para
// WhatsApp (*…*) y para Outlook/Teams (HTML).
// 2026-12-14: importe EDITABLE dentro de la condición (demoras y movimiento
// local). En una cotización en USD, las demoras configuradas en MXN se pasan a
// USD con el TC de la cotización: "Demoras en patio: 24 h libres; después
// $ [236.84] USD por día o fracción." Solo el importe se edita; si se escribe a
// mano (montoManual) ya no lo cambia el TC (↺ lo regresa al calculado).
// MOVIMIENTO LOCAL en Configuración (com_config/ajustes.movimientoLocal =
// { monto, moneda }); va donde la condición del catálogo diga [movimiento local],
// convertido a la moneda de la cotización con su TC y también editable.
// Cada condición con importe guarda { monto, monedaMonto, montoManual } en condicionesSel.
// ============================================================================

const COL_CLI = "com_clientes";
const COL_COT = "com_cotizaciones";
const COL_RUT = "com_rutas";
const COL_CFG = "com_config";
const COL_CONT = "com_contadores";
const COL_FIR = "com_firmas";
const esCelular = () => /iphone|ipad|ipod|android|mobi/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const correoValido = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(t || "").trim());
const URL_JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
const URL_LEAFLET_JS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
const URL_HTML2CANVAS = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"; // 2026-11-17: copiar la vuelta como imagen
const esCelularUA = () => /iphone|ipad|ipod|android|mobi/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const URL_LEAFLET_CSS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
// 2026-11-27: api.openrouteservice.org se apagó (responde 410). Misma clave, nuevo dominio.
const ORS_GEOCODE = "https://api.heigit.org/pelias/v1/search";
const ORS_DIRECCIONES = "https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson";
const KM_RUTA_CORTA = 350; // como el CRM: RC = 350 km o menos; RL = 351 o más
const SERV_UMBRAL = { exportacion: "expo", importacion: "impo", nacional: "dom" };
const UMBRALES_BASE = { // valores del CRM (nacional = importación hasta que se ajuste)
  expo_rc_verde: 100, expo_rc_ambar: 80, expo_rl_verde: 45, expo_rl_ambar: 40,
  impo_rc_verde: 100, impo_rc_ambar: 80, impo_rl_verde: 35, impo_rl_ambar: 33,
  dom_rc_verde: 100, dom_rc_ambar: 80, dom_rl_verde: 35, dom_rl_ambar: 33,
  circ_verde: 35, circ_ambar: 33, // 2026-11-09: meta de la vuelta completa (Calculadora → Circuito completo)
};
export function umbralDe(ajustes, servicio, km) {
  const s = SERV_UMBRAL[servicio] || "dom", t = km && km <= KM_RUTA_CORTA ? "rc" : "rl";
  const u = { ...UMBRALES_BASE, ...((ajustes && ajustes.umbrales) || {}) };
  return { verde: Number(u[`${s}_${t}_verde`]) || 0, ambar: Number(u[`${s}_${t}_ambar`]) || 0, tramo: t.toUpperCase() };
}
export function metaCircuito(ajustes) {
  const u = { ...UMBRALES_BASE, ...((ajustes && ajustes.umbrales) || {}) };
  return { verde: Number(u.circ_verde) || 0, ambar: Number(u.circ_ambar) || 0 };
}
// Estado de la factura en Rentabilidad (2026-11-17).
const textoRent = (e) => e === "guardada" ? "guardada en Rentabilidad" : e === "existente" ? "ya estaba en Rentabilidad" : e === "sin-km" ? "no se guardó en Rentabilidad (sin km)" : String(e || "").startsWith("error") ? "no se pudo guardar en Rentabilidad" : "";
const tipoRutaTxt = (km) => km ? (km <= KM_RUTA_CORTA ? "RC" : "RL") : "";

const AJUSTES_BASE = {
  umbrales: { ...UMBRALES_BASE }, tipoCambio: 18.5, vigenciaDias: 30, orsKey: "",
  // Texto viejo (antes del 2026-11-02). Solo lo usan las cotizaciones hechas antes del catálogo.
  condiciones: "Precios más IVA, menos retención del 4%.\nTarifa por viaje sencillo.\nNo incluye maniobras, estadías ni seguro de la mercancía.",
};
// ---- 2026-11-02: catálogo de condiciones, cruce por aduana y demoras ----------
const CONDICIONES_BASE = [
  "Importes expresados en [moneda].",
  "No incluyen impuestos ni retenciones.",
  "El IVA se calculará aunque la razón social a facturar tenga domicilio fiscal en el extranjero.",
  "Tarifa por viaje sencillo.",
  "No incluye maniobras de carga ni descarga; en caso de requerirse deberán cobrarse por separado.",
  "No incluye seguro de la mercancía.",
];
const CRUCES_BASE = [
  { id: "nuevo_laredo", corto: "NLD", nombre: "Nuevo Laredo, Tamps.", mxn: 700, usd: 38 },
  { id: "colombia", corto: "COL", nombre: "Colombia, NL", mxn: 850, usd: 46 },
];
// frase: cómo se lee en la condición ("Demoras en destino: …").
const DEMORAS_BASE = [
  { id: "laredo_tx", lugar: "Laredo TX", frase: "en Laredo TX", libre: 24, cargo: 150, por: "dia", moneda: "USD" },
  { id: "patio", lugar: "Patio", frase: "en patio", libre: 48, cargo: 2500, por: "dia", moneda: "MXN" },
  { id: "origen", lugar: "Origen", frase: "en origen", libre: 4, cargo: 400, por: "hora", moneda: "MXN" },
  { id: "destino", lugar: "Destino", frase: "en destino", libre: 4, cargo: 400, por: "hora", moneda: "MXN" },
  { id: "aduana", lugar: "Aduana", frase: "en aduana", libre: 24, cargo: 3000, por: "dia", moneda: "MXN" },
];
const MODOS_CRUCE = { no: "No aplica", incluido: "Incluido", desglosado: "Desglosado" };
// Lo guardado en com_config/ajustes, completado con lo de fábrica.
// 2026-11-02b: el renglón viejo "…moneda indicada. No incluyen impuestos…" se parte en dos.
const COND_VIEJA = "Importes expresados en la moneda indicada. No incluyen impuestos ni retenciones.";
function catalogoCondiciones(aj) {
  const l = Array.isArray(aj.condicionesLista) ? aj.condicionesLista : null;
  return (l || CONDICIONES_BASE.map((texto, k) => ({ id: "c" + (k + 1), texto })))
    .flatMap(c => c && String(c.texto || "").trim() === COND_VIEJA ? [{ id: c.id, texto: CONDICIONES_BASE[0] }, { id: c.id + "b", texto: CONDICIONES_BASE[1] }] : [c])
    .filter(c => c && String(c.texto || "").trim());
}
// [moneda] en una condición: "pesos mexicanos (MXN)" o "dólares americanos (USD)", según la cotización.
const MARCA_MONEDA = "[moneda]";
const textoMoneda = (moneda) => moneda === "USD" ? "dólares americanos (USD)" : "pesos mexicanos (MXN)";
const conMoneda = (texto, moneda) => String(texto || "").split(MARCA_MONEDA).join(textoMoneda(moneda));
function crucesDe(aj) {
  const g = Array.isArray(aj.cruces) ? aj.cruces : [];
  return CRUCES_BASE.map(b => ({ ...b, ...(g.find(x => x && x.id === b.id) || {}), nombre: b.nombre, corto: b.corto }));
}
function demorasDe(aj) {
  const g = Array.isArray(aj.demoras) ? aj.demoras : [];
  return DEMORAS_BASE.map(b => { const x = g.find(d => d && d.id === b.id) || {}; return { ...b, ...x, lugar: b.lugar, frase: b.frase }; });
}
// 2026-12-14: el importe va como "$1,234.56 MXN" / "$236.84 USD" (texto · importe · moneda · texto).
const r2m = (n) => Math.round(n * 100) / 100;
const fmtMonto = (n) => n == null || !isFinite(n) ? "—" : Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const montoTxt = (n, mon) => `$${fmtMonto(n)} ${mon === "USD" ? "USD" : "MXN"}`;
// Importe de la moneda de Configuración a la de la cotización (null si falta el TC).
function convertirMonto(monto, de, a, tc) {
  if (monto == null) return null;
  if (de === a) return monto;
  if (!(tc > 0)) return null;
  return r2m(a === "USD" ? monto / tc : monto * tc);
}
// Lo que va antes y después del importe en la condición de una demora.
const partesDemora = (d) => [`Demoras ${d.frase}: ${miles(d.libre)} h libres; después $`, ` por ${d.por === "hora" ? "hora" : "día o fracción"}.`];
const textoDemora = (d, moneda = d.moneda, monto = Number(d.cargo)) => {
  const [a, b] = partesDemora(d);
  return `${a}${fmtMonto(monto)} ${moneda === "USD" ? "USD" : "MXN"}${b}`;
};
const demoraDeCond = (c, ajustes) => {
  const ds = demorasDe(ajustes);
  return ds.find(x => x.id === c.id) || ds.find(x => String(c.texto).startsWith(`Demoras ${x.frase}:`)) || null;
};
// Movimiento local (2026-12-14): { monto, moneda } en Configuración; [movimiento local] en la condición.
const MARCA_MOVLOCAL = "[movimiento local]";
const movLocalDe = (aj) => ({ monto: 0, moneda: "MXN", ...((aj && aj.movimientoLocal) || {}) });
const tieneMovLocal = (c) => String((c && c.texto) || "").includes(MARCA_MOVLOCAL);
// Texto final de una condición en la moneda de la cotización ([moneda] y [movimiento local]).
function textoCondicion(c, moneda, ajustes) {
  let t = conMoneda(c.texto, moneda);
  if (t.includes(MARCA_MOVLOCAL)) {
    const ml = movLocalDe(ajustes);
    const conMonto = c.monto != null && c.monedaMonto;
    t = t.split(MARCA_MOVLOCAL).join(montoTxt(conMonto ? c.monto : num(ml.monto), conMonto ? c.monedaMonto : ml.moneda));
  }
  return t;
}
// Calcula el importe de cada demora y del movimiento local en la moneda de la
// cotización en edición. Respeta los escritos a mano mientras no cambie la moneda.
function recalcularMontos(e, ajustes) {
  const tc = e.moneda === "USD" ? num(e.tipoCambio) : num(ajustes.tipoCambio);
  const ml = movLocalDe(ajustes);
  (e.condiciones || []).forEach(c => {
    let d = null, base, deMon, aMon;
    if (c.tipo === "demora") {
      d = demoraDeCond(c, ajustes);
      if (!d) return;
      base = num(d.cargo); deMon = d.moneda; aMon = e.moneda === "USD" ? "USD" : d.moneda; // en MXN se queda como en Configuración
    } else if (tieneMovLocal(c)) {
      base = num(ml.monto); deMon = ml.moneda; aMon = e.moneda === "USD" ? "USD" : "MXN";
    } else return;
    if (!c.montoManual || c.monedaMonto !== aMon || c.monto == null) {
      const v = convertirMonto(base, deMon, aMon, tc);
      if (v == null) return; // sin TC todavía: se queda como estaba
      c.monto = v; c.montoManual = false;
    }
    c.monedaMonto = aMon;
    if (d) { c.id = d.id; c.texto = textoDemora(d, aMon, c.monto); }
  });
}
// Demoras de Configuración como condiciones. previas: las que ya tenía la cotización
// (se respeta si estaban apagadas; se reconocen por id o por el inicio del texto).
function demorasComoCondiciones(ajustes, previas = []) {
  return demorasDe(ajustes).map(d => {
    const antes = previas.find(x => x.tipo === "demora" && (x.id === d.id || String(x.texto).startsWith(`Demoras ${d.frase}:`)));
    return { id: d.id, texto: textoDemora(d), tipo: "demora", on: antes ? antes.on !== false : true,
      ...(antes && antes.montoManual ? { monto: antes.monto, monedaMonto: antes.monedaMonto, montoManual: true } : {}) };
  });
}
// En borrador: catálogo y propias como estaban; demoras al día con Configuración.
function refrescarDemoras(conds, ajustes) {
  const dem = demorasComoCondiciones(ajustes, conds);
  const i = conds.findIndex(x => x.tipo === "demora");
  const resto = conds.filter(x => x.tipo !== "demora");
  const pos = i >= 0 ? conds.slice(0, i).filter(x => x.tipo !== "demora").length : resto.filter(x => x.tipo === "cat").length;
  return [...resto.slice(0, pos), ...dem, ...resto.slice(pos)];
}
// Condiciones del catálogo que la cotización no tiene (2026-11-24, al Duplicar o
// abrir un borrador). Se reconocen por id o, en las viejas sin id, por el texto.
// Con id y texto distinto (se corrigió la redacción): se actualiza el texto.
// Las que faltan entran encendidas y marcadas _nueva, en su lugar del catálogo.
// Regresa { conds, nuevas }.
const textoNormal = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
function completarConCatalogo(conds, ajustes) {
  const lista = conds.map(c => ({ ...c }));
  let nuevas = 0, ultimoCat = -1;
  catalogoCondiciones(ajustes).forEach(cat => {
    let i = lista.findIndex(c => c.tipo === "cat" && c.id && c.id === cat.id);
    if (i < 0) i = lista.findIndex(c => c.tipo === "cat" && textoNormal(c.texto) === textoNormal(cat.texto));
    if (i >= 0) {
      lista[i].id = cat.id; lista[i].texto = cat.texto;
      ultimoCat = Math.max(ultimoCat, i);
      return;
    }
    const pos = ultimoCat >= 0 ? ultimoCat + 1 : lista.filter(c => c.tipo === "cat").length;
    lista.splice(pos, 0, { id: cat.id, texto: cat.texto, tipo: "cat", on: true, _nueva: true });
    ultimoCat = pos; nuevas++;
  });
  return { conds: lista, nuevas };
}
// Cuántas condiciones del catálogo le faltan a una cotización (para el aviso en las ya enviadas).
function faltantesDelCatalogo(cot, ajustes) {
  return completarConCatalogo(condicionesDeCot(cot, ajustes), ajustes).nuevas;
}
// La demora en aduana solo aplica cuando la cotización incluye cruce.
const demoraAplica = (c, incluyeCruce) => !(c.tipo === "demora" && (c.id === "aduana" || /^Demoras en aduana:/.test(c.texto)) && !incluyeCruce);
// Condición automática del cruce de la cotización (null = no lleva: Nacional o cotización vieja).
// cruce: { incluye, aduana, aduanaNombre, monto } guardado en la cotización.
function textoCruce(cot) {
  if (!conCruce(cot.tipoServicio) || cot.cruce === undefined) return null;
  const c = cot.cruce;
  if (!c || !c.incluye) return "No incluye cruce.";
  const monto = cot.moneda === "USD" ? dinero(num(c.monto), "USD") : `${dinero(num(c.monto))} MXN`;
  return `Incluye cruce por la aduana ${c.aduanaNombre}: ${monto}.`;
}
// Cruce de una ruta (versión 14; solo cotizaciones guardadas así).
const conCruce = (servicio) => servicio === "importacion" || servicio === "exportacion";
const cruceDe = (r, servicio) => {
  const c = r && r.cruce;
  if (!conCruce(servicio) || !c || !MODOS_CRUCE[c.modo] || c.modo === "no") return null;
  return { modo: c.modo, aduana: c.aduana || "", aduanaNombre: c.aduanaNombre || "", monto: num(c.monto) };
};
// Total por viaje: flete + cruce cuando va desglosado.
const totalViaje = (r, servicio) => {
  const imp = num(r.importe), c = cruceDe(r, servicio);
  if (imp == null) return null;
  return c && c.modo === "desglosado" ? imp + (c.monto || 0) : imp;
};
// ---- 2026-11-27: carga, servicio y cruce POR RUTA (cotización mixta) ----------
// Las cotizaciones nuevas guardan tiposPorRuta: true y en cada ruta tipoCarga,
// tipoServicio y aduanaCruce ({ id, nombre, monto } o null; solo impo/expo).
// En la cotización quedan tipoCarga/tipoServicio de la primera ruta (para lo
// que lee un solo valor) y cargas/servicios con todos los que trae. Las de
// antes (sin tiposPorRuta) se leen y se imprimen igual que siempre.
const ORDEN_CARGA = ["refrigerada", "seca"], ORDEN_SERV = ["nacional", "importacion", "exportacion"];
export const cargaDe = (r, cot) => (cot && cot.tiposPorRuta && r && r.tipoCarga) || (cot && cot.tipoCarga) || "refrigerada";
export const servicioDe = (r, cot) => (cot && cot.tiposPorRuta && r && r.tipoServicio) || (cot && cot.tipoServicio) || "nacional";
function gruposDe(cot) {
  const m = new Map();
  (cot.rutas || []).forEach(r => {
    const k = `${cargaDe(r, cot)}|${servicioDe(r, cot)}`;
    if (!m.has(k)) m.set(k, { carga: cargaDe(r, cot), servicio: servicioDe(r, cot), rutas: [] });
    m.get(k).rutas.push(r);
  });
  return [...m.values()].sort((a, b) => ORDEN_CARGA.indexOf(a.carga) - ORDEN_CARGA.indexOf(b.carga) || ORDEN_SERV.indexOf(a.servicio) - ORDEN_SERV.indexOf(b.servicio));
}
export const esMixta = (cot) => !!(cot && cot.tiposPorRuta) && gruposDe(cot).length > 1;
// "a", "a y b", "a, b y c" ("e" antes de i: "nacional e importación").
const unir = (xs) => xs.length <= 1 ? (xs[0] || "") : `${xs.slice(0, -1).join(", ")} ${/^i/i.test(xs[xs.length - 1]) ? "e" : "y"} ${xs[xs.length - 1]}`;
// "refrigerada (importación)" · "refrigerada y seca (nacional e importación)"
function textoCargaServicio(cot) {
  const cs = new Set(cot.tiposPorRuta ? (cot.rutas || []).map(r => cargaDe(r, cot)) : [cot.tipoCarga]);
  const ss = new Set(cot.tiposPorRuta ? (cot.rutas || []).map(r => servicioDe(r, cot)) : [cot.tipoServicio]);
  const cargas = unir(ORDEN_CARGA.filter(x => cs.has(x)).map(x => (CARGAS[x] || "").toLowerCase()));
  const servs = ORDEN_SERV.filter(x => ss.has(x));
  const conServ = servs.length > 1 || (servs.length === 1 && servs[0] !== "nacional");
  return `${cargas}${conServ ? " (" + unir(servs.map(x => (SERVICIOS[x] || "").toLowerCase())) + ")" : ""}`;
}
const cruceDeRuta = (r, cot) => (cot.tiposPorRuta && conCruce(servicioDe(r, cot)) && r.aduanaCruce && r.aduanaCruce.id) ? r.aduanaCruce : null;
function incluyeCruceCot(cot) {
  return cot.tiposPorRuta ? (cot.rutas || []).some(r => cruceDeRuta(r, cot)) : !!(cot.cruce && cot.cruce.incluye);
}
// Condiciones automáticas del cruce (lista). Si la cotización mezcla servicios o
// cruces, cada texto dice a qué rutas aplica.
function textosCruce(cot) {
  if (!cot.tiposPorRuta) { const t1 = textoCruce(cot); return t1 ? [t1] : []; }
  const rs = (cot.rutas || []).filter(r => conCruce(servicioDe(r, cot)));
  if (!rs.length) return [];
  const porAduana = new Map(), sin = [];
  rs.forEach(r => { const c = cruceDeRuta(r, cot); if (!c) sin.push(r); else { if (!porAduana.has(c.id)) porAduana.set(c.id, { c, rutas: [] }); porAduana.get(c.id).rutas.push(r); } });
  const listas = [...[...porAduana.values()].map(x => x.rutas), ...(sin.length ? [sin] : [])];
  const aclarar = (cot.rutas || []).length !== rs.length || new Set(rs.map(r => servicioDe(r, cot))).size > 1 || listas.length > 1;
  // Si un mismo servicio cae en dos textos distintos, se nombran las rutas.
  const servsDe = (l) => [...new Set(l.map(r => servicioDe(r, cot)))];
  const choca = listas.some((l, i) => listas.some((m, j) => i !== j && servsDe(l).some(s => servsDe(m).includes(s))));
  const corto = (s) => String(s || "").split(",")[0].trim();
  const suf = (l) => !aclarar ? "" : choca
    ? ` (${l.map(r => `${corto(r.origen)} → ${corto(r.destino)}`).join("; ")})`
    : ` (rutas de ${unir(ORDEN_SERV.filter(s => servsDe(l).includes(s)).map(s => (SERVICIOS[s] || "").toLowerCase()))})`;
  const fm = (m) => cot.moneda === "USD" ? dinero(num(m), "USD") : `${dinero(num(m))} MXN`;
  const out = [...porAduana.values()].map(({ c, rutas: l }) => `Incluye cruce por la aduana ${c.nombre}: ${fm(c.monto)}${suf(l)}.`);
  if (sin.length) out.push(`No incluye cruce${suf(sin)}.`);
  return out;
}
const ESTADOS = {
  borrador: { txt: "BORRADOR", clase: "co-gris" },
  enviada: { txt: "ENVIADA", clase: "co-azul" },
  aceptada: { txt: "ACEPTADA", clase: "co-verde" },
  rechazada: { txt: "RECHAZADA", clase: "co-rojo" },
  vencida: { txt: "VENCIDA", clase: "co-gris" },
  cancelada: { txt: "CANCELADA", clase: "co-cancel" }, // 2026-11-24: la anulamos nosotros (no el cliente)
};
// Cancelar cotización (2026-11-24): conserva folio, pide motivo, no cuenta en
// indicadores y se oculta de "Todas". Datos: estado "cancelada" + cancelacion
// { motivo, detalle, reemplazadaPor, estadoAnterior, porUid, porNombre, enMs }.
const MOTIVOS_CANCELACION = ["Error de captura", "Cotización duplicada", "Cliente equivocado", "La reemplaza otra cotización", "El cliente ya no la requiere", "Otro"];
const activa = (c) => c && c.estado !== "cancelada";
const CARGAS = { refrigerada: "Refrigerada", seca: "Seca" };
const SERVICIOS = { nacional: "Nacional", importacion: "Importación", exportacion: "Exportación" };
const DIA = 864e5;
const UNICO_EVENTO = 0; // vigenciaDias = 0: tarifa para un solo servicio, sin fecha de vencimiento
const VIGENCIAS = [15, 30, 60, 90, 180, 365, UNICO_EVENTO];
const textoVigencia = (d) => Number(d) === UNICO_EVENTO ? "Único evento" : Number(d) === 365 ? "1 año" : `${d} días`;
const opcionesVigencia = (actual) => { const n = Number(actual); return VIGENCIAS.includes(n) || !isFinite(n) ? VIGENCIAS : [...VIGENCIAS.slice(0, -1), n, UNICO_EVENTO].sort((a, b) => (a || 1e9) - (b || 1e9)); };
const venceEn = (desdeMs, dias) => Number(dias) > 0 ? desdeMs + Number(dias) * DIA : null;
const textoVence = (c) => !c.vencimientoMs ? "Único evento" : (estadoDe(c) === "vencida" ? `venció ${fecha(c.vencimientoMs)}` : `hasta ${fecha(c.vencimientoMs)}`);
const sigueVigente = (c, ahora) => !c.vencimientoMs || c.vencimientoMs >= ahora;

// ---- Utilerías ----------------------------------------------------------------
function esc(t) { const d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML; }
const pad = (n, l = 2) => String(n).padStart(l, "0");
const fechaHoraTxt = (ms) => { if (!ms) return "—"; const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fecha = (ms) => { if (!ms) return "—"; const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaLarga = (ms) => { const d = new Date(ms); return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
const num = (t) => { const n = Number(String(t == null ? "" : t).replace(/[$,\s]/g, "")); return isFinite(n) && String(t).trim() !== "" ? n : null; };
const dinero = (n, mon = "MXN") => n == null || !isFinite(n) ? "—" :
  `${mon === "USD" ? "US$" : "$"}${n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const miles = (n) => n == null ? "—" : Number(n).toLocaleString("es-MX", { maximumFractionDigits: 0 });
const normTxt = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
export function folioDe(consecutivo, anio2) { return `ATASA-${pad(consecutivo, 5)}-${anio2}`; }
export function estadoDe(c, ahora = Date.now()) {
  if ((c.estado === "borrador" || c.estado === "enviada") && c.vencimientoMs && c.vencimientoMs < ahora) return "vencida";
  return c.estado || "borrador";
}
// Ingreso por km en MXN de una ruta: solo el FLETE. Si el cruce va incluido en
// el importe, se le resta antes (2026-11-02, opción A). servicio: el de la cotización.
export function ingresoKm(ruta, moneda, tc, servicio) {
  const km = num(ruta.km), imp = num(ruta.importe);
  if (!km || imp == null) return null;
  const c = cruceDe(ruta, servicio);
  const flete = imp - (c && c.modo === "incluido" ? (c.monto || 0) : 0);
  return (moneda === "USD" ? flete * (num(tc) || 0) : flete) / km;
}
function cargarScript(url, global) {
  if (window[global]) return Promise.resolve(window[global]);
  return new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = url; s.onload = () => ok(window[global]); s.onerror = () => mal(new Error("No se pudo cargar " + url));
    document.head.appendChild(s);
  });
}

// ---- OpenRouteService -----------------------------------------------------------
function mensajeOrs(status) {
  if (status === 401 || status === 403) return "La clave de ORS no es válida (revisa Ajustes).";
  if (status === 429) return "Se acabó la cuota de ORS de hoy.";
  if (status === 410) return "El servicio de ciudades cambió de dirección; avisa al administrador.";
  return `El servicio de ciudades respondió ${status}.`;
}
async function orsBuscar(texto, clave) {
  const url = `${ORS_GEOCODE}?api_key=${encodeURIComponent(clave)}&text=${encodeURIComponent(texto)}&boundary.country=MX,US&size=6&lang=es`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(mensajeOrs(r.status));
  const d = await r.json();
  return (d.features || []).map(f => ({ label: (f.properties && f.properties.label) || "", lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}
// puntos: [{lng, lat}] (origen, vías…, destino) → { km, linea: [[lat, lng]] }
async function orsRuta(puntos, clave) {
  const r = await fetch(ORS_DIRECCIONES, {
    method: "POST", headers: { "Authorization": clave, "Content-Type": "application/json" },
    body: JSON.stringify({ coordinates: puntos.map(p => [p.lng, p.lat]) }),
  });
  if (!r.ok) throw new Error(mensajeOrs(r.status));
  const d = await r.json();
  const f = d.features && d.features[0];
  if (!f) throw new Error("ORS no encontró ruta.");
  return { km: Math.round(f.properties.summary.distance / 1000), linea: f.geometry.coordinates.map(([lng, lat]) => [lat, lng]) };
}
function cargarCss(url) {
  if (document.querySelector(`link[href="${url}"]`)) return;
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = url; document.head.appendChild(l);
}

function inyectarEstilos() {
  if (document.getElementById("co-estilos")) return;
  const s = document.createElement("style");
  s.id = "co-estilos";
  s.textContent = `
    .co-tabs { display:flex; gap:8px; flex-wrap:wrap; margin:12px 0 14px; }
    .co-tab { background:#fff; color:#4a3e33; border:1px solid #e2ddd5; border-radius:20px; padding:7px 14px; font-size:13px; cursor:pointer; }
    .co-tab.activo { background:#2c1e0f; color:#fff; border-color:#2c1e0f; }
    .co-filtros { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:10px; }
    .co-filtros input, .co-filtros select { width:auto; min-width:160px; }
    .co-seg { display:inline-flex; border:1px solid #e2ddd5; border-radius:9px; overflow:hidden; flex-wrap:wrap; }
    .co-seg button { background:#fff; border:0; border-left:1px solid #e2ddd5; padding:7px 12px; font:inherit; font-size:12.5px; color:#6b5f52; cursor:pointer; }
    .co-seg button:first-child { border-left:0; } .co-seg button.activo { background:#2c1e0f; color:#fff; font-weight:700; }
    .co-chip { display:inline-block; font-size:10px; font-weight:800; padding:2px 8px; border-radius:9px; letter-spacing:.3px; white-space:nowrap; }
    .co-gris { background:#ECE9E4; color:#5c5045; } .co-azul { background:#E6F1FB; color:#185FA5; } .co-verde { background:#EAF3DE; color:#3B7A1E; }
    .co-rojo { background:#FBE4E1; color:#A32D2D; } .co-cancel { background:#ECE9E4; color:#5c5045; text-decoration:line-through; } .co-ambar { background:#FBE3A8; color:#7a3e06; }
    .co-seca { background:#F3E9D7; color:#7a4a12; } .co-refri { background:#DDEEFB; color:#0C447C; }
    .co-sem { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; vertical-align:1px; }
    .co-s-v { background:#3B7A1E; } .co-s-a { background:#D99A1E; } .co-s-r { background:#C0392B; } .co-s-n { background:#cfc8bf; }
    .co-tabla td, .co-tabla th { vertical-align:top; } .co-tabla td.n, .co-tabla th.n { text-align:right; white-space:nowrap; }
    .co-tabla tr.clic { cursor:pointer; } .co-tabla tr.clic:hover td { background:#faf8f5; }
    .co-kpis { display:flex; gap:10px; flex-wrap:wrap; margin:12px 0; }
    .co-kpi { border:1px solid #e2ddd5; border-radius:12px; padding:10px 14px; min-width:130px; background:#fff; }
    .co-kpi b { display:block; font-size:19px; } .co-kpi small { color:#8a7f73; font-size:11.5px; }
    .co-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; }
    .co-grid label, .co-campo label { font-size:11.5px; color:#6b5f52; display:block; margin-bottom:4px; font-weight:600; }
    .co-campos { display:grid; grid-template-columns:110px 1fr; gap:6px 10px; font-size:13px; }
    .co-campos > span { color:#6b5f52; }
    .co-h3 { font-size:12px; margin:18px 0 8px; color:#6b5f52; text-transform:uppercase; letter-spacing:.5px; font-weight:700; }
    .co-rutas input { min-width:0; width:100%; }
    .co-rutas td { padding:6px 5px; }
    .co-acciones { display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap; margin-top:14px; }
    .co-mini { padding:4px 10px; font-size:12px; }
    .co-link { background:none; border:0; padding:0; font:inherit; color:#185FA5; text-decoration:underline; cursor:pointer; font-weight:600; }
    .co-indicador { border:1px solid #e2ddd5; border-radius:12px; padding:12px 14px; background:#fbfaf8; font-size:13px; }
    .co-ac { position:relative; }
    .co-ac-lista { position:fixed; z-index:10050; background:#fff; border:1px solid #e2ddd5; border-radius:0 0 10px 10px; box-shadow:0 8px 20px rgba(44,30,15,.12); max-height:240px; overflow:auto; }
    .co-ac-lista div { padding:8px 10px; font-size:13px; cursor:pointer; border-top:1px solid #f0ece6; }
    .co-ac-lista div:first-child { border-top:0; } .co-ac-lista div:hover, .co-ac-lista div.activo { background:#f2ede6; }
    .co-mapa { height:340px; border-radius:10px; overflow:hidden; border:1px solid #e2ddd5; }
    .co-via { display:inline-flex; align-items:center; gap:4px; background:#f2ede6; border-radius:8px; padding:2px 8px; font-size:12px; margin:2px 4px 2px 0; }
    .co-contacto { display:grid; grid-template-columns:1.2fr 1fr 1fr 1.3fr auto; gap:6px; margin-bottom:6px; }
    .co-ing { font-weight:800; white-space:nowrap; cursor:help; background:none !important; display:inline; width:auto; height:auto; }
    .co-rutas select { width:100%; min-width:0; }
    .co-rutas .co-c-km { min-width:80px; } .co-rutas .co-c-im { min-width:120px; }
    .co-rutas .co-c-cr { width:170px; max-width:170px; }
    .co-rutas .co-c-ti { width:150px; min-width:130px; }
    .co-ti { display:flex; flex-direction:column; gap:4px; }
    .co-ti select { font-size:12.5px; padding:5px 6px; }
    .co-conds { border:1px solid #e2ddd5; border-radius:12px; overflow:hidden; background:#fff; }
    .co-g { border-top:1px solid #e2ddd5; } .co-g:first-child { border-top:0; }
    .co-g-h { display:flex; align-items:center; gap:10px; padding:10px 14px; background:#fbfaf8; cursor:pointer; user-select:none; font-size:13.5px; }
    .co-g-f { color:#6b5f52; font-size:10px; width:12px; } .co-g-n { margin-left:auto; font-size:12px; color:#6b5f52; }
    .co-cf { display:flex; align-items:center; gap:12px; padding:8px 14px; border-top:1px solid #f0ece6; font-size:13px; line-height:1.4; }
    .co-cf-t { flex:1; } .co-cf.off .co-cf-t, .co-dem tr.off td { color:#a69c90; }
    .co-cf input[type=text] { flex:1; min-width:0; width:auto; padding:6px 9px; font-size:13px; }
    .co-cf input.co-monto { display:inline-block; width:96px; padding:3px 6px; margin:0 3px; font-size:13px; text-align:right; vertical-align:baseline; }
    .co-monto-re { font-size:14px; padding:0 2px; }
    .co-dem { width:100%; border-collapse:collapse; font-size:13px; }
    .co-dem th, .co-dem td { padding:7px 14px; border-top:1px solid #f0ece6; text-align:left; background:#fff; }
    .co-dem th { font-size:10.5px; color:#6b5f52; text-transform:uppercase; font-weight:700; }
    .co-dem td:last-child, .co-dem th:last-child { width:50px; text-align:right; }
    .co-conds button.co-sw { all:unset; box-sizing:border-box; flex:none; display:inline-block; width:34px; height:20px; border-radius:10px; background:#cfc8bf; position:relative; cursor:pointer; transition:background .15s; }
    .co-conds button.co-sw::after { content:""; position:absolute; top:2px; left:2px; width:16px; height:16px; border-radius:50%; background:#fff; box-shadow:0 1px 2px rgba(0,0,0,.25); transition:left .15s; }
    .co-conds button.co-sw.on { background:#3B7A1E; } .co-conds button.co-sw.on::after { left:16px; }
    .co-conds button.co-sw:focus-visible { outline:2px solid #185FA5; outline-offset:2px; }
    .co-conds button.co-x { all:unset; cursor:pointer; color:#A32D2D; font-size:14px; padding:0 2px; }
    .ca-g2 { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
    .ca-g4 { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; align-items:start; }
    .ca label { font-size:11.5px; color:#6b5f52; display:block; margin-bottom:4px; font-weight:600; }
    .ca-mapa { height:260px; margin-top:6px; }
    .ca-res { border:1px solid #e2ddd5; border-radius:12px; overflow:hidden; margin-top:14px; }
    .ca-res table { width:100%; border-collapse:collapse; font-size:13.5px; }
    .ca-res th { text-align:left; font-size:10.5px; color:#6b5f52; text-transform:uppercase; padding:8px 12px; background:#fbfaf8; border-bottom:1px solid #e2ddd5; }
    .ca-res td { padding:9px 12px; border-top:1px solid #f0ece6; cursor:pointer; }
    .ca-res th.n, .ca-res td.n { text-align:right; white-space:nowrap; }
    .ca-res td.ca-v { color:#3B7A1E; } .ca-res td.ca-a { color:#B7790B; }
    .ca-res tr.sel td { background:#FFF8EC; } .ca-big { font-size:18px; }
    .ca-res td { vertical-align:top; }
    .ca-pill { display:inline-block; font-size:11px; font-weight:700; padding:1px 8px; border-radius:10px; margin-top:3px; white-space:nowrap; }
    .ca-pv { background:#EAF3DE; color:#3B7A1E; } .ca-pa { background:#FBEFD2; color:#8a5a06; }
    .ca-tramo { font-size:9.5px; font-weight:800; padding:1px 6px; border-radius:8px; background:#F2EDE6; color:#4a3e33; }
    .ca-prueba { display:flex; gap:14px; align-items:flex-start; flex-wrap:wrap; margin-top:14px; padding:12px 14px; border-radius:12px; background:#fbfaf8; border:1px solid #e2ddd5; }
    .ca-barra { height:10px; border-radius:6px; position:relative; }
    .ca-barra i { position:absolute; top:-5px; width:4px; height:20px; border-radius:2px; background:#2C1E0F; }
    .ca-sem { font-size:10px; font-weight:800; padding:2px 7px; border-radius:9px; }
    .cc-tc { display:inline-block; font-size:10px; font-weight:800; padding:1px 7px; border-radius:9px; white-space:nowrap; vertical-align:1px; }
    .cc-tc-f { background:#F1E8FB; color:#6B3FA0; } .cc-tc-c { background:#ECE9E4; color:#5c5045; } .cc-tc-m { background:#FBE3A8; color:#7a3e06; }
    @media (max-width:700px) { .cc-tc { white-space:normal; } }
    .cc-fact { margin:8px 0 2px; padding:7px 10px; border-radius:9px; background:#F8F4FD; border:1px solid #C9B8E6; font-size:12.5px; }
    .cc-tramo { border:1px solid #e2ddd5; border-left:5px solid #185FA5; border-radius:12px; padding:12px 14px; margin-top:10px; background:#fff; }
    .cc-vac { border-left-color:#A32D2D; background:#FDF7F6; } .cc-expo { border-left-color:#3B7A1E; }
    .cc-th { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; } .cc-th b { font-size:14px; } .cc-der { margin-left:auto; }
    .cc-num { width:22px; height:22px; border-radius:50%; color:#fff; font-size:12px; font-weight:800; display:inline-flex; align-items:center; justify-content:center; background:#185FA5; }
    .cc-vac .cc-num { background:#A32D2D; } .cc-expo .cc-num { background:#3B7A1E; }
    .cc-ruta { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr) 120px; gap:8px; }
    .cc-cobro { display:grid; grid-template-columns:minmax(0,200px) minmax(0,1fr); gap:12px; align-items:end; margin-top:6px; }
    .cc-ruta > div, .cc-cobro > div { min-width:0; }
    .cc-ruta input, .cc-cobro input { width:100%; max-width:100%; box-sizing:border-box; min-width:0; }
    .cc-tramo { min-width:0; overflow:hidden; } .cc-fijo { overflow:hidden; text-overflow:ellipsis; }
    .cc-fijo { border:1px solid #e2ddd5; border-radius:8px; padding:8px 10px; background:#fff; font-size:13.5px; min-height:38px; color:#4a3e33; }
    .cc-lig { font-size:11px; color:#6b5f52; background:#F2EDE6; border-radius:8px; padding:1px 7px; }
    .cc-enlace { font-size:11.5px; color:#6b5f52; margin:4px 0 0 18px; min-height:4px; }
    .cc-usar { border:1px solid currentColor; cursor:pointer; font:inherit; font-size:11px; font-weight:700; margin:2px 4px 2px 0; }
    .cc-ley { display:flex; gap:14px; font-size:11.5px; color:#6b5f52; margin-top:6px; flex-wrap:wrap; } .cc-ley i { display:inline-block; width:14px; height:4px; border-radius:2px; margin-right:5px; vertical-align:middle; }
    .cc-res { border:2px solid #2C1E0F; border-radius:14px; padding:14px 16px; margin-top:14px; background:#fff; }
    .cc-top { display:flex; gap:18px; align-items:center; flex-wrap:wrap; } .cc-sep { border-left:1px solid #e2ddd5; padding-left:18px; }
    .cc-et { font-size:11px; color:#6b5f52; text-transform:uppercase; letter-spacing:.4px; font-weight:700; }
    .cc-big { font-size:30px; font-weight:800; }
    .cc-kms { display:flex; height:26px; border-radius:7px; overflow:hidden; margin:12px 0 4px; font-size:11px; color:#fff; font-weight:700; }
    .cc-kms span { display:flex; align-items:center; justify-content:center; white-space:nowrap; overflow:hidden; }
    .cc-tabla { width:100%; border-collapse:collapse; font-size:13px; margin-top:10px; }
    .cc-tabla th { text-align:left; font-size:10.5px; color:#6b5f52; text-transform:uppercase; padding:6px 8px; border-bottom:1px solid #e2ddd5; white-space:nowrap; }
    .cc-tabla td { padding:7px 8px; border-bottom:1px solid #f0ece6; } .cc-tabla .n { text-align:right; white-space:nowrap; }
    .cc-tabla tr.cc-tot td { font-weight:800; border-top:2px solid #2C1E0F; border-bottom:0; }
    .cc-meta { margin-top:12px; background:#FBF6EC; border:1px solid #EAD9B8; border-radius:10px; padding:10px 12px; font-size:13px; line-height:1.8; }
    @media (max-width:700px) {
      .cc-ruta { grid-template-columns:minmax(0,1fr) minmax(0,1fr); } .cc-ruta > div:last-child { grid-column:span 2; }
      .cc-cobro { grid-template-columns:minmax(0,1fr); } .cc-big { font-size:24px; } .cc-sep { border-left:0; padding-left:0; }
      .cc-tabla th, .cc-tabla td { padding:6px 4px; font-size:12px; } .cc-tabla .cc-c-ruta { display:none; } .cc-tabla th { white-space:normal; }
      .cc-tabla .ca-sem { display:block; width:max-content; margin:2px 0 0 auto; }
    }
    .ca-sem.co-s-v { background:#EAF3DE; color:#3B7A1E; } .ca-sem.co-s-a { background:#FBE3A8; color:#7a3e06; } .ca-sem.co-s-r { background:#FBE4E1; color:#A32D2D; }
    .co-auto { font-size:10px; font-weight:800; padding:2px 7px; border-radius:9px; background:#EAF1FB; color:#185FA5; }
    .co-conds-ro { border:1px solid #e2ddd5; border-radius:12px; padding:10px 14px; background:#fbfaf8; font-size:13px; line-height:1.6; }
    .co-ing.co-s-v { color:#3B7A1E; } .co-ing.co-s-a { color:#B7790B; } .co-ing.co-s-r { color:#B83227; } .co-ing.co-s-n { color:#8a7f73; }
    @media (max-width:700px) {
      .co-contacto { grid-template-columns:1fr 1fr; } .co-campos { grid-template-columns:1fr; }
      .co-grid { grid-template-columns:1fr !important; }
      /* Rutas: cada renglón es una tarjeta */
      .co-rutas thead { display:none; }
      .co-rutas, .co-rutas tbody { display:block; width:100%; }
      .co-rutas tr.co-fila { position:relative; display:grid; grid-template-columns:1fr 1.3fr; gap:8px 10px; border:1px solid #e2ddd5; border-left:5px solid #cfc8bf; border-radius:12px; padding:10px 12px; margin-bottom:10px; background:#fff; }
      .co-rutas tr.co-fila.co-f-v { border-left-color:#3B7A1E; } .co-rutas tr.co-fila.co-f-a { border-left-color:#D99A1E; } .co-rutas tr.co-fila.co-f-r { border-left-color:#B83227; }
      .co-rutas td { display:block; border:0 !important; padding:0 !important; text-align:left !important; }
      .co-rutas td::before { content:attr(data-et); display:block; font-size:10.5px; font-weight:700; color:#6b5f52; text-transform:uppercase; letter-spacing:.3px; margin-bottom:3px; }
      .co-rutas .co-c-or, .co-rutas .co-c-de, .co-rutas .co-c-ing, .co-rutas .co-c-cr, .co-rutas .co-c-ti { grid-column:1 / -1; }
      .co-rutas .co-c-ti { width:auto; min-width:0; }
      .co-ti { flex-direction:row; flex-wrap:wrap; }
      .co-ti select { flex:1 1 calc(50% - 4px); min-width:0; font-size:16px; padding:9px 10px; }
      .co-rutas select { font-size:16px; padding:9px 10px; }
      .co-rutas .co-c-km, .co-rutas .co-c-im, .co-rutas .co-c-cr { min-width:0; width:auto; max-width:none; }
      .co-cf input[type=text], .co-cf input.co-monto { font-size:16px; }
      .ca-g2 { grid-template-columns:1fr; } .ca-g4 { grid-template-columns:1fr 1fr; }
      .ca input { font-size:16px; } .ca-res th, .ca-res td { padding:8px 6px; font-size:12.5px; }
      .ca-pill { font-size:10.5px; padding:1px 6px; } .ca-res th.n, .ca-res td.n { white-space:normal; } .ca-big { font-size:15px; }
      .ca-mapa { height:220px; }
      .co-dem th, .co-dem td { padding:7px 10px; }
      .co-rutas .co-c-or { padding-right:40px !important; }
      .co-rutas .co-c-ing { display:flex; justify-content:space-between; align-items:center; border-top:1px solid #f0ece6 !important; padding-top:8px !important; }
      .co-rutas .co-c-ing::before { margin:0; }
      .co-rutas .co-c-x { position:absolute; top:8px; right:8px; }
      .co-rutas .co-c-x::before { content:none; }
      .co-rutas input { font-size:16px; padding:9px 10px; }
      .co-seg-estado { display:grid; grid-template-columns:1fr 1fr; width:100%; }
      .co-seg-estado button { border-left:0; border-top:1px solid #e2ddd5; padding:10px; }
      /* Botones: enviar arriba y grandes; PDF · Duplicar · Guardar abajo */
      .co-acciones { display:flex; flex-wrap:wrap; gap:8px; }
      .co-acciones button { flex:1 1 30%; padding:11px 6px; }
      #co-e-correo { order:1; flex-basis:100%; } #co-e-wa { order:2; flex-basis:100%; }
      #co-e-pdf { order:3; } #co-e-dup { order:4; } #co-e-guardar { order:5; } #co-e-guardar-pdf { order:6; flex-basis:100%; }
      .modal-tarjeta { padding:16px !important; }
    }
  `;
  document.head.appendChild(s);
}

// Condiciones de una cotización: [{ texto, tipo: "cat" | "demora" | "propia", on }].
// Las nuevas guardan condicionesSel; las de antes del 2026-11-02 usan el texto
// viejo de Ajustes + sus notas (así su PDF no cambia).
export function condicionesDeCot(cot, ajustes) {
  if (Array.isArray(cot.condicionesSel)) return cot.condicionesSel.map(c => ({ ...c, texto: String(c.texto || ""), tipo: c.tipo || "propia", on: c.on !== false })).filter(c => c.texto.trim());
  const lineas = (s) => String(s || "").split(/\n+/).map(x => x.trim()).filter(Boolean);
  return [...lineas(ajustes.condiciones).map(texto => ({ texto, tipo: "cat", on: true })), ...lineas(cot.notas).map(texto => ({ texto, tipo: "propia", on: true }))];
}
// Condiciones de una cotización nueva: catálogo + demoras, todas marcadas.
// 2026-11-24: cada condición del catálogo guarda su id (para reconocerla aunque se corrija la redacción).
function condicionesNuevas(ajustes) {
  return [...catalogoCondiciones(ajustes).map(c => ({ id: c.id, texto: c.texto, tipo: "cat", on: true })),
    ...demorasComoCondiciones(ajustes)];
}

// ---- PDF ----------------------------------------------------------------------
// Una hoja carta (o más si hay muchas rutas): logo, folio, cliente, tabla de
// rutas, condiciones y firma de quien cotizó. Sin ingreso/km (es interno).
// firma: { nombre, puesto, telefono, correo } de quien hizo la cotización (Mi firma);
// si no la ha definido, se usa lo guardado en la cotización.
// opciones.descargar === false: no descarga, solo regresa el archivo.
export async function generarPdf(cot, cliente, ajustes, firma, opciones = {}) {
  const { jsPDF } = await cargarScript(URL_JSPDF, "jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "letter" });
  const CAFE = [44, 30, 15], GRIS = [110, 98, 86];
  const X0 = 18, X1 = 198;
  let y = 16;
  pdf.addImage(LOGO_ALANIS.datos, "JPEG", X0, y - 4, 48, 48 * LOGO_ALANIS.alto / LOGO_ALANIS.ancho);
  pdf.setTextColor(...CAFE); pdf.setFont("helvetica", "bold"); pdf.setFontSize(15);
  pdf.text("COTIZACIÓN", X1, y + 2, { align: "right" });
  pdf.setFontSize(10.5); pdf.text(cot.folio || "", X1, y + 8, { align: "right" });
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(...GRIS);
  pdf.text(`Nuevo Laredo, Tamps., ${fechaLarga(cot.emisionMs || Date.now())}`, X1, y + 13, { align: "right" });
  y += 22;
  pdf.setDrawColor(...CAFE); pdf.setLineWidth(0.6); pdf.line(X0, y, X1, y);
  y += 8;
  pdf.setTextColor(...CAFE); pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
  pdf.text(cliente ? cliente.nombre : (cot.clienteNombre || ""), X0, y);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5); pdf.setTextColor(40, 34, 28);
  if (cot.contacto && cot.contacto.nombre) { y += 5; pdf.text(`Atención: ${cot.contacto.nombre}${cot.contacto.puesto ? ", " + cot.contacto.puesto : ""}`, X0, y); }
  y += 9;
  const intro = `Por medio de la presente le compartimos nuestra propuesta de servicio de autotransporte de carga ${textoCargaServicio(cot)}:`;
  pdf.splitTextToSize(intro, X1 - X0).forEach(l => { pdf.text(l, X0, y); y += 4.6; });
  y += 3;
  // Tabla. Si alguna ruta lleva cruce: Flete · Cruce · Total por viaje.
  const hayCruce = !cot.tiposPorRuta && (cot.rutas || []).some(r => cruceDe(r, cot.tipoServicio));
  const anchoO = hayCruce ? 48 : 68, anchoD = hayCruce ? 46 : 66;
  const cols = hayCruce
    ? [{ t: "Origen", x: X0 + 2 }, { t: "Destino", x: X0 + 52 }, { t: "Flete", x: X0 + 124, d: true }, { t: "Cruce", x: X0 + 128 }, { t: "Total por viaje", x: X1 - 2, d: true }]
    : [{ t: "Origen", x: X0 + 2 }, { t: "Destino", x: X0 + 74 }, { t: "Tarifa por viaje", x: X1 - 2, d: true }];
  const cabecera = () => {
    pdf.setFillColor(245, 239, 230); pdf.rect(X0, y - 4.5, X1 - X0, 7, "F");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.8); pdf.setTextColor(...CAFE);
    cols.forEach(c => pdf.text(c.t, c.x, y, c.d ? { align: "right" } : undefined));
    y += 7; pdf.setFont("helvetica", "normal"); pdf.setTextColor(40, 34, 28);
  };
  // 2026-11-27: si mezcla carga/servicio, una sección por cada combinación.
  const fila = (r) => {
    const o = pdf.splitTextToSize(r.origen || "", anchoO), d = pdf.splitTextToSize(r.destino || "", anchoD);
    const nueva = r.agregadaMs && cot.emisionMs && r.agregadaMs - cot.emisionMs > DIA / 2;
    const alto = Math.max(o.length, d.length, hayCruce && cruceDe(r, cot.tipoServicio) ? 2 : 1) * 4.4 + (nueva ? 3.6 : 0) + 2.6;
    if (y + alto > 238) { pdf.addPage(); y = 20; cabecera(); }
    pdf.setFontSize(9.2);
    o.forEach((l, i) => pdf.text(l, cols[0].x, y + i * 4.4));
    d.forEach((l, i) => pdf.text(l, cols[1].x, y + i * 4.4));
    if (hayCruce) {
      const c = cruceDe(r, cot.tipoServicio);
      pdf.text(dinero(num(r.importe), cot.moneda), cols[2].x, y, { align: "right" });
      if (c) {
        pdf.text(c.modo === "incluido" ? "Incluido" : dinero(c.monto, cot.moneda), cols[3].x, y);
        if (c.aduanaNombre) { pdf.setFontSize(7.5); pdf.setTextColor(...GRIS); pdf.text(c.aduanaNombre, cols[3].x, y + 3.8); pdf.setTextColor(40, 34, 28); pdf.setFontSize(9.2); }
      } else pdf.text("—", cols[3].x, y);
      pdf.setFont("helvetica", "bold");
      pdf.text(`${dinero(totalViaje(r, cot.tipoServicio))} ${cot.moneda}`, cols[4].x, y, { align: "right" });
    } else {
      pdf.setFont("helvetica", "bold");
      pdf.text(`${dinero(num(r.importe))} ${cot.moneda}`, cols[2].x, y, { align: "right" });
    }
    pdf.setFont("helvetica", "normal");
    if (nueva) { pdf.setFontSize(7.5); pdf.setTextColor(...GRIS); pdf.text(`Ruta agregada el ${fecha(r.agregadaMs)}`, cols[0].x, y + Math.max(o.length, d.length) * 4.4); pdf.setTextColor(40, 34, 28); }
    y += alto;
    pdf.setDrawColor(230, 224, 216); pdf.setLineWidth(0.2); pdf.line(X0, y - 3.6, X1, y - 3.6);
  };
  const grupos = esMixta(cot) ? gruposDe(cot) : [{ rutas: cot.rutas || [] }];
  grupos.forEach((g, gi) => {
    if (g.carga) {
      if (y + 22 > 238) { pdf.addPage(); y = 20; }
      if (gi) y += 2;
      pdf.setFillColor(...CAFE); pdf.rect(X0, y - 4.5, X1 - X0, 6.6, "F");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.8); pdf.setTextColor(255, 255, 255);
      pdf.text(`${(CARGAS[g.carga] || "").toUpperCase()} · ${(SERVICIOS[g.servicio] || "").toUpperCase()}`, X0 + 2.5, y);
      y += 6.8;
    }
    cabecera();
    g.rutas.forEach(fila);
  });
  // Condiciones
  y += 4;
  const marcadas = condicionesDeCot(cot, ajustes).filter(c => c.on);
  const condiciones = marcadas.map(c => textoCondicion(c, cot.moneda, ajustes));
  const tCruces = textosCruce(cot);
  if (tCruces.length) condiciones.splice(marcadas.filter(c => c.tipo === "cat").length, 0, ...tCruces); // después del catálogo
  condiciones.push(cot.vencimientoMs ? `Vigencia: ${textoVigencia(cot.vigenciaDias)} (hasta el ${fechaLarga(cot.vencimientoMs)}).` : "Vigencia: único evento (tarifa válida para un solo servicio).");
  // Solo si ninguna condición ya dice la moneda (las de antes del catálogo).
  if (cot.moneda === "USD" && !marcadas.some(c => c.texto.includes(MARCA_MONEDA))) condiciones.push("Importes en dólares americanos (USD).");
  // 2026-12-14: condiciones en letra chica (7.5 pt, gris) para que no ocupen más que la cotización.
  if (y + 10 + condiciones.length * 4 > 250) { pdf.addPage(); y = 20; }
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5); pdf.setTextColor(...CAFE); pdf.text("Condiciones", X0, y); y += 4.6;
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(...GRIS);
  condiciones.forEach(t => pdf.splitTextToSize("•  " + t, X1 - X0 - 4).forEach((l, i) => { pdf.text(i ? "   " + l : l, X0 + 1, y); y += 3.5; }));
  pdf.setFontSize(9); pdf.setTextColor(40, 34, 28);
  // Firma
  if (y + 30 > 262) { pdf.addPage(); y = 20; }
  y += 8;
  pdf.text("Quedo a sus órdenes.", X0, y); y += 10;
  const f = { ...(cot.creadoPor || {}), ...Object.fromEntries(Object.entries(firma || {}).filter(([, v]) => v)) };
  pdf.setFont("helvetica", "bold"); pdf.setTextColor(...CAFE); pdf.text(f.nombre || "", X0, y); y += 4.8;
  pdf.setFont("helvetica", "normal"); pdf.setTextColor(40, 34, 28);
  [f.puesto, "Autotransportes Alanis", [f.correo, f.telefono].filter(Boolean).join(" · ")].filter(Boolean).forEach(t => { pdf.text(t, X0, y); y += 4.6; });
  // Pie
  const paginas = pdf.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    pdf.setPage(p);
    if (cot.estado === "cancelada") { // leyenda de agua (2026-11-24)
      pdf.saveGraphicsState();
      if (pdf.GState) pdf.setGState(new pdf.GState({ opacity: 0.16 }));
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(78); pdf.setTextColor(163, 45, 45);
      pdf.text("CANCELADA", 42, 205, { angle: 40 });
      pdf.restoreGraphicsState();
      pdf.setFont("helvetica", "normal");
    }
    pdf.setFontSize(7.5); pdf.setTextColor(...GRIS);
    pdf.text("Autotransportes Alanis · Carretera Aeropuerto Km 2.75, Col. América 4, Nuevo Laredo, Tamps., C.P. 88299 · (867) 711 6565", 108, 269, { align: "center" });
    // 2026-12-14: folio y número de página abajo a la derecha, en todas las hojas.
    pdf.text(`${cot.folio ? cot.folio + " · " : ""}${p} de ${paginas}`, X1, 273.5, { align: "right" });
  }
  const nombre = `${cot.folio || "cotizacion"}.pdf`;
  if (opciones.descargar !== false) pdf.save(nombre);
  return { nombre, blob: pdf.output("blob"), base64: pdf.output("datauristring").split(",")[1] };
}

// ---- Pantalla -----------------------------------------------------------------
export function iniciarComercial(contenedor, datosUsuario, uid, correo) {
  inyectarEstilos();
  const esAdmin = (datosUsuario && datosUsuario.rol) === "admin";
  const yo = { uid, nombre: (datosUsuario && datosUsuario.nombre) || "", puesto: (datosUsuario && datosUsuario.puesto) || "", correo: correo || (datosUsuario && datosUsuario.email) || "" };
  contenedor.innerHTML = `
    <section class="panel">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
        <div><h2 style="margin:0;">Comercial</h2><p class="nota" style="margin:3px 0 0;">Clientes, cotizaciones y rutas.${esAdmin ? "" : " Ves solo tus cotizaciones."}</p></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="secundario" id="co-firma">Mi firma</button><button type="button" class="secundario" id="co-calc">Calculadora</button><button type="button" id="co-nueva">+ Nueva cotización</button></div>
      </div>
      <div class="co-tabs" id="co-tabs"></div>
      <div id="co-error" class="error"></div>
      <p id="co-exito" class="nota oculto" style="color:#1c7a41;"></p>
      <div id="co-cuerpo"><p class="nota">Cargando…</p></div>
    </section>`;
  const $ = (s) => contenedor.querySelector(s);
  let tab = "clientes";
  let clientes = null, cotizaciones = null, rutas = new Map();
  let ajustes = { ...AJUSTES_BASE };
  let editor = null;    // cotización en edición { ...datos, _nueva, _id }
  let fichaId = null;   // cliente abierto
  const fc = { q: "", vista: "todos" };       // filtros de Clientes
  const fq = { q: "", estado: "" };            // filtros de Cotizaciones
  const desdePanel = tomarFiltro("comercial");  // { tab, estado } si se abrió desde el Panel
  if (desdePanel) { if (desdePanel.tab) tab = desdePanel.tab; if (desdePanel.estado != null) fq.estado = desdePanel.estado; }

  function avisar(t) { const e = $("#co-exito"); e.textContent = t; e.classList.remove("oculto"); setTimeout(() => e.classList.add("oculto"), 6000); }
  function error(t) { $("#co-error").textContent = t || ""; }

  // ---- Lectura ----
  const cancelar = [];
  cancelar.push(onSnapshot(collection(db, COL_CLI), (s) => { clientes = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data() }])); render(); },
    (e) => error("No se pudieron leer los clientes: " + e.message)));
  const qCot = esAdmin ? collection(db, COL_COT) : query(collection(db, COL_COT), where("creadoPorUid", "==", uid));
  cancelar.push(onSnapshot(qCot, (s) => { cotizaciones = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data() }])); render(); },
    (e) => error("No se pudieron leer las cotizaciones: " + e.message)));
  cancelar.push(onSnapshot(collection(db, COL_RUT), (s) => { rutas = new Map(s.docs.map(d => [d.id, { id: d.id, ...d.data() }])); if (tab === "rutas") render(); }, () => {}));
  let firmas = new Map(); // uid → { puesto, telefono }
  cancelar.push(onSnapshot(collection(db, COL_FIR), (s) => { firmas = new Map(s.docs.map(d => [d.id, d.data()])); }, () => {}));
  const firmaDe = (uidCreador) => firmas.get(uidCreador) || null;
  cancelar.push(onSnapshot(doc(db, COL_CFG, "ajustes"), (s) => { ajustes = { ...AJUSTES_BASE, ...(s.exists() ? s.data() : {}) }; }, () => {}));
  const vigilar = setInterval(() => { if (!contenedor.isConnected) { clearInterval(vigilar); cancelar.forEach(c => c()); } }, 3000);

  const listaCot = () => [...(cotizaciones || new Map()).values()].sort((a, b) => (b.emisionMs || 0) - (a.emisionMs || 0));
  const cotDeCliente = (id) => listaCot().filter(c => c.clienteId === id);
  const semaforo = (v, servicio, km) => {
    if (v == null) return "co-s-n";
    const u = umbralDe(ajustes, servicio, num(km));
    return v >= u.verde ? "co-s-v" : v >= u.ambar ? "co-s-a" : "co-s-r";
  };
  // Celda de ingreso/km: número en color y el umbral aplicado (title).
  const celdaIng = (v, servicio, km) => {
    const cls = semaforo(v, servicio, km), u = umbralDe(ajustes, servicio, num(km));
    const tit = num(km) ? `${u.tramo} ${SERVICIOS[servicio] || ""}: verde ${u.verde} o más, ámbar ${u.ambar} o más` : "";
    return `<span class="co-ing ${cls}" title="${esc(tit)}">${v == null ? "—" : dinero(v)}</span>`;
  };
  // Importe sugerido = km × umbral verde (MXN); en USD, entre el TC.
  const sugerida = (servicio, km, moneda, tc) => {
    const k = num(km); if (!k) return null;
    const u = umbralDe(ajustes, servicio, k); if (!u.verde) return null;
    const mxn = k * u.verde;
    return Math.round((moneda === "USD" ? mxn / (num(tc) || 1) : mxn) * 100) / 100;
  };
  const chipEstado = (c) => { const e = estadoDe(c); return `<span class="co-chip ${ESTADOS[e].clase}">${ESTADOS[e].txt}</span>`; };
  const chipCarga = (t) => t ? `<span class="co-chip ${t === "seca" ? "co-seca" : "co-refri"}">${esc((CARGAS[t] || t).toUpperCase())}</span>` : "";

  function renderTabs() {
    const ts = [["clientes", "Clientes"], ["cotizaciones", "Cotizaciones"], ["rutas", "Rutas"]];
    $("#co-tabs").innerHTML = ts.map(([k, t]) => `<button type="button" class="co-tab${tab === k && !editor && !fichaId ? " activo" : ""}" data-t="${k}">${t}</button>`).join("");
    $("#co-tabs").querySelectorAll("[data-t]").forEach(b => b.addEventListener("click", () => { tab = b.dataset.t; editor = null; fichaId = null; error(); render(); }));
  }
  function render() {
    renderTabs();
    if (!clientes || !cotizaciones) { $("#co-cuerpo").innerHTML = `<p class="nota">Cargando…</p>`; return; }
    if (editor) return renderEditor();
    if (fichaId) return renderFicha();
    if (tab === "cotizaciones") return renderCotizaciones();
    if (tab === "rutas") return renderRutas();
    return renderClientes();
  }
  // ---- Calculadora (2026-11-02): tarifa de una ruta sin cliente ni cotización ----
  // Misma lógica que el editor: catálogo, km de camión por ORS, mapa con puntos vía,
  // tramo RC/RL y umbrales de Configuración. Muestra Nacional, Importación y
  // Exportación a la vez. No guarda nada (salvo "Guardar ruta en catálogo").
  // El último cálculo se conserva mientras la página siga abierta.
  let calc = null;
  function abrirCalculadora() {
    if (!calc) calc = { origen: "", destino: "", km: "", vias: [], servicio: "importacion", moneda: "MXN", tc: ajustes.tipoCambio, carga: "refrigerada", cruceSi: "no", aduana: CRUCES_BASE[0].id, prueba: "" };
    const c = calc, celular = window.innerWidth <= 700;
    let linea = null, mapa = null, capa = null;
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    const lugares = [...new Set([...rutas.values()].flatMap(r => [r.origen, r.destino]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    ov.innerHTML = `<div class="modal-tarjeta ca" style="max-width:860px;width:100%;max-height:94vh;overflow:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><h2 style="margin:0;font-size:18px;">Calculadora</h2><button type="button" class="secundario co-mini" data-cerrar>✕</button></div>
      <div style="margin:10px 0 4px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;"><span class="co-seg"><button type="button" class="activo">Una ruta</button><button type="button" id="ca-a-circ">Circuito completo</button></span><button type="button" class="secundario co-mini" id="ca-factura">📄 Cargar factura</button></div>
      <div id="ca-fact-info"></div>
      <p class="nota" style="margin:4px 0 12px;">Tarifa de una ruta con los umbrales de Configuración. No pide cliente ni guarda cotización.</p>
      ${ajustes.orsKey ? "" : `<datalist id="ca-lugares">${lugares.map(l => `<option value="${esc(l)}">`).join("")}</datalist>`}
      <div class="ca-g2">
        <div><label>Origen</label><div class="co-ac"><input type="text" id="ca-or" list="ca-lugares" value="${esc(c.origen)}" placeholder="${ajustes.orsKey ? "Escribe la ciudad…" : "Ciudad, estado"}" autocomplete="off"></div></div>
        <div><label>Destino</label><div class="co-ac"><input type="text" id="ca-de" list="ca-lugares" value="${esc(c.destino)}" placeholder="${ajustes.orsKey ? "Escribe la ciudad…" : "Ciudad, estado"}" autocomplete="off"></div></div>
      </div>
      <div class="nota" id="ca-hint" style="margin-top:6px;min-height:16px;"></div>
      ${celular ? `<details id="ca-det"><summary class="co-link" style="font-size:13px;margin:4px 0;">Ver mapa</summary>` : ""}
      <div class="co-mapa ca-mapa" id="ca-mapa"><p class="nota" style="padding:12px;">El mapa aparece cuando hay origen y destino.</p></div>
      <div id="ca-vias" style="margin-top:6px;"></div>
      ${ajustes.orsKey ? `<div class="co-ac" style="margin-top:6px;"><input type="text" id="ca-via" placeholder="Agregar punto vía (ciudad intermedia)…" autocomplete="off"></div>` : ""}
      ${celular ? `</details>` : ""}
      <div class="ca-g4" style="margin-top:12px;">
        <div><label>Km (camión)</label><input type="number" min="1" id="ca-km" value="${esc(c.km)}"><small class="nota" id="ca-tramo"></small></div>
        <div><label>Moneda</label><span class="co-seg" id="ca-mon"></span></div>
        <div id="ca-tc-caja"><label>Tipo de cambio</label><input type="number" step="0.01" id="ca-tc" value="${esc(c.tc)}"></div>
        <div><label>Tipo de carga</label><span class="co-seg" id="ca-carga"></span></div>
      </div>
      <div class="ca-res" id="ca-res"></div>
      <div id="ca-cruce" style="margin-top:10px;"></div>
      <div class="ca-prueba">
        <div style="min-width:190px;"><label>¿Y si cobro…? (flete)</label><input type="number" min="0" step="0.01" id="ca-prueba" value="${esc(c.prueba)}" placeholder="Importe"></div>
        <div id="ca-prueba-res" style="flex:1;min-width:220px;"></div>
      </div>
      <div class="error" id="ca-err"></div>
      <div class="co-acciones">
        <button type="button" class="secundario" id="ca-limpiar">Limpiar</button>
        <button type="button" class="secundario" id="ca-copiar">Copiar resumen</button>
        <button type="button" class="secundario" id="ca-cat">Guardar ruta en catálogo</button>
        <button type="button" id="ca-conv">Convertir en cotización →</button>
      </div></div>`;
    document.body.appendChild(ov);
    const q = (s) => ov.querySelector(s);
    const errC = (t) => { q("#ca-err").textContent = t || ""; };
    const hintC = (t) => { q("#ca-hint").innerHTML = t || ""; };
    const cerrar = () => { if (mapa) mapa.remove(); ov.remove(); };
    ov.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", cerrar));
    q("#ca-a-circ").addEventListener("click", () => { cerrar(); abrirCircuito(); });
    q("#ca-limpiar").addEventListener("click", () => { calc = null; cerrar(); abrirCalculadora(); }); // 2026-11-17: empezar de cero
    // Factura (2026-11-17): llena origen, destino, km (manda el de la factura), flete y TC.
    const pintarFactura = () => {
      const fa = c.factura, caja = q("#ca-fact-info");
      if (!fa) { caja.innerHTML = ""; return; }
      caja.innerHTML = `<div class="cc-fact">📄 <b>Factura ${esc(fa.folio)}</b> · ${esc(fa.cliente)} · ${esc(fa.ruta)}${fa.estadoRent ? ` <span class="nota">· ${esc(textoRent(fa.estadoRent))}</span>` : ""} <button type="button" class="co-link" id="ca-fact-quitar" style="font-size:12px;">quitar</button></div>`;
      q("#ca-fact-quitar").addEventListener("click", () => { delete c.factura; delete c.kmFactura; c.usarKmOrs = false; pintarFactura(); calcular(); });
    };
    q("#ca-factura").addEventListener("click", () => abrirCargaFactura({
      esDueno: esDuenoRentabilidad(datosUsuario, yo.correo), orsKey: ajustes.orsKey, por: { uid, nombre: yo.nombre },
      alUsar: ({ f, origen, destino, estadoRent }) => {
        const k = f.calculos || {};
        c.origen = origen.label; c.origenCoord = { lng: origen.lng, lat: origen.lat };
        c.destino = destino.label; c.destinoCoord = { lng: destino.lng, lat: destino.lat };
        c.vias = []; c._viasTocadas = true; linea = null;
        c.kmFactura = k.km; c.km = k.km; c.usarKmOrs = false;
        c.moneda = f.moneda === "USD" ? "USD" : "MXN";
        if (c.moneda === "USD" && f.tipoCambio) { c.tc = f.tipoCambio; q("#ca-tc").value = c.tc; }
        c.prueba = k.flete != null ? String(k.flete) : "";
        c.servicio = servicioProbable(f);
        c.factura = { folio: f.factura || "", cliente: (f.cliente || {}).nombre || "", ruta: f.ruta || "", estadoRent };
        q("#ca-or").value = c.origen; q("#ca-de").value = c.destino; q("#ca-km").value = c.km; q("#ca-prueba").value = c.prueba;
        pintarVias(); pintarFactura(); calcular();
      },
    }));
    const segC = (caja, campo, opciones) => {
      caja.innerHTML = opciones.map(([v, t]) => `<button type="button" class="${String(c[campo]) === String(v) ? "activo" : ""}" data-v="${esc(v)}">${t}</button>`).join("");
      caja.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { c[campo] = b.dataset.v; pintar(); }));
    };
    const fmt = (n) => c.moneda === "USD" ? dinero(n, "USD") : `${dinero(n)} MXN`;
    const enMoneda = (mxn) => mxn == null ? null : Math.round((c.moneda === "USD" ? mxn / (num(c.tc) || 1) : mxn) * 100) / 100;
    const montoCruceC = () => montoCruce(c.aduana, c.moneda);
    // Resultado: los tres servicios, el cruce y el "¿y si cobro…?".
    function pintar() {
      const km = num(c.km);
      segC(q("#ca-mon"), "moneda", [["MXN", "MXN"], ["USD", "USD"]]);
      segC(q("#ca-carga"), "carga", Object.entries(CARGAS));
      q("#ca-tc-caja").style.display = c.moneda === "USD" ? "" : "none";
      q("#ca-tramo").textContent = km ? `${tipoRutaTxt(km)}${c.kmOrs && c.kmOrs !== km ? ` · ORS ${miles(c.kmOrs)}` : ""}` : "";
      q("#ca-res").innerHTML = `<table><thead><tr><th>Servicio</th><th class="n">Tarifa sugerida</th><th class="n">Mínima (ámbar)</th></tr></thead><tbody>
        ${Object.entries(SERVICIOS).map(([s, nombre]) => {
          const u = umbralDe(ajustes, s, km);
          return `<tr data-s="${s}" class="${c.servicio === s ? "sel" : ""}"><td>${esc(nombre)}${km ? ` <span class="ca-tramo">${u.tramo}</span>` : ""}${c.servicio === s ? ` <span class="co-chip co-gris" style="font-size:9.5px;">ELEGIDO</span>` : ""}</td>
            <td class="n ca-v"><b class="${c.servicio === s ? "ca-big" : ""}">${km ? fmt(enMoneda(km * u.verde)) : "—"}</b>${km ? `<br><span class="ca-pill ca-pv">${dinero(u.verde)} / km</span>` : ""}</td>
            <td class="n ca-a">${km ? fmt(enMoneda(km * u.ambar)) : "—"}${km ? `<br><span class="ca-pill ca-pa">${dinero(u.ambar)} / km</span>` : ""}</td></tr>`;
        }).join("")}</tbody></table>`;
      q("#ca-res").querySelectorAll("tr[data-s]").forEach(tr => tr.addEventListener("click", () => { c.servicio = tr.dataset.s; pintar(); }));
      // Cruce (solo Importación / Exportación)
      const cc = q("#ca-cruce");
      if (conCruce(c.servicio)) {
        const aduanas = crucesDe(ajustes);
        cc.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><label style="margin:0;">Incluye cruce</label><span class="co-seg" id="ca-cr"></span>
          ${c.cruceSi === "si" ? `<span class="co-seg" id="ca-ad"></span><span style="font-size:13px;">Cruce: <b>${montoCruceC() ? fmt(montoCruceC()) : "sin monto en Configuración"}</b> <small class="nota">(aparte del flete)</small></span>` : ""}</div>`;
        segC(q("#ca-cr"), "cruceSi", [["no", "No"], ["si", "Sí"]]);
        if (q("#ca-ad")) segC(q("#ca-ad"), "aduana", aduanas.map(a => [a.id, a.corto]));
      } else cc.innerHTML = "";
      pintarPrueba();
    }
    function pintarPrueba() {
      const km = num(c.km), imp = num(c.prueba), caja = q("#ca-prueba-res");
      if (!km || imp == null) { caja.innerHTML = `<span class="nota">Escribe un importe para ver su ingreso por km.</span>`; return; }
      const ing = (c.moneda === "USD" ? imp * (num(c.tc) || 0) : imp) / km;
      const u = umbralDe(ajustes, c.servicio, km), cls = ing >= u.verde ? "co-s-v" : ing >= u.ambar ? "co-s-a" : "co-s-r";
      const txt = { "co-s-v": "VERDE", "co-s-a": "ÁMBAR", "co-s-r": "ROJO" }[cls];
      const sug = enMoneda(km * u.verde), dif = imp - sug;
      const tope = Math.max(u.verde * 1.3, ing * 1.05, 1), pos = (x) => Math.min(100, Math.max(0, x / tope * 100));
      caja.innerHTML = `<div style="font-size:13px;margin-bottom:8px;">Ingreso por km <span class="co-ing ${cls}" style="font-size:18px;">${dinero(ing)}</span> <span class="ca-sem ${cls}">${txt}</span>
          <span class="nota"> · ${Math.abs(dif) < 0.005 ? "igual a la sugerida" : `${fmt(Math.abs(dif))} ${dif > 0 ? "arriba" : "abajo"} de la sugerida`}</span></div>
        <div class="ca-barra" style="background:linear-gradient(90deg,#F6D2CD 0 ${pos(u.ambar)}%,#FBE3A8 ${pos(u.ambar)}% ${pos(u.verde)}%,#DCEBCB ${pos(u.verde)}%);"><i style="left:calc(${pos(ing)}% - 2px);"></i></div>
        <div class="nota" style="display:flex;justify-content:space-between;margin-top:3px;"><span>rojo</span><span>ámbar ${dinero(u.ambar)}</span><span>verde ${dinero(u.verde)}</span></div>`;
    }
    // ---- Ruta: catálogo, ORS y mapa ----
    const pintarVias = () => {
      q("#ca-vias").innerHTML = c.vias.length ? `<small class="nota">Pasa por:</small> ${c.vias.map((v, k) => `<span class="co-via">${esc(v.label)} <button type="button" class="co-link" data-qv="${k}" style="text-decoration:none;color:#A32D2D;">✕</button></span>`).join("")}` : "";
      q("#ca-vias").querySelectorAll("[data-qv]").forEach(b => b.addEventListener("click", () => { c.vias.splice(Number(b.dataset.qv), 1); pintarVias(); calcular(); }));
    };
    async function dibujar() {
      if (!linea || !c.origenCoord || !c.destinoCoord) return;
      try { cargarCss(URL_LEAFLET_CSS); await cargarScript(URL_LEAFLET_JS, "L"); } catch (x) { errC("No se pudo cargar el mapa."); return; }
      const L = window.L, div = q("#ca-mapa");
      if (!mapa) { div.innerHTML = ""; mapa = L.map(div); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 18 }).addTo(mapa); }
      if (capa) capa.remove();
      capa = L.layerGroup().addTo(mapa);
      const trazo = L.polyline(linea, { color: "#2C1E0F", weight: 4 }).addTo(capa);
      const punto = (p, txt, color) => L.circleMarker([p.lat, p.lng], { radius: 7, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }).addTo(capa).bindTooltip(txt);
      punto(c.origenCoord, c.origen, "#3B7A1E"); punto(c.destinoCoord, c.destino, "#A32D2D");
      c.vias.forEach(v => punto(v, v.label, "#D99A1E"));
      mapa.invalidateSize(); mapa.fitBounds(trazo.getBounds(), { padding: [24, 24] });
    }
    async function calcular() {
      errC();
      const cat = c.origen && c.destino ? rutaDelCatalogo(c.origen, c.destino) : null;
      if (cat) {
        if (cat.origenCoord && !c.origenCoord) c.origenCoord = cat.origenCoord;
        if (cat.destinoCoord && !c.destinoCoord) c.destinoCoord = cat.destinoCoord;
        if (cat.vias && !c.vias.length && !c._viasTocadas) c.vias = cat.vias.map(v => ({ ...v }));
        if (cat.km && !c.kmFactura && !c.vias.length === !(cat.vias || []).length) { c.km = cat.km; q("#ca-km").value = c.km; }
        pintarVias();
      }
      if (!ajustes.orsKey || !c.origenCoord || !c.destinoCoord) {
        hintC(c.kmFactura ? `${miles(c.kmFactura)} km de la factura (Carta Porte)` : cat ? `del catálogo${(cat.vias || []).length ? " · vía " + cat.vias.map(v => v.label.split(",")[0]).join(", ") : ""}` : (c.origen && c.destino ? (ajustes.orsKey ? "Elige origen y destino de la lista para calcular los km." : "Ruta nueva: escribe los km.") : ""));
        pintar(); return;
      }
      hintC("Calculando ruta de camión…");
      try {
        const res = await orsRuta([c.origenCoord, ...c.vias, c.destinoCoord], ajustes.orsKey);
        linea = res.linea; c.kmOrs = res.km;
        if (c.kmFactura) { // manda el km de la factura; ORS solo como referencia (se puede usar con un toque)
          c.km = c.usarKmOrs ? res.km : c.kmFactura;
          const dif = c.kmFactura ? Math.round((res.km - c.kmFactura) / c.kmFactura * 1000) / 10 : 0;
          hintC(`Factura ${miles(c.kmFactura)} km · ORS ${miles(res.km)} km (${dif > 0 ? "+" : ""}${dif} %) · usando <b>${c.usarKmOrs ? "ORS" : "factura"}</b> <button type="button" class="co-link" id="ca-km-alt" style="font-size:12px;">usar ${c.usarKmOrs ? "factura" : "ORS"}</button>`);
          const alt = q("#ca-km-alt"); if (alt) alt.addEventListener("click", () => { c.usarKmOrs = !c.usarKmOrs; calcular(); });
          q("#ca-km").value = c.km;
          pintar(); await dibujar(); return;
        }
        const viasCat = cat && JSON.stringify((cat.vias || []).map(v => v.label)) === JSON.stringify(c.vias.map(v => v.label));
        if (cat && cat.km && viasCat) {
          c.km = cat.km;
          hintC(cat.km === res.km ? "del catálogo · igual a ORS" : `Catálogo ${miles(cat.km)} km · ORS ${miles(res.km)} km <button type="button" class="co-link" id="ca-usar" style="font-size:12px;">usar ${miles(res.km)}</button>`);
          const u = q("#ca-usar"); if (u) u.addEventListener("click", () => { c.km = res.km; q("#ca-km").value = c.km; hintC(`${miles(res.km)} km por ORS (camión)`); pintar(); });
        } else { c.km = res.km; hintC(`${cat ? "Con vías" : "Ruta nueva"} · ${miles(res.km)} km por ORS (camión)`); }
        q("#ca-km").value = c.km;
        pintar(); await dibujar();
      } catch (x) { hintC(""); errC(x.message || "No se pudo calcular la ruta."); pintar(); }
    }
    // Campos
    ["or", "de"].forEach(k => {
      const inp = q(`#ca-${k}`), campo = k === "or" ? "origen" : "destino";
      const sinFactura = () => { if (c.factura) { delete c.factura; delete c.kmFactura; c.usarKmOrs = false; pintarFactura(); } };
      inp.addEventListener("input", () => { sinFactura(); c[campo] = inp.value; delete c[campo + "Coord"]; linea = null; if (!ajustes.orsKey && c.origen && c.destino) calcular(); });
      if (ajustes.orsKey) autocompletar(inp, (op) => { sinFactura(); c[campo] = op.label; c[campo + "Coord"] = { lng: op.lng, lat: op.lat }; calcular(); });
    });
    const via = q("#ca-via");
    if (via) autocompletar(via, (op) => { c.vias.push({ label: op.label, lng: op.lng, lat: op.lat }); c._viasTocadas = true; via.value = ""; pintarVias(); calcular(); });
    q("#ca-km").addEventListener("input", (ev) => { c.km = ev.target.value; pintar(); });
    q("#ca-tc").addEventListener("input", (ev) => { c.tc = num(ev.target.value); pintar(); });
    q("#ca-prueba").addEventListener("input", (ev) => { c.prueba = ev.target.value; pintarPrueba(); });
    const det = q("#ca-det"); if (det) det.addEventListener("toggle", () => { if (det.open) { if (mapa) mapa.invalidateSize(); else dibujar(); } });
    // Acciones
    q("#ca-copiar").addEventListener("click", async () => {
      const km = num(c.km);
      if (!c.origen || !c.destino || !km) { errC("Falta la ruta o los km."); return; }
      const u = umbralDe(ajustes, c.servicio, km);
      // 2026-11-03: una idea por línea. Negritas en dos versiones: *texto* para
      // WhatsApp (texto simple) y <b> para Outlook/Teams (HTML); cada app toma la suya.
      const sinPais = (t) => String(t || "").replace(/,\s*(México|Mexico|Estados Unidos|EE\.?\s*UU\.?|USA|United States)\s*$/i, "").trim();
      const ingKm = (imp) => (c.moneda === "USD" ? imp * (num(c.tc) || 0) : imp) / km;
      const semTxt = (ing) => ing >= u.verde ? "verde" : ing >= u.ambar ? "ámbar" : "rojo";
      // Cada línea: lista de partes [texto, negrita?]
      const lineas = [
        [[`${sinPais(c.origen)} → ${sinPais(c.destino)}`]],
        [[`${miles(km)} km`, 1], [` · ${tipoRutaTxt(km)}${c.vias.length ? " · vía " + c.vias.map(v => v.label.split(",")[0]).join(", ") : ""}`]],
        [[`${SERVICIOS[c.servicio]} ${CARGAS[c.carga].toLowerCase()}`]],
        [["Sugerida: "], [fmt(enMoneda(km * u.verde)), 1], [" · "], [`${dinero(u.verde)}/km`, 1]],
        [["Mínima: "], [fmt(enMoneda(km * u.ambar)), 1], [" · "], [`${dinero(u.ambar)}/km`, 1]],
      ];
      if (num(c.prueba) != null) { const ing = ingKm(num(c.prueba)); lineas.push([["Propuesta: "], [fmt(num(c.prueba)), 1], [" · "], [`${dinero(ing)}/km`, 1], [` (${semTxt(ing)})`]]); }
      if (conCruce(c.servicio)) lineas.push([[c.cruceSi === "si" ? `Cruce ${aduanaDe(c.aduana).corto}: ${fmt(montoCruceC())}` : "Sin cruce", 1]]);
      const texto = lineas.map(l => l.map(([s, n]) => n ? `*${s}*` : s).join("")).join("\n");
      const html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:14px;">${lineas.map(l => l.map(([s, n]) => n ? `<b>${esc(s)}</b>` : esc(s)).join("")).join("<br>")}</div>`;
      try {
        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([texto], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
        } else await navigator.clipboard.writeText(texto);
      } catch (x) {
        try { await navigator.clipboard.writeText(texto); }
        catch (y) { const ta = document.createElement("textarea"); ta.value = texto; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (z) {} ta.remove(); }
      }
      const b = q("#ca-copiar"); b.textContent = "Copiado ✓"; setTimeout(() => { b.textContent = "Copiar resumen"; }, 2000);
    });
    q("#ca-cat").addEventListener("click", async () => {
      errC();
      if (!c.origen || !c.destino || !num(c.km)) { errC("Falta la ruta o los km."); return; }
      const datos = { origen: c.origen.trim(), destino: c.destino.trim(), km: num(c.km), kmOrs: c.kmOrs || null, origenCoord: c.origenCoord || null, destinoCoord: c.destinoCoord || null, vias: c.vias || [], fuente: c.kmOrs ? "ORS" : "manual", actualizadoMs: Date.now() };
      try {
        const cat = rutaDelCatalogo(c.origen, c.destino);
        if (cat) { await updateDoc(doc(db, COL_RUT, cat.id), datos); rutas.set(cat.id, { ...cat, ...datos }); }
        else { const ref = doc(collection(db, COL_RUT)); await setDoc(ref, { ...datos, clave: "", creadoMs: Date.now(), creadoPor: { uid, nombre: yo.nombre } }); rutas.set(ref.id, { id: ref.id, ...datos }); }
        const b = q("#ca-cat"); b.textContent = "Guardada en catálogo ✓"; b.disabled = true;
      } catch (x) { errC("No se pudo guardar: " + x.message); }
    });
    q("#ca-conv").addEventListener("click", () => {
      const km = num(c.km);
      if (!c.origen || !c.destino || !km) { errC("Falta la ruta o los km."); return; }
      const sug = enMoneda(km * umbralDe(ajustes, c.servicio, km).verde), prop = num(c.prueba);
      cerrar();
      fichaId = null; abrirEditor(null);
      Object.assign(editor, {
        tipoServicio: c.servicio, moneda: c.moneda, tipoCambio: c.moneda === "USD" ? num(c.tc) : ajustes.tipoCambio, tipoCarga: c.carga,
        rutas: [{ origen: c.origen, destino: c.destino, km, importe: prop != null ? prop : sug, importeAuto: prop == null,
          tipoCarga: c.carga, tipoServicio: c.servicio, aduana: conCruce(c.servicio) && c.cruceSi === "si" ? c.aduana : "",
          origenCoord: c.origenCoord || undefined, destinoCoord: c.destinoCoord || undefined, vias: c.vias.length ? c.vias.map(v => ({ ...v })) : undefined, kmOrs: c.kmOrs || undefined }],
      });
      avisar("Ruta de la calculadora lista: elige el cliente y guarda.");
      render();
    });
    pintar(); pintarVias(); pintarFactura();
    if (c.origenCoord && c.destinoCoord && ajustes.orsKey) calcular();
  }
  // ---- Calculadora · Circuito completo (2026-11-09, pedido de Ivan) ----
  // Vuelta completa: 1 Importación, 2 Vacío de reposicionamiento (Sí/No) y
  // 3 Exportación. Cada tramo con sus km por camión (catálogo u ORS) y su cobro
  // (si no escribes cobro, se toma la sugerida del tramo). Ingreso por km de la
  // vuelta = cobros (sin cruce) ÷ km de los tres tramos, en MXN; semáforo con la
  // meta del circuito (Configuración → Comercial; 35 verde / 33 ámbar). Dice
  // cuánto cobrar en la expo para llegar a verde o a ámbar. Solo consulta: no
  // guarda nada. El último circuito se conserva mientras la página siga abierta.
  let circ = null;
  function abrirCircuito() {
    const tramoVacio = () => ({ origen: "", destino: "", km: "", cobro: "", cruceSi: "no", aduana: CRUCES_BASE[0].id });
    if (!circ) circ = { moneda: "MXN", tc: ajustes.tipoCambio, carga: "refrigerada", vacio: "si", impo: tramoVacio(), vac: { km: "", cobro: "", clave: "" }, expo: tramoVacio() };
    const c = circ, celular = window.innerWidth <= 700;
    const SERV = { impo: "importacion", expo: "exportacion" }, COLOR = { impo: "#185FA5", vac: "#A32D2D", expo: "#3B7A1E" }; // 2026-11-17: impo azul, expo verde, vacío rojo
    const lineas = {}; let mapa = null, capa = null;
    const lugares = [...new Set([...rutas.values()].flatMap(r => [r.origen, r.destino]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    const ph = ajustes.orsKey ? "Escribe la ciudad…" : "Ciudad, estado";
    const cajaTramo = (k, n, titulo) => `<div class="cc-tramo cc-${k}">
        <div class="cc-th"><span class="cc-num">${n}</span><b>${titulo}</b><span id="cc-${k}-rl"></span><button type="button" class="secundario co-mini" data-cf-tramo="${k}">📄 Factura</button><span class="cc-der" id="cc-${k}-sug"></span></div>
        <div id="cc-${k}-fact"></div>
        <div class="cc-ruta">
          <div><label>Origen</label><div class="co-ac"><input type="text" id="cc-${k}-or" list="cc-lugares" value="${esc(c[k].origen)}" placeholder="${ph}" autocomplete="off"></div></div>
          <div><label>Destino</label><div class="co-ac"><input type="text" id="cc-${k}-de" list="cc-lugares" value="${esc(c[k].destino)}" placeholder="${ph}" autocomplete="off"></div></div>
          <div><label>Km (camión)</label><input type="number" min="1" id="cc-${k}-km" value="${esc(c[k].km)}"></div></div>
        <div class="nota" id="cc-${k}-hint" style="margin-top:4px;min-height:15px;"></div>
        <div class="cc-cobro"><div><label>Cobro (flete)</label><input type="number" min="0" step="0.01" id="cc-${k}-cobro" value="${esc(c[k].cobro)}" placeholder="Vacío = sugerida"></div><div id="cc-${k}-res"></div></div>
        <div id="cc-${k}-cruce" style="margin-top:8px;"></div></div>`;
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    ov.innerHTML = `<div class="modal-tarjeta ca" style="max-width:860px;width:100%;max-height:94vh;overflow:auto;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><h2 style="margin:0;font-size:18px;">Calculadora</h2><button type="button" class="secundario co-mini" data-cerrar>✕</button></div>
      <div style="margin:10px 0 4px;"><span class="co-seg"><button type="button" id="cc-a-ruta">Una ruta</button><button type="button" class="activo">Circuito completo</button></span></div>
      <p class="nota" style="margin:6px 0 10px;">Importación, vacío de reposicionamiento y exportación: ingreso por km de la vuelta completa. Solo consulta, no guarda nada.</p>
      ${ajustes.orsKey ? "" : `<datalist id="cc-lugares">${lugares.map(l => `<option value="${esc(l)}">`).join("")}</datalist>`}
      <div class="ca-g4">
        <div><label>Moneda</label><span class="co-seg" id="cc-mon"></span></div>
        <div><label>Tipo de carga</label><span class="co-seg" id="cc-carga"></span></div>
        <div id="cc-tc-caja"><label>Tipo de cambio</label><input type="number" step="0.01" id="cc-tc" value="${esc(c.tc)}"></div>
      </div>
      ${celular ? `<details id="cc-det" style="margin-top:8px;"><summary class="co-link" style="font-size:13px;margin:4px 0;">Ver mapa de la vuelta</summary>` : ""}
      <div class="co-mapa ca-mapa" id="cc-mapa" style="margin-top:10px;"><p class="nota" style="padding:12px;">El mapa aparece cuando hay rutas.</p></div>
      <div class="cc-ley"><span><i style="background:${COLOR.impo}"></i>Importación</span><span><i style="background:${COLOR.vac}"></i>Vacío</span><span><i style="background:${COLOR.expo}"></i>Exportación</span></div>
      ${celular ? `</details>` : ""}
      ${cajaTramo("impo", 1, "Importación")}
      <div class="cc-enlace" id="cc-enl-1"></div>
      <div class="cc-tramo cc-vac">
        <div class="cc-th"><span class="cc-num">2</span><b>Vacío de reposicionamiento</b><span class="cc-der co-seg" id="cc-vacsi"></span></div>
        <div id="cc-vac-cuerpo">
          <div class="cc-ruta">
            <div><label>Desde</label><div class="cc-fijo" id="cc-vac-de"></div></div>
            <div><label>Hasta</label><div class="cc-fijo" id="cc-vac-a"></div></div>
            <div><label>Km (camión)</label><input type="number" min="0" id="cc-vac-km" value="${esc(c.vac.km)}"></div></div>
          <div class="nota" id="cc-vac-hint" style="margin-top:4px;min-height:15px;"></div>
          <div class="cc-cobro"><div><label>Cobro por reposicionamiento</label><input type="number" min="0" step="0.01" id="cc-vac-cobro" value="${esc(c.vac.cobro)}" placeholder="0.00 (opcional)"></div>
            <div class="nota">Normalmente no se cobra: suma km pero no ingreso. Si al cliente le cobras el movimiento en vacío, escríbelo aquí.</div></div>
        </div>
        <div class="nota" id="cc-vac-no">Sin vacío: la exportación sale de donde terminó la importación.</div>
      </div>
      <div class="cc-enlace" id="cc-enl-2"></div>
      ${cajaTramo("expo", 3, "Exportación")}
      <p class="nota" style="margin:6px 0 0;">El cruce va aparte del flete: no entra en el ingreso por km.</p>
      <div class="cc-res" id="cc-res"></div>
      <div class="error" id="cc-err"></div>
      <div class="co-acciones"><button type="button" class="secundario" id="cc-limpiar">Limpiar</button><button type="button" class="secundario" id="cc-copiar">Copiar resumen</button></div>
    </div>`;
    document.body.appendChild(ov);
    const q = (s) => ov.querySelector(s);
    const errC = (t) => { q("#cc-err").textContent = t || ""; };
    const hint = (k, t) => { q(`#cc-${k}-hint`).innerHTML = t || ""; };
    const cerrar = () => { if (mapa) mapa.remove(); ov.remove(); };
    ov.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", cerrar));
    q("#cc-a-ruta").addEventListener("click", () => { cerrar(); abrirCalculadora(); });
    q("#cc-limpiar").addEventListener("click", () => { circ = null; cerrar(); abrirCircuito(); }); // 2026-11-17: empezar de cero
    const segC = (caja, obj, campo, opciones, alCambiar) => {
      caja.innerHTML = opciones.map(([v, t]) => `<button type="button" class="${String(obj[campo]) === String(v) ? "activo" : ""}" data-v="${esc(v)}">${t}</button>`).join("");
      caja.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { obj[campo] = b.dataset.v; (alCambiar || pintar)(); }));
    };
    const fmt = (n) => c.moneda === "USD" ? dinero(n, "USD") : `${dinero(n)} MXN`;
    const r2 = (n) => Math.round(n * 100) / 100;
    const aMxn = (x) => c.moneda === "USD" ? x * (num(c.tc) || 0) : x;
    const deMxn = (x) => c.moneda === "USD" ? x / (num(c.tc) || 1) : x;
    const semDe = (ing, u) => ing >= u.verde ? "co-s-v" : ing >= u.ambar ? "co-s-a" : "co-s-r";
    const SEM = { "co-s-v": "VERDE", "co-s-a": "ÁMBAR", "co-s-r": "ROJO" };
    const corto = (t) => String(t || "").split(",")[0].trim();
    // 2026-11-18: "Nuevo Laredo, TAM, México" → "Nuevo Laredo, TAM" (clave corta del estado; en EUA "Laredo, TX").
    const CLAVE_EDO = { "AGUASCALIENTES": "AGS", "BAJA CALIFORNIA": "BC", "BAJA CALIFORNIA SUR": "BCS", "CAMPECHE": "CAMP", "CHIAPAS": "CHIS", "CHIHUAHUA": "CHIH",
      "COAHUILA": "COAH", "COAHUILA DE ZARAGOZA": "COAH", "COLIMA": "COL", "CIUDAD DE MEXICO": "CDMX", "DISTRITO FEDERAL": "CDMX", "DURANGO": "DGO", "GUANAJUATO": "GTO",
      "GUERRERO": "GRO", "HIDALGO": "HGO", "JALISCO": "JAL", "MEXICO": "MEX", "ESTADO DE MEXICO": "MEX", "MICHOACAN": "MICH", "MICHOACAN DE OCAMPO": "MICH", "MORELOS": "MOR",
      "NAYARIT": "NAY", "NUEVO LEON": "NL", "OAXACA": "OAX", "PUEBLA": "PUE", "QUERETARO": "QRO", "QUINTANA ROO": "QROO", "SAN LUIS POTOSI": "SLP", "SINALOA": "SIN",
      "SONORA": "SON", "TABASCO": "TAB", "TAMAULIPAS": "TAM", "TLAXCALA": "TLAX", "VERACRUZ": "VER", "YUCATAN": "YUC", "ZACATECAS": "ZAC", "TEXAS": "TX" };
    const sinAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
    function lugarCorto(t) {
      const partes = String(t || "").split(",").map(x => x.trim()).filter(Boolean);
      if (!partes.length) return "—";
      const ciudad = partes[0];
      const edo = partes.slice(1).find(x => !/^(MEXICO|MÉXICO|USA|EUA|ESTADOS UNIDOS|UNITED STATES)$/i.test(x));
      if (!edo) return ciudad;
      const clave = /^[A-Z]{2,4}$/.test(edo) ? edo : (CLAVE_EDO[sinAcento(edo)] || edo);
      return `${ciudad}, ${clave}`;
    }
    const rutaCorta = (a, b) => `${lugarCorto(a)} → ${lugarCorto(b)}`;
    // Cápsula de ruta (corta solo en la flecha, nunca a mitad de un nombre).
    const COLOR_SUAVE = { "#185FA5": "#E6F1FB", "#A32D2D": "#FBE9E7", "#3B7A1E": "#EAF3DE" };
    const capsulaRuta = (ruta, color) => `<div style="margin-top:3px;"><span style="display:inline-block;font-size:11px;font-weight:600;line-height:1.35;padding:2px 8px;border-radius:9px;background:${COLOR_SUAVE[color] || "#F2EDE6"};color:${color};">${String(ruta).split(" → ").map(x => `<span style="white-space:nowrap;">${esc(x)}</span>`).join(" → ")}</span></div>`;
    const vacioSi = () => c.vacio === "si";

    // Números de un tramo cargado (impo / expo). Sin cobro escrito se usa la sugerida.
    function datosTramo(k) {
      const t = c[k], km = num(t.km);
      if (!km) return null;
      const u = umbralDe(ajustes, SERV[k], km);
      const sug = r2(deMxn(km * u.verde)), min = r2(deMxn(km * u.ambar));
      const propio = num(t.cobro), cobro = propio != null ? propio : sug, mxn = mxnTramo(t, cobro), ing = mxn / km;
      return { km, u, sug, min, cobro, mxn, tc: tcTramo(t), propio: propio != null, ing, sem: semDe(ing, u) };
    }
    // 2026-11-17: un tramo con factura conserva sus pesos (TC de la factura) mientras no se cambie su cobro a mano.
    const conFactura = (t) => !!(t.factura && t.factura.mxn != null && String(t.cobro) === t.factura.cobroPuesto);
    const mxnTramo = (t, cobro) => conFactura(t) ? t.factura.mxn : aMxn(cobro);
    function tcTramo(t) {
      if (conFactura(t)) return { tc: t.factura.tc || null, fuente: "factura" };
      if (c.moneda !== "USD") return null;
      return { tc: num(c.tc) || 0, fuente: Number(num(c.tc)) === Number(ajustes.tipoCambio) ? "Configuración" : "capturado" };
    }
    const capsulaTc = (x) => x ? ` <span class="cc-tc cc-tc-${x.fuente === "factura" ? "f" : x.fuente === "capturado" ? "m" : "c"}" title="Tipo de cambio aplicado">${x.tc ? `TC ${Number(x.tc).toFixed(2)}` : "MXN"} · ${x.fuente}</span>` : "";
    function vuelta() {
      const i = datosTramo("impo"), e = datosTramo("expo");
      if (!i || !e) return null;
      const kv = vacioSi() ? (num(c.vac.km) || 0) : 0, cv = vacioSi() ? (num(c.vac.cobro) || 0) : 0;
      const km = i.km + kv + e.km, ingreso = i.cobro + cv + e.cobro, cvMxn = aMxn(cv), mxn = i.mxn + cvMxn + e.mxn;
      const ing = mxn / km, cargado = mxn / (i.km + e.km), meta = metaCircuito(ajustes);
      const falta = (m) => { const x = m * km - i.mxn - cvMxn; return { cobro: r2(deMxn(x)), porKm: x / e.km }; };
      return { i, e, kv, cv, cvMxn, mxn, km, ingreso, ing, cargado, meta, sem: semDe(ing, meta), paraVerde: falta(meta.verde), paraAmbar: falta(meta.ambar), faltaKmVacio: vacioSi() && !num(c.vac.km) };
    }

    function pintar() {
      // Al cambiar de moneda, los cobros escritos se convierten al tipo de cambio.
      segC(q("#cc-mon"), { moneda: c.moneda }, "moneda", [["MXN", "MXN"], ["USD", "USD"]], function () {});
      q("#cc-mon").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
        const nueva = b.dataset.v, tc = num(c.tc) || 1;
        if (nueva === c.moneda) return;
        [c.impo, c.vac, c.expo].forEach(t => {
          const x = num(t.cobro); if (x == null) return;
          if (conFactura(t)) { t.cobro = String(r2(nueva === "USD" ? t.factura.mxn / tc : t.factura.mxn)); t.factura.cobroPuesto = t.cobro; t._orig = null; return; }
          // Ida y vuelta sin tocarlo: regresa el importe original (sin centavos de redondeo).
          if (t._orig && t._orig.moneda === nueva && t._orig.convertido === String(t.cobro)) { t.cobro = t._orig.valor; t._orig = null; return; }
          const nuevo = String(r2(nueva === "USD" ? x / tc : x * tc));
          t._orig = { moneda: c.moneda, valor: String(t.cobro), convertido: nuevo }; t.cobro = nuevo;
        });
        c.moneda = nueva;
        q("#cc-impo-cobro").value = c.impo.cobro; q("#cc-vac-cobro").value = c.vac.cobro; q("#cc-expo-cobro").value = c.expo.cobro;
        pintar();
      }));
      segC(q("#cc-carga"), c, "carga", Object.entries(CARGAS));
      q("#cc-tc-caja").style.display = c.moneda === "USD" ? "" : "none";
      ["impo", "expo"].forEach(pintarTramo);
      // Vacío
      segC(q("#cc-vacsi"), c, "vacio", [["si", "Sí hay vacío"], ["no", "No"]], () => { if (!vacioSi()) encadenarSinVacio(); kmVacio(); pintar(); dibujar(); });
      q("#cc-vac-cuerpo").style.display = vacioSi() ? "" : "none";
      q("#cc-vac-no").style.display = vacioSi() ? "none" : "";
      q("#cc-vac-de").innerHTML = c.impo.destino ? `${esc(c.impo.destino)} <span class="cc-lig">del tramo 1</span>` : `<span class="nota">destino de la importación</span>`;
      q("#cc-vac-a").innerHTML = c.expo.origen ? `${esc(c.expo.origen)} <span class="cc-lig">del tramo 3</span>` : `<span class="nota">origen de la exportación</span>`;
      q("#cc-enl-1").textContent = c.impo.destino ? `↓ el remolque queda en ${corto(c.impo.destino)}` : "";
      q("#cc-enl-2").textContent = c.expo.origen ? `↓ carga de regreso en ${corto(c.expo.origen)}` : "";
      pintarResultado();
    }
    function pintarTramo(k) {
      const d = datosTramo(k), t = c[k];
      q(`#cc-${k}-rl`).innerHTML = d ? `<span class="ca-tramo">${d.u.tramo}</span>` : "";
      q(`#cc-${k}-sug`).innerHTML = d ? `<span class="ca-pill ca-pv">${dinero(d.u.verde)}/km sugerida</span>` : "";
      q(`#cc-${k}-res`).innerHTML = d ? `<button type="button" class="ca-pill ca-pv cc-usar" data-usar="${d.sug}">usar sugerida ${fmt(d.sug)}</button><button type="button" class="ca-pill ca-pa cc-usar" data-usar="${d.min}">mínima ${fmt(d.min)}</button>
          <span style="font-size:13px;white-space:nowrap;"> · este tramo <b>${dinero(d.ing)}/km</b> <span class="ca-sem ${d.sem}">${SEM[d.sem]}</span>${d.propio ? "" : ` <span class="nota">(con la sugerida)</span>`}</span>`
        : `<span class="nota">Escribe la ruta o los km para ver la tarifa.</span>`;
      q(`#cc-${k}-res`).querySelectorAll("[data-usar]").forEach(b => b.addEventListener("click", () => { t.cobro = b.dataset.usar; q(`#cc-${k}-cobro`).value = t.cobro; pintar(); }));
      const cc = q(`#cc-${k}-cruce`);
      cc.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><label style="margin:0;">Cruce</label><span class="co-seg" id="cc-${k}-cr"></span>
        ${t.cruceSi === "si" ? `<span class="co-seg" id="cc-${k}-ad"></span><span style="font-size:13px;">${montoCruce(t.aduana, c.moneda) ? fmt(montoCruce(t.aduana, c.moneda)) : "sin monto en Configuración"} <small class="nota">(aparte del flete)</small></span>` : ""}</div>`;
      segC(q(`#cc-${k}-cr`), t, "cruceSi", [["no", "No"], ["si", "Sí"]]);
      if (q(`#cc-${k}-ad`)) segC(q(`#cc-${k}-ad`), t, "aduana", crucesDe(ajustes).map(a => [a.id, a.corto]));
    }
    // ---- Copiar / compartir la vuelta como imagen (2026-11-17) ----
    // Se arma una versión limpia del recuadro (sin botones ni rutas, "cuánto cobrar" en una línea y pie con
    // fecha) fuera de la pantalla, se convierte en PNG con html2canvas y se copia (computadora) o se comparte (celular).
    let imgLista = null; // celular: si el permiso de compartir venció mientras se armaba, el 2º toque comparte
    function htmlImagenVuelta({ v, filas, verUsd, usdTotal }) {
      const C_SEM = { "co-s-v": ["#EAF3DE", "#3B7A1E"], "co-s-a": ["#FBE3A8", "#7a3e06"], "co-s-r": ["#FBE4E1", "#A32D2D"] };
      const sem = (s) => `<span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:9px;background:${C_SEM[s][0]};color:${C_SEM[s][1]};">${SEM[s]}</span>`;
      const td = "padding:6px 8px;border-bottom:1px solid #F0ECE6;", tdn = td + "text-align:right;white-space:nowrap;";
      const th = "text-align:left;font-size:10px;color:#6b5f52;text-transform:uppercase;padding:6px 8px;border-bottom:1px solid #E2DDD5;";
      const tcCap = (x) => !x ? "—" : `<span style="font-size:10px;font-weight:800;padding:1px 7px;border-radius:9px;background:${x.fuente === "factura" ? "#F1E8FB" : x.fuente === "capturado" ? "#FBE3A8" : "#ECE9E4"};color:${x.fuente === "factura" ? "#6B3FA0" : x.fuente === "capturado" ? "#7a3e06" : "#5c5045"};">${x.tc ? "TC " + Number(x.tc).toFixed(2) : "MXN"}</span>`;
      const pk = (x) => `${(x / v.km * 100).toFixed(1)}%`;
      const colIng = { "co-s-v": "#3B7A1E", "co-s-a": "#B7790B", "co-s-r": "#B83227" }[v.sem];
      const ahora = new Date();
      const fecha = `${ahora.getDate()} ${["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][ahora.getMonth()]} ${ahora.getFullYear()}, ${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
      const meta = (o) => o.cobro <= 0 ? "ya se cumple" : `<b>${fmt(o.cobro)}</b>`;
      return `<div style="width:640px;padding:16px 18px;background:#fff;border:2px solid #2C1E0F;border-radius:14px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1F1A14;">
        <div style="display:flex;gap:18px;align-items:flex-start;">
          <div style="flex:1;"><div style="font-size:11px;color:#6b5f52;text-transform:uppercase;letter-spacing:.4px;font-weight:700;">Ingreso por km de la vuelta · carga ${esc(CARGAS[c.carga].toLowerCase())}</div>
            <span style="font-size:30px;font-weight:800;color:${colIng};">${dinero(v.ing)}</span> ${sem(v.sem)}
            <div style="font-size:12px;color:#8a7f73;">${verUsd && usdTotal != null ? `${dinero(usdTotal, "USD")} = ` : ""}${dinero(v.mxn)} MXN ÷ ${miles(v.km)} km · meta verde ${dinero(v.meta.verde)} · ámbar ${dinero(v.meta.ambar)}</div></div>
          ${v.kv ? `<div style="border-left:1px solid #E2DDD5;padding-left:16px;"><div style="font-size:12px;color:#8a7f73;">Solo km con carga</div><b style="font-size:18px;">${dinero(v.cargado)}/km</b><div style="font-size:12px;color:#8a7f73;">el vacío baja ${dinero(v.cargado - v.ing)}/km</div></div>` : ""}
        </div>
        <div style="display:flex;height:24px;border-radius:7px;overflow:hidden;margin:12px 0 4px;font-size:11px;color:#fff;font-weight:700;">
          <span style="display:flex;align-items:center;justify-content:center;width:${pk(v.i.km)};background:${COLOR.impo}">Impo ${miles(v.i.km)} km</span>${v.kv ? `<span style="display:flex;align-items:center;justify-content:center;width:${pk(v.kv)};background:${COLOR.vac}">Vacío ${miles(v.kv)}</span>` : ""}<span style="display:flex;align-items:center;justify-content:center;width:${pk(v.e.km)};background:${COLOR.expo}">Expo ${miles(v.e.km)} km</span></div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:6px;"><thead><tr><th style="${th}">Tramo</th><th style="${th}text-align:right;">Km</th>
          ${verUsd ? `<th style="${th}text-align:right;">USD</th><th style="${th}text-align:right;">MXN</th><th style="${th}text-align:right;">TC</th>` : `<th style="${th}text-align:right;">Cobro</th>`}<th style="${th}text-align:right;">Ing./km</th></tr></thead><tbody>
          ${filas.map(f => `<tr><td style="${td}"><b style="color:${f.color}">${f.n} · ${f.nombre}</b>${capsulaRuta(f.ruta, f.color)}</td><td style="${tdn}">${miles(f.km)}</td>
            ${verUsd ? `<td style="${tdn}">${f.mxn == null ? "—" : f.usd == null ? "n/a" : dinero(f.usd, "USD")}</td>` : ""}<td style="${tdn}">${f.mxn == null ? "—" : dinero(f.mxn)}</td>
            ${verUsd ? `<td style="${tdn}">${f.mxn == null ? "—" : tcCap(f.tc)}</td>` : ""}<td style="${tdn}">${f.d ? `${dinero(f.d.ing)} ${sem(f.d.sem)}` : "—"}</td></tr>`).join("")}
          <tr><td style="padding:7px 8px;border-top:2px solid #2C1E0F;font-weight:800;">Vuelta completa</td><td style="padding:7px 8px;border-top:2px solid #2C1E0F;font-weight:800;text-align:right;">${miles(v.km)}</td>
            ${verUsd ? `<td style="padding:7px 8px;border-top:2px solid #2C1E0F;font-weight:800;text-align:right;">${usdTotal == null ? "—" : dinero(usdTotal, "USD")}</td>` : ""}<td style="padding:7px 8px;border-top:2px solid #2C1E0F;font-weight:800;text-align:right;">${dinero(v.mxn)}</td>
            ${verUsd ? `<td style="border-top:2px solid #2C1E0F;"></td>` : ""}<td style="padding:7px 8px;border-top:2px solid #2C1E0F;font-weight:800;text-align:right;">${dinero(v.ing)}</td></tr>
        </tbody></table>
        <div style="margin-top:10px;background:#FBF6EC;border:1px solid #EAD9B8;border-radius:10px;padding:8px 12px;font-size:12.5px;">Expo para verde: ${meta(v.paraVerde)} · para ámbar: ${meta(v.paraAmbar)}</div>
        <div style="display:flex;justify-content:space-between;margin-top:10px;font-size:11px;color:#6b5f52;border-top:1px dashed #E2DDD5;padding-top:8px;"><span>Autotransportes Alanis · Calculadora de circuito</span><span>${fecha}</span></div>
      </div>`;
    }
    async function pngVuelta(datos) {
      const html2canvas = await cargarScript(URL_HTML2CANVAS, "html2canvas");
      const caja = document.createElement("div");
      caja.style.cssText = "position:fixed;left:-10000px;top:0;background:#fff;padding:6px;";
      caja.innerHTML = htmlImagenVuelta(datos);
      document.body.appendChild(caja);
      try {
        const lienzo = await html2canvas(caja, { scale: 2, backgroundColor: "#ffffff", logging: false });
        return await new Promise((ok, mal) => lienzo.toBlob(b => b ? ok(b) : mal(new Error("No se pudo crear la imagen.")), "image/png"));
      } finally { caja.remove(); }
    }
    function marcarImg(b, txt, ms) { const antes = b.dataset.txt || b.textContent; b.dataset.txt = antes; b.textContent = txt; if (ms) setTimeout(() => { b.textContent = antes; }, ms); }
    function descargarPng(blob) {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "vuelta-circuito.png";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    async function copiarImagenVuelta(b, datos) {
      errC();
      const archivo = (blob) => new File([blob], "vuelta-circuito.png", { type: "image/png" });
      if (esCelularUA()) {
        // Celular: menú de compartir del teléfono (WhatsApp, etc.).
        try {
          if (imgLista) { const f = imgLista; imgLista = null; await navigator.share({ files: [f] }); marcarImg(b, "📤 Compartir imagen", 0); return; }
          marcarImg(b, "Preparando…", 0);
          const f = archivo(await pngVuelta(datos));
          if (navigator.canShare && navigator.canShare({ files: [f] })) {
            try { await navigator.share({ files: [f] }); marcarImg(b, "📤 Compartir imagen", 0); }
            catch (e) {
              if (e && e.name === "AbortError") { marcarImg(b, "📤 Compartir imagen", 0); return; }
              imgLista = f; marcarImg(b, "📤 Lista · toca para compartir", 0); // el permiso venció mientras se armaba
            }
          } else { descargarPng(f); marcarImg(b, "✓ Imagen descargada", 2500); }
        } catch (e) { marcarImg(b, "📤 Compartir imagen", 0); errC("No se pudo crear la imagen: " + (e.message || e)); }
        return;
      }
      // Computadora: al portapapeles (la promesa se entrega en el mismo clic, como pide Safari).
      marcarImg(b, "Copiando…", 0);
      const promesa = pngVuelta(datos);
      try {
        if (!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write)) throw new Error("sin portapapeles de imágenes");
        await navigator.clipboard.write([new ClipboardItem({ "image/png": promesa })]);
        marcarImg(b, "✓ Imagen copiada · pega con Ctrl+V", 2500);
      } catch (e) {
        try { descargarPng(await promesa); marcarImg(b, "✓ Imagen descargada", 2500); }
        catch (x) { marcarImg(b, "📷 Copiar imagen", 0); errC("No se pudo crear la imagen: " + (x.message || x)); }
      }
    }
    function pintarResultado() {
      const v = vuelta(), caja = q("#cc-res");
      if (!v) { caja.innerHTML = `<p class="nota" style="margin:0;">Captura los km de la importación y de la exportación para ver el ingreso por km de la vuelta.</p>`; return; }
      const pk = (x) => `${(x / v.km * 100).toFixed(1)}%`;
      const usar = (o, cls) => o.cobro <= 0 ? `<span class="nota">ya llegas con la importación</span>` : `<b>${fmt(o.cobro)}</b> (${dinero(o.porKm)}/km del tramo) <button type="button" class="ca-pill ${cls} cc-usar" data-expo="${o.cobro}">usar</button>`;
      // 2026-11-17: columna de pesos con el TC aplicado en cada tramo (cápsula: factura / Configuración / capturado).
      // 2026-11-17: con al menos una factura en dólares (o el circuito en USD) se ven USD | MXN | TC;
      // si todo es en pesos, solo el cobro en MXN.
      const verUsd = c.moneda === "USD" || ["impo", "expo"].some(k => conFactura(c[k]) && c[k].factura.tc);
      const tcCirc = { tc: num(c.tc) || 0, fuente: Number(num(c.tc)) === Number(ajustes.tipoCambio) ? "Configuración" : "capturado" };
      // Dólares de cada renglón: factura en USD → su importe; factura en MXN → no aplica; a mano → con el TC del circuito.
      const usdDe = (t, cobro, mxn) => {
        if (t && conFactura(t)) return t.factura.tc ? r2(t.factura.mxn / t.factura.tc) : null;
        if (mxn == null) return null;
        return c.moneda === "USD" ? cobro : (num(c.tc) ? r2(mxn / num(c.tc)) : null);
      };
      const tcDe = (t) => (t && conFactura(t)) ? { tc: t.factura.tc || null, fuente: "factura" } : tcCirc;
      const filas = [
        { n: 1, nombre: "Importación", color: COLOR.impo, ruta: rutaCorta(c.impo.origen, c.impo.destino), km: v.i.km, mxn: v.i.mxn, usd: usdDe(c.impo, v.i.cobro, v.i.mxn), tc: tcDe(c.impo), d: v.i },
        ...(vacioSi() ? [{ n: 2, nombre: "Vacío", color: COLOR.vac, ruta: rutaCorta(c.impo.destino, c.expo.origen), km: v.kv, mxn: v.cv ? v.cvMxn : null, usd: v.cv ? usdDe(null, v.cv, v.cvMxn) : null, tc: v.cv ? tcCirc : null, d: null }] : []),
        { n: vacioSi() ? 3 : 2, nombre: "Exportación", color: COLOR.expo, ruta: rutaCorta(c.expo.origen, c.expo.destino), km: v.e.km, mxn: v.e.mxn, usd: usdDe(c.expo, v.e.cobro, v.e.mxn), tc: tcDe(c.expo), d: v.e },
      ];
      const conCobro = filas.filter(f => f.mxn != null);
      const usdTotal = conCobro.every(f => f.usd != null) ? r2(conCobro.reduce((s, f) => s + f.usd, 0)) : null;
      const filaT = (f) => `<tr><td><b style="color:${f.color}">${f.n} · ${f.nombre}</b>${capsulaRuta(f.ruta, f.color)}</td><td class="n">${miles(f.km)}</td>
        ${verUsd ? `<td class="n">${f.mxn == null ? "—" : f.usd == null ? `<span class="nota">n/a</span>` : dinero(f.usd, "USD")}</td>` : ""}
        <td class="n">${f.mxn == null ? "—" : dinero(f.mxn)}</td>
        ${verUsd ? `<td class="n">${f.mxn == null ? "—" : capsulaTc(f.tc) || "—"}</td>` : ""}
        <td class="n">${f.d ? `${dinero(f.d.ing)} <span class="ca-sem ${f.d.sem}">${SEM[f.d.sem]}</span>` : "—"}</td></tr>`;
      caja.innerHTML = `
        <div class="cc-top">
          <div><div class="cc-et">Ingreso por km de la vuelta</div><span class="cc-big co-ing ${v.sem}">${dinero(v.ing)}</span> <span class="ca-sem ${v.sem}">${SEM[v.sem]}</span>
            <div class="nota">${verUsd && usdTotal != null ? `${dinero(usdTotal, "USD")} = ` : ""}${dinero(v.mxn)} MXN ÷ ${miles(v.km)} km recorridos · meta verde ${dinero(v.meta.verde)} · ámbar ${dinero(v.meta.ambar)}</div></div>
          ${v.kv ? `<div class="cc-sep"><div class="nota">Solo km con carga</div><b style="font-size:18px;">${dinero(v.cargado)}/km</b><div class="nota">${miles(v.i.km + v.e.km)} km · el vacío te baja <b>${dinero(v.cargado - v.ing)}/km</b></div></div>` : ""}
          <button type="button" class="secundario co-mini" id="cc-img" style="margin-left:auto;align-self:flex-start;">${esCelularUA() ? "📤 Compartir imagen" : "📷 Copiar imagen"}</button>
        </div>
        <div class="cc-kms"><span style="width:${pk(v.i.km)};background:${COLOR.impo}">Impo ${miles(v.i.km)} km</span>${v.kv ? `<span style="width:${pk(v.kv)};background:${COLOR.vac}">Vacío ${miles(v.kv)}</span>` : ""}<span style="width:${pk(v.e.km)};background:${COLOR.expo}">Expo ${miles(v.e.km)} km</span></div>
        <div class="nota">${v.kv ? `${Math.round(v.kv / v.km * 100)} % de la vuelta en vacío.` : "Sin vacío."}${v.faltaKmVacio ? ` <b style="color:#A32D2D;">Falta escribir los km del vacío.</b>` : ""}${!v.i.propio || !v.e.propio ? " Los tramos sin cobro escrito van con la sugerida." : ""}</div>
        <div class="tabla-wrap"><table class="cc-tabla"><thead><tr><th>Tramo</th><th class="n">Km</th>${verUsd ? `<th class="n">Cobro USD</th><th class="n">Cobro MXN</th><th class="n">TC</th>` : `<th class="n">Cobro</th>`}<th class="n">Ing./km del tramo</th></tr></thead><tbody>
          ${filas.map(filaT).join("")}
          <tr class="cc-tot"><td>Vuelta completa</td><td class="n">${miles(v.km)}</td>${verUsd ? `<td class="n">${usdTotal == null ? "—" : dinero(usdTotal, "USD")}</td>` : ""}<td class="n">${dinero(v.mxn)}</td>${verUsd ? `<td></td>` : ""}<td class="n">${dinero(v.ing)}</td></tr>
        </tbody></table></div>
        <div class="cc-meta"><b>¿Cuánto cobrar en la expo?</b> Con la importación en ${fmt(v.i.cobro)}${v.cv ? ` y el vacío en ${fmt(v.cv)}` : ""}:<br>
          para llegar a <b>verde (${dinero(v.meta.verde)}/km)</b> la expo debe cobrar ${usar(v.paraVerde, "ca-pv")}<br>
          para llegar a <b>ámbar (${dinero(v.meta.ambar)}/km)</b> la expo debe cobrar ${usar(v.paraAmbar, "ca-pa")}</div>`;
      caja.querySelectorAll("[data-expo]").forEach(b => b.addEventListener("click", () => { c.expo.cobro = b.dataset.expo; q("#cc-expo-cobro").value = c.expo.cobro; pintar(); }));
      const bImg = q("#cc-img");
      if (bImg) bImg.addEventListener("click", () => copiarImagenVuelta(bImg, { v, filas, verUsd, usdTotal }));
    }

    // ---- Km por tramo: catálogo u ORS ----
    async function kmTramo(k) {
      errC();
      const t = c[k];
      const cat = t.origen && t.destino ? rutaDelCatalogo(t.origen, t.destino) : null;
      if (cat) {
        if (cat.origenCoord && !t.origenCoord) t.origenCoord = cat.origenCoord;
        if (cat.destinoCoord && !t.destinoCoord) t.destinoCoord = cat.destinoCoord;
        if (cat.km && !t.kmFactura) { t.km = cat.km; q(`#cc-${k}-km`).value = t.km; }
      }
      if (!ajustes.orsKey || !t.origenCoord || !t.destinoCoord) {
        hint(k, t.kmFactura ? `${miles(t.kmFactura)} km de la factura (Carta Porte)` : cat && cat.km ? "del catálogo" : (t.origen && t.destino ? (ajustes.orsKey ? "Elige origen y destino de la lista para calcular los km." : "Ruta nueva: escribe los km.") : ""));
        pintar(); return;
      }
      hint(k, "Calculando ruta de camión…");
      try {
        const res = await orsRuta([t.origenCoord, t.destinoCoord], ajustes.orsKey);
        lineas[k] = res.linea;
        if (t.kmFactura) {
          t.km = t.usarKmOrs ? res.km : t.kmFactura;
          const dif = Math.round((res.km - t.kmFactura) / t.kmFactura * 1000) / 10;
          hint(k, `Factura ${miles(t.kmFactura)} km · ORS ${miles(res.km)} km (${dif > 0 ? "+" : ""}${dif} %) · usando <b>${t.usarKmOrs ? "ORS" : "factura"}</b> <button type="button" class="co-link" data-km-alt="${k}" style="font-size:12px;">usar ${t.usarKmOrs ? "factura" : "ORS"}</button>`);
          const alt = q(`[data-km-alt="${k}"]`); if (alt) alt.addEventListener("click", () => { t.usarKmOrs = !t.usarKmOrs; kmTramo(k); });
        }
        else if (cat && cat.km) hint(k, cat.km === res.km ? "del catálogo · igual a ORS" : `del catálogo (${miles(cat.km)} km) · ORS ${miles(res.km)} km`);
        else { t.km = res.km; hint(k, `${miles(res.km)} km por ORS (camión)`); }
        q(`#cc-${k}-km`).value = t.km;
      } catch (x) { hint(k, ""); errC(x.message || "No se pudo calcular la ruta."); }
      pintar(); dibujar();
    }
    // Vacío: del destino de la impo al origen de la expo. Se recalcula cuando cambian esos puntos.
    async function kmVacio() {
      const de = c.impo.destino, a = c.expo.origen, clave = `${de}|${a}`;
      if (!vacioSi() || !de || !a || clave === c.vac.clave) { pintar(); return; }
      const hv = (t) => { q("#cc-vac-hint").innerHTML = t || ""; };
      const cat = rutaDelCatalogo(de, a);
      if (cat && cat.km) { c.vac.km = cat.km; q("#cc-vac-km").value = c.vac.km; c.vac.clave = clave; hv("del catálogo"); }
      const p1 = c.impo.destinoCoord || (cat && cat.origenCoord), p2 = c.expo.origenCoord || (cat && cat.destinoCoord);
      if (ajustes.orsKey && p1 && p2) {
        hv(cat && cat.km ? "del catálogo · calculando trazo…" : "Calculando ruta de camión…");
        try {
          const res = await orsRuta([p1, p2], ajustes.orsKey);
          lineas.vac = res.linea;
          if (!(cat && cat.km)) { c.vac.km = res.km; q("#cc-vac-km").value = c.vac.km; hv(`${miles(res.km)} km por ORS (camión)`); } else hv("del catálogo");
          c.vac.clave = clave;
        } catch (x) { hv(""); errC(x.message || "No se pudo calcular el vacío."); }
      } else if (!(cat && cat.km)) hv(normTxt(de) === normTxt(a) ? "Mismo lugar: sin vacío (0 km)." : "Escribe los km del vacío.");
      if (normTxt(de) === normTxt(a) && !(cat && cat.km)) { c.vac.km = 0; q("#cc-vac-km").value = 0; c.vac.clave = clave; }
      pintar(); dibujar();
    }
    // Sin vacío: si la expo no tiene origen, sale de donde terminó la impo.
    function encadenarSinVacio() {
      if (c.expo.origen || !c.impo.destino) return;
      c.expo.origen = c.impo.destino; if (c.impo.destinoCoord) c.expo.origenCoord = c.impo.destinoCoord;
      q("#cc-expo-or").value = c.expo.origen;
      kmTramo("expo");
    }
    async function dibujar() {
      const hay = Object.values(lineas).some(Boolean);
      if (!hay) return;
      const det = q("#cc-det"); if (det && !det.open) return;
      try { cargarCss(URL_LEAFLET_CSS); await cargarScript(URL_LEAFLET_JS, "L"); } catch (x) { errC("No se pudo cargar el mapa."); return; }
      const L = window.L, div = q("#cc-mapa");
      if (!mapa) { div.innerHTML = ""; mapa = L.map(div); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 18 }).addTo(mapa); }
      if (capa) capa.remove();
      capa = L.layerGroup().addTo(mapa);
      const trazos = [];
      [["impo", false], ["vac", true], ["expo", false]].forEach(([k, punteado]) => {
        if (!lineas[k] || (k === "vac" && !vacioSi())) return;
        trazos.push(L.polyline(lineas[k], { color: COLOR[k], weight: punteado ? 3 : 4, dashArray: punteado ? "6 6" : null }).addTo(capa));
      });
      const punto = (p, txt, color) => { if (p) L.circleMarker([p.lat, p.lng], { radius: 7, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }).addTo(capa).bindTooltip(txt); };
      punto(c.impo.origenCoord, c.impo.origen, "#3B7A1E"); punto(c.impo.destinoCoord, c.impo.destino, COLOR.impo);
      punto(c.expo.origenCoord, c.expo.origen, COLOR.expo); punto(c.expo.destinoCoord, c.expo.destino, "#A32D2D");
      if (!trazos.length) return;
      mapa.invalidateSize(); mapa.fitBounds(L.featureGroup(trazos).getBounds(), { padding: [24, 24] });
    }

    // ---- Campos ----
    ["impo", "expo"].forEach(k => {
      const t = c[k];
      ["or", "de"].forEach(p => {
        const inp = q(`#cc-${k}-${p}`), campo = p === "or" ? "origen" : "destino";
        const tocaVacio = (k === "impo" && campo === "destino") || (k === "expo" && campo === "origen");
        inp.addEventListener("input", () => {
          sinFacturaTramo(k);
          t[campo] = inp.value; delete t[campo + "Coord"]; lineas[k] = null;
          if (tocaVacio) { lineas.vac = null; c.vac.clave = ""; }
          if (!ajustes.orsKey && t.origen && t.destino) kmTramo(k);
          if (!ajustes.orsKey && tocaVacio) kmVacio(); else pintar();
        });
        if (ajustes.orsKey) autocompletar(inp, (op) => {
          sinFacturaTramo(k);
          t[campo] = op.label; t[campo + "Coord"] = { lng: op.lng, lat: op.lat };
          kmTramo(k);
          if (tocaVacio) { if (!vacioSi()) encadenarSinVacio(); kmVacio(); }
        });
      });
      q(`#cc-${k}-km`).addEventListener("input", (ev) => { t.km = ev.target.value; pintar(); });
      q(`#cc-${k}-cobro`).addEventListener("input", (ev) => { t.cobro = ev.target.value; pintar(); });
    });
    // Factura por tramo (2026-11-17): origen, destino, km de la factura (manda) y flete como cobro.
    function sinFacturaTramo(k) { const t = c[k]; if (t.factura) { delete t.factura; delete t.kmFactura; t.usarKmOrs = false; pintarFacturaTramo(k); } }
    function pintarFacturaTramo(k) {
      const fa = c[k].factura, caja = q(`#cc-${k}-fact`);
      if (!fa) { caja.innerHTML = ""; return; }
      caja.innerHTML = `<div class="cc-fact">📄 <b>Factura ${esc(fa.folio)}</b> · ${esc(fa.cliente)}${fa.estadoRent ? ` <span class="nota">· ${esc(textoRent(fa.estadoRent))}</span>` : ""} <button type="button" class="co-link" data-fq="${k}" style="font-size:12px;">quitar</button></div>`;
      caja.querySelector("[data-fq]").addEventListener("click", () => { sinFacturaTramo(k); kmTramo(k); });
    }
    ov.querySelectorAll("[data-cf-tramo]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.cfTramo, t = c[k];
      abrirCargaFactura({
        esDueno: esDuenoRentabilidad(datosUsuario, yo.correo), orsKey: ajustes.orsKey, por: { uid, nombre: yo.nombre },
        tramo: k === "impo" ? "Importación" : "Exportación",
        alUsar: ({ f, origen, destino, estadoRent }) => {
          const kk = f.calculos || {};
          t.origen = origen.label; t.origenCoord = { lng: origen.lng, lat: origen.lat };
          t.destino = destino.label; t.destinoCoord = { lng: destino.lng, lat: destino.lat };
          t.kmFactura = kk.km; t.km = kk.km; t.usarKmOrs = false; lineas[k] = null;
          // Cobro en la moneda del circuito (USD de la factura → MXN con el TC de esa factura).
          const mxn = kk.fleteMxn != null ? kk.fleteMxn : kk.flete;
          t.cobro = mxn == null ? "" : String(r2(c.moneda === "USD" ? mxn / (num(c.tc) || 1) : mxn)); t._orig = null;
          t.factura = { folio: f.factura || "", cliente: (f.cliente || {}).nombre || "", estadoRent,
            moneda: f.moneda || "MXN", tc: f.moneda === "USD" ? f.tipoCambio || null : null, mxn: mxn == null ? null : r2(mxn), cobroPuesto: t.cobro };
          q(`#cc-${k}-or`).value = t.origen; q(`#cc-${k}-de`).value = t.destino; q(`#cc-${k}-km`).value = t.km; q(`#cc-${k}-cobro`).value = t.cobro;
          lineas.vac = null; c.vac.clave = "";
          pintarFacturaTramo(k);
          kmTramo(k);
          if (k === "impo" && !vacioSi()) encadenarSinVacio();
          kmVacio();
        },
      });
    }));
    q("#cc-vac-km").addEventListener("input", (ev) => { c.vac.km = ev.target.value; pintar(); });
    q("#cc-vac-cobro").addEventListener("input", (ev) => { c.vac.cobro = ev.target.value; pintar(); });
    q("#cc-tc").addEventListener("input", (ev) => {
      c.tc = num(ev.target.value);
      // Tramos con factura: sus pesos no cambian; se ajusta el importe en USD que se muestra.
      ["impo", "expo"].forEach(k => {
        const t = c[k];
        if (c.moneda === "USD" && conFactura(t) && num(c.tc)) { t.cobro = String(r2(t.factura.mxn / num(c.tc))); t.factura.cobroPuesto = t.cobro; q(`#cc-${k}-cobro`).value = t.cobro; }
      });
      pintar();
    });
    const det = q("#cc-det"); if (det) det.addEventListener("toggle", () => { if (det.open) { if (mapa) mapa.invalidateSize(); else dibujar(); } });

    // ---- Copiar resumen (WhatsApp *negritas* + HTML para Outlook/Teams) ----
    q("#cc-copiar").addEventListener("click", async () => {
      const v = vuelta();
      if (!v) { errC("Falta la importación o la exportación (ruta y km)."); return; }
      errC();
      const sinPais = (t) => String(t || "").replace(/,\s*(México|Mexico|Estados Unidos|EE\.?\s*UU\.?|USA|United States)\s*$/i, "").trim();
      const L2 = [[[`Circuito · carga ${CARGAS[c.carga].toLowerCase()}`, 1]],
        [[`1. Impo ${sinPais(c.impo.origen)} → ${sinPais(c.impo.destino)} · `], [`${miles(v.i.km)} km`, 1]],
        [["Cobro "], [fmt(v.i.cobro), 1], [" · "], [`${dinero(v.i.ing)}/km`, 1]]];
      if (v.kv) L2.push([[`2. Vacío ${sinPais(c.impo.destino)} → ${sinPais(c.expo.origen)} · `], [`${miles(v.kv)} km`, 1], [v.cv ? ` · cobro ${fmt(v.cv)}` : ""]]);
      L2.push([[`${v.kv ? 3 : 2}. Expo ${sinPais(c.expo.origen)} → ${sinPais(c.expo.destino)} · `], [`${miles(v.e.km)} km`, 1]],
        [["Cobro "], [fmt(v.e.cobro), 1], [" · "], [`${dinero(v.e.ing)}/km`, 1]], [[""]],
        [["Vuelta: "], [`${miles(v.km)} km`, 1], [v.kv ? ` (${Math.round(v.kv / v.km * 100)} % vacío)` : ""]],
        [["Ingreso: "], [fmt(v.ingreso), 1], [" · "], [`${dinero(v.ing)}/km`, 1], [` (${SEM[v.sem].toLowerCase()})`]]);
      if (v.sem !== "co-s-v" && v.paraVerde.cobro > 0) L2.push([["Para verde, expo en "], [fmt(v.paraVerde.cobro), 1]]);
      const cruces = ["impo", "expo"].filter(k => c[k].cruceSi === "si").map(k => `Cruce ${k === "impo" ? "impo" : "expo"} ${aduanaDe(c[k].aduana).corto}: ${fmt(montoCruce(c[k].aduana, c.moneda))}`);
      if (cruces.length) L2.push([[cruces.join(" · ") + " (aparte)"]]);
      const texto = L2.map(l => l.map(([s, n]) => n ? `*${s}*` : s).join("")).join("\n");
      const html = `<div style="font-family:Calibri,Arial,sans-serif;font-size:14px;">${L2.map(l => l.map(([s, n]) => n ? `<b>${esc(s)}</b>` : esc(s)).join("")).join("<br>")}</div>`;
      try {
        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([texto], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
        } else await navigator.clipboard.writeText(texto);
      } catch (x) {
        try { await navigator.clipboard.writeText(texto); }
        catch (y) { const ta = document.createElement("textarea"); ta.value = texto; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (z) {} ta.remove(); }
      }
      const b = q("#cc-copiar"); b.textContent = "Copiado ✓"; setTimeout(() => { b.textContent = "Copiar resumen"; }, 2000);
    });
    pintar();
    ["impo", "expo"].forEach(pintarFacturaTramo);
    ["impo", "expo"].forEach(k => { if (c[k].origen && c[k].destino) hint(k, ""); });
    if (ajustes.orsKey) { ["impo", "expo"].forEach(k => { if (c[k].origenCoord && c[k].destinoCoord) kmTramo(k); }); c.vac.clave = ""; kmVacio(); }
  }
  $("#co-calc").addEventListener("click", abrirCalculadora);
  $("#co-nueva").addEventListener("click", () => abrirEditor(null));
  $("#co-firma").addEventListener("click", () => {
    const m = firmaDe(uid) || {};
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    ov.innerHTML = `<div class="modal-tarjeta" style="max-width:480px;width:100%;">
      <h2 style="margin:0 0 4px;">Mi firma</h2>
      <p class="nota" style="margin:0 0 12px;">Así sales al final de tus cotizaciones. No cambia tu puesto en el catálogo de usuarios.</p>
      <div class="co-grid" style="grid-template-columns:1fr;">
        <div><label>Nombre</label><input type="text" value="${esc(yo.nombre)}" disabled></div>
        <div><label>Puesto en la cotización</label><input type="text" id="fi-puesto" value="${esc(m.puesto || yo.puesto || "")}" placeholder="Gerente de Operaciones"></div>
        <div><label>Teléfono (opcional)</label><input type="tel" id="fi-tel" value="${esc(m.telefono || "")}" placeholder="867 711 6565"></div>
        <div><label>Correo</label><input type="text" value="${esc(yo.correo)}" disabled></div>
      </div>
      <div class="error" id="fi-err"></div>
      <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Cancelar</button><button type="button" id="fi-ok">Guardar</button></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector("[data-cerrar]").addEventListener("click", () => ov.remove());
    ov.querySelector("#fi-ok").addEventListener("click", async () => {
      const puesto = ov.querySelector("#fi-puesto").value.trim(), telefono = ov.querySelector("#fi-tel").value.trim();
      if (!puesto) { ov.querySelector("#fi-err").textContent = "Escribe tu puesto."; return; }
      try {
        await setDoc(doc(db, COL_FIR, uid), { nombre: yo.nombre, puesto, telefono: telefono || null, correo: yo.correo, actualizadoMs: Date.now() });
        ov.remove(); avisar("Firma guardada. Sale así en tus cotizaciones (también en las que ya tenías).");
      } catch (x) { ov.querySelector("#fi-err").textContent = "No se pudo guardar: " + x.message; }
    });
  });

  // ============================================================================
  // Clientes
  // ============================================================================
  function renderClientes() {
    const ahora = Date.now(), q = normTxt(fc.q);
    const filas = [...clientes.values()].map(c => {
      const cs = cotDeCliente(c.id);
      const vig = cs.filter(x => ["borrador", "enviada", "aceptada"].includes(estadoDe(x, ahora)) && sigueVigente(x, ahora));
      const porVencer = vig.filter(x => x.vencimientoMs && x.vencimientoMs - ahora <= 7 * DIA && estadoDe(x, ahora) !== "aceptada");
      return { c, cs, vig, porVencer, ultima: cs[0] || null };
    }).filter(r => (!q || normTxt(r.c.nombre).includes(q) || normTxt(r.c.rfc).includes(q)) &&
      (fc.vista === "todos" || (fc.vista === "vigente" ? r.vig.length > 0 : (!r.ultima || ahora - (r.ultima.emisionMs || 0) > 90 * DIA))))
      .sort((a, b) => (a.c.nombre || "").localeCompare(b.c.nombre || "", "es"));
    $("#co-cuerpo").innerHTML = `
      <div class="co-filtros">
        <input type="text" id="co-c-q" placeholder="Buscar cliente o RFC" value="${esc(fc.q)}">
        <span class="co-seg">${[["todos", "Todos"], ["vigente", "Con cotización vigente"], ["sin90", "Sin cotizar en 90 días"]].map(([k, t]) => `<button type="button" class="${fc.vista === k ? "activo" : ""}" data-v="${k}">${t}</button>`).join("")}</span>
        <button type="button" class="secundario" id="co-c-nuevo" style="margin-left:auto;">+ Cliente</button>
      </div>
      ${filas.length ? `<div class="tabla-wrap"><table class="tabla co-tabla">
        <thead><tr><th>Cliente</th><th>RFC</th><th>Contacto</th><th class="n">Cotizaciones</th><th>Última</th><th>Vigentes</th></tr></thead>
        <tbody>${filas.map(({ c, cs, vig, porVencer, ultima }) => { const k = (c.contactos || [])[0]; return `<tr class="clic" data-id="${esc(c.id)}">
          <td><b>${esc(c.nombre)}</b>${c.domicilio && (c.domicilio.municipio || c.domicilio.estado) ? `<br><small class="nota">${esc([c.domicilio.municipio, c.domicilio.estado].filter(Boolean).join(", "))}</small>` : ""}</td>
          <td>${esc(c.rfc || "—")}</td>
          <td>${k ? `${esc(k.nombre)}${k.puesto || k.telefono ? `<br><small class="nota">${esc([k.puesto, k.telefono].filter(Boolean).join(" · "))}</small>` : ""}` : "—"}</td>
          <td class="n">${cs.length}</td>
          <td>${ultima ? `${esc(ultima.folio)}<br><small class="nota">${fecha(ultima.emisionMs)}</small>` : "—"}</td>
          <td>${porVencer.length ? `<span class="co-chip co-ambar">${porVencer.length} VENCE${porVencer.length === 1 ? "" : "N"} EN 7 DÍAS</span>` : vig.length ? `<span class="co-chip co-verde">${vig.length} VIGENTE${vig.length === 1 ? "" : "S"}</span>` : `<span class="co-chip co-gris">NINGUNA</span>`}</td></tr>`; }).join("")}</tbody>
      </table></div>` : `<p class="nota" style="text-align:center;padding:18px;">${clientes.size ? "No hay clientes con este filtro." : "Todavía no hay clientes. Agrega el primero con “+ Cliente”."}</p>`}`;
    const qi = $("#co-c-q");
    qi.addEventListener("input", () => { fc.q = qi.value; const p = qi.selectionStart; renderClientes(); const n = $("#co-c-q"); n.focus(); n.setSelectionRange(p, p); });
    $("#co-cuerpo").querySelectorAll("[data-v]").forEach(b => b.addEventListener("click", () => { fc.vista = b.dataset.v; renderClientes(); }));
    $("#co-c-nuevo").addEventListener("click", () => abrirCliente(null));
    $("#co-cuerpo").querySelectorAll("tr.clic").forEach(tr => tr.addEventListener("click", () => { fichaId = tr.dataset.id; render(); }));
  }

  // Alta / edición de cliente (estructura del CRM viejo + varios contactos).
  function abrirCliente(id) {
    const c = id ? clientes.get(id) : { tipo: "moral", contactos: [{}], domicilio: {} };
    if (!c) return;
    const dom = c.domicilio || {};
    const contactos = (c.contactos && c.contactos.length ? c.contactos : [{}]).map(x => ({ ...x }));
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    const filaContacto = (k, i) => `<div class="co-contacto" data-i="${i}">
        <input type="text" data-k="nombre" placeholder="Nombre" value="${esc(k.nombre || "")}">
        <input type="text" data-k="puesto" placeholder="Puesto" value="${esc(k.puesto || "")}">
        <input type="tel" data-k="telefono" placeholder="Teléfono" value="${esc(k.telefono || "")}">
        <input type="email" data-k="correo" placeholder="Correo" value="${esc(k.correo || "")}">
        <button type="button" class="secundario co-mini" data-quitar="${i}" title="Quitar">✕</button></div>`;
    ov.innerHTML = `<div class="modal-tarjeta" style="max-width:820px;width:100%;max-height:90vh;overflow:auto;">
      <h2 style="margin:0 0 12px;">${id ? "Editar cliente" : "Nuevo cliente"}</h2>
      <div class="co-grid">
        <div style="grid-column:1/-1;"><label>Razón social / nombre</label><input type="text" id="cl-nombre" value="${esc(c.nombre || "")}"></div>
        <div><label>Tipo</label><select id="cl-tipo"><option value="moral"${c.tipo !== "fisica" ? " selected" : ""}>Persona moral</option><option value="fisica"${c.tipo === "fisica" ? " selected" : ""}>Persona física</option></select></div>
        <div><label>RFC</label><input type="text" id="cl-rfc" value="${esc(c.rfc || "")}" maxlength="13" style="text-transform:uppercase;"></div>
        <div><label>Régimen / capital</label><input type="text" id="cl-regimen" value="${esc(c.regimenCapital || "")}"></div>
        <div><label>Actividad</label><input type="text" id="cl-actividad" value="${esc(c.actividad || "")}"></div>
        <div><label>Sitio web</label><input type="text" id="cl-web" value="${esc(c.sitioWeb || "")}"></div>
      </div>
      <div class="co-h3">Domicilio</div>
      <div class="co-grid">
        <div><label>Calle y número</label><input type="text" id="cl-calle" value="${esc(dom.calle || "")}"></div>
        <div><label>Colonia</label><input type="text" id="cl-colonia" value="${esc(dom.colonia || "")}"></div>
        <div><label>Municipio</label><input type="text" id="cl-municipio" value="${esc(dom.municipio || "")}"></div>
        <div><label>Estado</label><input type="text" id="cl-estado" value="${esc(dom.estado || "")}"></div>
        <div><label>CP</label><input type="text" id="cl-cp" value="${esc(dom.cp || "")}" maxlength="5"></div>
      </div>
      <div class="co-h3">Contactos</div>
      <div id="cl-contactos">${contactos.map(filaContacto).join("")}</div>
      <button type="button" class="secundario co-mini" id="cl-mas">+ Contacto</button>
      <div class="co-campo" style="margin-top:12px;"><label>Notas internas</label><textarea id="cl-notas" rows="2">${esc(c.notas || "")}</textarea></div>
      <div class="error" id="cl-err"></div>
      <div class="modal-acciones">${id && esAdmin ? `<button type="button" class="secundario" id="cl-borrar">Borrar</button>` : ""}
        <button type="button" class="secundario" data-cerrar>Cancelar</button><button type="button" id="cl-guardar">Guardar</button></div></div>`;
    document.body.appendChild(ov);
    const cerrar = () => ov.remove();
    ov.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", cerrar));
    const leerContactos = () => [...ov.querySelectorAll(".co-contacto")].map(f => Object.fromEntries([...f.querySelectorAll("[data-k]")].map(i => [i.dataset.k, i.value.trim()])));
    const enlazarQuitar = () => ov.querySelectorAll("[data-quitar]").forEach(b => b.onclick = () => {
      const ks = leerContactos(); ks.splice(Number(b.dataset.quitar), 1);
      ov.querySelector("#cl-contactos").innerHTML = (ks.length ? ks : [{}]).map(filaContacto).join(""); enlazarQuitar();
    });
    enlazarQuitar();
    ov.querySelector("#cl-mas").addEventListener("click", () => {
      const ks = leerContactos(); ks.push({});
      ov.querySelector("#cl-contactos").innerHTML = ks.map(filaContacto).join(""); enlazarQuitar();
    });
    const v = (s) => ov.querySelector(s).value.trim();
    ov.querySelector("#cl-guardar").addEventListener("click", async () => {
      const nombre = v("#cl-nombre");
      const err = ov.querySelector("#cl-err");
      if (!nombre) { err.textContent = "Escribe la razón social."; return; }
      const rfc = v("#cl-rfc").toUpperCase();
      if (rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) { err.textContent = "El RFC no tiene el formato correcto (12 o 13 caracteres)."; return; }
      const repetido = rfc && [...clientes.values()].find(x => x.rfc === rfc && x.id !== id);
      if (repetido) { err.textContent = `Ese RFC ya es de ${repetido.nombre}.`; return; }
      const datos = {
        nombre, tipo: v("#cl-tipo"), rfc: rfc || null, regimenCapital: v("#cl-regimen") || null, actividad: v("#cl-actividad") || null, sitioWeb: v("#cl-web") || null,
        domicilio: { calle: v("#cl-calle") || null, colonia: v("#cl-colonia") || null, municipio: v("#cl-municipio") || null, estado: v("#cl-estado") || null, cp: v("#cl-cp") || null },
        contactos: leerContactos().filter(k => k.nombre || k.telefono || k.correo),
        notas: v("#cl-notas") || null,
        actualizadoMs: Date.now(), actualizadoPor: { uid, nombre: yo.nombre },
      };
      try {
        if (id) await updateDoc(doc(db, COL_CLI, id), datos);
        else {
          const ref = doc(collection(db, COL_CLI)); await setDoc(ref, { ...datos, creadoMs: Date.now(), creadoPor: { uid, nombre: yo.nombre } });
          if (editor) { editor.clienteId = ref.id; editor.contacto = null; } else fichaId = ref.id; // desde la cotización: queda elegido
        }
        cerrar(); avisar(`Cliente ${nombre} guardado.`); render();
      } catch (e) { err.textContent = "No se pudo guardar: " + e.message; }
    });
    const b = ov.querySelector("#cl-borrar");
    if (b) b.addEventListener("click", async () => {
      if (cotDeCliente(id).length) { ov.querySelector("#cl-err").textContent = "Tiene cotizaciones; no se puede borrar."; return; }
      if (!confirm(`¿Borrar el cliente ${c.nombre}?`)) return;
      try { await deleteDoc(doc(db, COL_CLI, id)); fichaId = null; cerrar(); render(); } catch (e) { ov.querySelector("#cl-err").textContent = e.message; }
    });
  }

  // ---- Ficha del cliente ----
  // Historial compacto: folio · fecha · vigencia · estado. El detalle, al abrirla.
  function tablaCotizaciones(cs, conCliente) {
    if (!cs.length) return `<p class="nota" style="text-align:center;padding:14px;">Sin cotizaciones.</p>`;
    return `<div class="tabla-wrap"><table class="tabla co-tabla">
      <thead><tr><th>Folio</th>${conCliente ? "<th>Cliente</th>" : ""}<th>Fecha</th><th>Vigencia</th><th>Estado</th></tr></thead>
      <tbody>${cs.map(c => {
        const n = (c.rutas || []).length, env = (c.envios || [])[(c.envios || []).length - 1];
        return `<tr class="clic" data-cot="${esc(c.id)}">
          <td><b>${esc(c.folio)}</b> <small class="nota">· ${n} ruta${n === 1 ? "" : "s"}</small>${esMixta(c) ? ` <span class="co-chip co-ambar">MIXTA</span>` : ""}${esAdmin && c.creadoPorUid !== uid ? `<br><small class="nota">${esc((c.creadoPor || {}).nombre || "")}</small>` : ""}</td>
          ${conCliente ? `<td>${esc(c.clienteNombre)}</td>` : ""}
          <td>${fecha(c.emisionMs)}</td>
          <td>${textoVence(c)}</td>
          <td>${chipEstado(c)}${env ? `<br><small class="nota">${fecha(env.ms)} ${env.canal === "whatsapp" ? "por WhatsApp" : "a " + esc((env.para || [])[0] || "")}</small>` : ""}</td></tr>`;
      }).join("")}</tbody></table></div>`;
  }
  function enlazarTablaCot() {
    $("#co-cuerpo").querySelectorAll("[data-pdf]").forEach(b => b.addEventListener("click", (e) => { e.stopPropagation(); pdfDe(b.dataset.pdf); }));
    $("#co-cuerpo").querySelectorAll("[data-dup]").forEach(b => b.addEventListener("click", (e) => { e.stopPropagation(); duplicar(b.dataset.dup); }));
    $("#co-cuerpo").querySelectorAll("tr[data-cot]").forEach(tr => tr.addEventListener("click", () => abrirEditor(tr.dataset.cot)));
  }
  function renderFicha() {
    const c = clientes.get(fichaId);
    if (!c) { fichaId = null; return render(); }
    const cs = cotDeCliente(c.id).filter(activa), ahora = Date.now();
    const vig = cs.filter(x => ["borrador", "enviada", "aceptada"].includes(estadoDe(x, ahora)) && sigueVigente(x, ahora)).length;
    const ings = cs.flatMap(x => (x.rutas || []).map(r => ingresoKm(r, x.moneda, x.tipoCambio, servicioDe(r, x)))).filter(v => v != null);
    const dom = c.domicilio || {};
    $("#co-cuerpo").innerHTML = `
      <button type="button" class="co-link" id="co-f-volver">‹ Clientes</button>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-top:8px;">
        <div><h2 style="margin:0;">${esc(c.nombre)}</h2><div class="nota" style="margin:3px 0 0;">${esc([c.rfc, c.tipo === "fisica" ? "Persona física" : "Persona moral"].filter(Boolean).join(" · "))}</div></div>
        <div style="display:flex;gap:6px;"><button type="button" class="secundario" id="co-f-editar">Editar</button><button type="button" id="co-f-cotizar">+ Cotizar a este cliente</button></div>
      </div>
      <div class="co-kpis">
        <div class="co-kpi"><b>${cs.length}</b><small>Cotizaciones</small></div>
        <div class="co-kpi"><b>${vig}</b><small>Vigentes</small></div>
        <div class="co-kpi"><b>${cs.filter(x => x.estado === "aceptada").length}</b><small>Aceptadas</small></div>
        <div class="co-kpi"><b>${ings.length ? dinero(ings.reduce((s, v) => s + v, 0) / ings.length) : "—"}</b><small>Ing./km promedio cotizado</small></div>
      </div>
      <div class="co-grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));">
        <div><div class="co-h3" style="margin-top:0;">Datos</div><div class="co-campos">
          <span>Domicilio</span><div>${esc([dom.calle, dom.colonia, dom.municipio, dom.estado, dom.cp ? "CP " + dom.cp : ""].filter(Boolean).join(", ") || "—")}</div>
          <span>Régimen</span><div>${esc(c.regimenCapital || "—")}</div>
          <span>Actividad</span><div>${esc(c.actividad || "—")}</div>
          ${c.sitioWeb ? `<span>Sitio web</span><div>${esc(c.sitioWeb)}</div>` : ""}
          <span>Notas</span><div>${esc(c.notas || "—")}</div></div></div>
        <div><div class="co-h3" style="margin-top:0;">Contactos</div><div class="co-campos">
          ${(c.contactos || []).map(k => `<span>${esc(k.nombre || "—")}</span><div>${esc([k.puesto, k.telefono, k.correo].filter(Boolean).join(" · ") || "—")}</div>`).join("") || "<span>—</span><div></div>"}</div></div>
      </div>
      <div class="co-h3">Historial de cotizaciones</div>
      ${tablaCotizaciones(cs, false)}
      <p class="nota">Toca una cotización para ver el detalle, editarla, descargar el PDF, enviarla o duplicarla.</p>`;
    $("#co-f-volver").addEventListener("click", () => { fichaId = null; tab = "clientes"; render(); });
    $("#co-f-editar").addEventListener("click", () => abrirCliente(c.id));
    $("#co-f-cotizar").addEventListener("click", () => abrirEditor(null, c.id));
    enlazarTablaCot();
  }

  // ============================================================================
  // Cotizaciones
  // ============================================================================
  function renderCotizaciones() {
    const ahora = Date.now(), q = normTxt(fq.q);
    const todasConCanceladas = listaCot();
    const todas = todasConCanceladas.filter(activa); // "Todas" no muestra las canceladas
    const cs = (fq.estado === "cancelada" ? todasConCanceladas : todas).filter(c => (!fq.estado || estadoDe(c, ahora) === fq.estado) &&
      (!q || normTxt(c.folio).includes(q) || normTxt(c.clienteNombre).includes(q) || (c.rutas || []).some(r => normTxt(r.origen + " " + r.destino).includes(q))));
    const porVencer = todas.filter(c => ["borrador", "enviada"].includes(estadoDe(c, ahora)) && c.vencimientoMs && c.vencimientoMs - ahora <= 7 * DIA);
    const cuenta = (e) => todasConCanceladas.filter(c => estadoDe(c, ahora) === e).length;
    $("#co-cuerpo").innerHTML = `
      ${porVencer.length ? `<div class="co-indicador" style="margin-bottom:12px;"><b>Vencen en los próximos 7 días:</b> ${porVencer.map(c => `<button type="button" class="co-link" data-abrir="${esc(c.id)}">${esc(c.folio)}</button> <small class="nota">${esc(c.clienteNombre)} · ${fecha(c.vencimientoMs)}</small>`).join(" · ")}</div>` : ""}
      <div class="co-filtros">
        <input type="text" id="co-q-q" placeholder="Buscar folio, cliente o ruta" value="${esc(fq.q)}">
        <span class="co-seg"><button type="button" class="${!fq.estado ? "activo" : ""}" data-e="">Todas ${todas.length}</button>${Object.entries(ESTADOS).map(([k, v]) => `<button type="button" class="${fq.estado === k ? "activo" : ""}" data-e="${k}">${v.txt.charAt(0) + v.txt.slice(1).toLowerCase()} ${cuenta(k)}</button>`).join("")}</span>
      </div>
      ${tablaCotizaciones(cs, true)}`;
    const qi = $("#co-q-q");
    qi.addEventListener("input", () => { fq.q = qi.value; const p = qi.selectionStart; renderCotizaciones(); const n = $("#co-q-q"); n.focus(); n.setSelectionRange(p, p); });
    $("#co-cuerpo").querySelectorAll("[data-e]").forEach(b => b.addEventListener("click", () => { fq.estado = b.dataset.e; renderCotizaciones(); }));
    $("#co-cuerpo").querySelectorAll("[data-abrir]").forEach(b => b.addEventListener("click", () => abrirEditor(b.dataset.abrir)));
    enlazarTablaCot();
  }

  function abrirEditor(id, clienteId) {
    error();
    if (id) {
      const c = cotizaciones.get(id);
      if (!c) return;
      editor = JSON.parse(JSON.stringify(c));
      editor._id = id;
      editor.rutas = (editor.rutas || []).map(r => ({ ...r }));
      editor.condiciones = condicionesDeCot(c, ajustes);
      Object.assign(editor, cruceEditor(c));
      // Por ruta (2026-11-27): el borrador viejo pasa a tipos por ruta con lo que tenía la cotización.
      if (c.tiposPorRuta || c.estado === "borrador") {
        const ce = cruceEditor(c);
        editor.rutas.forEach(r => {
          r.tipoCarga = cargaDe(r, c); r.tipoServicio = servicioDe(r, c);
          r.aduana = c.tiposPorRuta ? ((r.aduanaCruce && r.aduanaCruce.id) || "") : (conCruce(c.tipoServicio) && ce.cruceSi === "si" ? ce.cruceAduana : "");
        });
        editor.tiposPorRuta = true;
      }
      // Borrador hecho con cruce por ruta (versión 14): el cruce pasa a la cotización.
      if (c.estado === "borrador") {
        editor.rutas.forEach(r => { delete r.cruce; });
        // Borrador de la versión 14: moneda e impuestos en dos condiciones y sin la demora Rojo.
        editor.condiciones = editor.condiciones
          .flatMap(x => x.texto.trim() === COND_VIEJA ? CONDICIONES_BASE.slice(0, 2).map(texto => ({ texto, tipo: "cat", on: x.on })) : [x])
          .filter(x => !(x.tipo === "demora" && /^Demoras por rojo/.test(x.texto)));
        editor.condiciones = refrescarDemoras(editor.condiciones, ajustes);
        const r = completarConCatalogo(editor.condiciones, ajustes);
        editor.condiciones = r.conds; editor._nuevasCat = r.nuevas;
        recalcularMontos(editor, ajustes);
      }
    } else {
      editor = {
        _nueva: true, clienteId: clienteId || "", contacto: null, moneda: "MXN", tipoCambio: ajustes.tipoCambio,
        vigenciaDias: ajustes.vigenciaDias, tipoCarga: "refrigerada", tipoServicio: "nacional", estado: "borrador",
        rutas: [], condiciones: condicionesNuevas(ajustes),
        cruceSi: "no", cruceAduana: CRUCES_BASE[0].id, tiposPorRuta: true,
      };
      recalcularMontos(editor, ajustes);
      editor.rutas.push(rutaVacia());
    }
    render();
  }
  // ---- Cancelar / reactivar (2026-11-24) ----
  function abrirCancelar(c) {
    const otras = listaCot().filter(x => x.id !== c.id && x.clienteId === c.clienteId && activa(x));
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    ov.innerHTML = `<div class="modal-tarjeta" style="max-width:520px;width:100%;">
      <h2 style="margin:0 0 4px;font-size:17px;">Cancelar ${esc(c.folio)}</h2>
      <p class="nota" style="margin:0 0 12px;">${esc(c.clienteNombre || "")}. El folio se conserva, deja de contar en los indicadores y el PDF sale con la leyenda CANCELADA. Si fue el cliente quien dijo que no, mejor márcala como <b>Rechazada</b>.</p>
      <label style="display:block;font-weight:600;margin-bottom:4px;">Motivo</label>
      <select id="cx-motivo" style="width:100%;"><option value="">Elige el motivo…</option>${MOTIVOS_CANCELACION.map(m => `<option>${esc(m)}</option>`).join("")}</select>
      <div id="cx-reemplazo" class="oculto" style="margin-top:10px;"><label style="display:block;font-weight:600;margin-bottom:4px;">¿Cuál la reemplaza?</label>
        <select id="cx-folio" style="width:100%;"><option value="">${otras.length ? "Elige el folio…" : "No hay otras cotizaciones de este cliente"}</option>${otras.map(x => `<option value="${esc(x.id)}">${esc(x.folio)} · ${esc(fecha(x.emisionMs))} · ${esc(ESTADOS[estadoDe(x)].txt.toLowerCase())}</option>`).join("")}</select></div>
      <label style="display:block;font-weight:600;margin:10px 0 4px;">Detalle <span class="nota" style="font-weight:400;">(opcional)</span></label>
      <textarea id="cx-detalle" rows="2" maxlength="300" style="width:100%;box-sizing:border-box;"></textarea>
      <div class="error" id="cx-err"></div>
      <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>No, regresar</button><button type="button" id="cx-ok" style="background:#A32D2D;border-color:#A32D2D;">Cancelar cotización</button></div></div>`;
    document.body.appendChild(ov);
    const cerrar = () => ov.remove();
    ov.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", cerrar));
    ov.addEventListener("click", (ev) => { if (ev.target === ov) cerrar(); });
    const selM = ov.querySelector("#cx-motivo");
    selM.addEventListener("change", () => ov.querySelector("#cx-reemplazo").classList.toggle("oculto", selM.value !== "La reemplaza otra cotización"));
    ov.querySelector("#cx-ok").addEventListener("click", async () => {
      const motivo = selM.value, detalle = ov.querySelector("#cx-detalle").value.trim();
      const reemplazadaPor = motivo === "La reemplaza otra cotización" ? ov.querySelector("#cx-folio").value : "";
      const err = ov.querySelector("#cx-err");
      if (!motivo) { err.textContent = "Elige el motivo."; return; }
      if (motivo === "Otro" && !detalle) { err.textContent = "Escribe el detalle del motivo."; return; }
      if (motivo === "La reemplaza otra cotización" && !reemplazadaPor && otras.length) { err.textContent = "Elige el folio que la reemplaza."; return; }
      const b = ov.querySelector("#cx-ok"); b.disabled = true;
      try {
        const ahora = Date.now();
        await updateDoc(doc(db, COL_COT, c.id), {
          estado: "cancelada", actualizadoMs: ahora, actualizadoPor: { uid, nombre: yo.nombre },
          cancelacion: { motivo, detalle: detalle || null, reemplazadaPor: reemplazadaPor || null, estadoAnterior: c.estado || "borrador", porUid: uid, porNombre: yo.nombre, enMs: ahora },
        });
        cerrar(); editor = null; avisar(`${c.folio} cancelada.`); render();
      } catch (x) { err.textContent = "No se pudo cancelar: " + x.message; b.disabled = false; }
    });
  }
  async function reactivar(c) {
    const antes = (c.cancelacion && c.cancelacion.estadoAnterior) || "borrador";
    if (!confirm(`¿Reactivar ${c.folio}? Regresa a ${ESTADOS[antes] ? ESTADOS[antes].txt.toLowerCase() : antes}.`)) return;
    try {
      await updateDoc(doc(db, COL_COT, c.id), { estado: antes, actualizadoMs: Date.now(), actualizadoPor: { uid, nombre: yo.nombre },
        cancelacionAnterior: { ...(c.cancelacion || {}), reactivadaMs: Date.now(), reactivadaPor: yo.nombre }, cancelacion: null });
      editor = null; avisar(`${c.folio} reactivada.`); render();
    } catch (x) { error("No se pudo reactivar: " + x.message); }
  }

  function duplicar(id) {
    const c = cotizaciones.get(id);
    if (!c) return;
    abrirEditor(null, c.clienteId);
    Object.assign(editor, {
      contacto: c.contacto || null, moneda: c.moneda, tipoCambio: c.moneda === "USD" ? ajustes.tipoCambio : c.tipoCambio,
      vigenciaDias: c.vigenciaDias, tipoCarga: c.tipoCarga, tipoServicio: c.tipoServicio,
      ...(() => { const r = completarConCatalogo(refrescarDemoras(condicionesDeCot(c, ajustes), ajustes), ajustes); return { condiciones: r.conds, _nuevasCat: r.nuevas }; })(),
      ...cruceEditor(c),
      tiposPorRuta: true,
      rutas: (c.rutas || []).map(r => ({ origen: r.origen, destino: r.destino, km: r.km, importe: r.importe, origenCoord: r.origenCoord || undefined, destinoCoord: r.destinoCoord || undefined, vias: r.vias || undefined, kmOrs: r.kmOrs || undefined,
        tipoCarga: cargaDe(r, c), tipoServicio: servicioDe(r, c),
        aduana: c.tiposPorRuta ? ((r.aduanaCruce && r.aduanaCruce.id) || "") : (conCruce(c.tipoServicio) && cruceEditor(c).cruceSi === "si" ? cruceEditor(c).cruceAduana : "") })),
    });
    recalcularMontos(editor, ajustes);
    avisar(`Copia de ${c.folio}: revisa y guarda para darle folio nuevo.`);
    render();
  }

  const rutaVacia = () => ({ origen: "", destino: "", km: "", importe: "",
    ...(editor && editor.tiposPorRuta ? { tipoCarga: editor.tipoCarga || "refrigerada", tipoServicio: editor.tipoServicio || "nacional", aduana: "" } : {}) });
  // Ruta ya guardada en una cotización enviada: no cambia.
  const esRutaFija = (r, original, bloqueada) => !!(bloqueada && r.agregadaMs && original && (original.rutas || []).some(x => x.agregadaMs === r.agregadaMs && x.origen === r.origen && x.destino === r.destino));
  // Cruce de una ruta como se guarda: { id, nombre, monto } o null. Las rutas fijas conservan el suyo.
  function aduanaCruceDe(r, e) {
    if (!conCruce(servicioDe(r, e)) || !r.aduana) return null;
    const original = e._id ? cotizaciones.get(e._id) : null;
    if (esRutaFija(r, original, !!original && original.estado !== "borrador") && r.aduanaCruce && r.aduanaCruce.id === r.aduana) return r.aduanaCruce;
    const a = aduanaDe(r.aduana);
    return { id: a.id, nombre: a.nombre, monto: montoCruce(a.id, e.moneda) };
  }
  // La cotización en edición vista como se guardaría (para condiciones y cruce).
  const cotDelEditor = (e) => e.tiposPorRuta
    ? { ...e, rutas: e.rutas.map(r => ({ ...r, aduanaCruce: aduanaCruceDe(r, e) })) }
    : { ...e, cruce: cruceDelEditor(e) };
  // Monto de cruce de Configuración para una aduana, en la moneda de la cotización.
  const aduanaDe = (id) => crucesDe(ajustes).find(x => x.id === id) || crucesDe(ajustes)[0];
  const montoCruce = (id, moneda) => { const a = aduanaDe(id); return num(moneda === "USD" ? a.usd : a.mxn); };
  // Sí/No y aduana del editor a partir de lo guardado (cot.cruce, o el cruce por ruta de la versión 14).
  function cruceEditor(c) {
    if (c.cruce) return { cruceSi: c.cruce.incluye ? "si" : "no", cruceAduana: c.cruce.aduana || CRUCES_BASE[0].id };
    const vieja = (c.rutas || []).map(r => cruceDe(r, c.tipoServicio)).find(Boolean);
    return { cruceSi: vieja ? "si" : "no", cruceAduana: (vieja && vieja.aduana) || CRUCES_BASE[0].id };
  }
  // Cruce de la cotización en edición, como se guarda.
  const cruceDelEditor = (e) => {
    if (e.tiposPorRuta || !conCruce(e.tipoServicio)) return null;
    if (e.cruceSi !== "si") return { incluye: false };
    const a = aduanaDe(e.cruceAduana);
    return { incluye: true, aduana: a.id, aduanaNombre: a.nombre, monto: montoCruce(a.id, e.moneda) };
  };
  const sugeridaRuta = (r) => sugerida(servicioDe(r, editor), r.km, editor.moneda, editor.tipoCambio);

  // Catálogo de rutas: buscar por origen + destino.
  const claveRuta = (o, d) => `${normTxt(o)}|${normTxt(d)}`;
  function rutaDelCatalogo(o, d) { const k = claveRuta(o, d); return [...rutas.values()].find(r => claveRuta(r.origen, r.destino) === k) || null; }

  // Condiciones en grupos plegables (Generales, Cruce, Demoras, Solo para esta
  // cotización) con un interruptor por renglón; demoras en tabla corta.
  function bloqueCondiciones(bloqueada, original) {
    const e = editor, cs = e.condiciones || [];
    const cotVista = bloqueada ? (original || {}) : cotDelEditor(e);
    const tCruces = textosCruce(cotVista);
    if (bloqueada) {
      const on = cs.filter(c => c.on).map(c => textoCondicion(c, e.moneda, ajustes));
      if (tCruces.length) on.splice(cs.filter(c => c.on && c.tipo === "cat").length, 0, ...tCruces);
      return `<div class="co-conds-ro">${on.length ? on.map(t => `<div>• ${esc(t)}</div>`).join("") : `<p class="nota">Sin condiciones.</p>`}
        <p class="nota" style="margin:8px 0 0;">Ya enviada: las condiciones no cambian.${(() => { const n = original ? faltantesDelCatalogo(original, ajustes) : 0; return n ? ` <b>Hay ${n} condici${n === 1 ? "ón nueva" : "ones nuevas"} en el catálogo</b>; para incluirla${n === 1 ? "" : "s"} usa "Duplicar".` : ` Para cambiarlas, usa "Duplicar".`; })()}</p></div>`;
    }
    if (!e._pleg) { const cel = window.innerWidth <= 700; e._pleg = { cat: cel, demora: cel, propia: false, cruce: false }; }
    const de = (tipo) => cs.map((c, k) => [c, k]).filter(([c]) => c.tipo === tipo);
    const sw = (c, k) => `<button type="button" class="co-sw${c.on ? " on" : ""}" data-cond="${k}" role="switch" aria-checked="${c.on}" title="${c.on ? "Sale en el PDF" : "No sale en el PDF"}"></button>`;
    const grupo = (id, titulo, cuenta, cuerpo) => `<div class="co-g">
      <div class="co-g-h" data-pleg="${id}"><span class="co-g-f">${e._pleg[id] ? "▶" : "▼"}</span><b>${titulo}</b><span class="co-g-n">${cuenta}</span></div>
      ${e._pleg[id] ? "" : cuerpo}</div>`;
    const cuenta = (xs) => `${xs.filter(([c]) => c.on).length} de ${xs.length}`;
    const incluye = incluyeCruceCot(cotVista);
    const cat = de("cat"), dem = de("demora").filter(([c]) => demoraAplica(c, incluye)), pro = de("propia");
    // 2026-12-14: importe editable entre el texto y la moneda.
    const campoMonto = (c, k) => `<input type="number" class="co-monto" data-monto="${k}" step="0.01" min="0" value="${c.monto == null ? "" : esc(c.monto)}" title="${c.montoManual ? "Escrito a mano" : "Calculado"}${c.monedaMonto === "USD" && e.moneda === "USD" ? " con el TC de la cotización" : ""}">`;
    const reiniciar = (c, k) => c.montoManual ? ` <button type="button" class="co-link co-monto-re" data-monto-re="${k}" title="Volver al importe calculado">↺</button>` : "";
    const textoCat = (c, k) => {
      const t = conMoneda(c.texto, e.moneda);
      if (!t.includes(MARCA_MOVLOCAL) || c.monto == null || !c.monedaMonto) return esc(textoCondicion(c, e.moneda, ajustes));
      const [pre, ...resto] = t.split(MARCA_MOVLOCAL);
      return `${esc(pre)}$${campoMonto(c, k)} ${c.monedaMonto}${esc(resto.join(montoTxt(c.monto, c.monedaMonto)))}${reiniciar(c, k)}`;
    };
    const textoDem = (c, k) => {
      const d = demoraDeCond(c, ajustes);
      if (!d || c.monto == null || !c.monedaMonto) return esc(c.texto);
      const [a, b] = partesDemora(d);
      return `${esc(a)}${campoMonto(c, k)} ${c.monedaMonto}${esc(b)}${reiniciar(c, k)}`;
    };
    let html = grupo("cat", "Generales", cuenta(cat),
      cat.map(([c, k]) => `<div class="co-cf${c.on ? "" : " off"}"${c._nueva ? ' style="background:#FFFBEA;"' : ""}><span class="co-cf-t">${c._nueva ? '<span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:9px;background:#FBE3A8;color:#7a3e06;margin-right:6px;vertical-align:1px;">NUEVA</span>' : ""}${textoCat(c, k)}</span>${sw(c, k)}</div>`).join(""));
    if (tCruces.length) html += grupo("cruce", "Cruce", `<span class="co-auto">AUTOMÁTICA</span>`,
      tCruces.map(x => `<div class="co-cf"><span class="co-cf-t">${esc(x)}</span></div>`).join(""));
    if (dem.length) html += grupo("demora", "Demoras", cuenta(dem),
      dem.map(([c, k]) => `<div class="co-cf${c.on ? "" : " off"}"><span class="co-cf-t">${textoDem(c, k)}</span>${sw(c, k)}</div>`).join(""));
    html += grupo("propia", "Solo para esta cotización", String(pro.length),
      pro.map(([c, k]) => `<div class="co-cf${c.on ? "" : " off"}"><input type="text" data-cond-txt="${k}" value="${esc(c.texto)}" placeholder="Escribe la condición…">${sw(c, k)}<button type="button" class="co-x" data-cond-x="${k}" title="Quitar">✕</button></div>`).join("")
      + `<div class="co-cf"><button type="button" class="co-link" id="co-cond-mas" style="font-size:13px;">+ Agregar condición</button></div>`);
    const avisoNuevas = e._nuevasCat ? `<div style="background:#EAF1FB;border:1px solid #c9dcf3;color:#185FA5;border-radius:10px;padding:9px 12px;font-size:13px;line-height:1.45;margin-bottom:10px;">ℹ️ Se agreg${e._nuevasCat === 1 ? "ó <b>1 condición nueva</b>" : `aron <b>${e._nuevasCat} condiciones nuevas</b>`} del catálogo que esta cotización no tenía. Apágala${e._nuevasCat === 1 ? "" : "s"} si no aplica${e._nuevasCat === 1 ? "" : "n"} para este cliente.</div>` : "";
    return `${avisoNuevas}<div class="co-conds">${html}</div><p class="nota" style="margin:6px 0 0;">Toca el interruptor para quitar o poner una condición. La vigencia se agrega sola al final.</p>`;
  }

  function renderEditor() {
    const e = editor;
    const original = e._id ? cotizaciones.get(e._id) : null;
    const cancelada = !!original && original.estado === "cancelada";
    const puedeEditar = (!original || esAdmin || original.creadoPorUid === uid) && !cancelada;
    const puedeCancelar = !!original && !cancelada && (esAdmin || original.creadoPorUid === uid) && (original.estado !== "aceptada" || esAdmin);
    const vigente = !original || (estadoDe(original) !== "vencida" && !cancelada);
    const bloqueada = !!original && original.estado !== "borrador"; // enviada o después: solo se agregan rutas y se cambia estado/notas
    const cli = clientes.get(e.clienteId);
    const lugares = [...new Set([...rutas.values()].flatMap(r => [r.origen, r.destino]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    const seg = (campo, opciones, deshab) => `<span class="co-seg">${opciones.map(([v, t]) => `<button type="button" class="${String(e[campo]) === String(v) ? "activo" : ""}" data-campo="${campo}" data-valor="${v}"${deshab ? " disabled" : ""}>${t}</button>`).join("")}</span>`;
    const vigOpc = opcionesVigencia(e.vigenciaDias);
    const aduanas = crucesDe(ajustes);
    $("#co-cuerpo").innerHTML = `
      <button type="button" class="co-link" id="co-e-volver">‹ Volver</button>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-top:8px;">
        <h2 style="margin:0;">${original ? esc(original.folio) : "Nueva cotización"} ${original ? chipEstado(original) : `<span class="nota" style="font-weight:400;font-size:13px;">· el folio se asigna al guardar</span>`}</h2>
        ${original ? `<span class="nota">Emitida ${fecha(original.emisionMs)} · ${original.vencimientoMs ? "vence " + fecha(original.vencimientoMs) : "único evento"} · por ${esc((original.creadoPor || {}).nombre || "")}</span>` : ""}
      </div>
      ${cancelada ? (() => { const k = original.cancelacion || {}; return `<div style="background:#FBE4E1;border:1px solid #F3C2BC;color:#8a2318;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin-top:12px;">
        <b>Cancelada</b> el ${esc(fechaHoraTxt(k.enMs))} por ${esc(k.porNombre || "")} · Motivo: <b>${esc(k.motivo || "—")}</b>${k.reemplazadaPor ? ` · Reemplazada por <button type="button" class="co-link" data-abrir="${esc(k.reemplazadaPor)}">${esc(k.reemplazadaPor)}</button>` : ""}${k.detalle ? `<br>${esc(k.detalle)}` : ""}
        <br><span style="color:#6b5f52;">No se puede editar ni enviar; no cuenta en los indicadores. El folio se conserva.</span></div>`; })() : ""}
      <div class="co-grid" style="margin-top:14px;">
        <div><label>Cliente</label><select id="co-e-cli"${bloqueada ? " disabled" : ""}><option value="">Elige un cliente…</option>${[...clientes.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map(c => `<option value="${esc(c.id)}"${c.id === e.clienteId ? " selected" : ""}>${esc(c.nombre)}</option>`).join("")}</select>
          ${bloqueada ? "" : `<button type="button" class="co-link" id="co-e-cli-nuevo" style="font-size:12px;margin-top:4px;">+ Cliente nuevo</button>`}</div>
        <div><label>Contacto (sale en el PDF)</label><select id="co-e-cont"><option value="">Sin contacto</option>${((cli && cli.contactos) || []).map((k, i) => `<option value="${i}"${e.contacto && e.contacto.nombre === k.nombre ? " selected" : ""}>${esc(k.nombre)}${k.puesto ? " · " + esc(k.puesto) : ""}</option>`).join("")}</select></div>
        <div><label>Moneda</label>${seg("moneda", [["MXN", "MXN"], ["USD", "USD"]], bloqueada)}
          ${e.moneda === "USD" ? `<div style="margin-top:6px;display:flex;gap:6px;align-items:center;"><small class="nota">TC para ing./km</small><input type="number" step="0.01" id="co-e-tc" value="${esc(e.tipoCambio)}" style="width:90px;"${bloqueada ? " disabled" : ""}></div>` : ""}</div>
        <div><label>Vigencia</label><select id="co-e-vig"${bloqueada ? " disabled" : ""} style="width:auto;min-width:140px;">${vigOpc.map(d => `<option value="${d}"${d === Number(e.vigenciaDias) ? " selected" : ""}>${textoVigencia(d)}</option>`).join("")}</select></div>
        <div><label>Tipo de carga</label>${seg("tipoCarga", Object.entries(CARGAS), bloqueada)}</div>
        <div><label>Servicio</label>${seg("tipoServicio", Object.entries(SERVICIOS), bloqueada)}</div>
        ${e.tiposPorRuta && !bloqueada ? `<div class="nota" style="grid-column:1/-1;margin:-4px 0 0;">Carga y servicio se aplican a todas las rutas; cada una se puede cambiar en su renglón (y el cruce, en las de importación o exportación).</div>` : ""}
        ${!e.tiposPorRuta && conCruce(e.tipoServicio) ? `<div><label>Incluye cruce</label>${seg("cruceSi", [["no", "No"], ["si", "Sí"]], bloqueada)}</div>
        ${e.cruceSi === "si" ? `<div><label>Aduana</label>${seg("cruceAduana", aduanas.map(a => [a.id, a.corto]), bloqueada)}
          <small class="nota" style="display:block;margin-top:4px;">${esc(aduanas.find(a => a.id === e.cruceAduana)?.nombre || "")} · ${(() => { const m = montoCruce(e.cruceAduana, e.moneda); return m ? (e.moneda === "USD" ? dinero(m, "USD") : dinero(m) + " MXN") : "sin monto en Configuración"; })()}</small></div>` : ""}` : ""}
      </div>
      <div class="co-h3">Rutas</div>
      ${ajustes.orsKey ? "" : `<datalist id="co-lugares">${lugares.map(l => `<option value="${esc(l)}">`).join("")}</datalist>`}
      <div class="tabla-wrap"><table class="tabla co-tabla co-rutas">
        <thead><tr><th style="min-width:170px;">Origen</th><th style="min-width:170px;">Destino</th>${e.tiposPorRuta ? `<th style="width:150px;">Tipo</th>` : ""}<th class="n" style="width:90px;">Km</th><th class="n" style="width:130px;">Importe (${esc(e.moneda)})</th><th class="n">Ing./km MXN</th><th></th></tr></thead>
        <tbody>${e.rutas.map((r, i) => {
          const fija = esRutaFija(r, original, bloqueada);
          const dis = fija ? " disabled" : "";
          const sv = servicioDe(r, e);
          const v = ingresoKm(r, e.moneda, e.tipoCambio, sv);
          const cat = r.origen && r.destino ? rutaDelCatalogo(r.origen, r.destino) : null;
          const opt = (lista, val) => lista.map(([k, t2]) => `<option value="${k}"${k === val ? " selected" : ""}>${t2}</option>`).join("");
          const celdaTipo = !e.tiposPorRuta ? "" : `<td class="co-c-ti" data-et="Tipo"><div class="co-ti">
              <select data-rt="tipoCarga" title="Tipo de carga"${dis}>${opt(Object.entries(CARGAS), cargaDe(r, e))}</select>
              <select data-rt="tipoServicio" title="Servicio"${dis}>${opt(Object.entries(SERVICIOS), sv)}</select>
              ${conCruce(sv) ? `<select data-rt="aduana" title="Cruce"${dis}>${opt([["", "Sin cruce"], ...aduanas.map(a => [a.id, "Cruce " + a.corto])], r.aduana || "")}</select>` : ""}</div></td>`;
          return `<tr data-i="${i}" class="co-fila ${semaforo(v, sv, r.km).replace("co-s-", "co-f-")}">
            <td class="co-c-or" data-et="Origen"><div class="co-ac"><input type="text" list="co-lugares" data-r="origen" value="${esc(r.origen)}"${dis} placeholder="${ajustes.orsKey ? "Escribe la ciudad…" : "Ciudad, estado"}" autocomplete="off"></div>
              ${(r.vias || []).length ? `<small class="nota">vía ${esc(r.vias.map(v => v.label.split(",")[0]).join(", "))}</small>` : ""}</td>
            <td class="co-c-de" data-et="Destino"><div class="co-ac"><input type="text" list="co-lugares" data-r="destino" value="${esc(r.destino)}"${dis} placeholder="${ajustes.orsKey ? "Escribe la ciudad…" : "Ciudad, estado"}" autocomplete="off"></div>
              ${fija ? "" : `<small class="nota" data-hint="${i}">${r.origen && r.destino ? (cat ? "del catálogo" : "ruta nueva · se agrega al catálogo") : ""}</small>`}
              <button type="button" class="co-link" data-mapa="${i}" style="font-size:12px;${r.origenCoord && r.destinoCoord ? "" : "display:none;"}">Ver ruta</button>
              ${fija && r.agregadaMs - (original.emisionMs || 0) > DIA / 2 ? `<br><small class="nota">agregada ${fecha(r.agregadaMs)}</small>` : ""}</td>
            ${celdaTipo}
            <td class="n co-c-km" data-et="Km"><input type="number" min="1" data-r="km" value="${esc(r.km)}"${dis}><br><small class="nota" data-tipo="${i}">${tipoRutaTxt(num(r.km))}</small></td>
            <td class="n co-c-im" data-et="Importe (${esc(e.moneda)})"><input type="number" min="0" step="0.01" data-r="importe" value="${esc(r.importe)}"${dis}>${fija ? "" : `<br><small class="nota" data-sug="${i}"></small>`}</td>
            <td class="n co-c-ing" data-et="Ingreso por km" data-ing="${i}">${celdaIng(v, sv, r.km)}</td>
            <td class="co-c-x">${fija ? "" : `<button type="button" class="secundario co-mini" data-qr="${i}" title="Quitar ruta">✕</button>`}</td></tr>`;
        }).join("")}</tbody></table></div>
      ${puedeEditar && vigente ? `<div style="margin-top:8px;"><button type="button" class="secundario co-mini" id="co-e-mas">+ Agregar ruta</button></div>` : ""}
      ${original && !bloqueada ? `<p class="nota">Está en borrador: puedes cambiar todo. Al pasarla a Enviada, las rutas guardadas quedan fijas.</p>` : ""}
      ${bloqueada && vigente ? `<p class="nota">Ya tiene folio: las rutas guardadas no cambian; puedes agregar rutas nuevas mientras siga vigente (salen en el PDF con su fecha). Para cambiar importes, usa "Duplicar".</p>` : ""}
      <div class="co-grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:14px;">
        <div class="co-campo" style="grid-column:1/-1;"><label>Condiciones de esta cotización (salen en el PDF)</label>${bloqueCondiciones(bloqueada, original)}</div>
        <div>
          ${e.moneda === "USD" ? `<div class="nota" style="margin:0 0 8px;">El ingreso por km se calcula en MXN con el tipo de cambio de esta cotización.</div>` : ""}
          ${original && !cancelada ? `<div><label>Estado</label><span class="co-seg co-seg-estado">${["borrador", "enviada", "aceptada", "rechazada"].map(k => `<button type="button" class="${e.estado === k ? "activo" : ""}" data-estado="${k}"${puedeEditar ? "" : " disabled"}>${ESTADOS[k].txt.charAt(0) + ESTADOS[k].txt.slice(1).toLowerCase()}</button>`).join("")}</span>
            ${estadoDe(original) === "vencida" ? `<div class="nota" style="margin:6px 0 0;">Vencida por fecha. Usa "Duplicar" para renovarla con folio nuevo.</div>` : ""}</div>` : ""}
        </div>
      </div>
      <div class="error" id="co-e-err"></div>
      <div class="co-acciones">
        ${original ? `<button type="button" class="secundario" id="co-e-dup">Duplicar</button><button type="button" class="secundario" id="co-e-pdf">PDF</button>` : ""}
        ${puedeEditar ? `<button type="button" class="secundario" id="co-e-guardar">${original ? "Guardar cambios" : "Guardar borrador"}</button>` : ""}
        ${puedeEditar && !original ? `<button type="button" id="co-e-guardar-pdf">Guardar y ver PDF</button>` : ""}
        ${original && puedeEditar && esCelular() ? `<button type="button" class="secundario" id="co-e-wa">WhatsApp</button>` : ""}
        ${original && puedeEditar ? `<button type="button" id="co-e-correo">✉ Enviar por correo</button>` : ""}
        ${puedeCancelar ? `<button type="button" class="secundario" id="co-e-cancelar" style="color:#A32D2D;border-color:#F3C2BC;">Cancelar cotización</button>` : ""}
        ${cancelada && esAdmin ? `<button type="button" class="secundario" id="co-e-reactivar">Reactivar</button>` : ""}
      </div>
      ${original && (original.envios || []).length ? `<div class="co-h3">Envíos</div><div class="tabla-wrap"><table class="tabla co-tabla">
        <thead><tr><th>Fecha</th><th>Por</th><th>Para</th><th>CC</th><th>Quién</th></tr></thead>
        <tbody>${original.envios.slice().reverse().map(v => `<tr><td>${esc(fechaHoraTxt(v.ms))}</td><td>${v.canal === "whatsapp" ? "WhatsApp" : "Correo"}</td><td>${esc((v.para || []).join(", ") || "—")}</td><td>${esc((v.cc || []).join(", ") || "—")}</td><td>${esc((v.por || {}).nombre || "")}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
    enlazarEditor(original, bloqueada);
  }

  function enlazarEditor(original, bloqueada) {
    const e = editor;
    $("#co-e-volver").addEventListener("click", () => { editor = null; render(); });
    const cliSel = $("#co-e-cli");
    cliSel.addEventListener("change", () => { e.clienteId = cliSel.value; e.contacto = null; renderEditor(); });
    const cn = $("#co-e-cli-nuevo"); if (cn) cn.addEventListener("click", () => abrirCliente(null));
    $("#co-e-cont").addEventListener("change", (ev) => {
      const cli = clientes.get(e.clienteId); const k = cli && (cli.contactos || [])[Number(ev.target.value)];
      e.contacto = ev.target.value === "" || !k ? null : { nombre: k.nombre || "", puesto: k.puesto || "", correo: k.correo || "" };
    });
    $("#co-e-vig").addEventListener("change", (ev) => { e.vigenciaDias = Number(ev.target.value); });
    $("#co-cuerpo").querySelectorAll("[data-campo]").forEach(b => b.addEventListener("click", () => {
      const c = b.dataset.campo; e[c] = c === "vigenciaDias" ? Number(b.dataset.valor) : b.dataset.valor; leerFormulario();
      // Por ruta: carga y servicio de arriba se aplican a todas las rutas que se pueden cambiar.
      if (e.tiposPorRuta && (c === "tipoCarga" || c === "tipoServicio")) e.rutas.forEach(r => {
        if (esRutaFija(r, original, bloqueada)) return;
        r[c] = e[c];
        if (c === "tipoServicio" && !conCruce(r.tipoServicio)) r.aduana = "";
      });
      if (c === "moneda" && e.moneda === "USD" && !(num(e.tipoCambio) > 1)) e.tipoCambio = ajustes.tipoCambio; // borrador guardado en MXN trae TC 1
      if (c === "tipoServicio" || c === "moneda") e.rutas.forEach(r => { if (r.importeAuto) { r.importe = ""; autoImporte(r); } });
      if (c === "moneda" && !bloqueada) recalcularMontos(e, ajustes);
      renderEditor();
    }));
    const tc = $("#co-e-tc"); if (tc) tc.addEventListener("input", () => {
      e.tipoCambio = num(tc.value);
      e.rutas.forEach((r, i) => { if (r.importeAuto) { r.importe = ""; autoImporte(r); const imp = $(`tr[data-i="${i}"] [data-r="importe"]`); if (imp && !imp.disabled) imp.value = r.importe; } });
      if (!bloqueada) {
        recalcularMontos(e, ajustes);
        $("#co-cuerpo").querySelectorAll("[data-monto]").forEach(inp => { const c = e.condiciones[Number(inp.dataset.monto)]; if (c && !c.montoManual && c.monto != null) inp.value = c.monto; });
      }
      pintarIngresos();
    });
    // Carga / servicio / cruce de una ruta (2026-11-27).
    $("#co-cuerpo").querySelectorAll("tr[data-i] select[data-rt]").forEach(s => s.addEventListener("change", () => {
      leerFormulario();
      const r = e.rutas[Number(s.closest("tr").dataset.i)];
      r[s.dataset.rt] = s.value;
      if (s.dataset.rt === "tipoServicio") {
        if (!conCruce(r.tipoServicio)) r.aduana = "";
        if (r.importeAuto) { r.importe = ""; autoImporte(r); }
      }
      renderEditor();
    }));
    $("#co-cuerpo").querySelectorAll("tr[data-i] input[data-r]").forEach(inp => inp.addEventListener("input", () => {
      const i = Number(inp.closest("tr").dataset.i), r = e.rutas[i];
      r[inp.dataset.r] = inp.value;
      if (inp.dataset.r === "importe") r.importeAuto = false; // lo escribiste tú
      if (inp.dataset.r === "km") { autoImporte(r); const imp = inp.closest("tr").querySelector('[data-r="importe"]'); if (imp && r.importeAuto) imp.value = r.importe; }
      if (inp.dataset.r === "origen" || inp.dataset.r === "destino") {
        delete r[inp.dataset.r + "Coord"]; geo.delete(r); // escrito a mano: ya no es el punto de ORS
        if (r.origen && r.destino) desdeCatalogo(r, i);
      }
      pintarIngresos();
    }));
    $("#co-cuerpo").querySelectorAll("tr[data-i] [data-r=origen]:not([disabled]), tr[data-i] [data-r=destino]:not([disabled])").forEach(inp => {
      if (!ajustes.orsKey) return;
      autocompletar(inp, (op) => {
        const i = Number(inp.closest("tr").dataset.i), r = e.rutas[i];
        r[inp.dataset.r] = op.label; r[inp.dataset.r + "Coord"] = { lng: op.lng, lat: op.lat };
        const cat = (r.origen && r.destino) ? rutaDelCatalogo(r.origen, r.destino) : null;
        if (cat) desdeCatalogo(r, i);
        // Se le pregunta a ORS salvo que el catálogo ya tenga sus km de ORS (ahorra cuota).
        if (r.origenCoord && r.destinoCoord && !(cat && cat.kmOrs)) calcularRuta(r, i);
      });
    });
    $("#co-cuerpo").querySelectorAll("[data-mapa]").forEach(b => b.addEventListener("click", () => abrirMapa(Number(b.dataset.mapa), !!original && !puedeEditarRuta(Number(b.dataset.mapa), original))));
    $("#co-cuerpo").querySelectorAll("[data-qr]").forEach(b => b.addEventListener("click", () => {
      leerFormulario(); e.rutas.splice(Number(b.dataset.qr), 1);
      if (!e.rutas.length) e.rutas.push(rutaVacia());
      renderEditor();
    }));
    const mas = $("#co-e-mas"); if (mas) mas.addEventListener("click", () => { leerFormulario(); e.rutas.push(rutaVacia()); renderEditor(); });
    // Condiciones
    $("#co-cuerpo").querySelectorAll("[data-cond]").forEach(b => b.addEventListener("click", () => {
      const c = e.condiciones[Number(b.dataset.cond)]; c.on = !c.on;
      b.classList.toggle("on", c.on); b.setAttribute("aria-checked", c.on); b.title = c.on ? "Sale en el PDF" : "No sale en el PDF";
      b.closest(".co-cf, tr").classList.toggle("off", !c.on);
      const g = b.closest(".co-g"), n = g && g.querySelector(".co-g-n"), bs = g ? [...g.querySelectorAll("[data-cond]")] : [];
      if (n && g.querySelector("[data-pleg]").dataset.pleg !== "propia") n.textContent = `${bs.filter(x => x.classList.contains("on")).length} de ${bs.length}`;
    }));
    $("#co-cuerpo").querySelectorAll("[data-pleg]").forEach(h => h.addEventListener("click", () => { leerFormulario(); e._pleg[h.dataset.pleg] = !e._pleg[h.dataset.pleg]; renderEditor(); }));
    $("#co-cuerpo").querySelectorAll("[data-cond-txt]").forEach(inp => inp.addEventListener("input", () => { e.condiciones[Number(inp.dataset.condTxt)].texto = inp.value; }));
    $("#co-cuerpo").querySelectorAll("[data-monto]").forEach(inp => inp.addEventListener("input", () => {
      const c = e.condiciones[Number(inp.dataset.monto)];
      c.monto = num(inp.value); c.montoManual = true;
      const d = c.tipo === "demora" ? demoraDeCond(c, ajustes) : null;
      if (d && c.monto != null) c.texto = textoDemora(d, c.monedaMonto, c.monto);
    }));
    $("#co-cuerpo").querySelectorAll("[data-monto-re]").forEach(b => b.addEventListener("click", () => {
      leerFormulario(); e.condiciones[Number(b.dataset.montoRe)].montoManual = false; recalcularMontos(e, ajustes); renderEditor();
    }));
    $("#co-cuerpo").querySelectorAll("[data-cond-x]").forEach(b => b.addEventListener("click", () => { leerFormulario(); e.condiciones.splice(Number(b.dataset.condX), 1); renderEditor(); }));
    const cm = $("#co-cond-mas"); if (cm) cm.addEventListener("click", () => {
      leerFormulario(); e.condiciones.push({ texto: "", tipo: "propia", on: true }); e._pleg.propia = false; renderEditor();
      const ins = $("#co-cuerpo").querySelectorAll("[data-cond-txt]"); if (ins.length) ins[ins.length - 1].focus();
    });
    $("#co-cuerpo").querySelectorAll("[data-estado]").forEach(b => b.addEventListener("click", () => { leerFormulario(); e.estado = b.dataset.estado; renderEditor(); }));
    const g = $("#co-e-guardar"); if (g) g.addEventListener("click", () => guardarCotizacion(false));
    const gp = $("#co-e-guardar-pdf"); if (gp) gp.addEventListener("click", () => guardarCotizacion(true));
    const p = $("#co-e-pdf"); if (p) p.addEventListener("click", () => pdfDe(original.id));
    const ec = $("#co-e-correo"); if (ec) ec.addEventListener("click", () => abrirEnvio(original.id));
    const wa = $("#co-e-wa"); if (wa) wa.addEventListener("click", () => compartirWhatsApp(original.id));
    const d = $("#co-e-dup"); if (d) d.addEventListener("click", () => duplicar(original.id));
    const xc = $("#co-e-cancelar"); if (xc) xc.addEventListener("click", () => abrirCancelar(original));
    const xr = $("#co-e-reactivar"); if (xr) xr.addEventListener("click", () => reactivar(original));
    $("#co-cuerpo").querySelectorAll(".co-link[data-abrir]").forEach(b => b.addEventListener("click", () => { if (cotizaciones.get(b.dataset.abrir)) abrirEditor(b.dataset.abrir); }));
    pintarIngresos();
  }
  // ---- Km: catálogo, ORS y mapa ----
  const geo = new WeakMap(); // ruta del editor → trazo [[lat, lng]] (solo en memoria)
  function puedeEditarRuta(i, original) {
    const r = editor.rutas[i];
    if (!original || original.estado === "borrador") return true;
    return !(r.agregadaMs && (original.rutas || []).some(x => x.agregadaMs === r.agregadaMs && x.origen === r.origen && x.destino === r.destino));
  }
  function hint(i, t) { const h = $(`[data-hint="${i}"]`); if (h) h.textContent = t; }
  // Catálogo y ORS no coinciden: muestra los dos y un botón para usar el de ORS.
  function hintComparar(i, r, kmCat) {
    const h = $(`[data-hint="${i}"]`); if (!h) return;
    h.innerHTML = `Catálogo ${miles(kmCat)} km · ORS ${miles(r.kmOrs)} km <button type="button" class="co-link" style="font-size:12px;">usar ${miles(r.kmOrs)}</button>`;
    h.querySelector("button").addEventListener("click", () => { r.km = r.kmOrs; pintarFila(i); hint(i, `${miles(r.kmOrs)} km por ORS (camión)`); });
  }
  // Llena el importe con la sugerida si está vacío o si lo había puesto la sugerida.
  function autoImporte(r) {
    if (num(r.importe) != null && !r.importeAuto) return;
    const sug = sugeridaRuta(r);
    if (sug == null) return;
    r.importe = sug; r.importeAuto = true;
  }
  function pintarFila(i) {
    const r = editor.rutas[i], tr = $(`tr[data-i="${i}"]`);
    if (!tr) return;
    const km = tr.querySelector('[data-r="km"]'); if (km && !km.disabled) km.value = r.km == null ? "" : r.km;
    const imp = tr.querySelector('[data-r="importe"]');
    if (imp && !imp.disabled) { autoImporte(r); imp.value = r.importe == null ? "" : r.importe; }
    const b = tr.querySelector("[data-mapa]"); if (b) b.style.display = r.origenCoord && r.destinoCoord ? "" : "none";
    pintarIngresos();
  }
  // Si la ruta (mismo origen y destino) ya está en el catálogo: sus km, puntos y vías.
  function desdeCatalogo(r, i) {
    const cat = rutaDelCatalogo(r.origen, r.destino);
    if (!cat) return false;
    if (cat.km && !num(r.km)) r.km = cat.km;
    if (cat.origenCoord && !r.origenCoord) r.origenCoord = cat.origenCoord;
    if (cat.destinoCoord && !r.destinoCoord) r.destinoCoord = cat.destinoCoord;
    if (cat.vias && !r.vias) r.vias = cat.vias;
    pintarFila(i);
    hint(i, `del catálogo${(cat.vias || []).length ? " · vía " + cat.vias.map(v => v.label.split(",")[0]).join(", ") : ""}`);
    return true;
  }
  async function calcularRuta(r, i) {
    if (!ajustes.orsKey || !r.origenCoord || !r.destinoCoord) return null;
    hint(i, "Calculando ruta de camión…");
    try {
      const res = await orsRuta([r.origenCoord, ...(r.vias || []), r.destinoCoord], ajustes.orsKey);
      geo.set(r, res.linea);
      r.kmOrs = res.km;
      const cat = rutaDelCatalogo(r.origen, r.destino);
      if (cat && cat.km && !(r.vias || []).length) {
        r.km = cat.km;
        if (cat.km !== res.km) hintComparar(i, r, cat.km); else hint(i, "del catálogo · igual a ORS");
      } else {
        r.km = res.km;
        hint(i, `${cat ? "Con vías" : "Ruta nueva"} · ${miles(res.km)} km por ORS (camión)`);
      }
      pintarFila(i);
      return res;
    } catch (x) { hint(i, x.message || "No se pudo calcular la ruta."); return null; }
  }
  // Lista de sugerencias de ORS debajo de un campo (sin redibujar la pantalla).
  // Lugares del catálogo de rutas (2026-11-27): se sugieren siempre arriba y
  // sirven aunque el servicio de ciudades (ORS) no responda.
  function lugaresCatalogo() {
    const m = new Map();
    rutas.forEach(r => [[r.origen, r.origenCoord], [r.destino, r.destinoCoord]].forEach(([label, co]) => {
      if (!label) return;
      const k = normTxt(label), prev = m.get(k);
      if (!prev || (!prev.lng && co)) m.set(k, { label, lng: co ? co.lng : null, lat: co ? co.lat : null, catalogo: true });
    }));
    return [...m.values()];
  }
  function autocompletar(inp, alElegir) {
    let lista = null, timer = null, ops = [], sel = -1, aviso = "", silencio = false;
    const cerrar = () => { if (lista) { lista.remove(); lista = null; } sel = -1; };
    // La lista flota sobre la página (position:fixed en <body>): la tabla de rutas tiene su
    // propio desplazamiento y la recortaba.
    const ubicar = () => {
      if (!lista) return;
      const b = inp.getBoundingClientRect();
      lista.style.left = b.left + "px"; lista.style.width = Math.max(b.width, 260) + "px";
      const abajo = window.innerHeight - b.bottom;
      if (abajo < 200 && b.top > abajo) { lista.style.top = ""; lista.style.bottom = (window.innerHeight - b.top) + "px"; }
      else { lista.style.bottom = ""; lista.style.top = b.bottom + "px"; }
    };
    window.addEventListener("scroll", ubicar, true);
    window.addEventListener("resize", ubicar);
    const pintar = () => {
      if (!ops.length && !aviso) return cerrar();
      if (!lista) { lista = document.createElement("div"); lista.className = "co-ac-lista"; document.body.appendChild(lista); }
      ubicar();
      lista.innerHTML = (aviso ? `<div style="cursor:default;background:#FFF6E0;color:#6b4a06;font-size:12px;">${esc(aviso)}</div>` : "") +
        ops.map((o, k) => `<div data-k="${k}" class="${k === sel ? "activo" : ""}">${o.manual ? `✏️ Usar “${esc(o.label)}” tal cual <small class="nota">(km a mano)</small>` : esc(o.label)}${o.catalogo ? ` <small class="nota">· catálogo</small>` : ""}</div>`).join("");
      lista.querySelectorAll("[data-k]").forEach(d => d.addEventListener("mousedown", (ev) => { ev.preventDefault(); elegir(Number(d.dataset.k)); }));
    };
    const elegir = (k) => {
      const o = ops[k]; if (!o) return;
      inp.value = o.label; cerrar();
      if (o.lng != null && o.lat != null) { alElegir(o); return; }
      // Sin coordenadas (catálogo viejo o escrito a mano): se trata como texto escrito.
      silencio = true; inp.dispatchEvent(new Event("input", { bubbles: true })); silencio = false;
    };
    inp.addEventListener("input", () => {
      if (silencio) return;
      clearTimeout(timer);
      const t = inp.value.trim(), q = normTxt(t);
      if (t.length < 2) { ops = []; aviso = ""; return cerrar(); }
      const delCat = lugaresCatalogo().filter(l => normTxt(l.label).includes(q)).slice(0, 5);
      ops = delCat; aviso = ""; sel = -1;
      if (document.activeElement === inp) pintar();
      if (t.length < 3 || !ajustes.orsKey) return;
      timer = setTimeout(async () => {
        try {
          const deOrs = (await orsBuscar(t, ajustes.orsKey)).filter(o => !delCat.some(c => normTxt(c.label) === normTxt(o.label)));
          ops = [...delCat, ...deOrs]; aviso = "";
        } catch (x) {
          aviso = `Servicio de ciudades no disponible (${x.message === "Failed to fetch" ? "sin conexión" : x.message}). Elige del catálogo o usa el texto tal cual y escribe los km.`;
          ops = [...delCat, { label: t, manual: true }];
        }
        sel = -1; if (document.activeElement === inp) pintar();
      }, 350);
    });
    inp.addEventListener("keydown", (ev) => {
      if (!lista) return;
      if (ev.key === "ArrowDown") { sel = Math.min(sel + 1, ops.length - 1); pintar(); ev.preventDefault(); }
      else if (ev.key === "ArrowUp") { sel = Math.max(sel - 1, 0); pintar(); ev.preventDefault(); }
      else if (ev.key === "Enter" && sel >= 0) { elegir(sel); ev.preventDefault(); }
      else if (ev.key === "Escape") cerrar();
    });
    inp.addEventListener("blur", () => setTimeout(cerrar, 150));
  }
  // Mapa de la ruta: trazo, puntos vía y "Guardar en catálogo".
  async function abrirMapa(i, soloVer) {
    const r = editor.rutas[i];
    if (!r || !r.origenCoord || !r.destinoCoord) return;
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    ov.innerHTML = `<div class="modal-tarjeta" style="max-width:760px;width:100%;max-height:92vh;overflow:auto;">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;"><h2 style="margin:0;font-size:16px;" id="mp-titulo"></h2><button type="button" class="secundario co-mini" data-cerrar>✕</button></div>
      <div class="co-mapa" id="mp-mapa" style="margin-top:10px;"><p class="nota" style="padding:12px;">Cargando mapa…</p></div>
      <div id="mp-vias" style="margin-top:8px;"></div>
      ${soloVer || !ajustes.orsKey ? "" : `<div class="co-ac" style="margin-top:8px;"><input type="text" id="mp-via" placeholder="Agregar punto vía (ciudad intermedia)…" autocomplete="off"></div>`}
      <div class="error" id="mp-err"></div>
      <div class="modal-acciones">${soloVer ? "" : `<button type="button" id="mp-catalogo">Guardar en catálogo</button>`}<button type="button" class="secundario" data-cerrar>Cerrar</button></div></div>`;
    document.body.appendChild(ov);
    let mapa = null;
    const cerrar = () => { if (mapa) mapa.remove(); ov.remove(); renderEditor(); };
    ov.querySelectorAll("[data-cerrar]").forEach(b => b.addEventListener("click", cerrar));
    const errM = (t) => { ov.querySelector("#mp-err").textContent = t || ""; };
    const titulo = () => { ov.querySelector("#mp-titulo").textContent = `${r.origen} → ${r.destino} · ${miles(r.km)} km`; };
    const pintarVias = () => {
      ov.querySelector("#mp-vias").innerHTML = (r.vias || []).length ? `<small class="nota">Pasa por:</small> ${r.vias.map((v, k) => `<span class="co-via">${esc(v.label)}${soloVer ? "" : ` <button type="button" class="co-link" data-qv="${k}" style="text-decoration:none;color:#A32D2D;">✕</button>`}</span>`).join("")}` : "";
      ov.querySelectorAll("[data-qv]").forEach(b => b.addEventListener("click", async () => { r.vias.splice(Number(b.dataset.qv), 1); await recalcular(); }));
    };
    const dibujar = () => {
      const L = window.L, linea = geo.get(r);
      if (!L || !linea) return;
      if (mapa) mapa.remove();
      ov.querySelector("#mp-mapa").innerHTML = "";
      mapa = L.map(ov.querySelector("#mp-mapa"));
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 18 }).addTo(mapa);
      const trazo = L.polyline(linea, { color: "#2C1E0F", weight: 4 }).addTo(mapa);
      const punto = (p, txt, color) => L.circleMarker([p.lat, p.lng], { radius: 7, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }).addTo(mapa).bindTooltip(txt);
      punto(r.origenCoord, r.origen, "#3B7A1E"); punto(r.destinoCoord, r.destino, "#A32D2D");
      (r.vias || []).forEach(v => punto(v, v.label, "#D99A1E"));
      mapa.fitBounds(trazo.getBounds(), { padding: [24, 24] });
    };
    const recalcular = async () => {
      errM();
      const res = await calcularRuta(r, i);
      if (!res) { errM("No se pudo calcular la ruta."); return; }
      titulo(); pintarVias(); dibujar();
    };
    titulo(); pintarVias();
    try {
      cargarCss(URL_LEAFLET_CSS);
      await cargarScript(URL_LEAFLET_JS, "L");
      if (!geo.get(r)) { if (!ajustes.orsKey) { errM("Falta la clave de ORS en Ajustes para dibujar la ruta."); return; } await calcularRuta(r, i); titulo(); }
      dibujar();
    } catch (x) { errM("No se pudo cargar el mapa: " + x.message); }
    const via = ov.querySelector("#mp-via");
    if (via) autocompletar(via, async (op) => { r.vias = [...(r.vias || []), { label: op.label, lng: op.lng, lat: op.lat }]; via.value = ""; await recalcular(); });
    const bc = ov.querySelector("#mp-catalogo");
    if (bc) bc.addEventListener("click", async () => {
      errM();
      const datos = { origen: r.origen, destino: r.destino, km: num(r.km), kmOrs: r.kmOrs || null, origenCoord: r.origenCoord, destinoCoord: r.destinoCoord, vias: r.vias || [], fuente: "ORS", actualizadoMs: Date.now() };
      try {
        const cat = rutaDelCatalogo(r.origen, r.destino);
        if (cat) await updateDoc(doc(db, COL_RUT, cat.id), datos);
        else { const ref = doc(collection(db, COL_RUT)); await setDoc(ref, { ...datos, clave: "", creadoMs: Date.now(), creadoPor: { uid, nombre: yo.nombre } }); rutas.set(ref.id, { id: ref.id, ...datos }); }
        bc.textContent = "Guardada en catálogo ✓"; bc.disabled = true;
      } catch (x) { errM("No se pudo guardar: " + x.message); }
    });
  }

  function leerFormulario() {
    // Los campos de condiciones y cruce se guardan en "editor" mientras se escriben.
    (editor.condiciones || []).forEach((c, k) => { const i = $(`[data-cond-txt="${k}"]`); if (i) c.texto = i.value; });
  }
  function pintarIngresos() {
    editor.rutas.forEach((r, i) => {
      const td = $(`[data-ing="${i}"]`); if (!td) return;
      const sv = servicioDe(r, editor);
      const v = ingresoKm(r, editor.moneda, editor.tipoCambio, sv);
      td.innerHTML = celdaIng(v, sv, r.km);
      const tr = $(`tr[data-i="${i}"]`); if (tr) tr.className = `co-fila ${semaforo(v, sv, r.km).replace("co-s-", "co-f-")}`;
      const sg = $(`[data-sug="${i}"]`);
      if (sg) {
        const sug = sugeridaRuta(r);
        if (sug == null) sg.innerHTML = "";
        else if (r.importeAuto || num(r.importe) === sug) sg.textContent = "sugerida (umbral verde)";
        else {
          sg.innerHTML = `sugerida ${dinero(sug, editor.moneda)} <button type="button" class="co-link" style="font-size:12px;">usar</button>`;
          sg.querySelector("button").addEventListener("click", () => { r.importe = sug; r.importeAuto = true; const inp = $(`tr[data-i="${i}"] [data-r="importe"]`); if (inp) inp.value = sug; pintarIngresos(); });
        }
      }
      const t = $(`[data-tipo="${i}"]`); if (t) t.textContent = tipoRutaTxt(num(r.km));
    });
  }

  async function guardarCotizacion(conPdf) {
    leerFormulario();
    const e = editor, err = $("#co-e-err");
    err.textContent = "";
    const cli = clientes.get(e.clienteId);
    if (!cli) { err.textContent = "Elige el cliente."; return; }
    const rs = e.rutas.filter(r => String(r.origen).trim() || String(r.destino).trim() || num(r.importe) != null);
    if (!rs.length) { err.textContent = "Agrega al menos una ruta."; return; }
    for (const r of rs) {
      if (!String(r.origen).trim() || !String(r.destino).trim()) { err.textContent = "Cada ruta necesita origen y destino."; return; }
      if (!num(r.km) || num(r.km) <= 0) { err.textContent = `Faltan los km de ${r.origen} → ${r.destino}.`; return; }
      if (num(r.importe) == null || num(r.importe) <= 0) { err.textContent = `Falta el importe de ${r.origen} → ${r.destino}.`; return; }
    }
    const cruce = cruceDelEditor(e);
    if (e.tiposPorRuta) {
      const sinMonto = rs.map(r => aduanaCruceDe(r, e)).find(c => c && !(c.monto > 0));
      if (sinMonto) { err.textContent = `Falta el monto del cruce de ${sinMonto.nombre} en ${e.moneda} (Configuración → Comercial).`; return; }
    }
    if (cruce && cruce.incluye && !(cruce.monto > 0)) { err.textContent = `Falta el monto del cruce de ${cruce.aduanaNombre} en ${e.moneda} (Configuración → Comercial).`; return; }
    if (e.moneda === "USD" && !(num(e.tipoCambio) > 0)) { err.textContent = "Escribe el tipo de cambio."; return; }
    const ahora = Date.now();
    const limpias = rs.map(r => ({
      origen: String(r.origen).trim(), destino: String(r.destino).trim(), km: num(r.km), importe: num(r.importe),
      agregadaMs: r.agregadaMs || ahora,
      origenCoord: r.origenCoord || null, destinoCoord: r.destinoCoord || null, vias: r.vias || [], kmOrs: r.kmOrs || null,
      ...(r.cruce ? { cruce: r.cruce } : {}), // solo rutas ya enviadas de la versión 14
      ...(e.tiposPorRuta ? { tipoCarga: cargaDe(r, e), tipoServicio: servicioDe(r, e), aduanaCruce: aduanaCruceDe(r, e) } : {}),
    }));
    const incluyeCruce = incluyeCruceCot(cotDelEditor(e));
    // Por ruta: en la cotización, la carga/servicio de la primera ruta y la lista de todos.
    const tipos = e.tiposPorRuta ? {
      tiposPorRuta: true, tipoCarga: limpias[0].tipoCarga, tipoServicio: limpias[0].tipoServicio,
      cargas: ORDEN_CARGA.filter(x => limpias.some(r => r.tipoCarga === x)),
      servicios: ORDEN_SERV.filter(x => limpias.some(r => r.tipoServicio === x)),
    } : { tipoCarga: e.tipoCarga, tipoServicio: e.tipoServicio };
    const sinImporte = (e.condiciones || []).filter(c => demoraAplica(c, incluyeCruce)).find(c => c.on && c.monedaMonto && !(num(c.monto) >= 0));
    if (sinImporte) { err.textContent = `Escribe el importe de: ${sinImporte.tipo === "demora" ? String(sinImporte.texto).split(":")[0] : "movimiento local"}.`; return; }
    const condicionesSel = (e.condiciones || []).filter(c => demoraAplica(c, incluyeCruce))
      .map(c => ({ texto: String(c.texto || "").trim(), tipo: c.tipo, on: !!c.on, ...(c.id ? { id: c.id } : {}),
        ...(c.monedaMonto && num(c.monto) != null ? { monto: num(c.monto), monedaMonto: c.monedaMonto, montoManual: !!c.montoManual } : {}) })).filter(c => c.texto);
    const botones = $("#co-cuerpo").querySelectorAll(".co-acciones button");
    botones.forEach(b => b.disabled = true);
    try {
      let guardada;
      if (e._id) {
        const antes = cotizaciones.get(e._id);
        let cambios = { rutas: limpias, estado: e.estado, contacto: e.contacto || null, actualizadoMs: ahora, actualizadoPor: { uid, nombre: yo.nombre },
          ...(e.tiposPorRuta ? { cargas: tipos.cargas, servicios: tipos.servicios } : {}) };
        if (antes && antes.estado === "borrador") {
          // Borrador: se reescribe todo; las rutas cuentan desde la emisión (no salen como "agregadas").
          cambios = {
            ...cambios, clienteId: cli.id, clienteNombre: cli.nombre, clienteRfc: cli.rfc || null,
            ...tipos, moneda: e.moneda, tipoCambio: e.moneda === "USD" ? num(e.tipoCambio) : 1,
            vigenciaDias: Number(e.vigenciaDias), vencimientoMs: venceEn(antes.emisionMs, e.vigenciaDias),
            rutas: limpias.map(r => ({ ...r, agregadaMs: antes.emisionMs })),
            condicionesSel, notas: null, cruce,
          };
        }
        await updateDoc(doc(db, COL_COT, e._id), cambios);
        guardada = { ...cotizaciones.get(e._id), ...cambios };
      } else {
        const d = new Date(ahora), anio = String(d.getFullYear()).slice(-2);
        const datos = {
          estado: "borrador", clienteId: cli.id, clienteNombre: cli.nombre, clienteRfc: cli.rfc || null, contacto: e.contacto || null,
          ...tipos, moneda: e.moneda, tipoCambio: e.moneda === "USD" ? num(e.tipoCambio) : 1,
          vigenciaDias: Number(e.vigenciaDias), emisionMs: ahora, vencimientoMs: venceEn(ahora, e.vigenciaDias),
          rutas: limpias, condicionesSel, cruce,
          creadoPorUid: uid, creadoPor: { uid, nombre: yo.nombre, puesto: yo.puesto, correo: yo.correo }, creadoMs: ahora, anio,
        };
        // Folio: consecutivo único para todos, en transacción.
        guardada = await runTransaction(db, async (tx) => {
          const refC = doc(db, COL_CONT, `cotizaciones_${anio}`);
          const sc = await tx.get(refC);
          const consecutivo = (sc.exists() ? (sc.data().ultimo || 0) : 0) + 1;
          const folio = folioDe(consecutivo, anio);
          tx.set(refC, { ultimo: consecutivo, actualizadoMs: ahora });
          const completa = { ...datos, folio, consecutivo };
          tx.set(doc(db, COL_COT, folio), completa);
          return { ...completa, id: folio };
        });
      }
      // Rutas nuevas al catálogo.
      for (const r of limpias) {
        if (!rutaDelCatalogo(r.origen, r.destino)) {
          const nueva = { origen: r.origen, destino: r.destino, km: r.km, kmOrs: r.kmOrs || null, origenCoord: r.origenCoord || null, destinoCoord: r.destinoCoord || null, vias: r.vias || [], fuente: r.kmOrs ? "ORS" : "manual" };
          try { const ref = doc(collection(db, COL_RUT)); await setDoc(ref, { ...nueva, clave: "", creadoMs: ahora, creadoPor: { uid, nombre: yo.nombre } }); rutas.set(ref.id, { id: ref.id, ...nueva }); }
          catch (x) { /* el catálogo es ayuda; no detiene la cotización */ }
        }
      }
      avisar(`Cotización ${guardada.folio} guardada.`);
      editor = null; fichaId = cli.id; render();
      if (conPdf) await generarPdf(guardada, cli, ajustes, firmaDe(guardada.creadoPorUid));
    } catch (x) {
      err.textContent = "No se pudo guardar: " + x.message;
      botones.forEach(b => b.disabled = false);
    }
  }
  // ---- Envío por correo (función enviarCotizacionComercial) ----
  const fnEnviar = httpsCallable(getFunctions(undefined, "us-central1"), "enviarCotizacionComercial");
  function mensajeCorreo(c, saludo) {
    const f = { ...(c.creadoPor || {}), ...Object.fromEntries(Object.entries(firmaDe(c.creadoPorUid) || {}).filter(([, v]) => v)) };
    const n = (c.rutas || []).length;
    const origenes = [...new Set((c.rutas || []).map(r => String(r.origen).split(",")[0]))];
    return `${saludo ? saludo + ", buen día." : "Buen día."}\n\nPor medio del presente te comparto nuestra cotización ${c.folio} para el servicio de autotransporte de carga ${textoCargaServicio(c)}, con ${n} ruta${n === 1 ? "" : "s"}${origenes.length === 1 ? " desde " + origenes[0] : ""}.\n\n${c.vencimientoMs ? `La propuesta tiene vigencia hasta el ${fechaLarga(c.vencimientoMs)}.` : "La tarifa es válida para un solo servicio (único evento)."} Adjunto el documento con el detalle de tarifas y condiciones.\n\nQuedo a tus órdenes.\n\nUn saludo.\n\n${[f.nombre, f.puesto, "Autotransportes Alanis", f.telefono].filter(Boolean).join("\n")}`;
  }
  function abrirEnvio(id) {
    const c = cotizaciones.get(id), cli = c && clientes.get(c.clienteId);
    if (!c) return;
    const contactos = ((cli && cli.contactos) || []).filter(k => correoValido(k.correo));
    const elegidos = contactos.map((k, i) => ({ ...k, sel: i === 0, tipo: "para" }));
    const extras = [];
    const primerNombre = (t) => String(t || "").trim().split(/\s+/)[0].toLowerCase().replace(/^./, x => x.toUpperCase());
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    ov.innerHTML = `<div class="modal-tarjeta" style="max-width:640px;width:100%;max-height:92vh;overflow:auto;">
      <h2 style="margin:0 0 4px;">Enviar ${esc(c.folio)}</h2>
      <p class="nota" style="margin:0;">Sale de ${esc(yo.correo)} con el PDF adjunto. Al enviarla pasa a ENVIADA.</p>
      <div class="co-h3">Destinatarios</div>
      <div id="en-lista"></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px;">
        <input type="email" id="en-nuevo" placeholder="Agregar otro correo" style="flex:1;min-width:200px;">
        <button type="button" class="secundario co-mini" id="en-agregar">Agregar</button></div>
      <label style="display:flex;gap:6px;align-items:center;margin-top:6px;font-weight:400;font-size:12.5px;"><input type="checkbox" id="en-guardar" checked style="width:auto;"> Guardar los correos nuevos en los contactos de ${esc(c.clienteNombre)}</label>
      <label style="display:flex;gap:6px;align-items:center;margin-top:6px;font-weight:400;font-size:12.5px;"><input type="checkbox" id="en-yo" checked style="width:auto;"> Copia oculta para mí (${esc(yo.correo)})</label>
      <div class="co-campo" style="margin-top:12px;"><label>Asunto</label><input type="text" id="en-asunto" value="${esc(`Cotización ${c.folio} · Autotransportes Alanis`)}"></div>
      <div class="co-campo" style="margin-top:10px;"><label>Mensaje</label><textarea id="en-msg" rows="12"></textarea></div>
      <div class="error" id="en-err"></div>
      <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Cancelar</button><button type="button" id="en-ok">Enviar</button></div></div>`;
    document.body.appendChild(ov);
    const q = (s2) => ov.querySelector(s2);
    const err = (t) => { q("#en-err").textContent = t || ""; };
    const todos = () => [...elegidos, ...extras];
    const primero = () => todos().find(k => k.sel && k.tipo === "para");
    let msgTocado = false;
    const pintarMsg = () => { if (!msgTocado) q("#en-msg").value = mensajeCorreo(c, primero() ? primerNombre(primero().nombre) : ""); };
    const pintar = () => {
      q("#en-lista").innerHTML = todos().length ? todos().map((k, i) => `<div style="display:flex;gap:8px;align-items:center;padding:5px 0;font-size:13px;">
          <input type="checkbox" data-sel="${i}" style="width:auto;"${k.sel ? " checked" : ""}>
          <span style="flex:1;">${esc(k.nombre || k.correo)}${k.puesto ? ` <small class="nota">· ${esc(k.puesto)}</small>` : ""}<br><small class="nota">${esc(k.correo)}${k.nuevo ? " · nuevo" : ""}</small></span>
          <span class="co-seg"><button type="button" class="${k.tipo === "para" ? "activo" : ""}" data-tipo="${i}" data-v="para">Para</button><button type="button" class="${k.tipo === "cc" ? "activo" : ""}" data-tipo="${i}" data-v="cc">CC</button></span></div>`).join("")
        : `<p class="nota">${esc(c.clienteNombre)} no tiene contactos con correo. Agrega uno abajo.</p>`;
      ov.querySelectorAll("[data-sel]").forEach(x => x.addEventListener("change", () => { todos()[Number(x.dataset.sel)].sel = x.checked; pintarMsg(); }));
      ov.querySelectorAll("[data-tipo]").forEach(x => x.addEventListener("click", () => { todos()[Number(x.dataset.tipo)].tipo = x.dataset.v; pintar(); pintarMsg(); }));
    };
    pintar(); pintarMsg();
    q("#en-msg").addEventListener("input", () => { msgTocado = true; });
    q("#en-agregar").addEventListener("click", () => {
      const v = q("#en-nuevo").value.trim().toLowerCase();
      if (!correoValido(v)) { err("Ese correo no es válido."); return; }
      if (todos().some(k => String(k.correo).toLowerCase() === v)) { err("Ese correo ya está en la lista."); return; }
      err(); extras.push({ nombre: "", correo: v, sel: true, tipo: primero() ? "cc" : "para", nuevo: true });
      q("#en-nuevo").value = ""; pintar(); pintarMsg();
    });
    q("#en-nuevo").addEventListener("keydown", (e2) => { if (e2.key === "Enter") { e2.preventDefault(); q("#en-agregar").click(); } });
    ov.querySelector("[data-cerrar]").addEventListener("click", () => ov.remove());
    q("#en-ok").addEventListener("click", async () => {
      const sel = todos().filter(k => k.sel);
      const para = sel.filter(k => k.tipo === "para"), cc = sel.filter(k => k.tipo === "cc");
      if (!para.length) { err("Elige al menos un destinatario en Para."); return; }
      const asunto = q("#en-asunto").value.trim(), mensaje = q("#en-msg").value.trim();
      if (!asunto || !mensaje) { err("Escribe el asunto y el mensaje."); return; }
      err();
      const b = q("#en-ok"); b.disabled = true; b.textContent = "Enviando…";
      try {
        const archivo = await generarPdf(c, cli, ajustes, firmaDe(c.creadoPorUid), { descargar: false });
        const dir = (k) => ({ email: k.correo, nombre: k.nombre || "" });
        const r = await fnEnviar({ folio: c.folio, para: para.map(dir), cc: cc.map(dir), copiaParaMi: q("#en-yo").checked, asunto, mensaje, pdfBase64: archivo.base64 });
        const nuevos = extras.filter(k => k.sel);
        if (q("#en-guardar").checked && nuevos.length && cli) {
          try { await updateDoc(doc(db, COL_CLI, cli.id), { contactos: [...(cli.contactos || []), ...nuevos.map(k => ({ nombre: "", puesto: "", telefono: "", correo: k.correo }))], actualizadoMs: Date.now() }); } catch (x) { /* el envío ya salió */ }
        }
        ov.remove();
        avisar(`${c.folio} enviada a ${para.map(k => k.correo).join(", ")}${r.data && r.data.remitente && r.data.remitente !== yo.correo ? ` (salió de ${r.data.remitente}, con respuesta a tu correo)` : ""}.`);
      } catch (x) {
        b.disabled = false; b.textContent = "Enviar";
        err("No se pudo enviar: " + (x.message || x));
      }
    });
  }
  // ---- WhatsApp (celular): menú de compartir con el PDF ----
  async function compartirWhatsApp(id) {
    const c = cotizaciones.get(id), cli = c && clientes.get(c.clienteId);
    if (!c) return;
    error();
    try {
      const archivo = await generarPdf(c, cli, ajustes, firmaDe(c.creadoPorUid), { descargar: false });
      const file = new File([archivo.blob], archivo.nombre, { type: "application/pdf" });
      const texto = `Buen día. Te comparto la cotización ${c.folio} de Autotransportes Alanis, ${c.vencimientoMs ? `vigente hasta el ${fechaLarga(c.vencimientoMs)}` : "válida para un solo servicio (único evento)"}.`;
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: c.folio, text: texto });
      } else {
        // Sin compartir archivos: se descarga el PDF y se abre WhatsApp con el texto.
        const a = document.createElement("a"); a.href = URL.createObjectURL(archivo.blob); a.download = archivo.nombre; a.click();
        window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank");
      }
      const cambios = { envios: arrayUnion({ ms: Date.now(), canal: "whatsapp", para: [], cc: [], por: { uid, nombre: yo.nombre } }), actualizadoMs: Date.now() };
      if (c.estado === "borrador") cambios.estado = "enviada";
      await updateDoc(doc(db, COL_COT, c.id), cambios);
      editor = null; fichaId = c.clienteId; render();
      avisar(`${c.folio} compartida por WhatsApp.`);
    } catch (x) {
      if (x && x.name === "AbortError") return; // canceló el menú de compartir
      error("No se pudo compartir: " + (x.message || x));
    }
  }

  async function pdfDe(id) {
    const c = cotizaciones.get(id);
    if (!c) return;
    try { await generarPdf(c, clientes.get(c.clienteId), ajustes, firmaDe(c.creadoPorUid)); }
    catch (x) { error("No se pudo generar el PDF: " + x.message); }
  }

  // ============================================================================
  // Rutas
  // ============================================================================
  let fr = "";
  function renderRutas() {
    const q = normTxt(fr);
    const lista = [...rutas.values()].filter(r => !q || normTxt(`${r.clave} ${r.origen} ${r.destino}`).includes(q))
      .sort((a, b) => (a.origen || "").localeCompare(b.origen || "", "es") || (a.destino || "").localeCompare(b.destino || "", "es"));
    $("#co-cuerpo").innerHTML = `
      <div class="co-filtros"><input type="text" id="co-r-q" placeholder="Buscar ruta" value="${esc(fr)}">
        <button type="button" class="secundario" id="co-r-nueva" style="margin-left:auto;">+ Ruta</button></div>
      ${lista.length ? `<div class="tabla-wrap"><table class="tabla co-tabla">
        <thead><tr><th>Clave</th><th>Origen</th><th>Destino</th><th class="n">Km</th><th></th></tr></thead>
        <tbody>${lista.map(r => `<tr><td>${esc(r.clave || "—")}</td><td>${esc(r.origen)}</td><td>${esc(r.destino)}</td><td class="n">${miles(r.km)}</td>
          <td style="white-space:nowrap;"><button type="button" class="co-link" data-ed="${esc(r.id)}">Editar</button>${esAdmin ? ` · <button type="button" class="co-link" data-del="${esc(r.id)}">Borrar</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="nota" style="text-align:center;padding:18px;">${rutas.size ? "No hay rutas con esta búsqueda." : "Todavía no hay rutas. Se agregan solas al guardar cotizaciones, o con “+ Ruta”."}</p>`}
      <p class="nota">Al cotizar, si escribes un origen y destino que ya están aquí, se llenan los km solos.</p>`;
    const qi = $("#co-r-q");
    qi.addEventListener("input", () => { fr = qi.value; const p = qi.selectionStart; renderRutas(); const n = $("#co-r-q"); n.focus(); n.setSelectionRange(p, p); });
    $("#co-r-nueva").addEventListener("click", () => editarRuta(null));
    $("#co-cuerpo").querySelectorAll("[data-ed]").forEach(b => b.addEventListener("click", () => editarRuta(b.dataset.ed)));
    $("#co-cuerpo").querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
      const r = rutas.get(b.dataset.del);
      if (r && confirm(`¿Borrar la ruta ${r.origen} → ${r.destino}?`)) { try { await deleteDoc(doc(db, COL_RUT, r.id)); } catch (x) { error(x.message); } }
    }));
  }
  function editarRuta(id) {
    const r = id ? rutas.get(id) : { clave: "", origen: "", destino: "", km: "" };
    const ov = document.createElement("div");
    ov.className = "modal-overlay";
    ov.innerHTML = `<div class="modal-tarjeta" style="max-width:520px;width:100%;">
      <h2 style="margin:0 0 12px;">${id ? "Editar ruta" : "Nueva ruta"}</h2>
      <div class="co-grid">
        <div><label>Origen</label><input type="text" id="ru-o" value="${esc(r.origen)}" placeholder="Ciudad, estado"></div>
        <div><label>Destino</label><input type="text" id="ru-d" value="${esc(r.destino)}" placeholder="Ciudad, estado"></div>
        <div><label>Km</label><input type="number" min="1" id="ru-km" value="${esc(r.km)}"></div>
        <div><label>Clave (opcional)</label><input type="text" id="ru-cl" value="${esc(r.clave || "")}" placeholder="NLDTAMCDFNL" style="text-transform:uppercase;"></div>
      </div>
      <div class="error" id="ru-err"></div>
      <div class="modal-acciones"><button type="button" class="secundario" data-cerrar>Cancelar</button><button type="button" id="ru-ok">Guardar</button></div></div>`;
    document.body.appendChild(ov);
    ov.querySelector("[data-cerrar]").addEventListener("click", () => ov.remove());
    ov.querySelector("#ru-ok").addEventListener("click", async () => {
      const o = ov.querySelector("#ru-o").value.trim(), d = ov.querySelector("#ru-d").value.trim(), km = num(ov.querySelector("#ru-km").value);
      const errE = ov.querySelector("#ru-err");
      if (!o || !d || !km) { errE.textContent = "Escribe origen, destino y km."; return; }
      const otra = rutaDelCatalogo(o, d);
      if (otra && otra.id !== id) { errE.textContent = "Esa ruta ya está en el catálogo."; return; }
      const datos = { origen: o, destino: d, km, clave: ov.querySelector("#ru-cl").value.trim().toUpperCase(), actualizadoMs: Date.now() };
      try {
        if (id) await updateDoc(doc(db, COL_RUT, id), datos);
        else await setDoc(doc(collection(db, COL_RUT)), { ...datos, creadoMs: Date.now(), creadoPor: { uid, nombre: yo.nombre } });
        ov.remove();
      } catch (x) { errE.textContent = x.message; }
    });
  }

}

// ---- Ajustes de Comercial (los dibuja Configuración → 2 · Utilidades) --------------
// caja: donde se dibuja el formulario; resumen: el texto de una línea del acordeón.
export function iniciarAjustesComercial(caja, resumen) {
  inyectarEstilos();
  let ajustes = { ...AJUSTES_BASE };
  const pintarResumen = () => {
    if (!resumen) return;
    const impo = umbralDe(ajustes, "importacion", 999);
    resumen.textContent = `Impo RL ${impo.verde}/${impo.ambar} · TC ${ajustes.tipoCambio} · vigencia ${textoVigencia(ajustes.vigenciaDias)} · ORS ${ajustes.orsKey ? "conectado" : "sin clave"}`;
  };
  const pintar = () => {
    caja.innerHTML = `
      <p class="nota">Reglas de Comercial: umbrales del semáforo e importe sugerido, tipo de cambio, vigencia por omisión, clave de OpenRouteService (km por camión y mapa), catálogo de condiciones, cruce por aduana y demoras.</p>
      <div id="caj-error" class="error"></div>
      <p id="caj-exito" class="nota oculto" style="color:#1c7a41;"></p>
      <div class="co-grid" style="max-width:760px;">
        <div style="grid-column:1/-1;"><label>Umbrales de ingreso por km (MXN). Verde = importe sugerido; abajo del ámbar = rojo.</label>
          <div class="tabla-wrap"><table class="tabla co-tabla" style="max-width:640px;">
            <thead><tr><th>Servicio</th><th class="n">RC verde</th><th class="n">RC ámbar</th><th class="n">RL verde</th><th class="n">RL ámbar</th></tr></thead>
            <tbody>${Object.entries(SERV_UMBRAL).map(([sv, k]) => `<tr><td>${esc(SERVICIOS[sv])}</td>${["rc_verde", "rc_ambar", "rl_verde", "rl_ambar"].map(c => `<td class="n"><input type="number" step="0.01" min="0" data-umbral="${k}_${c}" value="${esc(umbralDe(ajustes, sv, c.startsWith("rc") ? 1 : 999)[c.endsWith("verde") ? "verde" : "ambar"])}" style="width:90px;"></td>`).join("")}</tr>`).join("")}</tbody>
          </table></div><small class="nota">RC = 350 km o menos · RL = 351 km o más.</small></div>
        <div style="grid-column:1/-1;"><label>Meta del circuito completo (ingreso por km de la vuelta: impo + vacío + expo)</label>
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;"><span class="nota">Verde</span><input type="number" step="0.01" min="0" data-umbral="circ_verde" value="${esc(metaCircuito(ajustes).verde)}" style="width:90px;">
            <span class="nota">Ámbar</span><input type="number" step="0.01" min="0" data-umbral="circ_ambar" value="${esc(metaCircuito(ajustes).ambar)}" style="width:90px;"></div></div>
        <div><label>Tipo de cambio sugerido</label><input type="number" step="0.01" id="caj-tc" value="${esc(ajustes.tipoCambio)}"></div>
        <div><label>Vigencia por omisión</label><select id="caj-vig">${opcionesVigencia(ajustes.vigenciaDias).map(d => `<option value="${d}"${d === Number(ajustes.vigenciaDias) ? " selected" : ""}>${textoVigencia(d)}</option>`).join("")}</select></div>
        <div style="grid-column:1/-1;"><label>Clave de OpenRouteService</label><input type="text" id="caj-ors" value="${esc(ajustes.orsKey || "")}" placeholder="Pega aquí la clave de openrouteservice.org" autocomplete="off"></div>
      </div>
      <p class="nota">La clave de ORS la ven quienes tienen Comercial (la usa su navegador). Plan gratis: 2,000 rutas y 1,000 búsquedas al día.</p>
      <div class="co-h3">Condiciones (catálogo)</div>
      <p class="nota" style="margin-top:0;">En cada cotización nueva salen todas marcadas, en este orden; quien cotiza desmarca las que no aplican. Las cotizaciones ya hechas no cambian. Escribe [moneda] donde deba decir "pesos mexicanos (MXN)" o "dólares americanos (USD)" según la cotización, y [movimiento local] donde deba ir el costo del movimiento local (abajo).</p>
      <div id="caj-conds" style="max-width:760px;"></div>
      <button type="button" class="co-link" id="caj-cond-mas" style="font-size:13px;margin-top:6px;">+ Agregar condición</button>
      <div class="co-h3">Cruce</div>
      <div class="tabla-wrap"><table class="tabla co-tabla" style="max-width:560px;">
        <thead><tr><th>Concepto</th><th>Aduana</th><th class="n">Monto MXN</th><th class="n">Monto USD</th></tr></thead>
        <tbody>${crucesDe(ajustes).map(a => `<tr><td>Cruce</td><td><b>${esc(a.nombre)}</b></td><td class="n"><input type="number" min="0" step="0.01" data-cruce="${esc(a.id)}" data-mon="mxn" value="${esc(a.mxn)}" style="width:110px;"></td><td class="n"><input type="number" min="0" step="0.01" data-cruce="${esc(a.id)}" data-mon="usd" value="${esc(a.usd)}" style="width:110px;"></td></tr>`).join("")}</tbody>
      </table></div>
      <small class="nota">Solo en Importación y Exportación. En la cotización se elige "Incluye cruce" Sí/No y la aduana (NLD / COL); el monto sale en las condiciones, en la moneda de la cotización.</small>
      <div class="co-h3">Demoras</div>
      <div class="tabla-wrap"><table class="tabla co-tabla" style="max-width:720px;">
        <thead><tr><th>Lugar</th><th class="n">Tiempo libre (h)</th><th class="n">Cargo después</th><th>Por</th><th>Moneda</th></tr></thead>
        <tbody>${demorasDe(ajustes).map(d => `<tr data-dem="${esc(d.id)}"><td><b>${esc(d.lugar)}</b></td>
          <td class="n"><input type="number" min="0" step="1" data-d="libre" value="${esc(d.libre)}" style="width:80px;"></td>
          <td class="n"><input type="number" min="0" step="0.01" data-d="cargo" value="${esc(d.cargo)}" style="width:110px;"></td>
          <td><select data-d="por" style="width:auto;"><option value="hora"${d.por === "hora" ? " selected" : ""}>hora</option><option value="dia"${d.por !== "hora" ? " selected" : ""}>día</option></select></td>
          <td><select data-d="moneda" style="width:auto;"><option value="MXN"${d.moneda !== "USD" ? " selected" : ""}>MXN</option><option value="USD"${d.moneda === "USD" ? " selected" : ""}>USD</option></select></td></tr>`).join("")}</tbody>
      </table></div>
      <small class="nota">Cada lugar sale como condición (con interruptor) en la cotización, p. ej.: "${esc(textoDemora(demorasDe(ajustes).find(d => d.id === "patio")))}" Por día se cobra por día o fracción. Aduana solo sale cuando la cotización incluye cruce. Los borradores toman estos valores al abrirlos; las enviadas no cambian. En una cotización en USD, las que están en MXN se pasan a dólares con el tipo de cambio de la cotización; quien cotiza puede editar el importe.</small>
      <div class="co-h3">Movimiento local</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;"><label style="margin:0;">Costo mínimo</label>
        <input type="number" min="0" step="0.01" id="caj-ml-monto" value="${esc(movLocalDe(ajustes).monto)}" style="width:130px;">
        <select id="caj-ml-moneda" style="width:auto;"><option value="MXN"${movLocalDe(ajustes).moneda !== "USD" ? " selected" : ""}>MXN</option><option value="USD"${movLocalDe(ajustes).moneda === "USD" ? " selected" : ""}>USD</option></select></div>
      <small class="nota">Sale donde la condición del catálogo diga [movimiento local], p. ej.: "…Un movimiento local tiene el costo mínimo de [movimiento local]. Si el kilometraje…" → "${esc(montoTxt(num(movLocalDe(ajustes).monto), movLocalDe(ajustes).moneda))}". En una cotización de otra moneda se convierte con su tipo de cambio; quien cotiza puede editar el importe.</small>
      <div class="acciones-form" style="margin-top:14px;"><button type="button" id="caj-ok">Guardar</button></div>`;
    const q = (sel) => caja.querySelector(sel);
    const err = (t) => { q("#caj-error").textContent = t || ""; };
    // Catálogo de condiciones: editar, ordenar (↑ ↓), quitar y agregar.
    const conds = catalogoCondiciones(ajustes).map(c => ({ ...c }));
    const pintarConds = () => {
      q("#caj-conds").innerHTML = conds.map((c, k) => `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">
        <span class="nota" style="width:18px;text-align:right;">${k + 1}.</span>
        <input type="text" data-ct="${k}" value="${esc(c.texto)}" style="flex:1;min-width:0;" placeholder="Texto de la condición">
        <button type="button" class="secundario co-mini" data-cm="${k}" data-dir="-1" title="Subir"${k ? "" : " disabled"}>↑</button>
        <button type="button" class="secundario co-mini" data-cm="${k}" data-dir="1" title="Bajar"${k < conds.length - 1 ? "" : " disabled"}>↓</button>
        <button type="button" class="secundario co-mini" data-cx="${k}" title="Quitar">✕</button></div>`).join("") || `<p class="nota">Sin condiciones en el catálogo.</p>`;
      caja.querySelectorAll("[data-ct]").forEach(i => i.addEventListener("input", () => { conds[Number(i.dataset.ct)].texto = i.value; }));
      caja.querySelectorAll("[data-cm]").forEach(b => b.addEventListener("click", () => {
        const k = Number(b.dataset.cm), j = k + Number(b.dataset.dir); [conds[k], conds[j]] = [conds[j], conds[k]]; pintarConds();
      }));
      caja.querySelectorAll("[data-cx]").forEach(b => b.addEventListener("click", () => { conds.splice(Number(b.dataset.cx), 1); pintarConds(); }));
    };
    pintarConds();
    q("#caj-cond-mas").addEventListener("click", () => {
      conds.push({ id: "c" + Date.now().toString(36), texto: "" }); pintarConds();
      const ins = caja.querySelectorAll("[data-ct]"); ins[ins.length - 1].focus();
    });
    q("#caj-ok").addEventListener("click", async () => {
      const tc = num(q("#caj-tc").value), vig = num(q("#caj-vig").value);
      const umbrales = {};
      caja.querySelectorAll("[data-umbral]").forEach(i => { umbrales[i.dataset.umbral] = num(i.value) || 0; });
      for (const k of Object.values(SERV_UMBRAL)) for (const t of ["rc", "rl"]) {
        if (umbrales[`${k}_${t}_ambar`] > umbrales[`${k}_${t}_verde`]) { err("En cada servicio, el ámbar debe ser menor o igual que el verde."); return; }
      }
      if (umbrales.circ_ambar > umbrales.circ_verde) { err("En la meta del circuito, el ámbar debe ser menor o igual que el verde."); return; }
      if (!(tc > 0) || vig == null || vig < 0) { err("Revisa el tipo de cambio y la vigencia."); return; }
      const condicionesLista = conds.map(c => ({ id: c.id, texto: String(c.texto || "").trim() })).filter(c => c.texto);
      const cruces = crucesDe(ajustes).map(a => ({ id: a.id, nombre: a.nombre,
        mxn: num(q(`[data-cruce="${a.id}"][data-mon="mxn"]`).value), usd: num(q(`[data-cruce="${a.id}"][data-mon="usd"]`).value) }));
      if (cruces.some(a => !(a.mxn >= 0) || !(a.usd >= 0))) { err("Escribe el monto del cruce en MXN y USD de cada aduana."); return; }
      const demoras = [...caja.querySelectorAll("[data-dem]")].map(tr => {
        const v = (k) => tr.querySelector(`[data-d="${k}"]`).value;
        return { id: tr.dataset.dem, libre: num(v("libre")), cargo: num(v("cargo")), por: v("por"), moneda: v("moneda") };
      });
      if (demoras.some(d => !(d.libre >= 0) || !(d.cargo >= 0))) { err("Revisa el tiempo libre y el cargo de cada demora."); return; }
      const movimientoLocal = { monto: num(q("#caj-ml-monto").value), moneda: q("#caj-ml-moneda").value === "USD" ? "USD" : "MXN" };
      if (!(movimientoLocal.monto >= 0)) { err("Escribe el costo mínimo del movimiento local."); return; }
      err();
      try {
        await setDoc(doc(db, COL_CFG, "ajustes"), { umbrales, tipoCambio: tc, vigenciaDias: Math.round(vig), orsKey: q("#caj-ors").value.trim(),
          condiciones: ajustes.condiciones, // texto viejo: lo siguen usando las cotizaciones de antes del catálogo
          condicionesLista, cruces, demoras, movimientoLocal, actualizadoMs: Date.now() });
        const ok = q("#caj-exito"); ok.textContent = "Ajustes de Comercial guardados."; ok.classList.remove("oculto"); setTimeout(() => ok.classList.add("oculto"), 5000);
      } catch (x) { err("No se pudieron guardar: " + x.message); }
    });
  };
  let primera = true;
  const cancelar = onSnapshot(doc(db, COL_CFG, "ajustes"), (s) => {
    ajustes = { ...AJUSTES_BASE, ...(s.exists() ? s.data() : {}) };
    pintarResumen();
    if (primera) { primera = false; pintar(); } // no se redibuja mientras escribes
  }, (e) => { caja.innerHTML = `<p class="error">No se pudieron leer los ajustes de Comercial: ${esc(e.message)}</p>`; });
  const vigilar = setInterval(() => { if (!caja.isConnected) { clearInterval(vigilar); cancelar(); } }, 3000);
}