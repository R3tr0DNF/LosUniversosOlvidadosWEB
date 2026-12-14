"""Genera las páginas de lectura del sitio a partir de la carpeta contenido/.

Uso (desde la carpeta del sitio):   python herramientas/construir.py

Lee:
  contenido/libro.json                        partes, capítulos, epígrafes, canciones y relatos
  contenido/<parte>/<capítulo>.html           el texto de cada capítulo
  contenido/otros-escritos/<relato>.html      el texto de cada relato
Escribe:
  <parte>/index.html, <parte>/<capítulo>.html, otros-escritos/..., comentarios/index.html,
  y en index.html el menú y el índice (entre las marcas <!-- AUTO:... -->)

Para publicar un capítulo nuevo: guarda su texto en contenido/<parte>/<slug>.html, añádelo a
libro.json y vuelve a ejecutar este script. Sólo usa la biblioteca estándar de Python.
"""
import json
import re
from html import escape
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CONTENIDO = RAIZ / "contenido"
DOMINIO = "https://www.losuniversosolvidados.com"
VIDEO_LADO = {"parte-primera": 410, "parte-segunda": 540, "parte-tercera": 444, "otros-escritos": 480}
ARROW = '<svg class="arrow" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>'
ARROW_L = '<svg class="arrow arrow--back" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H3M7 4 3 8l4 4"/></svg>'


# ── Piezas comunes ──────────────────────────────────────────────────────────
def video(nombre, r, lado):
    return (f'<video muted loop playsinline preload="none" poster="{r}img/video/{nombre}.jpg" width="{lado}" '
            f'height="{lado}" data-loop><source src="{r}img/video/{nombre}.webm" type="video/webm">'
            f'<source src="{r}img/video/{nombre}.mp4" type="video/mp4"></video>')


def banda(c, momento, ancla):
    """Franja de apertura o cierre de una parte: título, canción y el video de YouTube centrado debajo.
    Muestra la miniatura del video y el reproductor se carga al darle play (js/lectura.js)."""
    tid = f"{ancla}-titulo"
    if not c:
        return f'''
  <section class="banda" id="{ancla}" aria-labelledby="{tid}">
    <div class="wrap banda__inner">
      <h2 class="banda__moment" id="{tid}">{momento}</h2>
      <p class="banda__note">En construcción…</p>
    </div>
  </section>'''
    t = escape(c["titulo"]).replace(" — ", " - ")
    return f'''
  <section class="banda" id="{ancla}" aria-labelledby="{tid}">
    <div class="wrap banda__inner">
      <h2 class="banda__moment" id="{tid}">{momento}</h2>
      <p class="banda__song">{t}</p>
      <p class="banda__note">Referencia musical (opcional).</p>
      <div class="tele" data-yt="{c["yt"]}" data-titulo="{t}">
        <a class="tele__facade" href="https://www.youtube.com/watch?v={c["yt"]}" target="_blank" rel="noopener">
          <img src="https://i.ytimg.com/vi/{c["yt"]}/hqdefault.jpg" alt="" width="480" height="360" loading="lazy" decoding="async">
          <span class="tele__play" aria-hidden="true"></span>
          <span class="visually-hidden">Reproducir {t}</span>
        </a>
      </div>
    </div>
  </section>'''


def cintas(parte, r):
    """Los capítulos de una parte como lomos de cintas VHS en un estante."""
    giros = ["-.35deg", ".25deg", "-.15deg", ".4deg", "-.3deg", ".15deg"]
    items = []
    for i, c in enumerate(parte["capitulos"]):
        a, b = c["paginas"]
        items.append(f'''
      <li>
        <a class="cinta" href="{capitulo_url(parte, c, r)}" style="--giro:{giros[i % len(giros)]}">
          <span class="cinta__num"><span class="visually-hidden">Capítulo </span>{c["n"]:02d}</span>
          <span class="cinta__label"><span class="cinta__title">{c["n"]}. {escape(c["titulo"])}</span></span>
          <span class="cinta__meta"><span>Págs. {a}–{b}</span><span class="cinta__sp" aria-hidden="true">SP · T-120</span></span>
        </a>
      </li>''')
    return f'<ol class="cintas">{"".join(items)}\n    </ol>'


