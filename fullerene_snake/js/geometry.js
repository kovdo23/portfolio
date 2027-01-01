// A 72 lapú Goldberg-poliéder (GP(2,1), T = 7) előállítása és illesztése a C++ FullereneGrid-hez.
// Nincs three.js függés, ezért Node alatt is futtatható (tests/run.mjs).

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a) => mul(a, 1 / Math.hypot(a[0], a[1], a[2]));

function rotate(v, axis, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
}

function tangentBasis(n) {
  const u = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
  return [u, cross(n, u)];
}

// 12 ikozaéder-csúcs + minden csúcs körül 5 hatszögközéppont.
// Az (1,0) rácsszomszéd iránya elfordul a (2,1) ötszög irányához képest; az előjel adja a poliéder
// kiralitását (GP(2,1) vagy a tükörképe, GP(1,2)). Ikozaéder-szimmetria mellett a 60 hatszögnek csak
// két szabad paramétere van (elfordulás, távolság); a síkrács 19,1 és 24,0 foka helyett az itteni
// értékek adják a legszabályosabb hatszögeket (az élhosszak szórása 1% alatt).
const TWIST = 0.395;
const REACH = 0.37;

function tileDirections(chirality) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const pentagons = [];
  for (const a of [-1, 1]) for (const b of [-phi, phi]) {
    pentagons.push(norm([0, a, b]), norm([a, b, 0]), norm([b, 0, a]));
  }
  const edge = Math.atan(2);

  const hexagons = [];
  for (const p of pentagons) for (const q of pentagons) {
    if (Math.abs(Math.acos(Math.min(1, Math.max(-1, dot(p, q)))) - edge) > 1e-6) continue;
    const toward = norm(sub(q, mul(p, dot(p, q))));
    const dir = rotate(toward, p, chirality * TWIST);
    hexagons.push(add(mul(p, Math.cos(REACH)), mul(dir, Math.sin(REACH))));
  }
  return [...pentagons, ...hexagons];
}

// Minden lap az érintősík x·n = 1 többi 71 síkkal levágott darabja. Így a lapok pontosan síkok,
// az élszomszédság pedig magából a testből adódik, nem távolságküszöbből.
function cutFace(i, dirs) {
  const n = dirs[i];
  const [u, v] = tangentBasis(n);
  const S = 2;
  // edge[k]: melyik lap vágta a k. csúcsból induló élt (-1: a kiinduló négyzet)
  let poly = [[S, S], [-S, S], [-S, -S], [S, -S]].map(([a, b]) => ({
    p: add(n, add(mul(u, a), mul(v, b))), edge: -1,
  }));
  for (let j = 0; j < dirs.length; j++) {
    if (j === i || dot(n, dirs[j]) < 0.3) continue;
    const side = poly.map(({ p }) => dot(p, dirs[j]) - 1);
    if (side.every((d) => d <= 1e-9)) continue;
    const next = [];
    for (let k = 0; k < poly.length; k++) {
      const m = (k + 1) % poly.length;
      const a = poly[k], b = poly[m], da = side[k], db = side[m];
      const hit = () => add(a.p, mul(sub(b.p, a.p), da / (da - db)));
      if (da <= 0) {
        next.push(a);
        if (db > 0) next.push({ p: hit(), edge: j });
      } else if (db <= 0) {
        next.push({ p: hit(), edge: a.edge });
      }
    }
    poly = next;
  }
  // A kiinduló négyzet kívülről nézve az óramutatóval ellentétes; a motor listái óramutató szerintiek.
  const cw = poly.slice().reverse();
  return {
    dir: n,
    // vertices[k] -> vertices[k+1] az az él, amelyen túl neighbors[k] van
    vertices: cw.map((c) => c.p),
    neighbors: cw.map((_, k) => cw[(k + 1) % cw.length].edge),
  };
}

export function buildPolyhedron(chirality) {
  const dirs = tileDirections(chirality);
  return dirs.map((_, i) => cutFace(i, dirs));
}

// Orientált BFS: a C++ 1-es ötszögéből indul, és minden átlépett élnél a két óramutató szerinti
// szomszédlistát egymáshoz igazítja. Mivel az orientáció végig rögzített, az illesztés egyértelmű.
function match(faces, grid) {
  const start = faces.findIndex((f) => f.neighbors.length === 5);
  const faceOf = new Map([[1, start]]);
  const shiftOf = new Map([[1, 0]]);
  const used = new Set([start]);
  const queue = [1];
  while (queue.length) {
    const id = queue.shift();
    const ids = grid.neighbors(id);
    const face = faces[faceOf.get(id)];
    if (ids.length !== face.neighbors.length) return null;
    for (let k = 0; k < ids.length; k++) {
      const f = face.neighbors[(k + shiftOf.get(id)) % ids.length];
      if (faceOf.has(ids[k])) {
        if (faceOf.get(ids[k]) !== f) return null;
        continue;
      }
      if (used.has(f)) return null;
      const back = grid.neighbors(ids[k]).indexOf(id);
      const faceBack = faces[f].neighbors.indexOf(faceOf.get(id));
      const size = faces[f].neighbors.length;
      if (back < 0 || faceBack < 0) return null;
      faceOf.set(ids[k], f);
      shiftOf.set(ids[k], (faceBack - back + size) % size);
      used.add(f);
      queue.push(ids[k]);
    }
  }
  return faceOf.size === 72 ? { faceOf, shiftOf } : null;
}

