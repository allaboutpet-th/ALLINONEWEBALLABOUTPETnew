/** The name without its size, so "Canine z/d Small Bite 1.5kg" and "… 7lb" come out the same. */
export const baseName = (name: string) => name
  .replace(/\([^)]*\)/g, ' ')
  .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|kgs|g|gm|ml|l|lb|lbs|oz|pcs|pc)\b/gi, ' ')
  .replace(/\d+(?:[.,]\d+)?\s*(?:กก\.?|กิโล|กรัม|มล\.?|ลิตร|ซอง|ชิ้น|ปอนด์)/g, ' ')
  .replace(/\b\d+(?:[.,]\d+)?\s*x\s*\d+\b/gi, ' ')
  .replace(/[-–_/,.]+/g, ' ').replace(/\s+/g, ' ').trim();

const UNITS: [RegExp, number][] = [
  [/(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|กก\.?|กิโล)/i, 1000],
  [/(\d+(?:[.,]\d+)?)\s*(?:lbs?|ปอนด์)/i, 453.6],
  [/(\d+(?:[.,]\d+)?)\s*(?:oz)/i, 28.35],
  [/(\d+(?:[.,]\d+)?)\s*(?:ml|มล\.?)/i, 1],
  [/(\d+(?:[.,]\d+)?)\s*(?:l|ลิตร)\b/i, 1000],
  [/(\d+(?:[.,]\d+)?)\s*(?:g|gm|กรัม)\b/i, 1],
];
/** Size in grams / millilitres found in a name (e.g. "7kg" → 7000, "150ml" → 150); 0 when none, so those sort first. */
export const sizeOf = (name: string): number => {
  for (const [re, mul] of UNITS) { const m = name.match(re); if (m) return parseFloat(m[1].replace(',', '.')) * mul; }
  return 0;
};
