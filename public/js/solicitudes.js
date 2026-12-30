// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/public/js/solicitudes.js
// ##########################################################################
import { db } from "./firebase-config.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot, query, where
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
// 2026-11-18 (ATAF104): días festivos. Una fecha futura solo se puede capturar si
// es día festivo del catálogo (Configuración › Días festivos). En festivo el
// La solicitud guarda festivo: { fecha, nombre }.
// 2026-11-20: el motivo se elige de una lista (Cubrir falta de… / Volumen de
// cargas / Turno sin personal asignado); ya no hay texto libre ni justificación.
// En festivo se muestran las actividades del puesto+área (Configuración › RH ›
// Actividades por puesto); eso es lo que sale en la sección 2 del ATAF104.
// En festivo NO se pide motivo ni "a quién cubres": solo cuentan las
// actividades. Se guarda motivoTipo "festivo" y motivo "Día festivo: <nombre>".
function hoyLocalIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
import { avisarNuevaSolicitud } from "./avisoNuevaSolicitud.js";
// ATAF104 (2026-11-18): fecha límite = cuando sale el formato a nóminas.
import {
  fechaEnvioAtaf104, fechaLargaConDia, HORA_ENVIO_ATAF104, TEXTO_HORA_ENVIO_ATAF104, yaPasoHoraEnvioAtaf104, aplicarHorarioAtaf104,
  MOTIVOS_HORAS_EXTRA, textoMotivoHorasExtra, areaExcluidaHorasExtra, actividadesDePuesto
} from "./reportesHtml.js";
// 2026-11-20: el empleado ve si su solicitud se corrigió después de nómina.
import { chipCorregida } from "./correccionesNomina.js";

const ETIQUETAS_ESTATUS = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada"
};

function calcularHoras(horaInicio, horaFin) {
  const [hi, mi] = horaInicio.split(":").map(Number);
  const [hf, mf] = horaFin.split(":").map(Number);
  const minutosInicio = hi * 60 + mi;
  const minutosFin = hf * 60 + mf;
  let diff = minutosFin - minutosInicio;
  if (diff <= 0) diff += 24 * 60; // cruza medianoche
  return Math.round((diff / 60) * 100) / 100;
}

