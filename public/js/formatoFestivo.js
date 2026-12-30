// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/public/js/formatoFestivo.js
// ##########################################################################
// ATAF104 — piezas de pantalla (2026-11-18, versión final de Ivan).
// La hoja del formato se arma en reportesHtml.js (construirPaginaAtaf104), la
// misma que usan la vista previa de Reportes y el correo automático
// (automatizacion/generar-y-enviar-ataf104.mjs, N días hábiles antes del
// festivo a la hora configurada). Aquí solo queda:
//   - puedeUsarAtaf104(): solo quien autoriza ve el ATAF104 en Reportes.
//   - iniciarConfigFestivo(): Configuración › 1 · RH › destinatarios (Para/CC).
//   - abrirObservacionesAtaf104(): "Observaciones adicionales" de un festivo.
// Datos en configuracion/ataf104 (configuracion: lectura con sesión, escritura
// solo admin — no se tocan reglas):
//   destinatarios: { para: [correos], cc: [correos] }
//   observaciones: { "<fecha>": "texto" }
//   horario: { diasHabiles: 3, hora: "12:30" }   (2026-12-30, editable aquí)
// El envío lo anota el workflow en configuracion/ataf104Estado { "<fecha>": { enviadoEn, ... } }.
//
// 2026-11-20: "Actividades por puesto" (tarjeta nueva en Configuración › RH,
// justo debajo de la del ATAF104; la crea iniciarConfigFestivo, así que
// configuracion.js no cambia). Datos en configuracion/actividadesPuesto:
//   lista: [{ area, puesto, actividades }]
// Es lo que sale en la sección 2 del ATAF104 y lo que ve el empleado al pedir
// horas extra en festivo. Al abrirse también refresca
// configuracion/directorioEmpleados (lista para "Cubrir falta de"; la mantiene
// la función actualizarDirectorioEmpleados, esto sirve como carga inicial).

import { db } from "./firebase-config.js";
import {
  doc, getDoc, setDoc, updateDoc, onSnapshot, collection, getDocs
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import { CORREO_AUTORIZA_ATAF104, DIAS_HABILES_ENVIO_ATAF104, TEXTO_HORA_ENVIO_ATAF104, RANGO_HORA_ATAF104, RANGO_DIAS_ATAF104, aplicarHorarioAtaf104, textoHora12, diasHabilesAntes, fechaLargaConDia, COLECCION_FIRMAS, DOC_FIRMA_ATAF104, areaExcluidaHorasExtra, actividadesDePuesto } from "./reportesHtml.js";
import { AREAS_DEFAULT } from "./estructuraOrganizacional.js";

export const REF_CFG_FESTIVO = () => doc(db, "configuracion", "ataf104");
export const REF_ESTADO_FESTIVO = () => doc(db, "configuracion", "ataf104Estado");
// 2026-12-26: firma del Gerente del área. Regla: solo la lee y escribe quien
// autoriza (CORREO_AUTORIZA_ATAF104); el correo automático la lee con la
// cuenta de servicio. Doc: { imagen: "data:image/png;base64,...", actualizadoEn }
export const REF_FIRMA_ATAF104 = () => doc(db, COLECCION_FIRMAS, DOC_FIRMA_ATAF104);

export function puedeUsarAtaf104() {
  const u = getAuth().currentUser;
  return !!(u && String(u.email || "").toLowerCase() === CORREO_AUTORIZA_ATAF104);
}

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const correoValido = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(t || "").trim());
const listaCorreos = (txt) => String(txt || "").split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
const destinatariosDe = (cfg) => {
  const d = (cfg && cfg.destinatarios) || {};
  return { para: Array.isArray(d.para) ? d.para : [], cc: Array.isArray(d.cc) ? d.cc : [] };
};