def credito(parte, extra=""):
    """Crédito del autor de la animación de una parte (campo "credito" en libro.json)."""
    if not parte.get("credito"):
        return ""
    return f'<p class="credit {extra}">GIF creado por: {escape(parte["credito"])}</p>'


def capitulo_url(parte, cap, r):
    return f'{r}{parte["slug"]}/{cap["slug"]}.html'


# ── Navegación (compartida por la portada y las páginas interiores) ─────────
def nav_html(libro, r, actual=""):
    """r = "" en la portada, "../" en las páginas interiores."""
    inicio = "#inicio" if r == "" else r
    spy = (lambda k: f' data-spy="{k}"') if r == "" else (lambda k: "")
    cur = lambda k: ' aria-current="page"' if actual == k else ""
    p1 = libro["partes"][0]

    tabs, panels, sheet_parts = [], [], []
    for i, p in enumerate(libro["partes"]):
        sel = "true" if i == 0 else "false"
        estado = f'{len(p["capitulos"])} capítulos' if p["capitulos"] else "En construcción"
        tabs.append(f'<button type="button" role="tab" id="mega-tab-{p["slug"]}" aria-selected="{sel}" '
                    f'aria-controls="mega-{p["slug"]}"><span>{escape(p["titulo"])}</span><small>{estado}</small></button>')
        if p["capitulos"]:
            links = "".join(f'<a href="{capitulo_url(p, c, r)}"><span class="mega__n">{c["n"]:02d}</span>{escape(c["titulo"])}</a>'
                            for c in p["capitulos"])
            sheet_links = "".join(f'<a href="{capitulo_url(p, c, r)}">{c["n"]}. {escape(c["titulo"])}</a>' for c in p["capitulos"])
        else:
            links = '<p class="mega__soon">Esta parte todavía se está escribiendo.</p>'
            sheet_links = '<span class="sheet__soon">En construcción…</span>'
        panels.append(f'<div class="mega__panel" role="tabpanel" id="mega-{p["slug"]}" aria-labelledby="mega-tab-{p["slug"]}"'
                      f'{"" if i == 0 else " hidden"}>{links}'
                      f'<a class="mega__all" href="{r}{p["slug"]}/">Ver {escape(p["titulo"].lower())} →</a></div>')
        sheet_parts.append(f'<p class="sheet__part"><a href="{r}{p["slug"]}/">{escape(p["titulo"])}</a></p>{sheet_links}')

    escritos = "".join(f'<a href="{r}otros-escritos/{e["slug"]}.html">{escape(e["titulo"])}</a>' for e in libro["otros_escritos"])
    nl = "\n        "
    return f'''<header class="nav" data-nav>
  <div class="nav__inner">
    <a class="brand" href="{inicio}" aria-label="Los Universos Olvidados, ir a la página principal">
      <span class="brand__mark" aria-hidden="true">Ψ</span>
      <span class="brand__name">Los Universos Olvidados</span>
    </a>
    <nav class="nav__links" aria-label="Principal">
      <a href="{inicio}"{spy("inicio")}>Página principal</a>
      <div class="nav__drop" data-drop>
        <a href="{r}#indice" class="nav__drop-btn" aria-haspopup="true" aria-expanded="false"{spy("indice")}{cur("indice")}>
          Índice
          <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
        </a>
        <div class="nav__panel nav__panel--mega" data-tabs>
          <div class="mega__parts" role="tablist" aria-label="Elige una parte" aria-orientation="vertical">
        {nl.join(tabs)}
          </div>
          <div class="mega__chapters">
        {nl.join(panels)}
          </div>
        </div>
      </div>
      <div class="nav__drop" data-drop>
        <a href="{r}otros-escritos/" class="nav__drop-btn" aria-haspopup="true" aria-expanded="false"{spy("escritos")}{cur("escritos")}>
          Otros escritos
          <svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
        </a>
        <div class="nav__panel">
          <p class="nav__panel-label">Relatos</p>
          {escritos}
          <a class="nav__panel-all" href="{r}otros-escritos/">Ver todos →</a>
        </div>
      </div>
      <a href="{r}comentarios/"{cur("comentarios")}>Comentarios</a>
    </nav>
    <a class="btn btn--primary btn--sm nav__cta" href="{r}#partes">Leer</a>
    <button class="nav__toggle" type="button" aria-expanded="false" aria-controls="menu-movil" aria-label="Abrir menú" data-menu-toggle>
      <span></span><span></span>
    </button>
  </div>
  <div class="progress" aria-hidden="true"><span data-progress></span></div>
</header>

<div class="sheet" id="menu-movil" data-sheet hidden>
  <nav aria-label="Menú móvil">
    <a href="{inicio}">Página principal</a>
    <details class="sheet__group">
      <summary>Índice</summary>
      <div class="sheet__list">{"".join(sheet_parts)}</div>
    </details>
    <details class="sheet__group">
      <summary>Otros escritos</summary>
      <div class="sheet__list">{escritos}</div>
    </details>
    <a href="{r}comentarios/">Comentarios</a>
  </nav>
  <a class="btn btn--primary" href="{r}#partes">Da click aquí para leer</a>
  <p class="sheet__foot">Para todos los que algún día serán olvidados.</p>
</div>'''


