// Three.js jelenet, kamera, fények és egérkezelés. Csak akkor rajzol, ha változott valami.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

const CLICK_SLOP = 5; // px: ennél nagyobb elmozdulás már kameraforgatás

export class Stage {
  constructor(canvas, { onClick, onHover }) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    room.dispose?.();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(32, 1, 1, 200);
    this.camera.position.set(0, 9, 45);
    this.scene.add(this.camera);
    this.#lights();

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true, dampingFactor: 0.09, enablePan: false, rotateSpeed: 0.85,
      minDistance: 20, maxDistance: 90, minPolarAngle: 0, maxPolarAngle: Math.PI,
    });
    this.controls.addEventListener('change', () => { this.dirty = this.rehover = true; });
    this.controls.addEventListener('start', () => { this.flight = null; });

    this.ray = new THREE.Raycaster();
    this.#pointer(onClick, onHover);
    new ResizeObserver(() => this.#resize()).observe(canvas.parentElement);
    this.#resize();
  }

  // Hárompontos világítás a kamerához rögzítve, így a gömb felénk néző oldala mindig jól látszik.
  #lights() {
    const light = (color, power, x, y, z) => {
      const l = new THREE.DirectionalLight(color, power);
      l.position.set(x, y, z);
      // a célpont a kamera terében a gömb közepe; a távolságot a render() tartja karban
      this.camera.add(l, l.target);
      return l;
    };
    this.key = light('#fff6ea', 2.3, -16, 22, 0);
    const fill = light('#e6f1ff', 1.1, 14, -20, 0);
    const rim = light('#ffffff', 0.9, 4, 16, 0);
    this.rig = [[this.key, 20], [fill, 10], [rim, -24]];
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.radius = 4;
    this.key.shadow.normalBias = 0.05;
    this.key.shadow.bias = -0.0005;
    Object.assign(this.key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 5, far: 60 });
  }

  #resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keskeny nézetben a vízszintes látószög a szűk keresztmetszet
    this.camera.fov = w >= h ? 32 : 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(16)) * h / w));
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  #pointer(onClick, onHover) {
    const c = this.canvas;
    let down = null, pointers = 0;
    const rayAt = (e) => {
      const r = c.getBoundingClientRect();
      this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
      return this.ray.ray;
    };
    c.addEventListener('pointerdown', (e) => {
      pointers++;
      down = e.button === 0 && pointers === 1 ? { x: e.clientX, y: e.clientY } : null;
    });
    c.addEventListener('pointermove', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP) {
        down = null;
        c.classList.add('dragging');
      }
      if (e.pointerType === 'mouse') { this.pointer = e; this.rehover = true; }
    });
    const release = () => { pointers = Math.max(0, pointers - 1); c.classList.remove('dragging'); };
    c.addEventListener('pointerup', (e) => {
      release();
      if (down) onClick(rayAt(e));
      down = null;
    });
    c.addEventListener('pointercancel', () => { release(); down = null; });
    c.addEventListener('pointerleave', () => { this.pointer = null; onHover(null); });
    // képkockánként legfeljebb egy lekérdezés; kameramozgás után az álló egér alatti mezőt is frissíti
    this.flushHover = () => {
      if (!this.rehover || !this.pointer || pointers) return;
      this.rehover = false;
      onHover(rayAt(this.pointer));
    };
  }

  // A kamera a megadott irány fölé fordul; húzással azonnal megszakítható.
  flyTo(dir) {
    const to = new THREE.Vector3(...dir).normalize();
    // a pólusok közelében az OrbitControls azimutja bizonytalan
    to.y = THREE.MathUtils.clamp(to.y, -0.9, 0.9);
    this.flight = { from: this.camera.position.clone().normalize(), to: to.normalize(), start: performance.now() };
  }

  frame(now, active) {
    this.flushHover();
    if (this.flight) {
      const t = Math.min(1, (now - this.flight.start) / 380), k = 1 - (1 - t) ** 3;
      const q = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(this.flight.from, this.flight.to), Math.max(0, k));
      const distance = this.camera.position.length();
      this.camera.position.copy(this.flight.from).applyQuaternion(q).multiplyScalar(distance);
      if (t >= 1) this.flight = null;
      this.dirty = true;
    }
    this.controls.update();
    if (!this.dirty && !active) return false;
    this.dirty = false;
    const d = this.camera.position.length();
    for (const [l, z] of this.rig) { l.position.z = z - d; l.target.position.z = -d; }
    this.renderer.render(this.scene, this.camera);
    return true;
  }
}