// Configuración › 1 · RH › "Formato día festivo ATAF104 (correo)" — igual que
// "Reporte semanal de nómina" (lo llama configuracion.js).
export function iniciarConfigFestivo(cuerpo, resumen) {
  crearTarjetaActividades(cuerpo);
  cuerpo.innerHTML = `
    <p class="nota">
      El formato ATAF104 (personal que labora en día festivo) se manda <strong>solo</strong>, <b id="ffc-txt-dias">${DIAS_HABILES_ENVIO_ATAF104}</b> días hábiles antes de
      cada festivo a las <b id="ffc-txt-hora">${TEXTO_HORA_ENVIO_ATAF104}</b> (hora de Nuevo Laredo), con las solicitudes de horas extra aprobadas a esa hora. Un día
      hábil antes te llega aviso. Aquí defines cuándo sale y a quién llega. Separa varios correos con comas.
    </p>
    <div id="ffc-error" class="error"></div>
    <p id="ffc-exito" class="nota oculto" style="color:#1c7a41;"></p>
    <div style="display:flex; gap:14px; flex-wrap:wrap; margin-bottom:12px;">
      <div>
        <label for="ffc-dias" style="display:block; font-weight:600; margin-bottom:4px;">Días hábiles antes del festivo</label>
        <input type="number" id="ffc-dias" min="${RANGO_DIAS_ATAF104.min}" max="${RANGO_DIAS_ATAF104.max}" step="1" style="width:110px;">
      </div>
      <div>
        <label for="ffc-hora" style="display:block; font-weight:600; margin-bottom:4px;">Hora de envío</label>
        <input type="time" id="ffc-hora" min="${RANGO_HORA_ATAF104.min}" max="${RANGO_HORA_ATAF104.max}" step="300" style="width:130px;">
      </div>
    </div>
    <p class="nota" id="ffc-proximo" style="margin:-4px 0 12px;"></p>
    <div>
      <label for="ffc-para" style="display:block; font-weight:600; margin-bottom:4px;">Destinatarios (Para)</label>
      <input type="text" id="ffc-para" style="width:100%;" placeholder="nominas@alanis.com.mx">
    </div>
    <div style="margin-top:12px;">
      <label for="ffc-cc" style="display:block; font-weight:600; margin-bottom:4px;">Con copia (CC) — opcional</label>
      <input type="text" id="ffc-cc" style="width:100%;" placeholder="ilanda@alanis.com.mx">
    </div>
    ${puedeUsarAtaf104() ? `
    <div style="margin-top:18px; padding-top:14px; border-top:1px solid #e5ddd0; margin-bottom:6px;">
      <div style="font-weight:600; margin-bottom:4px;">Firma del Gerente del área</div>
      <p class="nota" style="margin:0 0 8px;">Sale sobre tu nombre en el ATAF104 (vista previa y correo). Solo tú la puedes ver o cambiar; no queda en ningún archivo público. Sube una imagen PNG o JPG de tu firma (si trae fondo blanco, se vuelve transparente).</p>
      <div id="ffc-firma-vista" style="min-height:70px; display:flex; align-items:center; justify-content:center; background:#fff; border:1px dashed #d8cbb8; border-radius:10px; padding:8px; margin-bottom:8px;"><span class="nota">Cargando…</span></div>
      <div class="error" id="ffc-firma-error"></div>
      <div class="acciones-form" style="display:flex; gap:8px; flex-wrap:wrap;">
        <label class="secundario" style="display:inline-block; padding:10px 14px; border-radius:10px; cursor:pointer; font-weight:600;">Subir firma<input type="file" id="ffc-firma-archivo" accept="image/png,image/jpeg" style="display:none;"></label>
        <button type="button" class="secundario" id="ffc-firma-quitar">Quitar firma</button>
      </div>
    </div>` : ""}
    <div class="acciones-form" style="margin-top:14px;"><button type="button" id="ffc-guardar">Guardar cambios</button></div>`;
  if (puedeUsarAtaf104()) iniciarFirmaAtaf104(cuerpo);
  const inPara = cuerpo.querySelector("#ffc-para"), inCc = cuerpo.querySelector("#ffc-cc");
  const inDias = cuerpo.querySelector("#ffc-dias"), inHora = cuerpo.querySelector("#ffc-hora");
  const pintarProximo = () => {
    // Vista rápida de cuándo saldría el próximo festivo con lo que está escrito (sin guardar).
    const caja = cuerpo.querySelector("#ffc-proximo");
    const hoy = new Date().toLocaleDateString("en-CA");
    const f = festivosCfg.find(x => x.fecha >= hoy);
    const dias = Number(inDias.value), hora = inHora.value;
    if (!f || !Number.isInteger(dias) || !/^\d{2}:\d{2}$/.test(hora)) { caja.textContent = ""; return; }
    const envio = diasHabilesAntes(f.fecha, dias, festivosCfg);
    const [h, m] = hora.split(":").map(Number);
    caja.innerHTML = `Próximo: <b>${esc(f.nombre || f.fecha)}</b> (${esc(fechaLargaConDia(f.fecha))}) → sale el <b>${esc(fechaLargaConDia(envio))} a las ${esc(textoHora12(h, m))}</b>.`
      + (envio < hoy ? ` <span style="color:#8a2318;">Esa fecha ya pasó: si no se ha enviado, sale en el siguiente disparo.</span>` : "");
  };
  let festivosCfg = [];
  onSnapshot(doc(db, "configuracion", "diasFestivos"), (s) => {
    const l = s.exists() ? s.data().festivos : null;
    festivosCfg = (Array.isArray(l) ? l.filter(f => f && f.fecha) : []).sort((a, b) => a.fecha.localeCompare(b.fecha));
    pintarProximo();
  }, () => {});
  inDias.addEventListener("input", pintarProximo);
  inHora.addEventListener("input", pintarProximo);
  onSnapshot(REF_CFG_FESTIVO(), (s) => {
    const datosCfg = s.exists() ? s.data() : {};
    const d = destinatariosDe(datosCfg);
    const hz = aplicarHorarioAtaf104(datosCfg);
    inDias.value = hz.diasHabiles;
    inHora.value = hz.horaStr;
    cuerpo.querySelector("#ffc-txt-dias").textContent = hz.diasHabiles;
    cuerpo.querySelector("#ffc-txt-hora").textContent = TEXTO_HORA_ENVIO_ATAF104;
    pintarProximo();
    inPara.value = d.para.join(", ");
    inCc.value = d.cc.join(", ");
    if (resumen) resumen.textContent = d.para.length
      ? `${DIAS_HABILES_ENVIO_ATAF104} días hábiles antes, ${TEXTO_HORA_ENVIO_ATAF104} · ${d.para.length} destinatario${d.para.length === 1 ? "" : "s"}${d.cc.length ? ` + ${d.cc.length} CC` : ""}`
      : "Sin destinatarios todavía";
  });
  cuerpo.querySelector("#ffc-guardar").addEventListener("click", async () => {
    const e = cuerpo.querySelector("#ffc-error"), ok = cuerpo.querySelector("#ffc-exito");
    e.textContent = ""; ok.classList.add("oculto");
    const para = listaCorreos(inPara.value), cc = listaCorreos(inCc.value).filter(c => !para.includes(c));
    const malos = [...para, ...cc].filter(c => !correoValido(c));
    if (!para.length) { e.textContent = 'Agrega al menos un correo en "Destinatarios (Para)".'; return; }
    if (malos.length) { e.textContent = "Correo no válido: " + malos.join(", "); return; }
    const dias = Number(inDias.value), hora = inHora.value;
    if (!Number.isInteger(dias) || dias < RANGO_DIAS_ATAF104.min || dias > RANGO_DIAS_ATAF104.max) {
      e.textContent = `Los días hábiles deben ser de ${RANGO_DIAS_ATAF104.min} a ${RANGO_DIAS_ATAF104.max}.`; return;
    }
    if (!/^\d{2}:\d{2}$/.test(hora) || hora < RANGO_HORA_ATAF104.min || hora > RANGO_HORA_ATAF104.max) {
      e.textContent = `La hora de envío debe ser entre ${RANGO_HORA_ATAF104.min} y ${RANGO_HORA_ATAF104.max} (son las horas en que GitHub revisa).`; return;
    }
    try {
      // updateDoc reemplaza "destinatarios" y "horario" completos sin tocar las observaciones.
      const actual = await getDoc(REF_CFG_FESTIVO());
      const datos = { destinatarios: { para, cc }, horario: { diasHabiles: dias, hora }, actualizadoEn: new Date().toISOString() };
      if (actual.exists()) await updateDoc(REF_CFG_FESTIVO(), datos);
      else await setDoc(REF_CFG_FESTIVO(), datos);
      ok.textContent = "Guardado. El horario y los destinatarios se usan desde el próximo envío del ATAF104.";
      ok.classList.remove("oculto");
    } catch (x) { e.textContent = "No se pudo guardar: " + x.message; }
  });
}

