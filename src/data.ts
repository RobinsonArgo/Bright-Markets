// Every outside request the plugin makes is in this file. No keys, no accounts, nothing about the user is sent.
import { requestUrl } from "obsidian";
import { JETS } from "./jets";

const cache = new Map<string, { at: number; body: unknown }>();

async function get<T>(url: string, minutes = 5, headers?: Record<string, string>): Promise<T> {
	const hit = cache.get(url);
	if (hit && Date.now() - hit.at < minutes * 60000) return hit.body as T;
	const r = await requestUrl({ url, headers, throw: false });
	if (r.status !== 200) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
	const body = r.json as T;
	cache.set(url, { at: Date.now(), body });
	return body;
}
async function getText(url: string, minutes: number): Promise<string> {
	const hit = cache.get(url);
	if (hit && Date.now() - hit.at < minutes * 60000) return hit.body as string;
	const r = await requestUrl({ url, throw: false });
	if (r.status !== 200) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
	cache.set(url, { at: Date.now(), body: r.text });
	return r.text;
}
const q = encodeURIComponent;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const DAY = 86400000;

// --- Prices: Yahoo Finance's public chart feed (unofficial, may be delayed) ---
export interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }
export interface Series { symbol: string; name: string; currency: string; price: number; prev: number; high52?: number; low52?: number; bars: Bar[]; offset: number; intraday: boolean; ext?: { label: string; price: number } }
export const RANGES: Record<string, [string, string]> = {
	"1D": ["1d", "2m"], "5D": ["5d", "15m"], "1M": ["1mo", "1d"], "6M": ["6mo", "1d"], YTD: ["ytd", "1d"],
	"1Y": ["1y", "1d"], "5Y": ["5y", "1wk"], Max: ["max", "1mo"],
};
interface YChart { chart: { result: { meta: Record<string, never>; timestamp?: number[]; indicators: { quote: Record<string, (number | null)[]>[] } }[] | null } }
export async function series(symbol: string, range: string, interval?: string): Promise<Series> {
	const [r, i] = RANGES[range] ?? [range, interval ?? "1d"];
	const intraday = r === "1d" || r === "5d";
	const d = await get<YChart>(`https://query1.finance.yahoo.com/v8/finance/chart/${q(symbol)}?range=${r}&interval=${i}${intraday ? "&includePrePost=true" : ""}`, 1 / 6); // 10 seconds: charts follow the market
	const res = d.chart.result?.[0];
	if (!res) throw new Error(`No data for ${symbol}`);
	const m = res.meta as unknown as { symbol: string; longName?: string; shortName?: string; currency: string; regularMarketPrice: number; regularMarketTime: number; chartPreviousClose: number; fiftyTwoWeekHigh?: number; fiftyTwoWeekLow?: number; gmtoffset: number; hasPrePostMarketData?: boolean; currentTradingPeriod?: { regular: { start: number } } };
	const o = res.indicators.quote[0];
	const bars: Bar[] = [];
	(res.timestamp ?? []).forEach((t, k) => {
		const close = o.close[k];
		if (close === null || close === undefined) return;
		const bar = { time: t, open: o.open[k] ?? close, high: o.high[k] ?? close, low: o.low[k] ?? close, close, volume: o.volume?.[k] ?? 0 };
		if (bars.length && bars[bars.length - 1].time >= t) bars[bars.length - 1] = bar; else bars.push(bar);
	});
	// A trade after the regular session's last one is pre-market or after-hours trading.
	const last = bars[bars.length - 1], late = intraday && m.hasPrePostMarketData && last && last.time > m.regularMarketTime + 60;
	const ext = late ? { label: last.time < (m.currentTradingPeriod?.regular.start ?? 0) ? "Pre-market" : "After hours", price: last.close } : undefined;
	return { symbol: m.symbol, name: m.longName ?? m.shortName ?? symbol, currency: m.currency, price: m.regularMarketPrice, prev: m.chartPreviousClose, high52: m.fiftyTwoWeekHigh, low52: m.fiftyTwoWeekLow, bars, offset: m.gmtoffset, intraday, ext };
}
export interface Quote { symbol: string; price: number; change: number; spark: number[] }
export async function quotes(symbols: string[]): Promise<Map<string, Quote>> {
	const out = new Map<string, Quote>();
	for (let i = 0; i < symbols.length; i += 20) { // the feed takes at most 20 at a time
		const d = await get<Record<string, { fulldayPrice?: number; fulldayChangePercent?: number; close?: (number | null)[] }>>(`https://query1.finance.yahoo.com/v8/finance/spark?symbols=${symbols.slice(i, i + 20).map(q).join(",")}&range=1mo&interval=1d`, 1 / 6);
		for (const [s, v] of Object.entries(d)) {
			const spark = (v.close ?? []).filter((x): x is number => x !== null);
			const last = spark[spark.length - 1], before = spark[spark.length - 2];
			if (last === undefined) continue;
			out.set(s, { symbol: s, price: v.fulldayPrice ?? last, change: v.fulldayChangePercent ?? (before ? (last / before - 1) * 100 : 0), spark });
		}
	}
	return out;
}
export async function searchSymbols(text: string) {
	const d = await get<{ quotes: { symbol: string; shortname?: string; longname?: string; exchDisp?: string; typeDisp?: string }[] }>(`https://query1.finance.yahoo.com/v1/finance/search?q=${q(text)}&quotesCount=8&newsCount=0`, 60);
	return d.quotes.filter((x) => x.symbol);
}