// ---- Solicitudes repetidas (2026-11-10, pedido de Ivan) ----------------------
// Dos solicitudes "se empalman" si sus horarios se cruzan, contando el turno que
// pasa de medianoche (22:00–02:00 del 3 choca con 01:00–03:00 del 4). "Mismo
// día" = otra solicitud con la misma fecha que no se cruza. Las rechazadas no
// cuentan (se pueden volver a pedir). Se compara contra lo que la pantalla ya
// tiene cargado: no gasta lecturas.
function intervaloDe(fecha, horaInicio, horaFin) {
  const [y, m, d] = String(fecha || "").split("-").map(Number);
  const [hi, mi] = String(horaInicio || "").split(":").map(Number);
  const [hf, mf] = String(horaFin || "").split(":").map(Number);
  if (!y || !m || !d || isNaN(hi) || isNaN(hf)) return null;
  const ini = Math.round(Date.UTC(y, m - 1, d) / 6e4) + hi * 60 + (mi || 0);
  let dur = (hf * 60 + (mf || 0)) - (hi * 60 + (mi || 0));
  if (dur <= 0) dur += 24 * 60; // cruza medianoche
  return { ini, fin: ini + dur };
}
// otras: solicitudes del MISMO empleado. Regresa { empalmes, mismoDia }.
function revisarChoques(fecha, horaInicio, horaFin, otras, excluirId) {
  const yo = intervaloDe(fecha, horaInicio, horaFin);
  const empalmes = [], mismoDia = [];
  if (!yo) return { empalmes, mismoDia };
  otras.forEach(s => {
    if (s.id === excluirId || s.estatus === "rechazada") return;
    const o = intervaloDe(s.fecha, s.horaInicio, s.horaFin);
    if (!o) return;
    if (yo.ini < o.fin && o.ini < yo.fin) empalmes.push(s);
    else if (s.fecha === fecha) mismoDia.push(s);
  });
  const orden = (a, b) => (a.fecha + a.horaInicio).localeCompare(b.fecha + b.horaInicio);
  return { empalmes: empalmes.sort(orden), mismoDia: mismoDia.sort(orden) };
}
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function fechaCorta(fechaStr) {
  const [y, m, d] = String(fechaStr || "").split("-").map(Number);
  return y && m && d ? `${d} ${MESES_CORTOS[m - 1]}` : (fechaStr || "");
}
function fechaCortaIso(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

function calcularSemanaLaboral(fechaStr) {
  // Semana laboral Alanis: viernes a jueves. Devuelve la fecha (yyyy-mm-dd) del viernes de esa semana.
  const d = new Date(fechaStr + "T00:00:00");
  const dow = d.getDay(); // 0=domingo ... 5=viernes ... 6=sabado
  const diffDias = (dow - 5 + 7) % 7;
  d.setDate(d.getDate() - diffDias);
  return d.toISOString().slice(0, 10);
}

export function iniciarVistaEmpleado(contenedor, datosUsuario, uid) {
  contenedor.innerHTML = `
    <section class="panel">
      <h2 id="titulo-form-solicitud">Nueva solicitud de horas extra</h2>
      <div id="solicitud-error" class="error"></div>
      <form id="form-solicitud">
        <div class="fila-captura">
          <label>Fecha trabajada
            <input type="date" id="sol-fecha" required>
          </label>
          <label>Hora de entrada
            <input type="time" id="sol-hora-inicio" required>
          </label>
          <label>Hora de salida
            <input type="time" id="sol-hora-fin" required>
          </label>
          <div class="resultado-horas">
            <span class="etiqueta-horas">Horas</span>
            <span id="horas-calculadas" class="valor-horas">—</span>
          </div>
        </div>
        <div id="sol-aviso-festivo"></div>
        <div id="sol-aviso-choque"></div>
        <label id="sol-motivo-caja">Motivo
          <select id="sol-motivo" required>
            <option value="">Elige el motivo…</option>
            ${MOTIVOS_HORAS_EXTRA.map(m => `<option value="${m.id}">${escapeHtml(m.etiqueta)}</option>`).join("")}
          </select>
        </label>
        <div id="sol-cubre-caja" class="oculto">
          <label>¿A quién cubres?
            <select id="sol-cubre-a"><option value="">Elige al compañero…</option></select>
          </label>
          <div class="nota" style="margin-top:-4px;">No aparecen Gerencia, Dirección ni empleados sin área.</div>
        </div>
        <div id="sol-actividades"></div>
        <div class="acciones-form">
          <button type="submit" id="btn-guardar-solicitud">Enviar solicitud</button>
          <button type="button" id="btn-cancelar-edicion" class="secundario oculto">Cancelar edición</button>
        </div>
      </form>
    </section>

    <section class="panel" style="margin-top:20px;">
      <h2>Mis solicitudes</h2>
      <div class="tabla-wrap">
        <table class="tabla" id="tabla-mis-solicitudes">
          <thead>
            <tr><th>Fecha</th><th>Horario</th><th>Horas</th><th>Motivo</th><th>Estatus</th><th>Comentario</th><th>Autorizó</th><th>Acción</th></tr>
          </thead>
          <tbody id="tbody-mis-solicitudes"><tr><td colspan="8">Cargando...</td></tr></tbody>
        </table>
      </div>
    </section>
  `;

  const form = contenedor.querySelector("#form-solicitud");
  const errorDiv = contenedor.querySelector("#solicitud-error");
  const tbody = contenedor.querySelector("#tbody-mis-solicitudes");
  const inputFecha = contenedor.querySelector("#sol-fecha");
  const inputInicio = contenedor.querySelector("#sol-hora-inicio");
  const inputFin = contenedor.querySelector("#sol-hora-fin");
  const inputMotivo = contenedor.querySelector("#sol-motivo");
  const horasCalculadas = contenedor.querySelector("#horas-calculadas");
  const tituloForm = contenedor.querySelector("#titulo-form-solicitud");
  const btnGuardar = contenedor.querySelector("#btn-guardar-solicitud");
  const btnCancelar = contenedor.querySelector("#btn-cancelar-edicion");

  let editandoId = null;
  let ultimaLista = []; // mis solicitudes (las llena el onSnapshot de abajo)

  // ---- Días festivos (2026-11-18, ATAF104) ----
  let festivos = []; // [{ fecha: "yyyy-mm-dd", nombre }]
  const avisoFestivo = contenedor.querySelector("#sol-aviso-festivo");
  const festivoDe = (fecha) => festivos.find(f => f.fecha === fecha) || null;
  onSnapshot(doc(db, "configuracion", "diasFestivos"), (snap) => {
    const lista = snap.exists() ? snap.data().festivos : null;
    festivos = Array.isArray(lista) ? lista.filter(f => f && f.fecha) : [];
    revisarFormulario();
    if (ultimaLista.length) renderTabla(ultimaLista);
  }, () => { /* sin catálogo: se comporta como antes, sin fechas futuras */ });
  // Hora y días de envío del ATAF104 (2026-12-30): los define Configuración › RH.
  onSnapshot(doc(db, "configuracion", "ataf104"), (snap) => {
    aplicarHorarioAtaf104(snap.exists() ? snap.data() : {});
    revisarFormulario();
  }, () => {});

  // ---- Motivo en lista + "Cubrir falta de" (2026-11-20) ----
  const cajaCubre = contenedor.querySelector("#sol-cubre-caja");
  const selectCubre = contenedor.querySelector("#sol-cubre-a");
  const cajaActividades = contenedor.querySelector("#sol-actividades");
  let directorio = [];        // configuracion/directorioEmpleados.lista [{ uid, nombre, area, puesto }]
  let actividadesPuesto = []; // configuracion/actividadesPuesto.lista [{ area, puesto, actividades }]
  let cubreAPendiente = null; // al editar, el compañero guardado (si el directorio llega después)
  function pintarCompaneros() {
    const elegido = selectCubre.value || (cubreAPendiente && cubreAPendiente.uid) || "";
    const lista = directorio.filter(e => e && e.uid !== uid && !areaExcluidaHorasExtra(e.area));
    const porArea = new Map();
    lista.forEach(e => { if (!porArea.has(e.area)) porArea.set(e.area, []); porArea.get(e.area).push(e); });
    const areas = [...porArea.keys()].sort((a, b) => a.localeCompare(b, "es"));
    let html = `<option value="">Elige al compañero…</option>` + areas.map(a => `<optgroup label="${escapeHtml(a)}">${porArea.get(a).sort((x, y) => x.nombre.localeCompare(y.nombre, "es")).map(e => `<option value="${escapeHtml(e.uid)}">${escapeHtml(e.nombre)}</option>`).join("")}</optgroup>`).join("");
    // Si el compañero guardado ya no está en la lista (dado de baja), se conserva.
    if (cubreAPendiente && cubreAPendiente.uid && !lista.some(e => e.uid === cubreAPendiente.uid)) {
      html += `<option value="${escapeHtml(cubreAPendiente.uid)}">${escapeHtml(cubreAPendiente.nombre || "")}</option>`;
    }
    selectCubre.innerHTML = html;
    selectCubre.value = elegido;
  }
  const cajaMotivo = contenedor.querySelector("#sol-motivo-caja");
  let enFestivo = false; // la fecha elegida es día festivo: sin motivo, solo actividades
  function pintarMotivo() {
    cajaMotivo.classList.toggle("oculto", enFestivo);
    inputMotivo.required = !enFestivo;
    const esCubrir = !enFestivo && inputMotivo.value === "cubrir_falta";
    cajaCubre.classList.toggle("oculto", !esCubrir);
    selectCubre.required = esCubrir;
  }
  inputMotivo.addEventListener("change", pintarMotivo);
  onSnapshot(doc(db, "configuracion", "directorioEmpleados"), (snap) => {
    directorio = snap.exists() && Array.isArray(snap.data().lista) ? snap.data().lista : [];
    pintarCompaneros();
  }, () => { /* sin directorio: la lista queda vacía */ });
  onSnapshot(doc(db, "configuracion", "actividadesPuesto"), (snap) => {
    actividadesPuesto = snap.exists() && Array.isArray(snap.data().lista) ? snap.data().lista : [];
    revisarFestivo();
  }, () => {});
  const misActividades = () => actividadesDePuesto(actividadesPuesto, datosUsuario.area, datosUsuario.puesto);
  function pintarActividades(festivoActivo) {
    enFestivo = !!festivoActivo;
    pintarMotivo();
    if (!enFestivo) { cajaActividades.innerHTML = ""; return; }
    const act = misActividades();
    const etiqueta = [datosUsuario.puesto, datosUsuario.area].filter(Boolean).map(escapeHtml).join(" · ") || "Sin puesto asignado";
    cajaActividades.innerHTML = act
      ? `<div style="font-weight:600;margin:10px 0 5px;">Actividades que vas a realizar</div>
         <div style="border:1px solid #cfe0cf;background:#F1F8F1;border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.5;"><div style="font-size:12px;font-weight:700;color:#2E7D46;margin-bottom:3px;">SEGÚN TU PUESTO · ${etiqueta}</div>${escapeHtml(act)}</div>
         <div class="nota" style="margin-top:5px;">Lo define la gerencia en Configuración › RH. Es lo que sale en la justificación del formato ATAF104; ya no lo escribes tú.</div>`
      : `<div style="border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin:10px 0;background:#FDECEA;border:1px solid #F3C2BC;color:#8a2318;">Tu puesto (${etiqueta}) todavía no tiene actividades capturadas para día festivo. Puedes enviar la solicitud, pero avísale a tu jefe para que las capture antes de que salga el formato ATAF104.</div>`;
  }
  // Pinta el aviso del festivo y regresa "futuro" si la fecha es futura y NO es festivo.
  function revisarFestivo() {
    avisoFestivo.innerHTML = "";
    const fecha = inputFecha.value;
    const f = fecha ? festivoDe(fecha) : null;
    if (f) {
      // Fecha límite: el ATAF104 sale N días hábiles antes del festivo a la hora configurada.
      const envio = fechaEnvioAtaf104(f.fecha, festivos);
      const ahora = new Date();
      const yaSalio = yaPasoHoraEnvioAtaf104(hoyLocalIso(), ahora.getHours(), ahora.getMinutes(), envio);
      const limite = yaSalio
        ? `<br><b>El formato de este festivo ya se envió a nóminas (${escapeHtml(fechaLargaConDia(envio))}, ${TEXTO_HORA_ENVIO_ATAF104}).</b> Esta solicitud ya no entra en la lista que recibe seguridad; avisa a tu jefe.`
        : `<br>Para que entres en la lista que recibe seguridad, <b>captúrala y que te la aprueben antes del ${escapeHtml(fechaLargaConDia(envio))} a las ${TEXTO_HORA_ENVIO_ATAF104}</b>.`;
      avisoFestivo.innerHTML = `<div style="border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin:10px 0;background:#FFF6E0;border:1px solid #E9C46A;color:#6b4a06;">🎉 <b>Día festivo: ${escapeHtml(f.nombre || "")}.</b> Esta solicitud entra al formato ATAF104 (personal que labora en día festivo).${limite}</div>`;
      pintarActividades(true);
      return null;
    }
    pintarActividades(false);
    if (fecha && fecha > hoyLocalIso()) {
      avisoFestivo.innerHTML = `<div style="border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin:10px 0;background:#FDECEA;border:1px solid #F3C2BC;color:#8a2318;"><b>Esa fecha todavía no ocurre.</b><br>Solo se pueden capturar fechas futuras cuando son día festivo.</div>`;
      return "futuro";
    }
    return null;
  }

  function actualizarHorasPreview() {
    if (inputInicio.value && inputFin.value) {
      const horas = calcularHoras(inputInicio.value, inputFin.value);
      horasCalculadas.textContent = horas;
    } else {
      horasCalculadas.textContent = "—";
    }
  }
  inputInicio.addEventListener("input", actualizarHorasPreview);
  inputFin.addEventListener("input", actualizarHorasPreview);

  // Aviso de solicitudes repetidas (2026-11-10): se revisa en cuanto hay fecha y
  // horario, y otra vez al enviar. Empalme con aprobada/pagada o con pendiente =
  // bloqueo; mismo día sin empalme = aviso y el botón dice "enviar de todos modos".
  const avisoChoque = contenedor.querySelector("#sol-aviso-choque");
  const ESTILO_BLOQUEO = "border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin:10px 0;background:#FDECEA;border:1px solid #F3C2BC;color:#8a2318;";
  const ESTILO_AVISO = "border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.5;margin:10px 0;background:#FFF6E0;border:1px solid #F0D79A;color:#6b4a06;";
  const describir = (s) => {
    const base = `${fechaCorta(s.fecha)}, ${s.horaInicio}–${s.horaFin} (${s.horas} h) · <b>${ETIQUETAS_ESTATUS[s.estatus] || s.estatus}</b>`;
    if (s.estatus !== "aprobada") return base;
    return base + (s.revisadoPorNombre ? ` por ${escapeHtml(s.revisadoPorNombre)}` : "") + (s.enviadoANominaEn ? ` · <b>enviada a nómina el ${fechaCortaIso(s.enviadoANominaEn)}</b>` : "");
  };
  // Regresa "bloqueo" | "aviso" | null y pinta el recuadro correspondiente.
  function revisarFormulario() {
    const textoBoton = editandoId ? "Guardar cambios" : "Enviar solicitud";
    btnGuardar.disabled = false;
    btnGuardar.textContent = textoBoton;
    avisoChoque.innerHTML = "";
    if (revisarFestivo() === "futuro") { btnGuardar.disabled = true; return "bloqueo"; }
    if (!inputFecha.value || !inputInicio.value || !inputFin.value) return null;
    const { empalmes, mismoDia } = revisarChoques(inputFecha.value, inputInicio.value, inputFin.value, ultimaLista, editandoId);
    if (empalmes.length) {
      const pagadaOAprobada = empalmes.filter(s => s.estatus === "aprobada");
      const pendientes = empalmes.filter(s => s.estatus === "pendiente");
      avisoChoque.innerHTML = pagadaOAprobada.length
        ? `<div style="${ESTILO_BLOQUEO}"><b>Ya tienes horas extra en ese horario.</b><br>${pagadaOAprobada.map(describir).join("<br>")}<br>Si fue un error, pide un ajuste sobre esa solicitud en lugar de crear otra.</div>`
        : `<div style="${ESTILO_BLOQUEO}"><b>Ya enviaste una solicitud en ese horario.</b><br>${pendientes.map(describir).join("<br>")}<br>Si quieres cambiarla, usa <b>Editar</b> en esa solicitud.
            ${pendientes.length === 1 ? `<div style="margin-top:8px;"><button type="button" class="secundario" id="btn-editar-choque">Editar la pendiente</button></div>` : ""}</div>`;
      const b = avisoChoque.querySelector("#btn-editar-choque");
      if (b) b.addEventListener("click", () => entrarModoEdicion(pendientes[0]));
      btnGuardar.disabled = true;
      return "bloqueo";
    }
    if (mismoDia.length) {
      avisoChoque.innerHTML = `<div style="${ESTILO_AVISO}"><b>Ese día ya tienes otra solicitud:</b><br>${mismoDia.map(describir).join("<br>")}<br>Como los horarios no se cruzan, sí puedes enviarla si fueron dos bloques distintos.</div>`;
      btnGuardar.textContent = editandoId ? "Guardar de todos modos" : "Sí, enviar de todos modos";
      return "aviso";
    }
    return null;
  }
  [inputFecha, inputInicio, inputFin].forEach(i => i.addEventListener("input", revisarFormulario));

  function entrarModoEdicion(s) {
    editandoId = s.id;
    inputFecha.value = s.fecha;
    inputInicio.value = s.horaInicio;
    inputFin.value = s.horaFin;
    // Solicitudes viejas (motivo en texto libre) no traen motivoTipo: hay que elegirlo.
    inputMotivo.value = MOTIVOS_HORAS_EXTRA.some(m => m.id === s.motivoTipo) ? s.motivoTipo : "";
    cubreAPendiente = s.cubreA || null;
    pintarCompaneros();
    selectCubre.value = (s.cubreA && s.cubreA.uid) || "";
    pintarMotivo();
    actualizarHorasPreview();
    tituloForm.textContent = "Editar solicitud";
    btnGuardar.textContent = "Guardar cambios";
    btnCancelar.classList.remove("oculto");
    revisarFormulario();
    form.scrollIntoView({ behavior: "smooth" });
  }

  function salirModoEdicion() {
    editandoId = null;
    cubreAPendiente = null;
    form.reset();
    pintarCompaneros();
    pintarMotivo();
    horasCalculadas.textContent = "—";
    tituloForm.textContent = "Nueva solicitud de horas extra";
    btnGuardar.textContent = "Enviar solicitud";
    btnCancelar.classList.add("oculto");
    revisarFormulario();
  }

  btnCancelar.addEventListener("click", salirModoEdicion);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorDiv.textContent = "";

    const fecha = inputFecha.value;
    const horaInicio = inputInicio.value;
    const horaFin = inputFin.value;
    const festivo = festivoDe(fecha);
    const motivoTipo = festivo ? "festivo" : inputMotivo.value;
    let cubreA = null;
    if (motivoTipo === "cubrir_falta") {
      const opcion = selectCubre.options[selectCubre.selectedIndex];
      if (!selectCubre.value || !opcion) {
        errorDiv.textContent = "Elige a qué compañero cubres.";
        return;
      }
      cubreA = { uid: selectCubre.value, nombre: opcion.textContent };
    }
    const motivo = festivo
      ? `Día festivo: ${festivo.nombre || festivo.fecha}`
      : textoMotivoHorasExtra(motivoTipo, cubreA && cubreA.nombre);

    if (!fecha || !horaInicio || !horaFin || !motivo) {
      errorDiv.textContent = "Completa todos los campos.";
      return;
    }
    const datoFestivo = festivo ? { fecha: festivo.fecha, nombre: festivo.nombre || "" } : null;

    const horas = calcularHoras(horaInicio, horaFin);
    if (horas <= 0) {
      errorDiv.textContent = "La hora de salida no puede ser igual a la de entrada.";
      return;
    }
    // Se revisa otra vez al enviar (la lista pudo cambiar mientras escribía).
    // El aviso de "mismo día" ya se mostró antes de presionar: aquí solo frena el empalme.
    if (revisarFormulario() === "bloqueo") return;

    try {
      if (editandoId) {
        await updateDoc(doc(db, "solicitudes", editandoId), {
          fecha,
          horaInicio,
          horaFin,
          horas,
          motivo,
          motivoTipo,
          cubreA,
          festivo: datoFestivo,
          semanaLaboral: calcularSemanaLaboral(fecha)
        });
        salirModoEdicion();
      } else {
        await addDoc(collection(db, "solicitudes"), {
          empleadoId: uid,
          empleadoNombre: datosUsuario.nombre,
          supervisorId: datosUsuario.supervisorId || null,
          fecha,
          horaInicio,
          horaFin,
          horas,
          motivo,
          motivoTipo,
          cubreA,
          festivo: datoFestivo,
          semanaLaboral: calcularSemanaLaboral(fecha),
          estatus: "pendiente",
          comentarioRevisor: null,
          revisadoPor: null,
          creadoEn: new Date().toISOString(),
          resueltoEn: null
        });
        form.reset();
        pintarMotivo();
        horasCalculadas.textContent = "—";
        revisarFormulario();

        // Aviso por correo a quien le toca aprobar (mejor esfuerzo — no
        // bloquea ni afecta el guardado de arriba, que ya quedó hecho).
        avisarNuevaSolicitud({
          datosUsuario,
          asunto: `Nueva solicitud de horas extra de ${datosUsuario.nombre}`,
          mensaje: `<p style="margin:0 0 12px;">${escapeHtml(datosUsuario.nombre)} envió una nueva solicitud de horas extra:</p>
<p style="margin:0 0 4px;"><strong>Fecha:</strong> ${fecha}${festivo ? ` (día festivo: ${escapeHtml(festivo.nombre || "")})` : ""}</p>
<p style="margin:0 0 4px;"><strong>Horario:</strong> ${horaInicio}–${horaFin} (${horas} h)</p>
${festivo
  ? `<p style="margin:0 0 12px;"><strong>Actividades (según su puesto):</strong> ${escapeHtml(misActividades() || "Sin actividades capturadas para su puesto")}</p>`
  : `<p style="margin:0 0 12px;"><strong>Motivo:</strong> ${escapeHtml(motivo)}</p>`}
<p style="margin:0;color:#555;font-size:0.9em;">Entra a Adrematasa Interno para aprobarla o rechazarla.</p>`,
          tituloBell: "Nueva solicitud de horas extra",
          mensajeBell: `${datosUsuario.nombre} envió una solicitud para tu revisión`,
          fechaEventoBell: `${formatearFechaLarga(fecha)}, ${horaInicio}–${horaFin}`
        });
      }
    } catch (err) {
      errorDiv.textContent = "No se pudo guardar la solicitud: " + err.message;
    }
  });

  const q = query(collection(db, "solicitudes"), where("empleadoId", "==", uid));

  onSnapshot(q, (snap) => {
    ultimaLista = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    ultimaLista.sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
    renderTabla(ultimaLista);
    revisarFormulario();
  }, (err) => {
    errorDiv.textContent = "No se pudieron cargar tus solicitudes: " + err.message;
  });

  function chipFestivo(s) {
    const f = s.festivo || festivoDe(s.fecha);
    return f ? `<br><span style="display:inline-block;margin-top:3px;background:#FFF1CC;color:#8a5a00;border-radius:10px;padding:1px 8px;font-size:11px;font-weight:600;white-space:nowrap;" title="Día festivo · formato ATAF104">🎉 ${escapeHtml(f.nombre || "Festivo")}</span>` : "";
  }

  function renderTabla(filas) {
    if (filas.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8">Aún no has enviado ninguna solicitud.</td></tr>`;
      return;
    }
    tbody.innerHTML = filas.map(s => `
      <tr data-id="${s.id}">
        <td>${s.fecha}${chipFestivo(s)}</td>
        <td>${s.horaInicio}–${s.horaFin}</td>
        <td>${s.horas}</td>
        <td>${escapeHtml(s.motivo)}</td>
        <td><span class="badge badge-${s.estatus}">${ETIQUETAS_ESTATUS[s.estatus] || s.estatus}</span>${chipCorregida(s)}</td>
        <td>${s.comentarioRevisor ? escapeHtml(s.comentarioRevisor) : "—"}</td>
        <td>${s.revisadoPorNombre ? escapeHtml(s.revisadoPorNombre) : "—"}</td>
        <td class="acciones">
          ${s.estatus === "pendiente" ? `
            <button type="button" class="btn-editar">Editar</button>
            <button type="button" class="btn-eliminar btn-rechazar">Eliminar</button>
          ` : celdaAjuste(s)}
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll("tr[data-id]").forEach(fila => {
      const id = fila.dataset.id;
      const solicitud = ultimaLista.find(s => s.id === id);
      fila.querySelector(".btn-editar")?.addEventListener("click", () => entrarModoEdicion(solicitud));
      fila.querySelector(".btn-eliminar")?.addEventListener("click", async () => {
        if (!confirm("¿Eliminar esta solicitud? No se puede deshacer.")) return;
        try {
          await deleteDoc(doc(db, "solicitudes", id));
          if (editandoId === id) salirModoEdicion();
        } catch (err) {
          errorDiv.textContent = "No se pudo eliminar la solicitud: " + err.message;
        }
      });
      fila.querySelector(".btn-solicitar-ajuste")?.addEventListener("click", () => {
        abrirModalAjuste(solicitud);
      });
      fila.querySelector(".btn-cancelar-ajuste")?.addEventListener("click", async () => {
        if (!confirm("¿Cancelar tu solicitud de ajuste? La solicitud se queda como está.")) return;
        try {
          await updateDoc(doc(db, "solicitudes", id), { ajusteSolicitud: null });
        } catch (err) {
          errorDiv.textContent = "No se pudo cancelar la solicitud de ajuste: " + err.message;
        }
      });
      fila.querySelector(".btn-ver-historial-ajustes")?.addEventListener("click", () => {
        abrirModalHistorialAjustes(solicitud);
      });
    });
  }

  // Botones/badge que van en la columna "Acción" de una solicitud ya
  // resuelta (aprobada o rechazada) — unificado con el mismo patrón de
  // "ajuste" que ya tiene vacaciones (28 sep 2026, ver ajusteSolicitud en el
  // doc de diseño). Si ya se mandó a nómina (enviadoANominaEn) ya no se
  // puede pedir ajuste — pero el historial (si ya tenía alguno) se sigue
  // pudiendo consultar.
  function celdaAjuste(s) {
    const historial = historialAjustesDe(s);
    const botonHistorial = historial.length > 0 ? ` <button type="button" class="secundario btn-ver-historial-ajustes">Ver historial</button>` : "";
    if (s.enviadoANominaEn) {
      return (botonHistorial || "—");
    }
    const a = s.ajusteSolicitud;
    let accion;
    if (a && a.estatus === "pendiente") {
      accion = ` <span class="badge badge-pendiente">Ajuste en revisión</span> <button type="button" class="secundario btn-cancelar-ajuste">Cancelar ajuste</button>`;
    } else if (a && a.estatus === "rechazada") {
      accion = ` <span class="badge badge-rechazada" title="${a.comentarioRevisor ? escapeHtml(a.comentarioRevisor) : "Sin comentario"}">Ajuste rechazado</span> <button type="button" class="secundario btn-solicitar-ajuste">Solicitar de nuevo</button>`;
    } else {
      accion = ` <button type="button" class="secundario btn-solicitar-ajuste">Solicitar ajuste</button>`;
    }
    return accion + botonHistorial;
  }

  // Historial de ajustes (más reciente primero) — combina lo que dejó el
  // atajo directo del admin ("Revertir a pendiente") con lo que dejó un
  // ajuste solicitado por el empleado y luego aprobado; ambos casos
  // escriben en el mismo arreglo historialAjustes (ver aprobaciones.js).
  function historialAjustesDe(s) {
    const entradas = Array.isArray(s.historialAjustes) ? s.historialAjustes : [];
    return [...entradas].sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""));
  }

  // Modal para que el empleado solicite que se revise de nuevo una solicitud
  // de horas extra ya resuelta (aprobada o rechazada) — por ejemplo si el
  // admin/supervisor se equivocó al resolverla. A diferencia del atajo
  // directo del admin ("Revertir a pendiente" en Gestión), esto queda en la
  // cola de "Ajustes pendientes" hasta que el admin lo apruebe o rechace.
  function abrirModalAjuste(solicitud) {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-tarjeta">
        <h2>Solicitar ajuste</h2>
        <p class="nota">Solicitud del <strong>${solicitud.fecha}</strong> (${solicitud.horaInicio}–${solicitud.horaFin}), actualmente <strong>${ETIQUETAS_ESTATUS[solicitud.estatus] || solicitud.estatus}</strong>. Al aprobarse tu ajuste, vuelve a "Pendiente" para que se revise de nuevo.</p>
        <div id="ajuste-error" class="error"></div>
        <label>Motivo del ajuste
          <textarea id="ajuste-motivo" rows="3"></textarea>
        </label>
        <div class="modal-acciones">
          <button type="button" class="secundario" id="btn-cancelar-ajuste-modal">Cancelar</button>
          <button type="button" id="btn-enviar-ajuste">Enviar solicitud</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const motivoA = overlay.querySelector("#ajuste-motivo");
    const errorA = overlay.querySelector("#ajuste-error");

    function cerrar() { overlay.remove(); }
    overlay.querySelector("#btn-cancelar-ajuste-modal").addEventListener("click", cerrar);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) cerrar(); });

    overlay.querySelector("#btn-enviar-ajuste").addEventListener("click", async () => {
      errorA.textContent = "";
      const motivo = motivoA.value.trim();
      if (!motivo) {
        errorA.textContent = "Explica brevemente por qué se debe revisar de nuevo.";
        return;
      }
      try {
        await updateDoc(doc(db, "solicitudes", solicitud.id), {
          ajusteSolicitud: {
            tipo: "revertir",
            motivo,
            estatus: "pendiente",
            creadoEn: new Date().toISOString(),
            comentarioRevisor: null,
            revisadoPor: null,
            revisadoPorNombre: null,
            resueltoEn: null
          }
        });
        cerrar();

        // Aviso por correo + campanita a quien le toca resolver el ajuste
        // (29 sep 2026, pedido de Ivan) — mismo mecanismo que ya usa una
        // solicitud nueva. Mejor esfuerzo: si falla, no afecta el guardado
        // de arriba, que ya quedó hecho.
        avisarNuevaSolicitud({
          datosUsuario,
          asunto: `Solicitud de ajuste de horas extra de ${datosUsuario.nombre}`,
          mensaje: `<p style="margin:0 0 12px;">${escapeHtml(datosUsuario.nombre)} solicitó que se revise de nuevo una solicitud de horas extra ya resuelta:</p>
<p style="margin:0 0 4px;"><strong>Fecha:</strong> ${solicitud.fecha}</p>
<p style="margin:0 0 4px;"><strong>Horario:</strong> ${solicitud.horaInicio}–${solicitud.horaFin} (${solicitud.horas} h)</p>
<p style="margin:0 0 4px;"><strong>Resultado actual:</strong> ${ETIQUETAS_ESTATUS[solicitud.estatus] || solicitud.estatus}</p>
<p style="margin:0 0 12px;"><strong>Motivo del ajuste:</strong> ${escapeHtml(motivo)}</p>
<p style="margin:0;color:#555;font-size:0.9em;">Entra a Adrematasa Interno para aprobarlo o rechazarlo.</p>`,
          tituloBell: "Solicitud de ajuste de horas extra",
          mensajeBell: `${datosUsuario.nombre} solicitó un ajuste para tu revisión`,
          fechaEventoBell: `${formatearFechaLarga(solicitud.fecha)}, ${solicitud.horaInicio}–${solicitud.horaFin}`
        });
      } catch (err) {
        errorA.textContent = "No se pudo enviar la solicitud: " + err.message;
      }
    });
  }

  // Historial de ajustes visible para el propio empleado (28 sep 2026,
  // decisión de Ivan: mismo nivel de detalle que ve el admin, incluyendo
  // quién lo autorizó — consistente con cómo ya se muestra "Autorizó" en el
  // resto de la app).
  function abrirModalHistorialAjustes(solicitud) {
    const ETIQUETAS_ORIGEN = { directo: "Directo (por el admin)", solicitado: "Solicitado por ti", correccion: "Corrección después de nómina (admin)" };
    const entradas = historialAjustesDe(solicitud);
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-tarjeta">
        <h2>Historial de ajustes</h2>
        <p class="nota">Solicitud del <strong>${solicitud.fecha}</strong> (${solicitud.horaInicio}–${solicitud.horaFin}).</p>
        <div class="tabla-wrap">
          <table class="tabla">
            <thead>
              <tr><th>Origen</th><th>Resultado anterior</th><th>Motivo</th><th>Resuelto por</th><th>Fecha</th></tr>
            </thead>
            <tbody>
              ${entradas.length === 0 ? `<tr><td colspan="5">Sin movimientos.</td></tr>` : entradas.map(h => `
                <tr>
                  <td>${ETIQUETAS_ORIGEN[h.origen] || h.origen || "—"}</td>
                  <td>${h.estatusAnterior ? (ETIQUETAS_ESTATUS[h.estatusAnterior] || h.estatusAnterior) : "—"}${h.comentarioRevisorAnterior ? ` — ${escapeHtml(h.comentarioRevisorAnterior)}` : ""}</td>
                  <td>${h.motivo ? escapeHtml(h.motivo) : "—"}</td>
                  <td>${h.resueltoPorNombre ? escapeHtml(h.resueltoPorNombre) : "—"}</td>
                  <td>${h.timestamp ? new Date(h.timestamp).toLocaleString("es-MX") : "—"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        <div class="modal-acciones">
          <button type="button" class="secundario" id="btn-cerrar-historial-ajustes">Cerrar</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    function cerrar() { overlay.remove(); }
    overlay.querySelector("#btn-cerrar-historial-ajustes").addEventListener("click", cerrar);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) cerrar(); });
  }
}

function escapeHtml(texto) {
  const div = document.createElement("div");
  div.textContent = texto || "";
  return div.innerHTML;
}

// "yyyy-mm-dd" -> "24 de agosto" — para la "fecha del evento" de la campanita
// (ver avisoNuevaSolicitud.js / notificaciones.js).
function formatearFechaLarga(fechaStr) {
  const d = new Date(fechaStr + "T00:00:00");
  if (isNaN(d.getTime())) return fechaStr;
  return d.toLocaleDateString("es-MX", { day: "numeric", month: "long" });
}