// ---- Firma del Gerente del área (2026-12-26) ----
function iniciarFirmaAtaf104(cuerpo) {
  const vista = cuerpo.querySelector("#ffc-firma-vista");
  const err = cuerpo.querySelector("#ffc-firma-error");
  const pintar = (src) => {
    vista.innerHTML = src
      ? `<img src="${src}" alt="Firma" style="max-height:70px; max-width:100%;">`
      : `<span class="nota">Sin firma: el bloque "Gerente del área" sale en blanco.</span>`;
  };
  onSnapshot(REF_FIRMA_ATAF104(), (s) => pintar(s.exists() ? (s.data().imagen || "") : ""),
    (x) => { vista.innerHTML = ""; err.textContent = "No se pudo leer la firma: " + x.message; });
  cuerpo.querySelector("#ffc-firma-archivo").addEventListener("change", async (ev) => {
    const archivo = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    err.textContent = "";
    if (!archivo) return;
    try {
      const imagen = await prepararFirma(archivo);
      await setDoc(REF_FIRMA_ATAF104(), { imagen, actualizadoEn: new Date().toISOString() });
    } catch (x) { err.textContent = "No se pudo guardar la firma: " + x.message; }
  });
  cuerpo.querySelector("#ffc-firma-quitar").addEventListener("click", async () => {
    if (!confirm("¿Quitar la firma? El ATAF104 saldrá sin firma hasta que subas otra.")) return;
    try { await setDoc(REF_FIRMA_ATAF104(), { imagen: "", actualizadoEn: new Date().toISOString() }); }
    catch (x) { err.textContent = "No se pudo quitar: " + x.message; }
  });
}

