import type { Plugin } from "obsidian";

export interface Settings {
	tab: string;
	watch: string[];
	market: { symbol: string; range: string; kind: string; ind: string[]; compare: string; group: string; view: string };
	map: { base: string; layer: string };
	articles: string[];
	money: Record<string, Record<string, string>>;
	moneyTab: string;
	starterMade?: string; // when Argo-Link setup's watch list was last applied
	welcomed?: boolean; // the first-open questions were shown
}
export interface Host extends Plugin { settings: Settings; saveSettings(): Promise<void> }
/** One tab's screen. `el` is empty when build runs; cleanup runs when the tab is left. */
export type Screen = (el: HTMLElement, host: Host) => void | (() => void);

const NS = "http://www.w3.org/2000/svg";
export function svg(parent: Element, tag: string, attrs: Record<string, string | number>, text?: string) {
	const e = parent.ownerDocument.createElementNS(NS, tag);
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
	if (text !== undefined) e.textContent = text;
	parent.appendChild(e);
	return e;
}
export function spark(parent: HTMLElement, v: number[], w = 70, h = 20, color?: string) {
	const s = svg(parent, "svg", { class: "bm-spark", viewBox: `0 0 ${w} ${h}`, width: w, height: h, preserveAspectRatio: "none" });
	if (v.length < 2) return s;
	const lo = Math.min(...v), hi = Math.max(...v), d = hi - lo || 1;
	svg(s, "polyline", { fill: "none", stroke: color ?? (v[v.length - 1] >= v[0] ? "#2fd08a" : "#f0525f"), "stroke-width": 1.2, "vector-effect": "non-scaling-stroke", points: v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 1 - ((x - lo) / d) * (h - 2)).toFixed(1)}`).join(" ") });
	return s;
}
export interface Line { name: string; color: string; v: number[]; fill?: boolean }
/** A simple line chart with a hover read-out. */
export function lines(parent: HTMLElement, xs: string[], ls: Line[], fmt: (n: number) => string, zero = false) {
	const W = 800, H = 260, L = 64, B = 22, T = 8;
	const box = parent.createDiv("bm-lines");
	const legend = box.createDiv("bm-legend");
	const root = svg(box, "svg", { viewBox: `0 0 ${W} ${H}`, class: "bm-linechart" });
	const all = ls.flatMap((l) => l.v);
	const lo0 = Math.min(...all, zero ? 0 : Infinity), hi0 = Math.max(...all), pad = (hi0 - lo0 || 1) * 0.04;
	const lo = zero && lo0 >= 0 ? 0 : lo0 - pad, hi = hi0 + pad;
	const x = (i: number) => L + (i / Math.max(1, xs.length - 1)) * (W - L - 8), y = (n: number) => T + (1 - (n - lo) / (hi - lo)) * (H - B - T);
	for (let k = 0; k <= 4; k++) {
		const n = lo + ((hi - lo) * k) / 4;
		svg(root, "line", { x1: L, x2: W - 8, y1: y(n), y2: y(n), class: "bm-grid" });
		svg(root, "text", { x: L - 6, y: y(n) + 4, "text-anchor": "end", class: "bm-axis" }, fmt(n));
	}
	for (let k = 0; k <= 5; k++) {
		const i = Math.round(((xs.length - 1) * k) / 5);
		svg(root, "text", { x: x(i), y: H - 6, "text-anchor": k === 0 ? "start" : k === 5 ? "end" : "middle", class: "bm-axis" }, xs[i]);
	}
	for (const l of ls) {
		const pts = l.v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
		if (l.fill) svg(root, "polygon", { points: `${x(0)},${y(lo)} ${pts} ${x(l.v.length - 1)},${y(lo)}`, fill: l.color, opacity: 0.12 });
		svg(root, "polyline", { points: pts, fill: "none", stroke: l.color, "stroke-width": 1.6 });
	}
	const cursor = svg(root, "line", { y1: T, y2: H - B, class: "bm-cursor", visibility: "hidden" });
	const show = (i: number) => {
		legend.empty();
		legend.createSpan({ cls: "bm-dim", text: xs[i] });
		for (const l of ls) { const s = legend.createSpan({ text: `${l.name} ${fmt(l.v[i])}` }); s.style.color = l.color; }
	};
	show(xs.length - 1);
	root.addEventListener("mousemove", (e) => {
		const r = root.getBoundingClientRect();
		const i = Math.max(0, Math.min(xs.length - 1, Math.round((((e).clientX - r.left) / r.width * W - L) / (W - L - 8) * (xs.length - 1))));
		cursor.setAttribute("x1", String(x(i))); cursor.setAttribute("x2", String(x(i))); cursor.setAttribute("visibility", "visible");
		show(i);
	});
	root.addEventListener("mouseleave", () => { cursor.setAttribute("visibility", "hidden"); show(xs.length - 1); });
}
export function chips(parent: HTMLElement, options: [string, string][], isOn: (id: string) => boolean, pick: (id: string) => void) {
	const row = parent.createDiv("bm-chips");
	const paint = () => row.querySelectorAll<HTMLElement>("button").forEach((b) => b.toggleClass("is-on", isOn(b.dataset.id ?? "")));
	for (const [id, label] of options) {
		const b = row.createEl("button", { text: label });
		b.dataset.id = id;
		b.addEventListener("click", () => { pick(id); paint(); });
	}
	paint();
	return row;
}
export const pct = (n: number, d = 2) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(d)}%`;
export const tone = (n: number) => (n > 0 ? "bm-up" : n < 0 ? "bm-down" : "bm-dim");
export const usd = (n: number, d = 0) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 10 ? 4 : 2 });
export const big = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(0));
export function fail(el: HTMLElement, e: unknown) {
	el.empty();
	el.createDiv({ cls: "bm-msg", text: `Couldn't load this: ${e instanceof Error ? e.message : String(e)}` });
}
export function loading(el: HTMLElement) { el.empty(); el.createDiv({ cls: "bm-msg", text: "Loading…" }); }
/** Run `fn` every `sec` seconds while `el` is on screen. Each source's cache time in data.ts decides how often it's really asked. */
export function live(el: HTMLElement, fn: () => void, sec = 60): () => void {
	const t = window.setInterval(() => { if (!el.ownerDocument.hidden && el.isShown()) fn(); }, sec * 1000);
	return () => window.clearInterval(t);
}
/** Green-red or purple-teal shade for a value from -1 to 1. */
export function shade(v: number, warm: [number, number, number], cool: [number, number, number]) {
	const c = v >= 0 ? cool : warm, a = Math.min(1, Math.abs(v));
	return `rgb(${c.map((x) => Math.round(22 + (x - 22) * a)).join(",")})`;
}
