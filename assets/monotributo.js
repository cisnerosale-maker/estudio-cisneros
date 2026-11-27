/* Monotributo — motor de cálculo (categoría, cuota, períodos de recategorización, márgenes y cruces).
   Los valores salen de assets/monotributo-datos.js, que se actualiza solo (ver .github/workflows). */
(function (root) {
  "use strict";
  const D = () => root.MONO_DATOS;
  const CATS = () => D().escala.categorias;
  const idx = c => CATS().findIndex(x => x.cat === c);
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

  // Meses como número entero: año*12 + (mes-1)
  const ym = (y, m) => y * 12 + (m - 1);
  const ymKey = n => { const y = Math.floor(n / 12), m = n % 12 + 1; return y + "-" + String(m).padStart(2, "0"); };
  const ymParse = s => { const m = String(s || "").match(/^(\d{4})-(\d{1,2})/); return m ? ym(+m[1], +m[2]) : null; };
  const ymLabel = n => MESES[n % 12] + "-" + String(Math.floor(n / 12)).slice(2);
  const ymLargo = n => String(n % 12 + 1).padStart(2, "0") + "/" + Math.floor(n / 12);

  const SITUACIONES = [
    { id: "general", nombre: "General (paga impuesto, jubilación y obra social)", imp: true, sipa: true, os: true },
    { id: "otroRegimen", nombre: "Aporta a otro régimen previsional (caja profesional, relación de dependencia)", imp: true, sipa: false, os: false },
    { id: "locInm2", nombre: "Solo alquila inmuebles (hasta 2 inmuebles)", imp: false, sipa: false, os: false },
    { id: "locOtros", nombre: "Solo alquila inmuebles (más de 2) o bienes muebles", imp: true, sipa: false, os: false },
    { id: "jubilado", nombre: "Jubilado (Ley 24.241 o posteriores)", imp: true, sipa: true, os: false },
    { id: "jubiladoAnt", nombre: "Jubilado por leyes anteriores (hasta 06/1994)", imp: true, sipa: false, os: false },
    { id: "menor", nombre: "Menor de 18 años", imp: true, sipa: false, os: false },
    { id: "sucesion", nombre: "Sucesión indivisa continuadora", imp: true, sipa: false, os: false }
  ];
  const NOTAS_SIT = {
    otroRegimen: "Exceptuado de aportes al SIPA y a la obra social por estar obligado en otro régimen previsional.",
    locInm2: "Locador exclusivo de hasta 2 inmuebles: no ingresa impuesto integrado ni aportes (SIPA y obra social).",
    locOtros: "Adherido por locación de bienes: exceptuado de aportes al SIPA y a la obra social.",
    jubilado: "Jubilado: exceptuado del aporte a la obra social.",
    jubiladoAnt: "Jubilado por leyes anteriores a 07/1994: exceptuado de SIPA y obra social.",
    menor: "Menor de 18 años: exceptuado de SIPA y obra social.",
    sucesion: "Sucesión indivisa continuadora: exceptuada de SIPA y obra social."
  };

  /* Categoría según cada parámetro: la que corresponde es la más alta. */
  function categoriaPorParametros(p) {
    const cats = CATS(), K = cats.length - 1;
    const res = { porParam: [], excluido: false, motivos: [], idx: 0 };
    const eval1 = (clave, nombre, valor, campo, unidad) => {
      valor = +valor || 0;
      if (valor <= 0) return;
      let i = cats.findIndex(c => valor <= c[campo]);
      const supera = i < 0;
      if (supera) { res.excluido = true; res.motivos.push(nombre + " supera el máximo de la categoría " + cats[K].cat); i = K; }
      res.porParam.push({ clave, nombre, valor, cat: supera ? "Excluido" : cats[i].cat, idx: supera ? K + 1 : i, unidad });
      res.idx = Math.max(res.idx, i);
    };
    eval1("ingresos", "Ingresos brutos (12 meses)", p.ingresos, "ingresos", "$");
    if (!p.superficieNoAplica) eval1("superficie", "Superficie afectada", p.superficie, "superficie", "m²");
    eval1("energia", "Energía eléctrica (12 meses)", p.energia, "energia", "kWh");
    eval1("alquileres", "Alquileres devengados (12 meses)", p.alquileres, "alquileres", "$");
    if (p.actividad === "venta" && (+p.precioUnitario || 0) > cats[K].precioUnitario) {
      res.excluido = true; res.motivos.push("Precio unitario de venta mayor al máximo permitido");
      res.porParam.push({ clave: "precioUnitario", nombre: "Precio unitario máximo de venta", valor: +p.precioUnitario, cat: "Excluido", idx: K + 1, unidad: "$" });
    }
    res.cat = cats[res.idx].cat;
    const maxIdx = Math.max(-1, ...res.porParam.filter(x => x.idx <= K).map(x => x.idx));
    res.determinante = res.porParam.filter(x => x.idx === maxIdx).map(x => x.nombre);
    return res;
  }

  function cuota(cat, o) {
    const c = CATS()[idx(cat)];
    const s = SITUACIONES.find(x => x.id === o.situacion) || SITUACIONES[0];
    const imp = s.imp ? (o.actividad === "venta" ? c.impVenta : c.impServicios) : 0;
    const sipa = s.sipa ? c.sipa : 0;
    const os = s.os ? c.obraSocial : 0;
    const adh = s.os ? Math.max(0, Math.floor(+o.adherentes || 0)) : 0;
    const osAdh = adh * c.obraSocial;
    const nacional = r2(imp + sipa + os + osAdh);
    const iibb = o.pagaIIBB === false ? 0 : (D().cordoba.montos[cat] || 0);
    return { cat, imp, sipa, os, adherentes: adh, osAdh, nacional, iibb, conIIBB: r2(nacional + iibb), nota: NOTAS_SIT[s.id] || "" };
  }

  /* Recategorizaciones: febrero mira enero–diciembre del año anterior; agosto mira julio–junio. Vencen el día 5. */
  function recat(y, mes) {
    const feb = mes === 2;
    return {
      id: y + "-" + (feb ? "02" : "08"), nombre: (feb ? "Febrero " : "Agosto ") + y, corto: (feb ? "feb-" : "ago-") + String(y).slice(2),
      vence: new Date(y, mes - 1, 5), desde: feb ? ym(y - 1, 1) : ym(y - 1, 7), hasta: feb ? ym(y - 1, 12) : ym(y, 6)
    };
  }
  const recatPorId = id => { const m = String(id).match(/^(\d{4})-(02|08)$/); return m ? recat(+m[1], +m[2]) : null; };
  function recatProxima(hoy) {
    hoy = hoy || new Date();
    const y = hoy.getFullYear(), d0 = new Date(y, hoy.getMonth(), hoy.getDate());
    for (const r of [recat(y, 2), recat(y, 8), recat(y + 1, 2)]) if (r.vence >= d0) return r;
  }
  const recatAnterior = r => { const y = +r.id.slice(0, 4); return r.id.endsWith("02") ? recat(y - 1, 8) : recat(y, 2); };
  const recatSiguiente = r => { const y = +r.id.slice(0, 4); return r.id.endsWith("02") ? recat(y, 8) : recat(y + 1, 2); };
  function recatOpciones(hoy) {
    const p = recatProxima(hoy); const out = [];
    let r = recatAnterior(recatAnterior(p));
    for (let i = 0; i < 5; i++) { out.push(r); r = recatSiguiente(r); }
    return out;
  }

  const totalMes = m => (m ? (+m.arca || 0) + (+m.ajuste || 0) : 0);

  /* Suma de una ventana con anualización si la actividad empezó adentro de la ventana. */
  function ventana(meses, desde, hasta, inicio) {
    let total = 0, cargados = 0;
    for (let i = desde; i <= hasta; i++) { const t = totalMes(meses[ymKey(i)]); total += t; if (meses[ymKey(i)] && (meses[ymKey(i)].arca != null || meses[ymKey(i)].ajuste != null)) cargados++; }
    const out = { desde, hasta, total: r2(total), base: r2(total), anualizado: false, menos6: false, mesesActividad: 12 };
    if (inicio != null && inicio > desde && inicio <= hasta) {
      const n = hasta - inicio + 1;
      out.mesesActividad = n;
      if (n < 6) out.menos6 = true;
      else { out.anualizado = true; out.base = r2(total / n * 12); }
    } else if (inicio != null && inicio > hasta) { out.sinActividad = true; }
    return out;
  }

  function catPorIngresos(v) {
    const cats = CATS(); const i = cats.findIndex(c => v <= c.ingresos);
    return i < 0 ? { cat: "Excluido", idx: cats.length } : { cat: cats[i].cat, idx: i };
  }

  /* Análisis completo para la pestaña de control. */
  function analizar(st, hoy) {
    hoy = hoy || new Date();
    const cats = CATS(), K = cats[cats.length - 1];
    const prox = recatPorId(st.recatId) || recatProxima(hoy);
    const ant = recatAnterior(prox);
    const grilla = []; for (let i = ant.desde; i <= prox.hasta; i++) grilla.push(i);
    const meses = st.meses || {};
    const inicio = ymParse(st.contrib && st.contrib.inicio);
    const hoyYm = ym(hoy.getFullYear(), hoy.getMonth() + 1);
    let ultimo = null;
    grilla.forEach(i => { const m = meses[ymKey(i)]; if (m && (+m.arca || +m.ajuste)) ultimo = i; });

    const filas = grilla.map(i => ({
      ym: i, key: ymKey(i), label: ymLabel(i), largo: ymLargo(i),
      arca: meses[ymKey(i)] ? meses[ymKey(i)].arca : null, ajuste: meses[ymKey(i)] ? meses[ymKey(i)].ajuste : null,
      total: r2(totalMes(meses[ymKey(i)])), enAnt: i >= ant.desde && i <= ant.hasta, enProx: i >= prox.desde && i <= prox.hasta,
      proyectado: i >= hoyYm, preInicio: inicio != null && i < inicio
    }));

    const vAnt = ventana(meses, ant.desde, ant.hasta, inicio);
    const vProx = ventana(meses, prox.desde, prox.hasta, inicio);
    vAnt.cat = catPorIngresos(vAnt.base); vProx.cat = catPorIngresos(vProx.base);

    // 12 meses móviles al último mes cargado (exclusión) y serie para el gráfico
    const finMov = ultimo != null ? ultimo : prox.hasta;
    const vMov = ventana(meses, finMov - 11, finMov, inicio);
    vMov.cat = catPorIngresos(vMov.base);
    const movil = grilla.map(i => i - 11 >= ant.desde ? r2(ventana(meses, i - 11, i, null).total) : null);

    // Margen contra la categoría elegida (próxima recategorización)
    const catSel = st.contrib && st.contrib.catActual ? st.contrib.catActual : vProx.cat.cat;
    const iSel = Math.max(0, idx(catSel));
    const margen = r2(cats[iSel].ingresos - vProx.base);
    const restantes = ultimo != null && ultimo >= prox.desde ? Math.max(0, prox.hasta - ultimo) : (ultimo == null ? 12 : 0);
    const porMes = restantes > 0 && margen > 0 ? r2(margen / restantes) : 0;

    // Proyección: promedio de los últimos 3 meses cargados de la ventana × meses que faltan
    let proy = null;
    if (ultimo != null && restantes > 0 && ultimo >= prox.desde) {
      const ult3 = []; for (let i = ultimo; i >= prox.desde && ult3.length < 3; i--) ult3.push(totalMes(meses[ymKey(i)]));
      const prom = ult3.reduce((a, b) => a + b, 0) / ult3.length;
      const total = vProx.total + prom * restantes;
      const base = vProx.anualizado ? total / vProx.mesesActividad * 12 : total;
      proy = { promedio: r2(prom), meses: restantes, total: r2(total), base: r2(base), cat: catPorIngresos(base) };
      let acum = vProx.base; proy.mesTope = null; proy.yaExcedido = vProx.base > cats[iSel].ingresos;
      if (!proy.yaExcedido)
      for (let k = 1; k <= restantes; k++) { acum += prom * (vProx.anualizado ? 12 / vProx.mesesActividad : 1); if (acum > cats[iSel].ingresos) { proy.mesTope = ultimo + k; break; } }
    }

    const escalera = cats.map((c, i) => {
      const q = cuota(c.cat, st.contrib || {});
      return { cat: c.cat, tope: c.ingresos, margen: r2(c.ingresos - vProx.base), nacional: q.nacional, conIIBB: q.conIIBB, superada: vProx.base > c.ingresos, corresponde: c.cat === vProx.cat.cat, elegida: i === iSel };
    });

    // Cruces de exclusión
    const cr = st.cruces || {}, venta = st.contrib && st.contrib.actividad === "venta";
    const cruces = [];
    cruces.push(vMov.base > K.ingresos
      ? { nivel: "rojo", texto: "Ingresos de los últimos 12 meses (" + ymLargo(finMov - 11) + " a " + ymLargo(finMov) + ") superan el tope de la categoría " + K.cat + ": causal de exclusión." }
      : { nivel: vMov.base > K.ingresos * 0.9 ? "amarillo" : "verde", texto: "Ingresos de los últimos 12 meses: " + Math.round(vMov.base / K.ingresos * 100) + " % del tope de la categoría " + K.cat + "." });
    const pr = categoriaPorParametros(Object.assign({ ingresos: 0, actividad: st.contrib && st.contrib.actividad }, st.params || {}));
    pr.motivos.forEach(m => cruces.push({ nivel: "rojo", texto: m + ": causal de exclusión." }));
    const limG = K.ingresos * (venta ? 0.8 : 0.4), g = +cr.gastos || 0;
    if (g > 0) {
      const pasa = venta ? g >= limG : g > limG;
      cruces.push({ nivel: pasa ? "rojo" : g > limG * 0.8 ? "amarillo" : "verde", texto: "Compras y gastos de la actividad: " + Math.round(g / limG * 100) + " % del límite (" + (venta ? "80" : "40") + " % del tope de la categoría " + K.cat + ")." + (pasa ? " Causal de exclusión." : "") });
    } else cruces.push({ nivel: "gris", texto: "Compras y gastos de la actividad: sin dato. Límite: " + (venta ? "80" : "40") + " % del tope de la categoría " + K.cat + "." });
    const a = +cr.acreditaciones || 0;
    if (a > 0) {
      if (a > K.ingresos) cruces.push({ nivel: "rojo", texto: "Acreditaciones bancarias mayores al tope de la categoría " + K.cat + ": ARCA las puede considerar incompatibles." });
      else if (a > vMov.total * 1.1) cruces.push({ nivel: "amarillo", texto: "Acreditaciones bancarias " + Math.round((a / Math.max(1, vMov.total) - 1) * 100) + " % por encima de lo facturado en 12 meses: conviene tener justificada la diferencia." });
      else cruces.push({ nivel: "verde", texto: "Acreditaciones bancarias en línea con lo facturado." });
    } else cruces.push({ nivel: "gris", texto: "Acreditaciones bancarias: sin dato." });
    if (cr.importaciones) cruces.push({ nivel: "rojo", texto: "Importaciones de bienes o servicios para su posterior venta: causal de exclusión." });
    if (cr.masDeTres) cruces.push({ nivel: "rojo", texto: "Más de 3 actividades simultáneas o unidades de explotación: causal de exclusión." });

    return { prox, ant, grilla, filas, ultimo, vAnt, vProx, vMov, finMov, movil, catSel, iSel, margen, restantes, porMes, proy, escalera, cruces, inicio };
  }

  root.MONO = { CATS, idx, r2, SITUACIONES, categoriaPorParametros, cuota, recat, recatPorId, recatProxima, recatAnterior, recatOpciones,
    analizar, ventana, catPorIngresos, ym, ymKey, ymParse, ymLabel, ymLargo, totalMes };
  if (typeof module !== "undefined") module.exports = root.MONO;
})(typeof window !== "undefined" ? window : globalThis);