// Prepara la firma: si no trae transparencia, vuelve transparente el fondo
// claro; recorta al trazo y la deja en máx. 420 px de ancho. Devuelve un
// data: URI PNG. Lo ideal es subir el PNG transparente ya limpio.
function prepararFirma(archivo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // 1) A tamaño de trabajo (máx. 1200 px de ancho).
      const e1 = Math.min(1, 1200 / img.naturalWidth);
      const W = Math.max(1, Math.round(img.naturalWidth * e1));
      const H = Math.max(1, Math.round(img.naturalHeight * e1));
      const cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const cx = cv.getContext("2d");
      cx.drawImage(img, 0, 0, W, H);
      const datos = cx.getImageData(0, 0, W, H);
      const p = datos.data;
      let opaca = true;
      for (let i = 3; i < p.length; i += 4) { if (p[i] < 250) { opaca = false; break; } }
      // 2) Fondo claro → transparente; restos tenues → fuera.
      for (let i = 0; i < p.length; i += 4) {
        if (opaca) {
          const lum = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
          p[i + 3] = Math.max(0, Math.min(255, Math.round((200 - lum) * 3)));
        }
        if (p[i + 3] < 40) p[i + 3] = 0;
      }
      // 3) Recorte al trazo.
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (p[(y * W + x) * 4 + 3] > 80) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) { reject(new Error("no se encontró el trazo de la firma en la imagen.")); return; }
      cx.putImageData(datos, 0, 0);
      const m = 6;
      x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
      // 4) Tamaño final.
      const e2 = Math.min(1, 420 / cw);
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(cw * e2)); out.height = Math.max(1, Math.round(ch * e2));
      out.getContext("2d").drawImage(cv, x0, y0, cw, ch, 0, 0, out.width, out.height);
      const dataUrl = out.toDataURL("image/png");
      if (dataUrl.length > 700000) { reject(new Error("la imagen tiene demasiado ruido; sube una foto con fondo blanco parejo o el PNG ya limpio.")); return; }
      resolve(dataUrl);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("no se pudo abrir la imagen.")); };
    img.src = url;
  });
}

