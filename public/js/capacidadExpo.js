// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/public/js/capacidadExpo.js
// ##########################################################################
import { db } from "./firebase-config.js";
import { doc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

// ============================================================================
// Tráfico → Análisis de capacidad (2026-12-28, pedido de Ivan).
// SOLO exportación hacia Nuevo Laredo. Se pega la tabla de Tránsito
// Exportación de Adrematasa (Ctrl+V, con o sin la 1ª columna vacía) y se ve:
//   - Embudo por Status (Programado → Tránsito vacío → En cliente → Cargando →
//     Tránsito cargado; Pool aparte).
//   - Llegadas estimadas a Nuevo Laredo de los carros en TRANSITO CARGADO
//     EXPORTACION, en bloques de 6 h (clic = filtra la tabla).
//   - Alertas: posición vieja, carros lentos, viajes largos.
//   - Tabla de los cargados, ordenada por llegada.
// Cálculo: la columna ETA de Adrematasa ("xxx Km") es distancia EN LÍNEA
// RECTA a Nuevo Laredo. Aquí: línea recta (de la columna Mapa, q=lat,lon) ×
// factor carretera (1.27; 1.70 en Yucatán/Campeche, lon > −91.5) ÷ velocidad
// (80 km/h, Ivan) + descanso (4 h, Ivan) si el manejo pasa del umbral (15 h).
// La llegada cuenta desde la hora de "Actualizacion" (última posición); si
// la posición está vieja (> 2 h), desde ahora.
// Firestore: trafico_capacidad/expo {texto, importadoMs, importadoPor} y
// trafico_capacidad/parametros {mapa, importadoMs, importadoPor}.
// ============================================================================

const COL = "trafico_capacidad";
const NL = [27.48, -99.51]; // Nuevo Laredo, Tamps.
const PARAM = { vel: 80, factor: 1.27, factorPen: 1.7, umbralDesc: 15, horasDesc: 4, horasVieja: 2 };
const ETAPAS = [
  ["PROGRAMADO EXPORTACION", "Programados", ""],
  ["TRANSITO VACIO EXPORTACION", "Tránsito vacío", ""],
  ["ARRIBO CLIENTE EXPORTACION", "En cliente", "próximos a cargar"],
  ["CARGANDO EXPORTACION", "Cargando", ""],
  ["TRANSITO CARGADO EXPORTACION", "Tránsito cargado", "rumbo a N. Laredo"]
];
const CARGADO = "TRANSITO CARGADO EXPORTACION";
const H = 36e5, DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function esc(t) { const d = document.createElement("div"); d.textContent = t == null ? "" : String(t); return d.innerHTML; }
const pad = (n) => String(n).padStart(2, "0");
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
const num = (v) => { const m = /-?\d+(?:[.,]\d+)?/.exec(String(v || "")); return m ? parseFloat(m[0].replace(",", ".")) : null; };
// "26/12/2026 03:20 p. m."  o  "26/12/2026 15:20"
function msTexto(v) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([ap])\.?\s*m\.?)?)?/i.exec(String(v || ""));
  if (!m) return null;
  let h = m[4] != null ? +m[4] : 0;
  if (m[6]) { h = h % 12; if (/p/i.test(m[6])) h += 12; }
  return new Date(+m[3], +m[2] - 1, +m[1], h, m[5] != null ? +m[5] : 0).getTime();
}
function kmRecta(a, b) {
  const R = 6371, r = Math.PI / 180;
  const d = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(d));
}
function fmtCorta(ms) {
  if (ms == null) return "—";
  const d = new Date(ms), hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const dia = new Date(ms); dia.setHours(0, 0, 0, 0);
  const df = Math.round((dia - hoy) / 864e5);
  const h = d.getHours(), hh = ((h + 11) % 12) + 1, ap = h < 12 ? "a. m." : "p. m.";
  const pre = df === 0 ? "Hoy" : df === 1 ? "Mañana" : df === -1 ? "Ayer" : `${DIAS[d.getDay()]} ${d.getDate()}`;
  return `${pre} ${hh}:${pad(d.getMinutes())} ${ap}`;
}
const horaCorta = (ms) => { const d = new Date(ms), h = d.getHours(); return `${((h + 11) % 12) + 1}:${pad(d.getMinutes())} ${h < 12 ? "a. m." : "p. m."}`; };

