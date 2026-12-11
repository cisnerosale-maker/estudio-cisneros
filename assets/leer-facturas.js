/* Lector de facturas (PDF, JPG, PNG) para la calculadora de retenciones RG 830.
   Todo se procesa en el navegador de esta computadora: los archivos no se suben a ningún lado.
   Orden de confianza de los datos:
     1) Código QR de ARCA (RG 4892): CUIT del emisor y del receptor, tipo, punto de venta, número, fecha e importe total.
     2) Texto del PDF (comprobantes electrónicos): razón social, domicilio, condición de IVA, neto, IVA y otros tributos.
     3) Lectura óptica (OCR) para fotos, capturas o PDF escaneados: mismos datos que el punto 2, con más margen de error. */
(function (root) {
  "use strict";

  const LIBS = {
    pdf: "assets/vendor/pdf.min.js",
    pdfWorker: "assets/vendor/pdf.worker.min.js",
    qr: "assets/vendor/jsQR.min.js",
    ocr: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"
  };
  const cargadas = {};
  function cargar(nombre, listo) {
    if (listo()) return Promise.resolve();
    if (cargadas[nombre]) return cargadas[nombre];
    cargadas[nombre] = new Promise((ok, mal) => {
      const s = document.createElement("script");
      s.src = LIBS[nombre];
      s.onload = () => ok();
      s.onerror = () => { delete cargadas[nombre]; mal(new Error("No se pudo cargar el lector (" + nombre + "). Revisá la conexión a internet y probá de nuevo.")); };
      document.head.appendChild(s);
    });
    return cargadas[nombre];
  }

  /* ---------- utilidades ---------- */
  const dig = s => String(s == null ? "" : s).replace(/\D/g, "");
  const r2 = n => Math.round(n * 100) / 100;
  // Saca acentos sin cambiar la longitud del texto (así los índices sirven para recortar el original)
  const MAPA = { á: "a", à: "a", ä: "a", â: "a", é: "e", è: "e", ë: "e", ê: "e", í: "i", ì: "i", ï: "i", î: "i", ó: "o", ò: "o", ö: "o", ô: "o", ú: "u", ù: "u", ü: "u", û: "u", ñ: "n", Á: "A", À: "A", Ä: "A", Â: "A", É: "E", È: "E", Ë: "E", Ê: "E", Í: "I", Ì: "I", Ï: "I", Î: "I", Ó: "O", Ò: "O", Ö: "O", Ô: "O", Ú: "U", Ù: "U", Ü: "U", Û: "U", Ñ: "N", "º": "°" };
  const norm = s => String(s).replace(/[áàäâéèëêíìïîóòöôúùüûñÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛѺ]/g, c => MAPA[c] || c);

  function cuitOk(s) {
    const d = dig(s);
    if (d.length !== 11) return false;
    const m = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
    let sum = 0; for (let i = 0; i < 10; i++) sum += +d[i] * m[i];
    let v = 11 - (sum % 11); if (v === 11) v = 0; if (v === 10) v = 9;
    return v === +d[10];
  }
  // "1.234.567,89" · "1234567,89" · "1234567.89" · "1,234,567.89" → número
  function importe(s) {
    s = String(s || "").replace(/[$\s]/g, "");
    if (!s) return NaN;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else if (/\.\d{1,2}$/.test(s)) s = s.replace(/,/g, "");
    else s = s.replace(/[.,](?=\d{3}(\D|$))/g, "");
    const n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  }
  const isoDeDmy = s => { const m = String(s || "").match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : ""; };

  /* ---------- tipos de comprobante (tabla de ARCA) ---------- */
  const TIPO_CMP = {
    1: ["Factura A", "A"], 2: ["Nota de débito", "A"], 3: ["Nota de crédito", "A"], 4: ["Recibo", "A"],
    6: ["Factura B", "B"], 7: ["Nota de débito", "B"], 8: ["Nota de crédito", "B"], 9: ["Recibo", "B"],
    11: ["Factura C", "C"], 12: ["Nota de débito", "C"], 13: ["Nota de crédito", "C"], 15: ["Recibo", "C"],
    51: ["Factura M", "M"], 52: ["Nota de débito", "M"], 53: ["Nota de crédito", "M"], 54: ["Recibo", "M"],
    63: ["Liquidación", "A"], 64: ["Liquidación", "B"],
    201: ["Factura de crédito electrónica", "A"], 202: ["Nota de débito", "A"], 203: ["Nota de crédito", "A"],
    206: ["Factura de crédito electrónica", "B"], 207: ["Nota de débito", "B"], 208: ["Nota de crédito", "B"],
    211: ["Factura de crédito electrónica", "C"], 212: ["Nota de débito", "C"], 213: ["Nota de crédito", "C"]
  };
  const tipoTxt = c => (TIPO_CMP[c] || ["Otro", ""])[0];
  const letraDe = c => (TIPO_CMP[c] || ["", ""])[1];

  /* ---------- 1) QR de ARCA ---------- */
  function leerQR(texto) {
    if (!texto || !/afip\.gob\.ar\/fe\/qr|arca\.gob\.ar\/fe\/qr/i.test(texto)) return null;
    const m = texto.match(/[?&]p=([^&#\s]+)/);
    if (!m) return null;
    try {
      let b = decodeURIComponent(m[1]).replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "");
      while (b.length % 4) b += "=";
      const bin = atob(b);
      const json = new TextDecoder("utf-8").decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
      const o = JSON.parse(json);
      const k = {}; Object.keys(o).forEach(x => { k[x.toLowerCase()] = o[x]; });
      const q = {
        fecha: String(k.fecha || "").slice(0, 10),
        cuitEmisor: dig(k.cuit), ptoVta: +k.ptovta || 0, tipoCmp: +k.tipocmp || 0, nroCmp: +k.nrocmp || 0,
        importe: +k.importe || 0, moneda: String(k.moneda || "PES").toUpperCase(), ctz: +k.ctz || 1,
        tipoDocRec: +k.tipodocrec || 0, nroDocRec: dig(k.nrodocrec), cae: String(k.codaut || "")
      };
      if (!cuitOk(q.cuitEmisor) || !q.nroCmp) return null;
      return q;
    } catch (e) { return null; }
  }

  function qrEnCanvas(cv) {
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    const prueba = (x, y, w, h) => {
      if (w < 60 || h < 60) return null;
      const d = ctx.getImageData(x, y, w, h);
      const r = root.jsQR(d.data, w, h, { inversionAttempts: "attemptBoth" });
      return r && r.data ? r.data : null;
    };
    const W = cv.width, H = cv.height;
    // Imagen entera y, si no aparece, por partes (el QR de ARCA suele ir abajo a la izquierda)
    const zonas = [[0, 0, W, H], [0, H / 2, W / 2, H / 2], [0, H / 2, W, H / 2], [0, 0, W / 2, H / 2], [W / 2, 0, W / 2, H / 2], [W / 2, H / 2, W / 2, H / 2], [0, H / 3, W, H / 3]];
    for (const z of zonas) {
      const t = prueba(Math.floor(z[0]), Math.floor(z[1]), Math.floor(z[2]), Math.floor(z[3]));
      if (t) return t;
    }
    return null;
  }
  // Para fotos grandes: prueba a distintos tamaños
  function qrEnImagen(img) {
    const lados = [1600, 2400, 1100, 800];
    const max = Math.max(img.width, img.height);
    for (const L of lados) {
      const k = Math.min(1, L / max);
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      const t = qrEnCanvas(cv);
      if (t) return t;
      if (k === 1 && L > max) break;
    }
    return null;
  }

  /* ---------- 2) Texto del comprobante ---------- */
  // Rótulos que cortan el valor de otro rótulo cuando quedan en el mismo renglón
  const CORTE = /\s*(?:\||Fecha de |Fecha:|Punto de Venta|Pto\.? ?Vta|Comp\.? ?Nro|C\.?U\.?I\.?T\.?\s*(?:N[°o]?\.?)?\s*:|Ingresos Brutos|II\.? ?BB|Condicion|Cond\.? ?(?:frente|IVA|de venta)|Domicilio|Razon Social|Apellido y Nombre|Periodo|Inicio de Act|Tel[eé]?f?\.?:|Telefono|E-?mail|Correo|CAE|C\.?P\.?:|Codigo Postal)/i;

  function analizarTexto(orig, esOcr) {
    const N = norm(orig);
    const out = { emisor: {}, receptor: {} };
    // En lectura óptica a veces se pierde la coma decimal ("1815000,00" → "181500000"). Si el resto de los importes
    // trae dos decimales con coma, un importe sin separadores se toma con sus dos últimos dígitos como decimales.
    const conComa = esOcr && (N.match(/\d,\d{2}\b/g) || []).length >= 3;
    const importeT = v => { const n = importe(v); if (conComa && /^\d{3,}$/.test(String(v).trim())) { out.comaPerdida = true; return n / 100; } return n; };

    const valorEn = (re, desde, hasta) => {
      const sub = N.slice(desde || 0, hasta == null ? N.length : hasta);
      const m = re.exec(sub);
      if (!m) return null;
      let ini = (desde || 0) + m.index + m[0].length;
      while (ini < N.length && /[ \t|:]/.test(N[ini])) ini++;
      let fin = N.indexOf("\n", ini); if (fin < 0) fin = N.length;
      const resto = N.slice(ini, fin);
      const c = CORTE.exec(resto);
      if (c && c.index > 0) fin = ini + c.index;
      else if (c && c.index === 0) return { v: "", i: (desde || 0) + m.index };
      const v = orig.slice(ini, fin).replace(/^[\s:.-]+|[\s|,;-]+$/g, "").replace(/\s{2,}/g, " ");
      return { v, i: (desde || 0) + m.index };
    };
    const todos = (re, desde, hasta) => { const r = []; let d = desde || 0; for (let k = 0; k < 12; k++) { const x = valorEn(re, d, hasta); if (!x) break; r.push(x); d = x.i + 3; } return r; };
    const monto = (re, ultimo) => {
      const g = new RegExp(re.source, "gi"); let m, v = null;
      while ((m = g.exec(N))) { const n = importeT(m[1]); if (!isNaN(n)) { v = n; if (!ultimo) break; } }
      return v;
    };
    const NUM = "[\\s|]*\\$?[\\s|]*(-?\\d[\\d.,]*\\d|\\d)";

    // Dónde empiezan los datos del receptor (cliente)
    let recIni = -1;
    const anclas = [/Apellido y Nombre\s*\/?\s*Razon Social/i, /Senor(?:es)?\s*:/i, /Cliente\s*:/i, /Periodo Facturado/i];
    for (const a of anclas) { const m = a.exec(N); if (m) { recIni = N.lastIndexOf("\n", m.index) + 1; break; } }
    const cuitRe = /\b(2[0347]|3[034])[-\s.]?(\d{8})[-\s.]?(\d)\b/g;
    const cuits = []; let mc;
    while ((mc = cuitRe.exec(N))) { const c = mc[1] + mc[2] + mc[3]; if (cuitOk(c)) cuits.push({ c, i: mc.index }); }
    if (recIni < 0) { const seg = cuits.find(x => x.c !== (cuits[0] || {}).c); recIni = seg ? N.lastIndexOf("\n", seg.i) + 1 : N.length; }
    // si el CUIT del receptor quedó en el mismo renglón que el ancla pero antes, el renglón ya está incluido
    const cuitE = cuits.find(x => x.i < recIni), cuitR = cuits.find(x => x.i >= recIni && (!cuitE || x.c !== cuitE.c));
    if (cuitE) out.emisor.cuit = cuitE.c;
    if (cuitR) out.receptor.cuit = cuitR.c;

    // Razón social
    let x = valorEn(/(?:^|[\s|])Razon Social\s*:/im, 0, recIni);
    if (x && x.v) out.emisor.nombre = x.v;
    x = valorEn(/Apellido y Nombre\s*\/?\s*Razon Social\s*:?/i, recIni) || valorEn(/(?:Senor(?:es)?|Cliente)\s*:/i, recIni) || valorEn(/Razon Social\s*:/i, recIni);
    if (x && x.v) out.receptor.nombre = x.v;

    // Domicilio
    x = valorEn(/Domicilio(?: Comercial| Fiscal)?\s*:/i, 0, recIni); if (x && x.v) out.emisor.domicilio = x.v;
    x = valorEn(/Domicilio(?: Comercial| Fiscal)?\s*:/i, recIni); if (x && x.v) out.receptor.domicilio = x.v;

    // Condición frente al IVA
    const cIva = /Cond(?:icion|\.)?\s*(?:frente al|ante el|f\/)?\s*I\.?V\.?A\.?\s*:/i;
    x = valorEn(cIva, 0, recIni); if (x && x.v) out.emisor.condIva = x.v;
    x = valorEn(cIva, recIni); if (x && x.v) out.receptor.condIva = x.v;
    if (!out.emisor.condIva && /Responsable Monotributo|Monotributista/i.test(N.slice(0, recIni))) out.emisor.condIva = "Responsable Monotributo";

    // Tipo, punto de venta, número y fecha
    let m = /C[o0]d(?:igo)?\.?\s*(?:N[°o]\.?)?\s*:?\s*0*(\d{1,3})\b/i.exec(N);
    if (m && TIPO_CMP[+m[1]]) out.tipoCmp = +m[1];
    if (!out.tipoCmp) {
      const letra = (/\bFACTURA\s*(?:\|\s*)?([ABCM])\b/.exec(N) || /(?:^|\n)\s*([ABCM])\s*(?:\|\s*)?(?:\n\s*)?FACTURA\b/.exec(N) || [])[1];
      const esNC = /NOTA DE CREDITO/i.test(N), esND = /NOTA DE DEBITO/i.test(N), esFCE = /FACTURA DE CREDITO ELECTRONICA/i.test(N);
      const base = { A: 1, B: 6, C: 11, M: 51 }[letra];
      if (base) out.tipoCmp = esFCE ? { 1: 201, 6: 206, 11: 211 }[base] || base : esNC ? base + 2 : esND ? base + 1 : base;
    }
    if (!out.tipoCmp && /FACTURA/i.test(N) && !/NOTA DE (?:CREDITO|DEBITO)/i.test(N)) out.tipoDeducido = true;
    m = /Punto de Venta\s*:?[\s|]*(\d{1,5})[\s|]*Comp(?:robante)?\.?\s*N(?:ro|°|o)?\.?\s*:?[\s|]*(\d{1,8})/i.exec(N) ||
        /(?:N(?:ro|°|o)\.?|Numero)\s*:?\s*(\d{4,5})\s*-\s*(\d{6,8})\b/i.exec(N) ||
        /\b(\d{4,5})\s*-\s*(\d{8})\b/.exec(N);
    if (m) { out.ptoVta = +m[1]; out.nroCmp = +m[2]; }
    m = /Fecha(?: de Emision)?\s*:?[\s|]*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i.exec(N) || /\b(\d{2}\/\d{2}\/\d{4})\b/.exec(N);
    if (m) out.fecha = isoDeDmy(m[1]);

    // Importes
    out.total = monto(new RegExp("Importe Total\\s*:?[\\s|]*" + NUM, "i"), true);
    if (out.total == null) out.total = monto(new RegExp("(?:^|\\n|\\|)\\s*TOTAL(?: A PAGAR| FACTURA)?\\s*:?[\\s|]*" + NUM, "i"), true);
    const gravado = monto(new RegExp("(?:Importe )?Neto Gravado\\s*:?[\\s|]*" + NUM, "i"), true);
    const noGrav = monto(new RegExp("(?:Importe )?Neto No Gravado\\s*:?[\\s|]*" + NUM, "i"), true);
    const exento = monto(new RegExp("Importe Exento\\s*:?[\\s|]*" + NUM, "i"), true);
    const subtotal = monto(new RegExp("Sub\\s?total\\s*:?[\\s|]*" + NUM, "i"), true);
    const otros = monto(new RegExp("(?:Importe )?Otros Tributos\\s*:?[\\s|]*" + NUM, "i"), true);
    const ivaCont = monto(new RegExp("IVA Contenido\\s*:?[\\s|]*" + NUM, "i"), true);
    let iva = 0, hayIva = false;
    const reIva = new RegExp("(?:^|[\\s|])IVA\\s*(\\d{1,2}(?:[.,]\\d+)?)\\s*%\\s*:?[\\s|]*" + NUM, "gi");
    while ((m = reIva.exec(N))) { const n = importeT(m[2]); if (!isNaN(n)) { iva += n; hayIva = true; } }
    out.ivaPartes = { gravado, noGrav, exento, subtotal, otros, ivaCont, iva: hayIva ? r2(iva) : null };
    if (out.tipoDeducido) {
      // Sin código ni letra legibles: se deduce por cómo viene discriminado el IVA
      if (ivaCont != null) out.tipoCmp = 6;
      else if (gravado != null || hayIva) out.tipoCmp = 1;
      else if (/monotrib/i.test(out.emisor.condIva || "")) out.tipoCmp = 11;
      else out.tipoDeducido = false;
    }

    // Palabras para sugerir el concepto
    const pal = [["32", /arrendamiento|aparceria|\bcampo\b|hectareas|\bhas?\.?\s+de\b|quintales/i], ["31", /alquiler|locacion de inmueble|\bdepartamento\b|\blocal comercial\b/i],
      ["119", /honorario/i], ["95", /\bflete|transporte de (?:carga|cereal|granos|hacienda)/i]];
    for (const [cod, re] of pal) { const mm = re.exec(N); if (mm) { out.conceptoSug = { cod, palabra: orig.substr(mm.index, mm[0].length).trim() }; break; } }
    return out;
  }

  /* ---------- Domicilio: "Calle 123 - Localidad, Provincia" ---------- */
  const PROVS = [["Ciudad Autónoma de Buenos Aires", /capital federal|ciudad autonoma|c\.?a\.?b\.?a\.?/i], ["Buenos Aires", /buenos aires/i], ["Córdoba", /cordoba/i], ["Santa Fe", /santa fe/i],
    ["Entre Ríos", /entre rios/i], ["La Pampa", /la pampa/i], ["San Luis", /san luis/i], ["Santiago del Estero", /santiago del estero/i], ["Mendoza", /mendoza/i], ["Tucumán", /tucuman/i],
    ["Catamarca", /catamarca/i], ["Chaco", /chaco/i], ["Chubut", /chubut/i], ["Corrientes", /corrientes/i], ["Formosa", /formosa/i], ["Jujuy", /jujuy/i], ["La Rioja", /la rioja/i],
    ["Misiones", /misiones/i], ["Neuquén", /neuquen/i], ["Río Negro", /rio negro/i], ["Salta", /salta/i], ["San Juan", /san juan/i], ["Santa Cruz", /santa cruz/i], ["Tierra del Fuego", /tierra del fuego/i]];
  function partirDomicilio(s) {
    const r = { domicilio: "", localidad: "", provincia: "", cp: "" };
    if (!s) return r;
    let t = String(s).replace(/\s+/g, " ").trim();
    const cp = /(?:C\.?\s?P\.?|Cod(?:igo)?\.? Postal)\s*:?\s*([A-Z]?\d{4}[A-Z]{0,3})\b/i.exec(norm(t)) || /\(([A-Z]?\d{4}[A-Z]{0,3})\)/.exec(t);
    if (cp) { r.cp = cp[1].toUpperCase(); t = (t.slice(0, cp.index) + t.slice(cp.index + cp[0].length)).replace(/\s+/g, " ").trim(); }
    const m = /^(.*\S)\s+-\s+([^-]+?)\s*,\s*([^,]+?)\s*$/.exec(t);
    if (m) { r.domicilio = m[1]; r.localidad = m[2]; r.provincia = m[3]; }
    else {
      const p = t.split(/\s*,\s*/);
      if (p.length >= 3) { r.provincia = p.pop(); r.localidad = p.pop(); r.domicilio = p.join(", "); }
      else if (p.length === 2 && PROVS.some(x => x[1].test(norm(p[1])))) { const q = /^(.*\S)\s+-\s+(.+)$/.exec(p[0]); if (q) { r.domicilio = q[1]; r.localidad = q[2]; } else r.domicilio = p[0]; r.provincia = p[1]; }
      else r.domicilio = t;
    }
    const pv = PROVS.find(x => x[1].test(norm(r.provincia)));
    if (pv) r.provincia = pv[0];
    r.domicilio = r.domicilio.replace(/\s+-\s*$/, "");
    return r;
  }

  /* ---------- Unir QR + texto en un comprobante ---------- */
  function armar(q, t, fuente, archivo, pagina) {
    const avisos = [];
    const c = { archivo, pagina, fuente, avisos, emisor: Object.assign({}, t ? t.emisor : {}), receptor: Object.assign({}, t ? t.receptor : {}) };
    if (q) {
      if (c.emisor.cuit && c.emisor.cuit !== q.cuitEmisor) avisos.push("El CUIT del emisor del texto no coincide con el del QR: se tomó el del QR.");
      c.emisor.cuit = q.cuitEmisor;
      if (q.tipoDocRec === 80 && cuitOk(q.nroDocRec)) c.receptor.cuit = q.nroDocRec;
      else if (q.nroDocRec && q.tipoDocRec !== 80) avisos.push("El receptor de la factura figura con DNI u otro documento, no con CUIT.");
      c.tipoCmp = q.tipoCmp; c.ptoVta = q.ptoVta; c.nroCmp = q.nroCmp; c.fecha = q.fecha;
      c.moneda = q.moneda; c.ctz = q.moneda === "PES" ? 1 : q.ctz;
      c.totalOrig = q.importe;
    } else if (t) {
      c.tipoCmp = t.tipoCmp; c.ptoVta = t.ptoVta; c.nroCmp = t.nroCmp; c.fecha = t.fecha;
      c.moneda = "PES"; c.ctz = 1; c.totalOrig = t.total;
      if (/u\$s|usd|dolares/i.test(norm(t._texto || ""))) avisos.push("Parece estar en dólares: revisá los importes y la cotización.");
    }
    if (t && q && t.total != null && q.moneda === "PES" && Math.abs(t.total - q.importe) > 0.05) avisos.push("El total del texto ($ " + t.total.toLocaleString("es-AR") + ") no coincide con el del QR: se tomó el del QR.");

    // Neto (base de la retención: sin IVA ni otros tributos)
    const L = letraDe(c.tipoCmp), P = t ? t.ivaPartes : {};
    const tot = c.totalOrig;
    let neto = null;
    if (L === "C") neto = P.subtotal != null ? P.subtotal : tot != null ? tot - (P.otros || 0) : null;
    else if (L === "B") {
      if (P.ivaCont != null) neto = (P.subtotal != null ? P.subtotal : tot - (P.otros || 0)) - P.ivaCont;
      else avisos.push("Factura B sin IVA discriminado: cargá el neto a mano.");
    } else {
      if (P.gravado != null || P.noGrav != null || P.exento != null) neto = (P.gravado || 0) + (P.noGrav || 0) + (P.exento || 0);
      else if (P.iva != null && tot != null) { neto = tot - P.iva - (P.otros || 0); avisos.push("El neto se calculó como total menos IVA" + (P.otros ? " y otros tributos" : "") + ": revisalo."); }
      else if (P.subtotal != null && P.iva == null) { neto = P.subtotal; avisos.push("El neto se tomó del subtotal: revisalo."); }
    }
    if (neto != null && tot != null && (L === "A" || L === "M") && P.iva != null) {
      const dif = tot - neto - P.iva - (P.otros || 0);
      if (Math.abs(dif) > 1) avisos.push("Neto + IVA + otros tributos no cierra con el total (diferencia $ " + r2(dif).toLocaleString("es-AR") + "): revisá el neto.");
    }
    if (neto == null && L !== "B") avisos.push("No se pudo leer el neto: cargalo a mano.");
    if (P.otros) avisos.push("La factura tiene otros tributos por $ " + r2(P.otros).toLocaleString("es-AR") + " (percepciones, etc.): no se incluyeron en el neto.");
    if (c.ctz !== 1) avisos.push("Factura en " + c.moneda + " a cotización " + c.ctz.toLocaleString("es-AR") + ": los importes se pasaron a pesos.");
    c.neto = neto == null ? null : r2(neto * c.ctz);
    c.total = tot == null ? null : r2(tot * c.ctz);
    if (c.total == null) avisos.push("No se pudo leer el importe total.");
    if (!c.nroCmp) avisos.push("No se pudo leer el número de comprobante.");
    if (!c.emisor.cuit) avisos.push("No se encontró el CUIT del emisor (proveedor).");
    if (!c.receptor.cuit) avisos.push("No se encontró el CUIT del receptor (agente).");

    if (t && t.tipoDeducido && !q) avisos.push("No se leyó el tipo de comprobante: se dedujo " + tipoTxt(c.tipoCmp) + " por el IVA, revisalo.");
    if (t && t.comaPerdida) avisos.push("La lectura óptica perdió alguna coma decimal y se corrigió: revisá los importes.");
    c.tipo = tipoTxt(c.tipoCmp);
    c.letra = L;
    c.nro = c.nroCmp ? String(c.ptoVta || 0).padStart(5, "0") + "-" + String(c.nroCmp).padStart(8, "0") : "";
    ["emisor", "receptor"].forEach(k => { if (c[k].domicilio) Object.assign(c[k], partirDomicilio(c[k].domicilio)); });
    c.conceptoSug = t ? t.conceptoSug : null;
    c.clave = [c.emisor.cuit || "", c.tipoCmp || "", c.ptoVta || "", c.nroCmp || "", c.total || ""].join("|");
    return c;
  }

  /* ---------- PDF ---------- */
  async function abrirPdf(buf) {
    await cargar("pdf", () => root.pdfjsLib);
    root.pdfjsLib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
    return root.pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise;
  }
  // Arma renglones con los fragmentos de texto (mismo alto = mismo renglón; huecos grandes = " | ")
  function renglones(items) {
    const its = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || 8 }));
    its.sort((a, b) => b.y - a.y || a.x - b.x);
    const lineas = [];
    its.forEach(i => {
      const l = lineas.find(L => Math.abs(L.y - i.y) <= Math.max(2, i.h * 0.35));
      if (l) l.items.push(i); else lineas.push({ y: i.y, items: [i] });
    });
    lineas.sort((a, b) => b.y - a.y);
    return lineas.map(l => {
      l.items.sort((a, b) => a.x - b.x);
      let s = "", fin = null;
      l.items.forEach(i => {
        if (fin != null) { const gap = i.x - fin; s += gap > 22 ? " | " : (gap > 1 && !/\s$/.test(s) && !/^\s/.test(i.s)) ? " " : ""; }
        s += i.s; fin = i.x + i.w;
      });
      return s.replace(/[ \t]+/g, " ").trim();
    }).join("\n");
  }
  async function renderPagina(pag, escala) {
    const vp = pag.getViewport({ scale: escala });
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
    await pag.render({ canvasContext: ctx, viewport: vp }).promise;
    return cv;
  }

  /* ---------- 3) OCR ---------- */
  let ocrWorker = null;
  async function ocr(cv, avance) {
    await cargar("ocr", () => root.Tesseract);
    if (!ocrWorker) {
      avance && avance("Preparando la lectura óptica (la primera vez tarda un poco más)…");
      ocrWorker = await root.Tesseract.createWorker("spa", 1, { logger: m => { if (avance && m.status === "recognizing text") avance("Leyendo el texto de la imagen… " + Math.round(m.progress * 100) + " %"); } });
    }
    const r = await ocrWorker.recognize(cv);
    return (r && r.data && r.data.text) || "";
  }
  async function cerrarOcr() { if (ocrWorker) { try { await ocrWorker.terminate(); } catch (e) {} ocrWorker = null; } }

  function cargarImagen(file) {
    return new Promise((ok, mal) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error("No se pudo abrir la imagen.")); };
      img.src = url;
    });
  }

  /* ---------- Un archivo → uno o más comprobantes ---------- */
  async function leerArchivo(file, avance) {
    const nombre = file.name || "captura.png";
    const esPdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(nombre);
    const esImg = /^image\//.test(file.type) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(nombre);
    if (!esPdf && !esImg) throw new Error("Formato no admitido (solo PDF, JPG o PNG).");
    await cargar("qr", () => root.jsQR);
    const res = [];
    if (esPdf) {
      const doc = await abrirPdf(await file.arrayBuffer());
      const nPag = Math.min(doc.numPages, 20);
      for (let p = 1; p <= nPag; p++) {
        avance && avance("Leyendo " + nombre + (doc.numPages > 1 ? " (página " + p + " de " + nPag + ")" : "") + "…");
        const pag = await doc.getPage(p);
        const tc = await pag.getTextContent();
        let texto = renglones(tc.items), fuente = "texto";
        let cv = await renderPagina(pag, 2);
        let qr = qrEnCanvas(cv);
        if (!qr) { cv = await renderPagina(pag, 3.2); qr = qrEnCanvas(cv); }
        if (texto.replace(/\s/g, "").length < 40) {
          // PDF escaneado: sin texto, se lee con OCR
          texto = await ocr(cv.width > 2600 ? await renderPagina(pag, 2.4) : cv, avance); fuente = "OCR";
        }
        const q = leerQR(qr), t = analizarTexto(texto, fuente === "OCR"); t._texto = texto;
        if (!q && !t.nroCmp && t.total == null) continue;
        res.push(armar(q, t, (q ? "QR + " : "") + fuente, nombre, p));
      }
      if (doc.numPages > 20) res.forEach(c => c.avisos.push("El PDF tiene más de 20 páginas: se leyeron las primeras 20."));
    } else {
      avance && avance("Leyendo " + nombre + "…");
      const img = await cargarImagen(file);
      const q = leerQR(qrEnImagen(img));
      // OCR sobre una copia a buen tamaño (unos 2000 px de ancho)
      const k = Math.min(2.5, Math.max(0.5, 2000 / img.width));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
      let t = null;
      try { const texto = await ocr(cv, avance); t = analizarTexto(texto, true); t._texto = texto; }
      catch (e) { if (!q) throw e; }
      if (q || (t && (t.nroCmp || t.total != null))) {
        const c = armar(q, t, (q ? "QR + " : "") + (t ? "OCR" : ""), nombre, 1);
        if (!q) c.avisos.push("No se encontró el código QR: los datos salen de la lectura óptica, revisalos con cuidado.");
        res.push(c);
      }
    }
    // Un PDF de ARCA trae ORIGINAL, DUPLICADO y TRIPLICADO: se deja uno por comprobante
    const vistos = new Set();
    return res.filter(c => { if (vistos.has(c.clave)) return false; vistos.add(c.clave); return true; });
  }

  async function leer(files, avance) {
    const comps = [], errores = [];
    try {
      for (const f of files) {
        try {
          const r = await leerArchivo(f, avance);
          if (!r.length) errores.push({ archivo: f.name, error: "No se encontraron datos de un comprobante." });
          r.forEach(c => comps.push(c));
        } catch (e) { errores.push({ archivo: f.name, error: e.message || String(e) }); }
      }
    } finally { await cerrarOcr(); }
    const vistos = new Set();
    return { comps: comps.filter(c => { if (vistos.has(c.clave)) return false; vistos.add(c.clave); return true; }), errores };
  }

  root.LeerFacturas = { leer, _analizarTexto: analizarTexto, _partirDomicilio: partirDomicilio, _leerQR: leerQR, _armar: armar, _importe: importe };
})(window);
