// A 72 lapkából álló gömb: geometria, kiemelések, mezőszámok, élszomszédsági drótváz, kijelölés.
// Minden buffer egyszer jön létre; játék közben csak a szín- és pozícióadatok íródnak felül.
import * as THREE from 'three';
import { sub, add, mul, dot, cross, norm } from './geometry.js';

export const RADIUS = 10;
const GAP = 0.16, BEVEL = 0.17, BEVEL_DEPTH = 0.13, DEPTH = 0.75;

const HEX = new THREE.Color('#7fd3f2');
const PENT = new THREE.Color('#3488b8');

// Konvex sokszög párhuzamos behúzása d távolsággal.
function inset(vertices, normal, d) {
  const n = vertices.length;
  const inward = vertices.map((v, k) => norm(cross(sub(vertices[(k + 1) % n], v), normal)));
  const c = mul(vertices.reduce(add), 1 / n);
  const lines = inward.map((dir, k) => {
    const i = dot(dir, sub(c, vertices[k])) < 0 ? mul(dir, -1) : dir;
    return { i, offset: dot(i, vertices[k]) + d };
  });
  return vertices.map((_, k) => {
    const a = lines[(k + n - 1) % n], b = lines[k];
    // metszéspont: x = p*a.i + q*b.i + normal*h
    const ab = dot(a.i, b.i), det = 1 - ab * ab, h = dot(normal, vertices[0]);
    const p = (a.offset - b.offset * ab) / det, q = (b.offset - a.offset * ab) / det;
    return add(add(mul(a.i, p), mul(b.i, q)), mul(normal, h));
  });
}

function upVector(n) {
  const up = Math.abs(n[1]) > 0.985 ? [0, 0, -1] : [0, 1, 0];
  return norm(sub(up, mul(n, dot(up, n))));
}

