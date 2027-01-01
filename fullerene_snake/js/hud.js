// Oldalsó panelek. Csak megjelenít: minden adat a WASM állapotából jön.
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};

const PHASES = { Placement: 'Lerakási fázis', Movement: 'Mozgási fázis', GameOver: 'Játék vége' };
const REASONS = {
  annihilation: 'Az ellenfél minden kígyója megsemmisült.',
  paralysis: 'Mozgásképtelenség: csak 1 hosszú kígyók maradtak.',
  passivity: 'Hat lépés telt el harapás nélkül, 1–1 kígyóval. A hosszabb kígyó dönt.',
  stuck: 'A soron lévő játékosnak nem maradt szabályos lerakása.',
};
const PENTAGON = '<svg viewBox="0 0 16 16" role="img" aria-label="Ötszöget érint"><path d="M8 1l7 5.2-2.7 8.3H3.7L1 6.2z" fill="#3f8fc0"/></svg>';

const INVENTORY_RULE = 'Négy, ötszöget érintő kígyó kell 1, 2, 3 és 4 hosszal, hurok és elágazás nélkül.';

export const reasonText = ({ reason, inventory }) => {
  if (reason !== 'inventory') return REASONS[reason] ?? '';
  const who = inventory[0] ? 'Játékos 2 lerakása' : inventory[1] ? 'Játékos 1 lerakása' : 'Mindkét játékos lerakása';
  return `${who} szabálytalan. ${INVENTORY_RULE}`;
};

export class Hud {
  constructor({ onLoad, onPass, onOption, onSnake, isPentagon }) {
    this.isPentagon = isPentagon;
    document.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => onLoad(b.dataset.load)));
    $('pass').addEventListener('click', onPass);
    $('opt-numbers').addEventListener('change', (e) => onOption('numbers', e.target.checked));
    $('opt-wire').addEventListener('change', (e) => onOption('wire', e.target.checked));
    for (const p of [1, 2]) {
      $(`snakes-${p}`).addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) onSnake(Number(b.dataset.id));
      });
    }
  }

  render(state, sel, prompt, alert) {
    const over = state.phase === 'GameOver', placing = state.phase === 'Placement';
    $('phase').textContent = PHASES[state.phase] + (state.sandbox ? ', egyszereplős teszt' : '');
    const shown = over ? state.winner : state.player;
    $('turn-chip').className = `chip ${shown === 1 ? 'p1' : shown === 2 ? 'p2' : ''}`;
    $('turn-name').textContent = over
      ? (state.winner === 1 || state.winner === 2 ? `Játékos ${state.winner} nyert` : state.winner === 3 ? 'Döntetlen' : 'Nincs győztes')
      : `Játékos ${state.player}`;
    $('prompt').textContent = prompt;
    $('prompt').classList.toggle('alert', !!alert);
    $('pass').hidden = !state.mustPass;

    $('turn-count').textContent = placing ? `${state.turn} / 20` : state.turn;
    $('passive-box').hidden = placing;
    $('passive').textContent = `${state.movesSinceLastBite} / 6`;
    $('passive').classList.toggle('hot', state.movesSinceLastBite >= 6);
    $('left-box').hidden = !placing;
    $('remaining').textContent = `${state.remaining[0]} + ${state.remaining[1]}`;
    $('remaining').title = 'Játékos 1 + Játékos 2';

    if (!sel) $('thread').textContent = 'Nincs kijelölés';
    else {
      const last = sel.path.length - 1;
      $('thread').replaceChildren(...(sel.stage === 'target'
        ? sel.path.map((t, i) => el('span', { className: i === 0 || i === last ? 'key' : '' },
          i === 0 ? el('small', {}, 'Fej ') : i === last ? el('small', {}, 'Farok ') : '', String(t)))
        : [['Fej', sel.head], ['Nyak', sel.neck], ['Farok', sel.tail]].map(([name, v]) =>
          el('span', { className: v ? 'key' : '' }, el('small', {}, `${name} `), v ? String(v) : '?'))));
    }

    for (const p of [1, 2]) {
      const own = state.snakes.filter((s) => s.owner === p).sort((a, b) => a.id - b.id);
      $(`snakes-${p}`).replaceChildren(...(own.length ? own : [null]).map((s) => {
        if (!s) return el('li', { className: 'empty' }, 'Nincs kígyó a táblán');
        const b = el('button', { type: 'button', className: [sel?.id === s.id && 'selected', s.isAnomaly && 'sick'].filter(Boolean).join(' ') });
        b.dataset.id = s.id;
        const touches = s.tiles.some(this.isPentagon);
        const name = el('span', {}, `#${s.id}, hossz ${s.tiles.length}`);
        if (touches) name.insertAdjacentHTML('beforeend', PENTAGON);
        b.append(name, s.isAnomaly ? el('span', { className: 'sick-tag' }, 'Anomália') : '',
          el('span', { className: 'tiles' }, (s.isAnomaly ? s.tiles : s.path).join(s.isAnomaly ? ', ' : ' – ')));
        if (touches !== s.touchesPentagon) {
          b.append(el('span', { className: 'tiles' }, `A motor touchesPentagon jelzője eltér: ${s.touchesPentagon}`));
        }
        return el('li', {}, b);
      }));
    }

    $('result').hidden = !over;
    if (over) {
      $('result-title').textContent = $('turn-name').textContent;
      $('result-reason').textContent = reasonText(state);
    }
    $('legend').hidden = sel?.stage !== 'target';
  }

  hover(text) {
    if ($('hover').textContent !== text) $('hover').textContent = text;
  }

  clearLog() {
    $('log').replaceChildren();
  }

  log(number, player, text) {
    const chip = el('i', { className: `chip ${player ? `p${player}` : 'none'}` });
    $('log').append(el('li', {}, el('span', {}, number ? String(number) : ''), chip, el('span', {}, text)));
    while ($('log').childElementCount > 400) $('log').firstChild.remove();
    $('log').scrollTop = $('log').scrollHeight;
  }

  check(report) {
    $('check').textContent = report.ok
      ? `Topológia ellenőrizve: ${report.matched} / 210 él egyezik a C++ gráffal`
      : `Topológiai hiba: ${report.matched} / 210 él egyezik`;
    $('check').classList.toggle('bad', !report.ok);
  }
}
