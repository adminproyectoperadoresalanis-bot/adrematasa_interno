/* ##########################################################################
   PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
   RUTA:     /workspaces/adrematasa_interno/public/js/calendarioVacaciones.js
   ##########################################################################
   Calendario mensual de vacaciones — v2 (2026-12-16), estilo "agenda"
   tomado de la PWA de Perla Floristería y pasado al tema Café y cobre.

   - Mes con semana de lunes a domingo. Hoy con contorno cobre, día elegido
     relleno. Cada persona fuera ese día = un puntito (celular) o sus
     iniciales (pantalla ancha). Verde aprobada, ámbar pendiente, rojo si
     se empalma con alguien del MISMO PUESTO.
   - Días festivos oficiales (Art. 74 LFT) sombreados con ★.
   - Abajo: quién falta el día elegido + resumen de todo el mes (Aprobadas,
     Pendientes de aprobar y Días festivos).
   - Datos en vivo de solicitudesVacaciones (pendiente/aprobada) y usuarios
     (puesto). El admin ve toda la empresa; el supervisor solo su equipo
     ({ uidSupervisor: uid }), y sus empalmes son solo entre su gente.
   - Los estilos van dentro de este archivo (se inyectan una vez), así que
     no hay que tocar index.html ni los CSS.
   ########################################################################## */

import { db } from "./firebase-config.js";
import {
  collection, onSnapshot, query, where
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
];