// grid: { isPentagon(id), neighbors(id) } - a WASM modulból.
// Eredmény: tiles[1..72] = { id, pentagon, dir, vertices, neighbors }, ahol neighbors[k] a C++ lista
// k. eleme, és a hozzá tartozó él vertices[k] -> vertices[k+1].
export function buildBoard(grid) {
  for (const chirality of [1, -1]) {
    const faces = buildPolyhedron(chirality);
    const m = match(faces, grid);
    if (!m) continue;
    const idOf = new Map([...m.faceOf].map(([id, f]) => [f, id]));
    const tiles = [null];
    for (let id = 1; id <= 72; id++) {
      const face = faces[m.faceOf.get(id)];
      const n = face.neighbors.length;
      const at = (k) => (k + m.shiftOf.get(id)) % n;
      tiles.push({
        id,
        pentagon: n === 5,
        dir: face.dir,
        vertices: face.vertices.map((_, k) => face.vertices[at(k)]),
        neighbors: face.neighbors.map((_, k) => idOf.get(face.neighbors[at(k)])),
      });
    }
    orient(tiles);
    return { tiles, chirality };
  }
  throw new Error('A 3D poliéder nem illeszthető a C++ FullereneGrid gráfjára.');
}

// Az 1-es ötszög kerül ferdén előre-felülre, hogy ne a kamera pólusára essen.
function orient(tiles) {
  const from = tiles[1].dir, to = norm([0, 0.55, 1]);
  const axis = norm(cross(from, to));
  const angle = Math.acos(dot(from, to));
  for (const t of tiles.slice(1)) {
    t.dir = rotate(t.dir, axis, angle);
    t.vertices = t.vertices.map((v) => rotate(v, axis, angle));
  }
}

// Független ellenőrzés a kész táblán: a közös éleket a csúcsok koordinátáiból keresi meg,
// nem az illesztés során használt szomszédlistákból.
export function validateBoard(tiles, grid) {
  const errors = [];
  const key = (p) => p.map((x) => Math.round(x * 1e5)).join();
  const edges = new Map();
  let pentagons = 0;
  for (let id = 1; id <= 72; id++) {
    const t = tiles[id];
    if (t.pentagon) pentagons++;
    if (t.pentagon !== grid.isPentagon(id)) errors.push(`${id}: eltérő mezőtípus`);
    const n = t.vertices.length;
    for (let k = 0; k < n; k++) {
      const e = [key(t.vertices[k]), key(t.vertices[(k + 1) % n])].sort().join('|');
      if (!edges.has(e)) edges.set(e, []);
      edges.get(e).push(id);
    }
  }
  const geometric = new Set();
  for (const pair of edges.values()) {
    if (pair.length !== 2) errors.push(`nem pontosan két lap osztozik egy élen: ${pair}`);
    else geometric.add(pair.sort((a, b) => a - b).join('-'));
  }
  const engine = new Set();
  for (let id = 1; id <= 72; id++) {
    for (const n of grid.neighbors(id)) engine.add([id, n].sort((a, b) => a - b).join('-'));
  }
  const matched = [...engine].filter((e) => geometric.has(e)).length;
  for (const e of engine) if (!geometric.has(e)) errors.push(`C++ él hiányzik a 3D-ből: ${e}`);
  for (const e of geometric) if (!engine.has(e)) errors.push(`3D él hiányzik a C++-ból: ${e}`);

  // Körüljárás: a C++ lista sorrendje kívülről nézve óramutató járása szerinti-e a 3D középpontokból mérve.
  let oriented = 0;
  for (let id = 1; id <= 72; id++) {
    const c = tiles[id].dir, ns = grid.neighbors(id);
    const turn = (a, b) => {
      const pa = norm(sub(a, mul(c, dot(a, c)))), pb = norm(sub(b, mul(c, dot(b, c))));
      return Math.atan2(-dot(cross(pa, pb), c), dot(pa, pb));
    };
    const angles = ns.map((n, k) => turn(tiles[n].dir, tiles[ns[(k + 1) % ns.length]].dir));
    const total = angles.reduce((s, a) => s + a, 0);
    if (angles.every((a) => a > 0) && Math.abs(total - 2 * Math.PI) < 1e-6) oriented++;
    else errors.push(`${id}: a szomszédlista körüljárása nem óramutató szerinti`);
  }
  return {
    ok: errors.length === 0 && matched === 210 && geometric.size === 210,
    faces: tiles.length - 1, pentagons, hexagons: tiles.length - 1 - pentagons,
    vertices: new Set(tiles.slice(1).flatMap((t) => t.vertices.map(key))).size,
    engineEdges: engine.size, geometricEdges: geometric.size, matched, oriented, errors,
  };
}
