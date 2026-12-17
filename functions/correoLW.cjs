// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/functions/correoLW.cjs
// ##########################################################################
// Cloud Function recibirCorreoLW (2026-12-17).
// La llama la macro de Outlook CapturaOrdenesLW (Atención al Cliente) con el
// correo de Lamb Weston seleccionado: asunto, cuerpo y PDFs en base64.
// Igual que la captura de McCain: la PC no guarda contraseña de Firebase,
// manda un código propio en el encabezado X-Alanis-Token.
//
// Códigos válidos: Firestore › config_macros/ordenesLW › campo "tokens"
// (mapa código → nombre de la PC). Para revocar una PC se borra su código.
//
// Por cada "Caja 26027 LA O.C ES 425051 se entrega ... 16 DE DICIEMBRE a las
// 5 A.M. ... folio de cita es 130" guarda ordenes_lw/{remolque_aaaammdd}.
// Del PDF "FACTURA CAJA <remolque> ..." toma ORDEN, VENDIDO A y No. de factura.
// Demoras LW vincula estas órdenes con Pendientes/Terminados por
// remolque + fecha de cita.
// ##########################################################################
const { onRequest } = require("firebase-functions/v2/https");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const pdfParse = require("pdf-parse/lib/pdf-parse.js");

if (!getApps().length) initializeApp();

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const dd = (n) => String(n).padStart(2, "0");
const limpia = (t) => String(t || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

// "CLIENTE: AXIONLOG   OC 425051, ..." → "AXIONLOG"
function clienteDeAsunto(asunto, cuerpo) {
  const m = /CLIENTE\s*:\s*([A-Z0-9ÁÉÍÓÚÑ&.\- ]+?)\s+(?:O\.?\s*C\b|\/|$)/i.exec(limpia(asunto));
  if (m) return m[1].trim();
  const b = /cliente\s+([A-Za-zÁÉÍÓÚÑáéíóúñ&. ]+?)\s*,/i.exec(cuerpo);
  return b ? b[1].trim() : "";
}

// Fecha de cita del renglón: "16 DE DICIEMBRE" (año del correo; si el mes ya
// pasó por más de 2, es del año siguiente) o "16/12/2026".
function fechaCita(seg, recibido) {
  let dia, mes, anio;
  const m = /(\d{1,2})\s+DE\s+(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|SETIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)(?:\s+(?:DE|DEL)\s+(\d{4}))?/i.exec(seg);
  if (m) {
    dia = +m[1]; mes = MESES.indexOf(m[2].toUpperCase().replace("SETIEMBRE", "SEPTIEMBRE")) + 1;
    if (m[3]) anio = +m[3];
    else { anio = recibido.getFullYear(); if (mes < recibido.getMonth() + 1 - 2) anio++; }
  } else {
    const f = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(seg);
    if (!f) return "";
    dia = +f[1]; mes = +f[2]; anio = +f[3];
  }
  if (!mes || !dia || dia > 31) return "";
  return `${dd(dia)}/${dd(mes)}/${anio}`;
}

// "a las 5 A.M." → "05:00"; "a las 17:30" → "17:30"
function horaCita(seg) {
  let m = /a\s+las\s+(\d{1,2})(?:[:.](\d{2}))?\s*(?:hrs?\.?)?\s*([AP])\.?\s*M\b/i.exec(seg);
  if (m) {
    let h = +m[1] % 12; if (/p/i.test(m[3])) h += 12;
    return `${dd(h)}:${dd(m[2] ? +m[2] : 0)}`;
  }
  m = /a\s+las\s+(\d{1,2})[:.](\d{2})/i.exec(seg);
  return m ? `${dd(+m[1])}:${m[2]}` : "";
}

// Renglones "Caja ... O.C ES ..." del cuerpo del correo.
function cajasDelCuerpo(cuerpo, recibido) {
  const t = limpia(cuerpo), re = /Caja\s*:?\s*(\d{3,6})/gi, ms = [...t.matchAll(re)], out = [];
  ms.forEach((m, i) => {
    const seg = t.slice(m.index, i < ms.length - 1 ? ms[i + 1].index : t.length);
    const oc = /O\.?\s*C\.?\s*(?:ES|:)?\s*(\d{5,8})/i.exec(seg);
    if (!oc) return; // p. ej. "MANDO FACTURA CAJA 22038" en el saludo
    const folio = /folio\s+de\s+cita\s*(?:es)?\s*:?\s*(\d+)/i.exec(seg);
    out.push({ remolque: m[1].replace(/^0+/, ""), orden: oc[1], fechaCita: fechaCita(seg, recibido), horaCita: horaCita(seg), folioCita: folio ? folio[1] : "" });
  });
  // Si una caja sale dos veces, se queda la última mención.
  const porRem = {}; out.forEach((c) => { porRem[c.remolque] = c; });
  return Object.values(porRem);
}

// Texto de la factura → { orden, vendidoA, factura }
function datosFactura(texto) {
  const lineas = String(texto || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const orden = (/ORDEN\s*:?\s*(\d{5,8})/i.exec(texto) || [])[1] || "";
  const factura = (/\bNo\.\s*(\d{9,})/.exec(texto) || [])[1] || "";
  // Nombre = renglón en mayúsculas, de 2+ palabras, sin números ni etiquetas.
  const esNombre = (l) => /^[A-ZÁÉÍÓÚÑ&.,' ]+$/.test(l) && l.split(" ").length >= 2 && !/:/.test(l)
    && !/^(F A C T U R A|PERSONAS MORALES|ESTADO DE|NUESTRO|SU PEDIDO|CODIGO|CLAVE|PRECIO|NUMERO DE)/i.test(l);
  const iV = lineas.findIndex((l) => /VENDIDO A/i.test(l));
  const iR = lineas.findIndex((l, k) => k > iV && /^RFC\s*:/i.test(l));
  let vendidoA = "";
  if (iV >= 0) {
    const tramo = lineas.slice(iV + 1, iR > iV ? iR : iV + 25).filter(esNombre);
    // El bloque de VENDIDO A es el que queda pegado al RFC: el último nombre antes del RFC.
    vendidoA = (iR > iV ? tramo[tramo.length - 1] : tramo[0]) || "";
  }
  return { orden, vendidoA, factura };
}

async function textoPdf(base64) {
  try { return (await pdfParse(Buffer.from(base64, "base64"))).text || ""; } catch (e) { return ""; }
}

// Proceso completo de un correo (sin Firestore, para poder probarlo).
async function procesarCorreo({ asunto, cuerpo, recibidoUtc, adjuntos }) {
  const recibido = recibidoUtc ? new Date(recibidoUtc) : new Date();
  const cliCorreo = clienteDeAsunto(asunto, limpia(cuerpo));
  const cajas = cajasDelCuerpo(cuerpo, new Date(recibido.getTime() - 6 * 36e5));
  const facturas = {};
  for (const a of adjuntos || []) {
    const m = /FACTURA.*?\b0*(\d{3,6})\b.*\.pdf$/i.exec(a.nombre || "");
    if (m && a.base64) facturas[m[1]] = { nombre: a.nombre, ...datosFactura(await textoPdf(a.base64)) };
  }
  const conCaja = new Set(cajas.map((c) => c.remolque));
  // Facturas que llegan en otro correo ("ASAP mando factura caja 22038"): se pegan a la orden ya guardada.
  const facturasSueltas = Object.entries(facturas).filter(([rem]) => !conCaja.has(rem)).map(([remolque, f]) => ({ remolque, ...f }));
  const filas = cajas.map((c) => {
    const f = facturas[c.remolque];
    return {
      ...c, cita: `${c.fechaCita} ${c.horaCita}`.trim(), clienteCorreo: cliCorreo,
      clienteFactura: f ? f.vendidoA : "", factura: f ? f.factura : "", ordenFactura: f ? f.orden : "",
      pdfLeido: !!(f && (f.orden || f.vendidoA)), ordenEnFactura: f ? f.orden === c.orden : false,
      id: c.fechaCita ? `${c.remolque}_${c.fechaCita.slice(6, 10)}${c.fechaCita.slice(3, 5)}${c.fechaCita.slice(0, 2)}` : ""
    };
  });
  return { filas, facturasSueltas };
}

exports.recibirCorreoLW = onRequest({ region: "us-central1", memory: "512MiB", timeoutSeconds: 120 }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).json({ ok: false, error: "Solo POST" }); return; }
  const db = getFirestore();
  try {
    const token = String(req.get("X-Alanis-Token") || "").trim();
    const cfg = await db.doc("config_macros/ordenesLW").get();
    const tokens = (cfg.exists && cfg.data().tokens) || {};
    const usuario = token && Object.prototype.hasOwnProperty.call(tokens, token) ? String(tokens[token]) : "";
    if (!usuario) { res.status(403).json({ ok: false, error: "Codigo de PC no valido (config_macros/ordenesLW)" }); return; }

    const b = req.body || {};
    if (b.prueba) { res.json({ ok: true, prueba: true, usuario }); return; }

    const { filas, facturasSueltas } = await procesarCorreo(b);
    const lote = db.batch(), sinFecha = [], facturasPegadas = [];
    for (const f of facturasSueltas) {
      if (!f.orden && !f.vendidoA) continue;
      const q = await db.collection("ordenes_lw").where("remolque", "==", f.remolque).get();
      const docs = q.docs.filter((d) => !f.orden || d.data().orden === f.orden);
      if (docs.length !== 1) continue; // sin orden previa, o ambigua: no se adivina
      lote.set(docs[0].ref, { clienteFactura: f.vendidoA, factura: f.factura, ordenFactura: f.orden, pdfLeido: true,
        ordenEnFactura: f.orden === docs[0].data().orden, facturaCapturadaPor: usuario, facturaCapturadaMs: Date.now() }, { merge: true });
      facturasPegadas.push(`${f.remolque} | OC ${f.orden} | factura ${f.factura} | ${f.vendidoA}`);
    }
    if (!filas.length && !facturasPegadas.length) { res.json({ ok: true, ignorado: true, cajas: [] }); return; }

    filas.forEach((f) => {
      if (!f.id) { sinFecha.push(f.remolque); return; }
      const { id, ...datos } = f;
      // Si este correo no trae la factura, no se borra la que ya se había leído antes.
      if (!f.pdfLeido) ["clienteFactura", "factura", "ordenFactura", "pdfLeido", "ordenEnFactura"].forEach((k) => delete datos[k]);
      lote.set(db.collection("ordenes_lw").doc(id), {
        ...datos, asunto: String(b.asunto || "").slice(0, 300), remitente: String(b.remitente || ""),
        recibidoUtc: String(b.recibidoUtc || ""), capturadoPor: usuario, capturadoEn: FieldValue.serverTimestamp(), capturadoMs: Date.now()
      }, { merge: true });
    });
    await lote.commit();
    const guardadas = filas.filter((f) => f.id);
    // Texto listo para el MsgBox de la macro (sin comillas; renglones con \n).
    const resumen = guardadas.map((f) => `${f.remolque} | OC ${f.orden} | cita ${f.cita}${f.folioCita ? " | folio " + f.folioCita : ""} | ${f.clienteFactura || f.clienteCorreo || "sin cliente"}`
      + (!f.pdfLeido ? " (sin factura PDF)" : !f.ordenEnFactura ? ` (OJO: la factura dice orden ${f.ordenFactura || "?"})` : "")).join("\n")
      + (sinFecha.length ? `\nSin fecha de entrega (no se guardaron): ${sinFecha.join(", ")}` : "")
      + (facturasPegadas.length ? `${guardadas.length ? "\n" : ""}Factura agregada a la orden ya capturada:\n${facturasPegadas.join("\n")}` : "");
    res.json({
      ok: true, usuario, sinFecha, resumen: resumen.replace(/"/g, "'"),
      cajas: filas.filter((f) => f.id).map((f) => ({ remolque: f.remolque, orden: f.orden, cita: f.cita, folio: f.folioCita,
        cliente: f.clienteFactura || f.clienteCorreo, pdf: f.pdfLeido, ordenEnFactura: f.ordenEnFactura }))
    });
  } catch (e) {
    console.error("recibirCorreoLW", e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Para pruebas
exports._pruebasLW = { procesarCorreo, datosFactura, cajasDelCuerpo, clienteDeAsunto };
