// Vezérlő: a kattintásokat a WASM motor hívásaira fordítja. Szabály itt nincs, csak a választás menete.
import createSnakeModule from '../wasm/snake_wasm.js';
import { buildBoard, validateBoard, add } from './geometry.js';
import { Board } from './board.js';
import { SnakeView, PLAYER_COLORS } from './snakes.js';
import { Stage } from './scene.js';
import { Hud, reasonText } from './hud.js';

const COLORS = { step: '#ffe14a', nod: '#14e0c0', bite: '#f2303a', choice: '#ffffff' };

const wasm = await createSnakeModule({
  print: (line) => console.debug('[motor]', line),
  printErr: (line) => console.warn('[motor]', line),
});
const game = new wasm.SnakeGame();
const grid = { isPentagon: (id) => game.isPentagon(id), neighbors: (id) => game.edgeNeighbors(id) };

const { tiles } = buildBoard(grid);
const report = validateBoard(tiles, grid);
console[report.ok ? 'info' : 'error'](
  `[topológia] ${report.ok ? 'RENDBEN' : 'HIBA'}: ${report.faces} lap (${report.pentagons} ötszög, ${report.hexagons} hatszög), `
  + `${report.vertices} csúcs, ${report.matched}/210 él egyezik, ${report.oriented}/72 szomszédlista körüljárása helyes`,
  ...report.errors,
);

const board = new Board(tiles);
const view = new SnakeView(tiles);
const hud = new Hud({
  onLoad: load,
  onPass: pass,
  onOption: (name, on) => { (name === 'numbers' ? board.numbers : board.wireframe).visible = on; stage.dirty = true; },
  onSnake: focusSnake,
  isPentagon: grid.isPentagon,
});
const stage = new Stage(document.getElementById('view'), { onClick: (ray) => click(pick(ray)), onHover: (ray) => hover(ray && pick(ray)) });
stage.scene.add(board.group, view.group);
hud.check(report);

let state = null;     // game.getState()
let sel = null;       // { id, head, neck, tail, path, stage, options, targets }
let placements = null; // lerakásnál: Set a szabályos mezőkkel
let hovered = null;
let hint = null;      // egyszeri figyelmeztetés a következő műveletig

const snakeAt = (tile) => state.snakes.find((s) => s.tiles.includes(tile));

function pick(ray) {
  const a = board.pick(ray.origin, ray.direction), b = view.pick(ray.origin, ray.direction);
  return (b && (!a || b.distance < a.distance) ? b : a)?.tile ?? null;
}

// ---- Állapotfrissítés ----

function refresh(event = null) {
  state = game.getState();
  placements = state.phase === 'Placement' ? new Set(game.getValidPlacements(state.player)) : null;
  if (event) sel = null;
  view.sync(state.snakes, event);
  board.placeNumbers(view.occupancy());
  paint();
}

function paint() {
  view.select(sel?.id ?? null, sel?.stage === 'target');
  board.setMarks(marks());
  const [text, alert] = prompt();
  hud.render(state, sel, text, alert);
  document.getElementById('view').classList.toggle('clickable', hovered != null && actionable(hovered));
}

function load(kind) {
  if (kind === 'new') game.newGame();
  else if (kind === 'test') game.setupTestBoard();
  else game.loadPreset(Number(kind));
  sel = hint = null;
  refresh();
  hud.clearLog();
  hud.log(null, 0, {
    new: 'Új játék, lerakási fázis', test: 'Tesztpálya betöltve', 1: 'Tesztállás: hurok és anatómia',
    2: 'Tesztállás: harapás és kettészakadás', 3: 'Tesztállás: összeolvadás és Y-anomália',
  }[kind]);
  const focus = state.snakes.filter((s) => kind !== 'test' && s.tiles.length).flatMap((s) => s.tiles);
  stage.flyTo((focus.length ? focus : [1]).map((t) => tiles[t].dir).reduce(add));
}

// ---- Anatómia-választás: fej -> nyak -> farok, ahol csak egy lehetőség van, ott automatikusan ----

function select(id, clicked) {
  hint = null;
  const heads = game.getValidHeads(id);
  sel = { id, head: null, neck: null, tail: null, path: [], stage: 'head', options: heads, targets: [] };
  if (heads.includes(clicked)) sel.head = clicked;
  advance();
}

