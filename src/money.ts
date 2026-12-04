import { budget, growth, loan, monthsToGoal, saveForGoal, whatIf } from "./calc";
import { series } from "./data";
import { chips, fail, lines, loading, pct, tone, usd, type Screen } from "./ui";

type F = [id: string, label: string, def: string, type?: "number" | "date" | "text" | "select", options?: string];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const later = () => `${new Date().getFullYear() + 1}${today().slice(4)}`;
interface Calc { label: string; about: string; fields: F[]; run: (v: Record<string, string>, out: HTMLElement) => void | Promise<void> }
const n = (s: string) => Number(s.replace(/[$,%\s]/g, "")) || 0;
const result = (out: HTMLElement, items: [string, string][]) => { const g = out.createDiv("bm-results"); for (const [k, v] of items) { const d = g.createDiv("bm-result"); d.createDiv({ cls: "bm-dim", text: k }); d.createDiv({ cls: "bm-price", text: v }); } };
const span = (m: number) => `${Math.floor(m / 12)} yr ${m % 12} mo`;

const CALCS: Record<string, Calc> = {
	budget: {
		label: "Budget", about: "How much you can spend between two dates and still keep a cushion.",
		fields: [["balance", "Balance now", "0"], ["bills", "Bills still to pay", "0"], ["cushion", "Cushion to keep", "0"], ["start", "From", "", "date"], ["end", "Until", "", "date"], ["slowFrom", "Cheaper stretch from (optional)", "", "date"], ["slowTo", "to", "", "date"], ["slowRate", "Spending in that stretch, % of normal", "50"]],
		run: (v, out) => {
			const b = budget({ balance: n(v.balance), bills: n(v.bills), cushion: n(v.cushion), start: v.start || today(), end: v.end || later(), slowFrom: v.slowFrom, slowTo: v.slowTo, slowRate: n(v.slowRate) / 100 });
			if (b.days <= 0) { out.createDiv({ cls: "bm-msg", text: "Pick an end date after the start." }); return; }
			result(out, [["Spendable", usd(b.spendable)], ["Per day", usd(b.perDay, 2)], ["Per week", usd(b.perWeek)], ...(b.slow ? [["Per week, cheaper stretch", usd(b.slowWeek)] as [string, string]] : []), ["Days", String(b.days)]]);
			lines(out, b.line.map((x) => x.t), [{ name: "Planned balance", color: "#33d1e0", v: b.line.map((x) => x.v), fill: true }, { name: "Cushion", color: "#f0525f", v: b.line.map(() => n(v.cushion)) }], (x) => usd(x), true);
		},
	},
	growth: {
		label: "Growth", about: "Compound growth of savings or an investment.",
		fields: [["start", "Starting amount", "1000"], ["monthly", "Added each month", "100"], ["rate", "Yearly return, %", "7"], ["inflation", "Inflation, %", "3"], ["years", "Years", "30"]],
		run: (v, out) => {
			const g = growth(n(v.start), n(v.monthly), n(v.rate), Math.min(80, Math.max(1, n(v.years)))), end = g[g.length - 1];
			const real = g.map((x) => x.balance / Math.pow(1 + n(v.inflation) / 100, x.year));
			result(out, [["Ends at", usd(end.balance)], ["You put in", usd(end.paidIn)], ["Growth", usd(end.balance - end.paidIn)], ["In today's dollars", usd(real[real.length - 1])]]);
			lines(out, g.map((x) => `Year ${x.year}`), [{ name: "Balance", color: "#2fd08a", v: g.map((x) => x.balance), fill: true }, { name: "Paid in", color: "#8fb8ff", v: g.map((x) => x.paidIn) }, { name: "In today's dollars", color: "#f2a24b", v: real }], (x) => usd(x), true);
		},
	},
	goal: {
		label: "Goal", about: "Saving up for something.",
		fields: [["target", "Goal", "5000"], ["have", "Saved so far", "0"], ["monthly", "Saving each month", "200"], ["rate", "Yearly interest, %", "4"], ["months", "Or reach it in this many months", "18"]],
		run: (v, out) => {
			const m = monthsToGoal(n(v.target), n(v.have), n(v.monthly), n(v.rate));
			result(out, [["At this pace", m === null ? "Never reaches it" : span(m)], [`To reach it in ${n(v.months)} months`, `${usd(saveForGoal(n(v.target), n(v.have), Math.max(1, n(v.months)), n(v.rate)), 2)} a month`]]);
		},
	},
	loan: {
		label: "Loan", about: "Payments on a student loan, car or card, and what paying extra saves.",
		fields: [["principal", "Amount owed", "20000"], ["rate", "Yearly interest, %", "6.5"], ["months", "Months", "120"], ["extra", "Extra each month", "50"]],
		run: (v, out) => {
			if (n(v.months) < 1 || n(v.principal) <= 0) return;
			const a = loan(n(v.principal), n(v.rate), n(v.months)), b = loan(n(v.principal), n(v.rate), n(v.months), n(v.extra));
			result(out, [["Monthly payment", usd(a.payment, 2)], ["Total interest", usd(a.interest)], ["With extra: paid off in", span(b.months)], ["Interest saved", usd(a.interest - b.interest)]]);
		},
	},
	whatif: {
		label: "What if", about: "What a past investment would be worth now, from real prices. Dividends and fees are left out, and the past doesn't predict the future.",
		fields: [["symbol", "Symbol", "SPY", "text"], ["range", "Going back", "5y", "select", "1y,2y,5y,10y,max"], ["lump", "Invested at the start", "1000"], ["monthly", "Added each month", "50"]],
		run: async (v, out) => {
			const d = await series(v.symbol.toUpperCase(), v.range, "1mo");
			const l = whatIf(d.bars.map((b) => b.close), n(v.lump), n(v.monthly)), e = l[l.length - 1];
			if (!e) throw new Error(`No prices for ${v.symbol}`);
			const g = e.paidIn ? (e.value / e.paidIn - 1) * 100 : 0;
			out.empty();
			result(out, [["Worth", usd(e.value)], ["Paid in", usd(e.paidIn)], ["Gain", pct(g, 1)]]);
			out.createDiv({ cls: `bm-dim ${tone(g)}`, text: d.name });
			lines(out, d.bars.map((b) => new Date(b.time * 1000).toISOString().slice(0, 7)), [{ name: "Value", color: "#2fd08a", v: l.map((x) => x.value), fill: true }, { name: "Paid in", color: "#8fb8ff", v: l.map((x) => x.paidIn) }], (x) => usd(x), true);
		},
	},
};

