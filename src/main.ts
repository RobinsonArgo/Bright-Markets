import { ItemView, Notice, Plugin, type WorkspaceLeaf } from "obsidian";
import { brainScreen } from "./brain";
import { mapScreen } from "./map";
import { marketsScreen } from "./markets";
import { moneyScreen } from "./money";
import { attentionScreen, positioningScreen, predictionsScreen } from "./panels";
import { STARTER, mergeList, newStarter } from "./starter";
import { WelcomeModal } from "./welcome";
import { chips, type Host, type Screen, type Settings } from "./ui";

const VIEW = "bright-markets";
const DEFAULTS: Settings = {
	tab: "map",
	watch: ["SPY", "VTI", "QQQ", "AAPL", "NVDA", "BTC-USD"],
	market: { symbol: "SPY", range: "6M", kind: "candles", ind: ["volume"], compare: "", group: "My list", view: "chart" },
	map: { base: "satellite", layer: "world" },
	articles: ["Nvidia", "Federal Reserve", "Recession", "Inflation", "Bitcoin", "Artificial intelligence", "Tariff", "Strait of Hormuz", "Petroleum", "Gold"],
	money: {},
	moneyTab: "budget",
};
const TABS: Record<string, [string, Screen]> = {
	map: ["Map", mapScreen], markets: ["Markets", marketsScreen], companies: ["Companies", brainScreen], positioning: ["Positioning", positioningScreen],
	predictions: ["Predictions", predictionsScreen], attention: ["Attention", attentionScreen], money: ["Money", moneyScreen],
};

class MarketsView extends ItemView {
	private off: (() => void) | void = undefined;
	constructor(leaf: WorkspaceLeaf, private host: BrightMarkets) { super(leaf); }
	getViewType() { return VIEW; }
	getDisplayText() { return "Bright Markets"; }
	getIcon() { return "line-chart"; }
	async onOpen() {
		this.contentEl.addClass("bm-root");
		this.draw();
		this.registerEvent(this.app.workspace.on("bright-markets:redraw" as "layout-change", () => this.draw()));
	}
	async onClose() { this.off?.(); }
	onResize() { this.fit(); }
	/** Keep clear of bars that Obsidian or other plugins float over the bottom of the view. */
	private fit() {
		window.setTimeout(() => {
			const el = this.contentEl, r = el.getBoundingClientRect();
			if (r.height < 300) return; // the tab is hidden
			let gap = 0;
			for (const at of [0.25, 0.5, 0.75, 0.95]) for (let up = 5; up < 140; up += 10) {
				const hit = el.ownerDocument.elementFromPoint(r.left + r.width * at, r.bottom - up);
				if (!hit || hit.closest(".modal-container, .menu, .notice-container")) continue;
				if (!el.contains(hit)) gap = Math.max(gap, up + 8);
			}
			el.style.setProperty("--bm-gap", `${gap}px`);
		}, 600);
	}
	draw() {
		this.off?.();
		this.off = undefined; // so show() doesn't run the same cleanup twice
		const el = this.contentEl;
		el.empty();
		const s = this.host.settings;
		const top = el.createDiv("bm-top");
		top.createSpan({ cls: "bm-brand", text: "BRIGHT MARKETS" });
		const body = el.createDiv("bm-body");
		const show = () => { this.off?.(); body.empty(); body.className = "bm-body"; this.off = (TABS[s.tab] ?? TABS.map)[1](body, this.host); };
		chips(top, Object.entries(TABS).map(([k, t]) => [k, t[0]]), (id) => id === s.tab, (id) => { s.tab = id; void this.host.saveSettings(); show(); });
		show();
		this.fit();
	}
}

export default class BrightMarkets extends Plugin implements Host {
	settings: Settings = DEFAULTS;
	async onload() {
		const d = ((await this.loadData()) ?? {}) as Partial<Settings>;
		this.settings = { ...structuredClone(DEFAULTS), ...d, market: { ...DEFAULTS.market, ...d.market }, map: { ...DEFAULTS.map, ...d.map } };
		await this.applyStarter();
		const fromSetup = (f: { path: string }) => { if (f.path === STARTER) void this.applyStarter(); };
		this.registerEvent(this.app.vault.on("create", fromSetup));
		this.registerEvent(this.app.vault.on("modify", fromSetup));
		this.registerView(VIEW, (leaf) => new MarketsView(leaf, this));
		this.addRibbonIcon("line-chart", "Open markets", () => void this.open());
		this.addCommand({ id: "open", name: "Open markets", callback: () => void this.open() });
		this.addCommand({ id: "welcome", name: "Choose fields and companies to watch", callback: () => void this.welcome(true) });
	}
	async open() {
		await this.welcome();
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(VIEW)[0] ?? workspace.getLeaf("tab");
		await leaf.setViewState({ type: VIEW, active: true });
		await workspace.revealLeaf(leaf);
	}
	async saveSettings() { await this.saveData(this.settings); }

	/** The first time Markets opens without Argo-Link setup: ask which fields and companies to watch. */
	async welcome(force = false) {
		if (!force && (this.settings.starterMade || this.settings.welcomed)) return;
		this.settings.welcomed = true;
		await this.saveSettings();
		await new Promise<void>((resolve) => {
			const m = new WelcomeModal(this.app, async (symbols, missed) => {
				if (symbols.length) this.settings.watch = mergeList(symbols.map((x) => x.toUpperCase()), this.settings.watch);
				await this.saveSettings();
				if (symbols.length) new Notice(`Bright Markets: ${symbols.length} added to your watch list.` + (missed.length ? ` Not on the stock market (or not found): ${missed.join(", ")}.` : ""));
			});
			m.onClose = () => { m.contentEl.empty(); resolve(); };
			m.open();
		});
	}

	/** Watch list from Argo-Link setup (raw/Profile/Add-ons.json): the student's companies and fields first, then the defaults. */
	async applyStarter() {
		const st = await newStarter<{ watch?: string[] }>(this.app, "markets", this.settings.starterMade);
		if (!st?.data.watch?.length) return;
		this.settings.watch = mergeList(st.data.watch.map((w) => w.toUpperCase()), this.settings.watch);
		this.settings.starterMade = st.made;
		await this.saveSettings();
		new Notice("Bright Markets: watch list set from your Argo-Link setup.");
	}
}