// ---- Lectura del pegado ----------------------------------------------------
// Encabezado: el renglón que trae Status, Remolque y Mapa. Celdas con salto de
// línea (comillas de Excel) se juntan.
function registrosTSV(texto) {
  const out = []; let fila = [], celda = "", enComillas = false;
  const t = String(texto || "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (enComillas) {
      if (ch === '"' && t[i + 1] === '"') { celda += '"'; i++; }
      else if (ch === '"') enComillas = false;
      else celda += ch;
    } else if (ch === '"' && celda === "") enComillas = true;
    else if (ch === "\t") { fila.push(celda); celda = ""; }
    else if (ch === "\n") { fila.push(celda); out.push(fila); fila = []; celda = ""; }
    else celda += ch;
  }
  if (celda !== "" || fila.length) { fila.push(celda); out.push(fila); }
  return out;
}
export function leerPegado(texto) {
  const regs = registrosTSV(texto);
  const iEnc = regs.findIndex((r) => { const s = new Set(r.map(norm)); return s.has("status") && s.has("remolque") && s.has("mapa"); });
  if (iEnc < 0) return null;
  const enc = regs[iEnc].map(norm);
  const ix = (n) => enc.indexOf(n);
  const g = (f, n) => { const i = ix(n); return i < 0 ? "" : String(f[i] ?? "").trim(); };
  const filas = [];
  for (const f of regs.slice(iEnc + 1)) {
    if (!g(f, "status") && !g(f, "remolque")) continue;
    const mapa = /q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(g(f, "mapa"));
    filas.push({
      id: g(f, "id"), status: g(f, "status").toUpperCase(), remolque: g(f, "remolque"), linea: g(f, "linea"),
      cliente: g(f, "cliente"), origen: g(f, "origen"), carro: g(f, "carro"), operador: g(f, "operador"),
      cita: g(f, "fecha cita"), posicion: g(f, "ultima posicion"), actMs: msTexto(g(f, "actualizacion")),
      etaKm: num(g(f, "eta")), horasCargado: num(g(f, "horas transito cargado")),
      salidaCargadoMs: msTexto(g(f, "transito cargado")),
      pos: mapa ? [+mapa[1], +mapa[2]] : null
    });
  }
  return filas;
}

// ---- Cálculo ---------------------------------------------------------------
export function estimar(r, p, ahora = Date.now()) {
  const recta = r.pos ? kmRecta(r.pos, NL) : r.etaKm;
  if (recta == null) return { ...r, recta: null, km: null, horas: null, etaMs: null };
  const factor = r.pos && r.pos[1] > -91.5 ? p.factorPen : p.factor;
  const km = recta * factor;
  const manejo = km / p.vel;
  const descanso = manejo > p.umbralDesc ? p.horasDesc : 0;
  const horas = manejo + descanso;
  const vieja = r.actMs != null && (ahora - r.actMs) / H > p.horasVieja;
  // Posición vieja: el carro no se ha movido (o no reporta), así que la llegada
  // se cuenta desde AHORA, no desde la última actualización.
  const base = r.actMs == null || vieja ? ahora : r.actMs;
  return { ...r, recta, km, manejo, descanso, horas, etaMs: base + horas * H, vieja, desdeAhora: base === ahora };
}
// Bloques: hoy (hasta 12 a. m.), mañana en 4 bloques de 6 h, después.
export function bloques(ahora = Date.now()) {
  const m = new Date(ahora); m.setHours(24, 0, 0, 0); const b0 = m.getTime();
  const dm = DIAS[new Date(b0).getDay()];
  return [
    { id: "hoy", t: "Hoy", s: "antes de 12 a. m.", de: -Infinity, a: b0, cls: "hoy" },
    { id: "m1", t: dm, s: "12–6 a. m.", de: b0, a: b0 + 6 * H },
    { id: "m2", t: dm, s: "6 a. m.–12 p. m.", de: b0 + 6 * H, a: b0 + 12 * H },
    { id: "m3", t: dm, s: "12–6 p. m.", de: b0 + 12 * H, a: b0 + 18 * H },
    { id: "m4", t: dm, s: "6 p. m.–12 a. m.", de: b0 + 18 * H, a: b0 + 24 * H },
    { id: "des", t: `${DIAS[new Date(b0 + 24 * H).getDay()]} ${new Date(b0 + 24 * H).getDate()}`, s: "o después", de: b0 + 24 * H, a: Infinity, cls: "des" }
  ];
}

