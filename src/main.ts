import { ItemView, Plugin, type WorkspaceLeaf } from "obsidian";
import { clearCache } from "./data";
import { brainScreen } from "./brain";
import { mapScreen } from "./map";
import { marketsScreen } from "./markets";
import { moneyScreen } from "./money";
import { attentionScreen, positioningScreen, predictionsScreen } from "./panels";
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
		top.createEl("button", { cls: "bm-refresh", text: "Refresh" }).addEventListener("click", () => { clearCache(); show(); });
		show();
		this.fit();
	}
}

export default class BrightMarkets extends Plugin implements Host {
	settings: Settings = DEFAULTS;
	async onload() {
		const d = ((await this.loadData()) ?? {}) as Partial<Settings>;
		this.settings = { ...structuredClone(DEFAULTS), ...d, market: { ...DEFAULTS.market, ...d.market }, map: { ...DEFAULTS.map, ...d.map } };
		this.registerView(VIEW, (leaf) => new MarketsView(leaf, this));
		this.addRibbonIcon("line-chart", "Open markets", () => void this.open());
		this.addCommand({ id: "open", name: "Open markets", callback: () => void this.open() });
	}
	async open() {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(VIEW)[0] ?? workspace.getLeaf("tab");
		await leaf.setViewState({ type: VIEW, active: true });
		await workspace.revealLeaf(leaf);
	}
	async saveSettings() { await this.saveData(this.settings); }
}