// Observaciones adicionales (sección 3) de un festivo.
export function abrirObservacionesAtaf104({ fecha, nombre, texto }) {
  const ov = document.createElement("div");
  ov.className = "modal-overlay";
  ov.innerHTML = `<div class="modal-tarjeta" style="max-width:560px;width:100%;">
    <h2 style="margin:0 0 4px;">Observaciones · ATAF104</h2>
    <p class="nota" style="margin:0 0 10px;">${esc(nombre || "")} (${esc(fecha.split("-").reverse().join("/"))}). Salen en la sección 3 del formato.</p>
    <textarea id="obs-ataf" rows="4" maxlength="600" style="width:100%;box-sizing:border-box;" placeholder="Opcional">${esc(texto || "")}</textarea>
    <div class="error" id="obs-err"></div>
    <div class="modal-acciones"><button type="button" class="secundario" id="obs-cancelar">Cancelar</button><button type="button" id="obs-guardar">Guardar</button></div></div>`;
  document.body.appendChild(ov);
  const cerrar = () => ov.remove();
  ov.querySelector("#obs-cancelar").addEventListener("click", cerrar);
  ov.addEventListener("click", (e) => { if (e.target === ov) cerrar(); });
  ov.querySelector("#obs-guardar").addEventListener("click", async () => {
    try {
      await setDoc(REF_CFG_FESTIVO(), { observaciones: { [fecha]: ov.querySelector("#obs-ataf").value.trim() } }, { merge: true });
      cerrar();
    } catch (x) { ov.querySelector("#obs-err").textContent = "No se pudo guardar: " + x.message; }
  });
}

