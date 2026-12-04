// Live prices pushed by Yahoo Finance's streamer (unofficial, no key). The chart feed in data.ts stays the backup.

export interface Tick { symbol: string; price: number; time: number; session: "pre" | "regular" | "post" }
interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }

/** Reads one streamer message: base64 protobuf with the symbol (1), price (2, float), time in ms (3) and session (7). */
export function decodeTick(b64: string): Tick | null {
	const bin = atob(b64), b = Uint8Array.from(bin, (c) => c.charCodeAt(0)), view = new DataView(b.buffer);
	let at = 0, symbol = "", price = NaN, time = 0, hours = 1;
	const varint = () => { let n = 0, mul = 1, x; do { x = b[at++]; n += (x & 127) * mul; mul *= 128; } while (x & 128); return n; };
	while (at < b.length) {
		const key = varint(), field = Math.floor(key / 8), wire = key & 7;
		if (wire === 0) {
			const v = varint();
			if (field === 3) time = v % 2 ? -(v + 1) / 2 : v / 2; // zigzag
			else if (field === 7) hours = v;
		} else if (wire === 5) {
			if (field === 2) price = view.getFloat32(at, true);
			at += 4;
		} else if (wire === 1) at += 8;
		else if (wire === 2) {
			const len = varint();
			if (field === 1) symbol = new TextDecoder().decode(b.subarray(at, at + len));
			at += len;
		} else return null;
	}
	if (!symbol || !Number.isFinite(price)) return null;
	return { symbol, price, time, session: hours === 0 ? "pre" : hours === 1 ? "regular" : "post" };
}

/** Puts a live price into the last bar, or starts a new bar when a new `step`-second interval begins (intraday only). */
export function addTick<S extends { bars: Bar[]; intraday: boolean }>(s: S, k: Tick, step: number): S {
	const last = s.bars[s.bars.length - 1], t = Math.floor(k.time / 1000);
	if (!last || t < last.time) return s;
	const bars = s.bars.slice();
	if (s.intraday && t >= last.time + step) bars.push({ time: t - (t % step), open: k.price, high: k.price, low: k.price, close: k.price, volume: 0 });
	else bars[bars.length - 1] = { ...last, close: k.price, high: Math.max(last.high, k.price), low: Math.min(last.low, k.price) };
	return { ...s, bars };
}

/** Listens for live prices of `symbols`. Reconnects after a drop; returns a function that stops it. */
export function stream(symbols: string[], on: (k: Tick) => void): () => void {
	let ws: WebSocket | null = null, stopped = false, retry = 0;
	const open = () => {
		if (stopped) return;
		ws = new WebSocket("wss://streamer.finance.yahoo.com/?version=2");
		ws.onopen = () => ws?.send(JSON.stringify({ subscribe: symbols }));
		ws.onmessage = (e) => {
			try {
				const m = JSON.parse(String(e.data)) as { message?: string };
				const k = m.message ? decodeTick(m.message) : null;
				if (k) on(k);
			} catch { /* skip a message it can't read */ }
		};
		ws.onclose = () => { if (!stopped) retry = window.setTimeout(open, 5000); };
	};
	open();
	return () => { stopped = true; window.clearTimeout(retry); ws?.close(); };
}
