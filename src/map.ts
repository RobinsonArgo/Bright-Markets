import L from "leaflet";
import { chokeDays, chokepoints, earthquakes, naturalEvents, planes, quotes, type Choke, type Plane, type Spot } from "./data";
import { LAND } from "./land";
import { chips, fail, lines, loading, num, pct, spark, tone, type Screen } from "./ui";

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const BASES: Record<string, { label: string; url?: string; labels?: string; opts: L.TileLayerOptions }> = {
	dots: { label: "Dots", opts: {} },
	dark: { label: "Dark", url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, labels: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, opts: { maxNativeZoom: 16, maxZoom: 18, attribution: "Map © Esri, HERE, OpenStreetMap contributors" } },
	satellite: { label: "Satellite", url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, labels: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, opts: { maxZoom: 18, attribution: "Imagery © Esri, Maxar, Earthstar Geographics" } },
	night: { label: "Night lights", url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/2012-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg", labels: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, opts: { maxNativeZoom: 8, maxZoom: 12, attribution: "Night lights (2012): NASA GIBS · Labels © Esri" } },
};
/** The dotted world: one small dot for every 1.5 degrees of land. */
function dots() {
	const g = L.layerGroup();
	LAND.split(";").forEach((row, i) => {
		const n = row ? row.split(",").map(Number) : [];
		for (let k = 0; k < n.length; k += 2) for (let j = 0; j < n[k + 1]; j++)
			L.circleMarker([78 - i * 1.5, -179.25 + (n[k] + j) * 1.5], { radius: 1.3, stroke: false, fillColor: "#5b6478", fillOpacity: 0.9, interactive: false }).addTo(g);
	});
	return g;
}
// Main index, city, hours in local time (weekdays; holidays and lunch breaks not included)
const EXCHANGES: { name: string; city: string; sym: string; lat: number; lon: number; tz: string; open: string; close: string }[] = [
	{ name: "S&P 500", city: "New York", sym: "^GSPC", lat: 40.707, lon: -74.011, tz: "America/New_York", open: "09:30", close: "16:00" },
	{ name: "TSX", city: "Toronto", sym: "^GSPTSE", lat: 43.649, lon: -79.382, tz: "America/Toronto", open: "09:30", close: "16:00" },
	{ name: "Bovespa", city: "São Paulo", sym: "^BVSP", lat: -23.546, lon: -46.634, tz: "America/Sao_Paulo", open: "10:00", close: "17:00" },
	{ name: "FTSE 100", city: "London", sym: "^FTSE", lat: 51.515, lon: -0.099, tz: "Europe/London", open: "08:00", close: "16:30" },
	{ name: "CAC 40", city: "Paris", sym: "^FCHI", lat: 48.869, lon: 2.341, tz: "Europe/Paris", open: "09:00", close: "17:30" },
	{ name: "DAX", city: "Frankfurt", sym: "^GDAXI", lat: 50.115, lon: 8.678, tz: "Europe/Berlin", open: "09:00", close: "17:30" },
	{ name: "SMI", city: "Zurich", sym: "^SSMI", lat: 47.371, lon: 8.537, tz: "Europe/Zurich", open: "09:00", close: "17:30" },
	{ name: "Nifty 50", city: "Mumbai", sym: "^NSEI", lat: 19.06, lon: 72.86, tz: "Asia/Kolkata", open: "09:15", close: "15:30" },
	{ name: "Shanghai", city: "Shanghai", sym: "000001.SS", lat: 31.234, lon: 121.507, tz: "Asia/Shanghai", open: "09:30", close: "15:00" },
	{ name: "Hang Seng", city: "Hong Kong", sym: "^HSI", lat: 22.284, lon: 114.158, tz: "Asia/Hong_Kong", open: "09:30", close: "16:00" },
	{ name: "Nikkei 225", city: "Tokyo", sym: "^N225", lat: 35.683, lon: 139.778, tz: "Asia/Tokyo", open: "09:00", close: "15:30" },
	{ name: "KOSPI", city: "Seoul", sym: "^KS11", lat: 37.523, lon: 126.927, tz: "Asia/Seoul", open: "09:00", close: "15:30" },
	{ name: "ASX 200", city: "Sydney", sym: "^AXJO", lat: -33.864, lon: 151.208, tz: "Australia/Sydney", open: "10:00", close: "16:00" },
];
function isOpen(x: (typeof EXCHANGES)[number]) {
	const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: x.tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((a) => [a.type, a.value]));
	const t = `${p.hour}:${p.minute}`;
	return !["Sat", "Sun"].includes(p.weekday) && t >= x.open && t < x.close;
}
const LAYERS: [string, string][] = [["exchanges", "Exchanges"], ["ships", "Ships"], ["planes", "Aircraft"], ["quakes", "Earthquakes"], ["events", "Fires & storms"]];

