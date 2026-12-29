/* Monotributo — importar (Mis Comprobantes de ARCA y reportes anteriores) y exportar (PDF papel de trabajo y Excel). */
(function (root) {
  "use strict";
  const LIBS = {
    jspdf: "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
    xlsx: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"
  };
  const cargadas = {};
  function cargar(nombre, listo) {
    if (listo()) return Promise.resolve();
    if (cargadas[nombre]) return cargadas[nombre];
    cargadas[nombre] = new Promise((ok, mal) => {
      const s = document.createElement("script"); s.src = LIBS[nombre];
      s.onload = () => ok(); s.onerror = () => { delete cargadas[nombre]; mal(new Error("No se pudo cargar el generador. Revisá la conexión a internet y probá de nuevo.")); };
      document.head.appendChild(s);
    });
    return cargadas[nombre];
  }
  const conXLSX = () => cargar("xlsx", () => root.XLSX).then(() => root.XLSX);

  /* ---------- Lectura de importes y fechas ---------- */
  function importe(v) {
    if (typeof v === "number") return v;
    let s = String(v == null ? "" : v).replace(/[$\s]/g, "");
    if (!s) return 0;
    const neg = /^-|^\(.*\)$/.test(s); s = s.replace(/[()-]/g, "");
    const uc = s.lastIndexOf(","), up = s.lastIndexOf(".");
    if (uc >= 0 && up >= 0) s = uc > up ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    else if (uc >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
    const n = parseFloat(s);
    return isFinite(n) ? (neg ? -n : n) : NaN;
  }
  function fecha(v) {
    if (v instanceof Date && !isNaN(v)) return { y: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate() };
    if (typeof v === "number" && v > 20000 && v < 80000) { const dt = new Date(Math.round((v - 25569) * 864e5)); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; }
    const s = String(v || "").trim();
    let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (m) return { y: +m[3] < 100 ? 2000 + +m[3] : +m[3], m: +m[2], d: +m[1] };
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    return null;
  }

  /* Tipo de comprobante: signo (+1 suma, -1 resta) y clase */
  const COD = { nc: [3, 8, 13, 53, 110, 112, 113, 114, 203, 208, 213], nd: [2, 7, 12, 52, 115, 116, 202, 207, 212], fc: [1, 6, 11, 19, 51, 201, 206, 211], rc: [4, 9, 15, 54] };
  function clase(tipo) {
    const t = String(tipo || ""), cod = parseInt(t, 10);
    if (/nota de cr[eé]dito/i.test(t) || COD.nc.includes(cod)) return { clase: "Nota de crédito", signo: -1 };
    if (/nota de d[eé]bito/i.test(t) || COD.nd.includes(cod)) return { clase: "Nota de débito", signo: 1 };
    if (/factura/i.test(t) || COD.fc.includes(cod)) return { clase: "Factura", signo: 1 };
    if (/recibo/i.test(t) || COD.rc.includes(cod)) return { clase: "Recibo", signo: 1 };
    return { clase: "Otro", signo: 1 };
  }

  /* ---------- Importa Mis Comprobantes ---------- */
  function columnas(head) {
    const h = head.map(x => String(x == null ? "" : x).trim().toLowerCase());
    const f = re => h.findIndex(x => re.test(x));
    return {
      fecha: (() => { const i = f(/^fecha( de)? ?(emisi[oó]n)?$/); return i >= 0 ? i : f(/fecha/); })(),
      tipo: (() => { const i = f(/tipo( de)? comprobante/); return i >= 0 ? i : f(/^tipo$/); })(),
      nro: f(/(nro\.?|n[uú]mero)( de)? comprobante/), pv: f(/punto de venta/), desde: f(/n[uú]mero desde|^n[uú]mero$/), hasta: f(/n[uú]mero hasta/),
      total: (() => { const i = f(/^imp(\.|orte)? ?total$/); return i >= 0 ? i : f(/imp.*total|total/); })(),
      moneda: f(/^moneda$/), tc: f(/tipo (de )?cambio/)
    };
  }
  /* CSV de Mis Comprobantes: separado por ";" (o ","), con comillas y coma decimal */
  function leerCSV(texto) {
    const lineas = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
    const cab = lineas.find(l => l.trim()) || "";
    const sep = (cab.match(/;/g) || []).length >= (cab.match(/,/g) || []).length ? ";" : ",";
    return lineas.filter(l => l.trim()).map(l => {
      const out = []; let cur = "", q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
        else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
      }
      out.push(cur);
      return out.map(v => v.trim() === "" ? null : v.trim());
    });
  }
  async function filasDe(file) {
    const buf = await file.arrayBuffer();
    if (/\.csv$/i.test(file.name) || /^text\/csv/.test(file.type || "")) {
      let t = new TextDecoder("utf-8").decode(buf);
      if (t.includes("\uFFFD")) t = new TextDecoder("windows-1252").decode(buf);
      return { rows: leerCSV(t), reporte: false };
    }
    const X = await conXLSX();
    const wb = X.read(buf, { type: "array", cellDates: true });
    if (wb.SheetNames.includes("_datos")) return { reporte: true };
    return { rows: X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }), reporte: false };
  }
  // CUIT del emisor: "Mis Comprobantes Emitidos - CUIT 20287150025" (Excel) o el nombre del archivo CSV
  // Solo se mira lo que está ARRIBA de la fila de títulos: en los renglones, "CUIT" + número es el del cliente facturado.
  function cuitDe(file, encabezado) {
    for (const r of encabezado || []) { const m = String((r || []).filter(Boolean).join(" ")).match(/CUIT\D{0,3}(\d{11})/i); if (m) return m[1]; }
    let m = file.name.match(/CUIT[_\s-]*(\d{11})/i); if (m) return m[1];
    m = file.name.match(/emitidos_\d+_(\d{11})_/i); if (m) return m[1];
    return "";
  }
  // Clave única de un comprobante: código de tipo + punto de venta + número
  const claveComp = x => (x.cod != null && !isNaN(x.cod) ? x.cod : String(x.tipo || "").replace(/\s+/g, "").toLowerCase()) + "|" + (x.pv || 0) + "|" + (x.nro != null && !isNaN(x.nro) ? x.nro : (x.y + "-" + x.m + "-" + x.d + "|" + x.importe));

  async function leerComprobantes(archivos) {
    const vistos = new Set(), lista = [], errores = [], cuits = {};
    let duplicados = 0;
    for (const file of archivos) {
      try {
        const fr = await filasDe(file);
        if (fr.reporte) { errores.push(file.name + ": es un reporte del estudio; usá \"Importar reporte anterior\"."); continue; }
        const rows = fr.rows;
        const hi = rows.slice(0, 20).findIndex(r => r && r.some(c => /fecha/i.test(String(c || ""))) && r.some(c => /total/i.test(String(c || ""))));
        if (hi < 0) { errores.push(file.name + ": no se encontró la fila de títulos (Fecha / Importe Total)."); continue; }
        const c = columnas(rows[hi]);
        if (c.fecha < 0 || c.total < 0) { errores.push(file.name + ": faltan las columnas de fecha o importe total."); continue; }
        const cuit = cuitDe(file, rows.slice(0, hi));
        let n = 0;
        rows.slice(hi + 1).forEach(r => {
          if (!r) return;
          const fe = fecha(r[c.fecha]); if (!fe) return;
          let imp = importe(r[c.total]); if (isNaN(imp)) { errores.push(file.name + ": importe ilegible (" + r[c.total] + ")"); return; }
          if (c.moneda >= 0 && c.tc >= 0) { const mon = String(r[c.moneda] || "").trim(); const tc = importe(r[c.tc]); if (mon && !/^(\$|pes|ars|peso)/i.test(mon) && tc > 0) imp *= tc; }
          const tipo = c.tipo >= 0 ? String(r[c.tipo] == null ? "" : r[c.tipo]) : "";
          const cod = parseInt(tipo, 10);
          let pv = null, nro = null;
          if (c.nro >= 0 && r[c.nro] != null) { const m = String(r[c.nro]).match(/(\d+)\D+(\d+)/); if (m) { pv = +m[1]; nro = +m[2]; } else nro = parseInt(r[c.nro], 10); }
          else { if (c.pv >= 0) pv = parseInt(r[c.pv], 10); if (c.desde >= 0) nro = parseInt(r[c.desde], 10); }
          const cl = clase(tipo);
          const x = { y: fe.y, m: fe.m, d: fe.d, tipo, cod: isNaN(cod) ? null : cod, clase: cl.clase, signo: cl.signo, pv, nro, importe: Math.round(Math.abs(imp) * cl.signo * 100) / 100, cuit };
          const k = (cuit || "") + "#" + claveComp(x);
          if (vistos.has(k)) { duplicados++; return; } vistos.add(k);
          lista.push(x); n++;
        });
        cuits[cuit] = (cuits[cuit] || 0) + n;
      } catch (e) { errores.push(file.name + ": no se pudo leer (" + e.message + ")."); }
    }
    return Object.assign(resumenComp(lista), { lista, duplicados, errores, cuits });
  }
  // Saltos de numeración, conteo por clase y rango de fechas de una lista de comprobantes
  function resumenComp(lista) {
    const grupos = {};
    lista.forEach(x => { if (x.nro == null || isNaN(x.nro)) return; const k = (x.cod != null ? x.cod + " " : "") + x.clase + " · PV " + String(x.pv || 0).padStart(4, "0"); (grupos[k] = grupos[k] || []).push(x.nro); });
    const saltos = [];
    Object.entries(grupos).forEach(([k, ns]) => { ns.sort((a, b) => a - b); for (let i = 1; i < ns.length; i++) if (ns[i] - ns[i - 1] > 1) saltos.push(k + ": falta" + (ns[i] - ns[i - 1] > 2 ? "n del " + (ns[i - 1] + 1) + " al " + (ns[i] - 1) : " el " + (ns[i - 1] + 1))); });
    const porClase = {}; lista.forEach(x => { porClase[x.clase] = (porClase[x.clase] || 0) + 1; });
    const fechas = lista.map(x => x.y * 10000 + x.m * 100 + x.d).sort();
    return { saltos, porClase, puntos: [...new Set(lista.map(x => x.pv).filter(v => v != null))].sort((a, b) => a - b), desde: fechas[0], hasta: fechas[fechas.length - 1] };
  }

  /* ---------- Importar reporte anterior ---------- */
  async function leerReporte(file) {
    const X = await conXLSX();
    const wb = X.read(await file.arrayBuffer(), { type: "array" });
    const ws = wb.Sheets["_datos"];
    if (!ws || !ws.A1) throw new Error("Este Excel no es un reporte exportado desde esta página.");
    let txt = "", i = 1; while (ws["A" + i]) { txt += String(ws["A" + i].v); i++; }
    const d = JSON.parse(txt);
    if (d.tipo !== "estudio-cisneros-monotributo") throw new Error("Este Excel no es un reporte de Monotributo del estudio.");
    return d.estado;
  }

  /* ---------- Formatos ---------- */
  const num = n => Number(n || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pesos = n => (n < 0 ? "-$ " : "$ ") + num(Math.abs(n));
  const pdfTxt = s => String(s == null ? "" : s).replace(/[−–—]/g, "-").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/²/g, "2");
  const archivo = (st, ext) => (["Monotributo", st.contrib.nombre, st.contrib.cuit].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)) + "." + ext;
  const ESTUDIO = { nombre: "Estudio Cisneros", dom: "Tucumán 488 · Marcos Juárez · Córdoba · Argentina", tel: "Tel. 03472-455112 · Cel. 3472433275 · estudio@estcisneros.com.ar" };
  const sitNombre = id => (MONO.SITUACIONES.find(s => s.id === id) || MONO.SITUACIONES[0]).nombre;
  async function logoDataUrl() {
    try { const r = await fetch("assets/logo.jpg"); if (!r.ok) return null; const b = await r.blob(); return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(null); fr.readAsDataURL(b); }); } catch (e) { return null; }
  }

  /* ---------- PDF: papel de trabajo ---------- */
  async function pdf(st, A, calc) {
    await cargar("jspdf", () => root.jspdf && root.jspdf.jsPDF);
    const doc = new root.jspdf.jsPDF({ unit: "mm", format: "a4" });
    const BRAND = [41, 84, 114], ACC = [85, 138, 174], SKY = [108, 173, 203], MIST = [214, 233, 241], SUN = [243, 248, 251], INK = [22, 36, 47], MUTED = [82, 104, 122], RED = [180, 35, 24], GREEN = [30, 122, 76], AMB = [154, 91, 8];
    const L = 14, R = 196, W = R - L, BOTTOM = 266;
    const logo = await logoDataUrl();
    let y;
    const nivelCol = n => n === "rojo" ? RED : n === "amarillo" ? AMB : n === "verde" ? GREEN : MUTED;

    function cabecera() {
      y = 10;
      if (logo) doc.addImage(logo, "JPEG", L, y, 45, 16);
      doc.setTextColor(...BRAND); doc.setFont("helvetica", "bold"); doc.setFontSize(12.5);
      doc.text("PAPEL DE TRABAJO · MONOTRIBUTO", R, y + 5.5, { align: "right" });
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...MUTED);
      doc.text(pdfTxt((st.contrib.nombre || "Contribuyente sin nombre") + (st.contrib.cuit ? " · CUIT " + st.contrib.cuit : "")), R, y + 10.5, { align: "right" });
      doc.text("Emitido el " + new Date().toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }), R, y + 15, { align: "right" });
      y = 29; doc.setDrawColor(...SKY); doc.setLineWidth(0.7); doc.line(L, y, R, y); y += 5;
    }
    function nueva(h) { if (y + h > BOTTOM) { doc.addPage(); cabecera(); } }
    function titulo(t) { nueva(14); doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...BRAND); doc.text(pdfTxt(t).toUpperCase(), L, y); y += 2; doc.setDrawColor(...BRAND); doc.setLineWidth(0.35); doc.line(L, y, R, y); y += 5; }
    function tabla(cols, filas, opt) {
      opt = opt || {};
      const fs = opt.fs || 8.5, lh = opt.lh || 5;
      const xs = []; let acc = L; cols.forEach(c => { xs.push(acc); acc += c.w; });
      const head = () => { doc.setFillColor(...BRAND); doc.rect(L, y - 3.6, W, lh, "F"); doc.setFont("helvetica", "bold"); doc.setFontSize(fs - 0.5); doc.setTextColor(255, 255, 255);
        cols.forEach((c, i) => doc.text(pdfTxt(c.t), c.r ? xs[i] + c.w - 1.5 : xs[i] + 1.5, y, { align: c.r ? "right" : "left" })); y += lh; };
      nueva(lh * 2); head();
      filas.forEach((f, j) => {
        if (y + lh > BOTTOM) { doc.addPage(); cabecera(); head(); }
        if (f._fill) { doc.setFillColor(...f._fill); doc.rect(L, y - 3.6, W, lh, "F"); } else if (j % 2) { doc.setFillColor(...SUN); doc.rect(L, y - 3.6, W, lh, "F"); }
        cols.forEach((c, i) => {
          const v = f[i]; doc.setFont("helvetica", f._bold ? "bold" : "normal"); doc.setFontSize(fs);
          doc.setTextColor(...((f._colors && f._colors[i]) || INK));
          doc.text(pdfTxt(v == null ? "" : v), c.r ? xs[i] + c.w - 1.5 : xs[i] + 1.5, y, { align: c.r ? "right" : "left" });
        });
        y += lh;
      });
      y += 3;
    }
    function kv(pares, x, w) {
      let yy = y;
      pares.forEach(([k, v]) => { doc.setFont("helvetica", "normal"); doc.setFontSize(8.3); doc.setTextColor(...MUTED); doc.text(pdfTxt(k), x, yy);
        doc.setFont("helvetica", "bold"); const ls = doc.splitTextToSize(pdfTxt(v || "-"), w - 36); doc.setTextColor(...INK); doc.text(ls, x + 33, yy); yy += 4.6 * ls.length; });
      return yy;
    }

    cabecera();
    // 1. Contribuyente
    titulo("Contribuyente");
    const c = st.contrib;
    const y1 = kv([["Nombre", c.nombre], ["CUIT", c.cuit], ["Actividad", c.actividad === "venta" ? "Venta de cosas muebles" : "Locaciones y servicios"], ["Situación", sitNombre(c.situacion)]], L, W / 2);
    const y2 = kv([["Categoría actual", c.catActual || "-"], ["Inicio de actividad", c.inicio ? c.inicio.split("-").reverse().join("/") : "-"], ["Adherentes obra social", String(c.adherentes || 0)], ["IIBB Córdoba (R.S.)", c.pagaIIBB === false ? "No paga / no adherido" : "Sí"]], L + W / 2, W / 2);
    y = Math.max(y1, y2) + 2;

    // 2. Resumen de períodos
    titulo("Resumen");
    const bw = (W - 8) / 3, by = y;
    const caja = (x, tit, sub, filas, col) => {
      doc.setDrawColor(...MIST); doc.setLineWidth(0.3); doc.roundedRect(x, by, bw, 31, 1.5, 1.5, "S");
      doc.setFillColor(...(col || MIST)); doc.rect(x, by, bw, 6.5, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.setTextColor(...(col ? [255, 255, 255] : BRAND)); doc.text(pdfTxt(tit), x + 2.5, by + 4.4);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(pdfTxt(sub), x + 2.5, by + 10.5);
      let yy = by + 16; filas.forEach(([k, v, cc]) => { doc.setFontSize(8.2); doc.setTextColor(...MUTED); doc.setFont("helvetica", "normal"); doc.text(pdfTxt(k), x + 2.5, yy); doc.setFont("helvetica", "bold"); doc.setTextColor(...(cc || INK)); doc.text(pdfTxt(v), x + bw - 2.5, yy, { align: "right" }); yy += 4.8; });
    };
    const anot = v => v.menos6 ? "Menos de 6 meses de actividad" : v.anualizado ? "Anualizado (" + v.mesesActividad + " meses)" : "";
    const mg = A.margen;
    caja(L, "Próxima: " + A.prox.nombre, MONO.ymLargo(A.prox.desde) + " a " + MONO.ymLargo(A.prox.hasta) + " · vence " + A.prox.vence.toLocaleDateString("es-AR"),
      [["Ingresos" + (A.vProx.anualizado ? " anualizados" : ""), pesos(A.vProx.base)], ["Le corresponde", A.vProx.cat.cat, A.vProx.cat.cat === "Excluido" ? RED : BRAND], [mg >= 0 ? "Margen en cat. " + A.catSel : "Excedido en cat. " + A.catSel, pesos(Math.abs(mg)), mg >= 0 ? GREEN : RED]], BRAND);
    caja(L + bw + 4, "Anterior: " + A.ant.nombre, MONO.ymLargo(A.ant.desde) + " a " + MONO.ymLargo(A.ant.hasta),
      [["Ingresos" + (A.vAnt.anualizado ? " anualizados" : ""), pesos(A.vAnt.base)], ["Le correspondía", A.vAnt.cat.cat, A.vAnt.cat.cat === "Excluido" ? RED : INK], ["", anot(A.vAnt)]]);
    const K = MONO.CATS()[MONO.CATS().length - 1];
    caja(L + 2 * (bw + 4), "Exclusión: 12 meses móviles", MONO.ymLargo(A.finMov - 11) + " a " + MONO.ymLargo(A.finMov),
      [["Ingresos", pesos(A.vMov.base)], ["Tope categoría " + K.cat, pesos(K.ingresos)], [A.vMov.base > K.ingresos ? "Excedido" : "Disponible", pesos(Math.abs(K.ingresos - A.vMov.base)), A.vMov.base > K.ingresos ? RED : GREEN]]);
    y = by + 36;
    const extra = [];
    if (A.porMes > 0) extra.push(A.restantes === 1 ? "Puede facturar hasta " + pesos(A.porMes) + " en " + MONO.ymLargo(A.prox.hasta) + " sin superar la categoría " + A.catSel + "." : "Puede facturar en promedio " + pesos(A.porMes) + " por mes en los " + A.restantes + " meses que faltan hasta " + MONO.ymLargo(A.prox.hasta) + " sin superar la categoría " + A.catSel + ".");
    if (A.proy) extra.push("Proyección con el promedio de los últimos meses (" + pesos(A.proy.promedio) + " por mes): cierra el período con " + pesos(A.proy.base) + ", categoría " + A.proy.cat.cat + (A.proy.mesTope != null ? "; supera el tope de la " + A.catSel + " en " + MONO.ymLargo(A.proy.mesTope) : "") + ".");
    if (A.vProx.menos6) extra.push("Tiene menos de 6 meses de actividad en el período: no corresponde recategorizar; mantiene la categoría inicial.");
    extra.forEach(t => { const ls = doc.splitTextToSize(pdfTxt(t), W); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...INK); nueva(ls.length * 4.2); doc.text(ls, L, y); y += ls.length * 4.2 + 1; });
    y += 2;

    // 3. Facturación mensual
    titulo("Facturación mensual");
    const filasF = A.filas.map(f => {
      const row = [f.largo + (f.proyectado ? " (proy.)" : ""), f.arca != null ? num(f.arca) : "", f.ajuste ? num(f.ajuste) : "", num(f.total), (f.enAnt ? A.ant.corto : "") + (f.enAnt && f.enProx ? " · " : "") + (f.enProx ? A.prox.corto : "")];
      if (f.ajuste) row._colors = [null, null, AMB, null, MUTED]; else row._colors = [null, null, null, null, MUTED];
      return row;
    });
    filasF.push(Object.assign(["Total próxima (" + A.prox.corto + ")", "", "", num(A.vProx.total), ""], { _bold: true, _fill: MIST }));
    tabla([{ t: "Mes", w: 36 }, { t: "Según ARCA", w: 38, r: true }, { t: "Ajuste", w: 34, r: true }, { t: "Total del mes", w: 40, r: true }, { t: "Período", w: W - 148 }], filasF, { fs: 8, lh: 4.6 });

    // 4. Gráfico
    nueva(62); titulo("Gráfico");
    const gx = L + 16, gw = W - 18, gh = 44, gy = y + 2;
    const vals = A.filas.map(f => f.total), topeMes = MONO.CATS()[A.iSel].ingresos / 12;
    const maxV = Math.max(topeMes * 1.15, ...vals, 1);
    doc.setFontSize(6.5); doc.setTextColor(...MUTED); doc.setDrawColor(220, 230, 236); doc.setLineWidth(0.15);
    for (let k = 0; k <= 4; k++) { const yy = gy + gh - gh * k / 4; doc.line(gx, yy, gx + gw, yy); doc.text(num(maxV * k / 4 / 1e6).replace(/,00$/, "") + " M", gx - 1.5, yy + 1, { align: "right" }); }
    const bwid = gw / vals.length;
    A.filas.forEach((f, k) => {
      const h = Math.max(0, f.total) / maxV * gh, x = gx + k * bwid + bwid * 0.15;
      doc.setFillColor(...(f.enProx ? (f.proyectado ? SKY : BRAND) : ACC)); if (h > 0) doc.rect(x, gy + gh - h, bwid * 0.7, h, "F");
      doc.setTextColor(...MUTED); doc.text(f.label, x + bwid * 0.35, gy + gh + 3.5, { align: "center" });
    });
    const ty = gy + gh - topeMes / maxV * gh; doc.setDrawColor(...RED); doc.setLineWidth(0.4); doc.setLineDashPattern([1.2, 1], 0); doc.line(gx, ty, gx + gw, ty); doc.setLineDashPattern([], 0);
        y = gy + gh + 7;
    doc.setFontSize(7); doc.setTextColor(...MUTED);
    doc.setFillColor(...ACC); doc.rect(L, y - 2, 3, 2.5, "F"); doc.text("Período anterior", L + 4, y);
    doc.setFillColor(...BRAND); doc.rect(L + 30, y - 2, 3, 2.5, "F"); doc.text("Próxima recategorización", L + 34, y);
    doc.setFillColor(...SKY); doc.rect(L + 72, y - 2, 3, 2.5, "F"); doc.text("Meses en curso o futuros", L + 76, y);
    doc.setDrawColor(...RED); doc.setLineWidth(0.4); doc.setLineDashPattern([1.2, 1], 0); doc.line(L + 110, y - 0.8, L + 116, y - 0.8); doc.setLineDashPattern([], 0); doc.text("Promedio mensual permitido cat. " + A.catSel + ": " + pesos(topeMes), L + 118, y);
    y += 6;

    // 5. Escalera
    titulo("Margen por categoría (" + A.prox.nombre + ")");
    tabla([{ t: "Cat.", w: 14 }, { t: "Tope anual", w: 36, r: true }, { t: "Margen / exceso", w: 38, r: true }, { t: "Cuota nacional", w: 32, r: true }, { t: "Con IIBB Cba.", w: 32, r: true }, { t: "Estado", w: W - 152 }],
      A.escalera.map(e => Object.assign([e.cat, num(e.tope), (e.margen < 0 ? "-" : "") + num(Math.abs(e.margen)), num(e.nacional), num(e.conIIBB), (e.corresponde ? "Corresponde" : e.superada ? "Superada" : "Con margen") + (e.elegida ? " · actual" : "")],
        { _bold: e.corresponde || e.elegida, _fill: e.corresponde ? MIST : null, _colors: [null, null, e.margen < 0 ? RED : GREEN, null, null, e.superada ? RED : null] })), { fs: 8, lh: 4.8 });

    // 6. Cuota
    titulo("Cuota mensual desglosada");
    const cats2 = [...new Set([A.vProx.cat.cat !== "Excluido" ? A.vProx.cat.cat : null, A.catSel, calc && calc.cat ? calc.cat : null, st.comparar || null].filter(Boolean))];
    const qs = cats2.map(k => MONO.cuota(k, c));
    const colsQ = [{ t: "Concepto", w: W - 34 * qs.length }].concat(qs.map(q => ({ t: "Categoría " + q.cat, w: 34, r: true })));
    const fq = [["Impuesto integrado (" + (c.actividad === "venta" ? "venta" : "servicios") + ")", ...qs.map(q => num(q.imp))], ["Aporte previsional (SIPA)", ...qs.map(q => num(q.sipa))], ["Aporte obra social", ...qs.map(q => num(q.os))]];
    if (qs[0].adherentes) fq.push(["Obra social adherentes (" + qs[0].adherentes + ")", ...qs.map(q => num(q.osAdh))]);
    fq.push(Object.assign(["Total Monotributo nacional", ...qs.map(q => num(q.nacional))], { _bold: true, _fill: MIST }));
    fq.push(["Ingresos Brutos Córdoba - Régimen Simplificado", ...qs.map(q => num(q.iibb))]);
    fq.push(Object.assign(["Total con pago provincial", ...qs.map(q => num(q.conIIBB))], { _bold: true, _fill: MIST }));
    fq.push(["Total anual con pago provincial (x 12)", ...qs.map(q => num(q.conIIBB * 12))]);
    const ingC = calc && calc.porParam ? (calc.porParam.find(p => p.clave === "ingresos") || {}).valor : 0;
    if (ingC > 0) {
      fq.push(["Tope de facturación anual", ...qs.map(q => num(MONO.CATS()[MONO.idx(q.cat)].ingresos))]);
      fq.push(Object.assign(["Margen de facturación (sobre " + pesos(ingC) + ")", ...qs.map(q => { const m = MONO.CATS()[MONO.idx(q.cat)].ingresos - ingC; return (m < 0 ? "-" : "") + num(Math.abs(m)); })],
        { _bold: true, _colors: [null, ...qs.map(q => MONO.CATS()[MONO.idx(q.cat)].ingresos - ingC < 0 ? RED : GREEN)] }));
    }
    tabla(colsQ, fq, { fs: 8.5, lh: 5 });
    if (qs[0].nota) { doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED); nueva(5); doc.text(pdfTxt(qs[0].nota), L, y); y += 5; }

    // 7. Categoría por parámetros (calculadora)
    if (calc && calc.porParam && calc.porParam.length) {
      titulo("Categoría por parámetros");
      tabla([{ t: "Parámetro", w: 80 }, { t: "Valor", w: 50, r: true }, { t: "Categoría", w: W - 130 }],
        calc.porParam.map(p => Object.assign([p.nombre, (p.unidad === "$" ? "$ " + num(p.valor) : Number(p.valor).toLocaleString("es-AR") + " " + p.unidad), p.cat], { _bold: calc.determinante.includes(p.nombre), _colors: [null, null, p.cat === "Excluido" ? RED : null] }))
          .concat([Object.assign(["Categoría que corresponde", "", calc.excluido ? "Excluido" : calc.cat], { _bold: true, _fill: MIST })]), { fs: 8.5, lh: 5 });
    }

    // 8. Cruces
    titulo("Cruces y causales de exclusión");
    A.cruces.forEach(cr => {
      const ls = doc.splitTextToSize(pdfTxt(cr.texto), W - 8); nueva(ls.length * 4.2 + 1.5);
      doc.setFillColor(...nivelCol(cr.nivel)); doc.circle(L + 2, y - 1.1, 1.3, "F");
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...INK); doc.text(ls, L + 6, y); y += ls.length * 4.2 + 1.5;
    });
    y += 2;
    const notas = ["Escala nacional vigente desde " + D().escala.vigenciaDesde.split("-").reverse().join("/") + " (ARCA); IIBB Córdoba desde " + D().cordoba.vigenciaDesde.split("-").reverse().join("/") + " (" + D().cordoba.norma + "). Valores verificados el " + D().escala.verificado.split("-").reverse().join("/") + ".",
      "La categoría surge del mayor de los parámetros (ingresos, superficie, energía y alquileres). La tasa municipal no está incluida."];
    if (A.filas.some(f => f.ajuste)) notas.push("Los meses con importe en la columna Ajuste tienen correcciones manuales sobre lo informado por ARCA.");
    doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    notas.forEach(t => { const ls = doc.splitTextToSize(pdfTxt(t), W); nueva(ls.length * 3.6); doc.text(ls, L, y); y += ls.length * 3.6 + 0.8; });

    const pags = doc.getNumberOfPages();
    for (let i = 1; i <= pags; i++) {
      doc.setPage(i);
      doc.setDrawColor(...SKY); doc.setLineWidth(0.7); doc.line(L, 273, R, 273);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...BRAND); doc.text(ESTUDIO.nombre, L, 278);
      doc.setFont("helvetica", "normal"); doc.setFontSize(7.8); doc.setTextColor(...MUTED); doc.text(ESTUDIO.dom, L, 282); doc.text(ESTUDIO.tel, L, 286);
      doc.text("Página " + i + " de " + pags, R, 286, { align: "right" });
    }
    doc.save(archivo(st, "pdf"));
  }
  const D = () => root.MONO_DATOS;

  /* ---------- Excel ---------- */
  async function excel(st, A, calc) {
    const X = await conXLSX();
    const N = v => ({ v: Math.round((+v || 0) * 100) / 100, t: "n", z: "#,##0.00" });
    const c = st.contrib;
    const res = [
      ["Estudio Cisneros · Papel de trabajo Monotributo"], [ESTUDIO.dom], [ESTUDIO.tel], [],
      ["Contribuyente", c.nombre || ""], ["CUIT", c.cuit || ""], ["Actividad", c.actividad === "venta" ? "Venta de cosas muebles" : "Locaciones y servicios"],
      ["Situación", sitNombre(c.situacion)], ["Categoría actual", c.catActual || ""], ["Inicio de actividad", c.inicio || ""], ["Adherentes obra social", c.adherentes || 0], ["Paga IIBB Córdoba", c.pagaIIBB === false ? "No" : "Sí"], [],
      ["Próxima recategorización", A.prox.nombre + " (" + MONO.ymLargo(A.prox.desde) + " a " + MONO.ymLargo(A.prox.hasta) + ")"],
      ["Ingresos del período" + (A.vProx.anualizado ? " (anualizados)" : ""), N(A.vProx.base)], ["Categoría que corresponde", A.vProx.cat.cat],
      ["Margen (+) o exceso (-) en categoría " + A.catSel, N(A.margen)], ["Promedio mensual disponible hasta el cierre", N(A.porMes)],
      [], ["Recategorización anterior", A.ant.nombre + " (" + MONO.ymLargo(A.ant.desde) + " a " + MONO.ymLargo(A.ant.hasta) + ")"],
      ["Ingresos del período" + (A.vAnt.anualizado ? " (anualizados)" : ""), N(A.vAnt.base)], ["Categoría que correspondía", A.vAnt.cat.cat], [],
      ["Exclusión: 12 meses móviles", MONO.ymLargo(A.finMov - 11) + " a " + MONO.ymLargo(A.finMov)], ["Ingresos", N(A.vMov.base)], ["Tope categoría máxima", N(MONO.CATS()[MONO.CATS().length - 1].ingresos)]
    ];
    if (A.proy) res.push([], ["Proyección: promedio mensual", N(A.proy.promedio)], ["Proyección: ingresos al cierre", N(A.proy.base)], ["Proyección: categoría", A.proy.cat.cat]);
    res.push([], ["Cruces y causales de exclusión"]); A.cruces.forEach(x => res.push([x.nivel.toUpperCase(), x.texto]));
    const ws1 = X.utils.aoa_to_sheet(res); ws1["!cols"] = [{ wch: 46 }, { wch: 70 }];

    const fact = [["Mes", "Según ARCA", "Ajuste", "Total del mes", "Recat. " + A.ant.corto, "Recat. " + A.prox.corto, "Estado"]];
    A.filas.forEach(f => fact.push([f.largo, f.arca != null ? N(f.arca) : "", f.ajuste ? N(f.ajuste) : "", N(f.total), f.enAnt ? "Sí" : "", f.enProx ? "Sí" : "", f.proyectado ? "En curso / proyectado" : ""]));
    fact.push(["Total " + A.prox.corto, "", "", N(A.vProx.total)]);
    const ws2 = X.utils.aoa_to_sheet(fact); ws2["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 14 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 22 }];

    const esc = [["Categoría", "Tope anual", "Margen (+) / exceso (-)", "Cuota nacional", "Cuota con IIBB Córdoba", "Estado"]];
    A.escalera.forEach(e => esc.push([e.cat, N(e.tope), N(e.margen), N(e.nacional), N(e.conIIBB), (e.corresponde ? "Corresponde" : e.superada ? "Superada" : "Con margen") + (e.elegida ? " · actual" : "")]));
    const ws3 = X.utils.aoa_to_sheet(esc); ws3["!cols"] = [{ wch: 10 }, { wch: 18 }, { wch: 22 }, { wch: 16 }, { wch: 22 }, { wch: 20 }];

    const cats2 = [...new Set([A.vProx.cat.cat !== "Excluido" ? A.vProx.cat.cat : null, A.catSel, calc && calc.cat ? calc.cat : null, st.comparar || null].filter(Boolean))];
    const qs = cats2.map(k => MONO.cuota(k, c));
    const cu = [["Concepto", ...qs.map(q => "Categoría " + q.cat)], ["Impuesto integrado", ...qs.map(q => N(q.imp))], ["Aporte previsional (SIPA)", ...qs.map(q => N(q.sipa))], ["Aporte obra social", ...qs.map(q => N(q.os))],
      ["Obra social adherentes", ...qs.map(q => N(q.osAdh))], ["Total Monotributo nacional", ...qs.map(q => N(q.nacional))], ["Ingresos Brutos Córdoba - R.S.", ...qs.map(q => N(q.iibb))], ["Total con pago provincial", ...qs.map(q => N(q.conIIBB))], ["Total anual con pago provincial", ...qs.map(q => N(q.conIIBB * 12))]];
    const ingX = calc && calc.porParam ? (calc.porParam.find(p => p.clave === "ingresos") || {}).valor : 0;
    if (ingX > 0) cu.push(["Tope de facturación anual", ...qs.map(q => N(MONO.CATS()[MONO.idx(q.cat)].ingresos))], ["Margen de facturación (+) / exceso (-) sobre " + pesos(ingX), ...qs.map(q => N(MONO.CATS()[MONO.idx(q.cat)].ingresos - ingX))]);
    if (qs[0].nota) cu.push([], ["Nota", qs[0].nota]);
    if (calc && calc.porParam && calc.porParam.length) { cu.push([], ["Categoría por parámetros", "Valor", "Categoría"]); calc.porParam.forEach(p => cu.push([p.nombre, p.unidad === "$" ? N(p.valor) : p.valor, p.cat])); }
    const ws4 = X.utils.aoa_to_sheet(cu); ws4["!cols"] = [{ wch: 40 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];

    const tab = [["Cat.", "Ingresos brutos", "Superficie m2", "Energía kWh", "Alquileres", "Precio unitario venta", "Imp. servicios", "Imp. venta", "SIPA", "Obra social", "IIBB Córdoba"]];
    MONO.CATS().forEach(k => tab.push([k.cat, N(k.ingresos), k.superficie, k.energia, N(k.alquileres), N(k.precioUnitario), N(k.impServicios), N(k.impVenta), N(k.sipa), N(k.obraSocial), N(D().cordoba.montos[k.cat])]));
    tab.push([], ["Escala vigente desde " + D().escala.vigenciaDesde + " (ARCA). IIBB Córdoba: " + D().cordoba.norma + "."]);
    const ws5 = X.utils.aoa_to_sheet(tab); ws5["!cols"] = tab[0].map(() => ({ wch: 15 }));

    // Excel admite hasta 32.767 caracteres por celda: el estado (con los comprobantes) va partido en la columna A
    const json = JSON.stringify({ tipo: "estudio-cisneros-monotributo", v: 1, exportado: new Date().toISOString(), estado: st }), trozos = [];
    for (let i = 0; i < json.length; i += 30000) trozos.push([json.slice(i, i + 30000)]);
    const ws6 = X.utils.aoa_to_sheet(trozos);
    const wb = X.utils.book_new();
    [[ws1, "Resumen"], [ws2, "Facturación"], [ws3, "Margen por categoría"], [ws4, "Cuota"], [ws5, "Escala vigente"], [ws6, "_datos"]].forEach(([w, n]) => X.utils.book_append_sheet(wb, w, n));
    wb.Workbook = { Sheets: wb.SheetNames.map(n => ({ name: n, Hidden: n === "_datos" ? 1 : 0 })) };
    X.writeFile(wb, archivo(st, "xlsx"));
  }

  root.MonoIO = { claveComp, resumenComp, leerComprobantes, leerReporte, pdf, excel, importe, fecha, clase };
})(typeof window !== "undefined" ? window : globalThis);