function advance() {
  const { id } = sel;
  const choose = (stageName, options) => {
    sel.stage = stageName;
    sel.options = options;
    if (options.length === 1) [sel[stageName]] = options;
    return sel[stageName] != null;
  };
  if (sel.head != null || choose('head', game.getValidHeads(id))) {
    if (sel.neck != null || choose('neck', game.getValidNecks(id, sel.head))) {
      if (sel.tail != null || choose('tail', game.getValidTails(id, sel.head, sel.neck))) {
        sel.stage = 'target';
        sel.options = [];
        sel.targets = game.getTargets(id, sel.head, sel.neck, sel.tail);
      }
    }
  }
  if (sel.head != null) {
    // választás közben az első folytatást mutatjuk, hogy a fej már a kijelölt mezőn legyen
    const neck = sel.neck ?? game.getValidNecks(id, sel.head)[0];
    const tail = sel.tail ?? game.getValidTails(id, sel.head, neck)[0];
    sel.path = game.lockPhysicalAnatomy(id, sel.head, neck, tail);
    state = game.getState();
    view.sync(state.snakes);
  }
  paint();
}

function deselect() {
  if (!sel && !hint) return;
  sel = hint = null;
  paint();
}

// ---- Műveletek ----

function click(tile) {
  if (!state) return;
  if (tile == null) return deselect();
  const snake = snakeAt(tile);

  if (state.phase === 'Placement') return place(tile);
  if (state.phase !== 'Movement') return undefined;

  if (state.mustHeal) {
    if (snake?.owner === state.player && snake.isAnomaly) return heal(tile, snake);
    return warn('Előbb gyógyítsd meg az anomáliás kígyódat: kattints egy lüktető ízére.');
  }
  if (sel) {
    const target = sel.targets.find((t) => t.tile === tile);
    if (target) return move(target);
    if (sel.stage !== 'target' && sel.options.includes(tile)) {
      sel[sel.stage] = tile;
      return advance();
    }
  }
  if (snake?.owner === state.player) {
    if (snake.tiles.length < 2) { sel = null; return warn('Az 1 hosszú kígyó nem mozoghat.'); }
    return select(snake.id, tile);
  }
  if (snake) return warn(sel?.stage === 'target' ? `A(z) ${tile}. mező ezzel a fejjel nem érhető el.` : 'Ez az ellenfél kígyója.');
  return deselect();
}

function warn(text) {
  hint = text;
  paint();
}

function commit(event) {
  hint = null;
  refresh(event);
  if (state.phase === 'GameOver') hud.log(null, 0, `Játék vége. ${reasonText(state)}`);
}

function place(tile) {
  const { turn, player } = state;
  const event = game.placeSegment(tile);
  if (!event.ok) {
    return warn(snakeAt(tile) ? `A(z) ${tile}. mező foglalt.` : `A(z) ${tile}. mező tiltott: ellenséges íz szomszédja (aura).`);
  }
  commit(event);
  hud.log(turn, player, `Lerakás: ${tile}${event.fused.length ? ', összeolvadás' : ''}`);
  if (state.phase === 'Movement') hud.log(null, 0, 'Mindkét készlet szabályos, indul a mozgás');
  return undefined;
}

