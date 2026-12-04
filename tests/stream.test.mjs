import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const out = join(mkdtempSync(join(tmpdir(), "bm-")), "stream.mjs");
buildSync({ entryPoints: ["src/stream.ts"], outfile: out, format: "esm" });
const s = await import(out);

test("decodeTick reads a streamer message", () => {
	const k = s.decodeTick("CgROVkRBFeG6FUMY4PzA6MdoKgNOTVMwCDgCRbvRDr9lAAtXv9gBBPUCgLj+v/0CgOOnvw==");
	assert.equal(k.symbol, "NVDA");
	assert.ok(k.price > 100 && k.price < 200, String(k.price));
	assert.equal(k.session, "post");
	assert.ok(k.time > Date.UTC(2020, 0) && k.time < Date.UTC(2100, 0), String(k.time));
});

test("decodeTick reads crypto and currencies too", () => {
	assert.equal(s.decodeTick("CgdCVEMtVVNEFUCoTkcYwN3A6MdoIgNVU0QqA0NDQzApOAFF5eEpwUiAgPaEjghV7xBQR10VME1HZZhjxMV9UhlOR7ABgID2hI4I2AEE4AGAgPaEjgjoAYCA9oSOCPIBA0JUQ4ECAAAAQBcwc0GJAgAApr8SBG9C9QKYY8TF/QLl4SnB").symbol, "BTC-USD");
	assert.equal(s.decodeTick("CgVKUFk9WBXf7yBDGJDtwOjHaCoDQ0NZMA44AUXXK5E9ZQB46T3YAQj1AgB46T39AtcrkT0=").symbol, "JPY=X");
});

const bar = (time, close) => ({ time, open: close, high: close, low: close, close, volume: 1 });
test("addTick moves the last bar, then starts a new one when its interval ends", () => {
	const base = { intraday: true, bars: [bar(1000, 10)] };
	const a = s.addTick(base, { symbol: "X", price: 12, time: 1060 * 1000, session: "regular" }, 120);
	assert.deepEqual(a.bars, [{ time: 1000, open: 10, high: 12, low: 10, close: 12, volume: 1 }]);
	const b = s.addTick(a, { symbol: "X", price: 11, time: 1130 * 1000, session: "regular" }, 120);
	assert.equal(b.bars.length, 2);
	assert.equal(b.bars[1].time, 1080);
	assert.equal(base.bars.length, 1); // the original isn't changed
});

test("addTick never starts a bar on daily charts and ignores old prices", () => {
	const daily = { intraday: false, bars: [bar(1000, 10)] };
	assert.equal(s.addTick(daily, { symbol: "X", price: 9, time: 999999 * 1000, session: "regular" }, 86400).bars.length, 1);
	assert.equal(s.addTick(daily, { symbol: "X", price: 9, time: 5 * 1000, session: "regular" }, 86400), daily);
});