def layout(libro, *, r, titulo, descripcion, ruta, cuerpo, actual="", clase="", extra_head=""):
    p1 = libro["partes"][0]
    menu = "\n".join(
        f'          <a role="menuitem" href="{capitulo_url(p1, c, r)}">{c["n"]}. {escape(c["titulo"])}</a>'
        for c in p1["capitulos"])
    primero = capitulo_url(p1, p1["capitulos"][0], r)
    cur = lambda k: ' aria-current="page"' if actual == k else ""
    return f'''<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{escape(titulo)}</title>
  <meta name="description" content="{escape(descripcion)}">
  <meta name="theme-color" content="#0b0714">
  <meta property="og:type" content="article">
  <meta property="og:title" content="{escape(titulo)}">
  <meta property="og:description" content="{escape(descripcion)}">
  <meta property="og:url" content="{DOMINIO}/{ruta}">
  <meta property="og:image" content="{DOMINIO}/img/hero-palmeras-1200.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="{DOMINIO}/{ruta}">
  <link rel="icon" href="{r}img/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Great+Vibes&family=Roboto+Serif:ital,opsz,wght@0,8..144,300;0,8..144,400;0,8..144,600;1,8..144,300;1,8..144,400&family=Source+Code+Pro:wght@400;600&display=swap" rel="stylesheet">
  <link rel="preload" href="{r}fonts/texgyreschola-regular.otf" as="font" type="font/otf" crossorigin>
  <link rel="stylesheet" href="{r}css/styles.css">
  <link rel="stylesheet" href="{r}css/lectura.css">{extra_head}
  <script>document.documentElement.classList.add('js');try{{if(localStorage.getItem('lectura')==='claro')document.documentElement.dataset.lectura='claro'}}catch(e){{}}</script>
  <script src="{r}js/lectura.js" type="module"></script>
</head>
<body class="{clase}">

<a class="skip-link" href="#contenido">Saltar al contenido</a>
<!-- Generado por herramientas/construir.py: edita contenido/ y vuelve a ejecutarlo. -->

{nav_html(libro, r, actual)}

<main id="contenido">
{cuerpo}
</main>

<footer class="footer">
  <div class="wrap footer__inner">
    <div class="footer__brand">
      <span class="brand__mark" aria-hidden="true">Ψ</span>
      <p class="footer__name">Los Universos <span class="script">Olvidados</span></p>
      <p class="footer__line">Para todos los que algún día serán olvidados.</p>
    </div>
    <nav class="footer__nav" aria-label="Pie de página">
      <div>
        <h3>Leer</h3>
        <a href="{r}#indice">Índice</a>
        <a href="{r}{p1["slug"]}/">Parte primera</a>
        <a href="{r}otros-escritos/">Otros escritos</a>
      </div>
      <div>
        <h3>Conocer</h3>
        <a href="{r}#novela">La novela</a>
        <a href="{r}#argumento">Argumento</a>
        <a href="{r}#autor">El autor</a>
      </div>
      <div>
        <h3>Hablar</h3>
        <a href="{r}comentarios/">Comentarios</a>
      </div>
    </nav>
  </div>
  <div class="wrap footer__legal">
    <p>© <span data-year>2026</span> Alfredo Alan · Los Universos Olvidados · Est. 2020 · Animaciones de Parte primera, Parte segunda y Argumento: @dualvoidanima</p>
    <a href="#contenido" class="footer__top">Volver arriba ↑</a>
  </div>
</footer>

</body>
</html>
'''


