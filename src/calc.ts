// The calculators' math. No Obsidian imports, so it can be tested on its own.
const DAY = 86400000;
const day = (s: string) => Date.parse(s + "T00:00:00Z");

export interface Budget { balance: number; bills: number; cushion: number; start: string; end: string; slowFrom: string; slowTo: string; slowRate: number }

/** Spread what's spendable over the days from start up to (not including) end. Days in the slow period count for less. */
export function budget(b: Budget) {
	const spendable = b.balance - b.bills - b.cushion;
	const s = day(b.start), e = day(b.end);
	const days = Math.max(0, Math.round((e - s) / DAY));
	const sf = day(b.slowFrom), st = day(b.slowTo) + DAY;
	const slow = b.slowFrom && b.slowTo ? Math.max(0, Math.round((Math.min(e, st) - Math.max(s, sf)) / DAY)) : 0;
	const weight = days - slow + slow * b.slowRate;
	const perDay = weight > 0 ? spendable / weight : 0;
	const line: { t: string; v: number }[] = [];
	let left = b.balance - b.bills;
	for (let i = 0; i <= days; i++) {
		const t = s + i * DAY;
		line.push({ t: new Date(t).toISOString().slice(0, 10), v: left });
		left -= perDay * (t >= sf && t < st ? b.slowRate : 1);
	}
	return { spendable, days, slow, perDay, perWeek: perDay * 7, slowWeek: perDay * 7 * b.slowRate, line };
}

/** Balance at the end of each year, adding money monthly at a yearly rate (percent). */
export function growth(start: number, monthly: number, rate: number, years: number) {
	const r = rate / 1200;
	const out = [{ year: 0, balance: start, paidIn: start }];
	let bal = start;
	for (let m = 1; m <= Math.round(years * 12); m++) {
		bal = bal * (1 + r) + monthly;
		if (m % 12 === 0) out.push({ year: m / 12, balance: bal, paidIn: start + monthly * m });
	}
	return out;
}

/** Months until a goal is met, or null if it never is (100 years). */
export function monthsToGoal(target: number, have: number, monthly: number, rate: number) {
	const r = rate / 1200;
	let bal = have;
	for (let m = 0; m <= 1200; m++) {
		if (bal >= target) return m;
		bal = bal * (1 + r) + monthly;
	}
	return null;
}

/** Monthly saving needed to reach a goal in a number of months. */
export function saveForGoal(target: number, have: number, months: number, rate: number) {
	const r = rate / 1200, g = Math.pow(1 + r, months);
	const gap = target - have * g;
	if (gap <= 0) return 0;
	return r === 0 ? gap / months : (gap * r) / (g - 1);
}

export function loan(principal: number, rate: number, months: number, extra = 0) {
	const r = rate / 1200;
	const payment = r === 0 ? principal / months : (principal * r) / (1 - Math.pow(1 + r, -months));
	let bal = principal, interest = 0, n = 0;
	while (bal > 0.005 && n < 1200) {
		const i = bal * r;
		interest += i;
		bal = Math.max(0, bal + i - payment - extra);
		n++;
	}
	return { payment, months: n, interest };
}

/** What a lump sum plus a fixed amount each month would be worth, using a list of monthly prices. */
export function whatIf(prices: number[], lump: number, monthly: number) {
	let shares = 0, paidIn = 0;
	const line: { value: number; paidIn: number }[] = [];
	prices.forEach((p, i) => {
		const add = i === 0 ? lump : i === prices.length - 1 ? 0 : monthly;
		shares += add / p;
		paidIn += add;
		line.push({ value: shares * p, paidIn });
	});
	return line;
}

// Indicators: null until there are enough points.
export function sma(v: number[], n: number): (number | null)[] {
	let sum = 0;
	return v.map((x, i) => { sum += x - (i >= n ? v[i - n] : 0); return i >= n - 1 ? sum / n : null; });
}
export function ema(v: number[], n: number): (number | null)[] {
	const k = 2 / (n + 1);
	let e = 0;
	return v.map((x, i) => {
		if (i < n) { e += x / n; return i === n - 1 ? e : null; }
		return (e = x * k + e * (1 - k));
	});
}
export function bollinger(v: number[], n = 20, w = 2) {
	const mid = sma(v, n);
	return mid.map((m, i) => {
		if (m === null) return null;
		const sd = Math.sqrt(v.slice(i - n + 1, i + 1).reduce((a, x) => a + (x - m) ** 2, 0) / n);
		return { up: m + w * sd, low: m - w * sd };
	});
}
export function rsi(v: number[], n = 14): (number | null)[] {
	let up = 0, down = 0;
	return v.map((x, i) => {
		if (i === 0) return null;
		const d = x - v[i - 1], g = Math.max(d, 0), l = Math.max(-d, 0);
		if (i <= n) { up += g / n; down += l / n; if (i < n) return null; }
		else { up = (up * (n - 1) + g) / n; down = (down * (n - 1) + l) / n; }
		return down === 0 ? (up === 0 ? 50 : 100) : 100 - 100 / (1 + up / down);
	});
}
