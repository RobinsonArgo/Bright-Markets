import { AreaSeries, BarSeries, BaselineSeries, CandlestickSeries, ColorType, createChart, HistogramSeries, LineSeries, PriceScaleMode, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import { bollinger, ema, rsi, sma } from "./calc";
import { quotes, RANGES, searchSymbols, series, type Quote, type Series } from "./data";
import { addTick, stream, type Tick } from "./stream";
import { big, chips, fail, live, loading, num, pct, shade, spark, tone, type Host, type Screen } from "./ui";

const GROUPS: Record<string, [string, string][]> = {
	Indexes: [["^GSPC", "S&P 500"], ["^IXIC", "Nasdaq"], ["^DJI", "Dow"], ["^RUT", "Russell 2000"], ["^VIX", "VIX"], ["^FTSE", "FTSE 100"], ["^GDAXI", "DAX"], ["^N225", "Nikkei 225"], ["^HSI", "Hang Seng"]],
	ETFs: [["SPY", "S&P 500"], ["VTI", "Total US"], ["QQQ", "Nasdaq 100"], ["VXUS", "World ex-US"], ["BND", "US bonds"], ["SCHD", "Dividends"], ["SMH", "Chips"], ["XLE", "Energy"], ["XLF", "Banks"], ["XLV", "Health"]],
	Crypto: [["BTC-USD", "Bitcoin"], ["ETH-USD", "Ether"], ["SOL-USD", "Solana"], ["XRP-USD", "XRP"], ["DOGE-USD", "Dogecoin"]],
	Currencies: [["DX-Y.NYB", "Dollar index"], ["EURUSD=X", "Euro"], ["GBPUSD=X", "Pound"], ["JPY=X", "Yen per dollar"], ["CAD=X", "Canadian per dollar"], ["CNY=X", "Yuan per dollar"]],
	Commodities: [["GC=F", "Gold"], ["SI=F", "Silver"], ["HG=F", "Copper"], ["CL=F", "WTI crude"], ["BZ=F", "Brent crude"], ["NG=F", "Natural gas"], ["ZC=F", "Corn"], ["ZW=F", "Wheat"]],
	Rates: [["^IRX", "13-week bill"], ["^FVX", "5-year"], ["^TNX", "10-year"], ["^TYX", "30-year"]],
};
const HEAT: Record<string, string[]> = {
	Technology: ["AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "AMD", "ADBE", "CSCO", "INTC"],
	Communication: ["GOOGL", "META", "NFLX", "DIS", "TMUS", "VZ"],
	Consumer: ["AMZN", "TSLA", "HD", "MCD", "NKE", "WMT", "COST", "PG", "KO", "PEP"],
	Financials: ["BRK-B", "JPM", "V", "MA", "BAC", "GS", "MS", "AXP"],
	Health: ["LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "TMO"],
	Industrials: ["GE", "CAT", "BA", "RTX", "LMT", "UPS", "HON"],
	Energy: ["XOM", "CVX", "COP", "SLB"],
	"Utilities & materials": ["NEE", "DUK", "SO", "LIN", "SHW"],
};
const KINDS: [string, string][] = [["candles", "Candles"], ["bars", "Bars"], ["line", "Line"], ["area", "Area"], ["baseline", "Baseline"]];
const INDS: [string, string][] = [["volume", "Volume"], ["sma20", "SMA 20"], ["sma50", "SMA 50"], ["sma200", "SMA 200"], ["ema20", "EMA 20"], ["boll", "Bollinger"], ["rsi", "RSI 14"], ["log", "Log scale"]];

export const marketsScreen: Screen = (el, host) => {
	const s = host.settings.market;
	const bar = el.createDiv("bm-bar0");
	const body = el.createDiv("bm-fillrest");
	let off: (() => void) | void;
	const show = () => { off?.(); body.empty(); off = (s.view === "heat" ? heat : charts)(body, host); };
	chips(bar, [["chart", "Charts"], ["heat", "Heat map"]], (id) => id === s.view, (id) => { s.view = id; void host.saveSettings(); show(); });
	show();
	return () => off?.();
};

const charts: Screen = (el, host) => {
	const s = host.settings.market;
	el.addClass("bm-split");
	const left = el.createDiv("bm-watch"), main = el.createDiv("bm-main");
	let gone = false, run = 0, chart: IChartApi | null = null, listRun = 0;

	// --- list on the left ---
	const find = left.createEl("input", { type: "search", placeholder: "Find a stock, fund or coin" });
	const hits = left.createDiv("bm-hits");
	const groupBox = left.createDiv();
	chips(groupBox, ["My list", ...Object.keys(GROUPS)].map((g) => [g, g]), (id) => id === s.group, (id) => { s.group = id; void host.saveSettings(); void list(); });
	const listBox = left.createDiv("bm-list");
	let timer = 0;
	find.addEventListener("input", () => {
		window.clearTimeout(timer);
		timer = window.setTimeout(() => void (async () => {
			hits.empty();
			const text = find.value.trim();
			if (!text) return;
			try {
				const found = await searchSymbols(text);
				if (gone || find.value.trim() !== text) return;
				for (const r of found) {
					const d = hits.createDiv("bm-row");
					d.createSpan({ cls: "bm-sym", text: r.symbol });
					d.createSpan({ cls: "bm-grow bm-dim", text: r.longname ?? r.shortname ?? "" });
					d.addEventListener("click", () => { find.value = ""; hits.empty(); pick(r.symbol); });
				}
			} catch (e) { fail(hits, e); }
		})(), 300);
	});
	async function list(quiet = false) {
		const me = ++listRun;
		const items: [string, string][] = s.group === "My list" ? host.settings.watch.map((x) => [x, ""]) : GROUPS[s.group] ?? [];
		if (!quiet) loading(listBox);
		try {
			const qs = await quotes(items.map((x) => x[0]));
			if (gone || me !== listRun) return;
			const scroll = listBox.scrollTop;
			listBox.empty();
			if (!items.length) listBox.createDiv({ cls: "bm-msg", text: "Your list is empty. Find something above, then add it with the star." });
			for (const [sym, name] of items) {
				const k = qs.get(sym), r = listBox.createDiv("bm-row");
				const n = r.createDiv("bm-grow");
				n.createDiv({ cls: "bm-sym", text: name || sym });
				if (name) n.createDiv({ cls: "bm-dim", text: sym });
				if (k) { spark(r, k.spark, 54, 20); const v = r.createDiv("bm-right2"); v.createDiv({ text: num(k.price) }); v.createDiv({ cls: tone(k.change), text: pct(k.change) }); }
				r.toggleClass("is-on", sym === s.symbol);
				r.addEventListener("click", () => { listBox.querySelectorAll(".is-on").forEach((x) => x.removeClass("is-on")); r.addClass("is-on"); pick(sym); });
			}
			listBox.scrollTop = scroll;
		} catch (e) { if (!gone && me === listRun && !quiet) fail(listBox, e); }
	}
	const pick = (sym: string) => { s.symbol = sym; void host.saveSettings(); void draw(); };

	// --- chart on the right ---
	const head = main.createDiv("bm-charthead");
	const tools = main.createDiv("bm-tools");
	const save = () => { void host.saveSettings(); void draw(); };
	chips(tools, Object.keys(RANGES).map((r) => [r, r]), (id) => id === s.range, (id) => { s.range = id; save(); });
	chips(tools, KINDS, (id) => id === s.kind, (id) => { s.kind = id; save(); });
	chips(tools, INDS, (id) => s.ind.includes(id), (id) => { s.ind = s.ind.includes(id) ? s.ind.filter((x) => x !== id) : [...s.ind, id]; save(); });
	const cmp = tools.createEl("input", { type: "text", placeholder: "Compare with: SPY, QQQ", value: s.compare });
	cmp.addEventListener("change", () => { s.compare = cmp.value; save(); });
	const box = main.createDiv("bm-chart");
	const note = main.createDiv("bm-src");

	/** quiet: an update in place. New prices go into the chart that's there; it's rebuilt only when what's charted changed. */
	let fast: ((x: Series) => void) | null = null, fastKey = "", shown: Series | null = null;
	// Live prices for the charted symbol, pushed as trades happen; drawn at most once a frame.
	let unstream = () => {}, streaming = "", queued: Tick | null = null;
	const STEP: Record<string, number> = { "2m": 120, "15m": 900 };
	const onTick = (k: Tick) => {
		if (!queued) window.requestAnimationFrame(() => {
			const t = queued; queued = null;
			if (!t || !fast || !shown || t.symbol !== shown.symbol) return;
			const x = addTick(shown, t, STEP[RANGES[s.range]?.[1] ?? ""] ?? 86400);
			fast(t.session === "regular" ? { ...x, price: t.price, ext: undefined } : { ...x, ext: { label: t.session === "pre" ? "Pre-market" : "After hours", price: t.price } });
		});
		queued = k;
	};
	const follow = (symbol: string) => { if (symbol === streaming) return; unstream(); streaming = symbol; unstream = stream([symbol], onTick); };
	async function draw(quiet = false) {
		const me = ++run, key = JSON.stringify([s.symbol, s.range, s.kind, s.ind, s.compare]);
		if (quiet && fast && key === fastKey) {
			try { const x = await series(s.symbol, s.range); if (!gone && me === run && x.bars.length) fast?.(x); } catch { /* keep what's shown */ }
			return;
		}
		fast = null;
		const view = quiet ? chart?.timeScale().getVisibleLogicalRange() : null;
		if (!quiet) { chart?.remove(); chart = null; loading(box); head.empty(); note.empty(); }
		try {
			const others = s.compare.split(",").map((x) => x.trim().toUpperCase()).filter((x) => x && x !== s.symbol).slice(0, 5);
			const [d, ...rest] = await Promise.all([series(s.symbol, s.range), ...others.map((o) => series(o, s.range).catch(() => null))]);
			if (gone || me !== run) return;
			chart?.remove(); chart = null; head.empty(); note.empty();
			box.empty();
			if (!d.bars.length) { box.createDiv({ cls: "bm-msg", text: "No prices for this range yet." }); return; }
			const change = (x: Series) => (x.price / (s.range === "1D" ? x.prev : x.bars[0].close) - 1) * 100;
			const first = s.range === "1D" ? d.prev : d.bars[0].close, ch = change(d);
			const star = head.createEl("button", { cls: "bm-star", text: host.settings.watch.includes(s.symbol) ? "★" : "☆", attr: { "aria-label": "Add to or remove from my list" } });
			star.addEventListener("click", () => {
				const w = host.settings.watch;
				host.settings.watch = w.includes(s.symbol) ? w.filter((x) => x !== s.symbol) : [...w, s.symbol];
				star.setText(host.settings.watch.includes(s.symbol) ? "★" : "☆");
				void host.saveSettings();
				if (s.group === "My list") void list();
			});
			head.createSpan({ cls: "bm-h", text: d.name }); head.createSpan({ cls: "bm-dim", text: d.symbol });
			const priceEl = head.createSpan({ cls: "bm-price", text: `${num(d.price)} ${d.currency ?? ""}` });
			const chEl = head.createSpan({ cls: tone(ch), text: `${pct(ch)} ${s.range}` });
			const extEl = head.createSpan({ cls: "bm-dim" });
			const showExt = (x: Series) => extEl.setText(x.ext ? `${x.ext.label} ${num(x.ext.price)} ${pct((x.ext.price / x.price - 1) * 100)}` : "");
			showExt(d);
			if (d.high52 && d.low52) head.createSpan({ cls: "bm-dim", text: `52 weeks ${num(d.low52)} – ${num(d.high52)}` });
			const read = head.createSpan({ cls: "bm-dim" });

			const c = createChart(box, {
				autoSize: true,
				layout: { background: { type: ColorType.Solid, color: "#07090d" }, textColor: "#8b93a5", attributionLogo: true, panes: { separatorColor: "#1b202b" } },
				grid: { vertLines: { color: "#12161f" }, horzLines: { color: "#12161f" } },
				timeScale: { timeVisible: d.intraday, borderColor: "#1b202b" }, rightPriceScale: { borderColor: "#1b202b" }, crosshair: { mode: 0 },
			});
			chart = c;
			const T = (t: number) => (t + (d.intraday ? d.offset : 0)) as UTCTimestamp; // show the exchange's own clock
			const live = rest.flatMap((x) => (x && x.bars.length ? [x] : []));
			// Each series keeps how to fill itself, so newer prices can be poured into the same chart.
			const fills: ((x: Series) => void)[] = [];
			const feed = (sr: { setData(v: never[]): void }, data: (x: Series) => object[]) => fills.push((x) => sr.setData(data(x) as never[]));
			const bars = (x: Series) => x.bars.map((b) => ({ time: T(b.time), open: b.open, high: b.high, low: b.low, close: b.close }));
			const pts = (x: Series) => x.bars.map((b) => ({ time: T(b.time), value: b.close }));
			const closes = (x: Series) => x.bars.map((b) => b.close);
			const mode = live.length ? PriceScaleMode.Percentage : s.ind.includes("log") ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
			c.priceScale("right").applyOptions({ mode });
			const up = "#2fd08a", down = "#f0525f";
			const kind = live.length ? "line" : s.kind;
			if (kind === "candles") feed(c.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false }), bars);
			else if (kind === "bars") feed(c.addSeries(BarSeries, { upColor: up, downColor: down }), bars);
			else if (kind === "area") feed(c.addSeries(AreaSeries, { lineColor: "#33d1e0", topColor: "rgba(51,209,224,.35)", bottomColor: "rgba(51,209,224,0)", lineWidth: 2 }), pts);
			else if (kind === "baseline") feed(c.addSeries(BaselineSeries, { baseValue: { type: "price", price: first }, topLineColor: up, bottomLineColor: down }), pts);
			else feed(c.addSeries(LineSeries, { color: "#33d1e0", lineWidth: 2, title: live.length ? d.symbol : "" }), pts);
			const colors = ["#c58bff", "#f2a24b", "#ff6fae", "#f2d04b", "#7fa8ff"];
			live.forEach((x, i) => c.addSeries(LineSeries, { color: colors[i], lineWidth: 2, title: x.symbol }).setData(x.bars.map((b) => ({ time: T(b.time), value: b.close }))));
			const line = (v: (x: Series) => (number | null)[]) => (x: Series) => v(x).flatMap((y, i) => (y === null ? [] : [{ time: T(x.bars[i].time), value: y }]));
			const overlay = (v: (x: Series) => (number | null)[], color: string) => feed(c.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }), line(v));
			if (!live.length) {
				if (s.ind.includes("sma20")) overlay((x) => sma(closes(x), 20), "#f2d04b");
				if (s.ind.includes("sma50")) overlay((x) => sma(closes(x), 50), "#f2a24b");
				if (s.ind.includes("sma200")) overlay((x) => sma(closes(x), 200), "#ff6fae");
				if (s.ind.includes("ema20")) overlay((x) => ema(closes(x), 20), "#c58bff");
				if (s.ind.includes("boll")) { overlay((x) => bollinger(closes(x)).map((b) => b?.up ?? null), "#5a6478"); overlay((x) => bollinger(closes(x)).map((b) => b?.low ?? null), "#5a6478"); }
			}
			if (s.ind.includes("volume") && d.bars.some((b) => b.volume)) {
				const v = c.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false });
				v.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
				feed(v, (x) => x.bars.map((b) => ({ time: T(b.time), value: b.volume, color: b.close >= b.open ? "rgba(47,208,138,.3)" : "rgba(240,82,95,.3)" })));
			}
			if (s.ind.includes("rsi") && !live.length) {
				const r = c.addSeries(LineSeries, { color: "#c58bff", lineWidth: 1, priceLineVisible: false }, 1);
				feed(r, line((x) => rsi(closes(x))));
				for (const p of [30, 70]) r.createPriceLine({ price: p, color: "#39414f", lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "" });
				c.panes()[1]?.setHeight(110);
			}
			fills.forEach((f) => f(d));
			if (view) c.timeScale().setVisibleLogicalRange(view); else c.timeScale().fitContent();
			shown = d;
			c.subscribeCrosshairMove((p) => {
				const i = p.time === undefined || !shown ? -1 : shown.bars.findIndex((b) => T(b.time) === p.time);
				const b = shown?.bars[i];
				read.setText(b ? `O ${num(b.open)}  H ${num(b.high)}  L ${num(b.low)}  C ${num(b.close)}  Vol ${big(b.volume)}` : "");
			});
			if (!live.length) {
				fastKey = key;
				fast = (x) => {
					shown = x;
					fills.forEach((f) => f(x));
					const k = change(x);
					priceEl.setText(`${num(x.price)} ${x.currency ?? ""}`);
					chEl.setText(`${pct(k)} ${s.range}`); chEl.className = tone(k);
					showExt(x);
				};
				follow(d.symbol);
			}
			const missing = others.filter((_, i) => !rest[i]);
			note.setText(`Prices: Yahoo Finance, live while trading; some markets are delayed. 1D and 5D include pre-market and after-hours trading. Moving averages and RSI count this chart's own bars (days, weeks or minutes).${live.length ? " Comparing shows percent change; moving averages, bands and RSI are hidden." : ""}${missing.length ? ` Not found: ${missing.join(", ")}.` : ""}`);
		} catch (e) { if (!gone && me === run && !quiet) fail(box, e); }
	}
	void list(); void draw();
	const stop = live(el, () => { void list(true); void draw(true); }, 10);
	return () => { gone = true; stop(); unstream(); window.clearTimeout(timer); chart?.remove(); el.removeClass("bm-split"); };
};

