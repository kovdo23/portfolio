/* Portfólió animációk, külső könyvtár nélkül. */
(() => {
	const $$ = (s, el = document) => [...el.querySelectorAll(s)];
	const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
	const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

	/* ---------- 3D test: a sakk 72 mezős táblája (12 ötszög + 60 hatszög, G(2,1) Goldberg-poliéder) ---------- */

	const add = (a, b) => a.map((v, i) => v + b[i]);
	const mul = (a, k) => a.map(v => v * k);
	const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
	const unit = a => mul(a, 1 / Math.hypot(...a));

	const INK = [42, 21, 70], WHITE = [255, 255, 255];
	const PALETTE = [[255, 90, 61], [255, 176, 212], [53, 199, 149], [255, 255, 255]];

	function buildTiles() {
		const g = (1 + Math.sqrt(5)) / 2, V = [];
		for (const s of [1, -1]) for (const t of [g, -g]) V.push([0, s, t], [s, t, 0], [t, 0, s]);
		const near = (a, b) => a !== b && Math.hypot(...add(V[a], mul(V[b], -1))) < 2.01;

		// Mezőközepek: 12 ötszög az ikozaéder csúcsain, 60 hatszög a lapjain (2 lépés előre, 1 balra)
		const N = V.map(unit);
		for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) for (let c = 0; c < 12; c++)
			if (near(a, b) && near(b, c) && near(a, c) && dot(cross(V[a], V[b]), V[c]) < 0)
				N.push(unit(add(add(mul(V[a], 4), mul(V[b], 2)), V[c])));

		const links = N.map((n, i) => N.map((m, j) => [dot(n, m), j]).filter(x => x[1] !== i)
			.sort((x, y) => y[0] - x[0]).slice(0, i < 12 ? 5 : 6).map(x => x[1]));

		// Egy mező csúcsa: ahol a saját és két szomszédos lap síkja metszi egymást
		const corner = (a, b, c) => mul(add(add(cross(b, c), cross(c, a)), cross(a, b)), 1 / dot(a, cross(b, c)));

		// Felállás: király, körülötte 5 gyalog, majd 5 bástya; a túloldalon a sötét sereg
		const men = {}, plain = {};
		const army = (king, side) => {
			const ring = links[king];
			men[king] = ['rook', side ? 'gold' : 'dark'];
			ring.forEach(i => { men[i] = ['pawn', side ? 'light' : 'dark']; });
			N.forEach((_, i) => { if (!men[i] && links[i].filter(j => ring.includes(j)).length === 2) men[i] = ['rook', side ? 'light' : 'dark']; });
			plain[king] = true;
		};
		army(0, true);
		army(N.findIndex(n => dot(n, N[0]) < -.99), false);

		// Szomszédos hatszögek ne kapjanak azonos színt; bábu alá ne kerüljön fehér mező
		const color = {}, used = [0, 0, 0, 0];
		const free = i => [0, 1, 2, 3].filter(k => !(k === 3 && men[i]) && !links[i].some(j => color[j] === k));
		const paint = () => {
			const open = N.map((_, i) => i).filter(i => i > 11 && color[i] === undefined);
			if (!open.length) return true;
			const i = open.reduce((a, b) => free(b).length < free(a).length ? b : a);
			for (const k of free(i).sort((x, y) => used[x] - used[y])) {
				color[i] = k; used[k]++;
				if (paint()) return true;
				delete color[i]; used[k]--;
			}
			return false;
		};
		paint();

		return N.map((n, i) => {
			const u = unit(add(N[links[i][0]], mul(n, -dot(n, N[links[i][0]])))), w = cross(n, u);
			const around = links[i].map(j => N[j]).sort((a, b) => Math.atan2(dot(a, w), dot(a, u)) - Math.atan2(dot(b, w), dot(b, u)));
			const top = around.map((a, k) => add(n, mul(add(corner(n, a, around[(k + 1) % around.length]), mul(n, -1)), .91)));
			return { n, c: n, top, low: top.map(p => mul(p, .88)), man: men[i], color: i > 11 ? PALETTE[color[i]] : plain[i] ? WHITE : INK };
		});
	}

	const TILES = buildTiles();
	const LIGHT = unit([-.5, .75, .6]);
	// Bábuk profilja: [magasság, sugár]
	const shrink = list => list.map(([h, r]) => [h * .8, r * .8]);
	const MEN = {
		pawn: shrink([[0, .13], [.035, .13], [.045, .105], [.08, .07], [.13, .046], [.2, .036], [.205, .07], [.225, .07], [.23, .036], [.26, .036]]),
		rook: shrink([[0, .14], [.04, .14], [.055, .11], [.1, .08], [.2, .066], [.28, .07], [.295, .1], [.35, .1]])
	};
	const HEAD = [.235, .064];
	const SIDES = { light: ['#d3c3e0', '#fff'], dark: ['#2a1546', '#56377f'], gold: ['#c47f00', '#ffd95c'] };

	const tone = (c, l) => { // l: 0 = árnyék, 1 = fény
		const k = c === INK ? (l - .45) * .35 : (l - 1) * .42;
		const to = k < 0 ? [70, 20, 80] : WHITE, a = Math.abs(k);
		return `rgb(${c.map((v, i) => Math.round(v + (to[i] - v) * a)).join()})`;
	};

	// Az árnyalatokat egyszer számoljuk ki, 32 fokozatban
	const shades = new Map();
	const shade = (c, l) => {
		if (!shades.has(c)) shades.set(c, Array.from({ length: 33 }, (_, i) => tone(c, i / 32)));
		return shades.get(c)[Math.round(clamp(l) * 32)];
	};
	// Az oldallapok normálisa a testhez képest állandó, ezért előre elkészül
	TILES.forEach((t, i) => {
		t.sides = t.top.map((p, k) => unit(cross(add(t.low[k], mul(p, -1)), add(t.top[(k + 1) % t.top.length], mul(p, -1)))));
		t.lift = .75 + (i * 7 % 5) * .16;
	});

	function startBall(canvas) {
		const ctx = canvas.getContext('2d'), box = canvas.parentElement, closing = canvas.dataset.ball === 'close';
		let W = 0, H = 0, yaw = -.75, pitch = -.12, spin = 0, spread = calm ? 0 : 1.6, visible = false, frame = 0, last = 0, drag = null;
		let quality = 1, slow = 0, adapt = true;
		const born = performance.now();

		const size = () => {
			W = canvas.clientWidth; H = canvas.clientHeight;
			// Legfeljebb kb. 5 millió képpont; lassú gépen a tick() tovább csökkenti
			const d = Math.max(Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / (W * H || 1))) * quality, .75);
			canvas.width = W * d; canvas.height = H * d;
			ctx.setTransform(d, 0, 0, d, 0, 0);
			if (visible || calm) draw();
		};

		// Képkockánként újrahasznált tárolók, hogy ne keletkezzen szemét
		const order = TILES.map(t => ({ t, n: [0, 0, 0], z: 0, s: 0 })).concat({ t: null, n: null, z: 0, s: 0 });
		const buf = () => Array.from({ length: 6 }, () => [0, 0, 0, 0, 0]); // x, y, z, képernyő x, y
		const top = buf(), low = buf(), m = [0, 0, 0];

		function draw() {
			const phone = W <= 760;
			const R = phone ? Math.min(W * .34, H * .19) : Math.min(W * .205, H * .335);
			const cx = phone ? W * .56 : W * .735, cy = phone ? H - R * 1.62 : H * .53;
			const cY = Math.cos(yaw), sY = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
			const rot = (p, out) => {
				const z = p[2] * cY - p[0] * sY;
				out[0] = p[0] * cY + p[2] * sY; out[1] = p[1] * cP - z * sP; out[2] = p[1] * sP + z * cP;
				return out;
			};
			const place = (p, n, s, out) => {
				rot(p, out);
				out[0] += n[0] * s; out[1] += n[1] * s; out[2] += n[2] * s;
				const k = R * 5 / (5 - out[2]);
				out[3] = cx + out[0] * k; out[4] = cy - out[1] * k;
			};
			const faces = (p, n) => n[2] * 5 - (p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) > 0;
			const face = (pts, count, fill) => {
				ctx.beginPath(); ctx.moveTo(pts[0][3], pts[0][4]);
				for (let i = 1; i < count; i++) ctx.lineTo(pts[i][3], pts[i][4]);
				ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
			};

			function man(t, n, s) {
				const at = 1 + s, flat = Math.max(Math.abs(n[2]), .12);
				const tilt = Math.atan2(-n[1], n[0]) + Math.PI / 2; // a korongok nagytengelyének iránya
				const tx = Math.cos(tilt), ty = Math.sin(tilt), side = tx > 0 ? -1 : 1; // a fény balról jön
				const [dark, lit] = SIDES[t.man[1]];
				let x = 0, y = 0, a = 0, b = 0;
				const disc = (h, r, ry, pass) => {
					const q = at + h, k = R * 5 / (5 - n[2] * q), d = pass * side * r * k * .22, f = pass ? .72 : 1;
					x = cx + n[0] * q * k + tx * d; y = cy - n[1] * q * k + ty * d;
					a = r * k * f; b = Math.max(a * ry, R * .016);
					ctx.moveTo(x + tx * a, y + ty * a);
					ctx.ellipse(x, y, a, b, tilt, 0, Math.PI * 2);
				};
				const dot1 = (h, r, ry, pass) => { ctx.beginPath(); disc(h, r, ry, pass); ctx.fillStyle = pass ? lit : dark; ctx.fill(); };
				const head = () => {
					if (t.man[0] === 'pawn') { dot1(HEAD[0], HEAD[1], 1, 0); dot1(HEAD[0], HEAD[1], 1, 1); return; }
					dot1(.28, .08, flat, 0);
					const e1 = unit(cross(n, [.13, .2, .97])), e2 = cross(n, e1); // a bástya fogai
					ctx.lineWidth = .044 * R; ctx.lineCap = 'butt';
					[0, 1, 2, 3, 4, 5].map(k => add(mul(e1, Math.cos(k * Math.PI / 3)), mul(e2, Math.sin(k * Math.PI / 3)))).sort((p, q) => p[2] - q[2]).forEach(d => {
						ctx.beginPath();
						for (const h of [.27, .325]) {
							const k = R * 5 / (5 - n[2] * (at + h) - d[2] * .06), X = cx + (n[0] * (at + h) + d[0] * .06) * k, Y = cy - (n[1] * (at + h) + d[1] * .06) * k;
							h < .3 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
						}
						ctx.strokeStyle = d[0] < .35 ? lit : dark; ctx.stroke();
					});
				};
				if (n[2] <= 0) head();
				// A test egyetlen alakzat: korongok a profil töréspontjainál, köztük összekötő négyszögek
				for (let pass = 0; pass < 2; pass++) {
					ctx.beginPath();
					let px = 0, py = 0, pa = 0;
					MEN[t.man[0]].forEach(([h, r], i) => {
						disc(h, r, flat, pass);
						if (i) {
							const way = tx * (y - py) - ty * (x - px) > 0 ? 1 : -1; // a korongokkal egyező körüljárás
							ctx.moveTo(px - tx * pa * way, py - ty * pa * way); ctx.lineTo(px + tx * pa * way, py + ty * pa * way);
							ctx.lineTo(x + tx * a * way, y + ty * a * way); ctx.lineTo(x - tx * a * way, y - ty * a * way);
							ctx.closePath();
						}
						px = x; py = y; pa = a;
					});
					ctx.fillStyle = pass ? lit : dark; ctx.fill();
				}
				if (n[2] > 0) head();
			}

			canvas.ball = { x: cx, y: cy, r: R * 1.2 }; // a kurzor ebből tudja, mikor van a tábla fölött
			ctx.clearRect(0, 0, W, H);
			// Sötét mag a mezők mögött; szétnyíláskor eltűnik
			const core = .87 * clamp(1 - spread / .5), closed = spread < .03;
			for (const o of order) if (o.t) { rot(o.t.n, o.n); o.s = spread * o.t.lift; o.z = o.n[2] * (1 + o.s); }
			order.sort((p, q) => p.z - q.z);
			for (const { t, n, s } of order) {
				if (!t) {
					ctx.beginPath(); ctx.arc(cx, cy, R * 5 * core / Math.sqrt(25 - core * core), 0, 7);
					ctx.fillStyle = '#1b0d2f'; ctx.fill();
					continue;
				}
				if (closed && n[2] < -.72) continue; // zárt táblánál a hátoldal közepe nem látszik
				const count = t.top.length;
				for (let i = 0; i < count; i++) { place(t.top[i], n, s, top[i]); place(t.low[i], n, s, low[i]); }
				const front = faces(top[0], n);
				if (!front) { if (t.man) man(t, n, s); face(low, count, shade(t.color, .1)); }
				for (let i = 0; i < count; i++) {
					rot(t.sides[i], m);
					if (!faces(top[i], m)) continue;
					const j = (i + 1) % count;
					ctx.beginPath(); ctx.moveTo(top[i][3], top[i][4]); ctx.lineTo(top[j][3], top[j][4]); ctx.lineTo(low[j][3], low[j][4]); ctx.lineTo(low[i][3], low[i][4]);
					ctx.closePath(); ctx.fillStyle = shade(t.color, .1 + .35 * clamp(dot(m, LIGHT))); ctx.fill();
				}
				if (front) { face(top, count, shade(t.color, .35 + .65 * clamp(dot(n, LIGHT) * 1.15))); if (t.man) man(t, n, s); }
			}
		}

		const target = () => {
			if (calm) return 0;
			const r = box.getBoundingClientRect();
			if (closing) return 1.6 * clamp((r.bottom - innerHeight) / (r.height * .8));
			return 1.7 * clamp((-r.top / r.height - .04) * 1.25);
		};

		function tick(now) {
			if (!visible) { frame = 0; return; }
			const dt = Math.min(now - last, 50); last = now;
			// Ha tartósan akadozik, kisebb felbontással próbáljuk; ha az sem segít (pl. 30 Hz-es kijelző), marad az éles kép
			if (adapt && now - born > 1500 && dt < 50) slow = clamp(slow + (dt > 24 ? 1 : -1), 0, 45);
			if (slow === 45) { slow = 0; adapt = quality === 1; quality = adapt ? .7 : 1; size(); }
			spread += (target() - spread) * (1 - Math.exp(-dt / 190));
			if (!drag) { yaw += dt * (.00022 + spin); spin *= Math.exp(-dt / 500); }
			draw();
			frame = requestAnimationFrame(tick);
		}

		canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, t: e.timeStamp }; spin = 0; canvas.setPointerCapture(e.pointerId); });
		canvas.addEventListener('pointermove', e => {
			if (!drag) return;
			const dx = e.clientX - drag.x, dt = Math.max(e.timeStamp - drag.t, 1);
			yaw += dx * .008;
			if (e.pointerType !== 'touch') pitch = clamp(pitch - (e.clientY - drag.y) * .006, -1.3, 1.3);
			spin = clamp(dx * .008 / dt, -.01, .01);
			drag = { x: e.clientX, y: e.clientY, t: e.timeStamp };
			if (calm) draw();
		});
		for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { drag = null; });

		new ResizeObserver(size).observe(canvas);
		if (!calm) new IntersectionObserver(([e]) => {
			visible = e.isIntersecting;
			if (visible && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
		}).observe(canvas);
	}
	$$('[data-ball]').forEach(startBall);

	/* ---------- Kurzor: pötty + utána úszó hatszög (csak egérrel) ---------- */

	function startCursor() {
		const HEXAGON = 'M50 6 88 28V72L50 94 12 72V28Z';
		const ARROW = '<svg viewBox="0 0 16 24"><path d="M4 4 12 12 4 20"/><path d="M4 4 12 12 4 20"/></svg>';
		const el = document.createElement('div');
		el.className = 'cursor';
		el.setAttribute('aria-hidden', 'true');
		el.innerHTML = `<div class="cursor-hex"><svg viewBox="0 0 100 100"><path d="${HEXAGON}"/><path d="${HEXAGON}"/></svg></div><div class="cursor-dot"><i></i>${ARROW}${ARROW}</div>`;
		document.body.append(el);
		const [hex, dot] = el.children, root = document.documentElement;
		let x = 0, y = 0, hx = 0, hy = 0, last = 0, frame = 0, on = false, down = false;

		const show = v => { if (v === on) return; on = v; root.classList.toggle('has-cursor', v); };
		const look = target => {
			const ball = target?.ball, r = ball && target.getBoundingClientRect();
			const grab = ball && (down || Math.hypot(x - r.left - ball.x, y - r.top - ball.y) < ball.r);
			el.dataset.mode = grab ? 'grab' : target?.closest?.('a, button') ? 'link' : '';
		};
		const tick = now => {
			const k = 1 - Math.exp(-Math.min(now - last, 50) / 75); last = now;
			hx += (x - hx) * k; hy += (y - hy) * k;
			hex.style.transform = `translate(${hx}px, ${hy}px)`;
			frame = Math.hypot(x - hx, y - hy) > .1 ? requestAnimationFrame(tick) : 0;
		};

		addEventListener('pointermove', e => {
			if (e.pointerType !== 'mouse') { show(false); return; }
			x = e.clientX; y = e.clientY;
			if (!on) { hx = x; hy = y; show(true); }
			dot.style.transform = `translate(${x}px, ${y}px)`;
			look(e.target);
			if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
		}, { passive: true });
		// Görgetéskor az egér áll, de alatta más elem lehet
		addEventListener('scroll', () => { if (on && !down) look(document.elementFromPoint(x, y)); }, { passive: true });
		root.addEventListener('pointerleave', () => show(false));
		addEventListener('blur', () => show(false));

		const release = () => { down = false; el.classList.remove('down'); };
		addEventListener('pointerup', release);
		addEventListener('pointercancel', release);
		addEventListener('pointerdown', e => {
			if (e.pointerType !== 'mouse') { show(false); return; }
			down = true; el.classList.add('down');
			if (el.dataset.mode === 'grab') return;
			// Kattintáskor apró, színes mezők pattannak szét
			['#ff5a3d', '#ffb0d4', '#35c795', '#ffcb2e', '#2a1546', '#fff'].forEach((color, i) => {
				const bit = document.createElement('i'), a = i * Math.PI / 3 + .5, at = `translate(${e.clientX}px, ${e.clientY}px)`;
				bit.className = 'cursor-bit';
				bit.style.background = color;
				el.append(bit);
				bit.animate([
					{ transform: `${at} scale(.4)`, easing: 'ease-out' },
					{ transform: `${at} translate(${Math.cos(a) * 42}px, ${Math.sin(a) * 42}px) rotate(90deg) scale(1)`, offset: .4, easing: 'ease-in' },
					{ transform: `${at} translate(${Math.cos(a) * 58}px, ${Math.sin(a) * 58}px) rotate(160deg) scale(0)` }
				], { duration: 560 }).onfinish = () => bit.remove();
			});
		});
	}
	if (!calm && matchMedia('(any-hover: hover) and (any-pointer: fine)').matches) startCursor();

	/* ---------- Beúszó elemek ---------- */

	const reveal = new IntersectionObserver(list => list.forEach(e => {
		if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
	}), { rootMargin: '0px 0px -12% 0px' });
	$$('[data-reveal]').forEach(el => reveal.observe(el));

	/* ---------- Lefelé görgetve elbújó, felfelé visszatérő menü ---------- */

	const nav = document.querySelector('.nav');
	let turnY = scrollY, lastY = scrollY;
	addEventListener('scroll', () => {
		const y = Math.max(0, scrollY), away = nav.classList.contains('away');
		if (away ? y > lastY : y < lastY) turnY = y; // a menü állapotát megerősítő irány: innen mérünk újra
		if (y < 80) nav.classList.remove('away');
		else if (!away && y - turnY > 24) { nav.classList.add('away'); turnY = y; }
		else if (away && turnY - y > 24) { nav.classList.remove('away'); turnY = y; }
		lastY = y;
	}, { passive: true });

	/* ---------- Aktív menüpont ---------- */

	const links = $$('.nav a:not(.nav-name)');
	const spy = new IntersectionObserver(list => list.forEach(e => {
		const link = links.find(a => a.hash === '#' + e.target.id);
		if (link) e.isIntersecting ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current');
	}), { rootMargin: '-50% 0px -49% 0px' });
	links.forEach(a => spy.observe(document.querySelector(a.hash)));

	/* ---------- Szavanként kiszíneződő szöveg ---------- */

	const statement = document.querySelector('[data-words]');
	const words = statement.textContent.trim().split(/\s+/).map(w => Object.assign(document.createElement('span'), { textContent: w }));
	statement.replaceChildren(...words.flatMap(w => [w, ' ']));

	/* ---------- Eszközsávok: ismétlés, hogy mindig kitöltsék a szélességet ---------- */

	const rows = $$('[data-slide]');
	rows.forEach(ul => {
		const items = [...ul.children];
		for (let i = 0; i < 3; i++) items.forEach(li => {
			const copy = li.cloneNode(true);
			copy.setAttribute('aria-hidden', 'true');
			ul.append(copy);
		});
	});

	/* ---------- Görgetéshez kötött mozgás ---------- */

	const cards = $$('.stack > li'), arts = cards.map(li => li.firstElementChild);
	const data = document.querySelector('.data'), track = data.querySelector('.track'), slides = [...track.children];
	let sticks = [], travel = 0, rowWidths = [], slideLefts = [];
	const known = new WeakMap();
	const setVar = (el, name, value) => { // csak akkor ír, ha tényleg változott
		const old = known.get(el) || {}, v = value.toFixed(4);
		if (old[name] === v) return;
		old[name] = v; known.set(el, old);
		el.style.setProperty(name, v);
	};

	// Snake: görgetésre mezőről mezőre lép, ételenként egyet nő, a pálya szélén átér a túloldalra
	const board = document.querySelector('.snake svg'), snakeCard = cards.findIndex(li => li.contains(board));
	const cells = [...board.querySelectorAll('[data-cell]')].sort((a, b) => a.dataset.cell - b.dataset.cell);
	const spots = cells.map(g => { const r = g.querySelector('rect'); return [r.getAttribute('x') - 4, r.getAttribute('y') - 4]; });
	const foods = [...board.querySelectorAll('[data-food]')].sort((a, b) => (a.dataset.food < 0) - (b.dataset.food < 0) || a.dataset.food - b.dataset.food);
	const face = board.querySelector('.face'), START = 9;
	let lastHead = -1;

	function moveSnake(progress) {
		const head = START + Math.round(progress * (cells.length - 1 - START));
		if (head === lastHead) return;
		lastHead = head;
		const eaten = foods.filter(f => f.dataset.food >= 0 && f.dataset.food <= head).length;
		const tail = head - START - eaten;
		cells.forEach((g, i) => g.classList.toggle('off', i > head || i < tail));
		foods.forEach((g, i) => g.classList.toggle('off', i !== eaten));
		const [x, y] = spots[head], [px, py] = spots[head - 1];
		let dx = Math.sign(x - px), dy = Math.sign(y - py);
		if (Math.abs(x - px) > 60) dx = -dx;   // átlépett a pálya szélén
		if (Math.abs(y - py) > 60) dy = -dy;
		face.setAttribute('transform', `translate(${x} ${y}) rotate(${Math.atan2(dy, dx) * 180 / Math.PI} 30 30)`);
	}

	function layout() {
		// A képernyőnél magasabb kártya csak akkor tapad meg, ha az alja is látszott már
		sticks = cards.map(li => {
			const top = Math.min(Math.max(88, nav.offsetHeight + 24), innerHeight - li.offsetHeight - 16);
			li.style.setProperty('--stick', top + 'px');
			return top;
		});
		const pin = !calm && innerWidth >= 800 && innerHeight >= 600;
		data.classList.toggle('pinned', pin);
		travel = pin ? Math.max(0, track.offsetWidth - document.documentElement.clientWidth) : 0;
		data.style.height = pin ? innerHeight + travel + 'px' : '';
		track.style.transform = '';
		rowWidths = rows.map(ul => ul.offsetWidth);
		slideLefts = slides.map(el => el.getBoundingClientRect().left);
		update();
	}

	function update() {
		if (calm) return;
		const vh = innerHeight, vw = innerWidth;

		const rowTops = rows.map(ul => ul.getBoundingClientRect().top);
		const enter = cards.map((li, i) => clamp(1 - (li.getBoundingClientRect().top - sticks[i]) / vh));
		const dataTop = data.getBoundingClientRect().top, s = statement.getBoundingClientRect();

		rows.forEach((ul, i) => {
			if (rowTops[i] > vh * 1.2 || rowTops[i] < -vh) return;
			const p = clamp((vh - rowTops[i]) / (vh * 1.4)), range = Math.min(vw * .6, rowWidths[i] / 4);
			ul.style.transform = `translateX(${(ul.dataset.slide < 0 ? -p : p - 1) * range}px)`;
		});
		arts.forEach((el, i) => {
			setVar(el, '--enter', enter[i]);
			setVar(el, '--cover', enter[i + 1] || 0);
		});
		moveSnake(clamp((enter[snakeCard] - .4 + (enter[snakeCard + 1] || 0)) / 1.15));

		if (data.classList.contains('pinned') && dataTop < vh * 1.5) {
			const x = clamp(-dataTop, 0, travel);
			track.style.transform = `translateX(${-x}px)`;
			slides.forEach((el, i) => setVar(el, '--pan', clamp(1 - (slideLefts[i] - x) / vw)));
		}

		const lit = clamp((vh * .82 - s.top) / (s.height + vh * .3)) * words.length;
		words.forEach((w, i) => w.classList.toggle('on', i < lit));
	}

	// Billentyűzettel fókuszált kártya odagörgetése
	track.addEventListener('focusin', e => {
		const slide = e.target.closest('article');
		if (!slide || !travel || !e.target.matches(':focus-visible')) return;
		const x = Math.min(slide.offsetLeft - slides[0].offsetLeft, travel);
		scrollTo({ top: data.getBoundingClientRect().top + scrollY + x });
	});

	let queued = false;
	addEventListener('scroll', () => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => { queued = false; update(); });
	}, { passive: true });
	addEventListener('resize', layout);
	addEventListener('load', layout);
	document.fonts?.ready.then(layout);
	layout();
})();
