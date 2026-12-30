// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/public/js/reportes.js
// ##########################################################################
import { db } from "./firebase-config.js";
import {
  collection, onSnapshot, query, where, doc, writeBatch
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import {
  formatearFechaCorta, formatearHora12, sumarDias, calcularSemanaLaboral,
  numeroSemanaISO, formatearFechaDDMMYY, formatearFechaLargaCap,
  formatearFechaHoraGeneracion, escapeHtml as escapeHtmlCompartido,
  construirPaginaRH, construirPaginaNomina, construirHtmlReporteCompleto,
  idsIncluidosEnReporte, filtrarPendientes,
  festivosParaAtaf104, personasAtaf104, responsableAtaf104, construirPaginaAtaf104,
  fechaEnvioAtaf104, fechaLargaConDia, HORA_ENVIO_ATAF104, TEXTO_HORA_ENVIO_ATAF104, yaPasoHoraEnvioAtaf104, aplicarHorarioAtaf104
} from "./reportesHtml.js";
// 2026-11-18 (ATAF104): columna Festivo en el resumen y hoja ATAF104 en la
// vista previa (solo quien autoriza). El correo del ATAF104 sale solo, 3 días
// hábiles antes del festivo (automatizacion/generar-y-enviar-ataf104.mjs).
import { puedeUsarAtaf104, REF_CFG_FESTIVO, REF_ESTADO_FESTIVO, REF_FIRMA_ATAF104, abrirObservacionesAtaf104 } from "./formatoFestivo.js";
// 2026-11-20: correcciones después de nómina pendientes de informar (solo admin).
import { pintarSeccionCorrecciones } from "./correccionesNomina.js";
import { correccionesPendientes } from "./reportesHtml.js";

// Fecha local (yyyy-mm-dd) de un ISO.
function hoyLocalDe(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hoyLocalStr() {
  // Evita el corrimiento de un día que da toISOString() cerca de medianoche
  // en zonas horarias al oeste de UTC.
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// --- Horario semanal: mismos helpers que admin.js/equipo.js (se duplican
// aquí por la misma razón: cada pantalla arma su horario a partir de lo que
// tenga guardado el usuario, sin depender de un módulo compartido). ---
const NOMBRES_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
// Orden en el que se imprimen las columnas del resumen: Lunes...Domingo
// (el arreglo horarioSemanal guarda 0=domingo...6=sábado).
const ORDEN_COLUMNAS_DIA = [1, 2, 3, 4, 5, 6, 0];

function horarioSemanalPorDefault(diaDescansoActual) {
  return NOMBRES_DIA.map((_, i) => (
    i === diaDescansoActual
      ? { descanso: true, horaInicio: "", horaFin: "", comida: 0 }
      : { descanso: false, horaInicio: "08:00", horaFin: "17:00", comida: 1 }
  ));
}

function normalizarHorarioSemanal(u) {
  if (Array.isArray(u.horarioSemanal) && u.horarioSemanal.length === 7) {
    return u.horarioSemanal.map(dia => ({
      descanso: !!(dia && dia.descanso),
      horaInicio: (dia && dia.horaInicio) || "",
      horaFin: (dia && dia.horaFin) || "",
      comida: Number(dia && dia.comida) || 0
    }));
  }
  return horarioSemanalPorDefault(u.diaDescanso ?? 0);
}

function calcularHorasDia(horaInicio, horaFin) {
  if (!horaInicio || !horaFin) return 0;
  const [hi, mi] = horaInicio.split(":").map(Number);
  const [hf, mf] = horaFin.split(":").map(Number);
  if ([hi, mi, hf, mf].some(n => isNaN(n))) return 0;
  let minutos = (hf * 60 + mf) - (hi * 60 + mi);
  if (minutos <= 0) minutos += 24 * 60; // turno que cruza la medianoche
  return minutos / 60;
}

function calcularHorasNetasDia(horaInicio, horaFin, comida) {
  return Math.max(0, calcularHorasDia(horaInicio, horaFin) - (Number(comida) || 0));
}

function calcularHorasSemanales(horarioSemanal) {
  return horarioSemanal.reduce(
    (acc, dia) => acc + (dia.descanso ? 0 : calcularHorasNetasDia(dia.horaInicio, dia.horaFin, dia.comida)),
    0
  );
}

// "Semana N" a partir de una fecha suelta (para etiquetar de dónde viene un
// atrasado en el desglose del Resumen del periodo) — mismo cálculo que ya
// usa construirSeccionPendientes en reportesHtml.js para el PDF.
function semanaOriginalDe(fechaStr) {
  return numeroSemanaISO(sumarDias(calcularSemanaLaboral(fechaStr), 6));
}

function construirVista(contenedor, { esAdmin, uid }) {
  contenedor.innerHTML = `
    <section class="panel">
      <h2>Reportes</h2>
      <p class="nota">
        Elige la semana laboral (viernes a jueves) que quieres reportar — el resumen y los formatos de abajo usan esa
        semana. Por default solo se cuenta lo ya aprobado/confirmado — actívalo abajo si necesitas incluir pendientes
        y rechazados también.
      </p>
      <div class="fila-captura">
        <label>Semana
          <select id="rep-semana"></select>
        </label>
        <label class="campo-checkbox">
          <input type="checkbox" id="rep-incluir-todo">
          Incluir pendientes y rechazados
        </label>
      </div>
    </section>

    <section class="panel" style="margin-top:20px;">
      <h2>Resumen del periodo</h2>
      <p class="nota">Horas extra, vacaciones y faltas juntas por empleado, para la semana elegida arriba. Es un preliminar — en cuanto definamos los formatos exactos que necesitas para nómina, lo ajustamos. Si viendo la semana actual hay algo aprobado de semanas anteriores que todavía no se manda a nóminas, se suma aquí para que no se atrase más — marcado en color, con el detalle de dónde viene.</p>
      <div class="acciones-form">
        <button type="button" class="secundario" id="btn-exportar-resumen">Exportar CSV</button>
      </div>
      <div class="tabla-wrap">
        <table class="tabla" id="tabla-rep-resumen">
          <thead>
            <tr><th>Empleado</th><th>Horas extra</th><th>Festivo</th><th>Días de vacaciones</th><th>Faltas</th></tr>
          </thead>
          <tbody id="tbody-rep-resumen"><tr><td colspan="5">Cargando...</td></tr></tbody>
        </table>
      </div>
    </section>

    ${esAdmin ? `<div id="rep-correcciones"></div>` : ""}

    <section class="panel" style="margin-top:20px;">
      <h2>Formatos para imprimir</h2>
      <p class="nota">
        Usa la semana elegida arriba para generar un solo PDF con 2 páginas: REPORTE RH y REPORTE NOMINA de esa
        semana. Solo cuenta lo ya aprobado.
      </p>
      <div class="acciones-form">
        <button type="button" class="secundario" id="btn-vista-previa">VISTA PREVIA / IMPRIMIR</button>
      </div>
      <div id="rep-ataf104-aviso"></div>
    </section>

    <section class="panel" style="margin-top:20px;">
      <h2>Resumen de horarios (Word)</h2>
      <p class="nota">
        Un documento .docx con el horario semanal actual de ${esAdmin ? "cada empleado activo" : "cada empleado activo de tu equipo"}
        (entrada, salida, comida y total de horas), y una columna "Proyección" en blanco para anotar a mano una
        propuesta de ajuste futuro.
      </p>
      <div class="acciones-form">
        <button type="button" class="secundario" id="btn-resumen-horarios">Descargar resumen de horarios (.docx)</button>
      </div>
      <div id="horarios-docx-error" class="error"></div>
    </section>
  `;

  const selectSemana = contenedor.querySelector("#rep-semana");
  const chkIncluirTodo = contenedor.querySelector("#rep-incluir-todo");
  const tbodyResumen = contenedor.querySelector("#tbody-rep-resumen");
  const btnVistaPrevia = contenedor.querySelector("#btn-vista-previa");

  // Últimas 5 semanas laborales (viernes a jueves) hasta la actual, la más
  // reciente primero. El admin/supervisor casi siempre reporta la semana en
  // curso, pero a veces hay que ponerse al día con una semana anterior.
  const viernesSemanaActual = calcularSemanaLaboral(hoyLocalStr());
  const semanasDisponibles = Array.from({ length: 5 }, (_, i) => sumarDias(viernesSemanaActual, -7 * i));
  selectSemana.innerHTML = semanasDisponibles.map(viernes => {
    const jueves = sumarDias(viernes, 6);
    const numero = numeroSemanaISO(jueves);
    return `<option value="${viernes}">Semana ${numero} — De vie ${formatearFechaDDMMYY(viernes)} a jue ${formatearFechaDDMMYY(jueves)}</option>`;
  }).join("");

  let listaHoras = [];
  let listaVacaciones = [];
  let listaFaltas = [];
  let resumen = [];
  const mapUsuarios = new Map();

  const baseHoras = esAdmin
    ? collection(db, "solicitudes")
    : query(collection(db, "solicitudes"), where("supervisorId", "==", uid));
  const baseVacaciones = esAdmin
    ? collection(db, "solicitudesVacaciones")
    : query(collection(db, "solicitudesVacaciones"), where("supervisorId", "==", uid));
  const baseFaltas = esAdmin
    ? collection(db, "faltas")
    : query(collection(db, "faltas"), where("supervisorId", "==", uid));
  const baseUsuarios = esAdmin
    ? collection(db, "usuarios")
    : query(collection(db, "usuarios"), where("supervisorId", "==", uid));

  onSnapshot(baseHoras, (snap) => {
    listaHoras = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderTodo();
  });
  onSnapshot(baseVacaciones, (snap) => {
    listaVacaciones = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderTodo();
  });
  onSnapshot(baseFaltas, (snap) => {
    listaFaltas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderTodo();
  });
  onSnapshot(baseUsuarios, (snap) => {
    mapUsuarios.clear();
    snap.docs.forEach(d => mapUsuarios.set(d.id, d.data()));
    renderAvisoAtaf104();
  });

  // ---- Festivos y ATAF104 (2026-11-18) ----
  let festivos = [];
  let cfgAtaf104 = {};
  let estadoAtaf104 = {};
  let firmaAtaf104 = ""; // 2026-12-26: firmasPrivadas/ataf104Gerente
  const verAtaf104 = esAdmin && puedeUsarAtaf104();
  onSnapshot(doc(db, "configuracion", "diasFestivos"), (snap) => {
    const lista = snap.exists() && Array.isArray(snap.data().festivos) ? snap.data().festivos : [];
    festivos = lista.filter(f => f && f.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
    renderTodo();
  }, () => {});
  // Actividades por puesto (2026-11-20): sección 2 del ATAF104.
  let actividadesPuesto = [];
  if (verAtaf104) {
    onSnapshot(doc(db, "configuracion", "actividadesPuesto"), (snap) => {
      actividadesPuesto = snap.exists() && Array.isArray(snap.data().lista) ? snap.data().lista : [];
      renderAvisoAtaf104();
    }, () => {});
    onSnapshot(REF_CFG_FESTIVO(), (snap) => { cfgAtaf104 = snap.exists() ? snap.data() : {}; aplicarHorarioAtaf104(cfgAtaf104); renderAvisoAtaf104(); }, () => {});
    onSnapshot(REF_ESTADO_FESTIVO(), (snap) => { estadoAtaf104 = snap.exists() ? snap.data() : {}; renderAvisoAtaf104(); }, () => {});
    onSnapshot(REF_FIRMA_ATAF104(), (snap) => { firmaAtaf104 = snap.exists() ? (snap.data().imagen || "") : ""; }, () => {});
  }

  // Festivos de la semana elegida (o la siguiente) que llevan hoja ATAF104.
  function ataf104DeLaSemana() {
    if (!verAtaf104 || !selectSemana.value) return [];
    return festivosParaAtaf104({ festivos, viernes: selectSemana.value }).map(f => {
      const { personas, pendientes, sinActividades } = personasAtaf104({ listaHoras, mapUsuarios, fecha: f.fecha, actividades: actividadesPuesto });
      const envio = fechaEnvioAtaf104(f.fecha, festivos);
      const estado = estadoAtaf104[f.fecha] || {};
      return { festivo: f, personas, pendientes, sinActividades, envio, estado };
    }).filter(x => x.personas.length || x.pendientes.length);
  }

  // Aviso junto a "VISTA PREVIA / IMPRIMIR".
  function renderAvisoAtaf104() {
    const caja = contenedor.querySelector("#rep-ataf104-aviso");
    if (!caja) return;
    const lista = ataf104DeLaSemana();
    if (!lista.length) { caja.innerHTML = ""; return; }
    const ahora = new Date();
    const hoy = hoyLocalStr();
    const chip = (txt, fondo, color) => `<span style="display:inline-block;border-radius:10px;padding:1px 8px;font-size:11px;font-weight:600;background:${fondo};color:${color};white-space:nowrap;">${txt}</span>`;
    caja.innerHTML = lista.map(x => {
      const { festivo: f, personas, pendientes, sinActividades, envio, estado } = x;
      const yaToca = yaPasoHoraEnvioAtaf104(hoy, ahora.getHours(), ahora.getMinutes(), envio);
      const estatus = estado.enviadoEn
        ? chip(`Enviado ${new Date(estado.enviadoEn).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`, "#DCEAF7", "#185FA5")
        : hoy > f.fecha
          ? chip("No se envió", "#eee", "#555")
          : yaToca
            ? chip("Todavía no sale · revisa GitHub › Actions", "#FDECEA", "#8a2318")
            : chip("Programado", "#e3f1dc", "#3B7A1E");
      const incluye = personas.length
        ? `<b>Este reporte incluye el ATAF104 de ${escapeHtmlCompartido(f.nombre || "festivo")} (${escapeHtmlCompartido(formatearFechaLargaCap(f.fecha))})</b> · ${personas.length} persona${personas.length === 1 ? "" : "s"}`
        : `<b>ATAF104 de ${escapeHtmlCompartido(f.nombre || "festivo")} (${escapeHtmlCompartido(formatearFechaLargaCap(f.fecha))})</b> · todavía nadie aprobado, no entra a la vista previa`;
      return `<div style="display:flex;gap:10px;align-items:flex-start;background:#FFF6E0;border:1px solid #E9C46A;border-radius:10px;padding:10px 12px;margin-top:10px;font-size:13px;color:#6b4a06;">
        <span style="font-size:20px;line-height:1;">🎉</span>
        <div style="flex:1;min-width:0;">
          ${incluye}${pendientes.length ? ` ${chip(`${pendientes.length} pendiente${pendientes.length === 1 ? "" : "s"}`, "#FFF1CC", "#8a5a00")}` : ""}<br>
          ${sinActividades && sinActividades.length ? `<div style="margin:4px 0;color:#8a2318;">⚠️ Sin actividades capturadas para su puesto: <b>${sinActividades.map(escapeHtmlCompartido).join(", ")}</b>. Saldrá su motivo; captúralas en Configuración › RH › Actividades por puesto.</div>` : ""}
          Sale solo, en su propio correo, el <b>${escapeHtmlCompartido(fechaLargaConDia(envio))} a las ${TEXTO_HORA_ENVIO_ATAF104}</b> · ${estatus}
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="secundario btn-obs-ataf104" data-fecha="${f.fecha}">Observaciones</button>
            <span class="nota" style="margin:0;">Para reenviar o mandarlo antes: GitHub › Actions › "ATAF104" › Run workflow.</span>
          </div>
        </div>
      </div>`;
    }).join("");
    caja.querySelectorAll(".btn-obs-ataf104").forEach(b => b.addEventListener("click", () => {
      const f = festivos.find(x => x.fecha === b.dataset.fecha) || { fecha: b.dataset.fecha };
      abrirObservacionesAtaf104({ fecha: f.fecha, nombre: f.nombre, texto: ((cfgAtaf104.observaciones || {})[f.fecha]) || "" });
    }));
  }

  [selectSemana, chkIncluirTodo].forEach(el => el.addEventListener("change", renderTodo));

  function dentroDeRango(fechaStr) {
    if (!fechaStr || !selectSemana.value) return false;
    const viernes = selectSemana.value;
    const jueves = sumarDias(viernes, 6);
    return fechaStr >= viernes && fechaStr <= jueves;
  }

  function filtrar(lista, campoFecha) {
    return lista
      .filter(x => dentroDeRango(x[campoFecha]))
      .filter(x => chkIncluirTodo.checked || x.estatus === "aprobada");
  }

  function renderTodo() {
    const filtradasHoras = filtrar(listaHoras, "fecha");
    const filtradasVacaciones = filtrar(listaVacaciones, "fechaInicio");
    const filtradasFaltas = filtrar(listaFaltas, "fecha");

    // Atrasados (aprobados, de semanas ya pasadas, que todavía no se
    // mandan a nóminas — mismo criterio que usa el PDF en
    // reportesHtml.js). Es una lista fija: se calcula contra la semana
    // real actual, sin importar qué semana esté elegida en el filtro de
    // arriba. Solo se suman al resumen cuando estás viendo la semana
    // actual (la que sí se va a pagar) — si eliges una semana pasada nada
    // más para consultar, ese resumen se queda tal cual fue, sin atrasados
    // injertados.
    const viendoSemanaActual = selectSemana.value === viernesSemanaActual;
    const pendientes = viendoSemanaActual
      ? filtrarPendientes({ listaHoras, listaVacaciones, listaFaltas, viernes: viernesSemanaActual })
      : { horas: [], faltas: [], vacaciones: [] };

    resumen = construirResumen(filtradasHoras, filtradasVacaciones, filtradasFaltas, pendientes);
    renderResumen();
    renderAvisoAtaf104();
    if (esAdmin) pintarSeccionCorrecciones(contenedor.querySelector("#rep-correcciones"), () => ({ listaHoras, listaFaltas, mapUsuarios }));
  }

  // Junta horas extra, vacaciones y faltas del mismo rango en una fila por
  // empleado, más lo atrasado de semanas anteriores que aún no se ha
  // mandado a nóminas (se suma al total para pagarse ya, guardando el
  // desglose en `atrasados` para mostrarlo aparte). Preliminar: en cuanto
  // se definan los 2 formatos exactos para nómina, esto se ajusta a lo que
  // realmente hace falta.
  function construirResumen(filtradasHoras, filtradasVacaciones, filtradasFaltas, pendientes) {
    const porEmpleado = new Map();

    function obtener(id, nombre) {
      if (!id) return null;
      if (!porEmpleado.has(id)) {
        porEmpleado.set(id, { nombre: nombre || "", horas: 0, festivo: 0, fechasFestivo: new Set(), vacaciones: 0, faltas: 0, atrasados: [] });
      }
      const e = porEmpleado.get(id);
      if (nombre && !e.nombre) e.nombre = nombre;
      return e;
    }

    // Horas en día festivo van aparte (columna Festivo): se pagan distinto.
    const fechasFestivas = new Set(festivos.map(f => f.fecha));
    const sumarHoras = (e, s) => {
      const horas = Number(s.horas) || 0;
      if (fechasFestivas.has(s.fecha)) { e.festivo += horas; e.fechasFestivo.add(s.fecha); }
      else e.horas += horas;
      return horas;
    };
    filtradasHoras.forEach(s => {
      const e = obtener(s.empleadoId, s.empleadoNombre);
      if (e) sumarHoras(e, s);
    });
    filtradasVacaciones.forEach(s => {
      const e = obtener(s.empleadoId, s.empleadoNombre);
      if (e) e.vacaciones += Number(s.diasHabiles) || 0;
    });
    filtradasFaltas.forEach(f => {
      const e = obtener(f.empleadoId, f.empleadoNombre);
      if (e) e.faltas += 1;
    });

    pendientes.horas.forEach(s => {
      const e = obtener(s.empleadoId, s.empleadoNombre);
      if (!e) return;
      const horas = sumarHoras(e, s);
      e.atrasados.push({ tipo: fechasFestivas.has(s.fecha) ? "Horas en festivo" : "Horas extra", semana: semanaOriginalDe(s.fecha), cantidad: `${horas} h` });
    });
    pendientes.vacaciones.forEach(v => {
      const e = obtener(v.empleadoId, v.empleadoNombre);
      if (!e) return;
      const dias = Number(v.diasHabiles) || 0;
      e.vacaciones += dias;
      e.atrasados.push({ tipo: "Vacaciones", semana: semanaOriginalDe(v.fechaInicio), cantidad: `${dias} día${dias === 1 ? "" : "s"}` });
    });
    pendientes.faltas.forEach(f => {
      const e = obtener(f.empleadoId, f.empleadoNombre);
      if (!e) return;
      e.faltas += 1;
      e.atrasados.push({ tipo: "Falta", semana: semanaOriginalDe(f.fecha), cantidad: "1 día" });
    });

    return [...porEmpleado.values()].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  }

  function renderResumen() {
    if (resumen.length === 0) {
      tbodyResumen.innerHTML = `<tr><td colspan="5">Sin registros para este filtro.</td></tr>`;
      return;
    }
    tbodyResumen.innerHTML = resumen.map(e => {
      const tieneAtrasados = e.atrasados.length > 0;
      const detalleAtrasados = tieneAtrasados
        ? `<details class="detalle-atrasados">
            <summary>Incluye ${e.atrasados.length} atrasado${e.atrasados.length === 1 ? "" : "s"} de semana(s) anteriores</summary>
            <ul>
              ${e.atrasados.map(a => `<li>${escapeHtmlCompartido(a.tipo)} — Semana ${a.semana} — ${escapeHtmlCompartido(a.cantidad)}</li>`).join("")}
            </ul>
          </details>`
        : "";
      return `
        <tr class="${tieneAtrasados ? "fila-con-atrasado" : ""}">
          <td>${escapeHtmlCompartido(e.nombre)}${detalleAtrasados}</td>
          <td>${e.horas}</td>
          <td${e.festivo ? ` style="background:#FFF6E0;font-weight:700;color:#8a5a00;"` : ""}>${e.festivo ? `${e.festivo} h · ${[...e.fechasFestivo].sort().map(formatearFechaCorta).join(", ")}` : "—"}</td>
          <td>${e.vacaciones}</td>
          <td>${e.faltas}</td>
        </tr>
      `;
    }).join("");
  }

  contenedor.querySelector("#btn-exportar-resumen").addEventListener("click", () => {
    const numero = selectSemana.value ? numeroSemanaISO(sumarDias(selectSemana.value, 6)) : sufijoFecha();
    exportarCSV(`resumen_semana_${numero}.csv`,
      ["Empleado", "Horas extra", "Horas en festivo", "Días de vacaciones", "Faltas"],
      resumen.map(e => [e.nombre, e.horas, e.festivo, e.vacaciones, e.faltas])
    );
  });

  btnVistaPrevia.addEventListener("click", abrirVistaPreviaImprimir);

  contenedor.querySelector("#btn-resumen-horarios")?.addEventListener("click", generarResumenHorariosDocx);

  // Arma y descarga un .docx con el horario semanal actual de cada empleado
  // activo: un renglón por persona, una columna por día (Lunes...Domingo,
  // aunque horarioSemanal lo guarda 0=domingo...6=sábado), el total de
  // horas netas de la semana, y una columna "Proyección" en blanco para que
  // el admin anote a mano una propuesta de ajuste futuro directo en Word.
  // Se genera 100% en el navegador con la librería "docx" (sin backend),
  // igual que el resto de esta app.
  async function generarResumenHorariosDocx() {
    const errorDiv = contenedor.querySelector("#horarios-docx-error");
    const boton = contenedor.querySelector("#btn-resumen-horarios");
    errorDiv.textContent = "";
    boton.disabled = true;
    const textoOriginal = boton.textContent;
    boton.textContent = "Generando...";

    try {
      const {
        Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
        WidthType, HeadingLevel, AlignmentType, PageOrientation, ShadingType,
        Footer, PageNumber, TabStopType, Tab
      } = await import("https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.mjs");

      // Se calcula el horario y el total de cada quien primero, para poder
      // ordenar por total de mayor a menor (en vez del alfabético de antes).
      const empleados = [...mapUsuarios.entries()]
        .map(([id, u]) => ({ id, ...u }))
        .filter(u => u.estatus === "activo")
        .map(u => {
          const horario = normalizarHorarioSemanal(u);
          return { ...u, horario, total: calcularHorasSemanales(horario) };
        })
        .sort((a, b) => b.total - a.total);

      if (empleados.length === 0) {
        errorDiv.textContent = "No hay empleados activos para incluir en el resumen.";
        return;
      }

      // Todo el texto de la tabla va en Calibri 8pt (tamaño en docx se mide
      // en medios-puntos: 16 = 8pt) — es lo único a lo que aplica esta
      // fuente/tamaño, el título y el pie de página usan la suya propia.
      function celdaTexto(texto, { bold = false, italics = false, color, centrado = true } = {}) {
        return new Paragraph({
          alignment: centrado ? AlignmentType.CENTER : AlignmentType.LEFT,
          children: [new TextRun({ text: texto, bold, italics, color, font: "Calibri", size: 16 })]
        });
      }

      function celdaDia(dia) {
        if (!dia || dia.descanso) {
          return new TableCell({
            children: [celdaTexto("Descanso", { italics: true })]
          });
        }
        const horasNetas = calcularHorasNetasDia(dia.horaInicio, dia.horaFin, dia.comida);
        return new TableCell({
          children: [
            celdaTexto(`${dia.horaInicio}–${dia.horaFin}`, { bold: true }),
            celdaTexto(`${horasNetas.toFixed(2)} hrs trabajadas`),
            celdaTexto(`${dia.comida || 0} hrs comida`)
          ]
        });
      }

      const encabezados = ["Empleado", ...ORDEN_COLUMNAS_DIA.map(i => NOMBRES_DIA[i]), "Total actual", "Proyección"];
      const anchosColumna = [15, 9, 9, 9, 9, 9, 9, 9, 8, 14]; // suman 100% (Empleado más ancho por el "No. - Nombre")
      const filaEncabezado = new TableRow({
        tableHeader: true,
        children: encabezados.map((txt, i) => new TableCell({
          width: { size: anchosColumna[i], type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.SOLID, color: "2C1E0F" },
          children: [celdaTexto(txt, { bold: true, color: "FFFFFF" })]
        }))
      });

      const filasEmpleados = empleados.map(u => {
        const numeroTexto = u.numeroEmpleado || "—";
        return new TableRow({
          children: [
            new TableCell({
              width: { size: anchosColumna[0], type: WidthType.PERCENTAGE },
              children: [celdaTexto(`${numeroTexto} - ${u.nombre || ""}`, { bold: true, centrado: false })]
            }),
            ...ORDEN_COLUMNAS_DIA.map(i => celdaDia(u.horario[i])),
            new TableCell({
              width: { size: anchosColumna[8], type: WidthType.PERCENTAGE },
              children: [celdaTexto(u.total.toFixed(2), { bold: true })]
            }),
            new TableCell({
              width: { size: anchosColumna[9], type: WidthType.PERCENTAGE },
              children: [celdaTexto("")]
            })
          ]
        });
      });

      const tabla = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [filaEncabezado, ...filasEmpleados]
      });

      // Pie de página en una sola línea con 3 posiciones (tabulador central y
      // derecho calculados a partir del ancho útil de la hoja en landscape
      // letter menos los márgenes de arriba): "Generado el..." a la
      // izquierda, la razón social al centro, y número de página / total a
      // la derecha (sin la palabra "Total", solo "1/1", "1/2", etc.).
      const anchoUtil = 15840 - 560 - 560; // twips: ancho letter landscape - margen izq - margen der
      const piePagina = new Footer({
        children: [
          new Paragraph({
            tabStops: [
              { type: TabStopType.CENTER, position: 560 + anchoUtil / 2 },
              { type: TabStopType.RIGHT, position: 560 + anchoUtil }
            ],
            children: [
              new TextRun({ text: `Generado el ${formatearFechaHoraGeneracion()}`, font: "Calibri", size: 12 }),
              new TextRun({ children: [new Tab()] }),
              new TextRun({ text: "AUTOTRANSPORTES ALANIS, S.A. DE C.V.", font: "Calibri", size: 12, bold: true }),
              new TextRun({ children: [new Tab()] }),
              new TextRun({ children: [PageNumber.CURRENT, "/", PageNumber.TOTAL_PAGES], font: "Calibri", size: 12 })
            ]
          })
        ]
      });

      const doc = new Document({
        sections: [{
          properties: {
            page: {
              // 12240x15840 twips son las medidas de carta (8.5x11") en
              // vertical; con orientation LANDSCAPE la librería las voltea
              // para dar la hoja horizontal de 15840x12240 que usa el resto
              // de este documento (por eso el pie de página calcula su
              // ancho útil a partir de 15840). Sin esto, docx usa A4 por
              // default en vez de carta.
              size: { width: 12240, height: 15840, orientation: PageOrientation.LANDSCAPE },
              margin: { top: 720, bottom: 720, left: 560, right: 560 }
            }
          },
          footers: { default: piePagina },
          children: [
            new Paragraph({ text: "Resumen de horarios por empleado", heading: HeadingLevel.HEADING_1 }),
            new Paragraph({ text: "" }),
            tabla
          ]
        }]
      });

      const blob = await Packer.toBlob(doc);
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = `resumen_horarios_${hoyLocalStr()}.docx`;
      document.body.appendChild(enlace);
      enlace.click();
      document.body.removeChild(enlace);
      URL.revokeObjectURL(url);
    } catch (err) {
      errorDiv.textContent = "No se pudo generar el documento: " + err.message;
    } finally {
      boton.disabled = false;
      boton.textContent = textoOriginal;
    }
  }

  // Un solo PDF con 2 páginas: REPORTE RH (detalle por empleado) y
  // REPORTE NOMINA (cuadrícula semanal + "Pendientes de semanas anteriores").
  // Solo cuenta lo ya aprobado (documento formal, no depende del checkbox de
  // "incluir pendientes y rechazados"). El armado real de las 2 páginas vive
  // en js/reportesHtml.js — lo mismo que usa
  // automatizacion/generar-y-enviar-reporte.mjs para el correo automático de
  // los jueves, así que ambos lados siempre producen el mismo formato
  // exacto.
  //
  // Solo el ADMIN puede marcar como "enviado a nóminas": el mismo botón para
  // supervisor sigue siendo 100% de solo lectura (su reporte es un
  // preliminar de su equipo, no la entrega oficial). Para el admin, antes de
  // marcar se pide confirmación — así un click para nada más checar el
  // formato no marca nada por accidente; ver js/reportesHtml.js
  // (idsIncluidosEnReporte) para qué exactamente se marca.
  async function abrirVistaPreviaImprimir() {
    if (!selectSemana.value) {
      alert("Elige la semana en la sección Reportes de arriba.");
      return;
    }

    const viernes = selectSemana.value;
    const jueves = sumarDias(viernes, 6);
    const numeroSemana = numeroSemanaISO(jueves);
    const logoSrc = window.location.origin + "/img/logo-alanis.png";

    if (esAdmin) {
      const ids = idsIncluidosEnReporte({ listaHoras, listaVacaciones, listaFaltas, viernes, jueves });
      const total = ids.horas.length + ids.faltas.length + ids.vacaciones.length;
      if (total > 0) {
        const partes = [];
        if (ids.horas.length) partes.push(`${ids.horas.length} horas extra`);
        if (ids.faltas.length) partes.push(`${ids.faltas.length} falta(s)`);
        if (ids.vacaciones.length) partes.push(`${ids.vacaciones.length} vacación(es)`);
        const confirmado = confirm(
          `¿Confirmas que este reporte (Semana ${numeroSemana}) ya se entregó a nóminas?\n\n` +
          `Se marcarán como enviados: ${partes.join(", ")}.\n` +
          `Esto evita que se dupliquen o se pierdan en reportes futuros.\n\n` +
          `Cancelar solo abre la vista previa, sin marcar nada.`
        );
        if (confirmado) {
          try {
            await marcarComoEnviado(ids);
          } catch (err) {
            alert("No se pudo marcar como enviado: " + err.message + "\n\nSe abre la vista previa de todos modos.");
          }
        }
      }
    }

    const paginaRH = construirPaginaRH({ listaHoras, mapUsuarios, viernes, jueves, numeroSemana, logoSrc, festivos });
    const paginaNomina = construirPaginaNomina({ listaHoras, listaVacaciones, listaFaltas, mapUsuarios, viernes, jueves, numeroSemana, logoSrc, festivos });
    // Hojas ATAF104 (solo quien autoriza): festivos de esta semana o la
    // siguiente con personal aprobado. Fecha de solicitud = día en que salió
    // (o sale) el correo.
    const paginasExtra = ataf104DeLaSemana().filter(x => x.personas.length).map(x => construirPaginaAtaf104({
      fecha: x.festivo.fecha, festivoNombre: x.festivo.nombre || "", personas: x.personas,
      responsable: responsableAtaf104(mapUsuarios),
      fechaSolicitud: x.estado.enviadoEn ? hoyLocalDe(x.estado.enviadoEn) : x.envio,
      observaciones: ((cfgAtaf104.observaciones || {})[x.festivo.fecha]) || "",
      logoSrc, firmaSrc: firmaAtaf104, conSalto: true
    }));
    // 2026-11-05: en celular (y en la app instalada) el reporte se abre DENTRO
    // de la app, con barra "‹ Regresar" e "Imprimir / PDF". Antes abría una
    // ventana nueva que en la app instalada no tenía cómo regresar.
    if (esVistaMovil()) {
      abrirReporteEnApp(construirHtmlReporteCompleto({ paginaRH, paginaNomina, numeroSemana, mostrarBarraImprimir: false, paginasExtra }), numeroSemana);
      return;
    }
    const html = construirHtmlReporteCompleto({ paginaRH, paginaNomina, numeroSemana, paginasExtra });

    const ventana = window.open("", "_blank");
    if (!ventana) {
      alert("El navegador bloqueó la ventana emergente. Habilita ventanas emergentes para este sitio e intenta de nuevo.");
      return;
    }
    ventana.document.write(html);
    ventana.document.close();
  }

  function esVistaMovil() {
    return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true ||
      /iphone|ipad|ipod|android|mobi/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  // Reporte dentro de la app: capa a pantalla completa con un iframe.
  // 2026-11-05b (opción 2 de Ivan): la hoja de RH (vertical) va a lo ancho del
  // teléfono; la tabla de Nóminas (horizontal, 15 columnas) va a tamaño legible
  // dentro de un recuadro que se desliza de lado, con No. y Nombre fijos a la
  // izquierda. Todo esto es solo en pantalla: Imprimir / PDF saca las hojas
  // carta como siempre.
  function abrirReporteEnApp(html, numeroSemana) {
    const capa = document.createElement("div");
    capa.id = "reporte-en-app";
    capa.style.cssText = "position:fixed;inset:0;z-index:10000;background:#d9d4cc;display:flex;flex-direction:column;";
    capa.innerHTML = `
      <div style="flex:none;background:#2c1e0f;color:#fff;padding:calc(env(safe-area-inset-top, 0px) + 10px) 12px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;">
        <button type="button" data-rep="regresar" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.55);border-radius:9px;padding:8px 12px;font-size:14px;font-weight:700;cursor:pointer;">‹ Regresar</button>
        <b style="font-size:14px;">Semana ${numeroSemana}</b>
        <button type="button" data-rep="imprimir" style="background:#fff;color:#2c1e0f;border:0;border-radius:9px;padding:8px 12px;font-size:14px;font-weight:700;cursor:pointer;">Imprimir / PDF</button>
      </div>
      <iframe title="Reporte semana ${numeroSemana}" style="flex:1;width:1px;min-width:100%;border:0;background:#fff;"></iframe>`;
    // width:1px + min-width:100% evita que el iPhone estire el iframe al ancho del contenido.
    const iframe = capa.querySelector("iframe");
    const scrollPrevio = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const CSS_PANTALLA = `@media screen {
      html, body { margin:0; background:#fff; }
      .pagina { padding:10px 10px 18px; }
      .tabla-paginado { table-layout:fixed; width:100%; }
      .pagina-rh { max-width:none; }
      .pagina-nomina { border-top:6px solid #d9d4cc; }
      .desliza { overflow-x:auto; -webkit-overflow-scrolling:touch; border:1px solid #1a1a1a; }
      .desliza > table { width:auto !important; min-width:100%; border-collapse:separate !important; border-spacing:0; }
      .desliza th, .desliza td { font-size:11px !important; padding:5px 7px !important; border:0 !important; border-right:1px solid #1a1a1a !important; border-bottom:1px solid #1a1a1a !important; white-space:nowrap; }
      .pagina-nomina .col-puesto { max-width:none !important; min-width:120px; white-space:normal !important; word-break:normal !important; }
      .desliza .fijo { position:sticky; z-index:1; background:#fff; }
      .desliza th.fijo { background:#f7f8fa; z-index:2; }
      .desliza .fijo.ultimo { box-shadow:3px 0 4px -2px rgba(0,0,0,.3); }
      .desliza .fijo.nombre { white-space:normal !important; width:118px; min-width:118px; max-width:118px; }
      .aviso-desliza { font:600 11px -apple-system,'Segoe UI',Roboto,sans-serif; color:#6b5f52; margin:0 0 4px; }
    }
    @media print {
      .desliza { overflow:visible !important; border:0 !important; }
      .aviso-desliza { display:none !important; }
    }`;
    const preparar = () => {
      const d = iframe.contentDocument;
      if (!d || !d.head || d.getElementById("ajuste-pantalla")) return;
      const s = d.createElement("style"); s.id = "ajuste-pantalla"; s.textContent = CSS_PANTALLA; d.head.appendChild(s);
      // Tablas anchas (Nóminas y Pendientes) dentro de un recuadro que se desliza.
      d.querySelectorAll(".pagina-nomina .tabla-datos, .pagina-nomina .tabla-pendientes").forEach(tabla => {
        const caja = d.createElement("div"); caja.className = "desliza";
        tabla.parentNode.insertBefore(caja, tabla); caja.appendChild(tabla);
        const fijas = tabla.classList.contains("tabla-datos") ? 2 : 2; // No. Emp. y Nombre
        const filas = [...tabla.rows];
        const marcar = () => {
          let izq = 0;
          for (let k = 0; k < fijas; k++) {
            filas.forEach(fila => {
              const celda = fila.cells[k];
              if (!celda || celda.colSpan > 1) return;
              celda.classList.add("fijo"); if (k === 1) celda.classList.add("nombre"); if (k === fijas - 1) celda.classList.add("ultimo");
              celda.style.left = izq + "px";
            });
            const ref = filas.find(f => f.cells[k] && f.cells[k].colSpan === 1);
            izq += ref ? ref.cells[k].getBoundingClientRect().width : 0;
          }
        };
        marcar();
        if (caja.scrollWidth > caja.clientWidth + 4) {
          const aviso = d.createElement("div"); aviso.className = "aviso-desliza"; aviso.textContent = "Desliza la tabla →";
          caja.parentNode.insertBefore(aviso, caja);
        }
      });
    };
    iframe.addEventListener("load", preparar);
    // Sin esta etiqueta el teléfono dibuja la hoja a 980 px y la encoge (por eso se amontonaba).
    iframe.srcdoc = html.replace("<head>", '<head><meta name="viewport" content="width=device-width, initial-scale=1">');
    const cerrar = () => { capa.remove(); document.body.style.overflow = scrollPrevio; };
    capa.querySelector('[data-rep="regresar"]').addEventListener("click", cerrar);
    capa.querySelector('[data-rep="imprimir"]').addEventListener("click", () => {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); }
      catch (e) { alert("No se pudo abrir el menú de imprimir: " + e.message); }
    });
    document.body.appendChild(capa);
  }

  async function marcarComoEnviado(ids) {
    const ahoraIso = new Date().toISOString();
    const lote = writeBatch(db);
    ids.horas.forEach(id => lote.update(doc(db, "solicitudes", id), { enviadoANominaEn: ahoraIso }));
    ids.faltas.forEach(id => lote.update(doc(db, "faltas", id), { enviadoANominaEn: ahoraIso }));
    ids.vacaciones.forEach(id => lote.update(doc(db, "solicitudesVacaciones", id), { enviadoANominaEn: ahoraIso }));
    // Correcciones después de nómina que iban en este reporte: ya quedan informadas.
    const porDoc = new Map();
    correccionesPendientes({ listaHoras, listaFaltas }).forEach(({ col, id, doc: d }) => porDoc.set(`${col}/${id}`, { col, id, d }));
    porDoc.forEach(({ col, id, d }) => lote.update(doc(db, col, id), {
      correcciones: d.correcciones.map(c => c.informadaEn ? c : { ...c, informadaEn: ahoraIso, informadaVia: "reporte" })
    }));
    await lote.commit();
  }
}

export function iniciarReportesAdmin(contenedor) {
  construirVista(contenedor, { esAdmin: true, uid: null });
}

export function iniciarReportesSupervisor(contenedor, uid) {
  construirVista(contenedor, { esAdmin: false, uid });
}

function sufijoFecha() {
  return new Date().toISOString().slice(0, 10);
}

function exportarCSV(nombreArchivo, encabezados, filas) {
  const escaparCelda = (valor) => {
    const texto = (valor ?? "").toString();
    return /[",\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  const lineas = [encabezados, ...filas].map(fila => fila.map(escaparCelda).join(","));
  const contenido = "﻿" + lineas.join("\r\n"); // BOM: para que Excel abra bien los acentos
  const blob = new Blob([contenido], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombreArchivo;
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  URL.revokeObjectURL(url);
}