// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/public/js/atencionCliente.js
// ##########################################################################
// Utilidades › Atención al Cliente (2026-12-02, pedido de Ivan).
// Tres reportes del Adrematasa oficial que se pegan aquí (Ctrl+V):
//   1) DESPACHO (patio, Laredo TX, despachado): citas por fecha, sin cita,
//      citas vencidas, fecha máx. de salida vencida, temperatura de entrada
//      fuera de lo programado y horas en patio.
//   2) TRÁNSITO: ETA con los km y la posición que ya trae Adrematasa
//      (km ÷ 55 km/h + 1 h de descanso cada 5 h) contra la cita. En reparto
//      (destino con guion, ej. MTY-CUL-GDL) la parada actual se deduce por la
//      posición GPS y se puede corregir con un clic (se guarda para todos).
//   3) EN CLIENTE (arribo / esperando descarga): horas en cliente, estadía
//      cobrable después de 48 h libres, llegada después de la cita.
//   + Resumen por cliente con mensaje para WhatsApp (sin nombre de operador).
//   4) DEMORAS LW (2026-12-07): reporte de patio de Lamb Weston (Entrada,
//      Salida, Horas patio). Horas a facturar = Horas patio − horas libres;
//      demoras = $ por cada 24 h (PROPORCIONAL desde 2026-12-21; antes día completo); diésel = horas a
//      facturar × litros por hora × precio (proporcional). Por caja se captura
//      No. factura, Revisado (switch), Estatus (Descarga en tiempo / Se
//      reagendó, solo informativo) y Observaciones; se guardan por remolque +
//      entrada en atencion_cliente/demorasCaptura y sobreviven a nuevos
//      pegados. Parámetros en atencion_cliente/demorasParametros. Excel
//      (ExcelJS 4.4.0 de cdnjs, solo al descargar): revisadas sin factura,
//      con formato (título, logo, encabezado café, renglones alternados,
//      pesos, fechas reales, total con fórmulas, filtros) (2026-12-08).
//      Tabla ordenable por columna; en escritorio usa todo el ancho y tiene
//      "Pantalla completa" (Esc para salir); en celular se desliza de lado.
//      ORIGEN NUEVO (2026-12-09): se pega la "Vista general" de Adrematasa
//      (TALON, Arribo Cliente, Descargado, HorasenPatio, puntualidad,
//      ultima_actualizacion…). Las demoras se siguen cobrando SOLO en patio
//      (HorasenPatio). Por caja se muestra la etapa (patio / tránsito / en
//      cliente / descargada) y un bloque "Destino · informativo": tránsito
//      (arribo − salida, o "en curso" hasta la hora del reporte), puntualidad
//      contra la cita y horas en cliente. El pegado anterior sigue sirviendo.
//      DOS PEGADOS (2026-12-09): Seguimiento › Pendientes (patio, tránsito,
//      arribo; se reemplaza en cada pegado, doc "demoras") y Seguimiento ›
//      Terminados (viajes descargados; se ACUMULAN por id de viaje en
//      atencion_cliente/demorasViajes, así no se pierden al cambiar el rango).
//      Si un viaje está en los dos, gana Terminados. De Pendientes se ignoran
//      registros viejos sin descargar cuyo estatus ya no es PATIO/TRANSITO/
//      ARRIBO (p. ej. PROGRAMADO EXPORTACION de 2023). Filtro por mes (de la cita).
//      UN SOLO PEGADO (2026-12-11): se pega Pendientes o Terminados en el mismo
//      cuadro (mismas columnas). Los descargados se acumulan en demorasViajes;
//      los no descargados reemplazan a los pendientes (solo si el pegado trae
//      alguno). CORTE: solo cuentan citas del 01/12/2026 en adelante (LW no
//      acepta demoras anteriores); las cajas en patio aún sin cita sí se ven.
//      ESTADÍA EN DESTINO (2026-12-11): horas en cliente − horas libres de
//      descarga (24); $8,640 por cada 24 h (proporcional desde 2026-12-21). Total = patio + destino.
//      Si sigue sin descargar, se calcula hasta la hora del reporte (en curso).
//      Si llegó ANTES de la cita, las horas libres corren desde la cita
//      (decisión de Ivan, 2026-12-11): base = lo que pase después, arribo o cita.
//      Al pasar el mouse (o tocar) una fila, se ilumina completa (2026-12-11).
//      Clic en una fila la deja MARCADA como guía (una a la vez, solo en esta
//      pantalla, no se guarda). Clic otra vez o Esc la quita; capturar en una
//      fila la marca. Sobrevive a ordenar, filtrar y pantalla completa.
//      ENCABEZADO FIJO (2026-12-16): en pantalla completa los filtros quedan
//      arriba y la tabla se desplaza debajo con los títulos de columna fijos;
//      en escritorio normal la tabla tiene su propio scroll con títulos fijos.
//      Botones Excel + Pantalla completa (cobre) juntos a la derecha (2026-12-16),
//      con la leyenda del Excel debajo; en pantalla completa, en un solo renglón.
//      CORRECCIONES (2026-12-16): doble clic en una fila abre el registro
//      completo; Atención al Cliente corrige Salida, Arribo y Descargado. Se
//      guardan en demorasCaptura[clave].corr (con quién y cuándo), sobreviven a
//      nuevos pegados y se marcan con ✎. Si se corrige la Salida, las horas de
//      patio se recalculan (Salida − Entrada).
//      ORDEN Y CLIENTE (2026-12-17): en el mismo registro se corrigen también
//      la Orden LW y el Cliente destino (corr.orden / corr.cliente). Ganan sobre
//      lo que trajo el correo de Outlook (ordenes_lw no se toca) y se marcan con ✎.
//      ANÁLISIS POR CLIENTE (2026-12-17): botón "📊 Análisis por cliente" arriba de
//      la tabla: qué cliente genera más demoras, partido en patio y
//      destino (2026-12-17: Ivan quitó el corte por Estatus, confundía), con los mismos filtros de mes/etapa/cobro. El Excel trae Línea,
//      OC y Cliente, más una hoja "Resumen por cliente" (cliente × patio / destino).
//      VIAJE / KMS / LIQUIDACIÓN (2026-12-23): la tabla de viajes de Adrematasa se pega
//      en el mismo cuadro (sin encabezados; se reconoce por su forma). Se guarda en
//      atencion_cliente/demorasLiq (mapa por número de viaje), solo cajas que están en Demoras.
//      SIN VIAJE / KMS / LIQUIDACIÓN (2026-12-30, Ivan): se quitan esas 3 columnas de la tabla, el registro y
//      el Excel (23 col). La tabla de Viajes se sigue aceptando en el pegado, pero ya no se muestra.
//      SELECCIÓN + FACTURA EN LOTE (2026-12-30): casilla por renglón (independiente de Revisado) y en el
//      encabezado para las cajas visibles; la barra aplica un No. factura a todas las seleccionadas en una
//      sola escritura a demorasCaptura. La selección no se guarda (solo en pantalla).
//      DESPACHO · ASIGNADAS (2026-12-26): en el calendario, en el indicador de Mañana y en
//      la tabla, cuántas citas ya tienen unidad u operador (columnas unidad / Operador).
//      SALIDA ANTICIPADA: si la caja llegó al cliente más de N h (tolerancia,
//      default 3) antes de la cita, esas horas se suman a las de patio, como si
//      hubiera salido a tiempo (llegar justo a la cita). Se puede quitar por
//      caja en el registro. En destino la estadía ya corre desde la cita.
// Se agrupa por "Cliente 2" (quien paga). Tránsito y En cliente no traen esa
// columna: se toma del despacho (catálogo cliente → cliente 2 que se va
// acumulando en atencion_cliente/clientes); si no aparece, se usa "Cliente".
// Firestore: atencion_cliente/{despacho|transito|cliente} guarda el último
// pegado (texto tal cual) para que todo el equipo vea lo mismo.
// Quién la ve: tabla de accesos por área (Configuración › Acceso a Utilidades).
import { db } from "./firebase-config.js";
import { doc, getDoc, setDoc, serverTimestamp, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import { LOGO_ALANIS } from "./comercialLogo.js";

const COL = "atencion_cliente";
// Órdenes de LW capturadas desde Outlook (macro CapturaOrdenesLW). Un documento por caja: id = remolque_aaaammdd (fecha de cita).
const COL_ORDENES = "ordenes_lw";
const HORAS_LIBRES_CLIENTE = 48;   // estadía cobrable después de esto
const VEL_KMH = 55;                // velocidad promedio para ETA
const DESCANSO_CADA_H = 5;         // 1 h de descanso por cada 5 h de manejo
const TOL_TEMP_PATIO = 5;          // °F: entrada vs programada
const TOL_TEMP_CLIENTE = 3;        // °F: salida real vs programada
const HORAS_PATIO_ALERTA = 100;
const POS_VIEJA_MIN = 60;          // posición sin actualizar
const ORIGEN = { lat: 27.4769, lng: -99.5164 }; // Nuevo Laredo
// Paradas de reparto conocidas (destino con guion). Coordenadas aproximadas.
const CIUDADES = [
  { n: "MTY", a: ["MTY", "MONTERREY"], lat: 25.6866, lng: -100.3161 },
  { n: "CUL", a: ["CUL", "CLN", "CULIACAN"], lat: 24.8091, lng: -107.394 },
  { n: "GDL", a: ["GDL", "GUADALAJARA"], lat: 20.6597, lng: -103.3496 },
  { n: "TPJ", a: ["TPJ", "TEPEJI", "TEPEJI DEL RIO"], lat: 19.9046, lng: -99.3424 },
  { n: "VHS", a: ["VHS", "VILLAHERMOSA"], lat: 17.9892, lng: -92.9475 },
  { n: "MEX", a: ["MEX", "MEXICO", "CDMX"], lat: 19.4326, lng: -99.1332 },
  { n: "TULTITLAN", a: ["TULTITLAN"], lat: 19.645, lng: -99.169 },
  { n: "QRO", a: ["QRO", "QUERETARO"], lat: 20.5888, lng: -100.3899 },
  { n: "SLP", a: ["SLP", "SAN LUIS POTOSI"], lat: 22.1565, lng: -100.9855 }
];

const TABLAS = {
  despacho: { titulo: "Despacho", requeridas: ["status", "remolque", "cliente", "fecha cita", "hora cita"] },
  transito: { titulo: "En tránsito", requeridas: ["status", "remolque", "cliente", "posicion_actual", "actualizacion"] },
  cliente: { titulo: "En cliente", requeridas: ["status", "remolque", "cliente", "arribo impo", "horas cliente"] },
  demoras: { titulo: "Seguimiento (Pendientes o Terminados)", requeridas: ["remolque", "entrada", "horas patio"] },
  demorasTerm: { titulo: "Seguimiento › Terminados", requeridas: ["id", "remolque", "entrada", "horasenpatio", "descargado"] }
};

// ---------------------------------------------------------------- utilerías
const norm = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => { const s = String(v ?? "").replace(/,/g, "").trim(); if (!/^-?\d+(\.\d+)?$/.test(s)) return null; return parseFloat(s); };
const dd = (n) => String(n).padStart(2, "0");
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
function fmtFH(ms, conDia = false) {
  if (ms == null) return "—";
  const d = new Date(ms), hoy = inicioDia(Date.now());
  const dia = inicioDia(ms);
  let f;
  if (dia === hoy) f = "Hoy";
  else if (dia === hoy + 864e5) f = "Mañana";
  else f = (conDia ? DIAS[d.getDay()] + " " : "") + `${dd(d.getDate())}/${dd(d.getMonth() + 1)}`;
  return `${f} ${dd(d.getHours())}:${dd(d.getMinutes())}`;
}
function inicioDia(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
const horasTxt = (h) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : `${Math.round(h)} h`);

// "02/12/2026" + "08:00"  (hora vacía "  :" → sin hora)
function msFechaHora(fecha, hora) {
  const f = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(fecha || ""));
  if (!f) return null;
  const h = /(\d{1,2}):(\d{2})/.exec(String(hora || ""));
  return new Date(+f[3], +f[2] - 1, +f[1], h ? +h[1] : 0, h ? +h[2] : 0).getTime();
}
// "02/12/2026 11:45 a. m."  o  "06/12/2026"
function msTexto(v) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([ap])\.?\s*m\.?)?)?/i.exec(String(v || ""));
  if (!m) return null;
  let h = m[4] != null ? +m[4] : 0;
  if (m[6]) { h = h % 12; if (/p/i.test(m[6])) h += 12; }
  return new Date(+m[3], +m[2] - 1, +m[1], h, m[5] != null ? +m[5] : 0).getTime();
}
function kmEntre(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const KM_CARRETERA = 1.3; // línea recta → carretera (aprox.)
function etaDesde(baseMs, km) {
  const h = km / VEL_KMH;
  return baseMs + (h + Math.floor(h / DESCANSO_CADA_H)) * 36e5;
}

// ---------------------------------------------------- lectura del pegado (TSV)
// Soporta celdas entre comillas (Excel) y celdas con saltos de línea SIN
// comillas (como sale del Adrematasa oficial): si un renglón queda con menos
// columnas que el encabezado, la línea siguiente es continuación de su última celda.
function registrosTSV(texto) {
  const t = String(texto || "").replace(/\r\n?/g, "\n");
  const regs = []; let fila = [], celda = "", i = 0, enComillas = false;
  while (i < t.length) {
    const c = t[i];
    if (enComillas) {
      if (c === '"' && t[i + 1] === '"') { celda += '"'; i += 2; continue; }
      if (c === '"') { enComillas = false; i++; continue; }
      celda += c; i++; continue;
    }
    if (c === '"' && celda === "") { enComillas = true; i++; continue; }
    if (c === "\t") { fila.push(celda); celda = ""; i++; continue; }
    if (c === "\n") { fila.push(celda); regs.push(fila); fila = []; celda = ""; i++; continue; }
    celda += c; i++;
  }
  if (celda !== "" || fila.length) { fila.push(celda); regs.push(fila); }
  return regs;
}
function leerTabla(texto, requeridas) {
  const regs = registrosTSV(texto);
  const iEnc = regs.findIndex((r) => { const s = new Set(r.map(norm)); return requeridas.every((q) => s.has(q)); });
  if (iEnc < 0) return null;
  const enc = regs[iEnc].map(norm), N = enc.length;
  const filas = []; let cur = null;
  for (const r of regs.slice(iEnc + 1)) {
    if (cur && cur.length < N && cur.length + r.length - 1 <= N) {
      cur[cur.length - 1] += "\n" + r[0];
      cur.push(...r.slice(1));
      continue;
    }
    if (r.every((x) => !x.trim())) { cur = null; continue; }
    cur = r.slice(); filas.push(cur);
  }
  const idx = {}; enc.forEach((h, k) => { if (h && !(h in idx)) idx[h] = k; });
  const g = (f, ...nombres) => { for (const n of nombres) { const k = idx[n]; if (k != null && f[k] != null) return String(f[k]).trim(); } return ""; };
  return { filas: filas.filter((f) => g(f, "remolque")), g };
}

// Tabla de VIAJES de Adrematasa: se copia SIN encabezados (2026-12-23). 29 columnas en este orden
// (más una primera vacía, la de selección): Viaje, Status Viaje, Ruta, No remitente, Remitente,
// No destinatario, Destinatario, desc_plaza, id_tipo_operacion, Operacion, kms_viaje, Inicio viaje,
// Fin viaje, id_personal, nombre, id_operador2, Operador 2, no_liquidacion, Unidad, Linea Rem1,
// Remolque 1, id_linearem2, id_remolque2, imprime, reembarcado, cambio_hg, id_personal1, id_area, desc_tipo_ruta.
function modeloViajesLiq(texto) {
  const out = [];
  for (const f0 of registrosTSV(texto)) {
    const f = f0.length >= 30 && !String(f0[0]).trim() ? f0.slice(1) : f0;
    if (f.length < 21 || !/^\d{5,9}$/.test(String(f[0]).trim()) || !/^[A-Z]$/i.test(String(f[1]).trim()) || msTexto(f[11]) == null) continue;
    const t = (k) => String(f[k] ?? "").trim();
    out.push({ viaje: t(0), status: t(1), ruta: t(2), destinatario: t(6), operacion: t(9), kms: t(10), inicio: t(11), fin: t(12),
      operador: t(14), liq: t(17), unidad: t(18), linea: t(19), remolque: t(20), remolque2: t(22) });
  }
  return out;
}

// ------------------------------------------------------------------ modelos
function modeloDespacho(texto) {
  const t = leerTabla(texto, TABLAS.despacho.requeridas); if (!t) return null;
  const { g } = t;
  return t.filas.map((f) => {
    const cliente = g(f, "cliente"), cliente2 = g(f, "cliente 2") || cliente;
    const tempProg = num(g(f, "temperatura programada")), tempEnt = num(g(f, "temperatura de entrada"));
    return {
      remolque: g(f, "remolque"), linea: g(f, "linea"), status: g(f, "status"), talon: g(f, "# talon"),
      destino: g(f, "destino"), cliente, cliente2, instrucciones: g(f, "instrucciones"),
      citaMs: msFechaHora(g(f, "fecha cita"), g(f, "hora cita")),
      maxSalidaMs: msTexto(g(f, "fecha max salida")),
      tempReq: g(f, "temperatura requerida"), tempProg, tempEnt,
      tempFuera: tempProg != null && tempEnt != null && Math.abs(tempEnt - tempProg) > TOL_TEMP_PATIO,
      horasPatio: num(g(f, "horas en patio")), unidad: g(f, "unidad"), operador: g(f, "operador"),
      reparto: /true/i.test(g(f, "repartos")) || /-/.test(g(f, "destino"))
    };
  });
}
// Asignada (2026-12-26): la caja ya tiene unidad u operador en el Despacho de Adrematasa.
const asignada = (r) => !!(String(r.unidad || "").trim() || String(r.operador || "").trim());
function modeloTransito(texto) {
  const t = leerTabla(texto, TABLAS.transito.requeridas); if (!t) return null;
  const { g } = t;
  return t.filas.map((f) => {
    const mapa = /q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(g(f, "mapa"));
    const kmTxt = /(-?\d+(?:[.,]\d+)?)\s*km/i.exec(g(f, "eta"));
    const destino = g(f, "destino");
    return {
      remolque: g(f, "remolque"), linea: g(f, "linea"), cliente: g(f, "cliente"), carro: g(f, "carro"),
      destino, obs: g(f, "obs despacho"), citaMs: msFechaHora(g(f, "fecha cita"), g(f, "hora cita")),
      salidaMs: msTexto(g(f, "salida patio")), posicion: g(f, "posicion_actual"),
      actMs: msTexto(g(f, "actualizacion")),
      km: kmTxt ? parseFloat(kmTxt[1].replace(",", ".")) : null,
      pos: mapa ? { lat: +mapa[1], lng: +mapa[2] } : null,
      reparto: /true/i.test(g(f, "repartos")) || /-/.test(destino),
      custodia: /true/i.test(g(f, "custodia")), custodiaObs: g(f, "custodia_obs"),
      urgente: /true/i.test(g(f, "urgente")), observaciones: g(f, "observaciones")
    };
  });
}
function modeloCliente(texto) {
  const t = leerTabla(texto, TABLAS.cliente.requeridas); if (!t) return null;
  const { g } = t;
  return t.filas.map((f) => {
    const citaMs = msFechaHora(g(f, "fecha_cita", "fecha cita"), g(f, "hora_cita", "hora cita"));
    const arriboMs = msTexto(g(f, "arribo impo"));
    const tempReal = num(g(f, "temp salida real")), tempProg = num(g(f, "temp programada"));
    const horas = num(g(f, "horas cliente"));
    return {
      remolque: g(f, "remolque"), cliente: g(f, "cliente"), carro: g(f, "carro"), destino: g(f, "destino"),
      obs: g(f, "obs despacho"), obsInterior: g(f, "obs interior"), citaMs, arriboMs,
      descargaMs: msTexto(g(f, "descarga")), horas,
      tarde: citaMs != null && arriboMs != null && arriboMs > citaMs,
      estadia: horas != null && horas > HORAS_LIBRES_CLIENTE ? horas - HORAS_LIBRES_CLIENTE : 0,
      tempReal, tempProg, tempFuera: tempReal != null && tempProg != null && Math.abs(tempReal - tempProg) > TOL_TEMP_CLIENTE
    };
  });
}

// Demoras LW
const PARAM_DEMORAS = { horasLibres: 24, demora: 3780, litrosHora: 2.5, precioDiesel: 29, horasLibresDesc: 24, estadiaDia: 8640, tolAnticipada: 3 };
const ESTATUS_DEMORA = ["Descarga en tiempo", "Se reagendó"];
const claveDemora = (rem, entrada) => `${String(rem).replace(/[^A-Za-z0-9]/g, "")}_${String(entrada).replace(/[^0-9ap]/gi, "").toLowerCase()}`;
// Pegado nuevo = "Vista general" de Adrematasa; el anterior (Horas patio) sigue sirviendo.
const REQ_DEM_VISTA = ["remolque", "entrada", "horasenpatio"];
function modeloDemoras(texto) {
  const tv = leerTabla(texto, REQ_DEM_VISTA);
  const t = tv || leerTabla(texto, TABLAS.demoras.requeridas); if (!t) return null;
  const { g } = t;
  return t.filas.map((f) => {
    const entrada = g(f, "entrada"), rem = g(f, "remolque");
    return {
      clave: claveDemora(rem, entrada), remolque: rem, linea: g(f, "linea"), cliente: g(f, "cliente"),
      destino: g(f, "destino"), unidad: g(f, "unidad"),
      cita: g(f, "fecha_hora_cita") || g(f, "fecha cita") || g(f, "fecha_cita"), entrada, salida: g(f, "salida"),
      horas: num(g(f, "horasenpatio", "horas patio")), facturaPegada: g(f, "factura"),
      vista: !!tv, id: g(f, "id"), status: g(f, "status_remolque_desc"), talon: g(f, "talon", "# talon"), arribo: g(f, "arribo cliente"), descargado: g(f, "descargado"),
      puntualidad: num(g(f, "puntualidad")), faltan: g(f, "eta_importacion"), corte: g(f, "ultima_actualizacion")
    };
  });
}
// Junta Pendientes (último pegado) + Terminados acumulados. Devuelve también cuántos se ignoraron.
const vigenteDem = (r) => !r.vista || !!r.descargado || /patio|transito|arribo/i.test(norm(r.status));
// Solo citas desde el 01/12/2026 (LW no acepta demoras anteriores). Sin cita: solo si sigue en patio.
const CORTE_CITA = new Date(2026, 11, 1).getTime();
const CORTE_CITA_TXT = "01/12/2026";
const citaEnCorte = (r) => { const ms = msTexto(r.cita); return ms == null ? !r.salida && !r.descargado : ms >= CORTE_CITA; };
function combinarDemoras(pendientes, viajes) {
  let ignorados = 0, antes = 0;
  const term = Object.values(viajes || {}).filter((r) => r && r.remolque);
  const ids = new Set(term.map((r) => r.id));
  const pend = (pendientes || []).filter((r) => {
    if (r.id && ids.has(r.id)) return false;
    if (!vigenteDem(r)) { ignorados++; return false; }
    return true;
  });
  const filas = [...pend, ...term].filter((r) => { if (citaEnCorte(r)) return true; antes++; return false; });
  return { filas, ignorados, antes };
}
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const mesDe = (t) => { const ms = msTexto(t); if (ms == null) return ""; const d = new Date(ms); return `${d.getFullYear()}-${dd(d.getMonth() + 1)}`; };
const mesTxt = (k) => { const [a, m] = k.split("-"); return `${MESES[+m - 1]} ${a}`; };

// Etapa y bloque de destino (informativo). "ahora" = hora del reporte si viene.
const ETAPAS_DEM = { patio: ["En patio", "pat"], transito: ["En tránsito", "tra"], cliente: ["En cliente", "cli"], descargada: ["Descargada", "des"], salio: ["Salió de patio", "tra"] };
function destinoDemora(r, ahoraMs) {
  const ahora = msTexto(r.corte) ?? ahoraMs ?? Date.now();
  const sal = msTexto(r.salida), arr = msTexto(r.arribo), des = msTexto(r.descargado), cita = msTexto(r.cita);
  const etapa = des != null ? "descargada" : arr != null ? "cliente" : sal != null ? (r.vista ? "transito" : "salio") : "patio";
  const h = (a, b) => Math.max(0, Math.round((b - a) / 36e5));
  const transito = sal == null || !r.vista ? null : h(sal, arr ?? ahora);
  const enCliente = arr == null ? null : h(arr, des ?? ahora);
  const baseCobro = arr == null ? null : (cita != null && cita > arr ? cita : arr);
  const enClienteCobro = arr == null ? null : h(baseCobro, des ?? ahora);
  const puntualidad = r.puntualidad != null ? r.puntualidad : arr != null && cita != null ? Math.round((arr - cita) / 36e5) : null;
  return { enClienteCobro, desdeCita: baseCobro != null && baseCobro !== arr, etapa, transito, transitoCurso: transito != null && arr == null, enCliente, clienteCurso: enCliente != null && des == null, puntualidad: arr != null ? puntualidad : null };
}
// Estadía en destino: sobre las horas en cliente (arribo → descargado, o hasta el reporte).
function calcularEstadia(d, p) {
  const exC = d.enClienteCobro == null ? 0 : Math.max(0, d.enClienteCobro - p.horasLibresDesc);
  // Proporcional (Ivan, 2026-12-21), igual que patio: días completos + la fracción de hora.
  const diasC = exC / 24;
  return { exC, diasC, estadia: (exC / 24) * p.estadiaDia };
}
function calcularDemora(r, p) {
  const horas = r.horas ?? 0;
  const ex = Math.max(0, horas - p.horasLibres);
  // Proporcional (Ivan, 2026-12-21): días completos + la fracción de hora, sin redondear al día.
  const dias = ex / 24;
  const demoras = (ex / 24) * p.demora;
  const litros = ex * p.litrosHora;
  const diesel = litros * p.precioDiesel;
  return { ex, dias, demoras, litros, diesel, total: demoras + diesel };
}
// 25 h → "1 día + 1 h"
const diasHoras = (h) => { const d = Math.floor(h / 24), r = +(h - d * 24).toFixed(2); return [d ? `${d} día${d === 1 ? "" : "s"}` : "", r ? `${r} h` : ""].filter(Boolean).join(" + ") || "0 h"; };
const pesos = (n) => "$" + (n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Paradas de un reparto a partir del destino "MTY-CUL-GDL-TPJ-VHS".
function paradasDe(destino) {
  return String(destino || "").split("-").map((s) => s.trim()).filter(Boolean).map((s) => {
    const n = norm(s).toUpperCase();
    const c = CIUDADES.find((x) => x.a.includes(n));
    return { etiqueta: s.toUpperCase(), lat: c ? c.lat : null, lng: c ? c.lng : null };
  });
}
// Índice de la próxima parada: el tramo donde la desviación es menor.
function paradaDeducida(paradas, pos) {
  if (!pos) return null;
  let mejor = null, mejorDesv = Infinity;
  for (let k = 0; k < paradas.length; k++) {
    const b = paradas[k]; if (b.lat == null) continue;
    let a = ORIGEN;
    for (let j = k - 1; j >= 0; j--) if (paradas[j].lat != null) { a = paradas[j]; break; }
    const desv = kmEntre(a, pos) + kmEntre(pos, b) - kmEntre(a, b);
    if (desv < mejorDesv) { mejorDesv = desv; mejor = k; }
  }
  return mejor;
}

// ETA y semáforo de una unidad en tránsito.
function calcularEta(u, ahora, corregidas) {
  if (u.reparto) {
    const paradas = paradasDe(u.destino);
    const clave = `${u.remolque}|${u.carro}`;
    const manual = corregidas && corregidas[clave] != null ? +corregidas[clave] : null;
    const idx = manual != null && manual < paradas.length ? manual : paradaDeducida(paradas, u.pos);
    let km = null, eta = null, enParada = false;
    const p = idx != null ? paradas[idx] : null;
    // Si la próxima es la última parada y Adrematasa trae los km, se usan esos.
    const ultima = idx != null && idx === paradas.length - 1 && u.km != null;
    if (ultima) {
      km = u.km; enParada = km < 15;
      eta = enParada ? null : etaDesde(u.actMs || ahora, km);
    } else if (p && p.lat != null && u.pos) {
      km = kmEntre(u.pos, p) * KM_CARRETERA;
      enParada = km < 15;
      eta = enParada ? null : etaDesde(u.actMs || ahora, km);
    }
    return { reparto: true, paradas, idx, manual: manual != null, km, eta, enParada,
      sem: !p ? ["n", "Reparto"] : enParada ? ["ok", `En ${p.etiqueta}`] : eta ? ["n", `${p.etiqueta} ~${fmtFH(eta)}`] : ["n", "Reparto"] };
  }
  if (u.km == null) return { km: null, eta: null, sem: ["n", "Sin km"] };
  if (u.km < 3) return { km: u.km, eta: null, llegando: true, sem: u.citaMs && ahora > u.citaMs ? ["w", "Llegando (cita pasó)"] : ["ok", "Llegando"] };
  const eta = etaDesde(u.actMs || ahora, u.km);
  if (!u.citaMs) return { km: u.km, eta, sem: ["n", "Sin cita"] };
  const dif = (eta - u.citaMs) / 36e5;
  const sem = dif > 0 ? ["r", `Tarde ~${horasTxt(dif)}`] : dif > -1 ? ["w", "Justo"] : ["ok", "A tiempo"];
  return { km: u.km, eta, sem };
}

// -------------------------------------------------------------------- estilos
function inyectarEstilos() {
  if (document.getElementById("ac-estilos")) return;
  const s = document.createElement("style"); s.id = "ac-estilos";
  s.textContent = `
.ac{--c:#2c1e0f;--cr:#f5f3f0;--b:#e4ddd4;--g:#7b6f64;--ok:#2e7d4f;--wa:#b26a00;--bad:#b3261e;--oro:#b08d57;color:var(--c);max-width:1280px;margin:0 auto;padding:4px 2px 80px}
.ac [hidden]{display:none!important}
.ac h2{font-size:1.15rem;margin:0 0 10px}.ac h3{font-size:.95rem;margin:0 0 8px}
.ac-tabs{display:flex;gap:6px;overflow-x:auto;margin-bottom:12px}.ac-tab{border:1px solid var(--b);background:#fff;border-radius:18px;padding:7px 14px;font-weight:600;font-size:.85rem;color:var(--g);cursor:pointer;white-space:nowrap}.ac-tab.on{background:var(--c);color:#fff;border-color:var(--c)}
.ac-paste{border:2px dashed #cbbfb2;border-radius:10px;padding:10px 12px;background:#fff;margin-bottom:12px;font-size:.8rem;color:var(--g)}
.ac-paste textarea{width:100%;height:42px;border:1px solid var(--b);border-radius:8px;padding:8px;font:inherit;resize:none;margin-top:6px;box-sizing:border-box}
.ac-msg{font-size:.82rem;margin-top:6px}.ac-msg.err{color:var(--bad)}.ac-msg.ok{color:var(--ok)}
.ac-ana{background:#fff;border:1px solid #ecd9c3;border-radius:12px;padding:12px 14px;margin:8px 0 12px}
.ac-ana-h{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:6px}.ac-ana-h b{font-size:1rem;color:#c0652a}
.ac-ana-ins{background:#faf4ec;border-left:4px solid #c0652a;border-radius:6px;padding:8px 10px;font-size:.85rem;margin-bottom:10px}
.ac-ana-est{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px}.ac-ana-est>div{flex:1 1 180px;border:1px solid var(--b);border-radius:9px;padding:7px 10px;font-size:.75rem;color:var(--g)}
.ac-ana-est i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}.ac-ana-est b{display:block;font-size:1.05rem;color:var(--c,#2c1e0f)}.ac-ana-est span{font-size:.7rem}
.ac-bar{display:flex;height:12px;background:#f3ece3;border-radius:6px;overflow:hidden}.ac-bar i{display:block;height:100%}
.ac-ana-t tbody tr[data-ana-cli]{cursor:pointer}.ac-scroll.ana{max-height:none}
.ac-btn.on{background:#c0652a;color:#fff;border-color:#c0652a}
.ac-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:12px}
.ac-k{background:#fff;border:1px solid var(--b);border-radius:10px;padding:9px 12px;cursor:default}.ac-k b{display:block;font-size:1.35rem}.ac-k span{color:var(--g);font-size:.75rem}.ac-k.r b{color:var(--bad)}.ac-k.w b{color:var(--wa)}.ac-k.clic{cursor:pointer}.ac-k.sel{outline:2px solid var(--c)}
.ac-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:12px}@media(max-width:900px){.ac-grid{grid-template-columns:1fr}}
.ac-card{background:#fff;border:1px solid var(--b);border-radius:10px;padding:12px 14px;margin-bottom:12px;min-width:0}
.ac-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.ac-scroll table{min-width:640px}
.ac table{width:100%;border-collapse:collapse;font-size:.8rem}.ac th{text-align:left;color:var(--g);font-weight:600;font-size:.72rem;border-bottom:1px solid var(--b);padding:5px 6px;white-space:nowrap}.ac td{padding:6px;border-bottom:1px solid #f0ebe5;vertical-align:top}
.ac td.n,.ac th.n{text-align:right;white-space:nowrap}.ac tr.clic{cursor:pointer}.ac tr.clic:hover td{background:#faf7f3}.ac tr.sel td{background:#f3ece3}
.ac-pill{display:inline-block;padding:1px 8px;border-radius:10px;font-size:.72rem;font-weight:600;white-space:nowrap}.ac-pill.ok{background:#e3f2e8;color:var(--ok)}.ac-pill.w{background:#fdf0dc;color:var(--wa)}.ac-pill.r{background:#fbe3e1;color:var(--bad)}.ac-pill.n{background:#eee9e3;color:var(--g)}
.ac-cal{display:grid;grid-template-columns:repeat(auto-fit,minmax(62px,1fr));gap:5px}.ac-d{border:1px solid var(--b);border-radius:8px;padding:5px 2px;text-align:center;cursor:pointer;background:#fff}.ac-d b{display:block;font-size:1.1rem}.ac-d small{color:var(--g);font-size:.7rem}.ac-d.r{background:#fbe3e1}.ac-d.n{background:#eee9e3}.ac-d.sel{outline:2px solid var(--c)}.ac-asg{display:block;font-size:.68rem;font-weight:600;color:#a0631c;margin-top:1px}.ac-asg.ok{color:#2f7a45}.ac-asg.no{color:#b3261e}.ac-k-man b small{font-size:.75rem;font-weight:500;color:var(--g)}
.ac-sub{color:var(--g);font-size:.75rem}.ac-ins{white-space:pre-line;color:#5c5047;font-size:.74rem;max-width:320px}
.ac-chip{display:inline-block;border:1px solid var(--b);border-radius:12px;padding:1px 8px;margin:3px 3px 0 0;font-size:.72rem;background:#fff;cursor:pointer}.ac-chip.on{background:var(--c);color:#fff;border-color:var(--c)}.ac-chip.hecho{text-decoration:line-through;color:var(--g)}
.ac-btn{border:1px solid var(--b);background:#fff;border-radius:8px;padding:6px 11px;font-weight:600;font-size:.8rem;cursor:pointer;color:var(--c)}.ac-btn.wa{background:#1f8f4e;color:#fff;border-color:#1f8f4e}
.ac-bub{background:#dcf8c6;border-radius:8px;padding:10px 12px;font-family:Arial,sans-serif;font-size:.8rem;line-height:1.45;white-space:pre-wrap;word-break:break-word;max-height:420px;overflow:auto}
.ac-filtro{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.ac-filtro input{border:1px solid var(--b);border-radius:8px;padding:6px 10px;font:inherit;min-width:180px}
.ac-vacio{color:var(--g);padding:16px;text-align:center}
.ac-par{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;background:#fff;border:1px solid var(--b);border-radius:10px;padding:10px 12px;margin-bottom:10px}
.ac-par label{display:block;font-size:.72rem;color:var(--g);margin-bottom:3px}.ac-par input{width:110px;border:1px solid var(--b);border-radius:7px;padding:6px 8px;font:inherit;font-weight:600}
.ac-formula{background:#faf7f3;border-radius:8px;padding:8px 12px;color:#5c5047;font-size:.78rem;margin-bottom:10px}
.ac-in{width:100px;border:1px solid var(--b);border-radius:6px;padding:4px 6px;font:inherit;font-size:.78rem}.ac-in.obs{width:170px}
.ac-sel{border:1px solid var(--b);border-radius:6px;padding:3px 4px;font:inherit;font-size:.74rem;background:#e3f2e8;color:var(--ok);font-weight:600}.ac-sel.re{background:#fdf0dc;color:var(--wa)}
.ac-chk{width:16px;height:16px;accent-color:#c0652a;cursor:pointer;margin:0}.ac-selc{text-align:center;width:30px}table.ac-dem tr.sel td{background:#fbeee2!important}.ac-selbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:6px 0 8px;padding:10px 14px;border:2px solid #c0652a;border-radius:10px;background:#fff7f0;position:sticky;left:0}.ac-selbar label{display:flex;align-items:center;gap:6px;font-size:13px}.ac-selbar .ac-in{width:150px}.ac-selbar .ac-msg{font-size:12px;color:#c0652a;font-weight:600}
.ac-sw{position:relative;display:inline-block;width:32px;height:18px;border:0;border-radius:9px;background:#d6cdc2;cursor:pointer;padding:0;vertical-align:middle}.ac-sw i{position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:left .15s}.ac-sw.on{background:var(--ok)}.ac-sw.on i{left:16px}
.ac-dem tr.grp th{border-bottom:0;padding:4px 6px 2px;font-size:.66rem;text-transform:uppercase;letter-spacing:.04em}
.ac-dem tr.grp th.pat{color:var(--c);border-bottom:3px solid var(--oro)}.ac-dem tr.grp th.dst{color:#1f5f99;border-bottom:3px solid #9fc3e6}
.ac-dem td.d,.ac-dem th.d{background:#f6f9fc}.ac-en{color:#1f5f99;font-style:italic}
.ac-et{display:inline-block;border-radius:10px;padding:1px 8px;font-size:.7rem;font-weight:700;white-space:nowrap}.ac-et.pat{background:#f3ebdf;color:#7a5a2a}.ac-et.tra{background:#e8f1fa;color:#1f5f99}.ac-et.cli{background:#e3f2e8;color:var(--ok)}.ac-et.des{background:#eee9e3;color:var(--g)}
.ac-pu{font-weight:700}.ac-pu.ok{color:var(--ok)}.ac-pu.tarde{color:var(--bad)}
.ac .ac-dem tr[data-clave] td{transition:background-color .15s ease,box-shadow .15s ease}
.ac .ac-dem tr[data-clave]:hover td,.ac .ac-dem tr[data-clave]:focus-within td{background:#f6ecd9}
.ac .ac-dem tr[data-clave]:hover td:first-child,.ac .ac-dem tr[data-clave]:focus-within td:first-child{box-shadow:inset 3px 0 0 var(--oro)}
.ac .ac-dem tr[data-clave]{cursor:pointer}
.ac .ac-dem tr[data-clave].marca td{background:#f0dcb4;box-shadow:inset 0 2px 0 var(--oro),inset 0 -2px 0 var(--oro)}
.ac .ac-dem tr[data-clave].marca td:first-child{box-shadow:inset 4px 0 0 var(--oro),inset 0 2px 0 var(--oro),inset 0 -2px 0 var(--oro)}
.ac .ac-dem tr[data-clave].marca td:last-child{box-shadow:inset -2px 0 0 var(--oro),inset 0 2px 0 var(--oro),inset 0 -2px 0 var(--oro)}
.ac-corr{color:#c0652a;font-weight:700;cursor:help}.ac td .des.ac-ant{color:#c0652a;font-weight:600}
.ac-modal-fondo{max-width:none;margin:0;position:fixed;inset:0;background:rgba(44,30,15,.45);z-index:3000;display:flex;align-items:center;justify-content:center;padding:14px}
.ac-modal{background:#fff;border-radius:14px;max-width:760px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:18px 20px}
.ac-modal h3{margin:0 0 2px;font-size:1.1rem}.ac-modal .sub{color:var(--g);font-size:.8rem;margin-bottom:12px}
.ac-reg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px 14px;margin-bottom:12px}@media(max-width:640px){.ac-reg{grid-template-columns:1fr 1fr}}
.ac-reg div{font-size:.8rem}.ac-reg label{display:block;color:var(--g);font-size:.7rem}.ac-reg b{font-weight:600}
.ac-edit{background:#faf4ec;border:1px solid #ecd9c3;border-radius:10px;padding:10px 12px;margin-bottom:12px}
.ac-edit h4{margin:0 0 8px;font-size:.85rem;color:#c0652a}.ac-edit .g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}@media(max-width:640px){.ac-edit .g{grid-template-columns:1fr}}
.ac-edit label{display:block;font-size:.72rem;color:var(--g);margin-bottom:3px}.ac-edit .g.g2{grid-template-columns:1fr 2fr}@media(max-width:640px){.ac-edit .g.g2{grid-template-columns:1fr}}
.ac-edit input[type=text]{width:100%;box-sizing:border-box;border:1px solid var(--b);border-radius:7px;padding:6px;font:inherit;font-size:.8rem}
.ac-edit input[type=datetime-local]{width:100%;box-sizing:border-box;min-width:0;border:1px solid var(--b);border-radius:7px;padding:6px;font:inherit;font-size:.8rem}
.ac-edit .orig{font-size:.68rem;color:var(--g);margin-top:2px}.ac-edit .orig.cambio{color:#c0652a;font-weight:600}
.ac-calc{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}@media(max-width:640px){.ac-calc{grid-template-columns:1fr 1fr}}
.ac-calc div{background:#f5f3f0;border-radius:8px;padding:7px 9px;font-size:.72rem;color:var(--g)}.ac-calc b{display:block;color:var(--c);font-size:.95rem}
.ac-modal .pie{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;align-items:center}.ac-modal .pie .izq{margin-right:auto;font-size:.72rem;color:var(--g)}
.ac-btn.cobre{background:#c0652a;border-color:#c0652a;color:#fff;font-weight:600}
.ac-par-sep{width:1px;align-self:stretch;background:var(--b);margin:0 4px}
.ac-dos{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:899px){.ac-dos{grid-template-columns:1fr}}
.ac tr.xl td{background:#f2f8f3}.ac td .des{display:block;color:var(--g);font-size:.7rem}
.ac-btn.xls{background:#1d6f42;color:#fff;border-color:#1d6f42}
.ac th.ord{cursor:pointer;user-select:none}.ac th.ord:hover{color:var(--c)}.ac th.ord.on{color:var(--c)}.ac th.ord .fl{display:inline-block;width:10px;margin-left:2px;font-size:.62rem;color:var(--oro)}
.ac-acc{margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;gap:4px;text-align:right}.ac-acc-bt{display:flex;gap:8px;justify-content:flex-end}
.ac-card.full .ac-acc{flex-direction:row-reverse;align-items:center;gap:8px}
.ac-full-btn{display:none}.ac-btn.ac-full-btn{background:#c0652a;border-color:#c0652a;color:#fff;font-weight:600}.ac-btn.ac-full-btn:hover{background:#a8561f;border-color:#a8561f}
@media(min-width:900px){.ac.ancho{max-width:none;padding-left:8px;padding-right:8px}.ac-full-btn{display:inline-block}}
.ac-card.full{position:fixed;inset:0;z-index:2000;margin:0;border-radius:0;overflow:hidden;padding:14px 18px;background:#fff;display:flex;flex-direction:column}
.ac-card.full>.ac-filtro{flex:none}
.ac-card.full .ac-scroll{flex:1;min-height:0;overflow:auto}
.ac table.ac-dem{border-collapse:separate;border-spacing:0}
.ac-dem thead{position:sticky;top:0;z-index:3}
.ac-dem thead th{background:#fff}.ac-dem thead tr+tr th{box-shadow:inset 0 -1px 0 var(--b)}.ac-dem thead tr+tr th.d{background:#f6f9fc}
@media(min-width:900px){.ac-card:not(.full) .ac-scroll:has(.ac-dem){max-height:calc(100vh - 140px);overflow:auto}}.ac-card.full table{min-width:0!important}.ac-card.full td{white-space:nowrap}
.ac-dem td{white-space:nowrap}.ac-dem td.dst{white-space:normal;min-width:130px}
.ac-dem .ac-in{width:80px}.ac-dem .ac-in.obs{width:140px}
.ac-dem{font-size:.77rem}.ac-dem th{white-space:normal;vertical-align:bottom;min-width:0}.ac-dem td{padding:5px 5px}.ac-dem .ac-sel{width:auto}
@media(max-width:899px){.ac-dem{min-width:1150px}}.ac-btn[disabled]{opacity:.5;cursor:default}
`;
  document.head.appendChild(s);
}

// ------------------------------------------------------------- pantalla
export function iniciarAtencionCliente(contenedor, datosUsuario, uid) {
  inyectarEstilos();
  const yo = datosUsuario || {};
  const est = {
    tab: "resumen", textos: {}, meta: {}, mapaClientes: {}, paradas: {},
    despacho: [], transito: [], cliente: [],
    filtroDesp: null, clienteDesp: null, clienteTr: "", clienteRes: null,
    demoras: [], captura: {}, paramDem: { ...PARAM_DEMORAS }, filtroDem: "todas", etapaDem: "todas", mesDem: "", filaMarcada: "", selDem: new Set(), viajes: {}, liq: {}, ordenes: {}, ignoradosDem: 0, antesDem: 0, ordenDem: { col: "", dir: 1 }, fullDem: false, analisisDem: false
  };
  contenedor.innerHTML = `<div class="ac"><h2>Atención al Cliente</h2>
    <div class="ac-tabs">
      <button class="ac-tab" data-t="resumen">Resumen por cliente</button>
      <button class="ac-tab" data-t="despacho">Despacho</button>
      <button class="ac-tab" data-t="transito">En tránsito</button>
      <button class="ac-tab" data-t="cliente">En cliente</button>
      <button class="ac-tab" data-t="demoras">Demoras LW</button>
    </div><div class="ac-cuerpo"><div class="ac-vacio">Cargando…</div></div></div>`;
  const raiz = contenedor.querySelector(".ac"), cuerpo = raiz.querySelector(".ac-cuerpo");
  raiz.querySelectorAll(".ac-tab").forEach((b) => b.addEventListener("click", () => { est.tab = b.dataset.t; pintar(); }));

  const cliente2De = (c) => est.mapaClientes[norm(c)] || c || "Sin cliente";

  async function cargar() {
    try {
      const ids = ["despacho", "transito", "cliente", "clientes", "paradas", "demoras", "demorasCaptura", "demorasParametros", "demorasViajes", "demorasLiq"];
      const snaps = await Promise.all(ids.map((id) => getDoc(doc(db, COL, id))));
      escucharOrdenes();
      snaps.forEach((s, k) => {
        const d = s.exists() ? s.data() : null; if (!d) return;
        if (ids[k] === "clientes") est.mapaClientes = d.mapa || {};
        else if (ids[k] === "paradas") est.paradas = d.mapa || {};
        else if (ids[k] === "demorasCaptura") est.captura = d.mapa || {};
        else if (ids[k] === "demorasViajes") { est.viajes = d.mapa || {}; est.meta.demorasTerm = d; }
        else if (ids[k] === "demorasLiq") { est.liq = d.mapa || {}; }
        else if (ids[k] === "demorasParametros") est.paramDem = { ...PARAM_DEMORAS, ...(d.mapa || {}) };
        else { est.textos[ids[k]] = d.texto || ""; est.meta[ids[k]] = d; }
      });
      recalcular();
    } catch (e) {
      console.error("atencionCliente: no se pudo leer", e);
      cuerpo.innerHTML = `<div class="ac-vacio">No se pudo leer la información (${esc(e.message)}). ¿Tienes acceso a Atención al Cliente?</div>`;
      return;
    }
    pintar();
  }
  // Órdenes LW en vivo: cuando la macro de Outlook guarda una, Demoras LW se actualiza solo.
  let quitarOrdenes = null;
  function escucharOrdenes() {
    if (quitarOrdenes) return;
    quitarOrdenes = onSnapshot(collection(db, COL_ORDENES), (q) => {
      if (!document.body.contains(raiz)) { quitarOrdenes(); quitarOrdenes = null; return; }
      const m = {}; q.forEach((d) => { m[d.id] = d.data(); });
      est.ordenes = m;
      if (est.tab !== "demoras") return;
      // No se repinta mientras escriben en la tabla o con el registro abierto (se toma al siguiente cambio).
      const enCampo = /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || "") && raiz.contains(document.activeElement);
      if (enCampo || document.querySelector(".ac-modal-fondo")) { est.ordenesPendientes = true; return; }
      const y = window.scrollY, sc = cuerpo.querySelector(".ac-scroll"), sx = sc ? [sc.scrollTop, sc.scrollLeft] : null;
      pintar();
      window.scrollTo(0, y); const sc2 = cuerpo.querySelector(".ac-scroll"); if (sc2 && sx) { sc2.scrollTop = sx[0]; sc2.scrollLeft = sx[1]; }
    }, (e) => console.warn("ordenes_lw: no se pudo escuchar", e));
  }
  function recalcular() {
    est.despacho = (est.textos.despacho && modeloDespacho(est.textos.despacho)) || [];
    est.transito = (est.textos.transito && modeloTransito(est.textos.transito)) || [];
    est.cliente = (est.textos.cliente && modeloCliente(est.textos.cliente)) || [];
    const comb = combinarDemoras((est.textos.demoras && modeloDemoras(est.textos.demoras)) || [], est.viajes);
    est.demoras = comb.filas; est.ignoradosDem = comb.ignorados; est.antesDem = comb.antes;
    const ahora = Date.now();
    est.transito.forEach((u) => { u.cliente2 = cliente2De(u.cliente); u.e = calcularEta(u, ahora, est.paradas); });
    est.cliente.forEach((u) => { u.cliente2 = cliente2De(u.cliente); });
  }

  // Guardar un pegado
  async function guardarPegado(tipo, texto) {
    if (tipo === "demoras") return guardarSeguimiento(texto);
    const modelo = tipo === "despacho" ? modeloDespacho(texto) : tipo === "transito" ? modeloTransito(texto) : tipo === "demoras" ? modeloDemoras(texto) : modeloCliente(texto);
    if (!modelo) return { ok: false, msg: `Esto no parece la tabla de ${TABLAS[tipo].titulo}: copia desde Adrematasa incluyendo la fila de encabezados.` };
    if (!modelo.length) return { ok: false, msg: "Se reconoció el encabezado pero no hay renglones." };
    const por = { uid, nombre: yo.nombre || "" };
    const datos = { texto, filas: modelo.length, importadoMs: Date.now(), importadoEn: serverTimestamp(), importadoPor: por };
    try {
      await setDoc(doc(db, COL, tipo), datos);
      if (tipo === "despacho") {
        const mapa = { ...est.mapaClientes };
        modelo.forEach((r) => { if (r.cliente && r.cliente2) mapa[norm(r.cliente)] = r.cliente2; });
        await setDoc(doc(db, COL, "clientes"), { mapa, importadoMs: Date.now(), importadoPor: por });
        est.mapaClientes = mapa;
      }
    } catch (e) {
      console.error("atencionCliente: no se pudo guardar", e);
      return { ok: false, msg: "No se pudo guardar: " + e.message };
    }
    est.textos[tipo] = texto; est.meta[tipo] = { ...datos, importadoEn: null };
    recalcular();
    return { ok: true, msg: `Listo: ${modelo.length} renglones.` };
  }
  // Un solo pegado: descargados → se acumulan; no descargados → reemplazan pendientes.
  async function guardarSeguimiento(texto) {
    const vjs = modeloDemoras(texto) ? [] : modeloViajesLiq(texto);
    if (vjs.length) return guardarViajesLiq(vjs);
    const modelo = modeloDemoras(texto);
    if (!modelo) return { ok: false, msg: `Esto no parece ${TABLAS.demoras.titulo}: copia desde Adrematasa incluyendo la fila de encabezados.` };
    if (!modelo.length) return { ok: false, msg: "Se reconoció el encabezado pero no hay renglones." };
    const desc = modelo.filter((r) => r.id && r.descargado);
    const term = desc.filter(citaEnCorte), antes = desc.length - term.length;
    const pend = modelo.filter((r) => !(r.id && r.descargado));
    const por = { uid, nombre: yo.nombre || "" };
    const nuevos = term.filter((r) => !est.viajes[r.id]).length;
    try {
      if (term.length) {
        const mapa = {}; term.forEach((r) => { mapa[r.id] = r; });
        await setDoc(doc(db, COL, "demorasViajes"), { mapa, importadoMs: Date.now(), importadoPor: por, filas: term.length }, { merge: true });
        est.viajes = { ...est.viajes, ...mapa };
      }
      if (pend.length) {
        const datos = { texto, filas: pend.length, importadoMs: Date.now(), importadoEn: serverTimestamp(), importadoPor: por };
        await setDoc(doc(db, COL, "demoras"), datos);
        est.textos.demoras = texto; est.meta.demoras = { ...datos, importadoEn: null };
      }
    } catch (e) {
      console.error("atencionCliente: no se pudo guardar seguimiento", e);
      return { ok: false, msg: "No se pudo guardar: " + e.message };
    }
    recalcular();
    const partes = [];
    if (pend.length) partes.push(`${pend.length} pendientes (reemplazan a los anteriores)`);
    if (desc.length) partes.push(`${term.length} terminados (${nuevos} nuevos)`);
    if (antes) partes.push(`${antes} terminados con cita antes del ${CORTE_CITA_TXT} ignorados`);
    return { ok: true, msg: `Listo: ${partes.join(", ")}.` };
  }
  // Tabla de viajes: solo se guardan los de cajas que están en Demoras (la tabla trae todos los clientes).
  async function guardarViajesLiq(vjs) {
    const rems = new Set(est.demoras.map((r) => remNorm(r.remolque)));
    const mios = vjs.filter((v) => rems.has(remNorm(v.remolque)) || (v.remolque2 && rems.has(remNorm(v.remolque2))));
    if (!mios.length) return { ok: false, msg: `Se reconocieron ${vjs.length} viajes, pero ninguno es de una caja que esté en Demoras LW. Pega primero Pendientes/Terminados.` };
    const liq = {}; mios.forEach((v) => { liq[v.viaje] = v; });
    const nuevos = mios.filter((v) => !(est.liq || {})[v.viaje]).length;
    try {
      await setDoc(doc(db, COL, "demorasLiq"), { mapa: liq, filas: Object.keys({ ...(est.liq || {}), ...liq }).length, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } }, { merge: true });
      est.liq = { ...(est.liq || {}), ...liq };
    } catch (e) {
      console.error("atencionCliente: no se pudieron guardar los viajes", e);
      return { ok: false, msg: "No se pudo guardar: " + e.message };
    }
    return { ok: true, msg: `Listo: ${mios.length} viajes de cajas LW (${nuevos} nuevos, con kms y liquidación); ${vjs.length - mios.length} de otros clientes ignorados.` };
  }
  async function guardarParada(u, idx) {
    const clave = `${u.remolque}|${u.carro}`;
    const mapa = { ...est.paradas, [clave]: idx };
    try {
      await setDoc(doc(db, COL, "paradas"), { mapa, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } });
      est.paradas = mapa; recalcular(); pintar();
    } catch (e) { alertaSuave("No se pudo guardar la parada: " + e.message); }
  }
  function alertaSuave(t) { const m = cuerpo.querySelector(".ac-msg"); if (m) { m.className = "ac-msg err"; m.textContent = t; } else console.warn(t); }

  function cajaPegado(tipo) {
    const m = est.meta[tipo];
    const info = m ? `Último pegado: ${fmtFH(m.importadoMs)}${m.importadoPor && m.importadoPor.nombre ? " por " + esc(m.importadoPor.nombre) : ""} · ${m.filas} renglones` : "Aún no se ha pegado esta tabla.";
    return `<div class="ac-paste">⤓ Copia la tabla de <b>${TABLAS[tipo].titulo}</b> en Adrematasa (con encabezados) y pégala aquí. ${info}
      <textarea data-pegar="${tipo}" placeholder="Clic aquí y Ctrl+V"></textarea><div class="ac-msg"></div></div>`;
  }
  function conectarPegado() {
    cuerpo.querySelectorAll("textarea[data-pegar]").forEach((ta) => ta.addEventListener("paste", (ev) => {
      ev.preventDefault();
      const tipo = ta.dataset.pegar;
      const texto = (ev.clipboardData || window.clipboardData).getData("text/plain");
      const msg = ta.parentElement.querySelector(".ac-msg");
      msg.className = "ac-msg"; msg.textContent = "Guardando…";
      guardarPegado(tipo, texto).then((r) => {
        if (r.ok) { pintar(); const m2 = cuerpo.querySelector(`textarea[data-pegar="${tipo}"]`)?.parentElement.querySelector(".ac-msg"); if (m2) { m2.className = "ac-msg ok"; m2.textContent = r.msg; } }
        else { msg.className = "ac-msg err"; msg.textContent = r.msg; }
      });
    }));
  }

  function pintar() {
    raiz.querySelectorAll(".ac-tab").forEach((b) => b.classList.toggle("on", b.dataset.t === est.tab));
    raiz.classList.toggle("ancho", est.tab === "demoras");
    const f = { resumen: vistaResumen, despacho: vistaDespacho, transito: vistaTransito, cliente: vistaCliente, demoras: vistaDemoras }[est.tab];
    cuerpo.innerHTML = f();
    conectarPegado();
    conectar();
  }

  // ------------------------------------------------------------ DEMORAS LW
  const capDe = (r) => {
    const c = est.captura[r.clave] || {};
    return { factura: c.factura != null ? c.factura : (r.facturaPegada || ""), revisado: !!c.revisado, estatus: c.estatus || ESTATUS_DEMORA[0], obs: c.obs || "",
      corr: c.corr || null, sinAjuste: !!c.sinAjuste };
  };
  async function guardarCaptura(clave, cambios) {
    const actual = { ...(est.captura[clave] || {}), ...cambios };
    est.captura[clave] = actual;
    try {
      await setDoc(doc(db, COL, "demorasCaptura"), { mapa: { [clave]: actual }, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } }, { merge: true });
    } catch (e) { alertaSuave("No se pudo guardar: " + e.message); }
  }
  async function guardarParametros() {
    try {
      await setDoc(doc(db, COL, "demorasParametros"), { mapa: est.paramDem, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } });
    } catch (e) { alertaSuave("No se pudieron guardar los parámetros: " + e.message); }
  }
  // Factura en lote (2026-12-30): una sola escritura con todas las cajas seleccionadas.
  async function guardarFacturaVarias(claves, factura) {
    const mapa = {};
    claves.forEach((cl) => { mapa[cl] = { ...(est.captura[cl] || {}), factura }; });
    try {
      await setDoc(doc(db, COL, "demorasCaptura"), { mapa, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } }, { merge: true });
      Object.assign(est.captura, mapa); return true;
    } catch (e) { alertaSuave("No se pudo guardar la factura: " + e.message); return false; }
  }
  // Solo cuentan las seleccionadas que se ven con los filtros actuales.
  function barraSeleccion(ver) {
    const sel = ver.filter((x) => est.selDem.has(x.r.clave)), n = sel.length;
    if (!n) return "";
    const conOtra = sel.filter((x) => String(x.k.factura || "").trim()).length, s = n === 1 ? "" : "s";
    return `<div class="ac-selbar"><b>☑ ${n} caja${s} seleccionada${s}</b>
      <label>No. factura <input class="ac-in" data-sel-fact placeholder="Escribir…" value="${esc(est.selFact || "")}"></label>
      <button class="ac-btn xls" data-sel-aplicar>Aplicar a ${n}</button>
      <button class="ac-btn" data-sel-borrar title="Deja vacío el No. factura de las seleccionadas">Quitar factura</button>
      <button class="ac-btn" data-sel-limpiar>✕ Deseleccionar</button>
      <span class="ac-sub">Total seleccionado ${pesos(sel.reduce((a, x) => a + x.c.totalGen, 0))}${conOtra ? ` · ⚠ ${conOtra} ya tiene${conOtra === 1 ? "" : "n"} factura: se reemplaza` : ""}</span>
      <span class="ac-msg" data-sel-msg></span></div>`;
  }
  const COLS_DEM = [["sel", ""], ["factura", "No. factura"], ["revisado", "Revisado"], ["talon", "Talón"], ["remolque", "Remolque"], ["unidad", "Unidad"], ["destino", "Destino"], ["orden", "OC"], ["clienteDest", "Cliente"], ["etapa", "Etapa"],
    ["cita", "Cita"], ["entrada", "Entrada"], ["salida", "Salida"], ["horas", "Horas patio", 1], ["ex", "Horas a facturar", 1], ["demoras", "Demoras", 1], ["diesel", "Diésel", 1], ["total", "Total patio", 1],
    ["transito", "Tránsito", 1, "d"], ["arribo", "Arribo", 0, "d"], ["puntualidad", "Puntualidad", 0, "d"], ["encliente", "En cliente", 1, "d"], ["exC", "Horas a cobrar", 1, "d"], ["estadia", "Estadía", 1, "d"],
    ["totalGen", "Total", 1], ["estatus", "Estatus"], ["obs", "Observaciones"]];
  const ORDEN_ETAPA = { patio: 0, salio: 1, transito: 1, cliente: 2, descargada: 3 };
  // "01/12/2026 02:36 p. m." → "01/12 14:36"; "08/12/2026" → "08/12/26"
  function corta(t) {
    const ms = msTexto(t); if (ms == null) return t || "";
    const d = new Date(ms), con = /\d:\d/.test(t);
    return con ? `${dd(d.getDate())}/${dd(d.getMonth() + 1)} ${dd(d.getHours())}:${dd(d.getMinutes())}` : `${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}`;
  }
  function valorOrden(x, col) {
    const { r, c, k, d } = x;
    switch (col) {
      case "talon": return String(r.talon || "");
      case "etapa": return ORDEN_ETAPA[d.etapa];
      case "transito": return d.transito ?? -1;
      case "arribo": return msTexto(r.arribo) ?? 9e15;
      case "puntualidad": return d.puntualidad ?? -1e9;
      case "encliente": return d.enCliente ?? -1;
      case "factura": return String(k.factura || "");
      case "revisado": return k.revisado ? 1 : 0;
      case "remolque": return num(r.remolque) ?? r.remolque;
      case "unidad": return num(r.unidad) ?? (r.unidad ? r.unidad : -1);
      case "destino": return norm(r.destino);
      case "orden": return String(x.ov.orden || "");
      case "clienteDest": return norm(x.ov.cliente);
      case "cita": return msTexto(r.cita) ?? 0;
      case "entrada": return msTexto(r.entrada) ?? 0;
      case "salida": return msTexto(r.salida) ?? 9e15;
      case "horas": return r.horas ?? 0;
      case "estatus": return k.estatus;
      case "obs": return norm(k.obs);
      default: return c[col] ?? 0;
    }
  }
  function ordenarDem(arr) {
    const { col, dir } = est.ordenDem; if (!col) return arr;
    return arr.sort((a, b) => {
      const va = valorOrden(a, col), vb = valorOrden(b, col);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va).localeCompare(String(vb), "es", { numeric: true }) * dir;
    });
  }
  // Aplica las correcciones capturadas (salida / arribo / descargado) sobre el renglón pegado.
  function conCorrecciones(r0, corr) {
    if (!corr) return r0;
    const r = { ...r0, original: r0 };
    ["salida", "arribo", "descargado"].forEach((f) => { if (corr[f] != null) r[f] = corr[f]; });
    if (corr.arribo != null) r.puntualidad = null; // se recalcula con el arribo corregido
    if (corr.salida != null) {
      const e = msTexto(r.entrada), s2 = msTexto(r.salida);
      if (e != null && s2 != null) r.horas = Math.max(0, Math.round((s2 - e) / 36e5));
    }
    return r;
  }
  // Orden LW de la caja: misma llave remolque + día de cita; si no, el mismo remolque con cita a ±3 días ("por revisar").
  const diaClave = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${dd(d.getMonth() + 1)}${dd(d.getDate())}`; };
  const remNorm = (x) => String(x || "").trim().replace(/^0+/, "");
  function ordenDe(r) {
    const cita = msTexto(r.cita), rem = remNorm(r.remolque); if (!rem) return null;
    if (cita == null) {
      // Caja en patio sin cita en Adrematasa: la orden del correo con cita después de su entrada (la más próxima).
      const ent = msTexto(r.entrada); if (ent == null || r.salida) return null;
      let prox = null;
      Object.entries(est.ordenes).forEach(([oid, o]) => {
        const mc = msTexto(o.cita || o.fechaCita);
        if (remNorm(o.remolque) === rem && mc != null && mc >= ent - 864e5 && (!prox || mc < prox.mc)) prox = { id: oid, o, mc };
      });
      return prox ? { id: prox.id, o: prox.o, estado: "sincita" } : null;
    }
    const id = `${rem}_${diaClave(cita)}`;
    if (est.ordenes[id]) return { id, o: est.ordenes[id], estado: "ok" };
    let mejor = null;
    Object.entries(est.ordenes).forEach(([oid, o]) => {
      if (remNorm(o.remolque) !== rem) return;
      const mc = msTexto(o.cita || o.fechaCita); if (mc == null) return;
      const dif = Math.abs(mc - cita); if (dif <= 3 * 864e5 && (!mejor || dif < mejor.dif)) mejor = { id: oid, o, dif };
    });
    return mejor ? { id: mejor.id, o: mejor.o, estado: "rev" } : null;
  }
  // OC del cliente (Nota de Pedido / PO Walmart) leída de la factura o del PDF "OC CAJA" (2026-12-21).
  // La "O.C" que escribe LW en el correo (o.orden) es su ORDEN interna: solo se muestra como referencia.
  const ocOrden = (o) => (o && o.ocCliente) || "";
  // Viaje / kms / liquidación (tabla de viajes de Adrematasa, sin encabezados; 2026-12-23).
  // Liga: mismo remolque (Remolque 1 o 2) y misma unidad; si hay varios, el que empieza más cerca
  // después de la entrada a patio. Remolque igual con otra unidad → "por revisar".
  function viajeDe(r) {
    const rem = remNorm(r.remolque); if (!rem) return null;
    const ent = msTexto(r.entrada) ?? msTexto(r.cita), uni = remNorm(r.unidad);
    let mejor = null;
    Object.values(est.liq || {}).forEach((v) => {
      if (remNorm(v.remolque) !== rem && remNorm(v.remolque2) !== rem) return;
      const ini = msTexto(v.inicio); if (ent != null && ini != null && ini < ent - 2 * 864e5) return; // viaje anterior de esa caja
      const mismaU = !uni || !v.unidad || remNorm(v.unidad) === uni;
      const dif = ini != null && ent != null ? ini - ent : 9e15;
      const sc = (mismaU ? 0 : 1e16) + dif;
      if (!mejor || sc < mejor.sc) mejor = { sc, v: { ...v, estado: mismaU ? "ok" : "rev" } };
    });
    return mejor ? mejor.v : null;
  }
  const clienteOrden = (o) => (o && (o.clienteFactura || o.clienteCorreo)) || "";
  function filaDem(r0) {
    const p = est.paramDem, k = capDe(r0), r = conCorrecciones(r0, k.corr);
    const d = destinoDemora(r, est.meta.demoras && est.meta.demoras.importadoMs);
    // Salida anticipada: horas entre el arribo y la cita, si pasan la tolerancia.
    const arr = msTexto(r.arribo), cita = msTexto(r.cita);
    const ant = arr != null && cita != null && cita > arr ? Math.round((cita - arr) / 36e5) : 0;
    const anticipada = ant > (p.tolAnticipada ?? 3);
    const suma = anticipada && !k.sinAjuste ? ant : 0;
    const base = calcularDemora(r, p);
    const c = suma ? calcularDemora({ ...r, horas: (r.horas ?? 0) + suma }, p) : base;
    const e = calcularEstadia(d, p);
    const ord = ordenDe(r), cr = k.corr || {};
    const ov = { orden: cr.orden != null ? cr.orden : ocOrden(ord && ord.o), cliente: cr.cliente != null ? cr.cliente : clienteOrden(ord && ord.o),
      ordenCorr: cr.orden != null, clienteCorr: cr.cliente != null };
    const vj = viajeDe(r);
    return { r, k, d, ord, ov, vj, c: { ...c, ...e, totalGen: c.total + e.estadia, ant, anticipada, suma, horasCalc: (r.horas ?? 0) + suma, recuperado: c.total - base.total } };
  }
  // Resumen por cliente: cuánto suma en patio (demoras + diésel) y en destino (estadía).
  const SIN_CLIENTE = "Sin cliente (sin correo)";
  function resumenClientes(arr) {
    const m = {};
    arr.forEach((x) => {
      const n = (x.ov && x.ov.cliente) || SIN_CLIENTE;
      const g = m[n] || (m[n] = { cliente: n, cajas: 0, conCobro: 0, patio: 0, cPatio: 0, estadia: 0, cDest: 0, total: 0 });
      g.cajas++; if (x.c.totalGen > 0) g.conCobro++;
      g.patio += x.c.total; if (x.c.total > 0) g.cPatio++;
      g.estadia += x.c.estadia; if (x.c.estadia > 0) g.cDest++;
      g.total += x.c.totalGen;
    });
    return Object.values(m).sort((a, b) => b.total - a.total || b.cajas - a.cajas);
  }
  const COLOR_PAT = "#c0652a", COLOR_DST = "#2f6f8f";
  function vistaAnalisis(filas) {
    const rs = resumenClientes(filas), gran = rs.reduce((s, g) => s + g.total, 0), max = rs.length ? rs[0].total || 1 : 1;
    const sum = (k) => rs.reduce((s, g) => s + g[k], 0), pct = (v) => gran ? Math.round((v / gran) * 100) : 0;
    const top = rs[0], sig = rs.find((g) => g !== top && g.cliente !== SIN_CLIENTE);
    const celda = (n, v) => v ? `<span class="des">${n} caja${n === 1 ? "" : "s"}</span>${pesos(v)}` : "—";
    return `<div class="ac-ana">
      <div class="ac-ana-h"><b>📊 Análisis por cliente</b><span class="ac-sub">${filas.length} cajas con los filtros de arriba (mes, etapa, cobro) · Total ${pesos(gran)}</span></div>
      ${top && gran ? `<div class="ac-ana-ins"><b>${esc(top.cliente)}</b> genera el <b>${pct(top.total)}%</b> de las demoras (${pesos(top.total)} en ${top.conCobro} de ${top.cajas} cajas)${top.estadia ? `: ${pesos(top.patio)} en patio y ${pesos(top.estadia)} en destino` : ", todo en patio"}.${sig ? ` Le sigue ${esc(sig.cliente)} con ${pct(sig.total)}%.` : ""}</div>` : '<div class="ac-ana-ins">Sin demoras que cobrar con estos filtros.</div>'}
      <div class="ac-ana-est">
        <div><i style="background:${COLOR_PAT}"></i>Patio · demoras + diésel<b>${pesos(sum("patio"))}</b><span>${sum("cPatio")} caja${sum("cPatio") === 1 ? "" : "s"} · ${pct(sum("patio"))}%</span></div>
        <div><i style="background:${COLOR_DST}"></i>Destino · estadía<b>${pesos(sum("estadia"))}</b><span>${sum("cDest")} caja${sum("cDest") === 1 ? "" : "s"} · ${pct(sum("estadia"))}%</span></div>
        <div><i style="background:#2c1e0f"></i>Total<b>${pesos(gran)}</b><span>${rs.filter((g) => g.total > 0).length} clientes con cobro</span></div></div>
      <div class="ac-scroll ana"><table class="ac-dem ac-ana-t"><thead><tr><th>#</th><th>Cliente</th><th class="n">Cajas</th><th style="min-width:180px">Patio y destino</th><th class="n">Patio</th><th class="n">Destino</th><th class="n">Total</th><th class="n">%</th></tr></thead>
      <tbody>${rs.map((g, i) => `<tr data-ana-cli="${esc(g.cliente)}" class="${est.clienteDem === g.cliente ? "marca" : ""}"><td>${i + 1}</td><td><b>${esc(g.cliente)}</b></td><td class="n">${g.cajas}${g.conCobro !== g.cajas ? `<span class="des">${g.conCobro} con cobro</span>` : ""}</td>
        <td><div class="ac-bar" title="Patio: ${pesos(g.patio)}&#10;Destino: ${pesos(g.estadia)}">${g.patio ? `<i style="width:${(g.patio / max) * 100}%;background:${COLOR_PAT}"></i>` : ""}${g.estadia ? `<i style="width:${(g.estadia / max) * 100}%;background:${COLOR_DST}"></i>` : ""}</div></td>
        <td class="n">${celda(g.cPatio, g.patio)}</td><td class="n">${celda(g.cDest, g.estadia)}</td><td class="n"><b>${pesos(g.total)}</b></td><td class="n">${pct(g.total)}%</td></tr>`).join("")}
      <tr><td></td><td><b>Total</b></td><td class="n"><b>${filas.length}</b></td><td></td><td class="n"><b>${pesos(sum("patio"))}</b></td><td class="n"><b>${pesos(sum("estadia"))}</b></td><td class="n"><b>${pesos(gran)}</b></td><td class="n">100%</td></tr></tbody></table></div>
      <div class="ac-sub" style="margin-top:6px">Clic en un cliente para ver solo sus cajas en la tabla.${est.clienteDem ? ` Filtrando: <b>${esc(est.clienteDem)}</b> <span class="ac-chip" data-ana-quitar>✕ quitar</span>` : ""}</div></div>`;
  }
  const paraExcel = (r) => { const c = capDe(r); return c.revisado && !String(c.factura).trim(); };
  function vistaDemoras() {
    const p = est.paramDem, xs = est.demoras;
    const par = `<div class="ac-par">
      <div><label>Horas libres (patio)</label><input type="number" min="0" step="1" data-par="horasLibres" value="${p.horasLibres}"></div>
      <div><label>Demoras ($ por cada 24 h)</label><input type="number" min="0" step="0.01" data-par="demora" value="${p.demora}"></div>
      <div><label>Diésel (litros por hora)</label><input type="number" min="0" step="0.1" data-par="litrosHora" value="${p.litrosHora}"></div>
      <div><label>Precio diésel ($/litro)</label><input type="number" min="0" step="0.01" data-par="precioDiesel" value="${p.precioDiesel}"></div>
      <div class="ac-par-sep"></div>
      <div><label>Horas libres (descarga)</label><input type="number" min="0" step="1" data-par="horasLibresDesc" value="${p.horasLibresDesc}"></div>
      <div><label>Estadía destino ($ por cada 24 h)</label><input type="number" min="0" step="0.01" data-par="estadiaDia" value="${p.estadiaDia}"></div>
      <div class="ac-par-sep"></div>
      <div><label>Salida anticipada: tolerancia (h)</label><input type="number" min="0" step="1" data-par="tolAnticipada" value="${p.tolAnticipada}"></div></div>`;
    const nTerm = Object.keys(est.viajes).length, mt = est.meta.demorasTerm;
    const cajas = cajaPegado("demoras").replace("Último pegado:", "Pendientes: último pegado").replace("y pégala aquí.", `y pégala aquí. Pendientes reemplaza a los pendientes; Terminados se va acumulando. Solo cuentan citas del <b>${CORTE_CITA_TXT}</b> en adelante..`)
      .replace(/(<textarea)/, `<span class="ac-sub" style="display:block;margin-top:2px">Terminados guardados: ${nTerm}${mt && mt.importadoMs ? ` · último pegado ${fmtFH(mt.importadoMs)}${mt.importadoPor && mt.importadoPor.nombre ? " por " + esc(mt.importadoPor.nombre) : ""}` : ""}</span>$1`);
    if (!xs.length) return cajas + par;
    const meses = [...new Set(xs.map((r) => mesDe(r.cita || r.entrada)).filter(Boolean))].sort().reverse();
    const todas = xs.filter((r) => !est.mesDem || mesDe(r.cita || r.entrada) === est.mesDem).map(filaDem);
    const porEtapa = (e) => todas.filter((x) => (e === "anticipada" ? x.c.anticipada : e === "transito" ? ["transito", "salio"].includes(x.d.etapa) : x.d.etapa === e));
    const filas = est.etapaDem === "todas" ? todas : porEtapa(est.etapaDem);
    const grupos = {
      todas: filas,
      revisadas: filas.filter((x) => x.k.revisado && !String(x.k.factura).trim()),
      pendientes: filas.filter((x) => !x.k.revisado && !String(x.k.factura).trim()),
      facturadas: filas.filter((x) => String(x.k.factura).trim())
    };
    const enGrupo = grupos[est.filtroDem] || filas;
    const ver = ordenarDem(enGrupo.filter((x) => !est.clienteDem || ((x.ov && x.ov.cliente) || SIN_CLIENTE) === est.clienteDem));
    const tot = (arr, k = "totalGen") => arr.reduce((s, x) => s + x.c[k], 0);
    const chip = (id, t) => `<span class="ac-chip ${est.filtroDem === id ? "on" : ""}" data-fdem="${id}">${t} · ${grupos[id].length}</span>`;
    const chipE = (id, t, n) => `<span class="ac-chip ${est.etapaDem === id ? "on" : ""}" data-edem="${id}">${t} · ${n}</span>`;
    const vista = xs.some((r) => r.vista);
    const pu = (v) => v == null ? "—" : v <= 0 ? `<span class="ac-pu ok">${v < 0 ? Math.abs(v) + " h antes" : "A tiempo"}</span>` : `<span class="ac-pu tarde">${v} h tarde</span>`;
    return `${cajas}${par}
      <div class="ac-formula"><b>Cálculo (solo patio):</b> Horas a facturar = Horas patio − ${p.horasLibres}. Demoras = Horas a facturar ÷ 24 × ${pesos(p.demora)} (proporcional: días completos + la fracción; p. ej. 25 h = 1 día + 1 h = ${pesos(p.demora * 25 / 24)}). Diésel = Horas a facturar × ${p.litrosHora} L × ${pesos(p.precioDiesel)} (proporcional). Total = Demoras + Diésel. "Se reagendó" es solo informativo. <b>Salida anticipada:</b> si llegó al cliente más de ${p.tolAnticipada} h antes de la cita, esas horas se suman a patio. Doble clic en una fila para ver el registro y corregir fechas (✎).
        <br><b>Destino:</b> En cliente = Arribo hasta Descargado, o hasta la hora del reporte si sigue sin descargar ("en curso"). Horas a cobrar = horas desde el arribo (o desde la cita, si llegó antes) − ${p.horasLibresDesc}. Estadía = Horas a cobrar ÷ 24 × ${pesos(p.estadiaDia)} (proporcional: días completos + la fracción). Tránsito y puntualidad son informativos. <b>Total = Patio + Estadía.</b>${vista ? "" : ' <span style="color:var(--wa)">Este pegado es el formato anterior: para ver tránsito y destino pega la <b>Vista general</b> de Adrematasa.</span>'}</div>
      <div class="ac-kpis">
        <div class="ac-k"><b>${porEtapa("patio").length}</b><span>En patio</span></div>
        <div class="ac-k"><b>${porEtapa("transito").length}</b><span>En tránsito</span></div>
        <div class="ac-k"><b>${porEtapa("cliente").length}</b><span>En cliente</span></div>
        <div class="ac-k"><b>${+filas.reduce((s, x) => s + x.c.dias, 0).toFixed(1)} · ${+filas.reduce((s, x) => s + x.c.diasC, 0).toFixed(1)}</b><span>Días patio · días destino</span></div>
        <div class="ac-k"><b>${pesos(tot(filas, "total"))}</b><span>Patio (demoras + diésel)</span></div>
        <div class="ac-k"><b>${pesos(tot(filas, "estadia"))}</b><span>Estadía en destino</span></div>
        <div class="ac-k"><b>${pesos(tot(filas, "recuperado"))}</b><span>Salida anticipada · ${filas.filter((x) => x.c.suma).length} cajas</span></div>
        <div class="ac-k w"><b>${grupos.revisadas.length}</b><span>Revisadas sin factura · ${pesos(tot(grupos.revisadas))}</span></div>
        <div class="ac-k"><b>${pesos(tot(filas))}</b><span>Total (patio + destino)</span></div>
      </div>
      <div class="ac-card ${est.fullDem ? "full" : ""}" data-card-dem>
      <div class="ac-filtro"><span class="ac-sub" style="width:44px">Mes</span><select class="ac-btn" data-mes-dem><option value="">Todos los meses</option>${meses.map((m) => `<option value="${m}" ${m === est.mesDem ? "selected" : ""}>${mesTxt(m)}</option>`).join("")}</select>
        ${(() => { const usadas = new Set(todas.map((x) => x.ord && x.ord.id).filter(Boolean)); const sin = Object.entries(est.ordenes).filter(([id, o]) => !usadas.has(id) && (msTexto(o.cita || o.fechaCita) ?? 0) >= CORTE_CITA && (!est.mesDem || mesDe(o.cita || o.fechaCita) === est.mesDem));
          const nOrd = todas.filter((x) => x.ord).length;
          return `<span class="ac-sub" title="Órdenes de LW capturadas desde Outlook">· Órdenes LW: ${nOrd} de ${todas.length} cajas vinculadas</span>${sin.length ? `<span class="ac-sub" style="color:var(--wa)" title="${esc(sin.map(([, o]) => `${o.remolque} · OC ${o.ocCliente || "?"} (orden LW ${o.orden}) · cita ${o.cita || o.fechaCita}`).join("\n"))}">· ${sin.length} orden${sin.length === 1 ? "" : "es"} sin viaje todavía</span>` : ""}`; })()}
        ${est.antesDem ? `<span class="ac-sub">· ${est.antesDem} con cita antes del ${CORTE_CITA_TXT} fuera</span>` : ""}
        ${est.ignoradosDem ? `<span class="ac-sub" title="Registros de Pendientes sin descargar cuyo estatus ya no es patio, tránsito ni arribo (p. ej. PROGRAMADO EXPORTACION de 2023).">· ${est.ignoradosDem} registro${est.ignoradosDem === 1 ? "" : "s"} viejo${est.ignoradosDem === 1 ? "" : "s"} de Pendientes ignorado${est.ignoradosDem === 1 ? "" : "s"}</span>` : ""}</div>
      <div class="ac-filtro"><span class="ac-sub" style="width:44px">Etapa</span>${chipE("todas", "Todas", todas.length)}${chipE("patio", "En patio", porEtapa("patio").length)}${chipE("transito", "En tránsito", porEtapa("transito").length)}${chipE("cliente", "En cliente", porEtapa("cliente").length)}${chipE("descargada", "Descargadas", porEtapa("descargada").length)}${chipE("anticipada", "Salida anticipada", todas.filter((x) => x.c.anticipada).length)}</div>
      <div class="ac-filtro"><span class="ac-sub" style="width:44px">Cobro</span>${chip("todas", "Todas")}${chip("revisadas", "Revisadas sin factura")}${chip("pendientes", "Pendientes de revisar")}${chip("facturadas", "Facturadas")}
        <div class="ac-acc"><div class="ac-acc-bt"><button class="ac-btn xls" data-xls ${est.demoras.filter(paraExcel).length ? "" : "disabled"}>⬇ Excel (${est.demoras.filter(paraExcel).length})</button>
        <button class="ac-btn ${est.analisisDem ? "on" : ""}" data-ana>${est.analisisDem ? "✕ Cerrar análisis" : "📊 Análisis por cliente"}</button>
        <button class="ac-btn ac-full-btn" data-full>${est.fullDem ? "✕ Cerrar pantalla completa" : "⤢ Pantalla completa"}</button></div>
        <span class="ac-sub">El Excel descarga solo las revisadas sin factura (renglones en verde).</span></div></div>
      ${est.analisisDem ? vistaAnalisis(enGrupo) : est.clienteDem ? `<div class="ac-filtro"><span class="ac-sub">Cliente: <b>${esc(est.clienteDem)}</b></span> <span class="ac-chip" data-ana-quitar>✕ quitar</span></div>` : ""}
      ${barraSeleccion(ver)}
      <div class="ac-scroll"><table class="ac-dem">
        <thead><tr class="grp"><th colspan="10"></th><th colspan="8" class="pat">Patio · se cobra</th><th colspan="6" class="dst">Destino · se cobra estadía</th><th colspan="3"></th></tr>
        <tr>${COLS_DEM.map(([id, t, n, cl]) => id === "sel" ? `<th class="ac-selc">${(() => { const m = ver.filter((x) => est.selDem.has(x.r.clave)).length; return `<input type="checkbox" class="ac-chk" data-sel-todos title="Seleccionar las ${ver.length} cajas visibles" ${ver.length && m === ver.length ? "checked" : ""} data-parcial="${m && m < ver.length ? 1 : ""}">`; })()}</th>` : `<th class="ord ${n ? "n" : ""} ${cl || ""} ${est.ordenDem.col === id ? "on" : ""}" data-ord="${id}">${t}<span class="fl">${est.ordenDem.col === id ? (est.ordenDem.dir > 0 ? "▲" : "▼") : ""}</span></th>`).join("")}</tr></thead>
        <tbody>${ver.map(({ r, c, k, d, ord, ov }) => `<tr class="${paraExcel(r) ? "xl" : ""} ${est.selDem.has(r.clave) ? "sel" : ""} ${est.filaMarcada === r.clave ? "marca" : ""}" data-clave="${esc(r.clave)}">
          <td class="ac-selc"><input type="checkbox" class="ac-chk" data-sel ${est.selDem.has(r.clave) ? "checked" : ""} aria-label="Seleccionar caja ${esc(r.remolque)}"></td>
          <td><input class="ac-in" data-cap="factura" value="${esc(k.factura)}" placeholder="Capturar…"></td>
          <td><button class="ac-sw ${k.revisado ? "on" : ""}" data-sw aria-label="Revisado"><i></i></button></td>
          <td>${r.talon ? esc(r.talon) : '<span class="ac-sub">—</span>'}</td>
          <td><b>${esc(r.remolque)}</b>${r.cliente && !/lamb/i.test(r.cliente) ? `<span class="des">${esc(r.cliente)}</span>` : ""}</td>
          <td>${esc(r.unidad)}</td>
          <td class="dst">${esc(r.destino || "—")}</td>
          <td>${ov.ordenCorr ? `<b>${esc(ov.orden || "—")}</b> <span class="ac-corr" title="OC corregida${ocOrden(ord && ord.o) ? " · PDF: " + esc(ocOrden(ord.o)) : ""}">✎</span>${ord ? `<span class="des">orden LW ${esc(ord.o.orden || "—")}</span>` : ""}` : ord ? `${ov.orden ? `<b>${esc(ov.orden)}</b>` : '<span class="ac-sub" style="color:var(--wa)" title="El correo no traía la factura ni el PDF de la OC. Se puede capturar con doble clic.">Falta OC</span>'}<span class="des" title="Orden interna de LW (la que escriben como O.C en el correo)">orden LW ${esc(ord.o.orden || "—")}</span>${ord.estado === "rev" ? `<span class="des ac-ant" title="La cita del correo no es la misma que la de Adrematasa (¿se reagendó?)">por revisar · cita correo ${esc(corta(ord.o.cita || ord.o.fechaCita))}</span>` : ord.estado === "sincita" ? `<span class="des" title="Adrematasa todavía no trae cita; se tomó la del correo">cita del correo ${esc(corta(ord.o.cita || ord.o.fechaCita))}</span>` : ""}` : '<span class="ac-sub">Sin correo</span>'}</td>
          <td class="dst">${ov.cliente ? esc(ov.cliente) : '<span class="ac-sub">—</span>'}${ov.clienteCorr ? ` <span class="ac-corr" title="Cliente corregido${ord && clienteOrden(ord.o) ? " · correo/factura: " + esc(clienteOrden(ord.o)) : ""}">✎</span>` : ""}</td>
          <td><span class="ac-et ${ETAPAS_DEM[d.etapa][1]}">${ETAPAS_DEM[d.etapa][0]}</span></td>
          <td title="${esc(r.cita)}">${esc(r.cita ? corta(r.cita) : "—")}</td>
          <td title="${esc(r.entrada)}">${esc(corta(r.entrada))}</td><td title="${esc(r.salida)}">${r.salida ? esc(corta(r.salida)) : '<span class="ac-sub">En patio</span>'}</td>
          <td class="n">${c.suma ? `<span class="des ac-ant" title="Llegó ${c.ant} h antes de la cita: se suman a patio">+${c.suma} h anticipada</span>${r.horas ?? 0} + ${c.suma}` : c.anticipada ? `<span class="des" title="Ajuste quitado en el registro">${c.ant} h antes · sin ajuste</span>${r.horas ?? "—"}` : (r.horas ?? "—")}${k.corr && k.corr.salida != null ? ' <span class="ac-corr" title="Salida corregida">✎</span>' : ""}</td><td class="n"><b>${c.ex}</b></td>
          <td class="n">${c.ex ? `<span class="des">${diasHoras(c.ex)}</span>${pesos(c.demoras)}` : "—"}</td>
          <td class="n">${c.ex ? `<span class="des">${+c.litros.toFixed(2)} L</span>${pesos(c.diesel)}` : "—"}</td>
          <td class="n"><b>${c.total ? pesos(c.total) : "—"}</b></td>
          <td class="n d">${d.transito == null ? "—" : d.transitoCurso ? `<span class="ac-en">${d.transito} h · en curso</span>${r.faltan ? `<span class="des">faltan ${esc(r.faltan)}</span>` : ""}` : `${d.transito} h`}</td>
          <td class="d" title="${esc(r.arribo)}">${r.arribo ? esc(corta(r.arribo)) : "—"}${k.corr && k.corr.arribo != null ? ' <span class="ac-corr" title="Arribo corregido">✎</span>' : ""}</td>
          <td class="d">${pu(d.puntualidad)}</td>
          <td class="n d">${d.enCliente == null ? "—" : d.clienteCurso ? `<span class="ac-en">${d.enCliente} h · sin descargar</span>` : `${d.enCliente} h`}${k.corr && k.corr.descargado != null ? ' <span class="ac-corr" title="Descarga corregida">✎</span>' : ""}</td>
          <td class="n d">${d.enCliente == null ? "—" : `${d.desdeCita ? `<span class="des" title="Llegó antes de la cita: las horas libres corren desde la cita">desde la cita · ${d.enClienteCobro} h</span>` : ""}<b>${c.exC}</b>`}</td>
          <td class="n d">${c.exC ? `<span class="des">${diasHoras(c.exC)}${d.clienteCurso ? " · en curso" : ""}</span>${pesos(c.estadia)}` : "—"}</td>
          <td class="n"><b>${c.totalGen ? pesos(c.totalGen) : "—"}</b></td>
          <td><select class="ac-sel ${k.estatus === ESTATUS_DEMORA[1] ? "re" : ""}" data-cap="estatus">${ESTATUS_DEMORA.map((e) => `<option ${e === k.estatus ? "selected" : ""}>${e}</option>`).join("")}</select></td>
          <td><input class="ac-in obs" data-cap="obs" value="${esc(k.obs)}" placeholder="Escribir…"></td></tr>`).join("")}
        <tr><td colspan="17"><b>Total (${ver.length})</b></td><td class="n"><b>${pesos(tot(ver, "total"))}</b></td><td colspan="5" class="d"></td><td class="n d"><b>${pesos(tot(ver, "estadia"))}</b></td><td class="n"><b>${pesos(tot(ver))}</b></td><td colspan="2"></td></tr></tbody>
      </table></div></div>`;
  }
  function cargarExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return new Promise((ok, mal) => {
      const sc = document.createElement("script");
      sc.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js";
      sc.onload = () => ok(window.ExcelJS); sc.onerror = () => mal(new Error("No se pudo cargar la librería de Excel"));
      document.head.appendChild(sc);
    });
  }
  // "01/12/2026 02:36 p. m." → fecha de Excel (se guarda como UTC para que no se mueva la hora).
  const fechaExcel = (t) => { const ms = msTexto(t); if (ms == null) return null; const d = new Date(ms); return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes())); };
  // Hoja 2 del Excel: cuánto suma cada cliente en patio y en destino (mismas cajas de la hoja 1).
  function hojaResumen(wb, filas, K, h) {
    const rs = resumenClientes(filas), gran = rs.reduce((s, g) => s + g.total, 0);
    const ws = wb.addWorksheet("Resumen por cliente", { views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 } });
    const enc = ["Cliente", "Cajas", "Cajas", "Importe", "Cajas", "Importe", "Total", "% del total"];
    const NC = enc.length, L = (n) => String.fromCharCode(64 + n), cTot = 7, cPct = 8, CAJAS = [2, 3, 5];
    ws.columns = [40, 8, 8, 16, 8, 16, 17, 11].map((w) => ({ width: w }));
    ws.mergeCells(`A1:${L(NC)}1`); ws.getCell("A1").value = "Demoras Lamb Weston · Resumen por cliente";
    ws.getCell("A1").font = { size: 16, bold: true, color: { argb: K.CAFE } };
    ws.mergeCells(`A2:${L(NC)}2`);
    ws.getCell("A2").value = `Generado el ${dd(h.getDate())}/${dd(h.getMonth() + 1)}/${h.getFullYear()} ${dd(h.getHours())}:${dd(h.getMinutes())} · ${filas.length} cajas de la hoja "Demoras LW" · Total ${pesos(gran)}`;
    ws.getCell("A2").font = { size: 10, color: { argb: K.GRIS } };
    ws.getRow(1).height = 26; ws.getRow(3).height = 6;
    const g = ws.getRow(4), hr = ws.getRow(5);
    ws.mergeCells("C4:D4"); g.getCell(3).value = "Patio · demoras + diésel";
    ws.mergeCells("E4:F4"); g.getCell(5).value = "Destino · estadía";
    hr.values = enc;
    [g, hr].forEach((row, j) => { row.height = j ? 24 : 20; for (let c = 1; c <= NC; c++) { const cel = row.getCell(c);
      cel.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
      cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: j ? K.CAFE : "FF5A4632" } };
      cel.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      if (j) cel.border = { bottom: { style: "medium", color: { argb: K.ORO } } }; } });
    const ini = 6, fin = ini + rs.length - 1, totRow = fin + 1;
    const estilo = (cel, c, extra) => {
      cel.alignment = { vertical: "middle", horizontal: c === 1 ? "left" : CAJAS.includes(c) ? "center" : "right", indent: c === 1 ? 1 : 0 };
      if (c > 1 && !CAJAS.includes(c)) cel.numFmt = c === cPct ? "0.0%" : '"$"#,##0.00';
      Object.assign(cel, extra);
    };
    rs.forEach((x, i) => {
      const row = ws.getRow(ini + i);
      row.values = [x.cliente, x.cajas, x.cPatio, +x.patio.toFixed(2), x.cDest, +x.estadia.toFixed(2), +x.total.toFixed(2),
        { formula: `IF(${L(cTot)}$${totRow}=0,0,${L(cTot)}${ini + i}/${L(cTot)}$${totRow})`, result: gran ? x.total / gran : 0 }];
      row.height = 20;
      for (let c = 1; c <= NC; c++) estilo(row.getCell(c), c, {
        font: { size: 10, color: { argb: K.CAFE }, bold: c === 1 || c === cTot },
        border: { bottom: { style: "thin", color: { argb: K.LIN } } },
        ...(i % 2 === 1 ? { fill: { type: "pattern", pattern: "solid", fgColor: { argb: K.CREMA } } } : {}) });
    });
    const tr = ws.getRow(totRow), keys = { 2: "cajas", 3: "cPatio", 4: "patio", 5: "cDest", 6: "estadia", 7: "total" };
    tr.getCell(1).value = "TOTAL"; tr.height = 22;
    for (let c = 2; c <= NC; c++) {
      tr.getCell(c).value = c === cPct ? { formula: `IF(${L(cTot)}${totRow}=0,0,1)`, result: gran ? 1 : 0 }
        : { formula: `SUM(${L(c)}${ini}:${L(c)}${fin})`, result: +rs.reduce((t, x) => t + x[keys[c]], 0).toFixed(2) };
    }
    for (let c = 1; c <= NC; c++) estilo(tr.getCell(c), c, {
      font: { bold: true, size: 10.5, color: { argb: K.CAFE } },
      fill: { type: "pattern", pattern: "solid", fgColor: { argb: K.TOT } },
      border: { top: { style: "medium", color: { argb: K.CAFE } } } });
    if (rs.length) ws.addConditionalFormatting({ ref: `${L(cTot)}${ini}:${L(cTot)}${fin}`, rules: [{ type: "dataBar", priority: 1, cfvo: [{ type: "min" }, { type: "max" }], color: { argb: "FFE3A57A" }, gradient: false }] });
  }
  async function descargarExcel(boton) {
    const p = est.paramDem;
    const filas = ordenarDem(est.demoras.filter(paraExcel).map(filaDem));
    if (!filas.length) return;
    const t = boton.textContent; boton.textContent = "Generando…"; boton.disabled = true;
    try {
      const ExcelJS = await cargarExcelJS();
      const CAFE = "FF2C1E0F", CREMA = "FFF5F3F0", ORO = "FFB08D57", LIN = "FFE4DDD4", GRIS = "FF7B6F64", TOT = "FFEDE6DC";
      const wb = new ExcelJS.Workbook(); wb.creator = "ADREMATASA Interno"; wb.calcProperties.fullCalcOnLoad = true;
      const ws = wb.addWorksheet("Demoras LW", { views: [{ state: "frozen", ySplit: 4, showGridLines: false }],
        pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 1 } });
      const enc = ["No. factura", "Remolque", "Línea", "OC", "Cliente", "Destino", "Unidad", "Fecha cita", "Entrada", "Salida", "Horas patio", "Horas a facturar", "Días demora", "Demoras", "Litros diésel", "Diésel", "Total patio", "Horas en cliente", "Días estadía", "Estadía destino", "Total", "Estatus", "Observaciones"];
      const NC = enc.length; // 23
      ws.columns = [13, 10, 10, 11, 30, 26, 8, 11, 17, 17, 10, 11, 9, 13, 12, 12, 14, 10, 9, 14, 15, 19, 30].map((w) => ({ width: w }));
      const h = new Date();
      ws.mergeCells("A1:I1"); ws.getCell("A1").value = "Demoras Lamb Weston";
      ws.getCell("A1").font = { size: 16, bold: true, color: { argb: CAFE } };
      ws.mergeCells("A2:I2");
      ws.getCell("A2").value = `Autotransportes Alanis · Generado el ${dd(h.getDate())}/${dd(h.getMonth() + 1)}/${h.getFullYear()} ${dd(h.getHours())}:${dd(h.getMinutes())} · ${filas.length} caja${filas.length === 1 ? "" : "s"} revisada${filas.length === 1 ? "" : "s"} sin factura`;
      ws.getCell("A2").font = { size: 10, color: { argb: GRIS } };
      ws.getRow(1).height = 26; ws.getRow(3).height = 6;
      try {
        const logo = wb.addImage({ base64: LOGO_ALANIS.datos, extension: "jpeg" });
        ws.addImage(logo, { tl: { col: 20.2, row: 0.1 }, ext: { width: 150, height: 44 } });
      } catch (e) { console.warn("Excel: sin logo", e); }
      const hr = ws.getRow(4); hr.values = enc; hr.height = 30;
      hr.eachCell((c) => {
        c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CAFE } };
        c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        c.border = { bottom: { style: "medium", color: { argb: ORO } } };
      });
      const CENTRO = [1, 2, 3, 4, 7, 8, 11, 12, 13, 18, 19], DER = [14, 15, 16, 17, 20, 21], PESOS = [14, 16, 17, 20, 21];
      filas.forEach(({ r, c, k, d, ord, ov }, i) => {
        const fila = ws.getRow(5 + i);
        fila.values = [k.factura || "", r.remolque, r.linea || "", ov.orden ? (/^\d+$/.test(ov.orden) ? num(ov.orden) : ov.orden) : "", ov.cliente, r.destino, r.unidad, fechaExcel(r.cita) || r.cita, fechaExcel(r.entrada) || r.entrada,
          r.salida ? (fechaExcel(r.salida) || r.salida) : "En patio", c.horasCalc, c.ex, +c.dias.toFixed(2), +c.demoras.toFixed(2), +c.litros.toFixed(2), +c.diesel.toFixed(2), +c.total.toFixed(2),
          d.enCliente ?? "", +c.diasC.toFixed(2), +c.estadia.toFixed(2), +c.totalGen.toFixed(2), k.estatus, k.obs || ""];
        fila.height = 20;
        for (let col = 1; col <= NC; col++) {
          const cel = fila.getCell(col);
          cel.font = { size: 10, color: { argb: CAFE } };
          cel.alignment = { vertical: "middle", horizontal: CENTRO.includes(col) ? "center" : DER.includes(col) ? "right" : "left", indent: col >= 22 ? 1 : 0 };
          if (i % 2 === 1) cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CREMA } };
          cel.border = { bottom: { style: "thin", color: { argb: LIN } } };
          if (PESOS.includes(col)) cel.numFmt = '"$"#,##0.00';
          if (col === 15) cel.numFmt = '#,##0.0 "L"';
          if (col === 13 || col === 19) cel.numFmt = "0.00";
          if (col === 9 || col === 10) cel.numFmt = "dd/mm/yyyy hh:mm";
          if (col === 8) cel.numFmt = /\d:\d/.test(r.cita || "") ? "dd/mm/yyyy hh:mm" : "dd/mm/yyyy";
          if (col === 10 && !r.salida) cel.font = { size: 10, italic: true, color: { argb: GRIS } };
          if (col === 21) cel.font = { size: 10, bold: true, color: { argb: CAFE } };
          if (col === 22 && k.estatus === ESTATUS_DEMORA[1]) cel.font = { size: 10, bold: true, color: { argb: "FFB26A00" } };
        }
      });
      const ini = 5, fin = 4 + filas.length, tr = ws.getRow(fin + 1), L = (n) => String.fromCharCode(64 + n);
      tr.getCell(1).value = "TOTAL"; tr.height = 22;
      const SUMAS = { 12: "ex", 13: "dias", 14: "demoras", 15: "litros", 16: "diesel", 17: "total", 19: "diasC", 20: "estadia", 21: "totalGen" };
      Object.entries(SUMAS).forEach(([cs, key]) => {
        const col = +cs, v = filas.reduce((s2, x) => s2 + x.c[key], 0);
        tr.getCell(col).value = { formula: `SUM(${L(col)}${ini}:${L(col)}${fin})`, result: +v.toFixed(2) };
      });
      for (let col = 1; col <= NC; col++) {
        const cel = tr.getCell(col);
        cel.font = { bold: true, size: 10.5, color: { argb: CAFE } };
        cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOT } };
        cel.border = { top: { style: "medium", color: { argb: CAFE } } };
        cel.alignment = { vertical: "middle", horizontal: DER.includes(col) ? "right" : col >= 12 ? "center" : "left" };
        if (PESOS.includes(col)) cel.numFmt = '"$"#,##0.00';
        if (col === 15) cel.numFmt = '#,##0.0 "L"';
      }
      ws.autoFilter = { from: "A4", to: `${L(NC)}${fin}` };
      hojaResumen(wb, filas, { CAFE, CREMA, ORO, LIN, GRIS, TOT }, h);
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a"); a.href = url; a.download = `Demoras_LW_${h.getFullYear()}-${dd(h.getMonth() + 1)}-${dd(h.getDate())}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { alertaSuave(e.message); }
    finally { boton.textContent = t; boton.disabled = false; }
  }
  function conectarDemoras() {
    const st = cuerpo.querySelector("[data-sel-todos]");
    if (st) {
      st.indeterminate = !!st.dataset.parcial;
      st.addEventListener("change", () => {
        cuerpo.querySelectorAll("table.ac-dem tr[data-clave]").forEach((tr) => st.checked ? est.selDem.add(tr.dataset.clave) : est.selDem.delete(tr.dataset.clave));
        setTimeout(pintar, 0);
      });
    }
    const visiblesSel = () => [...cuerpo.querySelectorAll("table.ac-dem tr[data-clave]")].map((tr) => tr.dataset.clave).filter((cl) => est.selDem.has(cl));
    const fi = cuerpo.querySelector("[data-sel-fact]");
    if (fi) {
      fi.addEventListener("input", () => { est.selFact = fi.value; });
      fi.addEventListener("keydown", (ev) => { if (ev.key === "Enter") cuerpo.querySelector("[data-sel-aplicar]").click(); });
    }
    const msgSel = (t) => { const m = cuerpo.querySelector("[data-sel-msg]"); if (m) m.textContent = t; };
    const aplicarLote = async (bt, factura) => {
      const cls = visiblesSel(); if (!cls.length) return;
      bt.disabled = true; msgSel("Guardando…");
      if (await guardarFacturaVarias(cls, factura)) { est.selDem.clear(); est.selFact = ""; setTimeout(pintar, 0); }
      else { bt.disabled = false; msgSel(""); }
    };
    const ap = cuerpo.querySelector("[data-sel-aplicar]");
    if (ap) ap.addEventListener("click", () => {
      const f = (fi ? fi.value : "").trim();
      if (!f) { msgSel("Escribe el No. factura"); if (fi) fi.focus(); return; }
      aplicarLote(ap, f);
    });
    const qb = cuerpo.querySelector("[data-sel-borrar]");
    if (qb) qb.addEventListener("click", () => aplicarLote(qb, ""));
    const lb = cuerpo.querySelector("[data-sel-limpiar]");
    if (lb) lb.addEventListener("click", () => { est.selDem.clear(); setTimeout(pintar, 0); });
    cuerpo.querySelectorAll("[data-fdem]").forEach((el) => el.addEventListener("click", () => { est.filtroDem = el.dataset.fdem; pintar(); }));
    const ms = cuerpo.querySelector("[data-mes-dem]"); if (ms) ms.addEventListener("change", () => { est.mesDem = ms.value; pintar(); });
    cuerpo.querySelectorAll("[data-edem]").forEach((el) => el.addEventListener("click", () => { est.etapaDem = el.dataset.edem; pintar(); }));
    cuerpo.querySelectorAll("[data-par]").forEach((el) => el.addEventListener("change", () => {
      const v = parseFloat(el.value);
      if (!isFinite(v) || v < 0) { el.value = est.paramDem[el.dataset.par]; return; }
      est.paramDem = { ...est.paramDem, [el.dataset.par]: v }; guardarParametros(); pintar();
    }));
    cuerpo.querySelectorAll("[data-xls]").forEach((xb) => xb.addEventListener("click", () => descargarExcel(xb)));
    cuerpo.querySelectorAll("[data-ord]").forEach((th) => th.addEventListener("click", () => {
      const col = th.dataset.ord, o = est.ordenDem;
      est.ordenDem = o.col === col ? (o.dir > 0 ? { col, dir: -1 } : { col: "", dir: 1 }) : { col, dir: 1 };
      pintar();
    }));
    const ab = cuerpo.querySelector("[data-ana]");
    if (ab) ab.addEventListener("click", () => { est.analisisDem = !est.analisisDem; pintar(); });
    cuerpo.querySelectorAll("[data-ana-cli]").forEach((tr) => tr.addEventListener("click", () => { est.clienteDem = est.clienteDem === tr.dataset.anaCli ? "" : tr.dataset.anaCli; pintar(); }));
    cuerpo.querySelectorAll("[data-ana-quitar]").forEach((x) => x.addEventListener("click", () => { est.clienteDem = ""; pintar(); }));
    const fb = cuerpo.querySelector("[data-full]");
    if (fb) fb.addEventListener("click", () => { est.fullDem = !est.fullDem; pintar(); });
    const marcar = (clave) => {
      est.filaMarcada = clave;
      cuerpo.querySelectorAll("tr[data-clave]").forEach((t) => t.classList.toggle("marca", t.dataset.clave === clave));
    };
    cuerpo.querySelectorAll("tr[data-clave]").forEach((tr) => {
      const clave = tr.dataset.clave;
      tr.addEventListener("click", (ev) => {
        const enCampo = ev.target.closest("input,select,button,textarea");
        marcar(enCampo || est.filaMarcada !== clave ? clave : "");
      });
      tr.querySelectorAll("[data-cap]").forEach((el) => el.addEventListener("change", () => {
        guardarCaptura(clave, { [el.dataset.cap]: el.value.trim() }).then(() => { if (el.dataset.cap !== "obs") pintar(); });
      }));
      const sc = tr.querySelector("[data-sel]");
      if (sc) sc.addEventListener("change", () => { sc.checked ? est.selDem.add(clave) : est.selDem.delete(clave); setTimeout(pintar, 0); });
      const sw = tr.querySelector("[data-sw]");
      if (sw) sw.addEventListener("click", () => { const r = est.demoras.find((x) => x.clave === clave); guardarCaptura(clave, { revisado: !capDe(r).revisado }).then(pintar); });
      tr.addEventListener("dblclick", (ev) => {
        if (ev.target.closest("input,select,button,textarea")) return;
        marcar(clave); abrirRegistro(clave);
      });
    });
  }

  // ---- Registro completo (doble click): corregir salida / arribo / descarga
  // "01/12/2026 02:36 p. m." ⇄ "2026-12-01T14:36" (input datetime-local)
  const aLocal = (t) => { const ms = msTexto(t); if (ms == null) return ""; const d = new Date(ms); return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}T${dd(d.getHours())}:${dd(d.getMinutes())}`; };
  const deLocal = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || ""); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : ""; };
  const CAMPOS_CORR = [["salida", "Salida de patio"], ["arribo", "Arribo a cliente"], ["descargado", "Descargado"]];
  const CAMPOS_TXT = [["orden", "OC del cliente", false], ["cliente", "Cliente destino", true]];
  // Clientes ya vistos (correos + correcciones), para sugerirlos al escribir.
  function clientesConocidos() {
    const s = new Set();
    Object.values(est.ordenes).forEach((o) => { const c = clienteOrden(o); if (c) s.add(c); });
    Object.values(est.captura).forEach((k) => { if (k && k.corr && k.corr.cliente) s.add(k.corr.cliente); });
    return [...s].sort();
  }
  function cerrarRegistro() {
    document.querySelectorAll(".ac-modal-fondo").forEach((m) => m.remove());
    if (est.ordenesPendientes) { est.ordenesPendientes = false; pintar(); }
  }
  function abrirRegistro(clave) {
    const r0 = est.demoras.find((x) => x.clave === clave); if (!r0) return;
    cerrarRegistro();
    const k0 = capDe(r0), p = est.paramDem;
    const borr = { corr: { ...(k0.corr || {}) }, sinAjuste: k0.sinAjuste };
    const fondo = document.createElement("div"); fondo.className = "ac-modal-fondo ac";
    const dato = (l, v) => `<div><label>${l}</label><b>${v ? esc(v) : "—"}</b></div>`;
    const calcular = () => {
      const corr = Object.keys(borr.corr).length ? borr.corr : null;
      const prev = est.captura[clave];
      est.captura[clave] = { ...(prev || {}), corr, sinAjuste: borr.sinAjuste };
      const x = filaDem(r0);
      if (prev) est.captura[clave] = prev; else delete est.captura[clave];
      return x;
    };
    const pintarModal = () => {
      const { r, c, d, ord, ov } = calcular(), base = filaDem({ ...r0 });
      const kb = capDe(r0); // lo guardado
      const orig = (f) => r0[f] || "";
      const origTxt = (f) => f === "orden" ? ocOrden(ord && ord.o) : clienteOrden(ord && ord.o);
      fondo.innerHTML = `<div class="ac-modal" role="dialog" aria-modal="true" aria-label="Registro de la caja">
        <h3>Caja ${esc(r0.remolque)}${r0.talon ? ` · talón ${esc(r0.talon)}` : ""}</h3>
        <div class="sub">${esc(r0.destino || "Sin destino")} · <span class="ac-et ${ETAPAS_DEM[d.etapa][1]}">${ETAPAS_DEM[d.etapa][0]}</span>${r0.id ? ` · viaje ${esc(r0.id)}` : ""}</div>
        <div class="ac-reg">
          ${dato("Unidad", r0.unidad)}${dato("Línea", r0.linea)}${dato("Cliente", r0.cliente)}
          ${dato("Cita", r0.cita)}${dato("Entrada a patio", r0.entrada)}${dato("Horas en patio (pegado)", r0.horas != null ? r0.horas + " h" : "")}
          ${dato("Estatus remolque", r0.status)}${dato("Factura", kb.factura)}${dato("Estatus demora", kb.estatus)}
          ${ord ? `${dato("Correo LW" + (ord.estado === "rev" ? " (por revisar)" : ""), `Orden LW ${ord.o.orden || "—"}`)}${dato("Cita / folio del correo", `${ord.o.cita || ord.o.fechaCita || ""}${ord.o.folioCita ? " · folio " + ord.o.folioCita : ""}`)}` : dato("Correo LW", "Sin correo capturado")}
        </div>
        <div class="ac-edit"><h4>✎ Corregir orden y cliente</h4><div class="g g2">
          ${CAMPOS_TXT.map(([f, t, lista]) => { const cambio = borr.corr[f] != null, o = origTxt(f); return `<div><label>${t}</label>
            <input type="text" data-txt="${f}" ${lista ? `list="ac-clientes"` : ""} value="${esc(cambio ? borr.corr[f] : o)}" placeholder="${f === "orden" ? "Ej. 623256" : "Ej. NUEVA WAL MART DE MEXICO"}">
            <div class="orig ${cambio ? "cambio" : ""}">${cambio ? `Corregido · del correo: ${esc(o || "vacío")}` : `Del correo: ${esc(o || "vacío")}`}</div></div>`; }).join("")}
          <datalist id="ac-clientes">${clientesConocidos().map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
        </div></div>
        <div class="ac-edit"><h4>✎ Corregir fechas</h4><div class="g">
          ${CAMPOS_CORR.map(([f, t]) => { const cambio = borr.corr[f] != null; return `<div><label>${t}</label>
            <input type="datetime-local" data-corr="${f}" value="${aLocal(cambio ? borr.corr[f] : orig(f))}">
            <div class="orig ${cambio ? "cambio" : ""}">${cambio ? `Corregido · original: ${esc(orig(f) || "vacío")}` : `Original: ${esc(orig(f) || "vacío")}`}</div></div>`; }).join("")}
        </div></div>
        ${c.anticipada ? `<label class="ac-edit" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer">
          <input type="checkbox" data-ajuste ${borr.sinAjuste ? "" : "checked"} style="margin-top:3px">
          <span><b>Ajuste por salida anticipada</b> · llegó <b>${c.ant} h</b> antes de la cita (tolerancia ${p.tolAnticipada} h). Si está marcado, esas horas se suman a las de patio porque la caja debió esperar su cita en patio. Desmárcalo si la salida anticipada fue a petición de LW.</span></label>` : ""}
        <div class="ac-calc">
          <div>Horas patio a cobrar<b>${c.horasCalc} h</b>${c.suma ? `${r.horas ?? 0} + ${c.suma} anticipada` : ""}</div>
          <div>Total patio<b>${pesos(c.total)}</b>${diasHoras(c.ex)} + diésel</div>
          <div>Estadía destino<b>${pesos(c.estadia)}</b>${d.enClienteCobro != null ? d.enClienteCobro + " h en cliente" : "sin arribo"}</div>
          <div>Total<b>${pesos(c.totalGen)}</b>${c.totalGen !== base.c.totalGen ? `antes ${pesos(base.c.totalGen)}` : "sin cambio"}</div>
        </div>
        <div class="pie"><span class="izq">${kb.corr && est.captura[clave] && est.captura[clave].corrPor ? `Última corrección: ${esc(est.captura[clave].corrPor.nombre || "")} · ${fmtFH(est.captura[clave].corrMs)}` : "Las correcciones se guardan aparte; el pegado original no se toca."}</span>
          ${kb.corr || kb.sinAjuste ? '<button class="ac-btn" data-quitar>Quitar correcciones</button>' : ""}
          <button class="ac-btn" data-cerrar>Cancelar</button><button class="ac-btn cobre" data-guardar>Guardar</button></div></div>`;
      fondo.querySelectorAll("[data-corr]").forEach((inp) => inp.addEventListener("change", () => {
        const f = inp.dataset.corr, v = deLocal(inp.value);
        if (!v || aLocal(r0[f]) === inp.value) delete borr.corr[f]; else borr.corr[f] = v;
        pintarModal();
      }));
      fondo.querySelectorAll("[data-txt]").forEach((inp) => inp.addEventListener("change", () => {
        const f = inp.dataset.txt, v = inp.value.replace(/\s+/g, " ").trim().slice(0, 80);
        const o = f === "orden" ? ocOrden(ord && ord.o) : clienteOrden(ord && ord.o);
        const vv = f === "cliente" ? v.toUpperCase() : v.replace(/\s*\/\s*/g, "/");
        if (vv === o) delete borr.corr[f]; else borr.corr[f] = vv; // vacío a propósito = "sin orden/cliente"
        pintarModal();
      }));
      const aj = fondo.querySelector("[data-ajuste]"); if (aj) aj.addEventListener("change", () => { borr.sinAjuste = !aj.checked; pintarModal(); });
      fondo.querySelector("[data-cerrar]").addEventListener("click", cerrarRegistro);
      const q = fondo.querySelector("[data-quitar]");
      if (q) q.addEventListener("click", async () => { await guardarCaptura(clave, { corr: null, sinAjuste: false, corrPor: { uid, nombre: yo.nombre || "" }, corrMs: Date.now() }); cerrarRegistro(); pintar(); });
      fondo.querySelector("[data-guardar]").addEventListener("click", async (ev) => {
        ev.target.disabled = true; ev.target.textContent = "Guardando…";
        await guardarCaptura(clave, { corr: Object.keys(borr.corr).length ? borr.corr : null, sinAjuste: !!borr.sinAjuste, corrPor: { uid, nombre: yo.nombre || "" }, corrMs: Date.now() });
        cerrarRegistro(); pintar();
      });
    };
    fondo.addEventListener("click", (ev) => { if (ev.target === fondo) cerrarRegistro(); });
    pintarModal();
    document.body.appendChild(fondo);
  }

  // ------------------------------------------------------------ DESPACHO
  function vistaDespacho() {
    const filas = est.despacho, ahora = Date.now(), hoy = inicioDia(ahora);
    if (!filas.length) return cajaPegado("despacho");
    const k = {
      sinCita: filas.filter((r) => r.citaMs == null),
      vencidas: filas.filter((r) => r.citaMs != null && r.citaMs < ahora),
      salida: filas.filter((r) => r.maxSalidaMs != null && r.maxSalidaMs < ahora),
      temp: filas.filter((r) => r.tempFuera),
      patio: filas.filter((r) => r.horasPatio != null && r.horasPatio >= HORAS_PATIO_ALERTA)
    };
    const porStatus = {}; filas.forEach((r) => { porStatus[r.status || "—"] = (porStatus[r.status || "—"] || 0) + 1; });
    // Calendario: vencidas, próximos 7 días, posterior, sin cita
    const dias = []; for (let i = 0; i < 7; i++) dias.push(hoy + i * 864e5);
    const enDia = (d) => filas.filter((r) => r.citaMs != null && r.citaMs >= ahora && inicioDia(r.citaMs) === d);
    const posterior = filas.filter((r) => r.citaMs != null && inicioDia(r.citaMs) > dias[6]);
    const cal = [
      { id: "vencidas", t: "Vencidas", n: k.vencidas.length, cls: "r" },
      ...dias.map((d, i) => ({ id: "d" + d, t: i === 0 ? "Hoy" : i === 1 ? "Mañana" : DIAS[new Date(d).getDay()] + " " + new Date(d).getDate(), n: enDia(d).length, a: enDia(d).filter(asignada).length })),
      { id: "posterior", t: "Después", n: posterior.length, a: posterior.filter(asignada).length },
      { id: "sinCita", t: "Sin cita", n: k.sinCita.length, cls: "n" }
    ];
    // Por cliente
    const grupos = new Map();
    filas.forEach((r) => { const c = r.cliente2 || "Sin cliente"; if (!grupos.has(c)) grupos.set(c, []); grupos.get(c).push(r); });
    const lista = [...grupos.entries()].map(([c, xs]) => ({
      c, n: xs.length, sin: xs.filter((r) => r.citaMs == null).length,
      venc: xs.filter((r) => r.citaMs != null && r.citaMs < ahora).length,
      hoy: xs.filter((r) => r.citaMs != null && r.citaMs >= ahora && inicioDia(r.citaMs) === hoy).length,
      man: xs.filter((r) => r.citaMs != null && inicioDia(r.citaMs) === hoy + 864e5).length,
      manA: xs.filter((r) => r.citaMs != null && inicioDia(r.citaMs) === hoy + 864e5 && asignada(r)).length,
      desp: xs.filter((r) => r.citaMs != null && inicioDia(r.citaMs) > hoy + 864e5).length,
      sal: xs.filter((r) => r.maxSalidaMs != null && r.maxSalidaMs < ahora).length
    })).sort((a, b) => b.n - a.n);
    // Filtro activo (KPI, día o cliente)
    let sel = null, titulo = "";
    const fd = est.filtroDesp;
    if (fd) {
      if (fd === "vencidas") { sel = k.vencidas; titulo = "Cita ya pasó y no ha salido"; }
      else if (fd === "sinCita") { sel = k.sinCita; titulo = "Sin cita"; }
      else if (fd === "salida") { sel = k.salida; titulo = "Pasó su fecha máx. de salida"; }
      else if (fd === "temp") { sel = k.temp; titulo = `Temperatura de entrada fuera de ±${TOL_TEMP_PATIO}°F`; }
      else if (fd === "patio") { sel = k.patio; titulo = `${HORAS_PATIO_ALERTA} h o más en patio`; }
      else if (fd === "posterior") { sel = posterior; titulo = "Citas después de 7 días"; }
      else if (fd.startsWith("d")) { const d = +fd.slice(1); sel = enDia(d); titulo = "Citas del " + fmtFH(d, true).replace(/ 00:00$/, ""); }
      else if (fd.startsWith("c:")) { const c = fd.slice(2); sel = grupos.get(c) || []; titulo = c; }
    }
    const kpi = (id, n, t, cls = "") => `<div class="ac-k clic ${cls} ${fd === id ? "sel" : ""}" data-fd="${id}"><b>${n}</b><span>${t}</span></div>`;
    return `${cajaPegado("despacho")}
      <div class="ac-sub" style="margin-bottom:8px">${Object.entries(porStatus).map(([s, n]) => `${esc(s)}: <b>${n}</b>`).join(" · ")}</div>
      <div class="ac-kpis">
        <div class="ac-k"><b>${filas.length}</b><span>En despacho</span></div>
        ${(() => { const m = enDia(hoy + 864e5), a = m.filter(asignada).length; return `<div class="ac-k clic ac-k-man ${fd === "d" + (hoy + 864e5) ? "sel" : ""}" data-fd="d${hoy + 864e5}"><b>${m.length} <small>citas</small></b><span>Mañana · <em class="ac-asg ok" style="display:inline;font-size:inherit;font-style:normal">✓ ${a} asignadas</em> · <em class="ac-asg ${m.length - a ? "no" : "ok"}" style="display:inline;font-size:inherit;font-style:normal">${m.length - a} sin asignar</em></span></div>`; })()}
        ${kpi("sinCita", k.sinCita.length, "Sin cita", "w")}
        ${kpi("vencidas", k.vencidas.length, "Cita ya pasó y no ha salido", "r")}
        ${kpi("salida", k.salida.length, "Pasó su fecha máx. de salida", "r")}
        ${kpi("temp", k.temp.length, `Temp. de entrada fuera ±${TOL_TEMP_PATIO}°F`, "w")}
        ${kpi("patio", k.patio.length, `${HORAS_PATIO_ALERTA} h o más en patio`)}
      </div>
      <div class="ac-card"><h3>Citas por fecha</h3><div class="ac-cal">${cal.map((x) => `<div class="ac-d ${x.cls || ""} ${fd === x.id ? "sel" : ""}" data-fd="${x.id}"><small>${x.t}</small><b>${x.n}</b>${x.a != null && x.n ? `<span class="ac-asg ${x.a === x.n ? "ok" : x.a ? "" : "no"}" title="${x.a} asignada${x.a === 1 ? "" : "s"} (con unidad u operador) · ${x.n - x.a} sin asignar">✓ ${x.a} asig.</span>` : ""}</div>`).join("")}</div>
        <div class="ac-sub" style="margin-top:6px">Cada día: citas · <b>✓ asignadas</b> (ya tienen unidad u operador en el Despacho). Clic en un día para ver cuáles faltan.</div></div>
      ${sel ? tablaDespacho(sel, titulo) : ""}
      <div class="ac-card"><h3>Por cliente (Cliente 2)</h3><div class="ac-scroll"><table>
        <tr><th>Cliente</th><th class="n">Total</th><th class="n">Sin cita</th><th class="n">Vencidas</th><th class="n">Hoy</th><th class="n" title="Citas de mañana · ✓ asignadas">Mañana (✓ asig.)</th><th class="n">Después</th><th class="n">Máx. salida vencida</th></tr>
        ${lista.map((x) => `<tr class="clic ${fd === "c:" + x.c ? "sel" : ""}" data-fd="c:${esc(x.c)}"><td><b>${esc(x.c)}</b></td><td class="n">${x.n}</td><td class="n">${x.sin || ""}</td><td class="n">${x.venc ? `<span class="ac-pill r">${x.venc}</span>` : ""}</td><td class="n">${x.hoy || ""}</td><td class="n">${x.man ? `${x.man} <span class="ac-asg ${x.manA === x.man ? "ok" : x.manA ? "" : "no"}" style="display:inline">✓${x.manA}</span>` : ""}</td><td class="n">${x.desp || ""}</td><td class="n">${x.sal ? `<span class="ac-pill w">${x.sal}</span>` : ""}</td></tr>`).join("")}
      </table></div><div class="ac-sub" style="margin-top:6px">Clic en un cliente, un día o un indicador para ver sus cajas.</div></div>`;
  }
  function tablaDespacho(xs, titulo) {
    const ahora = Date.now();
    const orden = xs.slice().sort((a, b) => (a.citaMs ?? 9e15) - (b.citaMs ?? 9e15));
    const nA = xs.filter(asignada).length;
    return `<div class="ac-card"><h3>${esc(titulo)} · ${xs.length} <span class="ac-sub" style="font-weight:400">· ✓ ${nA} asignada${nA === 1 ? "" : "s"} · ${xs.length - nA} sin asignar</span></h3><div class="ac-scroll"><table>
      <tr><th>Caja</th><th>Cliente</th><th>Destino</th><th>Cita</th><th>Máx. salida</th><th>Asignación</th><th>Status</th><th class="n">Temp prog / entrada</th><th class="n">Horas patio</th><th>Instrucciones</th></tr>
      ${orden.map((r) => `<tr>
        <td><b>${esc(r.remolque)}</b><div class="ac-sub">${esc(r.linea)}</div></td>
        <td>${esc(r.cliente2)}${r.cliente && r.cliente !== r.cliente2 ? `<div class="ac-sub">${esc(r.cliente)}</div>` : ""}</td>
        <td>${esc(r.destino || "—")}</td>
        <td>${r.citaMs == null ? '<span class="ac-pill n">Sin cita</span>' : r.citaMs < ahora ? `<span class="ac-pill r">${fmtFH(r.citaMs)}</span>` : fmtFH(r.citaMs, true)}</td>
        <td>${r.maxSalidaMs == null ? "—" : r.maxSalidaMs < ahora ? `<span class="ac-pill w">${fmtFH(r.maxSalidaMs)}</span>` : fmtFH(r.maxSalidaMs)}</td>
        <td>${asignada(r) ? `<span class="ac-pill ok">✓ ${esc(r.unidad || "—")}</span>${r.operador ? `<div class="ac-sub">${esc(r.operador)}</div>` : ""}` : '<span class="ac-pill r">Sin asignar</span>'}</td>
        <td class="ac-sub">${esc(r.status)}</td>
        <td class="n">${r.tempProg ?? esc(r.tempReq || "—")} / ${r.tempFuera ? `<span class="ac-pill r">${r.tempEnt}</span>` : (r.tempEnt ?? "—")}</td>
        <td class="n">${r.horasPatio ?? "—"}</td>
        <td><div class="ac-ins">${esc(r.instrucciones)}</div></td></tr>`).join("")}
    </table></div></div>`;
  }

  // ------------------------------------------------------------ TRÁNSITO
  function vistaTransito() {
    const xs = est.transito;
    if (!xs.length) return cajaPegado("transito");
    const base = (est.meta.transito && est.meta.transito.importadoMs) || Date.now();
    const tarde = xs.filter((u) => u.e.sem[0] === "r").length;
    const reparto = xs.filter((u) => u.reparto).length;
    const vieja = xs.filter((u) => u.actMs && base - u.actMs > POS_VIEJA_MIN * 6e4).length;
    const custodia = xs.filter((u) => u.custodia).length;
    const clientes = [...new Set(xs.map((u) => u.cliente2))].sort();
    const ver = est.clienteTr ? xs.filter((u) => u.cliente2 === est.clienteTr) : xs;
    const grupos = new Map(); ver.forEach((u) => { if (!grupos.has(u.cliente2)) grupos.set(u.cliente2, []); grupos.get(u.cliente2).push(u); });
    return `${cajaPegado("transito")}
      <div class="ac-kpis">
        <div class="ac-k"><b>${xs.length}</b><span>En tránsito</span></div>
        <div class="ac-k"><b>${reparto}</b><span>Con reparto</span></div>
        <div class="ac-k r"><b>${tarde}</b><span>ETA después de la cita</span></div>
        <div class="ac-k w"><b>${vieja}</b><span>Posición &gt; ${POS_VIEJA_MIN} min sin actualizar</span></div>
        <div class="ac-k"><b>${custodia}</b><span>Con custodia</span></div>
      </div>
      <div class="ac-filtro"><select class="ac-btn" data-cli-tr><option value="">Todos los clientes</option>${clientes.map((c) => `<option ${c === est.clienteTr ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <span class="ac-sub">ETA = km ÷ ${VEL_KMH} km/h + 1 h de descanso cada ${DESCANSO_CADA_H} h, desde la hora de la posición. En reparto: distancia aproximada a la próxima parada.</span></div>
      ${[...grupos.entries()].sort((a, b) => b[1].length - a[1].length).map(([c, us]) => tarjetaTransito(c, us)).join("")}`;
  }
  function tarjetaTransito(c, us) {
    const orden = us.slice().sort((a, b) => (a.citaMs ?? 9e15) - (b.citaMs ?? 9e15));
    return `<div class="ac-card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><h3 style="margin:0">${esc(c)} · ${us.length}</h3>
      <span><button class="ac-btn wa" data-wa="${esc(c)}">Copiar para WhatsApp</button> <button class="ac-btn" data-wa-abrir="${esc(c)}">Abrir WhatsApp</button></span></div>
      <div class="ac-scroll"><table>
      <tr><th>Caja / Carro</th><th>Destino</th><th>Posición</th><th class="n">Faltan</th><th>ETA</th><th>Cita</th><th></th></tr>
      ${orden.map((u) => {
        const e = u.e;
        const chips = e.reparto ? `<div>${e.paradas.map((p, i) => `<span class="ac-chip ${i === e.idx ? "on" : e.idx != null && i < e.idx ? "hecho" : ""}" data-parada="${i}" data-caja="${esc(u.remolque)}|${esc(u.carro)}" title="Marcar como próxima parada">${esc(p.etiqueta)}</span>`).join("")}${e.manual ? ' <span class="ac-sub">(corregida)</span>' : ""}</div>` : "";
        return `<tr><td><b>${esc(u.remolque)}</b> / ${esc(u.carro)}${u.custodia ? '<div><span class="ac-pill n">Custodia</span></div>' : ""}</td>
          <td>${esc(u.destino)}${u.cliente !== u.cliente2 ? `<div class="ac-sub">${esc(u.cliente)}</div>` : ""}${chips}</td>
          <td>${esc(u.posicion || "—")}<div class="ac-sub">${u.actMs ? fmtFH(u.actMs) : ""}</div></td>
          <td class="n">${e.km != null ? Math.round(e.km).toLocaleString("es-MX") + " km" + (e.reparto ? "*" : "") : "—"}</td>
          <td>${e.eta ? fmtFH(e.eta, true) : e.llegando || e.enParada ? "Llegando" : "—"}</td>
          <td>${u.citaMs ? fmtFH(u.citaMs, true) : "—"}</td>
          <td><span class="ac-pill ${e.sem[0]}">${esc(e.sem[1])}</span></td></tr>`;
      }).join("")}
      </table></div>${us.some((u) => u.reparto) ? '<div class="ac-sub">* Reparto: km aproximados (línea recta × 1.3). Clic en una parada para marcarla como la próxima.</div>' : ""}</div>`;
  }

  // ------------------------------------------------------------ EN CLIENTE
  function vistaCliente() {
    const xs = est.cliente;
    if (!xs.length) return cajaPegado("cliente");
    const r24 = xs.filter((u) => (u.horas ?? 0) < 24).length, r72 = xs.filter((u) => (u.horas ?? 0) >= 24 && u.horas <= 72).length, m72 = xs.filter((u) => (u.horas ?? 0) > 72).length;
    const est48 = xs.filter((u) => u.estadia > 0);
    const grupos = new Map(); xs.forEach((u) => { if (!grupos.has(u.cliente2)) grupos.set(u.cliente2, []); grupos.get(u.cliente2).push(u); });
    const orden = xs.slice().sort((a, b) => (b.horas ?? 0) - (a.horas ?? 0));
    return `${cajaPegado("cliente")}
      <div class="ac-kpis">
        <div class="ac-k"><b>${xs.length}</b><span>Esperando descarga</span></div>
        <div class="ac-k"><b>${r24}</b><span>Menos de 24 h</span></div>
        <div class="ac-k w"><b>${r72}</b><span>24 a 72 h</span></div>
        <div class="ac-k r"><b>${m72}</b><span>Más de 72 h</span></div>
        <div class="ac-k r"><b>${est48.length}</b><span>Con estadía (&gt; ${HORAS_LIBRES_CLIENTE} h libres) · ${Math.round(est48.reduce((s, u) => s + u.estadia, 0))} h</span></div>
        <div class="ac-k w"><b>${xs.filter((u) => u.tarde).length}</b><span>Llegaron después de la cita</span></div>
        <div class="ac-k"><b>${xs.filter((u) => u.tempFuera).length}</b><span>Temp. real fuera ±${TOL_TEMP_CLIENTE}°F</span></div>
      </div>
      <div class="ac-grid"><div class="ac-card"><h3>Unidades en cliente</h3><div class="ac-scroll"><table>
        <tr><th>Caja</th><th>Cliente / Destino</th><th>Cita</th><th>Arribo</th><th class="n">Horas</th><th class="n">Estadía</th><th class="n">Temp real / prog</th><th>Nota</th></tr>
        ${orden.map((u) => `<tr><td><b>${esc(u.remolque)}</b><div class="ac-sub">${esc(u.carro)}</div></td>
          <td>${esc(u.cliente2)} · ${esc(u.destino)}<div class="ac-ins">${esc((u.obs || "").split("\n")[0])}</div></td>
          <td>${fmtFH(u.citaMs)}</td><td>${u.tarde ? `<span class="ac-pill w">${fmtFH(u.arriboMs)}</span>` : fmtFH(u.arriboMs)}</td>
          <td class="n">${u.horas == null ? "—" : `<span class="ac-pill ${u.horas > 72 ? "r" : u.horas >= 24 ? "w" : "ok"}">${u.horas} h</span>`}</td>
          <td class="n">${u.estadia ? `<b>${Math.round(u.estadia)} h</b>` : ""}</td>
          <td class="n">${u.tempFuera ? `<span class="ac-pill r">${u.tempReal}</span>` : (u.tempReal ?? "—")} / ${u.tempProg ?? "—"}</td>
          <td class="ac-sub">${esc(u.obsInterior)}</td></tr>`).join("")}
      </table></div></div>
      <div class="ac-card"><h3>Por cliente</h3><div class="ac-scroll"><table><tr><th>Cliente</th><th class="n">Unidades</th><th class="n">Prom. horas</th><th class="n">&gt; 72 h</th><th class="n">Horas de estadía</th></tr>
        ${[...grupos.entries()].sort((a, b) => b[1].length - a[1].length).map(([c, us]) => {
          const hs = us.map((u) => u.horas).filter((h) => h != null);
          return `<tr><td>${esc(c)}</td><td class="n">${us.length}</td><td class="n">${hs.length ? Math.round(hs.reduce((s, h) => s + h, 0) / hs.length) : "—"}</td><td class="n">${us.filter((u) => (u.horas ?? 0) > 72).length || ""}</td><td class="n">${Math.round(us.reduce((s, u) => s + u.estadia, 0)) || ""}</td></tr>`;
        }).join("")}</table></div></div></div>`;
  }

  // ------------------------------------------------------------ RESUMEN
  function vistaResumen() {
    const ahora = Date.now();
    const c = new Map();
    const de = (k) => { if (!c.has(k)) c.set(k, { c: k, desp: 0, venc: 0, tr: 0, tarde: 0, cli: 0, est: 0 }); return c.get(k); };
    est.despacho.forEach((r) => { const x = de(r.cliente2); x.desp++; if (r.citaMs != null && r.citaMs < ahora) x.venc++; });
    est.transito.forEach((u) => { const x = de(u.cliente2); x.tr++; if (u.e.sem[0] === "r") x.tarde++; });
    est.cliente.forEach((u) => { const x = de(u.cliente2); x.cli++; if (u.estadia > 0) x.est++; });
    const lista = [...c.values()].sort((a, b) => (b.desp + b.tr + b.cli) - (a.desp + a.tr + a.cli));
    const faltan = ["despacho", "transito", "cliente"].filter((t) => !est.meta[t]);
    const sel = est.clienteRes || (lista[0] && lista[0].c);
    const cortes = ["despacho", "transito", "cliente"].map((t) => `${TABLAS[t].titulo}: ${est.meta[t] ? fmtFH(est.meta[t].importadoMs) : "sin pegar"}`).join(" · ");
    if (!lista.length) return `<div class="ac-card ac-vacio">Pega las tablas en Despacho, En tránsito y En cliente para ver el resumen.</div>`;
    return `${faltan.length ? `<div class="ac-paste">Falta pegar: <b>${faltan.map((t) => TABLAS[t].titulo).join(", ")}</b>.</div>` : ""}
      <div class="ac-sub" style="margin-bottom:8px">Cortes: ${cortes}</div>
      <div class="ac-grid"><div class="ac-card"><h3>Por cliente</h3><div class="ac-scroll"><table>
        <tr><th>Cliente</th><th class="n">Despacho</th><th class="n">Cita vencida</th><th class="n">Tránsito</th><th class="n">Tarde</th><th class="n">En cliente</th><th class="n">Con estadía</th></tr>
        ${lista.map((x) => `<tr class="clic ${x.c === sel ? "sel" : ""}" data-cli-res="${esc(x.c)}"><td><b>${esc(x.c)}</b></td><td class="n">${x.desp || ""}</td><td class="n">${x.venc ? `<span class="ac-pill r">${x.venc}</span>` : ""}</td><td class="n">${x.tr || ""}</td><td class="n">${x.tarde ? `<span class="ac-pill r">${x.tarde}</span>` : ""}</td><td class="n">${x.cli || ""}</td><td class="n">${x.est ? `<span class="ac-pill w">${x.est}</span>` : ""}</td></tr>`).join("")}
      </table></div></div>
      <div class="ac-card"><h3>Mensaje para ${esc(sel)}</h3><div class="ac-bub">${esc(mensajeWhatsApp(sel))}</div>
        <div style="margin-top:10px"><button class="ac-btn wa" data-wa="${esc(sel)}">Copiar para WhatsApp</button> <button class="ac-btn" data-wa-abrir="${esc(sel)}">Abrir WhatsApp</button></div>
        <div class="ac-sub" style="margin-top:6px">Sin nombre de operador. "Abrir WhatsApp" deja elegir el chat o grupo.</div></div></div>`;
  }

  // Texto para WhatsApp (formato *negritas* / _cursiva_).
  function mensajeWhatsApp(c) {
    const ahora = new Date();
    const tr = est.transito.filter((u) => u.cliente2 === c).sort((a, b) => (a.citaMs ?? 9e15) - (b.citaMs ?? 9e15));
    const cl = est.cliente.filter((u) => u.cliente2 === c);
    const dp = est.despacho.filter((r) => r.cliente2 === c);
    const ls = [`*Alanis · Estatus ${c}*`, `_${dd(ahora.getDate())}/${dd(ahora.getMonth() + 1)}/${ahora.getFullYear()} ${dd(ahora.getHours())}:${dd(ahora.getMinutes())}_`];
    if (tr.length) {
      ls.push("", `*En tránsito (${tr.length})*`);
      tr.forEach((u) => {
        const e = u.e;
        let linea2 = u.citaMs ? `Cita ${fmtFH(u.citaMs, true)}` : "Sin cita";
        if (u.posicion) linea2 += ` · ${u.posicion.split(",").slice(-2).join(",").trim()}`;
        if (e.reparto) {
          const p = e.idx != null ? e.paradas[e.idx] : null;
          if (p) linea2 += e.enParada ? ` · en ${p.etiqueta}` : e.eta ? ` · próxima parada ${p.etiqueta}, ETA aprox. ${fmtFH(e.eta, true)}` : ` · próxima parada ${p.etiqueta}`;
        } else if (e.llegando) linea2 += " · llegando";
        else if (e.eta) linea2 += ` · ETA ${fmtFH(e.eta, true)}${e.sem[0] === "ok" ? " ✅" : e.sem[0] === "r" ? " ⚠️" : ""}`;
        ls.push(`🚛 *Caja ${u.remolque}* → ${u.destino}`, linea2);
      });
    }
    if (cl.length) {
      ls.push("", `*En cliente (${cl.length})*`);
      cl.forEach((u) => ls.push(`📍 *Caja ${u.remolque}* → ${u.destino}`, `Llegó ${fmtFH(u.arriboMs, true)} · esperando descarga ${u.horas != null ? u.horas + " h" : ""}`.trim()));
    }
    if (dp.length) {
      const prox = dp.filter((r) => r.citaMs != null && r.citaMs >= Date.now()).sort((a, b) => a.citaMs - b.citaMs)[0];
      ls.push("", `*En patio Nuevo Laredo:* ${dp.length} caja${dp.length === 1 ? "" : "s"}${prox ? ` · próxima cita ${fmtFH(prox.citaMs, true)}` : ""}`);
    }
    if (!tr.length && !cl.length && !dp.length) ls.push("", "Sin unidades por ahora.");
    return ls.join("\n");
  }
  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); return true; }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = texto; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (x) { /* nada */ }
      ta.remove(); return ok;
    }
  }

  function conectar() {
    conectarDemoras();
    cuerpo.querySelectorAll("[data-fd]").forEach((el) => el.addEventListener("click", () => {
      est.filtroDesp = est.filtroDesp === el.dataset.fd ? null : el.dataset.fd; pintar();
    }));
    const sel = cuerpo.querySelector("[data-cli-tr]");
    if (sel) sel.addEventListener("change", () => { est.clienteTr = sel.value; pintar(); });
    cuerpo.querySelectorAll("[data-cli-res]").forEach((el) => el.addEventListener("click", () => { est.clienteRes = el.dataset.cliRes; pintar(); }));
    cuerpo.querySelectorAll("[data-wa]").forEach((b) => b.addEventListener("click", async () => {
      const ok = await copiar(mensajeWhatsApp(b.dataset.wa));
      const t = b.textContent; b.textContent = ok ? "¡Copiado!" : "No se pudo copiar"; setTimeout(() => { b.textContent = t; }, 1600);
    }));
    cuerpo.querySelectorAll("[data-wa-abrir]").forEach((b) => b.addEventListener("click", () => {
      const texto = mensajeWhatsApp(b.dataset.waAbrir);
      if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) { navigator.share({ text: texto }).catch(() => {}); return; }
      window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
    }));
    cuerpo.querySelectorAll("[data-parada]").forEach((el) => el.addEventListener("click", () => {
      const [rem, carro] = el.dataset.caja.split("|");
      const u = est.transito.find((x) => x.remolque === rem && x.carro === carro);
      if (u) guardarParada(u, +el.dataset.parada);
    }));
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !document.body.contains(raiz)) return;
    if (document.querySelector(".ac-modal-fondo")) { cerrarRegistro(); return; }
    if (est.fullDem) { est.fullDem = false; pintar(); }
    else if (est.filaMarcada && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || "")) { est.filaMarcada = ""; cuerpo.querySelectorAll("tr.marca").forEach((t) => t.classList.remove("marca")); }
  });
  cargar();
}

// Para pruebas
export const _pruebas = { citaEnCorte, combinarDemoras, modeloDemoras, calcularDemora, destinoDemora, PARAM_DEMORAS, leerTabla, modeloDespacho, modeloTransito, modeloCliente, calcularEta, paradasDe, paradaDeducida };