// --- Ships: IMF PortWatch daily counts through the world's chokepoints ---
const PW = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services";
interface Esri<T> { features: { attributes: T }[] }
export interface Choke { id: string; name: string; lat: number; lon: number; day: number; week: number; year: number; change: number; days: number[] }
export interface ChokeDay { date: string; n_total: number; n_tanker: number; n_container: number; n_dry_bulk: number; n_general_cargo: number; n_roro: number }
export async function chokepoints(): Promise<{ list: Choke[]; date: string }> {
	const base = `${PW}/Daily_Chokepoints_Data/FeatureServer/0/query?f=json&where=`;
	const places = await get<Esri<{ portid: string; portname: string; lat: number; lon: number }>>(`${PW}/PortWatch_chokepoints_database/FeatureServer/0/query?f=json&where=1%3D1&outFields=portid,portname,lat,lon&returnGeometry=false`, 1440);
	const last = await get<Esri<{ date: string }>>(`${base}1%3D1&outFields=date&orderByFields=date+DESC&resultRecordCount=1`, 60);
	const date = last.features[0].attributes.date;
	const avg = (days: number) => get<Esri<{ portid: string; n: number }>>(`${base}${q(`date > DATE '${iso(Date.parse(date) - days * DAY)}'`)}&groupByFieldsForStatistics=portid&outStatistics=${q(JSON.stringify([{ statisticType: "avg", onStatisticField: "n_total", outStatisticFieldName: "n" }]))}`, 60);
	const recent = async () => { // 90 days for every chokepoint, 1,000 rows at a time
		const out: { portid: string; date: string; n_total: number }[] = [];
		for (let off = 0; off < 5000; off += 1000) {
			const d = await get<Esri<{ portid: string; date: string; n_total: number }>>(`${base}${q(`date > DATE '${iso(Date.parse(date) - 90 * DAY)}'`)}&outFields=portid,date,n_total&orderByFields=date,portid&resultOffset=${off}&resultRecordCount=1000`, 60);
			out.push(...d.features.map((f) => f.attributes));
			if (d.features.length < 1000) break;
		}
		return out;
	};
	const [w, y, rows] = await Promise.all([avg(7), avg(365), recent()]);
	const by = (e: Esri<{ portid: string; n: number }>) => new Map(e.features.map((f) => [f.attributes.portid, f.attributes.n]));
	const wm = by(w), ym = by(y);
	const list = places.features.map(({ attributes: p }) => {
		const week = wm.get(p.portid) ?? 0, year = ym.get(p.portid) ?? 0;
		const days = rows.filter((r) => r.portid === p.portid).map((r) => r.n_total);
		return { id: p.portid, name: p.portname, lat: p.lat, lon: p.lon, day: days[days.length - 1] ?? 0, days, week, year, change: year ? (week / year - 1) * 100 : 0 };
	}).sort((a, b) => a.change - b.change);
	return { list, date };
}
export async function chokeDays(id: string): Promise<ChokeDay[]> {
	const d = await get<Esri<ChokeDay>>(`${PW}/Daily_Chokepoints_Data/FeatureServer/0/query?f=json&where=${q(`portid = '${id}' AND date > DATE '${iso(Date.now() - 400 * DAY)}'`)}&outFields=date,n_total,n_tanker,n_container,n_dry_bulk,n_general_cargo,n_roro&orderByFields=date&resultRecordCount=1000`, 60);
	return d.features.map((f) => f.attributes);
}