// ---- Actividades por puesto (2026-11-20) -------------------------------------
const ICONO_ACTIVIDADES = `<svg class="cfg-icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;
function crearTarjetaActividades(cuerpoFestivo) {
  if (document.getElementById("cfg-actividades-puesto")) return;
  const tarjetaFestivo = cuerpoFestivo.closest("details");
  const nueva = document.createElement(tarjetaFestivo ? "details" : "div");
  nueva.id = "cfg-actividades-puesto";
  if (tarjetaFestivo) nueva.className = tarjetaFestivo.className;
  nueva.innerHTML = tarjetaFestivo
    ? `<summary>${ICONO_ACTIVIDADES}<span class="cfg-titulos"><span class="cfg-titulo">Actividades por puesto (día festivo)</span><span class="cfg-resumen" id="act-resumen"></span></span><span class="cfg-chevron" aria-hidden="true">›</span></summary><div class="cfg-cuerpo" id="act-cuerpo"></div>`
    : `<h3 style="margin-top:20px;">Actividades por puesto (día festivo)</h3><div id="act-resumen" class="nota"></div><div id="act-cuerpo"></div>`;
  if (tarjetaFestivo) tarjetaFestivo.after(nueva); else cuerpoFestivo.after(nueva);
  iniciarActividadesPuesto(nueva.querySelector("#act-cuerpo"), nueva.querySelector("#act-resumen"));
}

const REF_ACTIVIDADES = () => doc(db, "configuracion", "actividadesPuesto");
const normal = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function iniciarActividadesPuesto(cuerpo, resumen) {
  cuerpo.innerHTML = `
    <p class="nota">
      Lo que hace cada puesto en un día festivo. Sale en la sección 2 del formato ATAF104 de cada persona
      aprobada y el empleado lo ve al pedir sus horas extra (ya no lo escribe). Los puestos salen de
      "Áreas y puestos"; Gerencia, Dirección y No especificado no aparecen.
    </p>
    <div id="act-error" class="error"></div>
    <p id="act-exito" class="nota oculto" style="color:#1c7a41;"></p>
    <div id="act-lista">Cargando…</div>
    <div class="acciones-form" style="margin-top:14px;"><button type="button" id="act-guardar">Guardar actividades</button></div>`;
  const caja = cuerpo.querySelector("#act-lista");
  const err = cuerpo.querySelector("#act-error"), ok = cuerpo.querySelector("#act-exito");
  let grupos = [];   // [{ area, puestos: [{ puesto, empleados }] }]
  let guardadas = []; // configuracion/actividadesPuesto.lista
  let cargado = { estructura: false, usuarios: false, actividades: false };

  function pintar() {
    if (!cargado.estructura || !cargado.usuarios || !cargado.actividades) return;
    // Conserva lo que se esté escribiendo si llega un cambio de Firestore.
    const escrito = new Map([...caja.querySelectorAll("textarea[data-area]")].map(x => [`${normal(x.dataset.area)}|${normal(x.dataset.puesto)}`, x.value]));
    let sinActividades = 0;
    caja.innerHTML = grupos.length ? grupos.map(g => `
      <div style="border:1px solid #e6dfd5;border-radius:12px;margin-bottom:12px;overflow:hidden;">
        <div style="padding:9px 14px;background:#faf7f3;font-weight:700;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <span>${esc(g.area)}</span><span style="font-weight:400;font-size:12.5px;color:#6b5f52;">${g.puestos.length} puesto${g.puestos.length === 1 ? "" : "s"} · ${g.puestos.reduce((s, p) => s + p.empleados, 0)} empleados</span>
        </div>
        ${g.puestos.map(p => {
          const clave = `${normal(g.area)}|${normal(p.puesto)}`;
          const valor = escrito.has(clave) ? escrito.get(clave) : actividadesDePuesto(guardadas, g.area, p.puesto);
          if (!valor.trim()) sinActividades++;
          return `<div style="display:flex;gap:12px;padding:10px 14px;border-top:1px solid #f1ece5;flex-wrap:wrap;">
            <div style="flex:0 0 220px;font-weight:600;font-size:14px;">${esc(p.puesto)}<div style="font-weight:400;color:#6b5f52;font-size:12px;">${p.empleados} empleado${p.empleados === 1 ? "" : "s"}</div></div>
            <textarea rows="2" maxlength="400" data-area="${esc(g.area)}" data-puesto="${esc(p.puesto)}" placeholder="Sin actividades capturadas…" style="flex:1;min-width:220px;box-sizing:border-box;${valor.trim() ? "" : "border-color:#F3C2BC;background:#FFF8F7;"}">${esc(valor)}</textarea>
          </div>`;
        }).join("")}
      </div>`).join("") : `<p class="nota">No hay puestos en "Áreas y puestos".</p>`;
    if (resumen) resumen.textContent = sinActividades ? `${sinActividades} puesto${sinActividades === 1 ? "" : "s"} sin actividades` : "Todos los puestos con actividades";
  }

  // Áreas y puestos (catálogo) + combinaciones reales de los empleados activos.
  let areasCatalogo = [], usuarios = [];
  function armarGrupos() {
    const mapa = new Map(); // areaNorm -> { area, puestos: Map(puestoNorm -> { puesto, empleados }) }
    const agregar = (area, puesto) => {
      if (!area || !puesto || areaExcluidaHorasExtra(area)) return null;
      const ka = normal(area), kp = normal(puesto);
      if (!mapa.has(ka)) mapa.set(ka, { area, puestos: new Map() });
      const g = mapa.get(ka);
      if (!g.puestos.has(kp)) g.puestos.set(kp, { puesto, empleados: 0 });
      return g.puestos.get(kp);
    };
    areasCatalogo.forEach(a => (a && Array.isArray(a.puestos) ? a.puestos : []).forEach(p => agregar(a.nombre, p)));
    usuarios.filter(u => u.estatus === "activo").forEach(u => { const x = agregar(u.area, u.puesto); if (x) x.empleados++; });
    grupos = [...mapa.values()].map(g => ({ area: g.area, puestos: [...g.puestos.values()].sort((a, b) => a.puesto.localeCompare(b.puesto, "es")) }))
      .sort((a, b) => a.area.localeCompare(b.area, "es"));
  }

  getDoc(doc(db, "configuracion", "estructura")).then(s => {
    areasCatalogo = (s.exists() && Array.isArray(s.data().areas)) ? s.data().areas : AREAS_DEFAULT;
    cargado.estructura = true; armarGrupos(); pintar();
  }).catch(x => { err.textContent = "No se pudo cargar Áreas y puestos: " + x.message; });

  getDocs(collection(db, "usuarios")).then(async (snap) => {
    usuarios = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
    cargado.usuarios = true; armarGrupos(); pintar();
    // Carga inicial / refresco del directorio para "Cubrir falta de".
    const lista = usuarios.filter(u => u.estatus === "activo" && u.nombre)
      .map(u => ({ uid: u.uid, nombre: String(u.nombre || ""), area: String(u.area || ""), puesto: String(u.puesto || "") }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    try {
      const ref = doc(db, "configuracion", "directorioEmpleados");
      const actual = await getDoc(ref);
      const antes = actual.exists() && Array.isArray(actual.data().lista) ? actual.data().lista : null;
      if (!antes || JSON.stringify(antes) !== JSON.stringify(lista)) await setDoc(ref, { lista, actualizadoEn: new Date().toISOString() });
    } catch (x) { console.warn("No se pudo refrescar el directorio de empleados:", x); }
  }).catch(x => { err.textContent = "No se pudieron cargar los empleados: " + x.message; });

  onSnapshot(REF_ACTIVIDADES(), (s) => {
    guardadas = s.exists() && Array.isArray(s.data().lista) ? s.data().lista : [];
    cargado.actividades = true; pintar();
  }, (x) => { err.textContent = "No se pudieron cargar las actividades: " + x.message; });

  cuerpo.querySelector("#act-guardar").addEventListener("click", async () => {
    err.textContent = ""; ok.classList.add("oculto");
    const nuevas = [...caja.querySelectorAll("textarea[data-area]")]
      .map(x => ({ area: x.dataset.area, puesto: x.dataset.puesto, actividades: x.value.trim() }))
      .filter(x => x.actividades);
    // Conserva actividades guardadas de puestos que hoy no se muestran (ej. sin empleados ni catálogo).
    const mostradas = new Set([...caja.querySelectorAll("textarea[data-area]")].map(x => `${normal(x.dataset.area)}|${normal(x.dataset.puesto)}`));
    const conservar = guardadas.filter(g => g && !mostradas.has(`${normal(g.area)}|${normal(g.puesto)}`));
    try {
      await setDoc(REF_ACTIVIDADES(), { lista: [...nuevas, ...conservar], actualizadoEn: new Date().toISOString() });
      ok.textContent = "Guardado. Se usa en el próximo ATAF104 y en las solicitudes de festivo.";
      ok.classList.remove("oculto");
    } catch (x) { err.textContent = "No se pudo guardar: " + x.message; }
  });
}