/* RG 830 — base local de agentes de retención, proveedores e historial de retenciones.
   Todo queda guardado en esta computadora (localStorage). Exportar e importar SUMAN datos: el control es el CUIT
   (agentes y proveedores) y el identificador de cada retención (historial); nunca se reemplaza la base entera. */
(function (root) {
  "use strict";
  const KEY = "rg830.base";
  const dig = s => String(s == null ? "" : s).replace(/\D/g, "");
  const ahora = () => new Date().toISOString();
  const CAMPOS_AG = ["nombre", "domicilio", "localidad", "provincia", "cp"];
  const CAMPOS_PR = ["nombre", "domicilio", "localidad", "provincia", "cp", "condicion", "tipoSujeto", "revisar"];
  let B = null;

  function vacia() { return { v: 1, agentes: {}, proveedores: {}, historial: {} }; }
  function cargar() {
    if (B) return B;
    try { B = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { B = null; }
    if (!B || B.v !== 1) B = vacia();
    B.agentes = B.agentes || {}; B.proveedores = B.proveedores || {}; B.historial = B.historial || {};
    return B;
  }
  function guardar() {
    try { localStorage.setItem(KEY, JSON.stringify(B)); return true; }
    catch (e) { throw new Error("No se pudo guardar en esta computadora (¿el navegador está en modo incógnito o sin espacio?)."); }
  }

  /* Une un registro entrante con el local: completa lo vacío y, si el entrante es más nuevo, pisa lo distinto. */
  function fusionarFicha(local, ent, campos) {
    let cambio = false;
    const masNuevo = (ent.actualizado || "") > (local.actualizado || "");
    campos.forEach(k => {
      const v = ent[k];
      if (v == null || v === "") return;
      if (local[k] == null || local[k] === "" || (masNuevo && local[k] !== v)) { if (local[k] !== v) { local[k] = v; cambio = true; } }
    });
    if (ent.conceptos) {
      local.conceptos = local.conceptos || {};
      Object.entries(ent.conceptos).forEach(([ag, cod]) => { if (!local.conceptos[ag] || (masNuevo && local.conceptos[ag] !== cod)) { if (local.conceptos[ag] !== cod) { local.conceptos[ag] = cod; cambio = true; } } });
    }
    if (masNuevo) local.actualizado = ent.actualizado;
    return cambio;
  }

  const nroN = n => String(n || "").replace(/\D/g, "").replace(/^0+/, "");
  // misma retención = mismo agente, proveedor, fecha de pago y comprobante que la origina
  const clave = h => [dig(h.agente), dig(h.proveedor), h.fechaPago || "", nroN(h.comprobante)].join("|");
  const idRet = h => h.id || ["r", dig(h.agente), dig(h.proveedor), h.fechaPago || "", h.comprobante || "", Math.round((+h.retencion || 0) * 100)].join("-");

  const API = {
    cargar,
    agentes: () => Object.values(cargar().agentes).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es")),
    proveedores: () => Object.values(cargar().proveedores).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es")),
    historial: () => Object.values(cargar().historial).sort((a, b) => (b.fechaPago || "").localeCompare(a.fechaPago || "") || (b.registrado || "").localeCompare(a.registrado || "")),
    agente: cuit => cargar().agentes[dig(cuit)] || null,
    proveedor: cuit => cargar().proveedores[dig(cuit)] || null,
    vacia: () => { const b = cargar(); return !Object.keys(b.agentes).length && !Object.keys(b.proveedores).length && !Object.keys(b.historial).length; },
    cuenta: () => { const b = cargar(); return { agentes: Object.keys(b.agentes).length, proveedores: Object.keys(b.proveedores).length, historial: Object.keys(b.historial).length }; },

    guardarAgente(a) {
      const b = cargar(), c = dig(a.cuit); if (c.length !== 11) throw new Error("CUIT del agente incompleto.");
      const prev = b.agentes[c] || {};
      b.agentes[c] = Object.assign({}, prev, a, { cuit: c, actualizado: ahora() });
      guardar(); return b.agentes[c];
    },
    guardarProveedor(p, agenteCuit, concepto) {
      const b = cargar(), c = dig(p.cuit); if (c.length !== 11) throw new Error("CUIT del proveedor incompleto.");
      const prev = b.proveedores[c] || {};
      const n = Object.assign({}, prev, p, { cuit: c, actualizado: ahora() });
      n.conceptos = Object.assign({}, prev.conceptos || {});
      if (agenteCuit && concepto) n.conceptos[dig(agenteCuit)] = concepto;
      if (!p.revisar) delete n.revisar;
      b.proveedores[c] = n; guardar(); return n;
    },
    borrarProveedor(cuit) { const b = cargar(); delete b.proveedores[dig(cuit)]; guardar(); },
    borrarAgente(cuit) { const b = cargar(); delete b.agentes[dig(cuit)]; guardar(); },

    registrar(h) {
      const b = cargar();
      const r = Object.assign({}, h, { agente: dig(h.agente), proveedor: dig(h.proveedor), registrado: ahora() });
      const k = clave(r);
      const previo = Object.values(b.historial).find(x => clave(x) === k);
      r.id = previo ? previo.id : idRet(r);
      const ya = !!previo;
      if (previo) { delete r.origen; r.origenAnterior = previo.origen; }
      b.historial[r.id] = Object.assign(b.historial[r.id] || {}, r);
      guardar(); return { id: r.id, yaEstaba: ya };
    },
    borrarRetencion(id) { const b = cargar(); delete b.historial[id]; guardar(); },

    /* Pagos ya registrados en el mes calendario de la fecha de pago, al mismo proveedor por el mismo concepto y agente */
    acumulado(agente, proveedor, concepto, fechaPago, excluir) {
      const out = { neto: 0, ret: 0, n: 0, sinNeto: 0, items: [] };
      const ag = dig(agente), pr = dig(proveedor), mes = String(fechaPago || "").slice(0, 7);
      if (!ag || !pr || !concepto || mes.length !== 7) return out;
      Object.values(cargar().historial).forEach(h => {
        if ((excluir && excluir(h)) || h.agente !== ag || h.proveedor !== pr || h.concepto !== concepto || String(h.fechaPago || "").slice(0, 7) !== mes) return;
        if (h.fechaPago > fechaPago) return; // solo pagos anteriores o del mismo día
        out.n++; out.items.push(h);
        out.ret += +h.retencion || 0;
        if (h.neto == null || h.neto === "") out.sinNeto++; else out.neto += +h.neto;
      });
      out.neto = Math.round(out.neto * 100) / 100; out.ret = Math.round(out.ret * 100) / 100;
      return out;
    },

    exportar() {
      const b = cargar();
      return JSON.stringify({ v: 1, app: "rg830", exportado: ahora(), agentes: Object.values(b.agentes), proveedores: Object.values(b.proveedores), historial: Object.values(b.historial) }, null, 1);
    },
    importar(obj) {
      if (!obj || obj.app !== "rg830" || obj.v !== 1) throw new Error("El archivo no es una base de retenciones de esta web.");
      const b = cargar(), r = { agNuevos: 0, agAct: 0, prNuevos: 0, prAct: 0, histNuevos: 0, histIgual: 0, invalidos: 0 };
      (obj.agentes || []).forEach(a => {
        const c = dig(a.cuit); if (c.length !== 11) { r.invalidos++; return; }
        if (!b.agentes[c]) { b.agentes[c] = Object.assign({}, a, { cuit: c }); r.agNuevos++; }
        else if (fusionarFicha(b.agentes[c], a, CAMPOS_AG)) r.agAct++;
      });
      (obj.proveedores || []).forEach(p => {
        const c = dig(p.cuit); if (c.length !== 11) { r.invalidos++; return; }
        if (!b.proveedores[c]) { b.proveedores[c] = Object.assign({}, p, { cuit: c }); r.prNuevos++; }
        else if (fusionarFicha(b.proveedores[c], p, CAMPOS_PR)) r.prAct++;
      });
      const claves = new Set(Object.values(b.historial).map(x => clave(x) + "|" + Math.round((+x.retencion || 0) * 100)));
      (obj.historial || []).forEach(h => {
        const id = idRet(h), k = clave(h) + "|" + Math.round((+h.retencion || 0) * 100);
        if (b.historial[id] || claves.has(k)) { r.histIgual++; return; }
        claves.add(k);
        b.historial[id] = Object.assign({}, h, { id, agente: dig(h.agente), proveedor: dig(h.proveedor) }); r.histNuevos++;
      });
      guardar(); return r;
    }
  };
  root.BaseRet = API;
})(window);