def sin_punto(s):
    return s.rstrip().rstrip(".").strip() if not s.endswith("...") else s


def minutos(html):
    palabras = len(re.sub(r"<[^>]+>", " ", html).split())
    return max(1, round(palabras / 230))


def escribir(ruta, texto):
    destino = RAIZ / ruta
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(texto, encoding="utf-8", newline="\n")
    print("  ✓", ruta)


# ── Páginas del libro ───────────────────────────────────────────────────────
FOLIO_O_ETIQUETA = re.compile(
    r'(?P<folio><span class="folio" id="pag-(?P<n>\d+)"[^>]*>\d+</span>)'
    r'|<(?P<cierra>/?)(?P<tag>[a-zA-Z][a-zA-Z0-9]*)(?P<attrs>[^>]*)>')
VACIAS = {"br", "hr", "img", "source", "input", "meta", "link", "wbr"}
VACIO = re.compile(r'<(p|em|strong|i|b|span)(?:\s[^>]*)?>\s*</\1>')


def paginar(html):
    """Corta el texto de un capítulo en sus páginas del libro, usando las marcas de página
    (<span class="folio" id="pag-N">). Si una página empieza a media frase, el párrafo se
    cierra en una hoja y sigue en la siguiente. Devuelve [(número, html), ...]."""
    paginas, n_actual, trozos, pila, pos = [], None, [], [], 0
    for m in FOLIO_O_ETIQUETA.finditer(html):
        trozos.append(html[pos:m.start()])
        pos = m.end()
        if m.group("folio"):
            n = int(m.group("n"))
            if n_actual is None:          # lo anterior a la primera marca pertenece a esa página
                n_actual = n
                continue
            # ¿la página empieza a media frase o justo al inicio del párrafo?
            sigue = any(t == "p" and (i < 0 or re.sub(r"<[^>]+>", "", "".join(trozos[i + 1:])).strip())
                        for t, _, i in pila)
            trozos.append("".join(f"</{t}>" for t, _, _ in reversed(pila)))
            paginas.append((n_actual, "".join(trozos)))
            n_actual, trozos = n, []
            for t, abre, _ in pila:       # el párrafo continúa en la hoja nueva
                if t == "p" and sigue:
                    abre = abre.replace('class="', 'class="cont ', 1) if 'class="' in abre else abre[:-1] + ' class="cont">'
                trozos.append(abre)
            pila = [(t, abre, -1) for t, abre, _ in pila]
            continue
        tag = m.group("tag").lower()
        trozos.append(m.group(0))
        if tag in VACIAS or m.group("attrs").rstrip().endswith("/"):
            continue
        if m.group("cierra"):
            while pila:
                if pila.pop()[0] == tag:
                    break
        else:
            pila.append((tag, m.group(0), len(trozos) - 1))
    trozos.append(html[pos:])
    paginas.append((n_actual, "".join(trozos)))
    limpias = []
    for n, h in paginas:
        previo = None
        while previo != h:
            previo, h = h, VACIO.sub("", h)
        limpias.append((n, h.strip()))
    return limpias


def hojas_html(c, paginas):
    """Agrupa las páginas en los tramos del capítulo (p. ej. 1–5, 6–10, 11–13)."""
    por_n = dict(paginas)
    faltan = [n for n in range(c["paginas"][0], c["paginas"][1] + 1) if n not in por_n]
    if faltan:
        print(f'  ! capítulo {c["n"]}: no encontré las páginas {faltan}')
    tramos = []
    for k, (a, b) in enumerate(c["tramos"]):
        hojas = "".join(f'''
      <div class="hoja" id="pag-{n}">
{por_n[n]}
        <p class="hoja__num"><span class="visually-hidden">Página </span>{n}</p>
      </div>''' for n in range(a, b + 1) if n in por_n)
        tramos.append(f'''
    <section class="tramo" id="paginas-{a}-{b}" data-desde="{a}" data-hasta="{b}" aria-label="Páginas {a} a {b}">{hojas}
    </section>''')
    return "".join(tramos)