export const mapScreen: Screen = (el, host) => {
	const s = host.settings.map;
	el.addClass("bm-mapwrap");
	const holder = el.createDiv("bm-map");
	const left = el.createDiv("bm-side bm-left"), right = el.createDiv("bm-side bm-right");
	right.hide();
	const top = el.createDiv("bm-maptop");
	const map = L.map(holder, { preferCanvas: true, zoomControl: false, worldCopyJump: true, minZoom: 2 }).setView([25, 10], 2);
	L.control.zoom({ position: "bottomright" }).addTo(map);
	let base: L.Layer | null = null, labels: L.Layer | null = null;
	const marks = L.layerGroup().addTo(map);
	let gone = false, run = 0;
	const setBase = () => {
		base?.remove(); labels?.remove();
		const b = BASES[s.base] ?? BASES.dark;
		base = (b.url ? L.tileLayer(b.url, b.opts) : dots()).addTo(map);
		labels = b.labels ? L.tileLayer(b.labels, { maxNativeZoom: b.opts.maxNativeZoom, maxZoom: 18 }).addTo(map) : null;
	};
	chips(top, LAYERS, (id) => id === s.layer, (id) => { s.layer = id; void host.saveSettings(); right.hide(); if (id !== "planes") map.setView([25, 10], 2); void load(); });
	chips(top, Object.entries(BASES).map(([k, v]) => [k, v.label]), (id) => id === s.base, (id) => { s.base = id; void host.saveSettings(); setBase(); });
	const panel = (title: string, sub: string) => {
		right.empty(); right.show();
		const x = right.createEl("button", { cls: "bm-x", text: "×", attr: { "aria-label": "Close" } });
		x.addEventListener("click", () => right.hide());
		right.createDiv({ cls: "bm-h", text: title });
		right.createDiv({ cls: "bm-dim", text: sub });
		return right;
	};
	const stat = (p: HTMLElement, k: string, v: string) => { const d = p.createDiv("bm-stat"); d.createDiv({ cls: "bm-dim", text: k }); d.createDiv({ text: v }); };
	const row = (p: HTMLElement, name: string, value: string, cls: string, open: () => void, sp?: number[]) => {
		const r = p.createDiv("bm-row");
		r.createSpan({ cls: "bm-grow", text: name });
		if (sp) spark(r, sp, 50, 16);
		r.createSpan({ cls, text: value });
		r.addEventListener("click", () => { p.querySelectorAll(".is-on").forEach((q) => q.removeClass("is-on")); r.addClass("is-on"); open(); });
		return r;
	};
	const dot = (lat: number, lon: number, color: string, radius: number, tip: string, open: () => void) =>
		L.circleMarker([lat, lon], { radius, color, weight: 1, fillColor: color, fillOpacity: 0.55 }).bindTooltip(tip).on("click", open).addTo(marks);

	async function openChoke(c: Choke) {
		map.flyTo([c.lat, c.lon], 6, { duration: 1 });
		const p = panel(c.name, `${c.lat.toFixed(2)}°, ${c.lon.toFixed(2)}°`);
		p.createDiv({ cls: `bm-bignum ${tone(c.change)}`, text: pct(c.change, 0) });
		p.createDiv({ cls: "bm-dim", text: "ships a day, last 7 days against the past year" });
		stat(p, "7-day average", c.week.toFixed(1)); stat(p, "Past-year average", c.year.toFixed(1));
		const body = p.createDiv(); loading(body);
		try {
			const d = await chokeDays(c.id);
			body.empty();
			lines(body, d.map((x) => x.date), [{ name: "Ships", color: "#e8ecf5", v: d.map((x) => x.n_total) }, { name: "Tankers", color: "#f2a24b", v: d.map((x) => x.n_tanker) }], (n) => n.toFixed(0), true);
			const w = d.slice(-7), sum = (k: "n_tanker" | "n_container" | "n_dry_bulk" | "n_general_cargo" | "n_roro" | "n_total") => w.reduce((a, x) => a + x[k], 0), tot = sum("n_total") || 1;
			body.createDiv({ cls: "bm-sec", text: "By type, last 7 days" });
			for (const [k, n] of [["Tankers", sum("n_tanker")], ["Container", sum("n_container")], ["Dry bulk", sum("n_dry_bulk")], ["Other cargo", sum("n_general_cargo") + sum("n_roro")]] as [string, number][]) {
				const r = body.createDiv("bm-bar");
				r.createSpan({ text: k }); r.createDiv("bm-track").createDiv("bm-fill").style.width = `${(n / tot) * 100}%`; r.createSpan({ text: `${((n / tot) * 100).toFixed(0)}%` });
			}
		} catch (e) { fail(body, e); }
		p.createDiv({ cls: "bm-src", text: "Source: IMF PortWatch. Updated weekly, so the latest days arrive late." });
	}
	function openSpot(x: Spot, src: string) {
		map.flyTo([x.lat, x.lon], 6, { duration: 1 });
		const p = panel(x.name, x.note);
		stat(p, "When", new Date(x.time).toLocaleString());
		p.createEl("a", { text: "Open the report", href: x.url });
		p.createDiv({ cls: "bm-src", text: src });
	}
	function openPlane(a: Plane) {
		const p = panel(a.call || a.id, `Registered in ${a.country}`);
		stat(p, "Altitude", `${Math.round(a.alt * 3.28084).toLocaleString()} ft`); stat(p, "Speed", `${Math.round(a.speed * 1.94384)} kt`); stat(p, "Heading", `${Math.round(a.track)}°`);
		p.createDiv({ cls: "bm-src", text: "Source: The OpenSky Network. Anonymous access has a daily limit." });
	}

	async function load() {
		const me = ++run;
		marks.clearLayers(); loading(left);
		const layer = s.layer;
		try {
			if (layer === "ships") {
				const { list, date } = await chokepoints();
				if (gone || me !== run) return;
				left.empty();
				left.createDiv({ cls: "bm-sec", text: `Chokepoints · data to ${date}` });
				for (const c of list) {
					row(left, c.name, pct(c.change, 0), tone(c.change), () => void openChoke(c));
					dot(c.lat, c.lon, c.change < 0 ? "#f0525f" : "#33d1e0", 4 + Math.sqrt(c.week) * 0.7, `${c.name}: ${c.week.toFixed(0)} ships a day (${pct(c.change, 0)})`, () => void openChoke(c));
				}
			} else if (layer === "exchanges") {
				const qs = await quotes(EXCHANGES.map((x) => x.sym));
				if (gone || me !== run) return;
				left.empty();
				left.createDiv({ cls: "bm-sec", text: "Main index, latest session" });
				for (const x of EXCHANGES) {
					const k = qs.get(x.sym), open = isOpen(x);
					const show = () => {
						map.flyTo([x.lat, x.lon], 4, { duration: 1 });
						const p = panel(x.name, `${x.city} · ${open ? "open now" : "closed"}`);
						if (k) { p.createDiv({ cls: `bm-bignum ${tone(k.change)}`, text: pct(k.change) }); stat(p, "Level", num(k.price)); spark(p, k.spark, 240, 70); }
						stat(p, "Local time", new Date().toLocaleTimeString("en-US", { timeZone: x.tz, hour: "numeric", minute: "2-digit" }));
						stat(p, "Hours", `${x.open}–${x.close}`);
						p.createDiv({ cls: "bm-src", text: "Prices: Yahoo Finance. Holidays and lunch breaks aren't counted in open/closed." });
					};
					row(left, `${open ? "●" : "○"} ${x.name}`, k ? pct(k.change) : "n/a", k ? tone(k.change) : "bm-dim", show, k?.spark);
					dot(x.lat, x.lon, !k ? "#8b93a5" : k.change >= 0 ? "#2fd08a" : "#f0525f", open ? 9 : 6, `${x.name} ${k ? pct(k.change) : ""} · ${open ? "open" : "closed"}`, show);
				}
			} else if (layer === "planes") {
				if (map.getZoom() < 4) map.setView([39, -84], 5, { animate: false });
				const b = map.getBounds();
				const list = await planes(b.getSouth(), Math.max(-180, b.getWest()), b.getNorth(), Math.min(180, b.getEast()));
				if (gone || me !== run) return;
				left.empty();
				left.createDiv({ cls: "bm-sec", text: `${list.length.toLocaleString()} aircraft in view` });
				left.createEl("button", { text: "Refresh for this view" }).addEventListener("click", () => void load());
				left.createDiv({ cls: "bm-dim", text: "Move or zoom the map, then refresh." });
				for (const a of list) dot(a.lat, a.lon, "#f2d04b", 2, `${a.call || a.id} · ${a.country}`, () => openPlane(a));
				const per = new Map<string, number>();
				list.forEach((a) => per.set(a.country, (per.get(a.country) ?? 0) + 1));
				left.createDiv({ cls: "bm-sec", text: "Country of registration" });
				for (const [c, n] of [...per].sort((x, y) => y[1] - x[1]).slice(0, 12)) { const r = left.createDiv("bm-row bm-static"); r.createSpan({ cls: "bm-grow", text: c }); r.createSpan({ text: String(n) }); }
			} else {
				const quakes = layer === "quakes";
				const list = quakes ? await earthquakes() : await naturalEvents();
				if (gone || me !== run) return;
				const src = quakes ? "Source: U.S. Geological Survey." : "Source: NASA EONET.";
				left.empty();
				left.createDiv({ cls: "bm-sec", text: quakes ? "Magnitude 4.5+, past week" : "Open events, past 30 days" });
				for (const x of list) dot(x.lat, x.lon, quakes ? "#c58bff" : "#ff8c3a", quakes ? Math.max(3, (x.value - 3.5) * 4) : 4, `${x.name} · ${x.note}`, () => openSpot(x, src));
				for (const x of list.slice(0, 60)) row(left, x.name, quakes ? x.value.toFixed(1) : new Date(x.time).toLocaleDateString("en-US", { month: "short", day: "numeric" }), "bm-dim", () => openSpot(x, src));
			}
		} catch (e) { if (!gone && me === run) fail(left, e); }
	}
	setBase();
	void load();
	const ro = new ResizeObserver(() => map.invalidateSize());
	ro.observe(holder);
	return () => { gone = true; ro.disconnect(); map.remove(); el.removeClass("bm-mapwrap"); };
};
