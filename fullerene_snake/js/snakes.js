// Kígyók megjelenítése. A test egy folytonos, a gömbre simuló cső a Hamilton-út mentén. Az 1 hosszú
// (mozgásképtelen) kígyó rövid, szem nélküli test, az Y-anomália csomópontokból és hidakból áll.
// Minden geometria előre lefoglalt, animáció közben csak a csúcsok íródnak át.
import * as THREE from 'three';
import { sub, mul, add, dot, norm } from './geometry.js';
import { RADIUS } from './board.js';

export const PLAYER_COLORS = {
  1: { base: '#ff9500', dark: '#a8480a', light: '#ffd888' },
  2: { base: '#a524cf', dark: '#4f0b78', light: '#eba2ff' },
};
const MAX_SNAKES = 20, MAX_TILES = 12, RINGS_PER_TILE = 11, SIDES = 16;
const MAX_RINGS = (MAX_TILES + 1) * RINGS_PER_TILE + 1;
const BODY = 0.9, FLAT = 0.84, OVERHANG = 0.3;
const EDGE_RISE = 0.23; // a lapok széle ennyivel van messzebb a középponttól, mint a közepük

export const MOVE_MS = 180;
const SETTLE_MS = 170;

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const overshoot = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

const surface = (s) => RADIUS + EDGE_RISE * (0.5 - 0.5 * Math.cos(2 * Math.PI * s));

