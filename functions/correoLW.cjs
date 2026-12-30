// ##########################################################################
// PROYECTO: ADREMATASA INTERNO  (Codespace: adrematasa_interno)
// RUTA:     /workspaces/adrematasa_interno/functions/correoLW.cjs
// ##########################################################################
// v16 (2026-12-30): "LA CAJA CORRECTA FINAL ES LA CAJA 26127" → la orden se mueve a la caja correcta.
// v15 (2026-12-30): factura con el nombre mal escrito ("FACTIRA PARA CAJA 27054", CAMFRI).
// v14 (2026-12-30): fecha sin mes ("ESTE LUNES 28 A LAS 6 am", JR Foods) y OC "Orden De Compra Folio".
// v13 (2026-12-30): lista "**orden; Caja N" con UNA fecha al final ("Se entregan ESTAS 5 cajas ESTE
// MARTES 29…") → la fecha se aplica a todas las cajas de la lista (antes solo a la última).
// Cloud Function recibirCorreoLW (2026-12-17, v3: ancla por número de orden).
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
// v7 (2026-12-21): la OC que se muestra es la del CLIENTE (ocCliente): "SU PEDIDO
// No." de la factura (623256 / PO Walmart), o el PDF "OC CAJA" si no hay factura.
// La "O.C" del correo (419764) es la ORDEN de LW: se sigue usando como ancla.
// OC CAJA de Costco: "ORDEN DE COMPRA 796-1117-099" (con guiones); Calidad en
// Congelados: "Orden de compra # :229" (archivo "OC PARA CAJA ####").
// También la lee de la CARTA FINAL DE LOTES (Sams) si no hay factura ni OC.
// Si LW cambió la caja y el PDF de OC trae el nombre de la caja anterior, se
// empareja por descarte (un PDF sobrante y un renglón sin OC): campo ocDeCaja.
// Reagendas (sin PDF): la cita nueva hereda OC y factura de otra cita de la misma
// caja con la misma orden LW (campo heredadoDe).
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
  const m = /\bCLIENTE\s*[:;]?\s*([A-Z0-9ÁÉÍÓÚÑ&.\- ]+?)\s+(?:O\.?\s*C\b|\/|$)/i.exec(limpia(asunto));
  if (m) return m[1].trim();
  // "en Tepeji, cliente Costco acorde solicitud, ..." → "Costco" (máx. 3 palabras, sin "acorde/según/les...")
  const b = /cliente\s+([A-Za-zÁÉÍÓÚÑáéíóúñ&. ]+?)\s*[,;.]/i.exec(cuerpo);
  if (!b) return "";
  return b[1].split(/\s+(?:acorde|seg[uú]n|conforme|les|de\s+acuerdo|para|con)\b/i)[0].trim().split(/\s+/).slice(0, 3).join(" ");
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
    if (f) { dia = +f[1]; mes = +f[2]; anio = +f[3]; }
    else {
      // SIN MES (2026-12-30): "ESTE LUNES 28 A LAS 6 am". Se busca el día 28 más próximo (desde 7 días antes
      // de recibido el correo) cuyo día de la semana coincida; si ninguno coincide, el más próximo.
      const w = /\b(DOMINGO|LUNES|MARTES|MI[EÉ]RCOLES|JUEVES|VIERNES|S[AÁ]BADO)\s+(\d{1,2})\b(?!\s*(?:\/|:|DE\s+[A-Z]))/i.exec(seg);
      if (!w) return "";
      const DS = ["DOMINGO", "LUNES", "MARTES", "MIERCOLES", "JUEVES", "VIERNES", "SABADO"];
      const dsem = DS.indexOf(w[1].toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")), d = +w[2];
      if (d < 1 || d > 31) return "";
      const desde = Date.UTC(recibido.getUTCFullYear(), recibido.getUTCMonth(), recibido.getUTCDate()) - 7 * 864e5;
      const cands = [];
      for (let k = 0; k < 3; k++) {
        const x = new Date(Date.UTC(recibido.getUTCFullYear(), recibido.getUTCMonth() + k, d));
        if (x.getUTCDate() === d && x.getTime() >= desde) cands.push(x);
      }
      const c = cands.find((x) => x.getUTCDay() === dsem) || cands[0];
      if (!c) return "";
      dia = d; mes = c.getUTCMonth() + 1; anio = c.getUTCFullYear();
    }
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
  // En el texto del PDF el bloque de VENDIDO A va justo después de "PROV: DIST:" (antes viene el de
  // CONSIGNADO A, después de "CLAVE CLIENTE: ####"). El nombre es el primer renglón del bloque, sea de
  // una palabra ("ICR") o de varias. No se adivina por la forma del texto: una ciudad también va en mayúsculas.
  const etiqueta = (l) => /:|^\d/.test(l) || /^(VERSI[OÓ]N|EXPORTACI[OÓ]N|PERSONAS MORALES)/i.test(l);
  const despues = (k) => { for (let x = k + 1; x < lineas.length && x <= k + 3; x++) if (!etiqueta(lineas[x])) return lineas[x]; return ""; };
  let vendidoA = "";
  const iP = lineas.findIndex((l) => /^PROV\s*:/i.test(l));
  if (iP >= 0) vendidoA = despues(iP);
  if (!vendidoA) { // respaldo: nombre del CONSIGNADO A (suele ser la misma empresa)
    const iC = lineas.findIndex((l) => /^CLAVE CLIENTE/i.test(l));
    if (iC >= 0) vendidoA = despues(iC + 1);
  }
  // OC del cliente = "SU PEDIDO No." (Nota de Pedido Axionlog 623256, PO Walmart 74…/57…). En el texto de
  // pdf-parse va después de las dos fechas (FECHA FACTURA y FECHA COND): "20261125\n20261225\n623256".
  const suPedido = (/SU PEDIDO No\.[\s\S]{0,160}?\b\d{8}\s+\d{8}\s+([A-Z0-9-]{4,20})\b/i.exec(texto) || [])[1] || "";
  return { orden, vendidoA, factura, suPedido };
}