function move(target) {
  const { turn, player } = state;
  const event = game.processMovement(sel.head, sel.neck, sel.tail, target.tile);
  if (!event.ok) return warn('A motor elutasította a lépést.');
  const head = event.path[0];
  const parts = [`${head} → ${event.target} ${event.type === 'Step' ? 'kúszás' : 'biccentés'}`];
  if (event.victim >= 0) parts.push(`harapás (#${event.victim})`);
  if (event.died.length) parts.push(`#${event.died[0]} elpusztult`);
  if (event.created.length) parts.push(`kettészakadt: új ${event.created.map((id) => `#${id}`).join(', ')}`);
  if (event.fused.length) parts.push(`összeolvadás (${event.fused.map((id) => `#${id}`).join(', ')})`);
  const before = new Set(state.snakes.filter((s) => s.isAnomaly).map((s) => s.id));
  commitAndLog(event, turn, player, parts, before);
  return undefined;
}

function heal(tile, snake) {
  const { turn, player } = state;
  const event = game.healAnomaly(tile);
  if (!event.ok) return warn('Ez az íz nem távolítható el.');
  event.removed = tile;
  const parts = [`Gyógyítás: ${tile} levágva (#${snake.id})`];
  if (event.created.length) parts.push(`szétvált: új ${event.created.map((id) => `#${id}`).join(', ')}`);
  commitAndLog(event, turn, player, parts, new Set());
  return undefined;
}

function commitAndLog(event, turn, player, parts, sickBefore) {
  const sick = game.getSnakes(false).filter((s) => s.isAnomaly && !sickBefore.has(s.id));
  for (const s of sick) parts.push(`Y-anomália (#${s.id})`);
  hud.log(turn, player, parts.join(', '));
  commit(event);
}

function pass() {
  const { turn, player } = state;
  if (!game.pass().ok) return;
  hud.log(turn, player, 'Passz, nincs szabályos lépés');
  sel = null;
  commit(null);
}

function focusSnake(id) {
  const snake = state.snakes.find((s) => s.id === id);
  if (!snake) return;
  stage.flyTo(snake.tiles.map((t) => tiles[t].dir).reduce(add));
  if (state.phase === 'Movement' && !state.mustHeal && snake.owner === state.player && snake.tiles.length > 1) select(id, null);
}

// ---- Visszajelzések ----

function prompt() {
  if (hint) return [hint, true];
  if (state.phase === 'GameOver') return [reasonText(state), false];
  if (state.phase === 'Placement') {
    return ['Kattints egy szabad mezőre az íz lerakásához. A szürkített mezők az ellenfél aurájában vannak.', false];
  }
  if (state.mustHeal) return ['Y-anomália! Kattints a lüktető kígyó egyik ízére a levágásához. Ebben a körben nem léphetsz.', true];
  if (state.mustPass) return ['Egyik kígyóddal sincs szabályos lépés.', false];
  if (!sel) return ['Kattints egy saját kígyó végére: az lesz a fej.', false];
  const ask = { head: 'Válassz fejet', neck: 'Válassz nyakat', tail: 'Válassz farkat' }[sel.stage];
  if (ask) return [`${ask} a fehéren jelölt ízek közül: ${sel.options.join(', ')}.`, false];
  if (!sel.targets.length) return ['Ezzel a fejjel nincs szabályos lépés. Kattints a kígyó másik végére.', true];
  return ['Kattints egy kiemelt célmezőre, vagy a kígyó másik végére a fej cseréjéhez.', false];
}

function actionable(tile) {
  if (!state || tile == null) return false;
  if (state.phase === 'Placement') return placements.has(tile);
  if (state.phase !== 'Movement') return false;
  const snake = snakeAt(tile);
  if (state.mustHeal) return snake?.owner === state.player && snake.isAnomaly;
  return (snake?.owner === state.player && snake.tiles.length > 1) || !!sel?.targets.some((t) => t.tile === tile);
}

function marks() {
  const m = new Map();
  const own = PLAYER_COLORS[state.player]?.base;
  if (placements) {
    for (let t = 1; t <= 72; t++) if (!placements.has(t) && !snakeAt(t)) m.set(t, { fill: '#7f8790', mix: 0.72 });
    if (hovered != null && !snakeAt(hovered)) {
      m.set(hovered, placements.has(hovered)
        ? { fill: own, mix: 0.45, rim: own }
        : { fill: '#7f8790', mix: 0.72, rim: COLORS.bite });
    }
    return m;
  }
  if (state.mustHeal) {
    for (const s of state.snakes) if (s.owner === state.player && s.isAnomaly) {
      for (const t of s.tiles) m.set(t, { fill: '#ff9a5c', mix: 0.7, rim: t === hovered ? '#ffffff' : COLORS.bite });
    }
    return m;
  }
  if (!sel) {
    if (hovered != null && actionable(hovered)) m.set(hovered, { fill: '#ffffff', mix: 0.55, rim: own });
    return m;
  }
  if (sel.stage !== 'target') {
    for (const t of sel.options) m.set(t, { fill: COLORS.choice, mix: 0.85, rim: t === hovered ? '#12212e' : own });
    return m;
  }
  for (const t of sel.targets) {
    const color = t.victim >= 0 ? COLORS.bite : t.type === 'Step' ? COLORS.step : COLORS.nod;
    m.set(t.tile, { fill: color, mix: t.victim >= 0 ? 0.85 : 1, rim: t.tile === hovered ? '#ffffff' : t.victim >= 0 ? '#8f0008' : null });
  }
  return m;
}

function hover(tile) {
  if (tile === hovered || !state) return;
  hovered = tile;
  board.setMarks(marks());
  document.getElementById('view').classList.toggle('clickable', actionable(tile));
  if (tile == null) return hud.hover('');
  const s = snakeAt(tile), t = sel?.targets.find((x) => x.tile === tile);
  const parts = [`${tile}. mező, ${tiles[tile].pentagon ? 'ötszög' : 'hatszög'}`];
  if (s) parts.push(`Játékos ${s.owner}, #${s.id} kígyó`);
  else if (placements && !placements.has(tile)) parts.push('tiltott (ellenséges aura)');
  if (t) parts.push([t.type === 'Step' ? 'kúszás' : 'biccentés', t.victim >= 0 && 'harapás', t.fuse && 'összeolvadás'].filter(Boolean).join(' + '));
  parts.push(`szomszédok: ${tiles[tile].neighbors.join(', ')}`);
  return hud.hover(parts.join(' · '));
}

addEventListener('keydown', (e) => { if (e.key === 'Escape') deselect(); });

// ---- Képkockák ----

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const active = view.animating || view.pulsing;
  view.update(now);
  const fading = board.update(Math.min(100, now - last));
  last = now;
  stage.frame(now, active || fading);
}

load('test');
requestAnimationFrame(frame);

// Konzolos teszteléshez
window.fulleren = { game, tiles, report, stage, board, view, click, getSelection: () => sel };