// Catmull-Rom a középpont-irányokon, a végeken lineáris továbbvezetéssel, a gömbre vetítve.
function along(ctrl, s, out) {
  const n = ctrl.length;
  const at = (i) => {
    if (i < 0) return [0, 1, 2].map((k) => 2 * ctrl[0][k] - ctrl[1][k]);
    if (i >= n) return [0, 1, 2].map((k) => 2 * ctrl[n - 1][k] - ctrl[n - 2][k]);
    return ctrl[i];
  };
  const i = Math.max(0, Math.min(n - 2, Math.floor(s))), t = s - i;
  const p0 = at(i - 1), p1 = ctrl[i], p2 = ctrl[i + 1], p3 = at(i + 2);
  for (let k = 0; k < 3; k++) {
    const m1 = (p2[k] - p0[k]) / 2, m2 = (p3[k] - p1[k]) / 2;
    if (t < 0) out[k] = p1[k] + m1 * t;
    else if (t > 1) out[k] = p2[k] + m2 * (t - 1);
    else {
      const t2 = t * t, t3 = t2 * t;
      out[k] = (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[k] + (t3 - t2) * m2;
    }
  }
  const l = Math.hypot(out[0], out[1], out[2]);
  out[0] /= l; out[1] /= l; out[2] /= l;
  return out;
}

// A test vastagsága az út mentén: ízenként domború, a farok felé elvékonyodik.
function profile(from, to, size) {
  const s0 = from - OVERHANG * 0.5, s1 = to + OVERHANG;
  const taper = Math.min(1.25, Math.max(0.5, s1 - s0));
  const radius = (s) => {
    const toTail = s1 - s, bulge = 1 + 0.11 * Math.cos(2 * Math.PI * (s - from));
    const tail = toTail < taper ? 0.2 + 0.8 * Math.sin((toTail / taper) * Math.PI / 2) : 1;
    const cap = toTail < 0.05 ? Math.sqrt(Math.max(0, 1 - (1 - toTail / 0.05) ** 2)) : 1;
    return Math.max(0.001, BODY * size * bulge * tail * cap);
  };
  return { s0, s1, radius };
}
const bodyCentre = (s, r) => surface(s) + r * FLAT * 0.86;

// Újraírható cső-geometria.
class Tube {
  constructor(rings, sides, withColor) {
    this.sides = sides;
    const count = rings * (sides + 1), geo = new THREE.BufferGeometry();
    const attr = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.pos = attr('position', 3);
    this.nor = attr('normal', 3);
    this.extra = withColor ? attr('color', 3) : attr('aFlow', 1);
    const index = [];
    for (let r = 0; r < rings - 1; r++) for (let k = 0; k < sides; k++) {
      const a = r * (sides + 1) + k, b = a + sides + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
    geo.setIndex(index);
    this.geometry = geo;
  }

  // radius(s), lift(s): a cső középvonalának magassága; shade(s, up, i): szín vagy folyamkoordináta
  write(ctrl, s0, s1, rings, radius, lift, flat, shade) {
    const { pos, nor, sides } = this;
    const c = [0, 0, 0], e = [0, 0, 0], f = [0, 0, 0], h = 0.02;
    let i = 0;
    for (let r = 0; r < rings; r++) {
      const s = s0 + ((s1 - s0) * r) / (rings - 1);
      along(ctrl, s, c);
      along(ctrl, s - h, e);
      along(ctrl, s + h, f);
      let tx = f[0] - e[0], ty = f[1] - e[1], tz = f[2] - e[2];
      const step = Math.hypot(tx, ty, tz);
      tx /= step; ty /= step; tz /= step;
      const sx = ty * c[2] - tz * c[1], sy = tz * c[0] - tx * c[2], sz = tx * c[1] - ty * c[0];
      const rad = radius(s), centre = lift(s, rad);
      const slope = (radius(Math.min(s1, s + h)) - radius(Math.max(s0, s - h))) / (step * RADIUS);
      const lean = Math.max(-3, Math.min(3, slope));
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, side = Math.sin(a), up = Math.cos(a);
        const w = rad * side, u = centre + rad * flat * up;
        pos.array[i * 3] = c[0] * u + sx * w;
        pos.array[i * 3 + 1] = c[1] * u + sy * w;
        pos.array[i * 3 + 2] = c[2] * u + sz * w;
        const nu = up / flat;
        let nx = sx * side + c[0] * nu - tx * lean, ny = sy * side + c[1] * nu - ty * lean, nz = sz * side + c[2] * nu - tz * lean;
        const nl = Math.hypot(nx, ny, nz);
        nor.array[i * 3] = nx / nl; nor.array[i * 3 + 1] = ny / nl; nor.array[i * 3 + 2] = nz / nl;
        shade(s, up, i);
        i++;
      }
    }
    pos.needsUpdate = nor.needsUpdate = this.extra.needsUpdate = true;
    this.geometry.setDrawRange(0, (rings - 1) * sides * 6);
  }
}

// Fej: lapított, orr felé keskenyedő forma szemekkel, egyetlen csúcsszínezett geometriában (+z az előre).
function headGeometry(owner, withEyes) {
  const colors = PLAYER_COLORS[owner], pos = [], nor = [], col = [];
  const put = (geo, paint) => {
    const g = geo.toNonIndexed(), p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const c = paint(p.getX(i), p.getY(i), p.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    geo.dispose();
    g.dispose();
  };
  const base = new THREE.Color(colors.base), dark = new THREE.Color(colors.dark), light = new THREE.Color(colors.light);
  const skull = new THREE.SphereGeometry(1, 30, 20), p = skull.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const jaw = 1 + 0.2 * Math.exp(-((z + 0.25) ** 2) / 0.18) - 0.34 * Math.max(0, z) ** 1.6;
    p.setXYZ(i, x * 1.14 * jaw, y * 0.8 * (1 - 0.3 * Math.max(0, z)), z * 1.5 + 0.1);
  }
  skull.computeVertexNormals();
  const tmp = new THREE.Color();
  put(skull, (x, y, z) => {
    tmp.copy(base);
    if (y < -0.18) tmp.copy(light);
    else if (y > 0.3) tmp.lerp(dark, 0.85 * Math.max(0, 1 - Math.abs(x) * 2.6) * Math.max(0, 1 - Math.abs(z - 0.1) * 0.8));
    return tmp;
  });
  const white = new THREE.Color('#ffffff'), black = new THREE.Color('#0b0b12');
  if (withEyes) for (const side of [-1, 1]) {
    put(new THREE.SphereGeometry(0.33, 16, 12).translate(side * 0.66, 0.5, 0.62), () => white);
    put(new THREE.SphereGeometry(0.2, 14, 10).translate(side * 0.78, 0.6, 0.79), () => black);
    put(new THREE.SphereGeometry(0.06, 8, 6).translate(side * 0.8, 0.75, 0.93), () => white);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

function tongueGeometry() {
  // villás nyelv, lapos háromszögekből
  const w = 0.07, v = [
    [-w, 0, 0], [w, 0, 0], [w, 0, 0.6], [-w, 0, 0], [w, 0, 0.6], [-w, 0, 0.6],
    [-w, 0, 0.6], [0.02, 0, 0.6], [-0.24, 0.05, 1], [-0.02, 0, 0.6], [w, 0, 0.6], [0.24, 0.05, 1],
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
  return geo.translate(0, -0.1, 1.42);
}

export class SnakeView {
  constructor(tiles) {
    this.tiles = tiles;
    this.group = new THREE.Group();
    this.items = [];
    this.ghosts = [];
    this.move = null;
    this.selected = null;
    this.thread = null;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const heads = { 1: headGeometry(1, true), 2: headGeometry(2, true) };
    const tongue = tongueGeometry();
    const tongueMat = new THREE.MeshBasicMaterial({ color: '#d1123f', side: THREE.DoubleSide });
    this.headGeometries = heads;
    this.eyelessGeometries = { 1: headGeometry(1, false), 2: headGeometry(2, false) };
    this.slots = Array.from({ length: MAX_SNAKES }, () => {
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.08 });
      const tube = new Tube(MAX_RINGS, SIDES, true);
      const body = new THREE.Mesh(tube.geometry, material);
      const head = new THREE.Mesh(heads[1], material);
      const tongueMesh = new THREE.Mesh(tongue, tongueMat);
      head.add(tongueMesh);
      for (const m of [body, head]) {
        m.castShadow = m.receiveShadow = true;
        m.visible = m.frustumCulled = false;
        this.group.add(m);
      }
      head.matrixAutoUpdate = false;
      return { tube, body, head, tongue: tongueMesh, material };
    });

    // Hidak és csomópontok példányosítva; a híd íve az origóra (gömbközépre) van modellezve.
    const arc = (r) => {
      const a = 0.2115, pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = -a + (2 * a * i) / 10, h = surface(i / 10) + BODY * 0.5;
        pts.push(new THREE.Vector3(Math.sin(t) * h, Math.cos(t) * h, 0));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, r, 12);
    };
    const instanced = (geo, max, options) => {
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.08, ...options }), max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color());
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    const dome = new THREE.SphereGeometry(1, 24, 16);
    this.sickLinks = instanced(arc(BODY * 0.72), 80, { emissive: '#ff2a00' });
    this.sickNodes = instanced(dome, 40, { emissive: '#ff2a00' });
    this.ghostNodes = instanced(dome, 8, { emissive: '#ff3020', emissiveIntensity: 0.7 });

    this.threadTube = new Tube(MAX_RINGS, 8, false);
    this.threadMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { uTime: { value: 0 }, uLength: { value: 1 } },
      vertexShader: `attribute float aFlow; varying float vFlow;
        void main() { vFlow = aFlow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      // a fénylő impulzusok a fejtől a farok felé futnak
      fragmentShader: `uniform float uTime; uniform float uLength; varying float vFlow;
        void main() {
          float wave = fract(vFlow - uTime * 1.3);
          float pulse = smoothstep(0.55, 1.0, wave);
          float fade = 1.0 - 0.45 * clamp(vFlow / uLength, 0.0, 1.0);
          gl_FragColor = vec4(mix(vec3(1.0, 0.97, 0.72), vec3(1.0), pulse), (0.5 + 0.5 * pulse) * fade);
          #include <colorspace_fragment>
        }`,
    });
    this.threadMesh = new THREE.Mesh(this.threadTube.geometry, this.threadMaterial);
    this.threadMesh.frustumCulled = this.threadMesh.visible = false;
    this.group.add(this.threadMesh);
  }

  // A motor állapotának átvétele. event: az utolsó művelet eredménye (animációhoz), vagy null.
  sync(snakes, event = null, now = performance.now()) {
    const previous = this.items;
    const known = new Map(previous.map((i) => [i.id, i]));
    const sameTiles = (a, b) => a.tiles.length === b.tiles.length && a.tiles.every((t) => b.tiles.includes(t));
    this.items = snakes.map((s) => ({
      id: s.id, owner: s.owner, tiles: s.tiles, path: s.path, sick: s.isAnomaly, settle: 0,
    }));
    this.move = null;
    this.ghosts = [];
    if (!event || this.reduced) { this.dirty = true; return; }

    const isMove = event.target !== undefined;
    if (isMove) {
      const owner = known.get(event.snake).owner;
      this.move = {
        id: event.snake, owner, path: event.path, target: event.target, type: event.type, start: now,
        // a fúzióban beolvadó kígyók a lépés végéig a régi alakjukban látszanak
        partners: previous.filter((i) => event.fused.includes(i.id)),
      };
    }
    const removed = isMove ? (event.victim >= 0 ? event.target : null) : event.removed;
    if (removed != null) {
      const owner = previous.find((i) => i.tiles.includes(removed))?.owner ?? 1;
      this.ghosts.push({ tile: removed, owner, start: now });
    }
    for (const item of this.items) {
      const old = known.get(item.id);
      if (old && sameTiles(old, item)) continue;
      const moved = isMove && item.id === event.snake;
      if (moved && !event.fused.length) continue;
      item.settle = now + (moved ? MOVE_MS : 0);
    }
    this.dirty = true;
  }

  select(id, showThread) {
    this.selected = id;
    this.thread = showThread ? id : null;
    this.dirty = true;
  }

  // Mező -> a test által lefedett érintőirányok (a mezőszámok elhelyezéséhez).
  occupancy() {
    const map = new Map();
    for (const item of this.items) {
      for (const t of item.tiles) {
        const d = this.tiles[t].dir;
        const toward = (n) => { const v = this.tiles[n].dir; return norm(sub(v, mul(d, dot(v, d)))); };
        const dirs = this.tiles[t].neighbors.filter((n) => item.tiles.includes(n)).map(toward);
        if (item.tiles.length === 1) { const a = toward(this.tiles[t].neighbors[0]); dirs.push(a, mul(a, -1)); }
        else if (dirs.length === 1) dirs.push(mul(dirs[0], -1));
        map.set(t, dirs);
      }
    }
    return map;
  }

  // A testek gömbökkel közelített metszése, hogy ferde rálátásnál is a kígyóra kattintsunk, ne a mögötte lévő lapra.
  pick(origin, dir) {
    let best = null;
    const test = (c, r, tile) => {
      const ox = origin.x - c[0], oy = origin.y - c[1], oz = origin.z - c[2];
      const b = ox * dir.x + oy * dir.y + oz * dir.z;
      const disc = b * b - (ox * ox + oy * oy + oz * oz - r * r);
      if (disc < 0) return;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && (!best || t < best.distance)) best = { tile, distance: t };
    };
    for (const item of this.items) {
      for (const t of item.tiles) test(mul(this.tiles[t].dir, RADIUS + BODY * 0.7), BODY * 1.15, t);
      for (let i = 0; i + 1 < item.path.length; i++) {
        const a = this.tiles[item.path[i]].dir, b = this.tiles[item.path[i + 1]].dir;
        for (const [k, tile] of [[0.3, item.path[i]], [0.7, item.path[i + 1]]]) {
          test(mul(norm(add(mul(a, 1 - k), mul(b, k))), RADIUS + BODY * 0.8), BODY * 0.9, tile);
        }
      }
    }
    return best;
  }

  get animating() {
    return this.dirty || !!this.move || this.ghosts.length > 0 || this.items.some((i) => i.settle);
  }

  get pulsing() {
    return this.thread != null || this.items.some((i) => i.sick);
  }

  update(now) {
    const pulse = 0.5 + 0.5 * Math.sin(now / 190);
    this.sickLinks.material.emissiveIntensity = this.sickNodes.material.emissiveIntensity = 0.12 + 0.75 * pulse;
    this.threadMaterial.uniforms.uTime.value = (now / 1000) % 1000;
    if (!this.animating) return;
    this.dirty = false;

    let move = this.move, u = 0;
    if (move) {
      u = (now - move.start) / MOVE_MS;
      if (u >= 1) move = this.move = null;
      else u = ease(Math.max(0, u));
    }
    this.sickLinks.count = this.sickNodes.count = this.ghostNodes.count = 0;
    let slot = 0;
    const dirs = (path) => path.map((t) => this.tiles[t].dir);

    if (move) {
      for (const p of move.partners) slot = this.#drawItem(p, slot, 1);
      const old = dirs(move.path), goal = this.tiles[move.target].dir;
      if (move.type === 'Step') {
        this.#drawTube(this.slots[slot++], move, [goal, ...old], 1 - u, old.length - u);
      } else {
        old[0] = norm(add(mul(old[0], 1 - u), mul(goal, u)));
        this.#drawTube(this.slots[slot++], move, old, 0, old.length - 1);
      }
    }
    for (const item of this.items) {
      if (move && item.id === move.id) continue;
      let size = 1;
      if (item.settle) {
        const t = (now - item.settle) / SETTLE_MS;
        if (t >= 1) item.settle = 0;
        else size = 0.72 + 0.28 * overshoot(Math.max(0, t));
      }
      slot = this.#drawItem(item, slot, size);
    }
    for (; slot < MAX_SNAKES; slot++) this.slots[slot].body.visible = this.slots[slot].head.visible = false;

    this.ghosts = this.ghosts.filter((g) => now - g.start < MOVE_MS + 60);
    for (const g of this.ghosts) {
      const t = (now - g.start) / (MOVE_MS + 60);
      this.#node(this.ghostNodes, g.tile, g.owner, 1.15 * (1 - t) + 0.01, t * 1.4);
    }

    const active = !move && this.items.find((i) => i.id === this.thread);
    this.threadMesh.visible = !!active && active.path.length > 1;
    if (this.threadMesh.visible) {
      const ctrl = dirs(active.path), flow = this.threadTube.extra.array, end = ctrl.length - 1;
      this.threadMaterial.uniforms.uLength.value = end;
      const { radius } = profile(0, end, 1);
      this.threadTube.write(ctrl, 0.34, end + 0.15, end * RINGS_PER_TILE + 1, () => 0.1,
        (s) => bodyCentre(s, radius(s)) + radius(s) * FLAT + 0.04, 1,
        (s, up, i) => { flow[i] = s; });
    }
    for (const m of [this.sickLinks, this.sickNodes, this.ghostNodes]) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  #drawItem(item, slot, size) {
    if (item.sick) {
      for (const t of item.tiles) this.#node(this.sickNodes, t, item.owner, 1.12 * size, 0);
      this.#eachEdge(item.tiles, (a, b) => this.#link(this.sickLinks, a, b, item.owner));
      return slot;
    }
    if (item.tiles.length === 1) {
      const t = this.tiles[item.tiles[0]];
      this.#drawTube(this.slots[slot], item, [t.dir, this.tiles[t.neighbors[0]].dir], 0, 0, size);
      return slot + 1;
    }
    const ctrl = item.path.map((t) => this.tiles[t].dir);
    this.#drawTube(this.slots[slot], item, ctrl, 0, ctrl.length - 1, size);
    return slot + 1;
  }

  #eachEdge(tiles, fn) {
    for (const a of tiles) for (const b of this.tiles[a].neighbors) if (a < b && tiles.includes(b)) fn(a, b);
  }

  #drawTube(slot, item, ctrl, from, to, size = 1) {
    const { tube, body, head, material } = slot;
    const colors = PLAYER_COLORS[item.owner];
    const base = new THREE.Color(colors.base), dark = new THREE.Color(colors.dark), light = new THREE.Color(colors.light);
    const { s0, s1, radius } = profile(from, to, size);
    const rings = Math.min(MAX_RINGS, Math.ceil((s1 - s0) * RINGS_PER_TILE) + 6);
    const arr = tube.extra.array;
    tube.write(ctrl, s0, s1, rings, radius, bodyCentre, FLAT, (s, up, i) => {
      const band = 0.5 + 0.5 * Math.cos(2 * Math.PI * (s - from) * 2);
      const top = Math.max(0, up - 0.25) / 0.75;
      const k = up < -0.15 ? 0 : 0.9 * top * Math.min(1, band * band * 1.6);
      const c = up < -0.15 ? light : base;
      arr[i * 3] = c.r + (dark.r - c.r) * k;
      arr[i * 3 + 1] = c.g + (dark.g - c.g) * k;
      arr[i * 3 + 2] = c.b + (dark.b - c.b) * k;
    });
    body.visible = true;
    const p = along(ctrl, s0 + 0.05, [0, 0, 0]), q = along(ctrl, s0 + 0.12, [0, 0, 0]);
    const up = new THREE.Vector3(...p), forward = new THREE.Vector3(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    forward.addScaledVector(up, -forward.dot(up)).normalize();
    const right = new THREE.Vector3().crossVectors(up, forward);
    const active = item.id === this.selected;
    const scale = BODY * size * (active ? 1.16 : 1);
    head.matrix.makeBasis(right, up, forward).scale(new THREE.Vector3(scale, scale, scale))
      .setPosition(up.clone().multiplyScalar(surface(s0 + 0.05) + scale * 0.74));
    head.matrixWorldNeedsUpdate = true;
    // az 1 hosszú kígyó nem léphet, ezért nincs szeme
    head.geometry = (item.tiles?.length === 1 ? this.eyelessGeometries : this.headGeometries)[item.owner];
    head.visible = true;
    slot.tongue.visible = active;
    material.emissive.set(active ? colors.base : '#000');
    material.emissiveIntensity = active ? 0.13 : 0;
  }

  #node(mesh, tile, owner, size, rise) {
    const d = this.tiles[tile].dir, r = BODY * size;
    const up = new THREE.Vector3(...d), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    const m = new THREE.Matrix4().compose(up.multiplyScalar(RADIUS + r * 0.66 + rise), q, new THREE.Vector3(r * 1.2, r * 0.9, r * 1.2));
    mesh.setMatrixAt(mesh.count, m);
    mesh.setColorAt(mesh.count++, new THREE.Color(PLAYER_COLORS[owner].base));
  }

  #link(mesh, a, b, owner) {
    const p = new THREE.Vector3(...this.tiles[a].dir), q = new THREE.Vector3(...this.tiles[b].dir);
    const y = p.clone().add(q).normalize(), x = q.clone().sub(p), half = x.length() / 2;
    x.normalize();
    const m = new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y));
    m.scale(new THREE.Vector3(half / Math.sin(0.2115), 1, 1));
    mesh.setMatrixAt(mesh.count, m);
    mesh.setColorAt(mesh.count++, new THREE.Color(PLAYER_COLORS[owner].base));
  }
}
