#!/usr/bin/env python3
"""Lee la escala vigente del Monotributo en la web de ARCA y actualiza assets/monotributo-datos.js.

Lo corre GitHub Actions una vez por semana (.github/workflows/actualizar-monotributo.yml).
Si la página cambia de formato o algún control no cierra, termina con error y NO toca el archivo.
"""
import datetime as dt
import html
import json
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

URLS = ["https://www.arca.gob.ar/monotributo/categorias.asp", "https://www.afip.gob.ar/monotributo/categorias.asp"]
DATOS = Path(__file__).resolve().parent.parent / "assets" / "monotributo-datos.js"
LETRAS = list("ABCDEFGHIJK")


class Tabla(HTMLParser):
    def __init__(self):
        super().__init__()
        self.filas, self.fila, self.celda, self.en_celda = [], None, [], False

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.fila = []
        elif tag in ("td", "th") and self.fila is not None:
            self.en_celda, self.celda = True, []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.fila is not None and self.en_celda:
            self.fila.append(" ".join("".join(self.celda).split()))
            self.en_celda = False
        elif tag == "tr" and self.fila is not None:
            self.filas.append(self.fila)
            self.fila = None

    def handle_data(self, data):
        if self.en_celda:
            self.celda.append(data)


def bajar():
    ultimo = None
    for url in URLS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Estudio Cisneros; actualizacion semanal)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                crudo = r.read()
            for enc in ("utf-8", "latin-1"):
                try:
                    return url, crudo.decode(enc)
                except UnicodeDecodeError:
                    continue
        except Exception as e:  # probar la otra dirección
            ultimo = e
    raise SystemExit(f"No se pudo bajar la página de ARCA: {ultimo}")


def pesos(s):
    s = s.replace("$", "").replace(" ", "").replace("\xa0", "")
    s = s.replace(".", "").replace(",", ".")
    return float(s)


def entero(s):
    m = re.search(r"([\d.]+)", s)
    if not m:
        raise ValueError(s)
    return int(m.group(1).replace(".", ""))


def leer(texto):
    p = Tabla()
    p.feed(texto)
    filas = [f for f in p.filas if f and f[0].strip() in LETRAS and len(f) >= 12]
    if [f[0].strip() for f in filas[:11]] != LETRAS:
        raise SystemExit(f"No se encontraron las 11 categorías A–K (se encontraron {len(filas)} filas).")
    cats = []
    for f in filas[:11]:
        c = {
            "cat": f[0].strip(), "ingresos": pesos(f[1]), "superficie": entero(f[2]), "energia": entero(f[3]),
            "alquileres": pesos(f[4]), "precioUnitario": pesos(f[5]), "impServicios": pesos(f[6]), "impVenta": pesos(f[7]),
            "sipa": pesos(f[8]), "obraSocial": pesos(f[9]),
        }
        tot_s, tot_v = pesos(f[10]), pesos(f[11])
        # Control de columnas: los totales de ARCA tienen que cerrar con la suma de los componentes
        if abs(c["impServicios"] + c["sipa"] + c["obraSocial"] - tot_s) > 0.05 or abs(c["impVenta"] + c["sipa"] + c["obraSocial"] - tot_v) > 0.05:
            raise SystemExit(f"Los totales de la categoría {c['cat']} no cierran: la tabla cambió de formato.")
        cats.append(c)
    if any(cats[i]["ingresos"] >= cats[i + 1]["ingresos"] for i in range(10)):
        raise SystemExit("Los topes de ingresos no son crecientes: la tabla cambió de formato.")
    plano = html.unescape(re.sub(r"<[^>]+>", " ", texto))
    m = re.search(r"desde el (\d{1,2})/(\d{1,2})/(\d{4})", plano)
    if not m:
        raise SystemExit("No se encontró la fecha de vigencia en la página.")
    vig = f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    return vig, cats


def escribir(datos):
    def cat_line(c):
        return "      " + json.dumps(c, ensure_ascii=False)
    e = datos["escala"]
    partes = [
        "window.MONO_DATOS = {",
        '  "escala": {',
        f'    "vigenciaDesde": {json.dumps(e["vigenciaDesde"])},',
        f'    "fuente": {json.dumps(e["fuente"])},',
        f'    "verificado": {json.dumps(e["verificado"])},',
        '    "categorias": [',
        ",\n".join(cat_line(c) for c in e["categorias"]),
        "    ]",
        "  },",
        f'  "escalaAnterior": {json.dumps(datos.get("escalaAnterior"), ensure_ascii=False)},',
        f'  "cordoba": {json.dumps(datos["cordoba"], ensure_ascii=False, indent=2).replace(chr(10), chr(10) + "  ")}',
        "};",
        "",
    ]
    DATOS.write_text("\n".join(partes), encoding="utf-8")


def main():
    url, texto = bajar()
    vig, cats = leer(texto)
    actual_txt = DATOS.read_text(encoding="utf-8")
    datos = json.loads(actual_txt[actual_txt.index("{"): actual_txt.rindex("}") + 1])
    esc = datos["escala"]
    previo = {c["cat"]: c for c in esc["categorias"]}
    # Control de saltos raros: un tope no puede bajar ni más que duplicarse de una vez
    for c in cats:
        r = c["ingresos"] / previo[c["cat"]]["ingresos"]
        if r < 0.95 or r > 2.0:
            raise SystemExit(f"El tope de la categoría {c['cat']} cambió de forma rara ({r:.2f}x). No se actualiza; revisar a mano.")
    hoy = dt.date.today().isoformat()
    cambio = vig != esc["vigenciaDesde"] or any(c != previo[c["cat"]] for c in cats)
    if cambio:
        if vig != esc["vigenciaDesde"]:
            datos["escalaAnterior"] = {"vigenciaDesde": esc["vigenciaDesde"], "categorias": esc["categorias"]}
        esc["vigenciaDesde"], esc["categorias"] = vig, cats
        print(f"Escala nueva vigente desde {vig} (fuente {url}).")
    else:
        print(f"Sin cambios: la escala vigente sigue siendo la del {vig}.")
    esc["verificado"] = hoy
    escribir(datos)


if __name__ == "__main__":
    main()
