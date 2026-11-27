# Estudio Cisneros · Herramientas del estudio

Web del Estudio Cisneros (aparte del Tablero de Mercados). Primera sección: **cálculo de retenciones de Ganancias según la RG (AFIP) 830**, con exportación a PDF y a Excel.

**Dirección (una vez publicada):** https://cisnerosale-maker.github.io/estudio-cisneros/

## Pestañas

| Página | Qué hace |
|---|---|
| `index.html` · Retenciones RG 830 | Calculadora: concepto, condición del beneficiario, neto, total, fecha, número de factura, monto no sujeto sí/no, pagos y retenciones anteriores del mes. Da el detalle paso a paso y exporta la constancia en PDF y el cálculo en Excel. |
| `tabla-rg830.html` · Tabla RG 830 | Anexo VIII completo (alícuotas, montos no sujetos), las dos escalas y las reglas generales, para consultar. |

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
| `assets/exportar.js` | Arma el PDF y el Excel | Solo para cambiar el diseño de la constancia |
| `assets/estudio.css` | Colores y estilos del estudio (tomados del logo) | Para cambios de diseño |
| `assets/logo.jpg` | Logo | Si cambia el logo |

## Valores cargados

Anexo VIII vigente: régimen general para pagos desde el 01/08/2019 (RG 4525) y escala del código 119 desde el 01/10/2023 (RG 5423). Verificado el 27/11/2026.

## Privacidad

La página no guarda nada: todo se calcula en el navegador y los datos desaparecen al cerrar o limpiar. Solo quedan en los PDF y Excel que se descarguen.
