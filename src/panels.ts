import { positioning, predictions, views, type Bet, type Cot } from "./data";
import { big, chips, fail, lines, live, loading, pct, shade, spark, svg, tone, type Screen } from "./ui";

export const positioningScreen: Screen = (el) => {
	let gone = false;
	const box = el.createDiv("bm-scroll"); loading(box);
	void (async () => {
		try {
			const all = await positioning();
			if (gone) return;
			box.empty();
			const last = all[0]?.dates[all[0].dates.length - 1] ?? "";
			box.createDiv({ cls: "bm-dim", text: `Large speculators' net position (long minus short, as a share of open interest). CFTC Commitments of Traders, as of ${last}.` });
			const two = box.createDiv("bm-two");
			const a = two.createDiv("bm-card"), b = two.createDiv("bm-card"), c = box.createDiv("bm-card"), one = box.createDiv("bm-card");
			const open = (k: Cot) => {
				one.empty();
				one.createDiv({ cls: "bm-h", text: k.name });
				const n = k.net.length, d = k.net[n - 1] - k.net[n - 2];
				one.createDiv({ cls: `bm-bignum ${tone(k.net[n - 1])}`, text: pct(k.net[n - 1], 1) });
				one.createDiv({ cls: "bm-dim", text: `${pct(d, 1)} points on the week · higher than ${k.pct[n - 1].toFixed(0)}% of the past year` });
				lines(one, k.dates, [{ name: "Net", color: "#33d1e0", v: k.net }], (x) => `${x.toFixed(0)}%`);
			};
			a.createDiv({ cls: "bm-sec", text: "Where each week ranks in its past year (purple = most short, teal = most long)" });
			for (const k of all) {
				const r = a.createDiv("bm-heatrow");
				r.createSpan({ cls: "bm-hname", text: k.name });
				const s = svg(r, "svg", { viewBox: "0 0 52 1", preserveAspectRatio: "none", class: "bm-strip" });
				k.pct.slice(-52).forEach((v, i) => svg(s, "rect", { x: i, y: 0, width: 0.94, height: 1, fill: shade((v - 50) / 50, [150, 95, 235], [60, 210, 225]) }));
				r.createSpan({ cls: "bm-hnum", text: k.pct[k.pct.length - 1].toFixed(0) });
				r.addEventListener("click", () => open(k));
			}
			b.createDiv({ cls: "bm-sec", text: "Every contract, three years" });
			const g = b.createDiv("bm-minis");
			for (const k of all) {
				const m = g.createDiv("bm-mini");
				const h = m.createDiv(); h.createSpan({ text: `${k.name} ` }); h.createSpan({ cls: tone(k.net[k.net.length - 1]), text: pct(k.net[k.net.length - 1], 0) });
				spark(m, k.net, 120, 34, "#8fb8ff");
				m.addEventListener("click", () => open(k));
			}
			c.createDiv({ cls: "bm-sec", text: "The week's moves, in points of open interest" });
			const mv = all.map((k) => ({ k, d: k.net[k.net.length - 1] - k.net[k.net.length - 2] })).sort((x, y) => y.d - x.d);
			const max = Math.max(...mv.map((x) => Math.abs(x.d))) || 1;
			for (const { k, d } of mv) {
				const r = c.createDiv("bm-bar bm-click");
				r.createSpan({ text: k.name });
				const f = r.createDiv("bm-track").createDiv("bm-fill");
				f.style.width = `${(Math.abs(d) / max) * 100}%`; f.style.background = d >= 0 ? "#2fd08a" : "#f0525f";
				r.createSpan({ cls: tone(d), text: pct(d, 1) });
				r.addEventListener("click", () => open(k));
			}
			if (all[0]) open(all[0]);
		} catch (e) { if (!gone) fail(box, e); }
	})();
	return () => { gone = true; };
};

