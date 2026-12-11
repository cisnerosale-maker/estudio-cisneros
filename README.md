# Estudio Cisneros · Herramientas del estudio

Web del Estudio Cisneros (aparte del Tablero de Mercados). Primera sección: **cálculo de retenciones de Ganancias según la RG (AFIP) 830**, con exportación a PDF y a Excel.

**Dirección (una vez publicada):** https://cisnerosale-maker.github.io/estudio-cisneros/

## Pestañas

| Página | Qué hace |
|---|---|
| `index.html` · Retenciones RG 830 | **Leer facturas** (PDF, JPG o PNG, una o varias, o captura pegada con Ctrl+V): toma del QR de ARCA y del texto del comprobante el agente (receptor), el proveedor (emisor), tipo, número, fecha, neto y total; con varias, manda la de mayor importe. Calculadora: concepto, condición del beneficiario, neto, total, fecha, número de factura, monto no sujeto sí/no, pagos y retenciones anteriores del mes. Da el detalle paso a paso y exporta la constancia en PDF y el cálculo en Excel. |
| `tabla-rg830.html` · Tabla RG 830 | Anexo VIII completo (alícuotas, montos no sujetos), las dos escalas y las reglas generales, para consultar. |
| `monotributo.html` · Monotributo | Control y margen (18 meses, recategorización anterior y próxima, exclusión en 12 meses móviles, escalera de categorías, gráfico y cruces), calculadora de categoría por parámetros con la cuota desglosada (nacional y con IIBB Córdoba), tabla de categorías e importación de Mis Comprobantes y de reportes anteriores. Exporta papel de trabajo en PDF y Excel. |

## Cómo calcula

- **Inscriptos:** suma los pagos del mes al mismo beneficiario por el mismo concepto, resta una vez el monto no sujeto, aplica la alícuota o la escala y descuenta lo ya retenido en el mes (art. 26).
- **No inscriptos:** alícuota sobre cada pago, sin monto no sujeto (salvo códigos 112 y 113). 28 % personas humanas y sucesiones indivisas; 25 % el resto.
- **Retención mínima:** $ 240 ($ 1.020 en alquileres urbanos a no inscriptos).
- **Arrendamientos rurales:** sin código de registración en el Registro Fiscal de Tierras Rurales Explotadas, mayor alícuota sin monto no sujeto (RG 4096).
- **Monotributistas y exentos/excluidos:** no corresponde retener.

## Archivos

| Archivo | Para qué sirve | ¿Se edita? |
|---|---|---|
| `assets/rg830.js` | **Tabla de valores** (conceptos, alícuotas, montos, escalas) y la fórmula de cálculo | Sí, cuando ARCA actualice montos: se cambian acá y se actualizan la calculadora y la tabla a la vez |
| `assets/leer-facturas.js` · `assets/vendor/` | Lector de facturas: QR de ARCA (jsQR), texto del PDF (pdf.js) y lectura óptica para imágenes (Tesseract, se carga de internet solo cuando hace falta) | No |
| `assets/exportar.js` | Arma el PDF y el Excel | Solo para cambiar el diseño de la constancia |
| `assets/estudio.css` | Colores y estilos del estudio (tomados del logo) | Para cambios de diseño |
| `assets/logo.jpg` | Logo | Si cambia el logo |
| `assets/monotributo-datos.js` | Escala del Monotributo (ARCA) e IIBB Córdoba | Se actualiza solo (ver abajo) |
| `assets/monotributo.js` · `assets/mono-io.js` | Cálculo del Monotributo; importación y exportación | No |
| `scripts/actualizar_monotributo.py` · `.github/workflows/` | Lectura semanal de la escala en ARCA | No |

## Valores cargados

Anexo VIII vigente: régimen general para pagos desde el 01/08/2019 (RG 4525) y escala del código 119 desde el 01/10/2023 (RG 5423). Verificado el 27/11/2026.

## Actualización automática

- **Escala nacional del Monotributo:** GitHub Actions la lee de ARCA todos los lunes. Si cambió, actualiza `assets/monotributo-datos.js` y guarda la anterior. Si la página de ARCA cambia de formato o algún control no cierra, no toca nada y la ejecución queda en rojo.
- **IIBB Córdoba y RG 830:** los revisa una tarea programada de Claude los días 1 y 15 de cada mes; si hay normas nuevas, actualiza los valores, los sube y avisa.

## Privacidad

Las facturas que se leen se procesan en el navegador: no se suben a ningún lado. La página no guarda nada: todo se calcula en el navegador y los datos desaparecen al cerrar o limpiar. Solo quedan en los PDF y Excel que se descarguen.