def lector(parte, c, ant, sig, donde):
    """Botones de arriba y de abajo: páginas (anterior / siguiente) y capítulos."""
    (a, b), *resto = c["tramos"]
    siguiente = f'#paginas-{resto[0][0]}-{resto[0][1]}' if resto else "#comentarios"
    vivo = ' aria-live="polite"' if donde == "arriba" else ""
    pildoras = "".join(f'<li><a href="#paginas-{x}-{y}" data-tramo-link>{x}–{y}</a></li>' for x, y in c["tramos"])
    capitulos = [f'<a class="lector__cap" href="./">{ARROW_L} Volver al índice</a>']
    if ant:
        capitulos.append(f'<a class="lector__cap" href="{ant["slug"]}.html" title="{ant["n"]}. {escape(ant["titulo"])}">Capítulo anterior</a>')
    if sig:
        capitulos.append(f'<a class="lector__cap" href="{sig["slug"]}.html" title="{sig["n"]}. {escape(sig["titulo"])}">Siguiente capítulo {ARROW}</a>')
    else:
        capitulos.append(f'<a class="lector__cap" href="./#cierre">Cierre de la {escape(parte["titulo"].lower())} {ARROW}</a>')
    return f'''
  <nav class="lector lector--{donde}" aria-label="Páginas y capítulos ({donde})" data-lector-nav>
    <div class="lector__caps">{"".join(capitulos)}</div>
    <div class="lector__paginas">
      <a class="lector__btn lector__btn--prev" href="#paginas-{a}-{b}" data-ir="-1" aria-label="Página anterior"><span class="lector__vcr" aria-hidden="true">◀◀</span> <span aria-hidden="true"><span class="lector__largo">Página </span>anterior</span></a>
      <p class="lector__estado"{vivo}>Te encuentras en las páginas <strong data-estado>{a}–{b}</strong></p>
      <a class="lector__btn lector__btn--next" href="{siguiente}" data-ir="1" aria-label="Siguiente página"><span aria-hidden="true">Siguiente<span class="lector__largo"> página</span></span> <span class="lector__vcr" aria-hidden="true">▶▶</span></a>
    </div>
    <ol class="lector__tramos" aria-label="Ir a las páginas">{pildoras}</ol>
  </nav>'''


def pagina_capitulo(libro, parte, i):
    r = "../"
    caps = parte["capitulos"]
    c = caps[i]
    texto = (CONTENIDO / parte["slug"] / f'{c["slug"]}.html').read_text(encoding="utf-8")
    ep = c["epigrafe"]
    a, b = c["paginas"]
    ant = caps[i - 1] if i > 0 else None
    sig = caps[i + 1] if i + 1 < len(caps) else None
    cuerpo = f'''
  <header class="cap-top" id="inicio">
    <div class="cap-top__bg" aria-hidden="true">
      <img src="{r}img/nebulosa.jpg" alt="" width="900" height="1055" decoding="async" fetchpriority="high">
    </div>
    <div class="wrap cap-top__inner">
      <p class="eyebrow cap-top__eyebrow"><a href="./">{escape(parte["titulo"])}</a> · Capítulo {c["n"]} de {len(caps)}</p>
      <h1 class="cap-top__title">{c["n"]}. {escape(c["titulo"])}</h1>
      <figure class="cap-top__frase">
        <blockquote><p>{escape(ep["texto"])}</p></blockquote>
        <figcaption>— {escape(sin_punto(ep["autor"]))}</figcaption>
      </figure>
      <p class="cap-top__meta">Páginas {a}–{b} · {minutos(texto)} min de lectura</p>
    </div>
  </header>
{lector(parte, c, ant, sig, "arriba")}

  <article class="lectura" aria-label="Capítulo {c["n"]}. {escape(c["titulo"])}" data-lectura data-libro>{hojas_html(c, paginar(texto))}
  </article>
{lector(parte, c, ant, sig, "abajo")}

  <section class="wrap charla" id="comentarios" aria-labelledby="charla-titulo">
    <header class="charla__head">
      <p class="eyebrow">Capítulo {c["n"]} · Páginas {a}–{b}</p>
      <h2 class="charla__title" id="charla-titulo">Comentarios del capítulo</h2>
      <p class="charla__text">¿Qué te pareció «{escape(c["titulo"])}»? Este espacio es para todo el capítulo, de la página {a} a la {b}.
        Para hablar de la novela en general, entra a <a href="{r}comentarios/">Comentarios</a>.</p>
    </header>
    <div class="charla__hilo" data-comentarios data-hilo="capitulo-{c["slug"]}" data-sobre="el capítulo">
      <p class="comentarios__estado">Los comentarios se cargan al llegar aquí…</p>
    </div>
  </section>

  <button class="modo" type="button" data-modo aria-pressed="false">
    <span class="modo__switch" aria-hidden="true"></span>
    <span class="modo__txt">Fondo claro</span>
  </button>'''
    escribir(f'{parte["slug"]}/{c["slug"]}.html', layout(
        libro, r=r, ruta=f'{parte["slug"]}/{c["slug"]}.html', actual="indice",
        clase=f'is-reading con-modo tema-{parte["tema"]}',
        titulo=f'{c["n"]}. {c["titulo"]} — Los Universos Olvidados',
        descripcion=f'Capítulo {c["n"]} de Los Universos Olvidados, novela de Alfredo Alan: «{c["titulo"]}». Léelo gratis.',
        cuerpo=cuerpo))