// --- Live ships: Finland's open AIS feed, which covers the northern Baltic only (Fintraffic / digitraffic.fi, CC BY 4.0) ---
export const SHIP_TYPES: [string, string][] = [["Cargo", "#33d1e0"], ["Tanker", "#f2a24b"], ["Passenger", "#8f9bff"], ["Fishing", "#ff6fae"], ["Tug & service", "#f2d04b"], ["Other", "#aab2c2"]];
const shipType = (t: number) => (t >= 70 && t < 80 ? 0 : t >= 80 && t < 90 ? 1 : t >= 60 && t < 70 ? 2 : t === 30 ? 3 : t === 31 || t === 32 || (t >= 50 && t < 60) ? 4 : 5);
export interface Vessel { id: number; name: string; type: number; dest: string; lat: number; lon: number; speed: number; course: number; time: number }
export async function vessels(): Promise<Vessel[]> {
	const base = "https://meri.digitraffic.fi/api/ais/v1";
	const [loc, meta] = await Promise.all([
		get<{ features: { mmsi: number; geometry: { coordinates: number[] }; properties: { sog: number; cog: number; timestampExternal: number } }[] }>(`${base}/locations`, 2),
		get<{ mmsi: number; name?: string; shipType?: number; destination?: string }[]>(`${base}/vessels`, 60),
	]);
	const by = new Map(meta.map((m) => [m.mmsi, m]));
	return loc.features.filter((f) => Date.now() - f.properties.timestampExternal < 12 * 3600000).map((f) => {
		const m = by.get(f.mmsi);
		return { id: f.mmsi, name: m?.name?.trim() || String(f.mmsi), type: shipType(m?.shipType ?? 0), dest: m?.destination?.trim() ?? "", lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], speed: f.properties.sog, course: f.properties.cog, time: f.properties.timestampExternal };
	});
}

// --- Heat seen from orbit: NASA FIRMS, MODIS satellites, past 24 hours ---
export interface Heat { lat: number; lon: number; mw: number; time: string }
export async function heatSpots(): Promise<Heat[]> {
	const rows = (await getText("https://firms.modaps.eosdis.nasa.gov/data/active_fire/modis-c6.1/csv/MODIS_C6_1_Global_24h.csv", 30)).trim().split("\n");
	const head = rows[0].trim().split(","), at = (k: string) => head.indexOf(k);
	const [la, lo, fr, da, ti] = ["latitude", "longitude", "frp", "acq_date", "acq_time"].map(at);
	return rows.slice(1).map((r) => { const c = r.split(","); return { lat: Number(c[la]), lon: Number(c[lo]), mw: Number(c[fr]), time: `${c[da]} ${c[ti]} UTC` }; }).filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lon));
}

// --- Other map layers ---
export interface Plane { id: string; call: string; country: string; lat: number; lon: number; alt: number; speed: number; track: number; climb: number; ground: boolean }
export async function planes(s: number, w: number, n: number, e: number): Promise<Plane[]> {
	return (await states(`lamin=${s.toFixed(1)}&lomin=${w.toFixed(1)}&lamax=${n.toFixed(1)}&lomax=${e.toFixed(1)}`)).filter((a) => !a.ground);
}
/** Where the company jets are now; only the ones heard from in the air or on the ground come back. */
export const companyJets = () => states(JETS.map((j) => `icao24=${j[0]}`).join("&"));
async function states(query: string): Promise<Plane[]> {
	const d = await get<{ states: (string | number | boolean | null)[][] | null }>(`https://opensky-network.org/api/states/all?${query}`, 10);
	return (d.states ?? []).filter((x) => typeof x[5] === "number" && typeof x[6] === "number")
		.map((x) => ({ id: String(x[0]), call: String(x[1] ?? "").trim(), country: String(x[2]), lon: x[5] as number, lat: x[6] as number, alt: Number(x[7] ?? 0), speed: Number(x[9] ?? 0), track: Number(x[10] ?? 0), climb: Number(x[11] ?? 0), ground: !!x[8] }));
}
export interface Spot { name: string; lat: number; lon: number; value: number; note: string; time: number; url: string }
export async function earthquakes(): Promise<Spot[]> {
	const d = await get<{ features: { properties: { mag: number; place: string; time: number; url: string }; geometry: { coordinates: number[] } }[] }>("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson", 10);
	return d.features.map((f) => ({ name: f.properties.place, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], value: f.properties.mag, note: `Magnitude ${f.properties.mag}, ${Math.round(f.geometry.coordinates[2])} km deep`, time: f.properties.time, url: f.properties.url })).sort((a, b) => b.value - a.value);
}
export async function naturalEvents(): Promise<Spot[]> {
	const d = await get<{ events: { title: string; link: string; categories: { title: string }[]; geometry: { date: string; type: string; coordinates: number[]; magnitudeValue: number | null; magnitudeUnit: string | null }[] }[] }>("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30", 30);
	return d.events.flatMap((e) => {
		const g = e.geometry[e.geometry.length - 1];
		if (!g || g.type !== "Point") return [];
		return [{ name: e.title, lat: g.coordinates[1], lon: g.coordinates[0], value: g.magnitudeValue ?? 0, note: `${e.categories[0]?.title ?? "Event"}${g.magnitudeValue ? ` · ${g.magnitudeValue.toLocaleString()} ${g.magnitudeUnit ?? ""}` : ""}`, time: Date.parse(g.date), url: e.link }];
	}).sort((a, b) => b.time - a.time);
}

