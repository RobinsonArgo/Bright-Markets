# Bright Markets

Market data in one Obsidian tab: a live world map, stock charts, positioning, prediction markets, public attention and a personal finance calculator. No account and no API key. Works on desktop and mobile.

In an [Argo-Link](https://github.com/RobinsonArgo/Argo-Link) vault, `/setup` puts the companies you're aiming for and funds for your fields at the front of your watch list (from `raw/Profile/Add-ons.json`, applied once; your later changes stay). In any other vault, the first time it opens it asks which fields you care about (each adds a fund that tracks it) and which companies you follow or want to work at, and looks up their tickers. Run it again with the command **Choose fields and companies to watch**.

## Tabs

| Tab | What it shows |
| --- | --- |
| **Map** | **World**: a live scene with one agent for each source and the places it is reading; click one to open it. **Ships**: 28 chokepoints with 90 days of traffic and the change against the past year, plus live ships in the northern Baltic. **From orbit**: heat seen by satellite in the past 24 hours, by region. **Aircraft**: planes in view, turned to their heading, with 357 jets of 175 companies highlighted when they can be heard (a flight isn't evidence of a deal). **Exchanges**, **Earthquakes**, and **Fires & storms**. Backgrounds: dots, dark, satellite, night lights. |
| **Markets** | Candles, bars, line, area or baseline; one day to all of history; volume, moving averages, Bollinger bands, RSI, log scale; compare up to six symbols in percent. The chart moves live as trades happen, including pre-market and after-hours trading on 1D and 5D. Your own list, plus indexes, ETFs, crypto, currencies, commodities and rates. A heat map of large US companies. |
| **Companies** | The S&P 500 as a 3D brain, one cluster per sector. The biggest companies' newest SEC filings stream in on the left. Search a ticker or name to fly to it: revenue, recent filings with links, and companies in the same industry (← → to hop). |
| **Positioning** | How large futures traders are positioned in 27 contracts, each week, for three years. |
| **Predictions** | What traders think the odds are, by topic, with the day's change. |
| **Attention** | Wikipedia readership of topics you choose, against their normal level. |
| **Money** | Budget, growth, savings goal, loan, and "what if I had invested". |

## Install

Quit Obsidian first; the installer finds your vaults and asks which one.

**Mac, one line in Terminal:**
```
curl -fsSL https://raw.githubusercontent.com/RobinsonArgo/Bright-Markets/main/install.sh | zsh
```

**Windows, one line in PowerShell** (Start menu → type PowerShell → Enter):
```
irm https://raw.githubusercontent.com/RobinsonArgo/Bright-Markets/main/install.ps1 | iex
```

**Or double-click:** download this repo (**Code → Download ZIP**), unzip it, and double-click **Install Bright Markets.command** (Mac) or **Install Bright Markets.cmd** (Windows). It asks which vault, downloads the latest release, turns the plugin on and, if you use BRAT, adds it there so it updates itself. If macOS says it can't verify the file: System Settings → Privacy & Security → **Open Anyway**. If Windows says it protected your PC: **More info → Run anyway**.

With [BRAT](https://github.com/TfTHacker/obsidian42-brat): run **BRAT: Add a beta plugin**, paste `RobinsonArgo/Bright-Markets`, and turn the plugin on. It updates itself from there.

By hand: put `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/RobinsonArgo/Bright-Markets/releases/latest) in `<your vault>/<config folder>/plugins/bright-markets/`, then turn it on.

Open it from the chart icon in the ribbon, or the command **Open markets**.

## Privacy

Your calculator numbers and lists are saved in your vault, in this plugin's own `data.json` (not encrypted), and are never sent anywhere. The plugin asks the services below for public data only while its tab is open. They see your IP address, as any website does, and what you look up: the symbols, Wikipedia articles and map area.

| Data | From |
| --- | --- |
| Prices and symbol search | Yahoo Finance's public feed and live price stream (unofficial, may be delayed or stop working) |
| Ships | IMF PortWatch; live ships from Fintraffic / [digitraffic.fi](https://www.digitraffic.fi/en/marine-traffic/) (CC BY 4.0) |
| Aircraft | The OpenSky Network (anonymous daily limit); jet list built in: candidates from [plane-alert-db](https://github.com/sdr-enthusiasts/plane-alert-db) (ODbL 1.0), owners checked on adsbdb.com |
| Heat from orbit | NASA FIRMS (MODIS) |
| Earthquakes; fires and storms | USGS; NASA EONET |
| Futures positioning | CFTC Commitments of Traders |
| Prediction markets | Polymarket |
| Attention | Wikimedia page views |
| Company revenue and filings | SEC EDGAR (data.sec.gov) |
| S&P 500 list | Built in, from Wikipedia through [datasets/s-and-p-500-companies](https://github.com/datasets/s-and-p-500-companies) (CC BY-SA 4.0) |
| Map images | Esri; NASA GIBS |

## Good to know

Live ship positions cover the northern Baltic only: worldwide ones need a paid feed or a key, so elsewhere Ships shows chokepoint counts.

Numbers come straight from these services and can be late or wrong. This is for learning. It isn't financial advice, and it can't place trades.

The layout is inspired by Andra Markets' videos, and the Companies tab by a buildwithbrock video; no code or data from them is used.

## Build

`npm install`, `npm test`, `npm run lint`, `npm run build`. To release, bump `manifest.json`, `package.json` and `versions.json` together, then push a tag with the same number.

MIT. Uses [Leaflet](https://leafletjs.com) (BSD-2-Clause) and [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0). Land outlines: Natural Earth (public domain).
