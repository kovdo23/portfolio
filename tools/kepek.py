"""A portfólió vektoros képei. Futtatás a projekt mappájából:  python tools/kepek.py
Kimenet: images/vector/*.svg  -  a színek itt, egy helyen átírhatók."""
import math, os

INK, INK2, INK3 = '#2a1546', '#3d2263', '#56377f'
YELLOW, CORAL, PINK, GREEN, WHITE = '#ffcb2e', '#ff5a3d', '#ffb0d4', '#35c795', '#ffffff'
LILAC, BLUE = '#d9cbe4', '#4a7dff'
P1, P2 = '#f59a0c', '#a524cf'   # a Fullerene Snake két játékosa, ugyanaz, mint a játékban (js/snakes.js)
OUT = os.path.join(os.path.dirname(__file__), '..', 'images', 'vector')


def mix(a, b, k):
    A, B = ([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (a, b))
    return '#' + ''.join('%02x' % round(x + (y - x) * k) for x, y in zip(A, B))

def shade(c, k):   # a sárga narancsba, a többi szín lilába sötétedik
    return mix(c, '#d9480f', min(1, k*1.3)) if c in (YELLOW, P1, '#ffb000') else mix(c, '#46145a', k)
def poly(pts, fill, extra=''):
    return f'<path d="M{"L".join(f"{x:.1f} {y:.1f}" for x, y in pts)}Z" fill="{fill}" {extra}/>'
def rect(x, y, w, h, fill, r=0, extra=''): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'
def circle(x, y, r, fill, extra=''): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" {extra}/>'
def path(d, fill='none', extra=''): return f'<path d="{d}" fill="{fill}" {extra}/>'
def line(d, color, w): return path(d, 'none', f'stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"')

def save(name, w, h, parts):
    with open(os.path.join(OUT, name + '.svg'), 'w', encoding='utf-8') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">\n' + '\n'.join(parts) + '\n</svg>\n')


def inline(name, w, h, label, parts):
    """Közvetlenül az index.html-be írja a képet, mert a részeit az oldal mozgatja"""
    page = os.path.join(os.path.dirname(__file__), '..', 'index.html')
    with open(page, encoding='utf-8', newline='') as f: html = f.read()
    nl = '\r\n' if '\r\n' in html else '\n'
    svg = nl.join([f'<svg class="screen" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="{label}">', *parts, '</svg>'])
    start, end = f'<!-- {name}-kep: tools/kepek.py írja -->', f'<!-- /{name}-kep -->'
    assert html.count(start) == 1 and html.count(end) == 1
    html = html[:html.index(start) + len(start)] + svg + html[html.index(end):]
    with open(page, 'w', encoding='utf-8', newline='') as f: f.write(html)


# ---------- 3D segédek ----------
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def mul(a, k): return tuple(x * k for x in a)
def sub(a, b): return add(a, mul(b, -1))
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def unit(a): return mul(a, 1 / math.sqrt(dot(a, a)))
def turn(p, yaw, pitch, roll=0):
    x, y, z = p
    x, z = x*math.cos(yaw) + z*math.sin(yaw), z*math.cos(yaw) - x*math.sin(yaw)
    y, z = y*math.cos(pitch) - z*math.sin(pitch), y*math.sin(pitch) + z*math.cos(pitch)
    return (x*math.cos(roll) - y*math.sin(roll), x*math.sin(roll) + y*math.cos(roll), z)
def hull(pts):
    pts = sorted(set(pts))
    def half(ps):
        h = []
        for p in ps:
            while len(h) > 1 and (h[-1][0]-h[-2][0])*(p[1]-h[-2][1]) <= (h[-1][1]-h[-2][1])*(p[0]-h[-2][0]): h.pop()
            h.append(p)
        return h[:-1]
    return half(pts) + half(pts[::-1])
LIGHT = unit((-.55, .75, .6))


# ---------- Közös gömbtábla: 72 mező = 12 ötszög + 60 hatszög, G(2,1) Goldberg-poliéder ----------
def sphere():
    g, V = (1 + 5 ** .5) / 2, []
    for s in (1, -1):
        for t in (g, -g): V += [(0, s, t), (s, t, 0), (t, 0, s)]
    near = lambda a, b: a != b and math.dist(V[a], V[b]) < 2.01
    # mezőközepek: két szomszédos ötszög között 2 lépés előre, 1 balra
    N = [unit(v) for v in V] + [unit(add(add(mul(V[a], 4), mul(V[b], 2)), V[c])) for a in range(12) for b in range(12) for c in range(12)
                                if near(a, b) and near(b, c) and near(a, c) and dot(cross(V[a], V[b]), V[c]) < 0]
    links = [sorted((j for j in range(72) if j != i), key=lambda j: -dot(N[i], N[j]))[:5 if i < 12 else 6] for i in range(72)]
    assert len(N) == 72 and all(i in links[j] for i in range(72) for j in links[i])
    corner = lambda a, b, c: mul(add(add(cross(b, c), cross(c, a)), cross(a, b)), 1/dot(a, cross(b, c)))
    return N, links, near, corner


# ---------- Sakktábla ----------
def chess():
    N, links, near, corner = sphere()
    def steps(a):   # lépéstávolság a mezők között
        d, q = {a: 0}, [a]
        for i in q:
            for j in links[i]:
                if j not in d: d[j] = d[i] + 1; q.append(j)
        return d
    assert all(min(d for j, d in steps(a).items() if j < 12 and j != a) == 3 for a in range(12))   # 2 hatszög az ötszögek között

    # nézet: ugyanonnan, ahonnan az eredeti képernyőkép készült
    frame = lambda a, b: (unit(a), unit(cross(a, b)), cross(unit(a), unit(cross(a, b))))
    src, dst = frame(N[0], N[next(j for j in range(1, 12) if near(0, j))]), frame((-.16, .62, .76), (-.42, -.52, .74))
    view = lambda p: tuple(sum(dst[k][i]*dot(src[k], p) for k in range(3)) for i in range(3))
    SC = 345
    proj = lambda p: (500 + p[0]*SC*6/(6-p[2]), 530 - p[1]*SC*6/(6-p[2]))

    # felállás: arany bástya, 5 gyalog, 5 bástya; a túloldalon a sötét sereg
    men = {}
    for king, side in ((0, 1), (next(i for i in range(12) if dot(N[i], N[0]) < -.99), 0)):
        ring, colors = links[king], (LILAC, WHITE) if side else (INK, INK3)
        men[king] = ('rook', '#c98a00', YELLOW) if side else ('rook', *colors)
        for i in ring: men[i] = ('pawn', *colors)
        for i in range(12, 72):
            if i not in men and len(set(links[i]) & set(ring)) == 2: men[i] = ('rook', *colors)
    assert len(men) == 22

    pal, col, used = [YELLOW, CORAL, GREEN, WHITE], {}, [0]*4
    free = lambda i: [k for k in range(4) if not (k == 3 and i in men) and all(col.get(j) != k for j in links[i])]
    def paint():
        todo = [i for i in range(12, 72) if i not in col]
        if not todo: return True
        i = min(todo, key=lambda i: len(free(i)))
        for k in sorted(free(i), key=lambda k: used[k]):
            col[i] = k; used[k] += 1
            if paint(): return True
            del col[i]; used[k] -= 1
        return False
    assert paint()

    tiles = []
    for i, n in enumerate(N):
        u = unit(sub(N[links[i][0]], mul(n, dot(n, N[links[i][0]])))); w = cross(n, u)
        ar = sorted((N[j] for j in links[i]), key=lambda a: math.atan2(dot(a, w), dot(a, u)))
        top = [view(add(n, mul(sub(corner(n, a, ar[(k+1) % len(ar)]), n), .91))) for k, a in enumerate(ar)]
        tiles.append(dict(n=view(n), c=view(n), top=top, man=men.get(i), color=pal[col[i]] if i > 11 else WHITE if i in men else INK))

    PAWN = [(0,.12),(.035,.12),(.05,.095),(.09,.062),(.15,.045),(.21,.038),(.212,.068),(.232,.068),(.236,.04)]
    ROOK = [(0,.13),(.04,.13),(.055,.1),(.1,.075),(.2,.062),(.27,.066),(.285,.095),(.33,.095)]
    def piece(t, kind, dark, lit):
        n = t['n']; e1 = unit(cross(n, (.13, .2, .97))); e2 = cross(n, e1)
        at = lambda h, r, a, dx=0: proj(add(add(t['c'], mul(n, h)), add(mul(e1, r*math.cos(a)), add(mul(e2, r*math.sin(a)), (dx, 0, 0)))))
        ring = lambda h, r, dx=0: [at(h, r, i*math.pi/18, dx) for i in range(36)]
        prof, s = (ROOK if kind == 'rook' else PAWN), []
        for f, off, col in ((1, 0, dark), (.62, -.24, lit)):
            for (h0, r0), (h1, r1) in zip(prof, prof[1:]):
                s.append(poly(hull(ring(h0, r0*f, r0*off) + ring(h1, r1*f, r1*off)), col, f'stroke="{col}" stroke-width="1"'))
        if kind == 'rook':
            s.append(poly(ring(.33, .095), mix(lit, dark, .55))); s.append(poly(ring(.33, .062), dark))
            m = []
            for k in range(6):
                box = [(h, r, k*math.pi/3 + d) for h in (.33, .39) for r in (.062, .097) for d in (-.32, 0, .32)]
                z = dot(add(mul(e1, math.cos(k*math.pi/3)), mul(e2, math.sin(k*math.pi/3))), (0, 0, 1))
                x = dot(add(mul(e1, math.cos(k*math.pi/3)), mul(e2, math.sin(k*math.pi/3))), (1, 0, 0))
                m.append((z, poly(hull([at(*b) for b in box]), mix(lit, dark, .15 + .7*max(0, min(1, (x+1)/2)))) + poly(hull([at(*b) for b in box if b[0] > .35]), lit)))
            s += [x for _, x in sorted(m)]
        else:
            x, y = proj(add(t['c'], mul(n, .29)))
            s += [circle(f'{x:.1f}', f'{y:.1f}', 31, dark), circle(f'{x-7:.1f}', f'{y-6:.1f}', 20, lit)]
        return ''.join(s)

    out = []
    core = False
    for t in sorted(tiles, key=lambda t: t['c'][2]):
        if t['c'][2] > 0 and not core:   # sötét mag a mezők közti hézagok mögött
            core = True; out.append(circle(500, 530, round(SC*6*.87/math.sqrt(36-.87**2), 1), '#1b0d2f'))
        n, top = t['n'], t['top']; low = [mul(p, .88) for p in top]
        facing = dot(n, sub((0, 0, 6), top[0])) > 0
        if not facing and t['man']: out.append(piece(t, *t['man']))
        for i, p in enumerate(top):
            j = (i+1) % len(top); m = unit(cross(sub(low[i], p), sub(top[j], p)))
            if dot(m, sub((0, 0, 6), p)) > 0: out.append(poly([proj(q) for q in (p, top[j], low[j], low[i])], shade(t['color'], .5 - .25*max(0, dot(m, LIGHT)))))
        if facing:
            l = max(0, min(1, dot(n, LIGHT)*1.15))
            out.append(poly([proj(p) for p in top], mix(INK, INK3, l*.8) if t['color'] == INK else shade(t['color'], .27*(1-l))))
            if t['man']: out.append(piece(t, *t['man']))
    save('sakk', 1000, 1000, out)


# ---------- Fullerene Snake: két kígyó ugyanazon a táblán ----------
def fullerene():
    N, links, _, corner = sphere()
    view = lambda p: turn(p, .5, .35)
    SC = 405
    proj = lambda p: (500 + p[0]*SC*6/(6-p[2]), 500 - p[1]*SC*6/(6-p[2]))
    at = [view(n) for n in N]
    def crawl(spots):   # a megadott képpontokhoz legközelebbi mezőkön végig, szomszédról szomszédra
        goal = [min((i for i in range(72) if at[i][2] > 0), key=lambda i: math.dist(proj(at[i]), s)) for s in spots]
        way = [goal[0]]
        for g in goal[1:]:
            while way[-1] != g: way.append(max((j for j in links[way[-1]] if j not in way), key=lambda j: dot(N[j], N[g])))
        return way
    snakes = [(crawl([(250, 560), (330, 300), (560, 250), (620, 420)]), P1), (crawl([(780, 360), (740, 640), (500, 740), (400, 620)]), P2)]
    assert not set(snakes[0][0]) & set(snakes[1][0])

    out, core = [], False
    for i in sorted(range(72), key=lambda i: at[i][2]):
        if at[i][2] > 0 and not core:   # sötét mag a mezők közti hézagok mögött
            core = True; out.append(circle(500, 500, round(SC*6*.87/math.sqrt(36-.87**2), 1), '#1b0d2f'))
        n = N[i]
        u = unit(sub(N[links[i][0]], mul(n, dot(n, N[links[i][0]])))); w = cross(n, u)
        ar = sorted((N[j] for j in links[i]), key=lambda a: math.atan2(dot(a, w), dot(a, u)))
        top = [view(add(n, mul(sub(corner(n, a, ar[(k+1) % len(ar)]), n), .91))) for k, a in enumerate(ar)]
        low = [mul(p, .88) for p in top]
        l = max(0, min(1, dot(at[i], LIGHT)*1.15))
        c = INK if i < 12 else next((mix(WHITE, s, .45) for way, s in snakes if i in way), WHITE if i % 2 else LILAC)
        for k, p in enumerate(top):
            j = (k+1) % len(top); m = unit(cross(sub(low[k], p), sub(top[j], p)))
            if dot(m, sub((0, 0, 6), p)) > 0: out.append(poly([proj(q) for q in (p, top[j], low[j], low[k])], shade(c, .5)))
        if dot(at[i], sub((0, 0, 6), top[0])) > 0: out.append(poly([proj(p) for p in top], mix(INK, INK3, l*.8) if c == INK else shade(c, .27*(1-l))))

    for way, color in snakes:
        # sima görbe a mezőközepeken át, a gömb fölé emelve
        P = [at[i] for i in way]; P = [P[0], *P, P[-1]]; curve = []
        for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
            for s in range(8):
                t = s/8
                q = [.5*(2*b[k] + (c[k]-a[k])*t + (2*a[k]-5*b[k]+4*c[k]-d[k])*t*t + (3*b[k]-a[k]-3*c[k]+d[k])*t**3) for k in range(3)]
                curve.append(mul(unit(q), 1.06))
        curve.append(mul(unit(P[-1]), 1.06))
        pts = [proj(p) for p in curve]; last = len(pts) - 1
        R = [30*min(1, .35 + 1.9*k/last) for k in range(last + 1)]   # a farok elvékonyodik
        def tube(col, grow, dx=0, dy=0):
            body = ''.join(poly(hull([(x+dx+(r*grow[0]+grow[1])*math.cos(a*math.pi/9), y+dy+(r*grow[0]+grow[1])*math.sin(a*math.pi/9)) for x, y, r in ((*pts[k], R[k]), (*pts[k+1], R[k+1])) for a in range(18)]), col) for k in range(last))
            x, y = pts[last]
            return body + circle(f'{x+dx:.1f}', f'{y+dy:.1f}', round(44*grow[0] + grow[1], 1), col)
        out += [tube(INK, (1, 7)), tube(shade(color, .4), (1, 0)), tube(color, (.72, 0), -4, -5)]
        (x, y), (px, py) = pts[last], pts[last - 5]
        a = math.atan2(y - py, x - px)
        for s in (-1, 1):   # szemek
            ex, ey = x + 17*math.cos(a) - s*19*math.sin(a), y + 17*math.sin(a) + s*19*math.cos(a)
            out += [circle(f'{ex:.1f}', f'{ey:.1f}', 12, WHITE), circle(f'{ex+4*math.cos(a):.1f}', f'{ey+4*math.sin(a):.1f}', 6.5, INK)]
    save('fulleren-kigyo', 1000, 1000, out)


# ---------- Kocka-naprendszer ----------
def cube(cx, cy, s, color, yaw=.6, pitch=.45, bands=(), roll=0):
    """bands: (alsó, felső, szín) sávok 0..1 között az oldallapokon"""
    P = lambda p: (cx + p[0]*s*5/(5-p[2]), cy - p[1]*s*5/(5-p[2])); out = []
    for n, u, v in [((0,0,1),(1,0,0),(0,1,0)), ((0,0,-1),(-1,0,0),(0,1,0)), ((1,0,0),(0,0,-1),(0,1,0)),
                    ((-1,0,0),(0,0,1),(0,1,0)), ((0,1,0),(1,0,0),(0,0,-1)), ((0,-1,0),(1,0,0),(0,0,1))]:
        at = lambda a, b: turn(add(mul(n, .5), add(mul(u, a-.5), mul(v, b-.5))), yaw, pitch, roll)
        N = turn(n, yaw, pitch, roll)
        if dot(N, sub((0, 0, 5), at(.5, .5))) <= 0: continue
        k = .55*(1 - max(0, min(1, dot(N, LIGHT)*1.2)))
        quad = lambda a0, b0, a1, b1, c: poly([P(at(a0, b0)), P(at(a1, b0)), P(at(a1, b1)), P(at(a0, b1))], shade(c, k))
        out.append(quad(0, 0, 1, 1, color))
        if n[1] == 0: out += [quad(0, b0, 1, b1, c) for b0, b1, c in bands]
    return ''.join(out)

def solar():
    o = [rect(0, 0, 1200, 760, INK2)]
    for i in range(70):
        x, y, s = (i*337+61) % 1190, (i*i*53+i*97+20) % 750, 3 + i % 4
        o.append(rect(x, y, s, s, [WHITE, PINK, YELLOW][i % 3], 0, 'opacity=".75"'))
    orbit = lambda r: f'<ellipse cx="430" cy="350" rx="{r}" ry="{r*.36:.0f}" transform="rotate(-10 430 350)" fill="none" stroke="#7a5ca6" stroke-width="3"/>'
    o += [orbit(r) for r in (300, 450, 610, 790)]
    o.append(cube(610, 130, 58, CORAL, .3, .5))
    o.append(cube(430, 350, 270, YELLOW, .7, .42, ((.12, .24, '#ffb000'), (.56, .64, '#ffb000'))))
    o.append(cube(745, 340, 84, PINK, .9, .4, ((.35, .55, WHITE),)))
    o.append(cube(985, 180, 118, GREEN, .5, .45, ((0, .3, BLUE), (.62, .78, WHITE))))
    o.append(cube(1095, 100, 34, LILAC, .8, .4))
    # gyűrűs bolygó: hátsó ív, kocka, első ív
    rot = 'transform="rotate(-14 880 565)"'
    ring = lambda sweep: f'<path d="M690 565A190 52 0 0 {sweep} 1070 565" fill="none" stroke="{YELLOW}" stroke-width="20" {rot}/>'
    o += [ring(1), cube(880, 560, 178, CORAL, .55, .4, ((.2, .34, PINK), (.52, .6, WHITE), (.74, .9, PINK))), ring(0)]
    o.append(cube(150, 590, 96, WHITE, .4, .5, ((.3, .5, LILAC),)))
    save('naprendszer', 1200, 760, o)


# ---------- Snake: a kígyó görgetésre végigjárja az útvonalat ----------
# Az útvonal minden mezője előre meg van rajzolva, a site.js csak azt dönti el, melyik látszik.
def snake():
    C, o = 60, [rect(0, 0, 1200, 780, INK), rect(600, 0, 600, 780, INK2)]
    o += [circle(x*C, y*C, 3, INK3) for x in range(1, 20) for y in range(1, 13)]
    def block(x, y, c, d=12):
        X, Y, s = x*C+4, y*C+4, C-8
        return poly([(X, Y+s), (X+s, Y+s), (X+s, Y), (X+s+d, Y+d), (X+s+d, Y+s+d), (X+d, Y+s+d)], shade(c, .5)) + rect(X, Y, s, s, c)
    walls = [(3, 8), (4, 8), (5, 8), (5, 9), (5, 10), (13, 1), (13, 2), (14, 2), (15, 2), (16, 9), (17, 9), (17, 8)]
    traps, lives = [(9, 2), (18, 3), (9, 10)], [(2, 11), (16, 11)]
    foods = [(17, 5), (13, 10), (8, 8), (11, 3)]      # egyszerre egy látszik, az evés után jön a következő
    route = [(2, 2)]
    for x, y in ((2, 4), (7, 4), (7, 6), (12, 6), (12, 5), (18, 5), (18, 10), (11, 10), (11, 8), (7, 8), (7, 13), (7, 14), (11, 14)):   # töréspontok; a 13. sortól felül folytatódik
        while route[-1] != (x, y):
            a, b = route[-1]
            route.append((a + (x > a) - (x < a), b + (y > b) - (y < b)))
    route = [(x, y % 13) for x, y in route]
    assert len(set(route)) == len(route) and not set(route) & set(walls + traps + lives)
    assert [f in route for f in foods] == [True, True, True, False]
    REST = 17      # ennyiedik mezőn áll a fej, ha nincs animáció
    things = [(x, y, LILAC, '') for x, y in walls] + [(x, y, BLUE, '') for x, y in traps] + [(x, y, GREEN, '') for x, y in lives]
    things += [(x, y, PINK, f'data-food="{route.index((x, y)) if (x, y) in route else -1}"' + (' class="off"' if i else '')) for i, (x, y) in enumerate(foods)]
    things += [(x, y, CORAL if x < 10 else YELLOW, f'data-cell="{i}"' + (' class="off"' if i > REST else '')) for i, (x, y) in enumerate(route)]
    for x, y, c, attr in sorted(things, key=lambda t: t[1]*100 + t[0]): o.append(f'<g {attr}>{block(x, y, c)}</g>' if attr else block(x, y, c))
    hx, hy = route[REST]
    o.append(f'<g class="face" transform="translate({hx*C} {hy*C})">{rect(36, 12, 13, 13, INK)}{rect(36, 36, 13, 13, INK)}</g>')
    inline('snake', 1200, 780, 'Snake-pálya: a kígyó színt vált a zónahatáron, körülötte falak, csapdák és életek', o)


# ---------- Widget alkalmazás: görgetésre darabokból összeálló programablak ----------
# Ez közvetlenül az index.html-be kerül, mert a részeit a site.css mozgatja (.widget .part).
def widget():
    def part(start, x, y, turn, *shapes):
        """start: a kártya beérkezésének mely pontján indul; x, y, turn: honnan és milyen szögből érkezik"""
        return f'<g class="part" style="--s:{start};--x:{x};--y:{y};--a:{turn}">{"".join(shapes)}</g>'
    o = [rect(0, 0, 1200, 780, CORAL, 40), path('M810 0H1160Q1200 0 1200 40V313A250 250 0 0 1 810 0Z', PINK), path('M0 553A190 190 0 0 1 270 780H40Q0 780 0 740Z', shade(CORAL, .18))]
    o.append(part(.66, -270, 20, -14, '<g transform="rotate(8 985 520)">', path('M880 360H1030L1100 430V690H880Z', WHITE), poly([(1030, 360), (1100, 430), (1030, 430)], LILAC),   # adatok.txt
                  *(rect(912, 464 + i*42, w, 15, c, 7) for i, (w, c) in enumerate(((150, INK), (112, CORAL), (138, INK), (90, GREEN)))), '</g>'))
    o += [rect(104, 104, 776, 600, shade(CORAL, .45), 28), rect(80, 80, 800, 600, INK, 28), rect(80, 80, 800, 64, INK3, 28), rect(80, 116, 800, 28, INK3)]
    o += [circle(118 + i*34, 112, 10, c) for i, c in enumerate((CORAL, YELLOW, GREEN))]
    o.append(part(.34, -420, -260, -38, rect(116, 180, 300, 62, WHITE, 10), rect(136, 203, 120, 16, INK, 8), rect(268, 194, 5, 34, CORAL)))      # névmező
    for x, pick, start, dx, turn in ((456, 1, .38, 60, 24), (660, 3, .42, 420, 46)):                            # szaklisták
        rows = [(rect(x+8, 190 + i*41, 168, 37, GREEN, 8) if i == pick else '') + rect(x+22, 202 + i*41, w, 13, INK if i == pick else LILAC, 6) for i, w in enumerate((92, 116, 74, 104))]
        o.append(part(start, dx, -400, turn, rect(x, 180, 184, 180, WHITE, 10), *rows))
    for i, (c, dx, dy, turn) in enumerate(((YELLOW, -400, 60, -80), (PINK, -330, 330, 65), (GREEN, -150, 480, -50))):
        o.append(part(round(.44 + i*.04, 2), dx, dy, turn, rect(116 + i*104, 282, 88, 56, c, 12), rect(138 + i*104, 304, 44, 12, INK, 6)))
    o.append(part(.4, 60, 480, 10, rect(116, 394, 728, 250, WHITE, 12), rect(806, 408, 20, 222, LILAC, 10), rect(806, 408, 20, 96, INK3, 10)))   # tanárok listája
    for i, (c, w, subj) in enumerate(((CORAL, 150, (GREEN, YELLOW)), (GREEN, 196, (PINK,)), (BLUE, 124, (YELLOW, CORAL)))):
        y, s = 408 + i*76, .52 + i*.05
        bg = rect(126, y, 660, 70, '#f1e9f6', 10) if i == 1 else ''
        o.append(part(round(s, 2), -250, 40 + i*50, -12, bg, circle(168, y+26, 13, c), path(f'M144 {y+60}Q146 {y+42} 168 {y+42}Q190 {y+42} 192 {y+60}Z', c), rect(216, y+27, w, 16, INK, 8)))
        o += [part(round(s + .04 + k*.03, 2), 520 - k*60, 90*(i-1), 70 - k*130, rect(470 + k*146, y+18, 130, 34, t, 17)) for k, t in enumerate(subj)]
    o.append(part(.68, 330, 200, 40, path('M800 590L800 706L830 680L850 726L876 714L855 670L894 667Z', WHITE, f'stroke="{INK}" stroke-width="10" stroke-linejoin="round"')))
    inline('widget', 1200, 780, 'Programablak névmezővel, szaklistákkal és tanárok listájával, mellette egy szövegfájl', o)


# ---------- Leépítések: kiürített asztal ----------
def layoffs():
    o = [rect(0, 0, 1200, 800, PINK)]
    for i, h in enumerate([520, 455, 400, 300, 225, 150]):     # fogyó oszlopok
        o.append(rect(150 + i*158, 640-h, 112, h, mix(PINK, CORAL, .32)))
    o += [rect(0, 640, 1200, 160, CORAL), poly([(200, 640), (1010, 640), (1090, 700), (280, 700)], shade(CORAL, .3))]
    # üres forgószék
    o += [line('M800 600V690M800 690L715 728M800 690L885 728M800 690V735', INK, 18)]
    o += [circle(x, y, 15, INK) for x, y in ((712, 738), (888, 738), (800, 748))]
    o += [path('M735 290Q738 262 768 262H862Q892 262 889 292L874 470Q872 490 852 490H756Q738 490 737 470Z', INK),
          path('M735 290Q738 262 768 262H800Q772 266 774 300L782 490H756Q738 490 737 470Z', INK3),
          line('M806 480V560', INK, 22), rect(695, 540, 220, 54, INK, 27), rect(695, 540, 190, 24, INK3, 12),
          line('M705 548V450H742', INK, 14), line('M905 548V450H880', INK, 14)]
    # növény, lámpa, képkeret a dobozban
    o += [line('M392 420C386 350 392 300 384 236', '#1d8a63', 10)]
    for d, c in (('M388 330C330 326 296 290 292 236C350 240 386 274 388 330Z', GREEN), ('M390 300C388 240 420 200 474 188C482 244 450 292 390 300Z', '#22a478'),
                 ('M385 246C346 222 336 178 354 134C396 160 408 204 385 246Z', GREEN), ('M392 390C440 392 474 364 484 318C432 312 398 340 392 390Z', GREEN)): o.append(path(d, c))
    o += ['<g transform="rotate(9 555 370)">', rect(490, 290, 130, 160, INK), rect(504, 304, 102, 132, YELLOW), circle(555, 352, 24, CORAL), path('M513 436Q515 386 555 386Q595 386 597 436Z', CORAL), '</g>']
    K = '#e9a64a'
    o += [poly([(290, 430), (660, 430), (610, 400), (340, 400)], shade(K, .55)), rect(290, 430, 370, 250, K), poly([(560, 430), (660, 430), (660, 680), (560, 680)], shade(K, .2)),
          poly([(290, 430), (560, 430), (530, 486), (246, 486)], mix(K, WHITE, .3)), poly([(560, 430), (660, 430), (706, 480), (606, 486)], shade(K, .08)),
          rect(388, 560, 84, 26, shade(K, .6), 13)]
    save('leepitesek', 1200, 800, o)


# ---------- Készlethiány: félig üres ruhaállvány ----------
def stockout():
    o = [rect(0, 0, 1200, 800, YELLOW), rect(0, 660, 1200, 140, CORAL), f'<ellipse cx="600" cy="704" rx="490" ry="26" fill="{shade(CORAL, .3)}"/>']
    o += [line('M180 690V150M1020 690V150', INK, 20), line('M130 696H230M970 696H1070', INK, 20), line('M136 150H1064', INK, 20), line('M180 610H1020', INK, 12)]
    def hanger(x, c=INK, dash=''):
        return path(f'M{x} 204V188C{x+24} 180 {x+20} 146 {x} 146C{x-10} 146 {x-16} 152 {x-16} 160M{x} 204L{x-78} 252H{x+78}Z', 'none', f'stroke="{c}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round" {dash}')
    def tee(x, c, stripes=None):
        d = f'M{x-34} 222Q{x} 256 {x+34} 222L{x+78} 246L{x+112} 340L{x+72} 356L{x+64} 330V520H{x-64}V330L{x-72} 356L{x-112} 340L{x-78} 246Z'
        s = hanger(x) + path(d, c)
        if stripes: s += ''.join(rect(x-64, y, 128, 22, stripes) for y in (360, 410, 460))
        return s + poly([(x+30, 340), (x+64, 330), (x+64, 520), (x+38, 520)], shade(c, .5), 'opacity=".35"')
    def gone(x):   # szaggatott körvonal = elfogyott
        d = f'M{x-34} 222Q{x} 256 {x+34} 222L{x+78} 246L{x+104} 330L{x+72} 346L{x+64} 330V520H{x-64}V330L{x-72} 346L{x-104} 330L{x-78} 246Z'
        return hanger(x) + path(d, 'none', f'stroke="{INK}" stroke-width="6" stroke-dasharray="16 14" stroke-linecap="round"')
    dress = hanger(850) + path('M816 222Q850 262 884 222L916 246L900 350L956 570H744L800 350L784 246Z', GREEN) + poly([(880, 350), (900, 350), (956, 570), (906, 570)], shade(GREEN, .35)) + rect(797, 344, 106, 20, INK)
    at = lambda s, x0, x: f'<g transform="translate({x - x0*.86:.0f} 21) scale(.86)">{s}</g>'
    o += [at(tee(355, CORAL), 355, 295), at(gone(520), 520, 500), at(gone(690), 690, 705), at(dress, 850, 905)]
    o += ['<g transform="translate(65 40) rotate(14 640 330)">', path('M604 300L640 276L676 300V398H604Z', WHITE), circle(640, 304, 8, INK), line('M624 336L656 372M656 336L624 372', CORAL, 11), '</g>']
    save('keszlethiany', 1200, 800, o)


# ---------- Felmérés: dashboard monitoron ----------
def survey():
    o = [rect(0, 0, 1200, 800, INK2), rect(0, 660, 1200, 140, INK)]
    o += [poly([(530, 570), (670, 570), (690, 690), (510, 690)], LILAC), poly([(530, 570), (670, 570), (675, 600), (525, 600)], shade(LILAC, .4)), rect(440, 682, 320, 24, WHITE, 12)]
    o += [rect(230, 90, 740, 490, INK, 26), rect(230, 90, 740, 490, 'none', 26, f'stroke="{INK3}" stroke-width="6"'), rect(256, 116, 688, 438, '#f6f1fa', 8)]
    o += [rect(276, 136, 300, 230, WHITE, 12), rect(596, 136, 328, 230, YELLOW, 12), rect(276, 386, 400, 148, INK, 12), rect(696, 386, 228, 148, PINK, 12)]
    for i, h in enumerate((70, 112, 92, 150, 176)): o.append(rect(300 + i*52, 346-h, 36, h, [CORAL, PINK, GREEN, YELLOW, INK][i], 5))
    r, a, c = 58, 0, 2*math.pi*58
    for part, col in ((.45, INK), (.3, CORAL), (.25, WHITE)):
        o.append(f'<circle cx="690" cy="251" r="{r}" fill="none" stroke="{col}" stroke-width="36" stroke-dasharray="{part*c:.1f} {c:.1f}" transform="rotate({a*360-90:.1f} 690 251)"/>'); a += part
    for i, col in enumerate((INK, CORAL, WHITE)): o += [rect(796, 206 + i*38, 20, 20, col, 4), rect(826, 210 + i*38, (76, 54, 64)[i], 12, INK, 6)]
    o += [path('M296 514V474L366 446L436 462L506 420L576 436L656 404V514Z', INK3), line('M296 474L366 446L436 462L506 420L576 436L656 404', GREEN, 8), circle(656, 404, 10, YELLOW)]
    for i, w in enumerate((180, 132, 96)): o += [rect(720, 410 + i*38, 180, 22, WHITE, 11), rect(720, 410 + i*38, w, 22, CORAL, 11)]
    # bögre és növény
    o += [line('M1078 600C1112 600 1112 652 1074 650', WHITE, 14), path('M1000 580H1080V672Q1080 690 1062 690H1018Q1000 690 1000 672Z', WHITE), rect(1000, 606, 80, 22, CORAL)]
    for d, col in (('M150 600C70 570 50 500 74 430C136 462 164 530 150 600Z', GREEN), ('M150 600C146 520 180 452 236 430C250 510 216 570 150 600Z', '#22a478'), ('M150 604C116 530 122 440 156 384C192 446 188 536 150 604Z', GREEN)): o.append(path(d, col))
    o += [path('M98 594H204L190 690H112Z', CORAL), rect(90, 584, 122, 26, shade(CORAL, .25), 6)]
    save('felmeres', 1200, 800, o)


# ---------- Kerékpár ----------
def bike():
    G2, G3 = '#22a478', '#17805d'
    o = [rect(0, 0, 1200, 800, GREEN), circle(850, 230, 130, YELLOW), path('M0 470Q240 300 520 450T1200 380V800H0Z', G2), path('M0 560Q300 470 640 550T1200 520V800H0Z', G3), rect(0, 668, 1200, 132, INK)]
    o += [rect(40 + i*200, 728, 110, 12, YELLOW, 6) for i in range(6)]
    def tree(x, y, s, c): return rect(x-6*s, y, 12*s, 90*s, INK) + poly([(x, y-150*s), (x+62*s, y+30*s), (x-62*s, y+30*s)], c) + poly([(x, y-150*s), (x+62*s, y+30*s), (x+8*s, y+30*s)], shade(c, .22))
    o += [tree(130, 440, 1.1, YELLOW), tree(240, 470, .8, CORAL), tree(1080, 420, 1.2, CORAL), tree(980, 465, .75, YELLOW)]
    R, F, y = 400, 806, 530
    for x in (R, F):
        o += [line(''.join(f'M{x} {y}L{x+136*math.cos(k*math.pi/7):.1f} {y+136*math.sin(k*math.pi/7):.1f}' for k in range(14)), LILAC, 3),
              circle(x, y, 142, 'none', f'stroke="{INK}" stroke-width="18"'), circle(x, y, 128, 'none', f'stroke="{WHITE}" stroke-width="7"')]
    o += [line(f'M{R} {y}L578 548M{R} {y}L528 338', CORAL, 16), line('M578 548L516 298M528 338L738 332M578 548L748 372', CORAL, 24),
          line(f'M728 296L752 384Q764 440 {F} {y}', WHITE, 18), line('M728 300L752 384', CORAL, 26),
          line('M516 298L506 262', INK, 12), path('M446 250Q500 232 572 246Q580 262 556 266L500 274Q458 276 446 250Z', INK),
          line('M728 296L718 254L786 244Q830 246 822 290Q814 316 784 310', INK, 15),
          line(f'M{R} 512L578 512M{R} 548L578 584', INK, 5), circle(R, y, 22, YELLOW), circle(F, y, 16, YELLOW),
          circle(578, 548, 40, YELLOW), circle(578, 548, 22, shade(YELLOW, .3)), line('M544 484L612 612', INK, 13), line('M520 484H566M590 612H636', INK, 15)]
    save('kerekpar', 1200, 800, o)


if __name__ == '__main__':
    for draw in (chess, fullerene, solar, snake, widget, layoffs, stockout, survey, bike): draw()