// --- Companies: SEC EDGAR's public data service ---
const SEC = { "User-Agent": "Bright Markets Obsidian plugin" };
export interface Revenue { val: number; end: string }
/** Each company's newest full year of revenue, as it reported it, by SEC number. Banks use a different line. */
export async function revenues(): Promise<Map<number, Revenue>> {
	const year = new Date().getFullYear(), out = new Map<number, Revenue>();
	const tags = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "RevenuesNetOfInterestExpense"];
	const all = await Promise.allSettled([year - 1, year].flatMap((y) => tags.map((t) => get<{ data: { cik: number; val: number; end: string }[] }>(`https://data.sec.gov/api/xbrl/frames/us-gaap/${t}/USD/CY${y}.json`, 720, SEC))));
	if (all.every((a) => a.status === "rejected")) throw new Error("data.sec.gov didn't answer");
	for (const a of all) if (a.status === "fulfilled") for (const x of a.value.data) {
		const was = out.get(x.cik);
		if (!was || x.end > was.end || (x.end === was.end && x.val > was.val)) out.set(x.cik, { val: x.val, end: x.end });
	}
	return out;
}
const ITEMS: Record<string, string> = { "1.01": "new agreement", "1.02": "agreement ended", "2.01": "deal completed", "2.02": "results", "2.03": "new debt", "2.05": "restructuring", "5.02": "executive or director change", "5.07": "shareholder vote", "7.01": "disclosure", "8.01": "other event" };
export interface Filing { form: string; date: string; what: string; url: string }
/** A company's 10-K, 10-Q and 8-K filings, newest first. */
export async function filings(cik: number): Promise<Filing[]> {
	const d = await get<{ filings: { recent: Record<"accessionNumber" | "filingDate" | "reportDate" | "form" | "items" | "primaryDocument", string[]> } }>(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, 60, SEC);
	const r = d.filings.recent;
	return r.form.flatMap((form, i) => {
		if (!["10-K", "10-Q", "8-K"].includes(form)) return [];
		const what = form === "8-K" ? r.items[i].split(",").map((x) => ITEMS[x]).filter(Boolean).join(", ") || "current report" : `period to ${r.reportDate[i]}`;
		return [{ form, date: r.filingDate[i], what, url: `https://www.sec.gov/Archives/edgar/data/${cik}/${r.accessionNumber[i].replaceAll("-", "")}/${r.primaryDocument[i]}` }];
	});
}

