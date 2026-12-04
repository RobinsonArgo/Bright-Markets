import L from "leaflet";
import { chokeDays, chokepoints, companyJets, earthquakes, heatSpots, naturalEvents, planes, quotes, SHIP_TYPES, vessels, type Choke, type Heat, type Plane, type Spot, type Vessel } from "./data";
import { EXCHANGES, isOpen } from "./exchanges";
import { JETS } from "./jets";
import { LAND } from "./land";
import { chips, fail, lines, live, loading, num, pct, spark, tone, type Screen } from "./ui";
import { worldScene } from "./world";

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
const LAYERS: [string, string][] = [["world", "World"], ["ships", "Ships"], ["heat", "From orbit"], ["planes", "Aircraft"], ["exchanges", "Exchanges"], ["quakes", "Earthquakes"], ["events", "Fires & storms"]];
// Places known for steady heat: name, south, west, north, east
const REGIONS: [string, number, number, number, number][] = [
	["Australia", -39, 113, -11, 154], ["Amazon basin", -15, -74, 3, -48], ["Venezuela", 5, -73, 12, -60], ["Indonesia & Malaysia", -10, 95, 8, 141], ["Persian Gulf", 23.5, 47, 30.5, 57], ["Iraq", 29.5, 41, 37, 48.5],
	["Libya", 24, 10, 33, 25], ["Niger Delta", 3.8, 4.8, 7, 9], ["Central Africa", -14, 10, 5, 33], ["European Russia", 48, 35, 68, 60], ["Western Siberia", 56, 60, 72, 90], ["Ukraine", 45, 23, 52, 40],
	["India", 8, 68, 32, 90], ["Southeast Asia", 9, 92, 24, 109], ["Permian Basin", 30.5, -104.5, 33.5, -100.5], ["California", 32.5, -124.5, 42, -114.5], ["Gulf Coast", 27, -98, 31, -88], ["Alberta oil sands", 54, -116, 59, -109],
];
const AIRPORTS: [string, string, number, number][] = [
	["ATL", "Atlanta", 33.64, -84.43], ["DFW", "Dallas–Fort Worth", 32.9, -97.04], ["DEN", "Denver", 39.86, -104.67], ["ORD", "Chicago O'Hare", 41.98, -87.9], ["LAX", "Los Angeles", 33.94, -118.41], ["JFK", "New York JFK", 40.64, -73.78], ["MIA", "Miami", 25.79, -80.29], ["SEA", "Seattle", 47.45, -122.31], ["TEB", "Teterboro", 40.85, -74.06], ["VNY", "Van Nuys", 34.21, -118.49],
	["LHR", "London Heathrow", 51.47, -0.45], ["CDG", "Paris CDG", 49.01, 2.55], ["FRA", "Frankfurt", 50.04, 8.56], ["AMS", "Amsterdam", 52.31, 4.76], ["IST", "Istanbul", 41.26, 28.74], ["DXB", "Dubai", 25.25, 55.36], ["DEL", "Delhi", 28.56, 77.1], ["SIN", "Singapore", 1.36, 103.99], ["HKG", "Hong Kong", 22.31, 113.91], ["HND", "Tokyo Haneda", 35.55, 139.78], ["SYD", "Sydney", -33.95, 151.18],
];
const BANDS: [string, string][] = [["Cruising", "#e9ecf2"], ["Climbing", "#33d1e0"], ["Descending", "#f2a24b"], ["Below 10,000 ft", "#ff6fae"]];
const band = (a: Plane) => (a.alt < 3048 ? 3 : a.climb > 1.5 ? 1 : a.climb < -1.5 ? 2 : 0);
const deg = (lat: number, lon: number) => `${Math.abs(lat).toFixed(2)}°${lat < 0 ? "S" : "N"} ${Math.abs(lon).toFixed(2)}°${lon < 0 ? "W" : "E"}`;
const utc = (t = Date.now()) => `${new Date(t).toISOString().slice(11, 16)} UTC`;
const SHAPES: Record<string, [number, number][]> = {
	ship: [[0, -1.5], [0.6, -0.5], [0.6, 1.2], [-0.6, 1.2], [-0.6, -0.5]],
	plane: [[0, -1.5], [0.2, -0.5], [1.5, 0.4], [1.5, 0.7], [0.2, 0.3], [0.15, 1.1], [0.6, 1.5], [-0.6, 1.5], [-0.15, 1.1], [-0.2, 0.3], [-1.5, 0.7], [-1.5, 0.4], [-0.2, -0.5]],
	diamond: [[0, -1], [1, 0], [0, 1], [-1, 0]],
};
/** A canvas marker drawn as a shape turned to its heading. */
const Glyph = L.CircleMarker.extend({
	_updatePath(this: { _renderer: { _ctx: CanvasRenderingContext2D; _drawing: boolean }; _point: L.Point; _radius: number; options: L.CircleMarkerOptions & { shape: string; turn: number }; _empty(): boolean }) {
		const c = this._renderer._ctx, p = this._point, r = this._radius;
		if (!this._renderer._drawing || this._empty()) return;
		c.save(); c.translate(p.x, p.y); c.rotate((this.options.turn * Math.PI) / 180);
		c.beginPath();
		SHAPES[this.options.shape].forEach(([x, y], i) => { if (i) c.lineTo(x * r, y * r); else c.moveTo(x * r, y * r); });
		c.closePath(); c.globalAlpha = this.options.fillOpacity ?? 1; c.fillStyle = this.options.fillColor ?? "#fff"; c.fill();
		c.restore();
	},
}) as unknown as new (at: L.LatLngExpression, o: L.CircleMarkerOptions & { shape: string; turn: number }) => L.CircleMarker;