def pagina_parte(libro, parte):
    r = "../"
    lado = VIDEO_LADO.get(parte["video"], 480)
    num = libro["partes"].index(parte) + 1
    romano = ["I", "II", "III", "IV", "V"][num - 1]
    caps = parte["capitulos"]
    if caps:
        a, b = caps[0]["paginas"][0], caps[-1]["paginas"][1]
        centro = f'''
  {banda(parte.get("apertura"), "Apertura", "apertura")}

  <section class="wrap estante" aria-labelledby="estante-titulo">
    <header class="estante__head">
      <h2 class="estante__title" id="estante-titulo">Capítulos</h2>
      <p class="estante__meta">{len(caps)} cintas · páginas {a}–{b}</p>
    </header>
    {cintas(parte, r)}
  </section>

  {banda(parte.get("cierre"), "Cierre", "cierre")}'''
        osd, sub = "▶ PLAY", f'{len(caps)} capítulos · páginas {a}–{b}'
    else:
        centro = f'''
  {banda(parte.get("apertura"), "Apertura", "apertura")}

  <section class="wrap estante estante--vacio" aria-labelledby="estante-titulo">
    <h2 class="vacio__title" id="estante-titulo">En construcción<span class="vacio__dots" aria-hidden="true">...</span></h2>
    <p class="vacio__text">Esta parte todavía se está escribiendo. Cada capítulo nuevo se publica aquí primero.</p>
    <ol class="cintas" aria-hidden="true">
      <li><span class="cinta cinta--vacia" style="--giro:-.3deg"><span class="cinta__num">??</span><span class="cinta__label"><span class="cinta__title">Cinta sin grabar</span></span><span class="cinta__meta"><span>Próximamente</span><span class="cinta__sp">SP · T-120</span></span></span></li>
    </ol>
    <div class="btn-row">
      <a class="btn btn--primary" href="{r}parte-primera/">Leer la parte primera</a>
      <a class="btn btn--ghost" href="{r}#sigueme">Enterarme de las novedades</a>
    </div>
  </section>

  {banda(parte.get("cierre"), "Cierre", "cierre")}'''
        osd, sub = "■ STOP", "Próximamente"
    cuerpo = f'''
  <div class="fondo" aria-hidden="true"><img src="{r}img/video/{parte["video"]}.jpg" alt="" decoding="async"></div>

  <section class="vhs" id="inicio" aria-labelledby="parte-title">
    <div class="vhs__bg" aria-hidden="true">
      {video(parte["video"], r, lado)}
    </div>
    <div class="vhs__track" aria-hidden="true"></div>
    <div class="vhs__osd" aria-hidden="true">
      <span class="vhs__state">{osd}</span>
      <span class="vhs__tc"><span data-timecode>0:00:00</span> SP</span>
    </div>
    <div class="wrap vhs__content">
      <p class="eyebrow"><a href="{r}#indice">Índice</a> · Vol. {romano}</p>
      <h1 class="vhs__title" id="parte-title" data-text="{escape(parte["titulo"])}">{escape(parte["titulo"])}</h1>
      <p class="vhs__sub">{sub}</p>
    </div>
    <p class="vhs__ch" aria-hidden="true">CH {num:02d}</p>
    {credito(parte, "credit--corner")}
  </section>
  {centro}'''
    escribir(f'{parte["slug"]}/index.html', layout(
        libro, r=r, ruta=f'{parte["slug"]}/', actual="indice", clase=f'tema-{parte["tema"]} pagina-parte',
        titulo=f'{parte["titulo"]} — Los Universos Olvidados',
        descripcion=f'{parte["titulo"]} de Los Universos Olvidados, la novela de Alfredo Alan: capítulos y canciones para leerla.',
        cuerpo=cuerpo))