const heat: Screen = (el, host: Host) => {
	let gone = false;
	const box = el.createDiv("bm-scroll");
	loading(box);
	const paint = async (quiet: boolean) => {
		try {
			const qs = await quotes(Object.values(HEAT).flat());
			if (gone) return;
			const scroll = box.scrollTop;
			box.empty();
			const grid = box.createDiv("bm-heat");
			for (const [sector, syms] of Object.entries(HEAT)) {
				const have = syms.map((x) => qs.get(x)).filter((x): x is Quote => !!x);
				const avg = have.reduce((a, x) => a + x.change, 0) / (have.length || 1);
				const g = grid.createDiv("bm-sector");
				const h = g.createDiv("bm-sec"); h.createSpan({ text: `${sector} ` }); h.createSpan({ cls: tone(avg), text: pct(avg) });
				const t = g.createDiv("bm-tiles");
				for (const k of have) {
					const d = t.createDiv("bm-tile");
					d.style.background = shade(k.change / 3, [215, 50, 65], [25, 170, 105]);
					d.createDiv({ cls: "bm-sym", text: k.symbol }); d.createDiv({ text: pct(k.change) });
					d.addEventListener("click", () => { host.settings.market.symbol = k.symbol; host.settings.market.view = "chart"; void host.saveSettings(); host.app.workspace.trigger("bright-markets:redraw"); });
				}
			}
			box.createDiv({ cls: "bm-src", text: "Large US companies, latest session. Tiles are the same size (not sized by company value), and sector numbers are plain averages. Click one to chart it. Prices: Yahoo Finance." });
			box.scrollTop = scroll;
		} catch (e) { if (!gone && !quiet) fail(box, e); }
	};
	void paint(false);
	const stop = live(el, () => void paint(true), 10);
	return () => { gone = true; stop(); };
};