// --- Futures positioning: CFTC Commitments of Traders, weekly ---
export const CONTRACTS: [string, string, string][] = [
	["13874A", "S&P 500", "Stocks"], ["209742", "Nasdaq 100", "Stocks"], ["239742", "Russell 2000", "Stocks"], ["124603", "Dow", "Stocks"], ["1170E1", "VIX", "Stocks"],
	["042601", "2-year note", "Rates"], ["043602", "10-year note", "Rates"], ["020601", "30-year bond", "Rates"], ["045601", "Fed funds", "Rates"],
	["098662", "Dollar index", "Currencies"], ["099741", "Euro", "Currencies"], ["097741", "Yen", "Currencies"], ["096742", "Pound", "Currencies"], ["090741", "Canadian dollar", "Currencies"], ["232741", "Australian dollar", "Currencies"], ["092741", "Swiss franc", "Currencies"],
	["067651", "WTI crude", "Commodities"], ["023651", "Natural gas", "Commodities"], ["088691", "Gold", "Commodities"], ["084691", "Silver", "Commodities"], ["085692", "Copper", "Commodities"], ["002602", "Corn", "Commodities"], ["005602", "Soybeans", "Commodities"], ["001602", "Wheat", "Commodities"], ["083731", "Coffee", "Commodities"],
	["133741", "Bitcoin", "Crypto"], ["146021", "Ether", "Crypto"],
];
export interface Cot { code: string; name: string; group: string; dates: string[]; net: number[]; pct: number[] }
/** Net position of large speculators as a share of open interest, three years of weeks. pct = where each week ranks in the last 52. */
export async function positioning(): Promise<Cot[]> {
	const codes = CONTRACTS.map((c) => `'${c[0]}'`).join(",");
	const where = `cftc_contract_market_code in (${codes}) AND report_date_as_yyyy_mm_dd > '${iso(Date.now() - 1150 * DAY)}T00:00:00.000'`;
	const rows = await get<{ cftc_contract_market_code: string; d: string; l: string; s: string; oi: string }[]>(`https://publicreporting.cftc.gov/resource/6dca-aqww.json?$select=${q("cftc_contract_market_code,report_date_as_yyyy_mm_dd as d,noncomm_positions_long_all as l,noncomm_positions_short_all as s,open_interest_all as oi")}&$where=${q(where)}&$order=${q("report_date_as_yyyy_mm_dd")}&$limit=10000`, 360);
	return CONTRACTS.flatMap(([code, name, group]) => {
		const mine = rows.filter((r) => r.cftc_contract_market_code === code && Number(r.oi) > 0);
		if (mine.length < 2) return [];
		const net = mine.map((r) => ((Number(r.l) - Number(r.s)) / Number(r.oi)) * 100);
		const pct = net.map((v, i) => { const w = net.slice(Math.max(0, i - 51), i + 1); return w.length < 2 ? 50 : (w.filter((x) => x < v).length / (w.length - 1)) * 100; });
		return [{ code, name, group, dates: mine.map((r) => r.d.slice(0, 10)), net, pct }];
	});
}

// --- Prediction markets: Polymarket ---
export interface Outcome { name: string; p: number; change: number; volume: number }
export interface Bet { id: string; title: string; slug: string; volume: number; end: string; tags: string[]; outcomes: Outcome[] }
export async function predictions(): Promise<Bet[]> {
	interface M { question: string; groupItemTitle?: string; outcomes: string; outcomePrices?: string; oneDayPriceChange: number | null; volume24hr?: number; closed: boolean }
	const d = await get<{ id: string; title: string; slug: string; volume24hr?: number; endDate?: string; tags?: { label: string }[]; markets: M[] }[]>("https://gamma-api.polymarket.com/events?limit=100&active=true&closed=false&order=volume24hr&ascending=false", 3);
	return d.map((e) => ({
		id: e.id, title: e.title, slug: e.slug, volume: e.volume24hr ?? 0, end: (e.endDate ?? "").slice(0, 10), tags: (e.tags ?? []).map((t) => t.label),
		outcomes: e.markets.filter((m) => !m.closed && m.outcomePrices).map((m) => {
			const names = JSON.parse(m.outcomes) as string[], prices = JSON.parse(m.outcomePrices ?? "[]") as string[];
			return { name: e.markets.length > 1 ? m.groupItemTitle || m.question : names[0], p: Number(prices[0]) * 100, change: (m.oneDayPriceChange ?? 0) * 100, volume: m.volume24hr ?? 0 };
		}).sort((a, b) => b.p - a.p),
	})).filter((b) => b.outcomes.length);
}

// --- Attention: Wikipedia page views ---
export async function views(article: string, days: number): Promise<{ date: string; v: number }[]> {
	const f = (t: number) => iso(t).replace(/-/g, "");
	const d = await get<{ items: { timestamp: string; views: number }[] }>(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${q(article.trim().replace(/ /g, "_"))}/daily/${f(Date.now() - days * DAY)}/${f(Date.now())}`, 360);
	return d.items.map((x) => ({ date: `${x.timestamp.slice(0, 4)}-${x.timestamp.slice(4, 6)}-${x.timestamp.slice(6, 8)}`, v: x.views }));
}