export const predictionsScreen: Screen = (el) => {
	let gone = false, topic = "Economy", picked = "";
	el.addClass("bm-split");
	const left = el.createDiv("bm-watch"), main = el.createDiv("bm-main bm-scroll");
	loading(main);
	const load = async (quiet: boolean) => {
		try {
			const all = await predictions();
			if (gone) return;
			const TOPICS = ["All", "Economy", "Politics", "Crypto", "Tech", "Sports"].filter((t) => t === "All" || all.some((b) => b.tags.includes(t)));
			if (!TOPICS.includes(topic)) topic = "All";
			const scroll = main.scrollTop;
			main.empty(); left.empty();
			const tiles = main.createDiv("bm-tiles bm-bets"), one = main.createDiv("bm-card");
			const open = (b: Bet) => {
				picked = b.slug;
				one.empty();
				one.createDiv({ cls: "bm-h", text: b.title });
				one.createDiv({ cls: "bm-dim", text: `$${big(b.volume)} traded in 24 hours${b.end ? ` · ends ${b.end}` : ""}` });
				one.createDiv({ cls: "bm-bignum", text: `${b.outcomes[0].p.toFixed(b.outcomes[0].p > 99 ? 1 : 0)}% ${b.outcomes[0].name}` });
				for (const o of b.outcomes.slice(0, 20)) {
					const r = one.createDiv("bm-bar");
					r.createSpan({ text: o.name }); r.createDiv("bm-track").createDiv("bm-fill").style.width = `${o.p}%`;
					r.createSpan({ text: `${o.p.toFixed(1)}%` }); r.createSpan({ cls: tone(o.change), text: pct(o.change, 1) });
				}
				one.createEl("a", { text: "Open on Polymarket", href: `https://polymarket.com/event/${b.slug}` });
				one.createDiv({ cls: "bm-src", text: "Prices are what traders pay, which is a rough guess at the odds. Source: Polymarket." });
			};
			const paint = () => {
				const some = all.filter((b) => topic === "All" || b.tags.includes(topic));
				list.empty(); tiles.empty();
				for (const b of some) {
					const r = list.createDiv("bm-row");
					r.createSpan({ cls: "bm-grow", text: b.title }); r.createSpan({ text: b.outcomes[0].p.toFixed(0) });
					r.addEventListener("click", () => open(b));
				}
				for (const b of some.slice(0, 24)) {
					const o = b.outcomes[0], t = tiles.createDiv("bm-tile");
					t.style.background = shade(o.change / 8, [215, 50, 65], [25, 170, 105]);
					t.createDiv({ text: b.title }); t.createDiv({ cls: "bm-sym", text: `${o.p.toFixed(0)}% ${o.name}` });
					t.addEventListener("click", () => open(b));
				}
				const keep = some.find((b) => b.slug === picked) ?? some[0];
				if (keep) open(keep);
			};
			chips(left, TOPICS.map((t) => [t, t]), (id) => id === topic, (id) => { topic = id; picked = ""; paint(); });
			const list = left.createDiv("bm-list");
			paint();
			main.scrollTop = scroll;
		} catch (e) { if (!gone && !quiet) fail(main, e); }
	};
	void load(false);
	const stop = live(el, () => void load(true));
	return () => { gone = true; stop(); el.removeClass("bm-split"); };
};

export const attentionScreen: Screen = (el, host) => {
	let gone = false, days = 365, run = 0;
	const bar = el.createDiv("bm-bar0"), box = el.createDiv("bm-scroll");
	chips(bar, [["90", "90 days"], ["180", "180 days"], ["365", "1 year"]], (id) => Number(id) === days, (id) => { days = Number(id); void load(); });
	const input = bar.createEl("input", { type: "text", placeholder: "Add a Wikipedia article" });
	input.addEventListener("change", () => {
		const t = input.value.trim(); input.value = "";
		if (!t || host.settings.articles.includes(t)) return;
		host.settings.articles = [t, ...host.settings.articles]; void host.saveSettings(); void load();
	});
	async function load() {
		const me = ++run;
		loading(box);
		const res = await Promise.all(host.settings.articles.map(async (a) => ({ a, d: await views(a, days).catch(() => null) })));
		if (gone || me !== run) return;
		box.empty();
		const one = box.createDiv("bm-card"), listBox = box.createDiv("bm-card");
		listBox.createDiv({ cls: "bm-sec", text: "Most above normal first (latest day against this period's median)" });
		const scored = res.map(({ a, d }) => {
			if (!d || d.length < 8) return { a, d: null, x: -1 };
			const med = [...d.map((p) => p.v)].sort((p, q) => p - q)[Math.floor(d.length / 2)] || 1;
			return { a, d, x: d[d.length - 1].v / med };
		}).sort((p, q) => q.x - p.x);
		const open = (a: string, d: { date: string; v: number }[], x: number) => {
			one.empty();
			one.createDiv({ cls: "bm-h", text: a });
			one.createDiv({ cls: "bm-bignum", text: `${x.toFixed(1)}×` });
			one.createDiv({ cls: "bm-dim", text: `its normal readership on ${d[d.length - 1].date} (${d[d.length - 1].v.toLocaleString()} readers)` });
			lines(one, d.map((p) => p.date), [{ name: "Readers", color: "#f2a24b", v: d.map((p) => p.v), fill: true }], (n) => big(n), true);
		};
		for (const { a, d, x } of scored) {
			const r = listBox.createDiv("bm-row");
			r.createSpan({ cls: "bm-grow", text: a });
			if (d) { spark(r, d.map((p) => p.v), 160, 22, "#f2a24b"); r.createSpan({ cls: x > 1.5 ? "bm-hot" : "bm-dim", text: `${x.toFixed(1)}×` }); r.addEventListener("click", () => open(a, d, x)); }
			else r.createSpan({ cls: "bm-dim", text: "no article found" });
			const del = r.createEl("button", { cls: "bm-x", text: "×", attr: { "aria-label": `Remove ${a}` } });
			del.addEventListener("click", (e) => { e.stopPropagation(); host.settings.articles = host.settings.articles.filter((y) => y !== a); void host.saveSettings(); r.remove(); });
		}
		const f = scored.find((y) => y.d);
		if (f?.d) open(f.a, f.d, f.x);
		box.createDiv({ cls: "bm-src", text: "English Wikipedia page views by people (not bots). Source: Wikimedia." });
	}
	void load();
	return () => { gone = true; };
};
