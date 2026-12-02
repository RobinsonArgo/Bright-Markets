// Companies: the S&P 500 as a 3D brain, one cluster per sector, with each company's SEC filings and peers.
import { COMPANIES, SECTORS, type Company } from "./companies";
import { filings, revenues, type Filing, type Revenue } from "./data";
import { big, fail, loading, type Screen } from "./ui";

const COLORS: [number, number, number][] = [[110, 190, 255], [255, 150, 100], [250, 215, 100], [255, 90, 130], [70, 225, 130], [175, 130, 255], [70, 215, 230], [240, 100, 215], [150, 240, 100], [235, 175, 75], [130, 160, 255]];
const READ_FIRST = 24; // the biggest companies' filings load on their own
interface Node extends Company { x: number; y: number; z: number }
interface Read { c: Node; f: Filing }

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const bell = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
const CENTERS = SECTORS.map((_, i) => { // evenly around a flattened ball
	const y = 1 - (2 * (i + 0.5)) / SECTORS.length, r = Math.sqrt(1 - y * y), a = i * 2.39996;
	return [Math.cos(a) * r * 1.25, y * 0.85, Math.sin(a) * r * 1.25];
});
const NODES: Node[] = COMPANIES.map((c) => { const p = CENTERS[c.sector]; return { ...c, x: p[0] + bell() * 0.34, y: p[1] + bell() * 0.28, z: p[2] + bell() * 0.34 }; });
const gap = (a: Node, b: Node) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const EDGES = SECTORS.map((_, s) => { // each company to its nearest two in the industry and one in the sector
	const mine = NODES.filter((n) => n.sector === s);
	return mine.flatMap((n) => {
		const near = mine.filter((m) => m !== n).sort((a, b) => gap(n, a) - gap(n, b));
		return [...near.filter((m) => m.industry === n.industry).slice(0, 2), ...near.slice(0, 1)].map((m) => [n, m] as [Node, Node]);
	});
});

