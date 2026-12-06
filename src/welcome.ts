import { type App, Modal, Setting } from "obsidian";
import { searchSymbols } from "./data";

/** One fund (or coin) that tracks each field, so the watch list shows how that whole field is doing. */
export const FIELDS: [string, string[]][] = [
	["Tech", ["XLK"]], ["Chips", ["SMH"]], ["Software and AI", ["IGV"]], ["Defense and aerospace", ["ITA"]], ["Space", ["UFO"]],
	["Health care", ["XLV"]], ["Biotech", ["XBI"]], ["Energy", ["XLE"]], ["Clean energy", ["ICLN"]], ["Finance and banking", ["XLF"]],
	["Real estate", ["VNQ"]], ["Consumer and retail", ["XLY"]], ["Industrials", ["XLI"]], ["Cars and EVs", ["DRIV"]],
	["Media and communications", ["XLC"]], ["Gold", ["GLD"]], ["Crypto", ["BTC-USD", "ETH-USD"]],
];

/** A company name to its stock symbol (first listed stock the search finds); null when it isn't public or can't be found. */
export async function tickerFor(name: string, search = searchSymbols): Promise<string | null> {
	if (/^[A-Z.-]{1,6}$/.test(name.trim())) return name.trim();
	try {
		const quotes = await search(name);
		return (quotes.find((x) => /equity/i.test(x.typeDisp ?? "")) ?? null)?.symbol ?? null;
	} catch { return null; }
}

/** First time Markets opens without Argo-Link setup: the fields and companies the student cares about go first in the watch list. */
export class WelcomeModal extends Modal {
	private fields = new Set<string>();
	private companies = "";
	constructor(app: App, private done: (symbols: string[], missed: string[]) => Promise<void>) { super(app); }
	onOpen() {
		const { contentEl } = this;
		this.setTitle("Make Bright Markets yours");
		contentEl.createEl("p", { text: "Pick the fields you care about (each adds a fund that tracks it), and name companies you follow or want to work at. They go to the front of your watch list; change it any time." });
		const chips = contentEl.createDiv({ cls: "bm-welcome-fields" });
		for (const [name] of FIELDS) {
			const b = chips.createEl("button", { text: name });
			b.addEventListener("click", () => { if (this.fields.delete(name)) b.removeClass("mod-cta"); else { this.fields.add(name); b.addClass("mod-cta"); } });
		}
		new Setting(contentEl).setName("Companies").setDesc("Names or tickers, separated by commas, e.g. Lockheed Martin, Nvidia, Nike.")
			.addTextArea((t) => t.onChange((v) => { this.companies = v; }));
		new Setting(contentEl)
			.addButton((b) => b.setButtonText("Skip").onClick(() => { void this.done([], []); this.close(); }))
			.addButton((b) => b.setButtonText("Save").setCta().onClick(async () => {
				b.setDisabled(true).setButtonText("Looking up…");
				const funds = FIELDS.filter(([n]) => this.fields.has(n)).flatMap(([, s]) => s);
				const names = this.companies.split(",").map((x) => x.trim()).filter(Boolean);
				const found = await Promise.all(names.map((n) => tickerFor(n)));
				await this.done([...found.filter((x): x is string => !!x), ...funds], names.filter((_, i) => !found[i]));
				this.close();
			}));
	}
	onClose() { this.contentEl.empty(); }
}