// ---- Estilos ---------------------------------------------------------------
function inyectarEstilos() {
  if (document.getElementById("cx-estilos")) return;
  const s = document.createElement("style"); s.id = "cx-estilos";
  s.textContent = `
.cx{--cx-c:#2C1E0F;--cx-o:#C0652A;--cx-b:#e4dbd0;--cx-g:#7a6a58;--cx-ok:#2f7a45;--cx-wa:#a0631c;--cx-bad:#b3261e;color:var(--cx-c)}
.cx-card{background:#fff;border:1px solid var(--cx-b);border-radius:12px;padding:14px 16px;margin-bottom:12px}
.cx h3{margin:0 0 10px;font-size:1rem}.cx-sub{color:var(--cx-g);font-size:.8rem}
.cx-pegar{border:2px dashed var(--cx-b);border-radius:10px;padding:8px 12px;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center}
.cx-pegar textarea{flex:1;min-width:220px;height:38px;border:0;resize:none;font:inherit;font-size:.85rem;background:transparent;outline:none}
.cx-msg{font-size:.8rem}.cx-msg.ok{color:var(--cx-ok)}.cx-msg.err{color:var(--cx-bad)}
.cx-pipe{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}
.cx-st{border:1px solid var(--cx-b);border-radius:10px;padding:8px;text-align:center}.cx-st b{display:block;font-size:1.6rem}.cx-st small{font-size:.75rem;color:var(--cx-g);display:block}
.cx-st.hl{background:#fff4ea;border:2px solid var(--cx-o)}.cx-st.pool{background:#f0ebe4}
.cx-g2{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:12px}@media (max-width:860px){.cx-g2{grid-template-columns:1fr}}
.cx-bars{display:flex;gap:8px;align-items:flex-end;height:200px}
.cx-bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;cursor:pointer;border-radius:8px;padding:4px 2px}
.cx-bar:hover{background:#faf5ef}.cx-bar.sel{outline:2px solid var(--cx-o)}
.cx-bar i{display:block;width:100%;border-radius:6px 6px 0 0;background:var(--cx-o)}.cx-bar.hoy i{background:var(--cx-ok)}.cx-bar.des i{background:#cdb8a3}
.cx-bar b{font-size:1.1rem;margin-bottom:3px}.cx-bar small{margin-top:5px;font-size:.72rem;color:var(--cx-g);text-align:center;line-height:1.25}
.cx-par{display:grid;gap:8px;font-size:.82rem}.cx-par label{display:flex;justify-content:space-between;align-items:center;gap:8px}
.cx-par input{width:76px;padding:4px 7px;border:1px solid var(--cx-b);border-radius:6px;text-align:right;font:inherit}
.cx-al{font-size:.82rem;margin:6px 0;padding:7px 10px;border-radius:8px;background:#fbe3e1;color:var(--cx-bad)}.cx-al.w{background:#fdf0dc;color:var(--cx-wa)}.cx-al.ok{background:#e3f2e8;color:var(--cx-ok)}
.cx-scroll{overflow-x:auto}.cx table{width:100%;border-collapse:collapse;font-size:.82rem}
.cx th{text-align:left;color:var(--cx-g);font-weight:600;border-bottom:2px solid var(--cx-b);padding:6px;white-space:nowrap}.cx td{padding:6px;border-bottom:1px solid #f0e9e0;vertical-align:top}
.cx .n{text-align:right}.cx-d{color:var(--cx-g);font-size:.75rem}
.cx-pill{display:inline-block;padding:1px 8px;border-radius:10px;font-size:.72rem;font-weight:600;white-space:nowrap}
.cx-p-ok{background:#e3f2e8;color:var(--cx-ok)}.cx-p-w{background:#fdf0dc;color:var(--cx-wa)}.cx-p-r{background:#fbe3e1;color:var(--cx-bad)}.cx-p-n{background:#eee9e3;color:var(--cx-g)}
.cx-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.cx-chip{border:1px solid var(--cx-b);border-radius:14px;padding:3px 10px;font-size:.75rem;cursor:pointer;background:#fff}.cx-chip.on{background:var(--cx-c);color:#fff;border-color:var(--cx-c)}
`;
  document.head.appendChild(s);
}

