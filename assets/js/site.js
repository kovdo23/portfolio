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
	const smooth = list => list.slice(1).flatMap(([h, r], i) => [0, .2, .4, .6, .8, 1].map(k => [(list[i][0] + (h - list[i][0]) * k) * .8, (list[i][1] + (r - list[i][1]) * k) * .8]));
	const MEN = {
		pawn: smooth([[0, .13], [.035, .13], [.045, .105], [.08, .07], [.13, .046], [.2, .036], [.205, .07], [.225, .07], [.23, .036], [.26, .036]]),
		rook: smooth([[0, .14], [.04, .14], [.055, .11], [.1, .08], [.2, .066], [.28, .07], [.295, .1], [.35, .1]])
	};
	const HEAD = [.235, .064];
	const SIDES = { light: ['#d3c3e0', '#fff'], dark: ['#2a1546', '#56377f'], gold: ['#c47f00', '#ffd95c'] };

	const tone = (c, l) => { // l: 0 = árnyék, 1 = fény
		const k = c === INK ? (l - .45) * .35 : (l - 1) * .42;
		const to = k < 0 ? [70, 20, 80] : WHITE, a = Math.abs(k);
		return `rgb(${c.map((v, i) => Math.round(v + (to[i] - v) * a)).join()})`;
	};

	function startBall(canvas) {
		const ctx = canvas.getContext('2d'), box = canvas.parentElement, closing = canvas.dataset.ball === 'close';
		let W = 0, H = 0, yaw = -.75, pitch = -.12, spin = 0, spread = calm ? 0 : 1.6, visible = false, frame = 0, last = 0, drag = null;

		const size = () => {
			const d = Math.min(devicePixelRatio || 1, 2);
			W = canvas.clientWidth; H = canvas.clientHeight;
			canvas.width = W * d; canvas.height = H * d;
			ctx.setTransform(d, 0, 0, d, 0, 0);
			draw();
		};

		function draw() {
			const phone = W <= 760;
			const R = phone ? Math.min(W * .34, H * .19) : Math.min(W * .205, H * .335);
			const cx = phone ? W * .56 : W * .735, cy = phone ? H - R * 1.62 : H * .53;
			const cY = Math.cos(yaw), sY = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
			const rot = p => {
				const x = p[0] * cY + p[2] * sY, z = p[2] * cY - p[0] * sY;
				return [x, p[1] * cP - z * sP, p[1] * sP + z * cP];
			};
			const proj = p => { const k = R * 5 / (5 - p[2]); return [cx + p[0] * k, cy - p[1] * k, k]; };
			const poly = (pts, fill) => {
				ctx.beginPath();
				pts.forEach((p, i) => { const q = proj(p); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
				ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
			};
			const faces = (pts, n) => dot(n, add([0, 0, 5], mul(pts[0], -1))) > 0;

			canvas.ball = { x: cx, y: cy, r: R * 1.2 }; // a kurzor ebből tudja, mikor van a tábla fölött
			ctx.clearRect(0, 0, W, H);
			// Sötét mag a mezők mögött; szétnyíláskor eltűnik
			const core = .87 * clamp(1 - spread / .5);
			TILES.map((t, i) => {
				const n = rot(t.n), off = mul(n, spread * (.75 + (i * 7 % 5) * .16));
				return { t, n, off, z: rot(t.c)[2] + off[2] };
			}).concat({ z: 0 }).sort((a, b) => a.z - b.z).forEach(({ t, n, off }) => {
				if (!t) {
					ctx.beginPath(); ctx.arc(cx, cy, R * 5 * core / Math.sqrt(25 - core * core), 0, 7);
					ctx.fillStyle = '#1b0d2f'; ctx.fill();
					return;
				}
				const top = t.top.map(p => add(rot(p), off)), low = t.low.map(p => add(rot(p), off));
				const man = () => {
					if (!t.man) return;
					const base = add(rot(t.c), off), towards = n[2] > 0, flat = Math.max(Math.abs(n[2]), .12);
					const tilt = Math.atan2(-n[1], n[0]) + Math.PI / 2; // a korongok nagytengelyének iránya
					const side = Math.cos(tilt) > 0 ? -1 : 1;           // a fény balról jön
					const [dark, lit] = SIDES[t.man[1]];
					const disc = (h, r, ry, pass) => {
						const q = proj(add(base, mul(n, h))), k = r * q[2], d = pass * side * k * .22;
						ctx.beginPath();
						ctx.ellipse(q[0] + Math.cos(tilt) * d, q[1] + Math.sin(tilt) * d, k * (pass ? .72 : 1), Math.max(k * ry * (pass ? .72 : 1), R * .016), tilt, 0, 7);
						ctx.fillStyle = pass ? lit : dark;
						ctx.fill();
					};
					const head = () => {
						if (t.man[0] === 'pawn') { disc(...HEAD, 1, 0); disc(...HEAD, 1, 1); return; }
						disc(.28, .08, flat, 0);
						const e1 = unit(cross(n, [.13, .2, .97])), e2 = cross(n, e1); // a bástya fogai
						[0, 1, 2, 3, 4, 5].map(k => add(mul(e1, Math.cos(k * Math.PI / 3)), mul(e2, Math.sin(k * Math.PI / 3)))).sort((a, b) => a[2] - b[2]).forEach(d => {
							ctx.lineWidth = .044 * R; ctx.lineCap = 'butt';
							const foot = add(base, mul(d, .06)), a = proj(add(foot, mul(n, .27))), b = proj(add(foot, mul(n, .325)));
							ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
							ctx.strokeStyle = d[0] < .35 ? lit : dark; ctx.stroke();
						});
					};
					if (!towards) head();
					for (const pass of [0, 1]) for (const [h, r] of MEN[t.man[0]]) disc(h, r, flat, pass);
					if (towards) head();
				};
				const front = faces(top, n);
				if (!front) { man(); poly(low, tone(t.color, .1)); }
				top.forEach((p, i) => {
					const j = (i + 1) % top.length, quad = [p, top[j], low[j], low[i]];
					const m = unit(cross(add(low[i], mul(p, -1)), add(top[j], mul(p, -1))));
					if (faces(quad, m)) poly(quad, tone(t.color, .1 + .35 * clamp(dot(m, LIGHT))));
				});
				if (front) { poly(top, tone(t.color, .35 + .65 * clamp(dot(n, LIGHT) * 1.15))); man(); }
			});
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
	let sticks = [], travel = 0;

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
			const top = Math.min(88, innerHeight - li.offsetHeight - 16);
			li.style.setProperty('--stick', top + 'px');
			return top;
		});
		const pin = !calm && innerWidth >= 800 && innerHeight >= 600;
		data.classList.toggle('pinned', pin);
		travel = pin ? Math.max(0, track.offsetWidth - document.documentElement.clientWidth) : 0;
		data.style.height = pin ? innerHeight + travel + 'px' : '';
		if (!pin) track.style.transform = '';
		update();
	}

	function update() {
		if (calm) return;
		const vh = innerHeight, vw = innerWidth;

		rows.forEach(ul => {
			const p = clamp((vh - ul.getBoundingClientRect().top) / (vh * 1.4), 0, 1);
			const range = Math.min(vw * .6, ul.offsetWidth / 4);
			ul.style.transform = `translateX(${(ul.dataset.slide < 0 ? -p : p - 1) * range}px)`;
		});

		const enter = cards.map((li, i) => clamp(1 - (li.getBoundingClientRect().top - sticks[i]) / vh));
		arts.forEach((el, i) => {
			el.style.setProperty('--enter', enter[i].toFixed(4));
			el.style.setProperty('--cover', (enter[i + 1] || 0).toFixed(4));
		});
		moveSnake(clamp((enter[snakeCard] - .4 + (enter[snakeCard + 1] || 0)) / 1.15));

		if (data.classList.contains('pinned')) {
			const x = clamp(-data.getBoundingClientRect().top, 0, travel);
			track.style.transform = `translateX(${-x}px)`;
			slides.forEach(s => s.style.setProperty('--pan', clamp(1 - s.getBoundingClientRect().left / vw).toFixed(4)));
		}

		const s = statement.getBoundingClientRect();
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

	/* ---------- Gömbtáblás játékok: görgetésre végigkúszó kígyók ---------- */

	function startTrail() {
		const root = document.querySelector('.trail'), svg = root.querySelector('.crawl');
		const globes = [...root.querySelectorAll('.globe')], head = root.querySelector('.trail-head');
		const STEP = 6;
		let pts = [], cost = [], size = 1, body = 1, at = null, frame = 0;

		// A játékos színei ugyanazok, mint a játékban és a borítóképen
		const snakes = [['#f59a0c', '#ffc35a'], ['#a524cf', '#cf72ee']].map(([color, light]) => {
			const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
			g.innerHTML = `<path fill="${color}" stroke="#2a1546" stroke-linejoin="round"/><path fill="none" stroke="${light}" stroke-linecap="round"/>
				<g><ellipse rx="31" ry="27" fill="${color}" stroke="#2a1546" stroke-width="6"/><circle cx="12" cy="-13" r="9" fill="#fff"/><circle cx="12" cy="13" r="9" fill="#fff"/><circle cx="15" cy="-13" r="4.8" fill="#2a1546"/><circle cx="15" cy="13" r="4.8" fill="#2a1546"/></g>`;
			svg.append(g);
			return { g, skin: g.children[0], shine: g.children[1], face: g.children[2] };
		});

		// Útvonal: a cím alatt be, a gömbök külső oldalán körbe, a sorok közti résekben át, alul ki
		function route() {
			const box = root.getBoundingClientRect(), W = box.width, H = box.height, phone = innerWidth <= 760;
			const rel = el => { const r = el.getBoundingClientRect(); return { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top, w: r.width }; };
			const [A, B] = globes.map(rel), rows = globes.map(g => rel(g.parentElement)), top = rel(head).b;
			size = phone ? .62 : 1; body = phone ? 330 : 620;
			const out = 90, y0 = (top + rows[0].t) / 2, mid = (rows[0].b + rows[1].t) / 2, end = (rows[1].b + H) / 2, tail = body * 2.3;
			const knots = phone
				? [[W + out, y0], [W * .5, y0], [A.l, A.t + A.w * .2], [A.l + 6, A.t + A.w * .75], [W * .5, A.b + 26], [W + out, A.b + 10], [W + out * 1.6, (A.b + mid) / 2], [W + out, mid],
				   [W * .5, mid], [B.l, B.t + B.w * .2], [B.l + 6, B.t + B.w * .75], [W * .5, B.b + 26], [W + out, B.b + 10], [W + out * 1.6, (B.b + end) / 2], [W + out, end], [W * .5, end], [-out, end], [-out - tail, end]]
				: [[W + out, y0], [W * .62, y0], [A.l + A.w * .35, y0 + 10], [A.l - 6, A.t + A.w * .3], [A.l + 4, A.t + A.w * .72], [A.l + A.w * .45, mid - 10], [W * .55, mid],
				   [B.r - B.w * .35, mid + 10], [B.r + 6, B.t + B.w * .3], [B.r - 4, B.t + B.w * .72], [B.r - B.w * .45, end - 6], [W * .4, end], [-out, end], [-out - tail, end]];
			// Catmull–Rom görbe (távolságarányos csomókkal nem hurkol), majd egyenletes mintavétel
			const P = [knots[0], ...knots, knots.at(-1)], raw = [];
			for (let i = 1; i < P.length - 2; i++) {
				const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]], n = 60;
				const d = (a, b) => Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])) || 1, d1 = d(p0, p1), d2 = d(p1, p2), d3 = d(p2, p3);
				const tan = (a, b, c, u, v) => [0, 1].map(k => ((b[k] - a[k]) / u - (c[k] - a[k]) / (u + v) + (c[k] - b[k]) / v) * d2);
				const m1 = tan(p0, p1, p2, d1, d2), m2 = tan(p1, p2, p3, d2, d3);
				for (let j = 0; j < n; j++) {
					const s = j / n, s2 = s * s, s3 = s2 * s;
					raw.push([0, 1].map(k => (2 * s3 - 3 * s2 + 1) * p1[k] + (s3 - 2 * s2 + s) * m1[k] + (3 * s2 - 2 * s3) * p2[k] + (s3 - s2) * m2[k]));
				}
			}
			const even = [raw[0]]; let left = STEP;
			for (let i = 1; i < raw.length; i++) {
				let [x, y] = raw[i - 1]; const [X, Y] = raw[i]; let len = Math.hypot(X - x, Y - y);
				while (len >= left) { x += (X - x) * left / len; y += (Y - y) * left / len; len -= left; left = STEP; even.push([x, y]); }
				left -= len;
			}
			// Kígyózás: szelíd oldalirányú hullám az útvonalon
			pts = even.map((p, i) => {
				const a = even[Math.max(0, i - 1)], b = even[Math.min(even.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
				const w = Math.sin(i * STEP / (44 * size)) * 11 * size;
				return [p[0] - (b[1] - a[1]) / l * w, p[1] + (b[0] - a[0]) / l * w];
			});
			// Görgetési helyzet minden ponthoz: a fej nagyjából a képernyő alsó harmadában marad
			let c = y0; cost = even.map((p, i) => c += i ? Math.max(0, p[1] - even[i - 1][1]) + STEP * .1 : 0);
			// Nyújtás: mire a szekció alja a képernyő kétharmadához ér, a narancs kígyó feje a túlsó szélnél van
			const exit = cost[even.findLastIndex(p => p[0] > 0)], k = (H - y0) / (exit - y0);
			cost = cost.map(v => y0 + (v - y0) * k);
		}

		function draw(snake, headAt) {
			const n = Math.round(body / STEP), last = Math.min(pts.length - 1, Math.floor(headAt / STEP)), first = Math.max(0, Math.floor(headAt / STEP) - n);
			snake.g.style.display = last - first < 3 ? 'none' : '';
			if (last - first < 3) return;
			const L = [], R = [], M = [];
			for (let i = first; i <= last; i++) {
				const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
				const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, r = 20 * size * Math.min(1, .15 + 1.9 * (i - headAt / STEP + n) / n), [x, y] = pts[i];
				L.push(`${(x + nx * r).toFixed(1)} ${(y + ny * r).toFixed(1)}`); R.unshift(`${(x - nx * r).toFixed(1)} ${(y - ny * r).toFixed(1)}`);
				if (i > first + n * .25 && i < last - 5) M.push(`${x.toFixed(1)} ${(y - 6 * size).toFixed(1)}`);
			}
			snake.skin.setAttribute('d', `M${L.join('L')}L${R.join('L')}Z`);
			snake.skin.setAttribute('stroke-width', 6 * size);
			snake.shine.setAttribute('d', M.length ? `M${M.join('L')}` : '');
			snake.shine.setAttribute('stroke-width', 8 * size);
			const [x, y] = pts[last], [px, py] = pts[Math.max(0, last - 3)];
			snake.face.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(Math.atan2(y - py, x - px) * 180 / Math.PI).toFixed(1)}) scale(${size})`);
		}

		function target() {
			if (calm) return pts.length * STEP * .5;
			const want = innerHeight * .66 - root.getBoundingClientRect().top;
			let lo = 0, hi = cost.length - 1;
			while (lo < hi) { const m = (lo + hi) >> 1; cost[m] < want ? lo = m + 1 : hi = m; }
			return lo * STEP;
		}
		function render() {
			draw(snakes[0], at);
			draw(snakes[1], at - body - 90 * size);   // a lila a narancsot üldözi
		}
		let before = 0;
		function tick(now) {
			const to = target(), dt = Math.min(now - before, 50); before = now;
			at += (to - at) * (1 - Math.exp(-dt / 130));
			if (Math.abs(to - at) < .5) { at = to; frame = 0; } else frame = requestAnimationFrame(tick);
			render();
		}
		function update() {
			if (calm) return;
			globes.forEach((g, i) => {
				const r = g.getBoundingClientRect(), d = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
				g.style.setProperty('--turn', (d * (i ? 1.1 : -1.1)).toFixed(4));
				g.style.setProperty('--grow', (1 - .35 * clamp(d * 1.2 - .1)).toFixed(4));
			});
			if (!frame) { before = performance.now(); frame = requestAnimationFrame(tick); }
		}
		function layout() { route(); at = target(); render(); update(); }
		addEventListener('scroll', update, { passive: true });
		new ResizeObserver(layout).observe(root);
		layout();
	}
	startTrail();
})();