def paginas_escritos(libro):
    r = "../"
    tarjetas = "".join(f'''
      <a class="story" href="{e["slug"]}.html">
        <span class="story__kind">Relato</span>
        <span class="story__title">{escape(e["titulo"])}</span>
        <span class="story__go">Leer relato {ARROW}</span>
      </a>''' for e in libro["otros_escritos"])
    cuerpo = f'''
  <section class="cap-hero cap-hero--parte" id="inicio" aria-labelledby="escritos-title">
    <div class="cap-hero__bg" aria-hidden="true">
      {video("otros-escritos", r, VIDEO_LADO["otros-escritos"])}
    </div>
    <div class="wrap cap-hero__content">
      <p class="eyebrow">Más allá de la novela</p>
      <h1 class="cap-hero__title" id="escritos-title">Otros escritos</h1>
    </div>
  </section>
  <div class="wrap parte__body escritos">{tarjetas}
  </div>'''
    escribir("otros-escritos/index.html", layout(
        libro, r=r, ruta="otros-escritos/", actual="escritos",
        titulo="Otros escritos — Los Universos Olvidados",
        descripcion="Relatos de Alfredo Alan fuera de la novela Los Universos Olvidados.", cuerpo=cuerpo))

    for e in libro["otros_escritos"]:
        texto = (CONTENIDO / "otros-escritos" / f'{e["slug"]}.html').read_text(encoding="utf-8")
        ep = e["epigrafe"]
        cuerpo = f'''
  <header class="cap-hero cap-hero--relato" id="inicio">
    <div class="cap-hero__bg" aria-hidden="true">
      <img src="{r}img/autor-glitch.gif" alt="" width="500" height="420" decoding="async">
    </div>
    <div class="wrap cap-hero__content">
      <p class="eyebrow"><a href="./">Otros escritos</a> · Relato</p>
      <h1 class="cap-hero__title">{escape(e["titulo"])}</h1>
      <figure class="epigrafe">
        <blockquote><p>{escape(ep["texto"])}</p></blockquote>
        <figcaption>— {escape(ep["autor"])}</figcaption>
      </figure>
      <p class="cap-hero__meta">{minutos(texto)} min de lectura</p>
    </div>
  </header>

  <article class="lectura lectura--relato" aria-label="{escape(e["titulo"])}" data-lectura>
    <p class="dedicatoria">{escape(e["dedicatoria"])}</p>
{texto}
    <p class="lectura__fin" aria-hidden="true">✦</p>
  </article>

  <section class="wrap cap-fin">
    <p>¿Qué te pareció el relato? Cuéntalo en los comentarios.</p>
    <div class="btn-row">
      <a class="btn btn--primary" href="{r}comentarios/">Dejar un comentario</a>
      <a class="btn btn--ghost" href="./">Volver a otros escritos</a>
    </div>
  </section>'''
        escribir(f'otros-escritos/{e["slug"]}.html', layout(
            libro, r=r, ruta=f'otros-escritos/{e["slug"]}.html', actual="escritos", clase="is-reading theme-relato",
            titulo=f'{e["titulo"]} — Los Universos Olvidados',
            descripcion=f'«{e["titulo"]}», un relato de Alfredo Alan.', cuerpo=cuerpo))


