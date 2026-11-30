/* Monotributo — análisis guardados en esta computadora (uno por CUIT) y unión de comprobantes.
   Nunca se borra ni se reemplaza nada: importar comprobantes o análisis siempre SUMA. */
(function (root) {
  "use strict";
  const KEY = "mono.analisis";
  const dig = s => String(s == null ? "" : s).replace(/\D/g, "");
  const r2 = n => Math.round(((+n || 0) + Number.EPSILON) * 100) / 100;
  const ymk = (y, m) => y + "-" + String(m).padStart(2, "0");
  let B = null;

  function cargar() {
    if (B) return B;
    try { B = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { B = null; }
    if (!B || B.v !== 1) B = { v: 1, items: {} };
    return B;
  }
  function grabar() {
    try { localStorage.setItem(KEY, JSON.stringify(B)); }
    catch (e) { throw new Error("No se pudo guardar en esta computadora (¿navegador en modo incógnito o sin espacio?)."); }
  }
  const copia = o => JSON.parse(JSON.stringify(o));

  /* Comprobante guardado: f fecha, t tipo (código o texto), c clase, pv, n número, i importe con signo */
  const compDe = x => ({ f: ymk(x.y, x.m) + "-" + String(x.d).padStart(2, "0"), t: x.cod != null ? x.cod : x.tipo, c: x.clase, pv: x.pv, n: x.nro, i: x.importe });
  const claveG = c => (c.t != null ? String(c.t).replace(/\s+/g, "").toLowerCase() : "") + "|" + (c.pv || 0) + "|" + (c.n != null && !isNaN(c.n) ? c.n : c.f + "|" + c.i);

  /* Recalcula "Según ARCA" de los meses que vienen de comprobantes; los cargados a mano no se tocan */
  function sumarMeses(st, mesesTocados) {
    const porMes = {};
    Object.values(st.comprobantes || {}).forEach(c => { const k = c.f.slice(0, 7); porMes[k] = r2((porMes[k] || 0) + c.i); });
    const res = { mesesNuevos: [], actualizados: [], manualDistinto: [] };
    const todos = new Set(Object.keys(porMes).concat(mesesTocados || []));
    [...todos].sort().forEach(k => {
      const comp = porMes[k] || 0, m = st.meses[k];
      if (!m || m.arca == null || m.arca === "") { st.meses[k] = Object.assign(m || {}, { arca: comp, origen: "comp" }); res.mesesNuevos.push(k); }
      else if (m.origen === "comp") { if (Math.abs(m.arca - comp) > 0.005) { m.arca = comp; res.actualizados.push(k); } }
      else if (Math.abs(m.arca - comp) > 0.5) res.manualDistinto.push({ k, manual: m.arca, comp });
    });
    return res;
  }

  /* Agrega comprobantes leídos a un análisis. Los meses del rango del archivo sin comprobantes quedan en 0 solo si estaban vacíos. */
  function agregarComprobantes(st, lista, desde, hasta) {
    st.comprobantes = st.comprobantes || {};
    let nuevos = 0, yaEstaban = 0;
    lista.forEach(x => { const c = compDe(x), k = claveG(c); if (st.comprobantes[k]) yaEstaban++; else { st.comprobantes[k] = c; nuevos++; } });
    const rango = [];
    if (desde && hasta) {
      let y = Math.floor(desde / 10000), m = Math.floor(desde / 100) % 100;
      const yh = Math.floor(hasta / 10000), mh = Math.floor(hasta / 100) % 100;
      while (y < yh || (y === yh && m <= mh)) { rango.push(ymk(y, m)); m++; if (m > 12) { m = 1; y++; } }
    }
    return Object.assign({ nuevos, yaEstaban }, sumarMeses(st, rango));
  }
  function usarImportado(st, meses) {
    const porMes = {};
    Object.values(st.comprobantes || {}).forEach(c => { const k = c.f.slice(0, 7); porMes[k] = r2((porMes[k] || 0) + c.i); });
    meses.forEach(k => { st.meses[k] = Object.assign(st.meses[k] || {}, { arca: porMes[k] || 0, origen: "comp" }); });
  }

  /* Une un análisis entrante con el local sin pisar nada de lo local */
  function fusionar(loc, ent) {
    const r = { compNuevos: 0, mesesNuevos: 0, mesesConflicto: [] };
    loc.comprobantes = loc.comprobantes || {};
    Object.entries(ent.comprobantes || {}).forEach(([k, c]) => { if (!loc.comprobantes[k]) { loc.comprobantes[k] = c; r.compNuevos++; } });
    loc.meses = loc.meses || {};
    Object.entries(ent.meses || {}).forEach(([k, m]) => {
      const l = loc.meses[k];
      const vacio = x => !x || ((x.arca == null || x.arca === "") && (x.ajuste == null || x.ajuste === ""));
      if (vacio(l)) { if (!vacio(m)) { loc.meses[k] = copia(m); r.mesesNuevos++; } return; }
      if (l.ajuste == null && m.ajuste != null) l.ajuste = m.ajuste;
      if ((m.arca != null && Math.abs((+l.arca || 0) - (+m.arca || 0)) > 0.5 && l.origen !== "comp") || (m.ajuste != null && l.ajuste != null && Math.abs(l.ajuste - m.ajuste) > 0.5)) r.mesesConflicto.push(k);
    });
    const s = sumarMeses(loc, []);
    r.mesesActualizados = s.actualizados.length;
    ["contrib", "params", "cruces"].forEach(g => {
      loc[g] = loc[g] || {};
      Object.entries(ent[g] || {}).forEach(([k, v]) => { if ((loc[g][k] == null || loc[g][k] === "") && v != null && v !== "") loc[g][k] = v; });
    });
    if (!loc.comparar && ent.comparar) loc.comparar = ent.comparar;
    return r;
  }

  const API = {
    claveG, agregarComprobantes, usarImportado, fusionar,
    lista: () => Object.values(cargar().items).sort((a, b) => ((a.contrib || {}).nombre || "").localeCompare((b.contrib || {}).nombre || "", "es")),
    obtener: cuit => { const x = cargar().items[dig(cuit)]; return x ? copia(x) : null; },
    existe: cuit => !!cargar().items[dig(cuit)],
    guardar(st) {
      const c = dig(st.contrib && st.contrib.cuit);
      if (c.length !== 11) throw new Error("Para guardar hace falta el CUIT del contribuyente.");
      const b = cargar(); b.items[c] = Object.assign(copia(st), { guardado: new Date().toISOString() }); grabar();
      return b.items[c].guardado;
    },
    borrar(cuit) { const b = cargar(); delete b.items[dig(cuit)]; grabar(); },
    exportar: () => JSON.stringify({ v: 1, app: "monotributo", exportado: new Date().toISOString(), analisis: Object.values(cargar().items) }),
    importar(obj) {
      if (!obj || obj.app !== "monotributo" || obj.v !== 1) throw new Error("El archivo no es una exportación de análisis de Monotributo de esta web.");
      const b = cargar(), r = { nuevos: 0, sumados: 0, compNuevos: 0, conflictos: 0, sinCuit: 0 };
      (obj.analisis || []).forEach(a => {
        const c = dig(a.contrib && a.contrib.cuit); if (c.length !== 11) { r.sinCuit++; return; }
        if (!b.items[c]) { b.items[c] = copia(a); r.nuevos++; return; }
        const f = fusionar(b.items[c], a);
        if (f.compNuevos || f.mesesNuevos) r.sumados++;
        r.compNuevos += f.compNuevos; r.conflictos += f.mesesConflicto.length;
      });
      grabar(); return r;
    }
  };
  root.MonoBase = API;
})(window);
