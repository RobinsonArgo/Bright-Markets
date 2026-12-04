// The opening scene: a tilted world of dots and coastlines, with a floating agent for each data source.
import { chokepoints, earthquakes, heatSpots, planes, positioning, predictions, quotes, views } from "./data";
import { COAST, LAND } from "./land";
import { EXCHANGES } from "./exchanges";
import { live, pct, spark, type Host } from "./ui";

interface Place { lat: number; lon: number; w: number }
interface Agent { id: string; name: string; tile: string; color: [number, number, number]; lon: number; lat: number; h: number; go: string; places: Place[]; load: () => Promise<{ value: string; note: string; line: number[]; places: Place[] }> }

/** Group points into 4-degree cells and keep the heaviest. */
function cells(pts: Place[], keep: number): Place[] {
	const m = new Map<string, Place & { n: number }>();
	for (const p of pts) {
		const k = `${Math.round(p.lat / 4)},${Math.round(p.lon / 4)}`, c = m.get(k);
		if (c) { c.w += p.w; c.n++; } else m.set(k, { lat: p.lat, lon: p.lon, w: p.w, n: 1 });
	}
	return [...m.values()].sort((a, b) => b.w - a.w).slice(0, keep);
}
const norm = (p: Place[]) => { const m = Math.max(...p.map((x) => x.w), 1e-9); return p.map((x) => ({ ...x, w: x.w / m })); };
const NY = { lat: 40.7, lon: -74, w: 1 }, CHI = { lat: 41.88, lon: -87.6, w: 1 }, SF = { lat: 37.8, lon: -122.4, w: 1 };

const agents = (host: Host): Agent[] => [
	{ id: "ais", name: "AIS", tile: "Ships", color: [120, 220, 240], lon: 150, lat: 38, h: 0.36, go: "map:ships", places: [], load: async () => {
		const { list } = await chokepoints(), n = Math.min(...list.map((c) => c.days.length));
		const line = [...Array(n).keys()].map((i) => list.reduce((a, c) => a + c.days[c.days.length - n + i], 0));
		return { value: Math.round(line[n - 1]).toLocaleString(), note: `through ${list.length} chokepoints a day`, line, places: list.map((c) => ({ lat: c.lat, lon: c.lon, w: c.week })) };
	} },
	{ id: "orbit", name: "Orbit", tile: "From orbit", color: [255, 226, 170], lon: 45, lat: 55, h: 0.58, go: "map:heat", places: [], load: async () => {
		const h = await heatSpots(), by = new Map<string, number>();
		h.forEach((x) => { const k = x.time.slice(0, -6); by.set(k, (by.get(k) ?? 0) + 1); }); // per hour
		return { value: h.length.toLocaleString(), note: "heat detections in 24 h", line: [...by].sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1]), places: cells(h.map((x) => ({ lat: x.lat, lon: x.lon, w: x.mw })), 14) };
	} },
	{ id: "flight", name: "Flight", tile: "Aircraft", color: [255, 176, 92], lon: 5, lat: 58, h: 0.44, go: "map:planes", places: [], load: async () => {
		const p = await planes(-60, -180, 80, 180), top = cells(p.map((x) => ({ lat: x.lat, lon: x.lon, w: 1 })), 12);
		return { value: p.length.toLocaleString(), note: "in the air and reporting", line: [], places: top };
	} },
	{ id: "seismic", name: "Seismic", tile: "Earthquakes", color: [197, 139, 255], lon: 108, lat: 55, h: 0.5, go: "map:quakes", places: [], load: async () => {
		const q = await earthquakes(), days = Array<number>(7).fill(0);
		q.forEach((x) => { days[Math.max(0, 6 - Math.floor((Date.now() - x.time) / 86400000))]++; });
		return { value: String(q.length), note: `this week · strongest ${q[0]?.value.toFixed(1) ?? "none"}`, line: days, places: q.slice(0, 14).map((x) => ({ lat: x.lat, lon: x.lon, w: 10 ** (x.value - 6) })) };
	} },
	{ id: "crowd", name: "Crowd", tile: "Predictions", color: [255, 120, 140], lon: -98, lat: 58, h: 0.38, go: "predictions", places: [NY], load: async () => {
		const all = await predictions(), b = all.find((x) => x.tags.includes("Economy")) ?? all[0];
		return { value: `${b.outcomes[0].p.toFixed(0)}%`, note: `${b.outcomes[0].name} · ${b.title}`, line: [], places: [NY] };
	} },
	{ id: "filings", name: "Filings", tile: "Positioning", color: [150, 150, 255], lon: -70, lat: 62, h: 0.58, go: "positioning", places: [CHI], load: async () => {
		const all = await positioning(), k = [...all].sort((a, b) => Math.abs(b.pct[b.pct.length - 1] - 50) - Math.abs(a.pct[a.pct.length - 1] - 50))[0];
		return { value: `${k.pct[k.pct.length - 1].toFixed(0)}%`, note: `${k.name}, rank in its past year`, line: k.net.slice(-52), places: [CHI] };
	} },
	{ id: "readers", name: "Readers", tile: "Attention", color: [140, 235, 180], lon: -140, lat: 50, h: 0.3, go: "attention", places: [SF], load: async () => {
		const res = await Promise.all(host.settings.articles.map(async (a) => ({ a, d: await views(a, 90).catch(() => []) })));
		const top = res.filter((r) => r.d.length > 7).map((r) => { const v = r.d.map((x) => x.v), med = [...v].sort((x, y) => x - y)[v.length >> 1] || 1; return { a: r.a, v, x: v[v.length - 1] / med }; }).sort((x, y) => y.x - x.x)[0];
		return { value: `${top.x.toFixed(1)}×`, note: `normal readers · ${top.a}`, line: top.v, places: [SF] };
	} },
	{ id: "tape", name: "Tape", tile: "Exchanges", color: [235, 240, 250], lon: -22, lat: 62, h: 0.62, go: "map:exchanges", places: [], load: async () => {
		const qs = await quotes(EXCHANGES.map((e) => e.sym)), sp = qs.get("^GSPC");
		return { value: sp ? pct(sp.change) : "n/a", note: "S&P 500, latest session", line: sp?.spark ?? [], places: EXCHANGES.map((e) => ({ lat: e.lat, lon: e.lon, w: 0.3 + Math.min(1, Math.abs(qs.get(e.sym)?.change ?? 0) / 2) })) };
	} },
];