export class Board {
  constructor(tiles) {
    this.tiles = tiles;
    this.group = new THREE.Group();
    this.#buildTiles();
    this.#buildRims();
    this.#buildNumbers();
    this.#buildWireframe();

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(RADIUS * 0.957, 64, 48),
      new THREE.MeshStandardMaterial({ color: '#15212d', roughness: 0.9 }),
    );
    core.receiveShadow = true;
    this.group.add(core);
  }

  #buildTiles() {
    const pos = [], nor = [], shade = [];
    this.range = [null];
    // az oldalfalak lefelé sötétednek, így a hézag minden szögből elválasztja a mezőket
    const quad = (a, b, c, d, n, upper, lower) => {
      for (const p of [a, b, c, a, c, d]) { pos.push(...p); nor.push(...n); }
      shade.push(upper, upper, lower, upper, lower, lower);
    };
    for (const t of this.tiles.slice(1)) {
      const first = pos.length / 3;
      const outer = inset(t.vertices.map((v) => mul(v, RADIUS)), t.dir, GAP);
      const top = inset(outer, t.dir, BEVEL);
      const shoulder = outer.map((v) => mul(v, 1 - BEVEL_DEPTH / RADIUS));
      const bottom = outer.map((v) => mul(v, 1 - DEPTH / RADIUS));
      const n = top.length, c = mul(t.dir, RADIUS);
      for (let k = 0; k < n; k++) {
        const m = (k + 1) % n;
        for (const p of [c, top[m], top[k]]) { pos.push(...p); nor.push(...t.dir); shade.push(1); }
        const mid = mul(add(outer[k], outer[m]), 0.5);
        const side = norm(sub(mid, mul(t.dir, dot(mid, t.dir))));
        quad(top[k], top[m], shoulder[m], shoulder[k], norm(add(side, mul(t.dir, 0.9))), 1, 0.8);
        quad(shoulder[k], shoulder[m], bottom[m], bottom[k], side, 0.5, 0.06);
      }
      this.range.push([first, pos.length / 3]);
      t.top = top;
      t.center = c;
      t.up = upVector(t.dir);
      t.right = cross(t.up, t.dir);
    }
    this.shade = new Float32Array(shade);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    this.color = new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3);
    this.color.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', this.color);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.72, metalness: 0,
    }));
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);

    this.now = this.tiles.map((t) => t && (t.pentagon ? PENT : HEX).clone());
    this.goal = this.now.map((c) => c && c.clone());
    for (let id = 1; id <= 72; id++) this.#paint(id);
  }

  #paint(id) {
    const [a, b] = this.range[id], c = this.now[id], arr = this.color.array;
    for (let i = a; i < b; i++) {
      const k = this.shade[i];
      arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
    }
    this.color.needsUpdate = true;
  }

  // Célkeretek: lapkánként egy sokszöggyűrű, alfával kapcsolva.
  #buildRims() {
    const pos = [];
    this.rimRange = [null];
    for (const t of this.tiles.slice(1)) {
      const first = pos.length / 3;
      const lift = (v) => add(v, mul(t.dir, 0.03));
      const outer = t.top.map(lift), inner = inset(outer, t.dir, 0.26), n = outer.length;
      for (let k = 0; k < n; k++) {
        const m = (k + 1) % n;
        for (const p of [outer[k], inner[k], outer[m], outer[m], inner[k], inner[m]]) pos.push(...p);
      }
      this.rimRange.push([first, pos.length / 3]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.rimColor = new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 4), 4);
    this.rimColor.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', this.rimColor);
    this.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    })));
  }

  #buildNumbers() {
    const COLS = 9, ROWS = 8, CELL = 256;
    const canvas = document.createElement('canvas');
    canvas.width = COLS * CELL;
    canvas.height = ROWS * CELL;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0c2a44';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${CELL * 0.62}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
    const pos = new Float32Array(72 * 12), uv = [], index = [];
    for (let id = 1; id <= 72; id++) {
      const col = (id - 1) % COLS, row = Math.floor((id - 1) / COLS);
      const x = (col + 0.5) * CELL, y = (row + 0.5) * CELL;
      ctx.fillText(id, x, y);
      // fejjel lefelé is létező számnak látszó azonosítók
      if ([6, 9, 19, 61].includes(id)) {
        const w = ctx.measureText(id).width;
        ctx.fillRect(x - w / 2, y + CELL * 0.27, w, CELL * 0.045);
      }
      const u0 = col / COLS, u1 = (col + 1) / COLS, v1 = 1 - row / ROWS, v0 = 1 - (row + 1) / ROWS;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      const i = (id - 1) * 4;
      index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const geo = new THREE.BufferGeometry();
    this.numberPos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.numberPos);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(index);
    this.numbers = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.8,
    }));
    this.numbers.frustumCulled = false;
    this.group.add(this.numbers);
    this.placeNumbers(new Map());
  }

  // occupied: Map(mező -> a test által használt irányok). Foglalt mezőn a szám a legszabadabb szélre húzódik.
  placeNumbers(occupied) {
    const arr = this.numberPos.array;
    for (let id = 1; id <= 72; id++) {
      const t = this.tiles[id], busy = occupied.get(id);
      let size = 1.05, c = t.center;
      if (busy) {
        let best = -Infinity, dir = null;
        const free = [...t.vertices.map((v) => norm(sub(v, t.dir))),
          ...t.neighbors.map((_, k) => norm(sub(mul(add(t.vertices[k], t.vertices[(k + 1) % t.vertices.length]), 0.5), t.dir)))];
        for (const d of free) {
          const clearance = Math.min(Math.PI, ...busy.map((b) => Math.acos(Math.min(1, Math.max(-1, dot(b, d))))));
          const score = Math.min(clearance, 1.5) - 0.05 * dot(d, t.up);
          if (score > best) { best = score; dir = d; }
        }
        size = 0.66;
        c = add(c, mul(dir, t.pentagon ? 1.4 : 1.72));
      }
      c = add(c, mul(t.dir, 0.02));
      const r = mul(t.right, size), u = mul(t.up, size);
      const corners = [sub(sub(c, r), u), sub(add(c, r), u), add(add(c, r), u), add(sub(c, r), u)];
      corners.forEach((p, k) => arr.set(p, ((id - 1) * 4 + k) * 3));
    }
    this.numberPos.needsUpdate = true;
  }

  // Középpont -> közös él felezőpontja -> középpont, a C++ edgeNeighbors listákból.
  #buildWireframe() {
    const pos = [];
    for (const t of this.tiles.slice(1)) {
      t.neighbors.forEach((_, k) => {
        const mid = mul(add(t.vertices[k], t.vertices[(k + 1) % t.vertices.length]), RADIUS / 2);
        pos.push(...mul(t.center, 1.006), ...mul(mid, 1.006));
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.wireframe = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#d4145a' }));
    this.wireframe.visible = false;
    this.group.add(this.wireframe);
  }

  // marks: Map(mező -> { fill, mix, rim, rimAlpha })
  setMarks(marks) {
    const c = new THREE.Color();
    for (let id = 1; id <= 72; id++) {
      const m = marks.get(id);
      this.goal[id].copy(this.tiles[id].pentagon ? PENT : HEX);
      if (m?.fill) this.goal[id].lerp(c.set(m.fill), m.mix ?? 1);
      const [a, b] = this.rimRange[id];
      c.set(m?.rim ?? '#000');
      const alpha = m?.rim ? m.rimAlpha ?? 1 : 0;
      for (let i = a; i < b; i++) this.rimColor.setXYZW(i, c.r, c.g, c.b, alpha);
    }
    this.rimColor.needsUpdate = true;
    this.fading = true;
  }

  // true, amíg színátmenet fut
  update(dt) {
    if (!this.fading) return false;
    const k = 1 - Math.exp(-dt / 45);
    this.fading = false;
    for (let id = 1; id <= 72; id++) {
      const a = this.now[id], b = this.goal[id];
      const d = Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
      if (d === 0) continue;
      if (d < 0.004) a.copy(b);
      else { a.lerp(b, k); this.fading = true; }
      this.#paint(id);
    }
    return true;
  }

  // Sugár és konvex test metszése: a 72 félsík levágása pontos, és nem függ a háromszögszámtól.
  pick(origin, dir) {
    let near = -Infinity, far = Infinity, id = null;
    for (let i = 1; i <= 72; i++) {
      const n = this.tiles[i].dir;
      const den = n[0] * dir.x + n[1] * dir.y + n[2] * dir.z;
      const dist = RADIUS - (n[0] * origin.x + n[1] * origin.y + n[2] * origin.z);
      if (Math.abs(den) < 1e-9) { if (dist < 0) return null; continue; }
      const t = dist / den;
      if (den < 0) { if (t > near) { near = t; id = i; } } else if (t < far) far = t;
    }
    return near <= far && near > 0 ? { tile: id, distance: near } : null;
  }
}