export const brainScreen: Screen = (el) => {
	el.addClass("bm-mapwrap");
	const box = el.createDiv("bm-brain"), canvas = box.createEl("canvas");
	box.tabIndex = 0;
	const rail = box.createDiv("bm-rail"), card = box.createDiv("bm-bcard"), log = box.createDiv("bm-blog");
	const search = box.createDiv("bm-bsearch"), input = search.createEl("input", { attr: { type: "text", placeholder: "Search a company: ticker or name", spellcheck: "false" } }), hits = search.createDiv("bm-bhits");
	rail.createDiv({ cls: "bm-bhead", text: "FILINGS" });
	const railList = rail.createDiv();
	const logHead = log.createDiv("bm-blogh"), logList = log.createDiv();
	card.hide();
	const ctx = canvas.getContext("2d");
	const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	let gone = false, raf = 0, W = 0, H = 0, focus: Node | null = null, hover: Node | null = null, peers: Node[] = [], money = new Map<number, Revenue>(), pulse: { n: Node; t: number } | null = null;
	const reads: Read[] = [];
	const stars = [...Array(200).keys()].map(() => [rnd(), rnd(), 0.3 + rnd() * 0.9]);
	const cam = { yaw: 0.5, pitch: -0.15, dist: 3.4, x: 0, y: 0, z: 0 }, want = { ...cam };
	const narrow = () => W < 760;

	/** Screen position and scale, or null when behind the camera. */
	const proj = (p: { x: number; y: number; z: number }): [number, number, number] | null => {
		const x = p.x - cam.x, y = p.y - cam.y, z = p.z - cam.z, cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
		const x1 = x * cy - z * sy, z1 = x * sy + z * cy, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp + cam.dist;
		if (z2 < 0.08) return null;
		const k = (Math.min(W, H) * 1.05) / z2;
		const left = narrow() ? 0 : 150, right = focus && !narrow() ? 290 : 0;
		return [left + (W - left - right) / 2 + x1 * k, H / 2 - y2 * k, 1 / z2];
	};
	const rgb = (n: Node, a: number) => `rgba(${COLORS[n.sector].join(",")},${a})`;

	function label(c: CanvasRenderingContext2D, x: number, y: number, a: string, b: string, color: string, alpha = 1) {
		c.globalAlpha = alpha;
		c.font = "600 10px ui-monospace, Menlo, monospace"; const w1 = c.measureText(a).width;
		c.font = "10px ui-monospace, Menlo, monospace"; const w2 = b ? c.measureText(b).width + 5 : 0;
		c.fillStyle = "rgba(4,6,10,.85)"; c.strokeStyle = color; c.lineWidth = 0.8;
		c.fillRect(x, y - 8, w1 + w2 + 10, 16); c.strokeRect(x, y - 8, w1 + w2 + 10, 16);
		c.textAlign = "left"; c.fillStyle = color; c.font = "600 10px ui-monospace, Menlo, monospace"; c.fillText(a, x + 5, y + 3.5);
		c.fillStyle = "#e9ecf2"; c.font = "10px ui-monospace, Menlo, monospace"; if (b) c.fillText(b, x + 10 + w1, y + 3.5);
		c.globalAlpha = 1;
	}
	function draw(now: number) {
		if (!ctx || !W) return;
		const t = now / 1000, k = window.devicePixelRatio || 1, c = ctx;
		c.setTransform(k, 0, 0, k, 0, 0);
		c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
		c.fillStyle = "#030407"; c.fillRect(0, 0, W, H);
		c.fillStyle = "#cfd6e6";
		for (const [x, y, r] of stars) { c.globalAlpha = 0.18 + r * 0.25; c.fillRect(x * W, y * H, r, r); }
		c.globalCompositeOperation = "lighter";
		const at = new Map<Node, [number, number, number]>();
		for (const n of NODES) { const p = proj(n); if (p) at.set(n, p); }
		EDGES.forEach((es, s) => {
			c.globalAlpha = focus ? (focus.sector === s ? 0.16 : 0.05) : 0.3;
			c.strokeStyle = `rgb(${COLORS[s].join(",")})`; c.lineWidth = 0.6;
			c.beginPath();
			for (const [a, b] of es) { const p = at.get(a), q = at.get(b); if (p && q) { c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } }
			c.stroke();
		});
		for (const [n, p] of at) {
			if (n === focus) continue;
			const size = Math.min(9, (0.9 + Math.log10(1 + (money.get(n.cik)?.val ?? 0) / 1e9) * 1.1) * p[2] * 2.4), near = peers.includes(n);
			c.globalAlpha = focus ? (near ? 1 : 0.35) : 0.95;
			const g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], size * 3);
			g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(0.25, rgb(n, 0.75)); g.addColorStop(1, rgb(n, 0));
			c.fillStyle = g; c.beginPath(); c.arc(p[0], p[1], size * 3, 0, 6.3); c.fill();
		}
		// filings flow from the list, through the reader, to their company
		if (!narrow() && !focus) {
			const hx = 225, hy = H / 2;
			const rows = Array.from(railList.children) as HTMLElement[], top = rail.offsetTop - rail.scrollTop;
			rows.forEach((row, i) => {
				const r = reads[i], y = top + row.offsetTop + row.offsetHeight / 2, p = r && at.get(r.c);
				if (!p || y < 20 || y > H - 110) return;
				c.globalAlpha = 0.42; c.strokeStyle = rgb(r.c, 1); c.lineWidth = 0.7;
				c.beginPath(); c.moveTo(148, y); c.bezierCurveTo(190, y, hx - 25, hy, hx, hy); c.bezierCurveTo(hx + 70, hy, p[0] - 60, p[1], p[0], p[1]); c.stroke();
				const u = (t * 0.25 + i * 0.137) % 1, v = 1 - u;
				const bz = (a: number, b: number, d: number, e: number) => v ** 3 * a + 3 * v * v * u * b + 3 * v * u * u * d + u ** 3 * e;
				c.globalAlpha = 0.9; c.fillStyle = rgb(r.c, 1);
				c.beginPath(); c.arc(bz(hx, hx + 70, p[0] - 60, p[0]), bz(hy, hy, p[1], p[1]), 1.4, 0, 6.3); c.fill();
			});
			const g = c.createRadialGradient(hx, hy, 0, hx, hy, 30);
			g.addColorStop(0, "rgba(255,230,160,.95)"); g.addColorStop(0.2, "rgba(255,176,0,.6)"); g.addColorStop(1, "rgba(255,176,0,0)");
			c.globalAlpha = 1; c.fillStyle = g; c.beginPath(); c.arc(hx, hy, 30, 0, 6.3); c.fill();
			c.globalCompositeOperation = "source-over"; label(c, hx - 24, hy + 24, "READER", "", "#ffb000"); c.globalCompositeOperation = "lighter";
		}
		if (pulse) {
			const age = (now - pulse.t) / 1400, p = at.get(pulse.n);
			if (age > 1) pulse = null;
			else if (p) { c.globalAlpha = 1 - age; c.strokeStyle = rgb(pulse.n, 1); c.lineWidth = 1.2; c.beginPath(); c.arc(p[0], p[1], 4 + age * 26, 0, 6.3); c.stroke(); }
		}
		const f = focus && at.get(focus);
		if (focus && f) { // the picked company as a ringed planet, joined to its peers
			for (const m of peers) {
				const p = at.get(m);
				if (!p) continue;
				c.globalAlpha = 0.75; c.strokeStyle = rgb(m, 1); c.lineWidth = 1;
				c.beginPath(); c.moveTo(f[0], f[1]); c.lineTo(p[0], p[1]); c.stroke();
			}
			const R = 30;
			c.globalAlpha = 1;
			let g = c.createRadialGradient(f[0], f[1], R * 0.6, f[0], f[1], R * 4);
			g.addColorStop(0, rgb(focus, 0.55)); g.addColorStop(1, rgb(focus, 0)); c.fillStyle = g; c.beginPath(); c.arc(f[0], f[1], R * 4, 0, 6.3); c.fill();
			c.globalCompositeOperation = "source-over";
			const ring = (from: number, to: number) => { c.strokeStyle = "#ffb04a"; c.lineWidth = 3; c.globalAlpha = 0.9; c.beginPath(); c.ellipse(f[0], f[1], R * 1.7, R * 0.6, 0.25, from, to); c.stroke(); };
			ring(Math.PI, Math.PI * 2);
			g = c.createRadialGradient(f[0] - R * 0.3, f[1] - R * 0.3, 0, f[0], f[1], R);
			g.addColorStop(0, "#fff"); g.addColorStop(0.5, rgb(focus, 1)); g.addColorStop(1, rgb(focus, 0.8)); c.globalAlpha = 1; c.fillStyle = g; c.beginPath(); c.arc(f[0], f[1], R, 0, 6.3); c.fill();
			ring(0, Math.PI);
			for (const m of peers) { const p = at.get(m); if (p) label(c, p[0] + 8, p[1], m.sym, m.name.slice(0, 18), rgb(m, 1)); }
			label(c, f[0] - 30, f[1] - R - 14, focus.sym, focus.name.slice(0, 24), "#ffb000");
		}
		c.globalCompositeOperation = "source-over";
		if (!focus) SECTORS.forEach((name, s) => { const p = proj({ x: CENTERS[s][0], y: CENTERS[s][1] + 0.34, z: CENTERS[s][2] }); if (p) label(c, p[0] - 40, p[1], name.toUpperCase(), String(NODES.filter((n) => n.sector === s).length), `rgb(${COLORS[s].join(",")})`, Math.min(1, p[2] * 2.4)); });
		const h = hover && hover !== focus && at.get(hover);
		if (hover && h) label(c, h[0] + 8, h[1] - 12, hover.sym, hover.name.slice(0, 24), rgb(hover, 1));
	}
	const step = (now: number) => {
		if (!focus && !drag && !still) want.yaw += 0.0012;
		for (const key of ["yaw", "pitch", "dist", "x", "y", "z"] as const) cam[key] += (want[key] - cam[key]) * (still ? 1 : 0.07);
		draw(now);
	};
	const loop = (now: number) => {
		if (gone) return;
		if (box.offsetParent !== null) step(now);
		raf = window.requestAnimationFrame(loop);
	};

	function record(c: Node, list: Filing[]) {
		const f = list[0];
		if (!f || reads.some((r) => r.c === c)) return;
		reads.push({ c, f });
		reads.sort((a, b) => b.f.date.localeCompare(a.f.date));
		railList.empty();
		for (const r of reads.slice(0, 40)) {
			const d = railList.createDiv("bm-railrow");
			d.createSpan({ cls: "bm-dim", text: r.f.date.slice(5) }); d.createSpan({ cls: "bm-amber", text: r.c.sym }); d.createSpan({ cls: "bm-up", text: r.f.form });
			d.addEventListener("click", () => pick(r.c));
		}
		const l = logList.createDiv();
		l.createSpan({ cls: "bm-dim", text: `${f.date} ` }); l.createSpan({ cls: "bm-amber", text: `${c.sym} ` }); l.createSpan({ text: `${c.name} ` }); l.createSpan({ cls: "bm-up", text: `${f.form} ` }); l.createSpan({ cls: "bm-dim", text: f.what });
		logList.prepend(l);
		while (logList.children.length > 4) logList.lastElementChild?.remove();
		logHead.empty(); logHead.createSpan({ text: "FILING LOG" }); logHead.createSpan({ text: `${NODES.length} COMPANIES · ${reads.length} LOOKED UP · ${SECTORS.length} SECTORS` });
		pulse = { n: c, t: performance.now() };
	}
	function pick(n: Node) {
		focus = n; hover = null; input.value = ""; hits.empty();
		const size = (m: Node) => money.get(m.cik)?.val ?? 0;
		peers = NODES.filter((m) => m !== n && m.industry === n.industry).sort((a, b) => size(b) - size(a)).slice(0, 6);
		Object.assign(want, { x: n.x, y: n.y, z: n.z, dist: 0.75 });
		rail.addClass("is-off"); box.focus();
		card.empty(); card.show();
		const head = card.createDiv("bm-bcardh");
		head.createSpan({ cls: "bm-bsym", text: n.sym }); head.createSpan({ text: n.name });
		head.createEl("button", { cls: "bm-x", text: "×", attr: { "aria-label": "Close" } }).addEventListener("click", home);
		const b = card.createDiv("bm-bcardb");
		b.createDiv({ text: `${SECTORS[n.sector]} · ${n.industry}` }).style.color = `rgb(${COLORS[n.sector].join(",")})`;
		const two = b.createDiv("bm-four"), r = money.get(n.cik);
		const a1 = two.createDiv(), a2 = two.createDiv();
		a1.createDiv({ cls: "bm-dim", text: "Revenue" }); a1.createDiv({ text: r ? `$${big(r.val)}` : "n/a" }); a1.createDiv({ cls: "bm-dim", text: r ? `year to ${r.end}` : "not in the SEC's summary data" });
		a2.createDiv({ cls: "bm-dim", text: "Filings, 90 days" }); const count = a2.createDiv({ text: "…" }), last = a2.createDiv({ cls: "bm-dim" });
		const recent = b.createDiv(); loading(recent);
		if (peers.length) b.createDiv({ cls: "bm-bhead", text: `SAME INDUSTRY · ${peers.length} · ← → TO HOP` });
		for (const m of peers) { const d = b.createDiv("bm-bpeer"); d.createSpan({ cls: "bm-amber", text: m.sym }); d.createSpan({ text: m.name }); d.addEventListener("click", () => pick(m)); }
		b.createDiv({ cls: "bm-src", text: "Revenue and filings: SEC EDGAR, as filed. Industries: Wikipedia's S&P 500 list." });
		filings(n.cik).then((list) => {
			if (gone) return;
			record(n, list);
			if (focus !== n) return;
			const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
			count.setText(String(list.filter((f) => f.date >= since).length)); last.setText(list[0] ? `last ${list[0].date}` : "");
			recent.empty();
			for (const f of list.slice(0, 4)) { const d = recent.createDiv("bm-bfile"); d.createEl("a", { text: `${f.form} · ${f.date}`, href: f.url }); d.createSpan({ cls: "bm-dim", text: ` ${f.what}` }); }
		}).catch((e: unknown) => { if (!gone && focus === n) fail(recent, e); });
	}
	function home() { focus = null; peers = []; card.hide(); rail.removeClass("is-off"); Object.assign(want, { x: 0, y: 0, z: 0, dist: 3.4, pitch: -0.15 }); }

	input.addEventListener("input", () => {
		hits.empty();
		const s = input.value.trim().toLowerCase();
		if (!s) return;
		const rank = (n: Node) => (n.sym.toLowerCase() === s ? 0 : n.name.toLowerCase().startsWith(s) ? 1 : n.sym.toLowerCase().startsWith(s) ? 2 : n.name.toLowerCase().includes(s) ? 3 : 9);
		for (const n of NODES.filter((x) => rank(x) < 9).sort((a, b) => rank(a) - rank(b)).slice(0, 7)) {
			const d = hits.createDiv("bm-bhit");
			d.createSpan({ cls: "bm-amber", text: n.sym }); d.createSpan({ text: n.name }); d.createSpan({ cls: "bm-dim", text: SECTORS[n.sector] });
			d.addEventListener("mousedown", (e) => { e.preventDefault(); pick(n); });
		}
	});
	input.addEventListener("keydown", (e) => { if (e.key === "Enter") hits.querySelector<HTMLElement>(".bm-bhit")?.dispatchEvent(new MouseEvent("mousedown")); e.stopPropagation(); });
	box.addEventListener("keydown", (e) => {
		if (e.key === "Escape") home();
		if (!focus || !peers.length || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
		e.preventDefault();
		const size = (m: Node) => money.get(m.cik)?.val ?? 0, here = focus; // step through the industry, largest first
		const all = NODES.filter((m) => m.industry === here.industry).sort((a, b) => size(b) - size(a));
		pick(all[(all.indexOf(here) + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length]);
	});
	let drag: { x: number; y: number; moved: boolean } | null = null;
	const under = (e: MouseEvent) => {
		const r = canvas.getBoundingClientRect(); let best: Node | null = null, d = 14;
		for (const n of NODES) { const p = proj(n); if (!p) continue; const k = Math.hypot(p[0] - e.clientX + r.left, p[1] - e.clientY + r.top); if (k < d) { d = k; best = n; } }
		return best;
	};
	canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); });
	canvas.addEventListener("pointermove", (e) => {
		if (!drag) { hover = under(e); canvas.toggleClass("bm-click", !!hover); return; }
		const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 4) return;
		want.yaw += dx * 0.006; want.pitch = Math.max(-1.3, Math.min(1.3, want.pitch + dy * 0.006));
		drag = { x: e.clientX, y: e.clientY, moved: true };
	});
	canvas.addEventListener("pointerup", (e) => { const was = drag; drag = null; if (!was || was.moved) return; const n = under(e); if (n) pick(n); else if (focus) home(); });
	canvas.addEventListener("wheel", (e) => { e.preventDefault(); want.dist = Math.max(0.35, Math.min(6, want.dist * (1 + e.deltaY * 0.001))); }, { passive: false });

	const size = () => {
		W = box.clientWidth; H = box.clientHeight;
		const k = window.devicePixelRatio || 1;
		canvas.width = W * k; canvas.height = H * k;
		box.toggleClass("is-narrow", narrow());
	};
	const ro = new ResizeObserver(size);
	ro.observe(box); size();
	raf = window.requestAnimationFrame(loop);
	void (async () => {
		try {
			money = await revenues();
			const top = [...NODES].sort((a, b) => (money.get(b.cik)?.val ?? 0) - (money.get(a.cik)?.val ?? 0)).slice(0, READ_FIRST);
			for (const n of top) {
				if (gone) return;
				try { const list = await filings(n.cik); if (!gone) record(n, list); } catch { /* one company's list can be missing; the rest still load */ }
				await new Promise((r) => window.setTimeout(r, 250)); // SEC asks for at most ten requests a second
			}
		} catch (e) { if (!gone) { logHead.setText("FILING LOG"); fail(logList, e); } }
	})();
	return () => { gone = true; window.cancelAnimationFrame(raf); ro.disconnect(); el.removeClass("bm-mapwrap"); };
};