export function worldScene(el: HTMLElement, host: Host, go: (layer: string) => void): () => void {
	const box = el.createDiv("bm-world"), canvas = box.createEl("canvas");
	const title = box.createDiv("bm-worldtitle");
	title.createDiv({ text: "Bright Markets" }); title.createDiv({ cls: "bm-dim", text: "What ships, satellites, aircraft, bets and readers show." });
	const strip = box.createDiv("bm-strip2");
	const ctx = canvas.getContext("2d");
	const list = agents(host);
	let gone = false, focus = "", raf = 0, W = 0, H = 0, ground: HTMLCanvasElement | null = null;
	const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	let seed = 7;
	const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const stars = [...Array(260).keys()].map(() => ({ x: rnd(), y: rnd(), r: 0.3 + rnd() * rnd() * 1.6, p: rnd() * 6.3 }));
	const jitter = [...Array(60).keys()].map(() => ({ a: rnd() * 6.3, r: Math.sqrt(rnd()), s: 0.4 + rnd() }));

	const proj = (lat: number, lon: number, h = 0): [number, number] => {
		const x = lon / 180, y = (lat - 12) / 90, d = 1 + y * 0.42, s = Math.min(W * 0.41, H * 0.95);
		return [W / 2 + (x / d) * s, H * 0.56 - (y / d) * s * 0.36 - (h / d) * s * 0.62];
	};
	const place = (a: Agent): [number, number] => proj(a.lat, a.lon, a.h);
	const set = (id: string) => {
		focus = id;
		strip.toggleClass("is-focus", !!id);
		strip.querySelectorAll<HTMLElement>(".bm-wtile").forEach((t) => t.toggleClass("is-on", t.dataset.id === id));
		if (still) draw(0);
	};
	const open = (a: Agent) => {
		if (a.go.startsWith("map:")) return go(a.go.slice(4));
		host.settings.tab = a.go; void host.saveSettings();
		host.app.workspace.trigger("bright-markets:redraw");
	};

	function paintGround() {
		const k = window.devicePixelRatio || 1;
		canvas.width = W * k; canvas.height = H * k;
		ground = canvas.ownerDocument.createElement("canvas");
		ground.width = W * k; ground.height = H * k;
		const g = ground.getContext("2d");
		if (!g) return;
		g.scale(k, k);
		for (const c of [[0.3, 0.62, 0.34], [0.62, 0.78, 0.28], [0.78, 0.35, 0.3], [0.45, 0.2, 0.3]]) { // faint clouds
			const r = g.createRadialGradient(W * c[0], H * c[1], 0, W * c[0], H * c[1], W * c[2]);
			r.addColorStop(0, "rgba(90,100,125,.13)"); r.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = r; g.fillRect(0, 0, W, H);
		}
		LAND.split(";").forEach((row, i) => {
			const n = row ? row.split(",").map(Number) : [], lat = 78 - i * 1.5;
			for (let a = 0; a < n.length; a += 2) for (let j = 0; j < n[a + 1]; j++) {
				const lon = -179.25 + (n[a] + j) * 1.5, [x, y] = proj(lat, lon), [x2, y2] = proj(lat - 1.5, lon + ((i + j) % 2 ? 1.5 : -1.5));
				g.strokeStyle = "rgba(150,160,185,.09)"; g.lineWidth = 0.5;
				g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
				g.fillStyle = "rgba(190,200,220,.34)"; g.fillRect(x - 0.5, y - 0.5, 1, 1);
			}
		});
		g.lineJoin = "round";
		for (const [w, c] of [[2.6, "rgba(160,175,210,.10)"], [0.8, "rgba(215,222,238,.55)"]] as [number, string][]) {
			g.lineWidth = w; g.strokeStyle = c;
			for (const shape of COAST.split(";")) {
				const n = shape.split(",").map(Number);
				g.beginPath();
				for (let i = 0; i < n.length; i += 2) { const [x, y] = proj(n[i + 1], n[i]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
				g.stroke();
			}
		}
	}
	function draw(now: number) {
		if (!ctx || !W || !ground) return;
		const t = now / 1000, k = window.devicePixelRatio || 1;
		ctx.setTransform(k, 0, 0, k, 0, 0);
		ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
		ctx.clearRect(0, 0, W, H);
		ctx.globalAlpha = focus ? 0.55 : 1;
		ctx.drawImage(ground, 0, 0, W, H);
		ctx.globalCompositeOperation = "lighter";
		for (const s of stars) {
			ctx.globalAlpha = (0.25 + 0.35 * (1 + Math.sin(t * 0.8 + s.p)) / 2) * (focus ? 0.7 : 1);
			ctx.fillStyle = "#dfe6f5"; ctx.beginPath(); ctx.arc(s.x * W, s.y * H, s.r, 0, 6.3); ctx.fill();
			if (s.r > 1.35) { ctx.globalAlpha *= 0.4; ctx.fillRect(s.x * W - 5, s.y * H - 0.3, 10, 0.6); ctx.fillRect(s.x * W - 0.3, s.y * H - 5, 0.6, 10); }
		}
		list.forEach((a, n) => {
			const dim = focus && focus !== a.id ? 0.16 : 1, c = a.color.join(","), [ax, ay] = place(a);
			a.places.forEach((p, i) => {
				const [px, py] = proj(p.lat, p.lon), mx = (ax * 2 + px) / 3, my = ay + (py - ay) * 0.45;
				const at = (u: number): [number, number] => [(1 - u) ** 2 * ax + 2 * u * (1 - u) * mx + u * u * px, (1 - u) ** 2 * ay + 2 * u * (1 - u) * my + u * u * py];
				for (let b = -2; b <= 2; b++) { // a fan of thin strands
					ctx.globalAlpha = dim * (a.places.length > 4 ? 0.13 : 0.2) * (0.5 + p.w / 2);
					ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 0.7;
					ctx.beginPath(); ctx.moveTo(ax + b, ay + 4); ctx.quadraticCurveTo(mx + b * 5, my, px + b * 2.4 * (0.4 + p.w), py); ctx.stroke();
				}
				for (let d = 0; d < 3; d++) {
					const [x, y] = at((t * 0.22 + d / 3 + i * 0.13 + n * 0.07) % 1);
					ctx.globalAlpha = dim * 0.85; ctx.fillStyle = `rgb(${c})`;
					ctx.beginPath(); ctx.arc(x, y, 1.1, 0, 6.3); ctx.fill();
				}
				const R = 7 + p.w * 24;
				ctx.save(); ctx.translate(px, py); ctx.scale(1, 0.42);
				const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
				g.addColorStop(0, `rgba(${c},.55)`); g.addColorStop(0.35, `rgba(${c},.18)`); g.addColorStop(1, `rgba(${c},0)`);
				ctx.globalAlpha = dim * (0.75 + 0.25 * Math.sin(t * 1.6 + i)); ctx.fillStyle = g;
				ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.3); ctx.fill();
				ctx.globalAlpha = dim * 0.28; ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = 0.8;
				ctx.beginPath(); ctx.arc(0, 0, R * (0.4 + ((t * 0.35 + i * 0.2) % 1) * 0.7), 0, 6.3); ctx.stroke();
				ctx.restore();
				const many = Math.round(6 + p.w * 26);
				for (let j = 0; j < many; j++) {
					const q = jitter[(j + i * 7) % jitter.length];
					ctx.globalAlpha = dim * (0.35 + 0.5 * Math.abs(Math.sin(t * q.s + q.a))); ctx.fillStyle = `rgb(${c})`;
					ctx.fillRect(px + Math.cos(q.a) * q.r * R * 0.8, py + Math.sin(q.a) * q.r * R * 0.34, 1.1, 1.1);
				}
			});
			// the agent itself: a bright core inside tilted rings
			ctx.globalAlpha = dim;
			const core = ctx.createRadialGradient(ax, ay, 0, ax, ay, 16);
			core.addColorStop(0, "rgba(255,255,255,.95)"); core.addColorStop(0.14, `rgba(${c},.8)`); core.addColorStop(1, `rgba(${c},0)`);
			ctx.fillStyle = core; ctx.beginPath(); ctx.arc(ax, ay, 16, 0, 6.3); ctx.fill();
			ctx.strokeStyle = `rgba(${c},.7)`; ctx.lineWidth = 0.9;
			for (let r = 0; r < 3; r++) {
				const turn = (r - 1) * 0.5 + Math.sin(t * 0.3 + n) * 0.12, rx = 24 - r * 3, ry = 7 + r;
				ctx.beginPath(); ctx.ellipse(ax, ay, rx, ry, turn, 0, 6.3); ctx.stroke();
				const u = t * (0.9 + r * 0.3) + n, ex = Math.cos(u) * rx, ey = Math.sin(u) * ry;
				ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ax + ex * Math.cos(turn) - ey * Math.sin(turn), ay + ex * Math.sin(turn) + ey * Math.cos(turn), 1.4, 0, 6.3); ctx.fill();
			}
			ctx.globalCompositeOperation = "source-over";
			const flip = ax > W - 110, lx = ax + (flip ? -30 : 30);
			ctx.textAlign = flip ? "right" : "left"; ctx.globalAlpha = dim;
			ctx.font = "9px ui-sans-serif, system-ui"; ctx.fillStyle = "#7c8496"; ctx.fillText(`AGENT ${String(n + 1).padStart(2, "0")}`, lx, ay - 5);
			ctx.font = "600 12px ui-sans-serif, system-ui"; ctx.fillStyle = "#e9ecf2"; ctx.fillText(a.name, lx, ay + 8);
			ctx.globalCompositeOperation = "lighter";
		});
	}
	const loop = (now: number) => {
		if (gone) return;
		if (box.isConnected && box.offsetParent !== null) draw(now);
		raf = window.requestAnimationFrame(loop);
	};
	const near = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); return list.find((a) => { const [x, y] = place(a); return Math.hypot(e.clientX - r.left - x, e.clientY - r.top - y) < 30; }); };
	canvas.addEventListener("mousemove", (e) => { const a = near(e); canvas.toggleClass("bm-click", !!a); set(a?.id ?? ""); });
	canvas.addEventListener("mouseleave", () => set(""));
	canvas.addEventListener("click", (e) => { const a = near(e); if (a) open(a); });
	const fills = list.map((a) => {
		const t = strip.createDiv("bm-wtile");
		t.dataset.id = a.id;
		t.createDiv({ cls: "bm-dim", text: a.tile });
		const v = t.createDiv({ cls: "bm-wval", text: "…" }), note = t.createDiv({ cls: "bm-dim", text: "Loading" });
		t.addEventListener("mouseenter", () => set(a.id)); t.addEventListener("mouseleave", () => set("")); t.addEventListener("click", () => open(a));
		return (quiet: boolean) => a.load().then((r) => {
			if (gone) return;
			a.places = norm(r.places); v.setText(r.value); note.setText(r.note); note.title = r.note;
			t.querySelector("svg")?.remove();
			if (r.line.length > 1) spark(t, r.line, 100, 22, `rgb(${a.color.join(",")})`);
			if (still) draw(0);
		}).catch((e: unknown) => { if (!gone && !quiet) { v.setText("n/a"); note.setText(e instanceof Error ? e.message : String(e)); } });
	});
	fills.forEach((f) => void f(false));
	const stop = live(box, () => fills.forEach((f) => void f(true)));
	const size = () => {
		W = box.clientWidth; H = box.clientHeight;
		strip.toggleClass("is-narrow", W < 900);
		if (W && H) { paintGround(); if (still) draw(0); }
	};
	const ro = new ResizeObserver(size);
	ro.observe(box);
	size();
	if (!still) raf = window.requestAnimationFrame(loop);
	return () => { gone = true; stop(); window.cancelAnimationFrame(raf); ro.disconnect(); };
}