function pad2(n) { return String(n).padStart(2, "0"); }
function fechaStr(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function fechaObj(s) { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d); }
function mayus(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function fechaCorta(s) { const d = fechaObj(s); return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`; }
function iniciales(nombre) {
  const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return (partes[0][0] + (partes[1] ? partes[1][0] : "")).toUpperCase();
}
function escapeHtml(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// N-ésimo día de la semana de un mes (ej. "primer lunes de febrero"): mes
// 1-12, diaSemana 0=domingo...6=sábado, n=1,2,3...
function nEsimoDiaSemana(anio, mes, diaSemana, n) {
  const primerDia = new Date(anio, mes - 1, 1);
  const offset = (diaSemana - primerDia.getDay() + 7) % 7;
  return new Date(anio, mes - 1, 1 + offset + (n - 1) * 7);
}

// Días de descanso obligatorio, Art. 74 LFT (México). No se incluyen los
// que dependen de un evento variable (año de elección, ni la transmisión
// del Poder Ejecutivo Federal, que ya no cae en diciembre desde 2024).
function festivosOficiales(anio) {
  return [
    { fecha: `${anio}-01-01`, nombre: "Año Nuevo" },
    { fecha: fechaStr(nEsimoDiaSemana(anio, 2, 1, 1)), nombre: "Día de la Constitución" },
    { fecha: fechaStr(nEsimoDiaSemana(anio, 3, 1, 3)), nombre: "Natalicio de Benito Juárez" },
    { fecha: `${anio}-05-01`, nombre: "Día del Trabajo" },
    { fecha: `${anio}-09-16`, nombre: "Día de la Independencia" },
    { fecha: fechaStr(nEsimoDiaSemana(anio, 11, 1, 3)), nombre: "Día de la Revolución" },
    { fecha: `${anio}-12-25`, nombre: "Navidad" }
  ];
}

const ESTILOS = `
.vcal{--vc-cafe:var(--cafe,#2C1E0F);--vc-cobre:var(--cobre,#C0652A);--vc-cobre-txt:var(--cobre-txt,#A9531C);--vc-tarjeta:var(--tarjeta,#FFFDF9);--vc-linea:var(--linea,#EADFCF);--vc-tinte:var(--tinte,#F6E4D3);--vc-texto:var(--texto,#3A2A1A);--vc-tenue:var(--tenue,#8A7663);--vc-verde:var(--verde,#4E8A3E);--vc-ambar:var(--ambar,#C98A1F);--vc-rojo:var(--rojo,#C2412D);
  container-type:inline-size;max-width:1040px;margin:0 auto;color:var(--vc-texto);font-size:15px}
.vcal .vc-mes{background:var(--vc-tarjeta);border:1px solid var(--vc-linea);border-radius:16px;box-shadow:0 1px 2px rgba(44,30,15,.05),0 6px 18px rgba(44,30,15,.06);padding:12px 10px 10px}
.vcal .vc-cab{display:flex;align-items:center;gap:4px;margin-bottom:8px}
.vcal .vc-titulo{flex:1;text-align:center;font-family:var(--letra-titulo,Georgia,serif);font-weight:700;font-size:18px;color:var(--vc-cafe)}
.vcal button.vc-nav{background:none;border:0;font-size:24px;line-height:1;color:var(--vc-cobre);width:40px;height:36px;padding:0;border-radius:10px;cursor:pointer;box-shadow:none}
.vcal button.vc-nav:hover{background:var(--vc-tinte)}
.vcal button.vc-hoy{font-size:12px;font-weight:600;width:auto;padding:0 10px;border:1px solid var(--vc-linea);color:var(--vc-cobre-txt)}
.vcal .vc-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center}
.vcal .vc-dw{color:var(--vc-tenue);font-size:11px;font-weight:600;padding:2px 0 4px}
.vcal button.vc-d{position:relative;padding:8px 0 14px;border-radius:10px;border:0;background:none;font:inherit;font-size:14px;font-weight:400;color:var(--vc-texto);cursor:pointer;min-width:0;box-shadow:none}
.vcal button.vc-d:hover{background:var(--vc-tinte)}
.vcal button.vc-d.o{color:#cfc3b3}
.vcal button.vc-d.fin{color:var(--vc-tenue)}
.vcal button.vc-d.fes{background:var(--vc-tinte);color:var(--vc-cobre-txt);font-weight:700}
.vcal button.vc-d.fes::after{content:"★";position:absolute;top:2px;right:4px;font-size:8px;color:var(--vc-cobre)}
.vcal button.vc-d.hoy{box-shadow:inset 0 0 0 1.5px var(--vc-cobre)}
.vcal button.vc-d.sel{background:var(--vc-cobre);color:#fff;font-weight:700}
.vcal button.vc-d.sel::after{color:#fff}
.vcal button.vc-d.o.fes{background:none;color:#cfc3b3;font-weight:400;border-color:transparent}
.vcal button.vc-d.o.fes::after{content:none}
.vcal .vc-dot{position:absolute;bottom:4px;left:50%;transform:translateX(-50%);display:flex;gap:2px;align-items:center}
.vcal .vc-dot i{width:5px;height:5px;border-radius:50%;display:block}
.vcal .vc-dot b{font-size:9px;line-height:5px;color:var(--vc-tenue);font-weight:700}
.vcal .sel .vc-dot b{color:#fff}
.vcal .sel .vc-dot i{box-shadow:0 0 0 1px #fff}
.vcal i.ap{background:var(--vc-verde)} .vcal i.pe{background:var(--vc-ambar)} .vcal i.em{background:var(--vc-rojo)}
.vcal .vc-ini{display:none}
.vcal .vc-ley{display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:center;font-size:11.5px;color:var(--vc-tenue);margin:10px 0 2px}
.vcal .vc-ley span{display:flex;align-items:center;gap:5px}
.vcal .vc-ley i{width:8px;height:8px;border-radius:50%;display:block}
.vcal .vc-ley u{width:12px;height:12px;border-radius:4px;background:var(--vc-tinte);display:block}
.vcal .vc-sec{font-family:var(--letra-titulo,Georgia,serif);font-weight:700;font-size:16px;color:var(--vc-cafe);margin:18px 2px 8px;display:flex;align-items:baseline;gap:8px}
.vcal .vc-sec small{font-family:var(--letra,inherit);font-weight:500;font-size:12px;color:var(--vc-tenue)}
.vcal .vc-ev{display:flex;gap:10px;background:var(--vc-tarjeta);border:1px solid var(--vc-linea);border-radius:12px;padding:10px 11px;margin-bottom:7px;box-shadow:0 1px 3px rgba(44,30,15,.05);align-items:center}
.vcal .vc-bar{width:4px;align-self:stretch;border-radius:2px;flex:none;background:var(--vc-verde)}
.vcal .vc-ev.pe .vc-bar{background:var(--vc-ambar)} .vcal .vc-ev.em .vc-bar{background:var(--vc-rojo)} .vcal .vc-ev.fes .vc-bar{background:var(--vc-cobre)}
.vcal .vc-av{width:34px;height:34px;border-radius:50%;flex:none;display:grid;place-items:center;font-size:12px;font-weight:700;color:#fff;background:var(--vc-verde)}
.vcal .vc-ev.pe .vc-av{background:var(--vc-ambar)} .vcal .vc-ev.em .vc-av{background:var(--vc-rojo)} .vcal .vc-ev.fes .vc-av{background:var(--vc-tinte);color:var(--vc-cobre-txt);font-size:15px}
.vcal .vc-tt{flex:1;min-width:0}
.vcal .vc-tt b{display:block;font-size:14px}
.vcal .vc-tt span{display:block;color:var(--vc-tenue);font-size:12px;margin-top:1px}
.vcal .vc-tt .vc-warn{color:var(--vc-rojo);font-weight:600}
.vcal .vc-est{font-size:11px;font-weight:700;padding:3px 8px;border-radius:20px;flex:none;background:#E5F0E0;color:#3B6B2E}
.vcal .vc-est.pe{background:#F8EBCF;color:#8A5E10}
.vcal .vc-vacio{background:var(--vc-tarjeta);border:1px dashed var(--vc-linea);border-radius:12px;padding:16px;text-align:center;color:var(--vc-tenue);font-size:14px}
.vcal .vc-res{display:flex;gap:6px;flex-wrap:wrap;margin:0 2px 10px}
.vcal .vc-res span{background:var(--vc-tarjeta);border:1px solid var(--vc-linea);border-radius:20px;padding:4px 10px;font-size:12px;font-weight:600}
.vcal .vc-res span i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;vertical-align:1px}
.vcal .vc-grupo{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--vc-tenue);margin:12px 2px 6px}
.vcal .vc-error:empty{display:none}
@container (min-width:760px){
  .vcal .vc-mes{padding:16px 18px 14px}
  .vcal .vc-g{gap:6px}
  .vcal .vc-dw{font-size:12px;text-align:left;padding-left:8px}
  .vcal button.vc-d{height:92px;text-align:left;padding:7px 8px;border:1px solid var(--vc-linea);display:flex;flex-direction:column;align-items:flex-start;gap:4px;background:#fff}
  .vcal button.vc-d:hover{background:#FFF9F2}
  .vcal button.vc-d.o{background:transparent;border-color:transparent}
  .vcal button.vc-d.fes{background:var(--vc-tinte);border-color:#EBCDB2}
  .vcal button.vc-d.sel{background:#fff;color:var(--vc-texto);box-shadow:inset 0 0 0 2px var(--vc-cobre)}
  .vcal button.vc-d.hoy{box-shadow:none}
  .vcal button.vc-d.sel.hoy{box-shadow:inset 0 0 0 2px var(--vc-cobre)}
  .vcal button.vc-d.hoy .vc-n{background:var(--vc-cobre);color:#fff;border-radius:50%;width:24px;height:24px;display:grid;place-items:center;margin:-3px 0 0 -4px;font-weight:700}
  .vcal button.vc-d.fes::after{content:attr(data-fes);position:static;font-size:10px;font-weight:600;color:var(--vc-cobre-txt);line-height:1.15}
  .vcal .vc-dot{display:none}
  .vcal .vc-ini{display:flex;flex-wrap:wrap;gap:3px;margin-top:auto}
  .vcal .vc-ini i{font-style:normal;font-size:10px;font-weight:700;color:#fff;width:22px;height:22px;border-radius:50%;display:grid;place-items:center}
  .vcal .vc-ini i.mas{background:var(--vc-linea);color:var(--vc-tenue)}
  .vcal .vc-det{display:grid;grid-template-columns:1fr 1fr;gap:26px}
}`;

function inyectarEstilos() {
  if (document.getElementById("vcal-estilos")) return;
  const st = document.createElement("style");
  st.id = "vcal-estilos";
  st.textContent = ESTILOS;
  document.head.appendChild(st);
}

export function iniciarCalendarioVacaciones(contenedor, opciones) {
  const uidSupervisor = opciones && opciones.uidSupervisor;
  inyectarEstilos();

  // Si la pantalla se vuelve a abrir, suelta las escuchas anteriores.
  if (typeof contenedor._vcalApagar === "function") contenedor._vcalApagar();

  contenedor.innerHTML = `<div class="vcal"><div class="error vc-error"></div><div class="vc-cuerpo"></div></div>`;
  const raiz = contenedor.querySelector(".vcal");
  const cuerpo = raiz.querySelector(".vc-cuerpo");
  const errorDiv = raiz.querySelector(".vc-error");

  const hoyStr = fechaStr(new Date());
  let seleccion = hoyStr;
  const mes = fechaObj(hoyStr); mes.setDate(1);

  let usuariosPorId = {};
  let solicitudes = [];
  let cargoUsuarios = false, cargoSolicitudes = false;

  const queryUsuarios = uidSupervisor
    ? query(collection(db, "usuarios"), where("supervisorId", "==", uidSupervisor))
    : collection(db, "usuarios");
  const querySolicitudes = uidSupervisor
    ? query(collection(db, "solicitudesVacaciones"), where("supervisorId", "==", uidSupervisor))
    : collection(db, "solicitudesVacaciones");

  const soltar1 = onSnapshot(queryUsuarios, (snap) => {
    usuariosPorId = {};
    snap.docs.forEach(d => { usuariosPorId[d.id] = d.data(); });
    cargoUsuarios = true;
    render();
  }, (err) => { errorDiv.textContent = "No se pudieron cargar los empleados: " + err.message; });

  const soltar2 = onSnapshot(querySolicitudes, (snap) => {
    solicitudes = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(s => (s.estatus === "pendiente" || s.estatus === "aprobada") && s.fechaInicio && s.fechaFin);
    cargoSolicitudes = true;
    render();
  }, (err) => { errorDiv.textContent = "No se pudieron cargar las vacaciones: " + err.message; });

  contenedor._vcalApagar = () => { soltar1(); soltar2(); };

  raiz.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b || !raiz.contains(b)) return;
    if (b.dataset.nav) {
      mes.setMonth(mes.getMonth() + Number(b.dataset.nav));
      // Al cambiar de mes se elige el día 1 (o hoy, si es el mes actual).
      seleccion = hoyStr.slice(0, 7) === fechaStr(mes).slice(0, 7) ? hoyStr : fechaStr(mes);
      render();
    } else if (b.dataset.hoy) {
      seleccion = hoyStr;
      mes.setFullYear(Number(hoyStr.slice(0, 4)), Number(hoyStr.slice(5, 7)) - 1, 1);
      render();
    } else if (b.dataset.k) {
      seleccion = b.dataset.k;
      const f = fechaObj(seleccion); // tocar un día gris cambia de mes
      if (f.getMonth() !== mes.getMonth() || f.getFullYear() !== mes.getFullYear()) mes.setFullYear(f.getFullYear(), f.getMonth(), 1);
      render();
    }
  });

  function puestoDe(s) { return (usuariosPorId[s.empleadoId] || {}).puesto || ""; }
  function nombreDe(s) { return s.empleadoNombre || (usuariosPorId[s.empleadoId] || {}).nombre || "(sin nombre)"; }

  function render() {
    if (!cargoUsuarios || !cargoSolicitudes) {
      cuerpo.innerHTML = `<div class="vc-vacio">Cargando calendario…</div>`;
      return;
    }

    // Festivos del año visible y los vecinos (la cuadrícula puede asomarse
    // a diciembre/enero de otro año).
    const festivos = {};
    [mes.getFullYear() - 1, mes.getFullYear(), mes.getFullYear() + 1].forEach(a => {
      festivosOficiales(a).forEach(f => { festivos[f.fecha] = f.nombre; });
    });

    // Empalmes: mismo puesto y fechas que se cruzan, sin limitarse al mes
    // visible. Guarda con quién choca cada solicitud.
    const empalmes = new Map();
    for (let i = 0; i < solicitudes.length; i++) {
      for (let j = i + 1; j < solicitudes.length; j++) {
        const a = solicitudes[i], b = solicitudes[j];
        if (a.empleadoId === b.empleadoId) continue;
        const pa = puestoDe(a), pb = puestoDe(b);
        if (!pa || pa !== pb) continue;
        if (a.fechaInicio <= b.fechaFin && b.fechaInicio <= a.fechaFin) {
          if (!empalmes.has(a.id)) empalmes.set(a.id, new Set());
          if (!empalmes.has(b.id)) empalmes.set(b.id, new Set());
          empalmes.get(a.id).add(nombreDe(b));
          empalmes.get(b.id).add(nombreDe(a));
        }
      }
    }
    const clase = s => empalmes.has(s.id) ? "em" : (s.estatus === "aprobada" ? "ap" : "pe");
    const COLOR = { ap: "var(--vc-verde)", pe: "var(--vc-ambar)", em: "var(--vc-rojo)" };
    const ordenar = lista => lista.slice().sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || nombreDe(a).localeCompare(nombreDe(b)));

    // ---- Mes ----
    const inicio = new Date(mes); inicio.setDate(1 - ((mes.getDay() + 6) % 7)); // lunes visible
    const diasMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    const celdas = Math.ceil((((mes.getDay() + 6) % 7) + diasMes) / 7) * 7;

    let html = `<div class="vc-mes">
      <div class="vc-cab">
        <button type="button" class="vc-nav" data-nav="-1" aria-label="Mes anterior">‹</button>
        <span class="vc-titulo">${mayus(MESES[mes.getMonth()])} ${mes.getFullYear()}</span>
        <button type="button" class="vc-nav vc-hoy" data-hoy="1">Hoy</button>
        <button type="button" class="vc-nav" data-nav="1" aria-label="Mes siguiente">›</button>
      </div>
      <div class="vc-g">${["L", "M", "M", "J", "V", "S", "D"].map(x => `<div class="vc-dw">${x}</div>`).join("")}`;

    const d = new Date(inicio);
    for (let k = 0; k < celdas; k++) {
      const s = fechaStr(d);
      const fuera = d.getMonth() !== mes.getMonth();
      const finSemana = d.getDay() === 0 || d.getDay() === 6;
      const fes = festivos[s];
      const delDia = fuera ? [] : ordenar(solicitudes.filter(x => x.fechaInicio <= s && x.fechaFin >= s));
      const dots = delDia.slice(0, 3).map(x => `<i class="${clase(x)}"></i>`).join("") + (delDia.length > 3 ? "<b>+</b>" : "");
      const inis = delDia.slice(0, 3).map(x => `<i style="background:${COLOR[clase(x)]}" title="${escapeHtml(nombreDe(x))}">${escapeHtml(iniciales(nombreDe(x)))}</i>`).join("")
        + (delDia.length > 3 ? `<i class="mas" title="${delDia.length - 3} más">+${delDia.length - 3}</i>` : "");
      const titulo = [fes, ...delDia.map(nombreDe)].filter(Boolean).join(" · ");
      html += `<button type="button" class="vc-d${fuera ? " o" : ""}${finSemana ? " fin" : ""}${fes ? " fes" : ""}${s === seleccion ? " sel" : ""}${s === hoyStr ? " hoy" : ""}" data-k="${s}"${fes ? ` data-fes="${escapeHtml(fes)}"` : ""}${titulo ? ` title="${escapeHtml(titulo)}"` : ""}>`
        + `<span class="vc-n">${d.getDate()}</span>`
        + (dots ? `<span class="vc-dot">${dots}</span><span class="vc-ini">${inis}</span>` : "")
        + `</button>`;
      d.setDate(d.getDate() + 1);
    }
    html += `</div>
      <div class="vc-ley">
        <span><i class="ap"></i>Aprobada</span><span><i class="pe"></i>Pendiente</span>
        <span><i class="em"></i>Mismo puesto empalmado</span><span><u></u>Día festivo</span>
      </div>
    </div>`;

    // ---- Tarjetas ----
    const tarjeta = (s) => {
      const c = clase(s);
      const dias = Number(s.diasHabiles) || 0;
      const partes = [puestoDe(s), `${fechaCorta(s.fechaInicio)} al ${fechaCorta(s.fechaFin)}`, dias ? `${dias} día${dias === 1 ? "" : "s"} hábil${dias === 1 ? "" : "es"}` : ""].filter(Boolean);
      const con = empalmes.get(s.id);
      return `<div class="vc-ev ${c}"><div class="vc-bar"></div><div class="vc-av">${escapeHtml(iniciales(nombreDe(s)))}</div>
        <div class="vc-tt"><b>${escapeHtml(nombreDe(s))}</b><span>${escapeHtml(partes.join(" · "))}</span>
        ${con ? `<span class="vc-warn">⚠ Mismo puesto que ${escapeHtml([...con].join(", "))}</span>` : ""}</div>
        <span class="vc-est ${s.estatus === "aprobada" ? "" : "pe"}">${s.estatus === "aprobada" ? "Aprobada" : "Pendiente"}</span></div>`;
    };
    const tarjetaFestivo = (fecha, nombre, conFecha) => `<div class="vc-ev fes"><div class="vc-bar"></div><div class="vc-av">★</div>
      <div class="vc-tt"><b>${escapeHtml(nombre)}</b><span>${conFecha ? `${DIAS[fechaObj(fecha).getDay()]} ${fechaCorta(fecha)}` : "Día de descanso obligatorio (Art. 74 LFT)"}</span></div></div>`;

    // Día elegido
    const x = fechaObj(seleccion);
    const delSel = ordenar(solicitudes.filter(s => s.fechaInicio <= seleccion && s.fechaFin >= seleccion));
    let dia = `<div class="vc-sec">${mayus(DIAS[x.getDay()])} ${x.getDate()} de ${MESES[x.getMonth()]}<small>${delSel.length ? `${delSel.length} de vacaciones` : ""}</small></div>`;
    if (festivos[seleccion]) dia += tarjetaFestivo(seleccion, festivos[seleccion], false);
    dia += delSel.length ? delSel.map(tarjeta).join("") : `<div class="vc-vacio">Nadie de vacaciones este día.</div>`;

    // Todo el mes
    const mi = fechaStr(mes), mf = fechaStr(new Date(mes.getFullYear(), mes.getMonth() + 1, 0));
    const delMes = ordenar(solicitudes.filter(s => s.fechaInicio <= mf && s.fechaFin >= mi));
    const aprobadas = delMes.filter(s => s.estatus === "aprobada");
    const pendientes = delMes.filter(s => s.estatus !== "aprobada");
    const conEmpalme = delMes.filter(s => empalmes.has(s.id)).length;
    const fesMes = Object.keys(festivos).filter(k => k >= mi && k <= mf).sort();
    const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

    let res = `<div class="vc-sec">Todo ${MESES[mes.getMonth()]}</div>
      <div class="vc-res">
        <span><i style="background:var(--vc-verde)"></i>${plural(aprobadas.length, "aprobada", "aprobadas")}</span>
        <span><i style="background:var(--vc-ambar)"></i>${plural(pendientes.length, "pendiente", "pendientes")}</span>
        ${conEmpalme ? `<span><i style="background:var(--vc-rojo)"></i>${plural(conEmpalme, "con empalme", "con empalme")}</span>` : ""}
        ${fesMes.length ? `<span><i style="background:var(--vc-cobre)"></i>${plural(fesMes.length, "festivo", "festivos")}</span>` : ""}
      </div>`;
    if (!delMes.length && !fesMes.length) res += `<div class="vc-vacio">Sin vacaciones este mes.</div>`;
    if (aprobadas.length) res += `<div class="vc-grupo">Aprobadas</div>` + aprobadas.map(tarjeta).join("");
    if (pendientes.length) res += `<div class="vc-grupo">Pendientes de aprobar</div>` + pendientes.map(tarjeta).join("");
    if (fesMes.length) res += `<div class="vc-grupo">Días festivos</div>` + fesMes.map(k => tarjetaFestivo(k, festivos[k], true)).join("");

    cuerpo.innerHTML = html + `<div class="vc-det"><div>${dia}</div><div>${res}</div></div>`;
  }

  render();
}