export const moneyScreen: Screen = (el, host) => {
	let gone = false, run = 0;
	const bar = el.createDiv("bm-bar0"), box = el.createDiv("bm-scroll");
	const show = () => {
		run++;
		box.empty();
		const id = CALCS[host.settings.moneyTab] ? host.settings.moneyTab : "budget", c = CALCS[id];
		const v = (host.settings.money[id] ??= {});
		for (const [k, , def] of c.fields) v[k] ??= def;
		box.createDiv({ cls: "bm-dim", text: c.about });
		const form = box.createDiv("bm-form"), out = box.createDiv("bm-card");
		// Builds the new result off screen and swaps it in, so the old one stays up while prices load.
		const calc = () => void (async () => {
			const me = ++run, tmp = createDiv();
			if (!out.hasChildNodes()) { out.append(tmp); if (id === "whatif") loading(tmp); }
			try { await c.run(v, tmp); } catch (e) { if (gone || me !== run) return; fail(tmp, e); }
			if (!gone && me === run) out.replaceChildren(tmp);
		})();
		let wait = 0;
		for (const [k, label, , type, options] of c.fields) {
			const l = form.createEl("label"); l.createSpan({ text: label });
			let i: HTMLInputElement | HTMLSelectElement;
			if (type === "select") { const sel = l.createEl("select", "dropdown"); (options ?? "").split(",").forEach((o) => sel.createEl("option", { text: o, value: o })); i = sel; }
			else i = l.createEl("input", { type: type === "date" ? "date" : "text" });
			i.value = v[k];
			// Recalculate as you type, after a short pause; the boxes themselves are never rebuilt.
			i.addEventListener("input", () => { v[k] = i.value; window.clearTimeout(wait); wait = window.setTimeout(() => { void host.saveSettings(); calc(); }, 400); });
		}
		calc();
		box.createDiv({ cls: "bm-src", text: "Math, not advice. Numbers stay in this vault's plugin settings." });
	};
	chips(bar, Object.entries(CALCS).map(([k, c]) => [k, c.label]), (id) => id === host.settings.moneyTab, (id) => { host.settings.moneyTab = id; void host.saveSettings(); show(); });
	show();
	return () => { gone = true; };
};
