/* Exportar la retención calculada a PDF (constancia con logo y datos del estudio) y a Excel.
   Las librerías se cargan solo cuando se usan: jsPDF para el PDF y SheetJS para el Excel. */
(function () {
  "use strict";
  const ESTUDIO = {
    nombre: "Estudio Cisneros",
    dom: "Tucumán 488 · Marcos Juárez · Córdoba · Argentina",
    tel: "Tel. 03472-455112 · Cel. 3472433275 · estudio@estcisneros.com.ar"
  };
  const LIBS = {
    jspdf: "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js",
    xlsx: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"
  };
  const cargadas = {};
  function cargar(nombre, listo) {
    if (listo()) return Promise.resolve();
    if (cargadas[nombre]) return cargadas[nombre];
    cargadas[nombre] = new Promise((ok, mal) => {
      const s = document.createElement("script");
      s.src = LIBS[nombre];
      s.onload = () => ok();
      s.onerror = () => { delete cargadas[nombre]; mal(new Error("No se pudo cargar el generador. Revisá la conexión a internet y probá de nuevo.")); };
      document.head.appendChild(s);
    });
    return cargadas[nombre];
  }

  const num = n => Number(n || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pesos = n => "$ " + num(n);
  const dmy = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; };
  const condTxt = { insc: "Inscripto", noinsc: "No inscripto", mono: "Monotributista", exento: "Exento / con certificado de exclusión" };
  // Las fuentes estándar del PDF no traen algunos signos: se reemplazan
  const pdfTxt = s => String(s == null ? "" : s).replace(/[−–—]/g, "-").replace(/[“”]/g, '"').replace(/…/g, "...");
  const archivo = (d, ext) => {
    const partes = ["Retencion RG830", d.e.beNombre, d.e.nroComp].filter(Boolean).join(" - ");
    return partes.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) + "." + ext;
  };

  async function logoDataUrl() {
    try {
      const r = await fetch("assets/logo.jpg");
      if (!r.ok) return null;
      const b = await r.blob();
      return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(null); fr.readAsDataURL(b); });
    } catch (e) { return null; }
  }

  async function pdf(d) {
    if (!d) return;
    await cargar("jspdf", () => window.jspdf && window.jspdf.jsPDF);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const { e, r, c } = d;
    const BRAND = [41, 84, 114], SKY = [108, 173, 203], MIST = [214, 233, 241], INK = [22, 36, 47], MUTED = [82, 104, 122];
    const L = 15, R = 195, W = R - L;
    let y = 12;

    const logo = await logoDataUrl();
    if (logo) doc.addImage(logo, "JPEG", L, y, 52, 18.5);
    else { doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...BRAND); doc.text("Estudio Cisneros", L, y + 10); }
    doc.setTextColor(...BRAND); doc.setFont("helvetica", "bold"); doc.setFontSize(12.5);
    doc.text("CONSTANCIA DE CÁLCULO DE RETENCIÓN", R, y + 6, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...MUTED);
    doc.text("Impuesto a las Ganancias · RG (AFIP) 830", R, y + 11.5, { align: "right" });
    doc.text("Emitida el " + new Date().toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }), R, y + 16.5, { align: "right" });
    y = 34;
    doc.setDrawColor(...SKY); doc.setLineWidth(0.8); doc.line(L, y, R, y);
    y += 6;

    // Caja con título y filas clave/valor
    function caja(x, yy, w, titulo, filas) {
      const lh = 5.2;
      const lineas = filas.map(([k, v]) => ({ k, v: doc.splitTextToSize(pdfTxt(v || "-"), w - 38) }));
      const h = 8 + lineas.reduce((a, f) => a + Math.max(1, f.v.length) * lh, 0) + 2;
      doc.setDrawColor(...MIST); doc.setLineWidth(0.3); doc.setFillColor(255, 255, 255); doc.roundedRect(x, yy, w, h, 1.5, 1.5, "S");
      doc.setFillColor(...MIST); doc.rect(x, yy, w, 6.5, "F");
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...BRAND); doc.text(pdfTxt(titulo).toUpperCase(), x + 3, yy + 4.5);
      let yy2 = yy + 11;
      lineas.forEach(f => {
        doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(pdfTxt(f.k), x + 3, yy2);
        doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...INK); doc.text(f.v, x + 36, yy2);
        yy2 += Math.max(1, f.v.length) * lh;
      });
      return h;
    }

    const half = (W - 6) / 2;
    const h1 = caja(L, y, half, "Agente de retención", [["Nombre", e.agNombre], ["CUIT", e.agCuit]]);
    const h2 = caja(L + half + 6, y, half, "Beneficiario", [["Nombre", e.beNombre], ["CUIT", e.beCuit], ["Condición", condTxt[e.condicion] + (e.condicion === "noinsc" && c.noIns === "e" ? (e.tipoSujeto === "ph" ? " (persona humana)" : " (otro sujeto)") : "")]]);
    y += Math.max(h1, h2) + 5;
    const h3 = caja(L, y, half, "Comprobante", [["Tipo", e.tipoComp], ["Número", e.nroComp], ["Fecha", dmy(e.fecha)], ["Fecha de pago", dmy(e.fechaPago)]]);
    const h4 = caja(L + half + 6, y, half, "Importes", [["Neto sin IVA", e.base > 0 ? pesos(e.base) : "-"], ["Total factura", e.total > 0 ? pesos(e.total) : "-"], ["Pagos ant. del mes", e.pagosAnt ? pesos(e.pagosAnt) : "-"], ["Retenido en el mes", e.retAnt ? pesos(e.retAnt) : "-"]]);
    y += Math.max(h3, h4) + 5;
    y += caja(L, y, W, "Concepto", [["Código de régimen", c.cod + " · Anexo II inc. " + c.inc], ["Descripción", c.nombre], ["Tratamiento", r.tratamiento || condTxt[e.condicion]], ["Alícuota", r.aplica ? r.alicuota : "No corresponde retención"]]) + 6;

    // Detalle del cálculo
    doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(...BRAND); doc.text("DETALLE DEL CÁLCULO", L, y); y += 3;
    doc.setDrawColor(...BRAND); doc.setLineWidth(0.4); doc.line(L, y, R, y); y += 5;
    r.pasos.forEach(p => {
      doc.setFont("helvetica", p.tipo === "sub" ? "bold" : "normal"); doc.setFontSize(9.5); doc.setTextColor(...INK);
      doc.text(pdfTxt(p.k), L + 2, y);
      doc.text((p.v < 0 ? "- " : "") + pesos(Math.abs(p.v)), R - 2, y, { align: "right" });
      y += 2; doc.setDrawColor(...MIST); doc.setLineWidth(0.2); doc.line(L, y, R, y); y += 4.6;
    });
    y += 1;
    doc.setFillColor(...BRAND); doc.roundedRect(L, y - 1, W, 10, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(255, 255, 255);
    doc.text(r.aplica ? "RETENCIÓN A PRACTICAR" : "NO CORRESPONDE RETENCIÓN", L + 3, y + 5.6);
    doc.text(pesos(r.ret), R - 3, y + 5.6, { align: "right" });
    y += 13;
    if (e.total > 0) {
      doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(...INK);
      doc.text("Total factura", L + 2, y); doc.text(pesos(e.total), R - 2, y, { align: "right" }); y += 5.5;
      doc.setFont("helvetica", "bold");
      doc.text("Importe a pagar al beneficiario", L + 2, y); doc.text(pesos(e.total - r.ret), R - 2, y, { align: "right" }); y += 7;
    }

    // Avisos y observaciones
    const notas = r.avisos.slice();
    if (e.obs) notas.push("Observaciones: " + e.obs);
    if (notas.length) {
      doc.setFontSize(8.5); doc.setFont("helvetica", "normal"); doc.setTextColor(...MUTED);
      notas.forEach(n => { const ls = doc.splitTextToSize("• " + pdfTxt(n), W - 4); if (y + ls.length * 4 > 255) { doc.addPage(); y = 20; } doc.text(ls, L + 2, y); y += ls.length * 4 + 1.5; });
    }

    // Firma
    const yf = Math.max(y + 18, 248);
    if (yf < 262) {
      doc.setDrawColor(...MUTED); doc.setLineWidth(0.2); doc.line(R - 70, yf, R, yf);
      doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text("Firma y aclaración del agente de retención", R - 35, yf + 4, { align: "center" });
    }

    // Pie con los datos del estudio (en todas las páginas)
    const pags = doc.getNumberOfPages();
    for (let i = 1; i <= pags; i++) {
      doc.setPage(i);
      doc.setDrawColor(...SKY); doc.setLineWidth(0.8); doc.line(L, 272, R, 272);
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.setTextColor(...BRAND); doc.text(ESTUDIO.nombre, L, 277);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
      doc.text(ESTUDIO.dom, L, 281); doc.text(ESTUDIO.tel, L, 285);
      doc.setFontSize(7); doc.text(doc.splitTextToSize("Montos según Anexo VIII de la RG (AFIP) 830 vigentes al " + RG830.verificado + ". El certificado oficial de retención lo emite el agente desde el sistema de ARCA.", 80), R, 277, { align: "right" });
      if (pags > 1) doc.text("Página " + i + " de " + pags, R, 287, { align: "right" });
    }
    doc.save(archivo(d, "pdf"));
  }

  async function excel(d) {
    if (!d) return;
    await cargar("xlsx", () => window.XLSX);
    const X = window.XLSX;
    const { e, r, c } = d;
    const N = v => ({ v: Math.round(v * 100) / 100, t: "n", z: "#,##0.00" });
    const F = s => { const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? { v: new Date(+m[1], +m[2] - 1, +m[3]), t: "d", z: "dd/mm/yyyy" } : ""; };
    const filas = [
      ["Estudio Cisneros · Cálculo de retención de Ganancias RG (AFIP) 830"],
      [ESTUDIO.dom], [ESTUDIO.tel], [],
      ["Agente de retención", e.agNombre], ["CUIT del agente", e.agCuit],
      ["Beneficiario", e.beNombre], ["CUIT del beneficiario", e.beCuit],
      ["Condición en Ganancias", condTxt[e.condicion] + (e.condicion === "noinsc" && c.noIns === "e" ? (e.tipoSujeto === "ph" ? " (persona humana)" : " (otro sujeto)") : "")],
      ["Concepto", "Cód. " + c.cod + " · inc. " + c.inc + " · " + c.nombre],
      ["Tratamiento", r.tratamiento || ""], ["Alícuota", r.aplica ? r.alicuota : "No corresponde"],
      ["Tipo de comprobante", e.tipoComp], ["Número", e.nroComp],
      ["Fecha factura", F(e.fecha)], ["Fecha de pago", F(e.fechaPago)],
      ["Importe neto sin IVA", e.base > 0 ? N(e.base) : ""], ["Total factura", e.total > 0 ? N(e.total) : ""], [],
      ["Detalle del cálculo", "Importe"]
    ];
    r.pasos.forEach(p => filas.push([p.k, N(p.v)]));
    filas.push(["Retención a practicar", N(r.ret)]);
    if (e.total > 0) filas.push(["Importe a pagar al beneficiario", N(e.total - r.ret)]);
    filas.push([]);
    r.avisos.forEach(a => filas.push(["Nota", a]));
    if (e.obs) filas.push(["Observaciones", e.obs]);
    const ws = X.utils.aoa_to_sheet(filas);
    ws["!cols"] = [{ wch: 52 }, { wch: 70 }];

    // Hoja plana en una fila, para ir juntando retenciones en un control mensual
    const cab = ["Fecha de pago", "Agente", "CUIT agente", "Beneficiario", "CUIT beneficiario", "Condición", "Código", "Concepto", "Comprobante", "Número", "Fecha factura",
      "Neto sin IVA", "Total factura", "Pagos ant. del mes", "Ret. ant. del mes", "Monto no sujeto aplicado", "Alícuota", "Retención", "Importe a pagar"];
    const fila = [F(e.fechaPago), e.agNombre, e.agCuit, e.beNombre, e.beCuit, condTxt[e.condicion], c.cod, c.nombre, e.tipoComp, e.nroComp, F(e.fecha),
      N(e.base || 0), N(e.total || 0), N(e.pagosAnt || 0), N(e.retAnt || 0), N(r.mnsAplicado || 0), r.aplica ? r.alicuota : "No corresponde", N(r.ret), N((e.total > 0 ? e.total : e.base || 0) - r.ret)];
    const ws2 = X.utils.aoa_to_sheet([cab, fila]);
    ws2["!cols"] = cab.map((h, i) => ({ wch: [7, 3].includes(i) ? 34 : 16 }));

    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, "Retención");
    X.utils.book_append_sheet(wb, ws2, "Para control mensual");
    X.writeFile(wb, archivo(d, "xlsx"), { cellDates: true });
  }

  window.Exportar = { pdf, excel };
})();