// ---- Pantalla --------------------------------------------------------------
export function iniciarCapacidad(contenedor, datosUsuario, uid) {
  inyectarEstilos();
  const yo = datosUsuario || {};
  const est = { filas: [], meta: null, p: { ...PARAM }, filtro: "todos", porCliente: false };
  const subs = [];

  subs.push(onSnapshot(doc(db, COL, "expo"), (s) => {
    const d = s.exists() ? s.data() : null;
    est.filas = (d && leerPegado(d.texto)) || [];
    est.meta = d ? { importadoMs: d.importadoMs, por: (d.importadoPor || {}).nombre || "" } : null;
    pintar();
  }, (e) => { contenedor.innerHTML = `<div class="cx"><div class="cx-al">No se pudo leer: ${esc(e.message)}</div></div>`; }));
  subs.push(onSnapshot(doc(db, COL, "parametros"), (s) => {
    if (s.exists()) est.p = { ...PARAM, ...(s.data().mapa || {}) };
    pintar();
  }, () => {}));
  // Las estimaciones dependen de la hora: refrescar cada 5 min.
  const reloj = setInterval(() => { if (!document.body.contains(contenedor)) { clearInterval(reloj); subs.forEach((u) => u()); return; } pintar(); }, 5 * 60e3);

  async function guardarPegado(texto) {
    const filas = leerPegado(texto);
    if (!filas) return { ok: false, msg: "No reconocí la tabla: debe traer el encabezado con Status, Remolque y Mapa." };
    if (!filas.some((f) => f.status === CARGADO || f.status.includes("EXPORTACION"))) return { ok: false, msg: "La tabla no trae estatus de exportación." };
    if (texto.length > 900000) return { ok: false, msg: "El pegado es demasiado grande." };
    await setDoc(doc(db, COL, "expo"), { texto, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } });
    return { ok: true, msg: `✓ ${filas.length} registros · ${filas.filter((f) => f.status === CARGADO).length} en tránsito cargado` };
  }
  let tGuardar = null;
  function guardarParametros() {
    clearTimeout(tGuardar);
    tGuardar = setTimeout(() => {
      setDoc(doc(db, COL, "parametros"), { mapa: est.p, importadoMs: Date.now(), importadoPor: { uid, nombre: yo.nombre || "" } })
        .catch((e) => alert("No se pudieron guardar los parámetros: " + e.message));
    }, 600);
  }

  function pintar() {
    const ahora = Date.now(), p = est.p;
    const cuenta = {}; est.filas.forEach((f) => { cuenta[f.status] = (cuenta[f.status] || 0) + 1; });
    const conocidos = new Set([...ETAPAS.map((e) => e[0]), "POOL"]);
    const otros = Object.entries(cuenta).filter(([s]) => !conocidos.has(s));
    const carg = est.filas.filter((f) => f.status === CARGADO).map((r) => estimar(r, p, ahora))
      .sort((a, b) => (a.etaMs ?? 9e15) - (b.etaMs ?? 9e15));
    const bl = bloques(ahora);
    const enBloque = (b) => carg.filter((x) => x.etaMs != null && x.etaMs >= b.de && x.etaMs < b.a);
    const nb = bl.map((b) => enBloque(b).length), mx = Math.max(1, ...nb);
    const sel = bl.find((b) => b.id === est.filtro);
    const ver = sel ? enBloque(sel) : carg;

    // Alertas
    const al = [];
    carg.filter((x) => x.vieja).forEach((x) => al.push(`<div class="cx-al">📍 <b>${esc(x.remolque)}</b> ${esc(x.cliente)}: sin actualizar desde ${esc(fmtCorta(x.actMs))} (${((ahora - x.actMs) / H).toFixed(1)} h)${x.horasCargado != null ? `, ${x.horasCargado} h en tránsito cargado` : ""}. Última posición: ${esc(x.posicion || "—")}.</div>`));
    const lentos = carg.filter((x) => (x.horasCargado ?? 0) >= 24 && (x.km ?? 0) > 800);
    if (lentos.length) al.push(`<div class="cx-al w">🐢 <b>${lentos.length} carro${lentos.length === 1 ? "" : "s"}</b> con más de 24 h cargado${lentos.length === 1 ? "" : "s"} y aún a más de 800 km: ${lentos.map((x) => esc(x.remolque)).join(", ")}.</div>`);
    const largos = carg.filter((x) => x.descanso);
    if (largos.length) al.push(`<div class="cx-al w">⏱ <b>${largos.length} carro${largos.length === 1 ? "" : "s"}</b> con más de ${p.umbralDesc} h de manejo: ya llevan sumadas ${p.horasDesc} h de descanso.</div>`);
    const sinPos = carg.filter((x) => x.etaMs == null);
    if (sinPos.length) al.push(`<div class="cx-al">❔ ${sinPos.length} sin posición ni ETA: ${sinPos.map((x) => esc(x.remolque)).join(", ")}.</div>`);
    if (est.meta && (ahora - est.meta.importadoMs) / H > 3) al.push(`<div class="cx-al w">El pegado es de ${esc(fmtCorta(est.meta.importadoMs))}. Vuelve a pegar para tener posiciones frescas.</div>`);
    if (!al.length && carg.length) al.push(`<div class="cx-al ok">Sin alertas.</div>`);

    const pill = (x) => x.etaMs == null ? '<span class="cx-pill cx-p-n">—</span>' : x.etaMs < bl[1].de ? '<span class="cx-pill cx-p-ok">Hoy</span>' : x.etaMs < bl[5].de ? '<span class="cx-pill cx-p-w">Mañana</span>' : '<span class="cx-pill cx-p-n">Después</span>';
    const porCli = () => {
      const m = new Map(); ver.forEach((x) => { const k = x.cliente || "—"; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
      return `<table><tr><th>Cliente</th><th class="n">Carros</th><th>Primera llegada</th><th>Última llegada</th></tr>${[...m.entries()].sort((a, b) => b[1].length - a[1].length).map(([c, xs]) => `<tr><td><b>${esc(c)}</b></td><td class="n">${xs.length}</td><td>${esc(fmtCorta(xs[0].etaMs))}</td><td>${esc(fmtCorta(xs[xs.length - 1].etaMs))}</td></tr>`).join("")}</table>`;
    };
    const parInp = (k, t, step) => `<label>${t}<input type="number" min="0" step="${step}" data-par="${k}" value="${p[k]}"></label>`;

    contenedor.innerHTML = `<div class="cx">
      <div class="cx-card"><h3>📈 Análisis de capacidad · Exportación a Nuevo Laredo</h3>
        <div class="cx-pegar"><textarea data-pegar placeholder="📋 Clic aquí y pega (Ctrl+V) la tabla de Tránsito Exportación de Adrematasa"></textarea>
          <span class="cx-msg ${est.meta ? "ok" : ""}">${est.meta ? `✓ ${est.filas.length} registros · pegado ${esc(fmtCorta(est.meta.importadoMs))}${est.meta.por ? " por " + esc(est.meta.por) : ""}` : "Aún no hay pegado"}</span></div></div>
      ${est.filas.length ? `
      <div class="cx-card"><h3>Embudo de exportación</h3><div class="cx-pipe">
        ${ETAPAS.map(([k, t, s]) => `<div class="cx-st ${k === CARGADO ? "hl" : ""}"><b>${cuenta[k] || 0}</b><small>${t}</small>${s ? `<small>${s}</small>` : ""}</div>`).join("")}
        <div class="cx-st pool"><b>${cuenta.POOL || 0}</b><small>Pool</small><small>cajas sin viaje</small></div></div>
        ${otros.length ? `<div class="cx-sub" style="margin-top:6px">Otros estatus: ${otros.map(([s, n]) => `${esc(s)} ${n}`).join(" · ")}</div>` : ""}</div>
      <div class="cx-g2">
        <div class="cx-card"><h3>Llegadas estimadas a Nuevo Laredo <span class="cx-sub">· ${carg.length} carros cargados</span></h3>
          <div class="cx-bars">${bl.map((b, i) => `<div class="cx-bar ${b.cls || ""} ${est.filtro === b.id ? "sel" : ""}" data-bl="${b.id}"><b>${nb[i]}</b><i style="height:${nb[i] ? Math.max(6, nb[i] / mx * 140) : 2}px"></i><small><b style="font-size:.75rem">${b.t}</b><br>${b.s}</small></div>`).join("")}</div>
          <div class="cx-sub" style="margin-top:6px">Clic en una barra para ver sus carros. Línea recta × ${p.factor} (Yucatán/Campeche × ${p.factorPen}) ÷ ${p.vel} km/h + ${p.horasDesc} h de descanso si el manejo pasa de ${p.umbralDesc} h, contado desde su última actualización (si la posición está vieja, desde ahora).</div></div>
        <div class="cx-card"><h3>Parámetros</h3><div class="cx-par">
          ${parInp("vel", "Velocidad promedio (km/h)", 1)}${parInp("factor", "Factor carretera (vs. línea recta)", 0.01)}${parInp("factorPen", "Factor Yucatán / Campeche", 0.01)}
          ${parInp("umbralDesc", "Descanso si el manejo pasa de (h)", 1)}${parInp("horasDesc", "Horas de descanso a sumar", 0.5)}${parInp("horasVieja", "Posición vieja después de (h)", 0.5)}</div>
          <h3 style="margin-top:14px">Alertas</h3>${al.join("")}</div>
      </div>
      <div class="cx-card"><h3>Carros cargados rumbo a Nuevo Laredo · ${ver.length}${sel ? ` <span class="cx-sub">(${esc(sel.t)} ${esc(sel.s)})</span>` : ""}</h3>
        <div class="cx-chips"><span class="cx-chip ${!sel ? "on" : ""}" data-bl="todos">Todos</span>${bl.map((b, i) => `<span class="cx-chip ${est.filtro === b.id ? "on" : ""}" data-bl="${b.id}">${b.t} ${b.s} · ${nb[i]}</span>`).join("")}
          <span class="cx-chip ${est.porCliente ? "on" : ""}" data-cli>Por cliente</span></div>
        <div class="cx-scroll">${est.porCliente ? porCli() : `<table><tr><th>Caja</th><th>Cliente</th><th>Carro / operador</th><th>Origen</th><th>Última posición</th><th class="n">Km a N. Laredo</th><th class="n">Horas</th><th>Llegada estimada</th><th class="n">Horas cargado</th></tr>
          ${ver.map((x) => `<tr><td><b>${esc(x.remolque)}</b><div class="cx-d">${esc(x.linea)}</div></td><td>${esc(x.cliente)}</td><td>${esc(x.carro)}<div class="cx-d">${esc(x.operador)}</div></td><td class="cx-d">${esc(x.origen)}</td>
            <td>${esc(x.posicion || "—")}<div class="cx-d">${x.vieja ? `<span class="cx-pill cx-p-r">${esc(horaCorta(x.actMs))} · vieja</span>` : x.actMs ? "act. " + esc(horaCorta(x.actMs)) : "sin hora"}</div></td>
            <td class="n">${x.km != null ? Math.round(x.km).toLocaleString("es-MX") : "—"}${x.recta != null ? `<div class="cx-d">${Math.round(x.recta)} en línea recta</div>` : ""}</td>
            <td class="n"><b>${x.horas != null ? x.horas.toFixed(1) : "—"}</b>${x.descanso ? `<div class="cx-d">incl. ${x.descanso} h desc.</div>` : ""}</td>
            <td style="white-space:nowrap">${pill(x)} <b>${esc(fmtCorta(x.etaMs))}</b>${x.vieja ? '<div class="cx-d">contada desde ahora</div>' : ""}</td><td class="n">${x.horasCargado ?? "—"}</td></tr>`).join("")}</table>`}</div></div>` : ""}
    </div>`;

    const ta = contenedor.querySelector("[data-pegar]");
    ta.addEventListener("paste", (ev) => {
      ev.preventDefault();
      const texto = (ev.clipboardData || window.clipboardData).getData("text");
      const msg = contenedor.querySelector(".cx-msg"); msg.className = "cx-msg"; msg.textContent = "Guardando…";
      guardarPegado(texto).then((r) => { msg.className = "cx-msg " + (r.ok ? "ok" : "err"); msg.textContent = r.msg; })
        .catch((e) => { msg.className = "cx-msg err"; msg.textContent = "No se pudo guardar: " + e.message; });
    });
    contenedor.querySelectorAll("[data-bl]").forEach((el) => el.addEventListener("click", () => {
      const id = el.dataset.bl; est.filtro = id === "todos" || est.filtro === id ? "todos" : id; pintar();
    }));
    contenedor.querySelector("[data-cli]")?.addEventListener("click", () => { est.porCliente = !est.porCliente; pintar(); });
    contenedor.querySelectorAll("[data-par]").forEach((el) => el.addEventListener("change", () => {
      const v = parseFloat(el.value); if (!(v >= 0)) return;
      if (el.dataset.par === "vel" && v <= 0) return;
      est.p = { ...est.p, [el.dataset.par]: v }; guardarParametros(); setTimeout(pintar, 0); // fuera del evento: el input se reemplaza al repintar
    }));
  }
  pintar();
}
