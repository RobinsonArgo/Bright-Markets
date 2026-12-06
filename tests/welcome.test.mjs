import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "welcome-"));
writeFileSync(join(dir, "obsidian.mjs"), "export class Modal {} export class Setting {} export const requestUrl = async () => ({});");
buildSync({ entryPoints: ["src/welcome.ts"], outfile: join(dir, "w.mjs"), format: "esm", bundle: true, platform: "node", alias: { obsidian: join(dir, "obsidian.mjs") } });
const w = await import(join(dir, "w.mjs"));

test("company names become stock symbols; private companies and errors give null", async () => {
	const search = async (q) => ({ "Lockheed Martin": [{ symbol: "LMT", typeDisp: "Equity" }], Anduril: [{ symbol: "ANDURIL.X", typeDisp: "Fund" }] })[q] ?? [];
	assert.equal(await w.tickerFor("Lockheed Martin", search), "LMT");
	assert.equal(await w.tickerFor("Anduril", search), null);
	assert.equal(await w.tickerFor("NKE", search), "NKE"); // typed a ticker
	assert.equal(await w.tickerFor("Nike", async () => { throw new Error("offline"); }), null);
});

test("every field has a symbol", () => {
	for (const [name, symbols] of w.FIELDS) assert.ok(symbols.length, name);
});
