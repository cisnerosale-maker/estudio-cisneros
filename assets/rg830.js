/* RG (AFIP) 830 — Anexo VIII: alícuotas, montos no sujetos a retención, escalas y cálculo.
   Única tabla de valores de la web: si ARCA actualiza montos, se cambian acá y listo
   (la calculadora y la pestaña "Tabla RG 830" leen de este archivo).

   Valores vigentes:
   - Régimen general: pagos desde el 01/08/2019 (RG 4525).
   - Código 119 (profesiones liberales y oficios): pagos desde el 01/10/2023 (RG 5423).
   Verificado el 27/11/2026: no hubo actualizaciones posteriores de montos ni escalas. */
(function (root) {
  "use strict";

  const RG830 = {
    verificado: "27/11/2026",
    vigencia: "Régimen general: pagos desde el 01/08/2019 (RG 4525). Código 119: pagos desde el 01/10/2023 (RG 5423).",
    // Retención mínima: si el importe a retener es menor, no se retiene
    retMin: { general: 240, urbanoNoInscripto: 1020 },
    // [más de, hasta, importe fijo, %, sobre excedente de]
    escalaGeneral: [
      [0, 8000, 0, 5, 0], [8000, 16000, 400, 9, 8000], [16000, 24000, 1120, 12, 16000], [24000, 32000, 2080, 15, 24000],
      [32000, 48000, 3280, 19, 32000], [48000, 64000, 6320, 23, 48000], [64000, 96000, 10000, 27, 64000], [96000, Infinity, 18640, 31, 96000]
    ],
    escala119: [
      [0, 71000, 0, 5, 0], [71000, 142000, 3550, 9, 71000], [142000, 213000, 9940, 12, 142000], [213000, 284000, 18460, 15, 213000],
      [284000, 426000, 29110, 19, 284000], [426000, 568000, 56090, 23, 426000], [568000, 852000, 88750, 27, 568000], [852000, Infinity, 165430, 31, 852000]
    ],
    // ins: % inscriptos ("escala" / "escala119" = escala progresiva) · noIns: % no inscriptos ("e" = 28% personas humanas y sucesiones indivisas, 25% resto)
    // mns: monto no sujeto a retención mensual (solo inscriptos, salvo mnsAmbos)
    conceptos: [
      { id: "19", cod: "19", inc: "a) 1)", nombre: "Intereses por operaciones en entidades financieras (Ley 21.526), agentes de bolsa o mercado abierto", ins: 3, noIns: 10, mns: 0 },
      { id: "21", cod: "21", inc: "a) 2)", nombre: "Intereses originados en operaciones no comprendidas en el punto anterior", ins: 6, noIns: "e", mns: 7870 },
      { id: "30", cod: "30", inc: "b) 1)", nombre: "Alquileres o arrendamientos de bienes muebles", ins: 6, noIns: "e", mns: 11200 },
      { id: "31", cod: "31", inc: "b) 2)", nombre: "Alquileres de inmuebles urbanos (incluye leasing)", corto: "Alquileres de inmuebles urbanos", ins: 6, noIns: "e", mns: 11200, urbano: true },
      { id: "32", cod: "32", inc: "b) 3)", nombre: "Arrendamientos de inmuebles rurales (incluye leasing y subrurales)", corto: "Arrendamientos rurales", ins: 6, noIns: "e", mns: 11200, rural: true },
      { id: "35", cod: "35", inc: "c)", nombre: "Regalías", ins: 6, noIns: "e", mns: 7870 },
      { id: "43", cod: "43", inc: "d)", nombre: "Interés accionario, excedentes y retornos distribuidos entre asociados de cooperativas (excepto de consumo)", ins: 6, noIns: "e", mns: 7870 },
      { id: "51", cod: "51", inc: "e)", nombre: "Obligaciones de no hacer, o por abandono o no ejercicio de una actividad", ins: 6, noIns: "e", mns: 7870 },
      { id: "78", cod: "78", inc: "f)", nombre: "Enajenación de bienes muebles y bienes de cambio", corto: "Venta de bienes muebles y bienes de cambio", ins: 2, noIns: 10, mns: 224000 },
      { id: "86", cod: "86", inc: "g)", nombre: "Transferencia temporaria o definitiva de derechos de llave, marcas, patentes de invención, regalías, concesiones y similares", ins: 2, noIns: 10, mns: 224000 },
      { id: "110", cod: "110", inc: "h)", nombre: "Explotación de derechos de autor (Ley 11.723)", ins: "escala", noIns: 28, mns: 10000,
        nota: "Art. 28: no se retiene hasta $ 50.000 acumulados en el año fiscal por cada agente de retención; superado ese tope, se aplica el monto no sujeto mensual de $ 10.000." },
      { id: "94", cod: "94", inc: "i)", nombre: "Locaciones de obra y/o servicios no ejecutados en relación de dependencia, no mencionados en otros incisos", corto: "Locaciones de obra y/o servicios", ins: 2, noIns: "e", mns: 67170 },
      { id: "25", cod: "25", inc: "j)", nombre: "Comisiones u otras retribuciones de comisionista, rematador, consignatario y demás auxiliares de comercio", ins: "escala", noIns: 28, mns: 16830 },
      { id: "116a", cod: "116", inc: "k)", nombre: "Honorarios de director de S.A., síndico, fiduciario, consejero de cooperativas, integrante de consejo de vigilancia y socio administrador de SRL, SCS y SCA", ins: "escala", noIns: 28, mns: 67170,
        nota: "Se computa un solo monto no sujeto sobre el total del honorario o retribución asignada." },
      { id: "116b", cod: "116", inc: "k)", nombre: "Albacea, mandatario, gestor de negocios", ins: "escala", noIns: 28, mns: 16830 },
      { id: "119", cod: "119", inc: "k)", nombre: "Profesiones liberales y oficios", corto: "Honorarios profesionales y oficios", ins: "escala119", noIns: 28, mns: 160000 },
      { id: "124", cod: "124", inc: "k)", nombre: "Corredor, viajante de comercio y despachante de aduana", ins: "escala", noIns: 28, mns: 16830 },
      { id: "95", cod: "95", inc: "l)", nombre: "Transporte de carga nacional e internacional", ins: 0.25, noIns: "e", mns: 67170 },
      { id: "53", cod: "53", inc: "m)", nombre: "Operaciones en mercados de cereales a término que se resuelvan en el curso del término (arbitrajes) y en mercados de futuros y opciones", ins: 0.5, noIns: 2, mns: 0 },
      { id: "55", cod: "55", inc: "n)", nombre: "Distribución de películas; transmisión de programación de televisión por satélite o por cable", ins: 0.5, noIns: 2, mns: 0 },
      { id: "111", cod: "111", inc: "ñ)", nombre: "Cualquier otra cesión o locación de derechos (excepto las del inciso m)", ins: 0.5, noIns: 2, mns: 0 },
      { id: "112", cod: "112", inc: "o)", nombre: "Beneficios de planes de seguro de retiro privados", ins: 3, noIns: 3, mns: 16830, mnsAmbos: true },
      { id: "113", cod: "113", inc: "p)", nombre: "Rescates totales o parciales por desistimiento de planes de seguro de retiro", ins: 3, noIns: 3, mns: 16830, mnsAmbos: true },
      { id: "779", cod: "779", inc: "q)", nombre: "Subsidios del Estado por enajenación de bienes muebles y bienes de cambio", ins: 2, noIns: 10, mns: 76140 },
      { id: "780", cod: "780", inc: "r)", nombre: "Subsidios del Estado por locaciones de obra y/o servicios", ins: 2, noIns: "e", mns: 31460 },
      { id: "ff", cod: "s/concepto", inc: "art. 27", nombre: "Pagos de administraciones descentralizadas, fondo fijo o caja chica", ins: 0.5, noIns: 1.5, mns: 24700,
        nota: "Se informa con el código de régimen del concepto que se paga." }
    ],
    masUsados: ["32", "31", "78", "94", "119"]
  };

  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const porId = id => RG830.conceptos.find(c => c.id === id);

  function escala(tabla, monto) {
    if (monto <= 0) return { ret: 0, tramo: null };
    const t = tabla.find(f => monto > f[0] && monto <= f[1]) || tabla[tabla.length - 1];
    return { ret: t[2] + (monto - t[4]) * t[3] / 100, tramo: t };
  }

  /* Cálculo según art. 26 y Anexo VIII:
     inscriptos → se suman los pagos del mes calendario al mismo beneficiario por el mismo concepto,
     se resta el monto no sujeto, se aplica la alícuota o la escala y se descuentan las retenciones ya practicadas en el mes.
     no inscriptos → alícuota sobre cada pago, sin monto no sujeto (salvo códigos 112 y 113). */
  function calcular(e) {
    const c = porId(e.concepto);
    const out = { concepto: c, pasos: [], avisos: [], ret: 0, base: r2(+e.base || 0), aplica: true };
    if (!c) { out.aplica = false; out.avisos.push("Elegí el concepto."); return out; }
    const base = +e.base || 0, ant = +e.pagosAnt || 0, retAnt = +e.retAnt || 0;
    const paso = (k, v, tipo) => out.pasos.push({ k, v: r2(v), tipo: tipo || "monto" });
    const fmtP = p => String(p).replace(".", ",") + " %";

    if (e.condicion === "mono") {
      out.aplica = false;
      out.avisos.push("Los pagos a monotributistas no están sujetos a la RG 830. Si el proveedor supera los parámetros de su categoría, revisar el régimen de la RG 2616.");
      return out;
    }
    if (e.condicion === "exento") {
      out.aplica = false;
      out.avisos.push("Beneficiario exento o con certificado de exclusión vigente: no corresponde retener. Verificar la vigencia del certificado en ARCA a la fecha de pago y guardar la constancia.");
      return out;
    }
    if (!(base > 0)) { out.aplica = false; out.avisos.push("Cargá el importe neto gravado (sin IVA)."); return out; }

    const pctNoIns = c.noIns === "e" ? (e.tipoSujeto === "ph" ? 28 : 25) : c.noIns;
    const sinTire = c.rural && e.condicion === "insc" && e.tire === false;
    const inscripto = e.condicion === "insc" && !sinTire;
    const conMns = (inscripto || c.mnsAmbos) && !sinTire;
    const usaMns = conMns && e.deduceMns !== false;
    const minimo = c.urbano && e.condicion === "noinsc" ? RG830.retMin.urbanoNoInscripto : RG830.retMin.general;

    if (sinTire) out.avisos.push("Sin código de registración del contrato en el Registro Fiscal de Tierras Rurales Explotadas: se aplica la mayor alícuota del Anexo VIII para el concepto, sin monto no sujeto.");
    if (conMns && e.deduceMns === false) out.avisos.push("No se dedujo el monto no sujeto (ya computado en otro pago del mes o por decisión del usuario).");
    if (c.nota) out.avisos.push(c.nota);

    if (conMns) {
      // método de acumulación mensual
      paso("Importe neto de este pago", base);
      if (ant) paso("Pagos anteriores del mes (mismo beneficiario y concepto)", ant);
      const acum = base + ant;
      if (ant) paso("Total acumulado del mes", acum, "sub");
      const mns = usaMns ? c.mns : 0;
      if (usaMns) paso("Monto no sujeto a retención", -mns);
      const suj = Math.max(0, acum - mns);
      paso("Base sujeta a retención", suj, "sub");
      let retAcum;
      const pct = inscripto ? c.ins : c.noIns;
      if (typeof pct === "number") {
        retAcum = suj * pct / 100;
        paso("Alícuota " + fmtP(pct), retAcum);
        out.alicuota = fmtP(pct);
      } else {
        const tabla = pct === "escala119" ? RG830.escala119 : RG830.escalaGeneral;
        const r = escala(tabla, suj);
        retAcum = r.ret;
        out.alicuota = "Escala" + (pct === "escala119" ? " cód. 119" : " general");
        if (r.tramo) {
          paso("Escala: importe fijo del tramo (más de $ " + r.tramo[0].toLocaleString("es-AR") + ")", r.tramo[2]);
          paso("Escala: " + r.tramo[3] + " % s/ excedente de $ " + r.tramo[4].toLocaleString("es-AR"), (suj - r.tramo[4]) * r.tramo[3] / 100);
        }
      }
      if (ant || retAnt) paso("Retención acumulada del mes", retAcum, "sub");
      if (retAnt) paso("Retenciones ya practicadas en el mes", -retAnt);
      let ret = retAcum - retAnt;
      if (suj <= 0) out.avisos.push("El acumulado del mes no supera el monto no sujeto: no corresponde retener en este pago.");
      if (ret > 0 && ret < minimo) {
        out.avisos.push("La retención calculada ($ " + r2(ret).toLocaleString("es-AR", { minimumFractionDigits: 2 }) + ") es menor al mínimo de $ " + minimo.toLocaleString("es-AR") + ": no se practica. Como se trabaja con el acumulado del mes, se recupera en el próximo pago del mes al mismo beneficiario.");
        ret = 0;
      }
      out.ret = r2(Math.max(0, ret));
    } else {
      const pct = pctNoIns;
      paso("Importe neto de este pago", base);
      const ret0 = base * pct / 100;
      paso("Alícuota " + fmtP(pct) + (c.noIns === "e" ? (e.tipoSujeto === "ph" ? " (persona humana o sucesión indivisa)" : " (resto de sujetos)") : ""), ret0);
      out.alicuota = fmtP(pct);
      let ret = ret0;
      if (ret > 0 && ret < minimo) {
        out.avisos.push("La retención calculada es menor al mínimo de $ " + minimo.toLocaleString("es-AR") + ": no se practica.");
        ret = 0;
      }
      out.ret = r2(ret);
    }
    out.minimo = minimo;
    out.mnsAplicado = usaMns ? c.mns : 0;
    out.tratamiento = sinTire ? "Inscripto sin registro TIRE (mayor alícuota)" : inscripto ? "Inscripto" : "No inscripto";
    return out;
  }

  RG830.calcular = calcular;
  RG830.porId = porId;
  RG830.escala = escala;
  root.RG830 = RG830;
  if (typeof module !== "undefined") module.exports = RG830;
})(typeof window !== "undefined" ? window : globalThis);