def pagina_comentarios(libro):
    r = "../"
    cuerpo = f'''
  <div class="fondo" aria-hidden="true"><img src="{r}img/video/escenario-sol.jpg" alt="" decoding="async"></div>

  <section class="vhs vhs--corto" id="inicio" aria-labelledby="com-title">
    <div class="vhs__bg" aria-hidden="true">
      {video("escenario-sol", r, 500)}
    </div>
    <div class="vhs__track" aria-hidden="true"></div>
    <div class="vhs__osd" aria-hidden="true">
      <span class="vhs__state vhs__state--rec">● REC</span>
      <span class="vhs__tc"><span data-timecode>0:00:00</span> SP</span>
    </div>
    <div class="wrap vhs__content">
      <p class="eyebrow">Habla con otros lectores</p>
      <h1 class="vhs__title" id="com-title" data-text="Comentarios">Comentarios</h1>
      <p class="vhs__lead">En este apartado puedes dejar un comentario sobre la obra y discutirla con otros usuarios. Agradecería tu participación.</p>
    </div>
  </section>

  <section class="wrap charla charla--general" aria-label="Comentarios sobre la novela">
    <p class="charla__text">Aquí se habla de la novela en general. Cada capítulo tiene además sus propios comentarios al final de su última página.</p>
    <!-- Mismo identificador que tenía el hilo de Disqus, para pasar ahí los comentarios que ya existen -->
    <div class="charla__hilo" data-comentarios data-hilo="comentarios" data-sobre="la novela">
      <p class="comentarios__estado">Cargando comentarios…</p>
    </div>
    <noscript><p>Activa JavaScript para ver y dejar comentarios.</p></noscript>
  </section>'''
    escribir("comentarios/index.html", layout(
        libro, r=r, ruta="comentarios/", actual="comentarios",
        titulo="Comentarios — Los Universos Olvidados",
        descripcion="Deja un comentario sobre Los Universos Olvidados y platica con otros lectores.", cuerpo=cuerpo))


def indice_portada(libro):
    """Las tres partes como botones grandes con su GIF de fondo; cada uno lleva a la página de su parte."""
    tarjetas = []
    for p in libro["partes"]:
        estado = f'{len(p["capitulos"])} capítulos' if p["capitulos"] else "En construcción"
        tarjetas.append(f'''
          <div class="part-pick tema-{p["tema"]}">
            <a class="part-pick__btn" href="{p["slug"]}/">
              <span class="part-pick__art" aria-hidden="true">{video(p["video"], "", VIDEO_LADO.get(p["video"], 480))}</span>
              <span class="part-pick__label">
                <span class="part-pick__title">{escape(p["titulo"])}</span>
                <span class="part-pick__status">{estado} {ARROW}</span>
              </span>
            </a>
            {credito(p)}
          </div>''')
    return f'''<div class="parts-grid">{"".join(tarjetas)}
      </div>'''


def portada(libro):
    """Actualiza en index.html los bloques marcados como AUTO (menú e índice)."""
    ruta = RAIZ / "index.html"
    html = ruta.read_text(encoding="utf-8")
    for marca, contenido in (("NAV", nav_html(libro, "")), ("INDICE", indice_portada(libro))):
        ini, fin = f"<!-- AUTO:{marca} -->", f"<!-- /AUTO:{marca} -->"
        a, b = html.index(ini) + len(ini), html.index(fin)
        html = html[:a] + "\n" + contenido + "\n" + html[b:]
    ruta.write_text(html, encoding="utf-8", newline="\n")
    print("  ✓ index.html (menú e índice)")


def main():
    libro = json.loads((CONTENIDO / "libro.json").read_text(encoding="utf-8"))
    print("Construyendo el sitio…")
    for parte in libro["partes"]:
        pagina_parte(libro, parte)
        for i in range(len(parte["capitulos"])):
            pagina_capitulo(libro, parte, i)
    paginas_escritos(libro)
    pagina_comentarios(libro)
    portada(libro)
    print("Listo.")


if __name__ == "__main__":
    main()