const unicasOC = (xs) => { const vistos = new Set(); return xs.filter((x) => { const k = String(x || "").replace(/\D/g, "") || x; if (!x || vistos.has(k)) return false; vistos.add(k); return true; }); };
function ocsDeCarta(texto) {
  const m = /[oó]rdenes\s+de\s+compra\s+que\s+avalan[^:]*:([\s\S]{0,300}?)(?:Cualquier|Atentamente|Saludos|$)/i.exec(String(texto || ""));
  return m ? [...m[1].matchAll(/\b(\d{5,15})\b/g)].map((x) => x[1]) : [];
}

// PDF "OC CAJA ####": Nota de Pedido de Axionlog o Purchase Order de Walmart.
function ocDePdf(texto) {
  const t = String(texto || "");
  return (/Nro\s*de\s*Nota\s*de\s*Pedido\s*(\d{4,15})/i.exec(t) || /Purchase\s*Order\s*Number\s*(\d{4,15})/i.exec(t)
    // Costco: "ORDEN DE COMPRA\n796-1117-099" (con guiones)
    // Calidad en Congelados (hoja de Numbers): "Orden de compra #   :229"
    // Junior Foods (JR Foods): "Orden De Compra\nFolio\n3018122"
    || /Orden\s*De\s*Compra\s*Folio\s*(\d{4,15})\b/i.exec(t)
    || /(?:Orden\s*de\s*Compra|PO\s*Number)\s*(?:No\.?|#)?\s*:?\s*(\d{3,6}(?:-\d{2,6}){1,3}|\d{3,15})\b/i.exec(t) || [])[1] || "";
}

async function textoPdf(base64) {
  try { return (await pdfParse(Buffer.from(base64, "base64"))).text || ""; } catch (e) { return ""; }
}

// Proceso completo de un correo (sin Firestore, para poder probarlo).
// v3 (2026-12-17): ANCLA POR NÚMERO DE ORDEN. No depende de frases como
// "LA O.C ES": toma el número de orden (ORDEN de cada factura; si una caja no
// trae factura, los números de 6 dígitos del asunto o los que siguen a
// "Caja ####"), lo busca en el cuerpo y lee alrededor:
//   después del número → fecha, hora y folio de cita (hasta la siguiente caja)
//   antes del número   → la caja, que debe coincidir con la del PDF.
async function procesarCorreo({ asunto, cuerpo, recibidoUtc, adjuntos }) {
  const recibido = new Date((recibidoUtc ? new Date(recibidoUtc) : new Date()).getTime() - 6 * 36e5); // hora de México
  const t = limpia(cuerpo);
  const cliCorreo = clienteDeAsunto(asunto, t);
  const avisos = [];
  const RE_FACTURA_NOMBRE = /FA[CK]?T[A-Z]?RA.*?\b0*(\d{3,6})\b.*\.pdf$/i; // FACTURA, FACTIRA, FATURA…

  // 1) Facturas: remolque del nombre del archivo + ORDEN / VENDIDO A del PDF.
  const facturas = {};
  for (const a of adjuntos || []) {
    // v15: tolera errores de dedo en el nombre ("FACTIRA PARA CAJA 27054"); y si el nombre no dice factura
    // pero el PDF sí lo es (F A C T U R A + VENDIDO A), también cuenta, salvo los de OC / carta / cita.
    const nom = a.nombre || "";
    if (!a.base64 || !/\.pdf$/i.test(nom)) continue;
    let m = RE_FACTURA_NOMBRE.exec(nom), txt = null;
    if (!m && !/^\s*(?:O\.?\s*C\.?|ORDEN DE COMPRA|CARTA|CITA)\b/i.test(nom)) {
      const n = /\b0*(\d{3,6})\b[^\\/]*\.pdf$/i.exec(nom);
      if (n) { txt = await textoPdf(a.base64); if (/F\s?A\s?C\s?T\s?U\s?R\s?A/.test(txt) && /VENDIDO\s*A/i.test(txt)) m = n; }
    }
    if (m) facturas[m[1]] = { remolque: m[1], nombre: nom, ...datosFactura(txt != null ? txt : await textoPdf(a.base64)) };
  }

  // 1b) OC del cliente desde los PDF "OC CAJA ####" (respaldo si no viene la factura).
  const ocsPdf = {};
  for (const a of adjuntos || []) {
    const m = /^\s*(?:O\.?\s*C\.?|ORDEN DE COMPRA)\b.*?\b0*(\d{3,6})\b.*\.pdf$/i.exec(a.nombre || "");
    if (!m || !a.base64 || RE_FACTURA_NOMBRE.test(a.nombre)) continue;
    const oc = ocDePdf(await textoPdf(a.base64));
    if (oc) (ocsPdf[m[1]] = ocsPdf[m[1]] || []).includes(oc) || ocsPdf[m[1]].push(oc);
  }
  // 1c) "CARTA FINAL DE LOTES CAJA ####" (Sams): "Las órdenes de compra que avalan estos lotes son las
  // siguientes: 5751584454". Las reagendas solo mandan esta carta, así que también trae la OC.
  for (const a of adjuntos || []) {
    const m = /CARTA.*LOTES.*?\b0*(\d{3,6})\b.*\.pdf$/i.exec(a.nombre || "");
    if (!m || !a.base64 || (ocsPdf[m[1]] || []).length) continue;
    for (const oc of ocsDeCarta(await textoPdf(a.base64))) (ocsPdf[m[1]] = ocsPdf[m[1]] || []).includes(oc) || ocsPdf[m[1]].push(oc);
  }
  // Sin repetir la misma OC escrita distinto (7961117099 en la factura y 796-1117-099 en el PDF de Costco).
  const ocClienteDe = (rem) => unicasOC([...(facturas[rem] && facturas[rem].suPedido ? [facturas[rem].suPedido] : []), ...(ocsPdf[rem] || [])]).join("/");

  // 2) Anclas: órdenes de las facturas, luego las del asunto y las que siguen a "Caja ####" en el cuerpo.
  const anclas = new Map(); // orden → remolque del PDF (o "")
  Object.values(facturas).forEach((f) => { if (f.orden) anclas.set(f.orden, f.remolque); });
  const delAsunto = new Set();
  [...limpia(asunto).matchAll(/\b(\d{6})\b/g)].forEach((m) => { if (!anclas.has(m[1])) { anclas.set(m[1], ""); delAsunto.add(m[1]); } });
  [...t.matchAll(/Caja\s*:?\s*\d{3,6}\D{0,40}?\b(\d{6})\b/gi)].forEach((m) => { if (!anclas.has(m[1])) anclas.set(m[1], ""); });
  // Orden antes de la caja: "**427174; Caja 23025"
  [...t.matchAll(/\b(\d{6})\b\D{0,15}Caja\s*:?\s*\d{3,6}/gi)].forEach((m) => { if (!anclas.has(m[1])) anclas.set(m[1], ""); });

  // Posiciones de cada "Caja ####" y de cada número de orden (todas las veces que aparece:
  // un correo citado repite las órdenes en su "Subject:" antes del cuerpo).
  const cajasPos = [...t.matchAll(/Caja\s*:?\s*0*(\d{3,6})\b/gi)].map((m) => ({ i: m.index, rem: m[1] }));
  const posDe = (o) => [...t.matchAll(new RegExp(`(?<!\\d)${o}(?!\\d)`, "g"))].map((x) => x.index);
  const todasPos = [...anclas.keys()].flatMap((o) => posDe(o).map((i) => ({ i, o }))).sort((a, b) => a.i - b.i);
  // Grupo de órdenes de una misma caja: "420666/ 420668/ 420672/ 420674"
  const grupoDesde = (i0) => {
    const g = [], re = /^[\s\/,;-]*(?:y\s+|OC\s*)?(\d{6})(?!\d)/i; let k = i0;
    const m0 = /^\d{6}/.exec(t.slice(k)); if (!m0) return { g, fin: k };
    g.push(m0[0]); k += 6;
    for (let m; (m = re.exec(t.slice(k)));) { g.push(m[1]); k += m[0].length; }
    return { g, fin: k };
  };
  const lecturas = [];
  for (const [orden, remPdf] of anclas) {
    let mejor = null;
    for (const pos of posDe(orden)) {
      // Inicio del grupo: retrocede si el número va después de otros ("…420668/ 420672")
      let ini = pos; for (let m; (m = /(\d{6})[\s\/,;-]*(?:y\s+|OC\s*)?$/i.exec(t.slice(Math.max(0, ini - 14), ini))) && m[1] !== t.slice(ini, ini + 6);) { const n = ini - m[0].length; if (n < 0 || !/^\d{6}$/.test(t.slice(n, n + 6))) break; ini = n; }
      const { g, fin } = grupoDesde(ini);
      if (!g.includes(orden)) continue;
      const otras = todasPos.filter((x) => !g.includes(x.o));
      const despues = cajasPos.find((c) => c.i >= fin && c.i - fin <= 25);
      const antes = cajasPos.filter((c) => c.i < ini && ini - c.i <= 200 && !otras.some((q) => q.i > c.i && q.i < ini)).pop();
      const remCuerpo = despues ? despues.rem : antes ? antes.rem : "";
      const remolque = remPdf || remCuerpo;
      const sig = cajasPos.find((c) => c.i > fin && c.rem !== remCuerpo && c.rem !== remolque);
      const sigOrden = otras.find((q) => q.i > fin);
      const seg = t.slice(fin, Math.min(sig ? sig.i : t.length, sigOrden ? sigOrden.i : t.length, fin + 360));
      let fCita = fechaCita(seg, recibido), hCita = horaCita(seg);
      // LISTA CON FECHA COMPARTIDA (2026-12-30): "**430384; Caja 27085 / **430383; Caja 26075 / … /
      // Se entregan ESTAS 5 cajas ESTE MARTES 29 DE DICIEMBRE a las 5:00 a.m.". Si la caja no trae su
      // propia fecha, se brinca el resto de la lista (pares orden + caja seguidos) y toma la fecha que sigue.
      if (!fCita) {
        let k = fin;
        const caja1 = /^[\s;:,*-]*Caja\s*:?\s*\d{3,6}\b/i.exec(t.slice(k));
        if (caja1) {
          k += caja1[0].length;
          for (let m; (m = /^[\s;:,*-]*\d{6}(?!\d)[\s;:,*-]*Caja\s*:?\s*\d{3,6}\b/i.exec(t.slice(k)));) k += m[0].length;
          const seg2 = t.slice(k, k + 360);
          if (k > fin && !/^[\s;:,*-]*\d{6}(?!\d)/.test(seg2)) { fCita = fechaCita(seg2, recibido); if (fCita) hCita = horaCita(seg2); }
        }
      }
      const folio = /(?:folio\s+de\s+cita|cita)\s*(?:es)?\s*[:;#]?\s*(\d{3,}(?:\s*\/\s*\d{3,})*)/i.exec(seg);
      const puntos = (remCuerpo ? 2 : 0) + (fCita ? 2 : 0) + (folio ? 1 : 0);
      if (!mejor || puntos > mejor.puntos) mejor = { puntos, remolque, remCuerpo, fCita, hCita, folio: folio ? folio[1].replace(/\s+/g, "") : "", grupo: g };
    }
    if (!mejor) { if (remPdf) avisos.push(`${remPdf}: la orden ${orden} de la factura no aparece en el cuerpo`); continue; }
    lecturas.push({ orden, remPdf, ...mejor });
  }

  // Una fila por caja + cita; si la caja trae varias órdenes se juntan ("420666/420668/...").
  const filas = [], usadas = new Set(), porClave = {};
  for (const L of lecturas) {
    // Una reagenda repite en el asunto las órdenes de todo el embarque: si el correo sí trae alguna caja, las demás no son error.
    if (!L.remolque) { if (!(delAsunto.has(L.orden) && lecturas.some((x) => x.remolque))) avisos.push(`OC ${L.orden}: no encontré de qué caja es`); continue; }
    if (L.remPdf && L.remCuerpo && L.remPdf !== L.remCuerpo) { avisos.push(`OC ${L.orden}: la factura es de la caja ${L.remPdf} pero el correo la pone en la ${L.remCuerpo} (no se guardó)`); continue; }
    if (!L.fCita) continue; // sin fecha: si trae factura se pega a la orden ya guardada (abajo)
    const id = `${L.remolque}_${L.fCita.slice(6, 10)}${L.fCita.slice(3, 5)}${L.fCita.slice(0, 2)}`;
    const f = facturas[L.remolque];
    if (porClave[id]) {
      const x = porClave[id], ords = x.orden.split("/");
      if (!ords.includes(L.orden)) x.orden = [...ords, L.orden].join("/");
      if (f && f.orden === L.orden) x.ordenEnFactura = true;
      continue;
    }
    usadas.add(L.remolque);
    porClave[id] = {
      remolque: L.remolque, orden: L.orden, fechaCita: L.fCita, horaCita: L.hCita, folioCita: L.folio,
      cita: `${L.fCita} ${L.hCita}`.trim(), clienteCorreo: cliCorreo,
      clienteFactura: f ? f.vendidoA : "", factura: f ? f.factura : "", ordenFactura: f ? f.orden : "", ocCliente: ocClienteDe(L.remolque),
      pdfLeido: !!(f && (f.orden || f.vendidoA)), ordenEnFactura: f ? f.orden === L.orden : false, id
    };
    filas.push(porClave[id]);
  }
  // Ordena las órdenes de cada caja como vienen en el correo.
  filas.forEach((x) => { const L = lecturas.find((l) => l.remolque === x.remolque && l.grupo.length > 1); if (L) x.orden = L.grupo.filter((o) => x.orden.split("/").includes(o)).join("/"); });
  // CAJA CAMBIADA (2026-12-21): LW mueve las órdenes de caja ("muevo las cajas conforme llegan las unidades")
  // y el PDF de OC conserva el nombre de la caja original: "OC CAJA 26141" para la orden que el cuerpo pone
  // en la 26100. Si en el correo queda exactamente un PDF de OC sin caja en el cuerpo y exactamente un
  // renglón sin OC, se emparejan, y el resumen lo dice.
  const remsFilas = new Set(filas.map((x) => x.remolque));
  const huerfanos = Object.keys(ocsPdf).filter((r) => !remsFilas.has(r));
  const sinOC = filas.filter((x) => !x.ocCliente);
  if (huerfanos.length === 1 && sinOC.length === 1) {
    sinOC[0].ocCliente = unicasOC(ocsPdf[huerfanos[0]]).join("/");
    sinOC[0].ocDeCaja = huerfanos[0];
  } else if (huerfanos.length && sinOC.length) {
    avisos.push(`PDF de OC de la caja ${huerfanos.join(", ")} sin caja en el correo; cajas sin OC: ${sinOC.map((x) => x.remolque).join(", ")} (captúrala con doble clic)`);
  }
  // CAJA CORREGIDA (v16, 2026-12-30): respuesta "LA CAJA CORRECTA FINAL ES LA CAJA 26127" sobre el correo
  // original (que dice 27127). Si el correo trae una sola caja, la fila se guarda con la caja correcta
  // (cajaAnterior = la del correo/PDF) y abajo se borra la fila vieja de la misma orden.
  let cambioCaja = null;
  const mc = /CAJA\s+CORRECTA(?:\s+(?:FINAL|ES|SERA|SERÁ))*\s*(?:ES\s+)?(?:LA\s+)?(?:CAJA\s+)?:?\s*0*(\d{3,6})\b/i.exec(t);
  if (mc) {
    const nueva = mc[1], rems = [...new Set(filas.map((x) => x.remolque))];
    if (rems.length === 1 && rems[0] !== nueva) {
      cambioCaja = { de: rems[0], a: nueva };
      filas.forEach((x) => { x.cajaAnterior = x.remolque; x.idAnterior = x.id; x.remolque = nueva; x.id = nueva + x.id.slice(x.id.indexOf("_")); });
    } else if (!rems.length) cambioCaja = { de: "", a: nueva, ordenes: [...limpia(asunto).matchAll(/\b(\d{6})\b/g)].map((m) => m[1]) };
    else if (rems.length > 1) avisos.push(`El correo dice que la caja correcta es la ${nueva}, pero trae varias cajas (${rems.join(", ")}): corrígela con doble clic`);
  }
  // Facturas cuya orden no está en el cuerpo ("ASAP mando factura caja 22038"): se pegan a la orden ya guardada.
  const facturasSueltas = Object.values(facturas).filter((f) => !usadas.has(f.remolque));
  return { filas, facturasSueltas, avisos, ocsPdf, cambioCaja };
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

    const { filas, facturasSueltas, avisos, ocsPdf, cambioCaja } = await procesarCorreo(b);
    const movidas = [];
    // Corrección de caja que llega sola (sin el correo original citado): se mueve la orden del asunto ya guardada.
    if (cambioCaja && !cambioCaja.de) {
      for (const o of cambioCaja.ordenes || []) {
        const q = await db.collection("ordenes_lw").where("orden", "==", o).get();
        const docs = q.docs.map((d) => ({ ref: d.ref, id: d.id || String(d.ref).split("/").pop(), x: d.data() })).filter((d) => d.x.remolque !== cambioCaja.a);
        if (docs.length !== 1) { if (docs.length) avisos.push(`Caja correcta ${cambioCaja.a}: la orden ${o} tiene varias citas guardadas (corrígela con doble clic)`); continue; }
        const d = docs[0], idNuevo = cambioCaja.a + d.id.slice(d.id.indexOf("_"));
        filas.push({ ...d.x, remolque: cambioCaja.a, cajaAnterior: d.x.remolque, idAnterior: d.id, id: idNuevo, movida: true });
      }
      if (!filas.length) avisos.push(`El correo dice que la caja correcta es la ${cambioCaja.a}, pero no encontré la orden guardada (corre primero el correo original)`);
    }
    const lote = db.batch(), sinFecha = [], facturasPegadas = [];
    for (const f of facturasSueltas) {
      if (!f.orden && !f.vendidoA) continue;
      const q = await db.collection("ordenes_lw").where("remolque", "==", f.remolque).get();
      const docs = q.docs.filter((d) => !f.orden || String(d.data().orden || "").split("/").includes(f.orden));
      if (docs.length !== 1) { // sin orden previa, o ambigua: no se adivina
        avisos.push(`${f.remolque}: llegó la factura (OC ${f.orden}) pero ${docs.length ? "hay varias órdenes de esa caja" : "no hay orden capturada de esa caja"}`);
        continue;
      }
      const ocC = unicasOC([f.suPedido, ...(ocsPdf[f.remolque] || [])]).join("/");
      lote.set(docs[0].ref, { clienteFactura: f.vendidoA, factura: f.factura, ordenFactura: f.orden, pdfLeido: true, ...(ocC ? { ocCliente: ocC } : {}),
        ordenEnFactura: String(docs[0].data().orden || "").split("/").includes(f.orden), facturaCapturadaPor: usuario, facturaCapturadaMs: Date.now() }, { merge: true });
      facturasPegadas.push(`${f.remolque} | OC ${ocC || "?"} (orden LW ${f.orden}) | factura ${f.factura} | ${f.vendidoA}`);
      const k = avisos.findIndex((x) => x.startsWith(`${f.remolque}: la orden ${f.orden} `)); if (k >= 0) avisos.splice(k, 1);
    }
    if (!filas.length && !facturasPegadas.length && !avisos.length) { res.json({ ok: true, ignorado: true, cajas: [] }); return; }

    const heredadas = [];
    for (const f of filas) {
      if (!f.id) { sinFecha.push(f.remolque); continue; }
      // El original corrido DESPUÉS de la corrección de caja: va a la caja correcta, no revive la vieja.
      if (!f.cajaAnterior) {
        const q = await db.collection("ordenes_lw").where("cajaAnterior", "==", f.remolque).get();
        const ords = String(f.orden || "").split("/"), suf = f.id.slice(f.id.indexOf("_"));
        const d = q.docs.map((x) => ({ id: x.id || String(x.ref).split("/").pop(), x: x.data() }))
          .find(({ id, x }) => id.endsWith(suf) && String(x.orden || "").split("/").some((o) => ords.includes(o)));
        if (d) { f.cajaAnterior = f.remolque; f.remolque = d.x.remolque; f.id = d.id; movidas.push(`${f.cajaAnterior} → ${f.remolque} (ya estaba corregida; orden LW ${f.orden}, cita ${f.cita})`); }
      }
      // REAGENDA (2026-12-21): "MISMA OC Y FACTURA, SOLO ENVÍO CARTA FINAL DE LOTES" → la cita nueva no trae
      // los PDF. Se heredan la OC del cliente y la factura de otra cita de la misma caja con la misma orden LW.
      if (!f.pdfLeido || !f.ocCliente) {
        const ords = String(f.orden || "").split("/");
        const q = await db.collection("ordenes_lw").where("remolque", "==", f.remolque).get();
        const qa = f.cajaAnterior ? (await db.collection("ordenes_lw").where("remolque", "==", f.cajaAnterior).get()).docs : [];
        const prev = [...q.docs, ...qa].map((d) => ({ id: d.id || String(d.ref).split("/").pop(), x: d.data() }))
          .filter(({ x }) => String(x.orden || "").split("/").some((o) => ords.includes(o)) && ((!f.ocCliente && x.ocCliente) || (!f.pdfLeido && x.pdfLeido)))
          .sort((a, b) => (b.id === f.id || b.id === f.idAnterior) - (a.id === f.id || a.id === f.idAnterior) || (b.x.capturadoMs || 0) - (a.x.capturadoMs || 0))[0]; // primero la misma cita ya guardada
        if (prev) {
          const x = prev.x; let tomo = false;
          if (!f.ocCliente && x.ocCliente) { f.ocCliente = x.ocCliente; tomo = true; }
          if (!f.pdfLeido && x.pdfLeido) { Object.assign(f, { clienteFactura: x.clienteFactura || "", factura: x.factura || "", ordenFactura: x.ordenFactura || "", pdfLeido: true, ordenEnFactura: !!x.ordenEnFactura }); tomo = true; }
          if (tomo && prev.id !== f.id && prev.id !== f.idAnterior) { f.heredadoDe = prev.id; heredadas.push(`${f.remolque}: OC y factura de la cita anterior (${x.cita || prev.id})`); }
        }
      }
      const { id, idAnterior, movida, ...datos } = f;
      // Caja corregida: la fila vieja (misma orden, caja del correo original) se borra.
      if (idAnterior && idAnterior !== id) {
        const viejo = await db.doc(`ordenes_lw/${idAnterior}`).get();
        if (viejo.exists && String(viejo.data().orden || "").split("/").some((o) => String(f.orden || "").split("/").includes(o))) {
          const vx = viejo.data();
          if (!f.pdfLeido && vx.pdfLeido) {
            const fac = { clienteFactura: vx.clienteFactura || "", factura: vx.factura || "", ordenFactura: vx.ordenFactura || "", pdfLeido: true, ordenEnFactura: !!vx.ordenEnFactura };
            Object.assign(f, fac); Object.assign(datos, fac);
          }
          if (!f.ocCliente && vx.ocCliente) f.ocCliente = datos.ocCliente = vx.ocCliente;
          lote.delete(db.collection("ordenes_lw").doc(idAnterior));
        }
        movidas.push(`${f.cajaAnterior} → ${f.remolque} (orden LW ${f.orden}, cita ${f.cita})`);
      }
      // Si este correo no trae la factura, no se borra la que ya se había leído antes.
      if (!f.pdfLeido) ["clienteFactura", "factura", "ordenFactura", "pdfLeido", "ordenEnFactura"].forEach((k) => delete datos[k]);
      if (!f.ocCliente) delete datos.ocCliente; // tampoco se borra la OC del cliente ya leída
      lote.set(db.collection("ordenes_lw").doc(id), {
        ...datos, asunto: String(b.asunto || "").slice(0, 300), remitente: String(b.remitente || ""),
        recibidoUtc: String(b.recibidoUtc || ""), capturadoPor: usuario, capturadoEn: FieldValue.serverTimestamp(), capturadoMs: Date.now()
      }, { merge: true });
    }
    await lote.commit();
    const guardadas = filas.filter((f) => f.id);
    // Texto listo para el MsgBox de la macro (sin comillas; renglones con \n).
    const resumen = guardadas.map((f) => `${f.remolque} | OC ${f.ocCliente || "sin PDF"}${f.ocDeCaja ? ` (del PDF de la caja ${f.ocDeCaja})` : ""} (orden LW ${f.orden}) | cita ${f.cita}${f.folioCita ? " | folio " + f.folioCita : ""} | ${f.clienteFactura || f.clienteCorreo || "sin cliente"}`
      + (!f.pdfLeido ? " (sin factura PDF)" : !f.ordenEnFactura ? ` (OJO: la factura dice orden ${f.ordenFactura || "?"})` : "")).join("\n")
      + (movidas.length ? `\nCaja corregida por LW: ${movidas.join("; ")}` : "")
      + (heredadas.length ? `\nReagenda, se tomó de la cita anterior: ${heredadas.join("; ")}` : "")
      + (sinFecha.length ? `\nSin fecha de entrega (no se guardaron): ${sinFecha.join(", ")}` : "")
      + (facturasPegadas.length ? `${guardadas.length ? "\n" : ""}Factura agregada a la orden ya capturada:\n${facturasPegadas.join("\n")}` : "")
      + (avisos.length ? `\nREVISAR (no se guardaron):\n${avisos.join("\n")}` : "");
    res.json({
      ok: true, usuario, sinFecha, resumen: resumen.replace(/"/g, "'"),
      cajas: filas.filter((f) => f.id).map((f) => ({ remolque: f.remolque, orden: f.orden, ocCliente: f.ocCliente, cita: f.cita, folio: f.folioCita,
        cliente: f.clienteFactura || f.clienteCorreo, pdf: f.pdfLeido, ordenEnFactura: f.ordenEnFactura }))
    });
  } catch (e) {
    console.error("recibirCorreoLW", e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Para pruebas
exports._pruebasLW = { procesarCorreo, datosFactura, ocDePdf, ocsDeCarta, cajasDelCuerpo, clienteDeAsunto };
