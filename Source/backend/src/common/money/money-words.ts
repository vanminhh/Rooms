const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const GROUPS = ['', 'nghìn', 'triệu', 'tỷ'];

function group(n: number, full: boolean): string[] {
  const [h, t, u] = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
  const words: string[] = [];
  if (full || h > 0) words.push(DIGITS[h], 'trăm');
  if (t === 0 && u > 0 && (full || h > 0)) words.push('linh'); // owner 01/12/2026: "linh", not "lẻ"
  else if (t === 1) words.push('mười');
  else if (t > 1) words.push(DIGITS[t], 'mươi');
  if (u === 1 && t > 1) words.push('mốt');
  else if (u === 5 && t > 0) words.push('lăm');
  else if (u > 0) words.push(DIGITS[u]);
  return words;
}

// CON-22: integer đồng → Vietnamese words for the printed contract, e.g. 2_500_000 → "Hai triệu năm trăm nghìn đồng".
export function moneyInWords(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount >= 1e12) throw new RangeError('moneyInWords: amount out of range');
  const words: string[] = [];
  if (amount === 0) words.push('không');
  for (let i = GROUPS.length - 1; i >= 0; i--) {
    const n = Math.floor(amount / 1000 ** i) % 1000;
    if (n === 0) continue;
    words.push(...group(n, words.length > 0));
    if (GROUPS[i]) words.push(GROUPS[i]);
  }
  const text = [...words, 'đồng'].join(' ');
  return text[0].toUpperCase() + text.slice(1);
}
