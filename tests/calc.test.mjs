import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const out = join(mkdtempSync(join(tmpdir(), "bm-")), "calc.mjs");
buildSync({ entryPoints: ["src/calc.ts"], outfile: out, format: "esm" });
const c = await import(out);
const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("budget: half-rate days count half, end day not included", () => {
	const r = c.budget({ balance: 5000, bills: 500, cushion: 1000, start: "2027-01-01", end: "2027-01-11", slowFrom: "2027-01-01", slowTo: "2027-01-04", slowRate: 0.5 });
	assert.equal(r.days, 10); assert.equal(r.slow, 4);
	near(r.spendable, 3500); near(r.perDay, 437.5);
	near(r.line.at(-1).v, 1000);
});
test("budget: no slow period", () => near(c.budget({ balance: 700, bills: 0, cushion: 0, start: "2027-01-01", end: "2027-01-08", slowFrom: "", slowTo: "", slowRate: 1 }).perDay, 100));
test("growth matches the compound-interest formula", () => near(c.growth(1000, 0, 12, 1).at(-1).balance, 1000 * 1.01 ** 12));
test("saving for a goal round-trips", () => { const m = c.saveForGoal(10000, 500, 24, 4); assert.equal(c.monthsToGoal(10000, 500, m + 1e-6, 4), 24); });
test("goal never met", () => assert.equal(c.monthsToGoal(100, 0, 0, 0), null));
test("loan payment: 20,000 at 6% for 60 months is 386.66", () => { const l = c.loan(20000, 6, 60); near(l.payment, 386.66); assert.equal(l.months, 60); });
test("extra loan payments save interest", () => assert.ok(c.loan(20000, 6, 60, 100).interest < c.loan(20000, 6, 60).interest));
test("what if", () => { const l = c.whatIf([10, 20, 20], 100, 100).at(-1); near(l.value, 300); near(l.paidIn, 200); });
test("indicators", () => {
	assert.deepEqual(c.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
	assert.deepEqual(c.ema([1, 2, 3], 2).slice(0, 2), [null, 1.5]);
	assert.equal(c.rsi([...Array(20).keys()]).at(-1), 100);
	near(c.bollinger(Array(20).fill(5)).at(-1).up, 5);
});