export const mapScreen: Screen = (el, host) => {
	const s = host.settings.map;
	el.addClass("bm-mapwrap");
	const holder = el.createDiv("bm-map"), scene = el.createDiv();
	const left = el.createDiv("bm-side bm-left"), right = el.createDiv("bm-side bm-right"), zoom = el.createDiv("bm-zoom");
	const top = el.createDiv("bm-maptop");
	let gone = false, run = 0, map: L.Map | null = null, marks = L.layerGroup(), pins = L.layerGroup(), base: L.Layer | null = null, labels: L.Layer | null = null, endScene: (() => void) | null = null, moved = 0;

	const pickLayer = (id: string) => { s.layer = id; void host.saveSettings(); show(); };
	const layerChips = chips(top, LAYERS, (id) => id === s.layer, pickLayer);
	const baseChips = chips(top, Object.entries(BASES).map(([k, v]) => [k, v.label]), (id) => id === s.base, (id) => { s.base = id; void host.saveSettings(); setBase(); });
	const status = top.createDiv("bm-status");
	const setStatus = (items: [string, string][]) => { status.empty(); for (const [k, v] of items) { const d = status.createSpan(); d.createSpan({ text: `${k} ` }); d.createEl("b", { text: v }); } };

	function ensureMap(): L.Map {
		if (map) return map;
		map = L.map(holder, { preferCanvas: true, zoomControl: false, worldCopyJump: true, minZoom: 2, zoomSnap: 0.5 }).setView([25, 10], 2);
		L.control.zoom({ position: "bottomright" }).addTo(map);
		L.control.scale({ position: "bottomleft" }).addTo(map);
		const m = map, z = () => zoom.setText(`zoom ${m.getZoom().toFixed(1)}`);
		map.on("zoomend", z); z();
		map.on("moveend", () => { window.clearTimeout(moved); if (s.layer === "planes") moved = window.setTimeout(() => void load(true), 1500); }); // planes are asked for by what's in view
		marks = L.layerGroup().addTo(map); pins = L.layerGroup().addTo(map);
		setBase();
		return map;
	}
	function setBase() {
		if (!map) return;
		base?.remove(); labels?.remove();
		const b = BASES[s.base] ?? BASES.satellite;
		base = (b.url ? L.tileLayer(b.url, b.opts) : dots()).addTo(map);
		labels = b.labels ? L.tileLayer(b.labels, { maxNativeZoom: b.opts.maxNativeZoom, maxZoom: 18 }).addTo(map) : null;
	}
	const panel = (kind: string, title: string, sub: string) => {
		right.empty(); right.show();
		right.createEl("button", { cls: "bm-x", text: "×", attr: { "aria-label": "Close" } }).addEventListener("click", () => right.hide());
		right.createDiv({ cls: "bm-dim", text: kind });
		right.createDiv({ cls: "bm-h", text: title });
		right.createDiv({ cls: "bm-dim", text: sub });
		return right;
	};
	const four = (p: HTMLElement, items: [string, string, string?][]) => { const g = p.createDiv("bm-four"); for (const [k, v, c] of items) { const d = g.createDiv(); d.createDiv({ cls: "bm-dim", text: k }); d.createDiv({ cls: c, text: v }); } };
	const cols = (cells: string[], sp: number[] | null, open?: () => void, toneCls = "", at: HTMLElement = left) => {
		const r = at.createDiv(`bm-cols${open ? "" : " bm-colhead"}`);
		cells.forEach((c, i) => r.createSpan({ text: c, cls: i === 2 && open ? toneCls : undefined }));
		if (sp) spark(r, sp, 60, 18, "#e9ecf2");
		if (open) r.addEventListener("click", () => { left.querySelectorAll(".is-on").forEach((x) => x.removeClass("is-on")); r.addClass("is-on"); open(); });
	};
	const types = (p: HTMLElement, items: [string, string, number][]) => { const t = p.createDiv("bm-types"); for (const [n, c, k] of items) { const d = t.createSpan(); d.createEl("i").style.background = c; d.createSpan({ text: `${n} ` }); d.createSpan({ cls: "bm-dim", text: k.toLocaleString() }); } };
	const dot = (lat: number, lon: number, color: string, radius: number, tip: string, open: () => void) => L.circleMarker([lat, lon], { radius, color, weight: 1, fillColor: color, fillOpacity: 0.5 }).bindTooltip(tip).on("click", open).addTo(marks);
	const glyph = (shape: string, lat: number, lon: number, turn: number, color: string, radius: number, tip: string, open: () => void) => new Glyph([lat, lon], { shape, turn, radius, stroke: false, fillColor: color, fillOpacity: 0.95 }).bindTooltip(tip).on("click", open).addTo(marks);
	/** A permanent label on the map, replaced each time something is picked. */
	const pin = (lat: number, lon: number, text: string) => { pins.clearLayers(); L.circleMarker([lat, lon], { radius: 12, color: "#33d1e0", weight: 1, fill: false }).bindTooltip(text, { permanent: true, direction: "right", offset: [12, 0] }).addTo(pins); };

	async function openChoke(c: Choke) {
		const m = ensureMap();
		m.flyTo([c.lat, c.lon], 6.5, { duration: 1 });
		pin(c.lat, c.lon, `${c.name} ${pct(c.change, 0)}`);
		const p = panel("Chokepoint", c.name, deg(c.lat, c.lon));
		p.createDiv({ cls: `bm-bignum ${tone(c.change)}`, text: pct(c.change, 0) });
		p.createDiv({ cls: "bm-dim", text: "ships a day, last 7 days against the 1-year pace" });
		const body = p.createDiv(); loading(body);
		try {
			const d = await chokeDays(c.id);
			if (gone) return;
			body.empty();
			const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / (v.length || 1);
			const tw = mean(d.slice(-7).map((x) => x.n_tanker)), ty = mean(d.slice(-365).map((x) => x.n_tanker)), tc = ty ? (tw / ty - 1) * 100 : 0;
			four(body, [[`Last day, ${d[d.length - 1]?.date ?? ""}`, String(c.day)], ["7-day average", c.week.toFixed(1)], ["1-year average", c.year.toFixed(1)], ["Tankers vs 1 year", pct(tc, 0), tone(tc)]]);
			let days = 90;
			const chart = body.createDiv();
			const draw = () => { chart.empty(); const v = d.slice(-days); lines(chart, v.map((x) => x.date), [{ name: "Ships", color: "#e8ecf5", v: v.map((x) => x.n_total) }, { name: "Tankers", color: "#f2a24b", v: v.map((x) => x.n_tanker) }, { name: "1-year average", color: "#5d6575", v: v.map(() => c.year) }], (n) => n.toFixed(0), true); };
			chips(body, [["30", "1M"], ["90", "3M"], ["365", "1Y"]], (id) => Number(id) === days, (id) => { days = Number(id); draw(); });
			body.appendChild(chart); draw();
			const w = d.slice(-7), sum = (k: "n_tanker" | "n_container" | "n_dry_bulk" | "n_general_cargo" | "n_roro" | "n_total") => w.reduce((a, x) => a + x[k], 0), tot = sum("n_total") || 1;
			body.createDiv({ cls: "bm-sec", text: "By type, last 7 days" });
			for (const [k, n, col] of [["Tankers", sum("n_tanker"), "#f2a24b"], ["Container", sum("n_container"), "#33d1e0"], ["Dry bulk", sum("n_dry_bulk"), "#e9ecf2"], ["Other cargo", sum("n_general_cargo") + sum("n_roro"), "#8b93a5"]] as [string, number, string][]) {
				const r = body.createDiv("bm-bar");
				r.createSpan({ text: k }); const f = r.createDiv("bm-track").createDiv("bm-fill"); f.style.width = `${(n / tot) * 100}%`; f.style.background = col; r.createSpan({ text: `${((n / tot) * 100).toFixed(0)}%` });
			}
		} catch (e) { if (!gone) fail(body, e); }
		p.createDiv({ cls: "bm-src", text: "Source: IMF PortWatch. Updated weekly, so the latest days arrive late." });
	}
	function openVessel(v: Vessel) {
		pin(v.lat, v.lon, v.name);
		const p = panel(SHIP_TYPES[v.type][0], v.name, deg(v.lat, v.lon));
		four(p, [["Speed", `${v.speed.toFixed(1)} kt`], ["Course", `${Math.round(v.course)}°`], ["Bound for", v.dest || "not sent"], ["Heard", utc(v.time)]]);
		p.createDiv({ cls: "bm-src", text: "Source: Fintraffic / digitraffic.fi, CC BY 4.0. Northern Baltic only." });
	}
	function openPlane(a: Plane) {
		pin(a.lat, a.lon, a.call || a.id);
		const p = panel(BANDS[band(a)][0], a.call || a.id, `Registered in ${a.country} · ${deg(a.lat, a.lon)}`);
		four(p, [["Altitude", `${Math.round(a.alt * 3.28084).toLocaleString()} ft`], ["Speed", `${Math.round(a.speed * 1.94384)} kt`], ["Heading", `${Math.round(a.track)}°`], ["Climb", `${Math.round(a.climb * 196.85).toLocaleString()} ft/min`]]);
		p.createDiv({ cls: "bm-src", text: "Source: The OpenSky Network. Anonymous access has a daily limit." });
	}
	function openJet(a: Plane, [, tail, owner, type]: [string, string, string, string]) {
		ensureMap().flyTo([a.lat, a.lon], 6, { duration: 1 });
		pin(a.lat, a.lon, `${owner} ${tail}`);
		const near = AIRPORTS.map(([, name, la, lo]) => ({ name, km: L.latLng(a.lat, a.lon).distanceTo([la, lo]) / 1000 })).sort((x, y) => x.km - y.km)[0];
		const p = panel("Company jet", owner, `${tail} · ${type} · ${deg(a.lat, a.lon)}`);
		four(p, [["Status", a.ground ? "On the ground" : BANDS[band(a)][0]], ["Altitude", `${Math.round(a.alt * 3.28084).toLocaleString()} ft`], ["Speed", `${Math.round(a.speed * 1.94384)} kt`], ["Nearest listed airport", `${near.name}, ${Math.round(near.km)} km`]]);
		p.createDiv({ cls: "bm-src", text: "A flight isn't evidence of a deal. Owner: adsbdb.com, which can be out of date. Position: The OpenSky Network." });
	}
	function openSpot(x: Spot, kind: string, src: string) {
		ensureMap().flyTo([x.lat, x.lon], 6, { duration: 1 });
		pin(x.lat, x.lon, x.name);
		const p = panel(kind, x.name, deg(x.lat, x.lon));
		four(p, [["What", x.note], ["When", new Date(x.time).toLocaleString()]]);
		p.createEl("a", { text: "Open the report", href: x.url });
		p.createDiv({ cls: "bm-src", text: src });
	}
	function openRegion(name: string, b: [number, number, number, number], pts: Heat[], total: number) {
		const m = ensureMap();
		pins.clearLayers();
		L.rectangle([[b[0], b[1]], [b[2], b[3]]], { color: "#f2a24b", weight: 1, dashArray: "3 4", fill: false }).bindTooltip(`${name} ${pts.length}`, { permanent: true, direction: "top" }).addTo(pins);
		m.flyToBounds([[b[0], b[1]], [b[2], b[3]]], { duration: 1, paddingTopLeft: [300, 60], paddingBottomRight: [310, 30] });
		const mw = pts.reduce((a, x) => a + x.mw, 0), p = panel("Heat, last 24 hours", name, deg((b[0] + b[2]) / 2, (b[1] + b[3]) / 2));
		p.createDiv({ cls: "bm-bignum", text: pts.length.toLocaleString() });
		p.createDiv({ cls: "bm-dim", text: "detections" });
		four(p, [["Radiative power", `${Math.round(mw).toLocaleString()} MW`], ["Share of the world's", `${((pts.length / (total || 1)) * 100).toFixed(1)}%`]]);
		p.createDiv({ cls: "bm-sec", text: "Most intense spots" });
		for (const h of [...pts].sort((x, y) => y.mw - x.mw).slice(0, 8)) {
			const r = p.createDiv("bm-row"); r.createSpan({ cls: "bm-grow", text: deg(h.lat, h.lon) }); r.createSpan({ cls: "bm-hot", text: `${Math.round(h.mw)} MW` });
			r.addEventListener("click", () => { m.flyTo([h.lat, h.lon], 9, { duration: 1 }); });
		}
		p.createDiv({ cls: "bm-src", text: "Fires, gas flares and industry look the same from orbit, and cloud hides some. Source: NASA FIRMS (MODIS)." });
	}

	const loaders: Record<string, (m: L.Map, ok: () => boolean) => Promise<void>> = {
		ships: async (m, ok) => {
			const [{ list, date }, live] = await Promise.all([chokepoints(), vessels().catch(() => [] as Vessel[])]);
			if (!ok()) return;
			setStatus([["Positions", utc()], ["Ships a day", Math.round(list.reduce((a, c) => a + c.day, 0)).toLocaleString()], ["Live vessels", live.length.toLocaleString()], ["Under way", live.filter((v) => v.speed > 0.5).length.toLocaleString()]]);
			left.createDiv({ cls: "bm-sec", text: "Live vessels, northern Baltic" });
			types(left, SHIP_TYPES.map(([n, c], i) => [n, c, live.filter((v) => v.type === i).length]));
			left.createEl("button", { text: "Go to live vessels" }).addEventListener("click", () => { m.flyTo([60, 24], 6.5, { duration: 1 }); });
			cols(["Chokepoint", "Day", "7d vs 1y", "90 days"], null);
			for (const c of list) {
				cols([c.name, String(c.day), pct(c.change, 0)], c.days, () => void openChoke(c), tone(c.change));
				glyph("diamond", c.lat, c.lon, 0, c.change < -15 ? "#f0525f" : "#33d1e0", 6 + Math.sqrt(c.week) * 0.35, `${c.name} ${pct(c.change, 0)}`, () => void openChoke(c));
			}
			for (const v of live) glyph(v.speed > 0.5 ? "ship" : "diamond", v.lat, v.lon, v.course, SHIP_TYPES[v.type][1], v.speed > 0.5 ? 4 : 2.2, `${v.name} · ${SHIP_TYPES[v.type][0]} · ${v.speed.toFixed(1)} kt`, () => openVessel(v));
			left.createDiv({ cls: "bm-src", text: `Transits: IMF PortWatch, to ${date}. Live positions: Fintraffic / digitraffic.fi (CC BY 4.0).` });
		},
		heat: async (m, ok) => {
			const h = await heatSpots();
			if (!ok()) return;
			const rows = REGIONS.map(([name, a, b, c, d]) => ({ name, box: [a, b, c, d] as [number, number, number, number], pts: h.filter((x) => x.lat >= a && x.lat <= c && x.lon >= b && x.lon <= d) })).sort((x, y) => y.pts.length - x.pts.length);
			const hot = [...rows].sort((x, y) => y.pts.reduce((s1, q) => s1 + q.mw, 0) - x.pts.reduce((s1, q) => s1 + q.mw, 0))[0];
			setStatus([["Detections, 24 h", h.length.toLocaleString()], ["Hottest region", hot.name], ["Fetched", utc()]]);
			for (const x of h) {
				L.circleMarker([x.lat, x.lon], { radius: 1.5 + Math.min(6, Math.sqrt(x.mw) / 5), stroke: false, fillColor: "#ff8c3a", fillOpacity: 0.08, interactive: false }).addTo(marks);
				L.circleMarker([x.lat, x.lon], { radius: 0.9, stroke: false, fillColor: x.mw > 100 ? "#fff3d6" : "#ffc36b", fillOpacity: 0.9 }).bindTooltip(`${Math.round(x.mw)} MW · ${x.time}`).addTo(marks);
			}
			left.createDiv({ cls: "bm-dim", text: "Heat seen from orbit in the last 24 hours: fires, gas flares and industry." });
			cols(["Region", "Seen", "MW", "Power"], null);
			for (const r of rows) {
				const mw = r.pts.reduce((a, x) => a + x.mw, 0);
				cols([r.name, String(r.pts.length), Math.round(mw).toLocaleString()], [...r.pts].sort((x, y) => x.time.localeCompare(y.time)).map((x) => x.mw), () => openRegion(r.name, r.box, r.pts, h.length), "bm-hot");
			}
			left.createDiv({ cls: "bm-src", text: "Boxes are rough. Source: NASA FIRMS (MODIS)." });
		},
		planes: async (m, ok) => {
			if (m.getZoom() < 4) m.setView([39, -84], 5, { animate: false });
			const b = m.getBounds();
			const [list, jets] = await Promise.all([planes(Math.max(-90, b.getSouth()), Math.max(-180, b.getWest()), Math.min(90, b.getNorth()), Math.min(180, b.getEast())), companyJets().catch(() => null)]);
			if (!ok()) return;
			setStatus([["Positions", utc()], ["In view", list.length.toLocaleString()], ["Countries", String(new Set(list.map((a) => a.country)).size)]]);
			types(left, BANDS.map(([n, c], i) => [n, c, list.filter((a) => band(a) === i).length]));
			cols([`Company jets heard (${jets?.length ?? 0} of ${JETS.length})`, "", "", ""], null);
			if (!jets) left.createDiv({ cls: "bm-dim", text: "Couldn't check the company jets." });
			const found = (jets ?? []).flatMap((a) => { const j = JETS.find((x) => x[0] === a.id); return j ? [{ a, j }] : []; }).sort((x, y) => Number(x.a.ground) - Number(y.a.ground) || x.j[2].localeCompare(y.j[2]));
			if (jets && !found.length) left.createDiv({ cls: "bm-dim", text: `None of the ${JETS.length} is being heard right now.` });
			for (const { a, j } of found) {
				cols([j[2], j[1], a.ground ? "ground" : "flying"], null, () => openJet(a, j), "bm-hot");
			}
			const close = AIRPORTS.filter(([, , la, lo]) => b.contains([la, lo])).map(([code, name, la, lo]) => ({ code, name, la, lo, n: list.filter((a) => a.alt < 3048 && L.latLng(a.lat, a.lon).distanceTo([la, lo]) < 50000) })).sort((x, y) => y.n.length - x.n.length);
			cols(["Airfield", "", "Planes", ""], null);
			for (const x of close) cols([x.name, x.code, String(x.n.length)], null, () => { m.flyTo([x.la, x.lo], 9, { duration: 1 }); pin(x.la, x.lo, `${x.name} ${x.n.length}`); });
			left.createDiv({ cls: "bm-sec", text: "Country of registration" });
			const per = new Map<string, number>();
			list.forEach((a) => per.set(a.country, (per.get(a.country) ?? 0) + 1));
			for (const [c, n] of [...per].sort((x, y) => y[1] - x[1]).slice(0, 8)) { const r = left.createDiv("bm-row bm-static"); r.createSpan({ cls: "bm-grow", text: c }); r.createSpan({ text: n.toLocaleString() }); }
			for (const a of list) glyph("plane", a.lat, a.lon, a.track, BANDS[band(a)][1], 3.6, `${a.call || a.id} · ${Math.round(a.alt * 3.28084).toLocaleString()} ft`, () => openPlane(a));
			for (const { a, j } of found) { // company jets: gold, ringed and named
				L.circleMarker([a.lat, a.lon], { radius: 11, color: "#f2d04b", weight: 1.5, fillColor: "#f2d04b", fillOpacity: 0.15 }).bindTooltip(`${j[2]} ${j[1]}`, { permanent: true, direction: "right", offset: [10, 0] }).on("click", () => openJet(a, j)).addTo(marks);
				glyph("plane", a.lat, a.lon, a.track, "#f2d04b", 6, `${j[2]} ${j[1]}`, () => openJet(a, j));
			}
			left.createDiv({ cls: "bm-src", text: "Airfields count planes within 50 km and below 10,000 ft. Moving or zooming loads that area. Source: The OpenSky Network (anonymous daily limit)." });
		},
		exchanges: async (m, ok) => {
			const qs = await quotes(EXCHANGES.map((x) => x.sym));
			if (!ok()) return;
			setStatus([["Open now", `${EXCHANGES.filter(isOpen).length} of ${EXCHANGES.length}`], ["Time", utc()]]);
			cols(["Main index", "", "Session", "1 month"], null);
			for (const x of EXCHANGES) {
				const k = qs.get(x.sym), live = isOpen(x);
				const show1 = () => {
					m.flyTo([x.lat, x.lon], 4, { duration: 1 });
					pin(x.lat, x.lon, `${x.name} ${k ? pct(k.change) : ""}`);
					const p = panel(x.city, x.name, live ? "Open now" : "Closed");
					if (k) { p.createDiv({ cls: `bm-bignum ${tone(k.change)}`, text: pct(k.change) }); spark(p, k.spark, 260, 80); }
					four(p, [["Level", k ? num(k.price) : "n/a"], ["Local time", new Date().toLocaleTimeString("en-US", { timeZone: x.tz, hour: "numeric", minute: "2-digit" })], ["Opens", x.open], ["Closes", x.close]]);
					p.createDiv({ cls: "bm-src", text: "Prices: Yahoo Finance. Holidays and lunch breaks aren't counted in open/closed." });
				};
				cols([`${live ? "●" : "○"} ${x.name}`, "", k ? pct(k.change) : "n/a"], k?.spark ?? null, show1, k ? tone(k.change) : "bm-dim");
				dot(x.lat, x.lon, !k ? "#8b93a5" : k.change >= 0 ? "#2fd08a" : "#f0525f", live ? 9 : 6, `${x.name} ${k ? pct(k.change) : ""} · ${live ? "open" : "closed"}`, show1);
			}
		},
	};
	const spots = (quakes: boolean) => async (m: L.Map, ok: () => boolean) => {
		const list = quakes ? await earthquakes() : await naturalEvents();
		if (!ok()) return;
		const src = quakes ? "Source: U.S. Geological Survey." : "Source: NASA EONET.", kind = quakes ? "Earthquake" : "Natural event";
		setStatus(quakes ? [["Past week, 4.5+", String(list.length)], ["Strongest", list[0]?.value.toFixed(1) ?? "none"]] : [["Open events, 30 days", String(list.length)]]);
		for (const x of list) dot(x.lat, x.lon, quakes ? "#c58bff" : "#ff8c3a", quakes ? Math.max(3, (x.value - 3.5) * 4) : 4, `${x.name} · ${x.note}`, () => openSpot(x, kind, src));
		for (const x of list.slice(0, 80)) cols([x.name, "", quakes ? x.value.toFixed(1) : new Date(x.time).toLocaleDateString("en-US", { month: "short", day: "numeric" })], null, () => openSpot(x, kind, src));
	};
	loaders.quakes = spots(true);
	loaders.events = spots(false);

	/** quiet: an update in place. What's on screen, the picked place and the open panel stay until new data is in. */
	async function load(quiet = false) {
		const me = ++run, m = ensureMap(), scroll = left.scrollTop, ok = () => {
			if (gone || me !== run) return false;
			if (quiet) { marks.clearLayers(); status.empty(); window.requestAnimationFrame(() => { left.scrollTop = scroll; }); }
			left.empty();
			return true;
		};
		if (!quiet) { marks.clearLayers(); pins.clearLayers(); loading(left); status.empty(); }
		try { await (loaders[s.layer] ?? loaders.ships)(m, ok); } catch (e) { if (!gone && me === run && !quiet) fail(left, e); }
	}
	function show() {
		layerChips.querySelectorAll<HTMLElement>("button").forEach((b) => b.toggleClass("is-on", b.dataset.id === s.layer));
		endScene?.(); endScene = null; scene.empty(); right.hide();
		const world = s.layer === "world";
		for (const x of [holder, left, zoom, baseChips]) x.toggle(!world);
		if (world) { run++; status.empty(); endScene = worldScene(scene, host, pickLayer); return; }
		const m = ensureMap();
		m.invalidateSize();
		if (s.layer !== "planes") m.setView([25, 10], 2, { animate: false });
		void load();
	}
	show();
	const stop = live(el, () => { if (s.layer !== "world") void load(true); });
	const ro = new ResizeObserver(() => { el.style.setProperty("--bm-top", `${top.offsetHeight + 6}px`); if (s.layer !== "world") map?.invalidateSize(); });
	ro.observe(el); ro.observe(top);
	return () => { gone = true; stop(); window.clearTimeout(moved); ro.disconnect(); endScene?.(); map?.remove(); el.removeClass("bm-mapwrap"); };
};
