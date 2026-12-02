// Main index, city, hours in local time (weekdays; holidays and lunch breaks not included)
export const EXCHANGES: { name: string; city: string; sym: string; lat: number; lon: number; tz: string; open: string; close: string }[] = [
	{ name: "S&P 500", city: "New York", sym: "^GSPC", lat: 40.707, lon: -74.011, tz: "America/New_York", open: "09:30", close: "16:00" },
	{ name: "TSX", city: "Toronto", sym: "^GSPTSE", lat: 43.649, lon: -79.382, tz: "America/Toronto", open: "09:30", close: "16:00" },
	{ name: "Bovespa", city: "São Paulo", sym: "^BVSP", lat: -23.546, lon: -46.634, tz: "America/Sao_Paulo", open: "10:00", close: "17:00" },
	{ name: "FTSE 100", city: "London", sym: "^FTSE", lat: 51.515, lon: -0.099, tz: "Europe/London", open: "08:00", close: "16:30" },
	{ name: "CAC 40", city: "Paris", sym: "^FCHI", lat: 48.869, lon: 2.341, tz: "Europe/Paris", open: "09:00", close: "17:30" },
	{ name: "DAX", city: "Frankfurt", sym: "^GDAXI", lat: 50.115, lon: 8.678, tz: "Europe/Berlin", open: "09:00", close: "17:30" },
	{ name: "SMI", city: "Zurich", sym: "^SSMI", lat: 47.371, lon: 8.537, tz: "Europe/Zurich", open: "09:00", close: "17:30" },
	{ name: "Nifty 50", city: "Mumbai", sym: "^NSEI", lat: 19.06, lon: 72.86, tz: "Asia/Kolkata", open: "09:15", close: "15:30" },
	{ name: "Shanghai", city: "Shanghai", sym: "000001.SS", lat: 31.234, lon: 121.507, tz: "Asia/Shanghai", open: "09:30", close: "15:00" },
	{ name: "Hang Seng", city: "Hong Kong", sym: "^HSI", lat: 22.284, lon: 114.158, tz: "Asia/Hong_Kong", open: "09:30", close: "16:00" },
	{ name: "Nikkei 225", city: "Tokyo", sym: "^N225", lat: 35.683, lon: 139.778, tz: "Asia/Tokyo", open: "09:00", close: "15:30" },
	{ name: "KOSPI", city: "Seoul", sym: "^KS11", lat: 37.523, lon: 126.927, tz: "Asia/Seoul", open: "09:00", close: "15:30" },
	{ name: "ASX 200", city: "Sydney", sym: "^AXJO", lat: -33.864, lon: 151.208, tz: "Australia/Sydney", open: "10:00", close: "16:00" },
];
export function isOpen(x: (typeof EXCHANGES)[number]) {
	const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: x.tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((a) => [a.type, a.value]));
	const t = `${p.hour}:${p.minute}`;
	return !["Sat", "Sun"].includes(p.weekday) && t >= x.open && t < x.close;
}
