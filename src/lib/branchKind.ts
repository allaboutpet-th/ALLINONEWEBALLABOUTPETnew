/** "บัดดี้" is only a stock location (partner), not a shop branch: it is left out of sales, check-in and schedule pickers. */
export const isBuddy = (b: { name: string }) => /บัดดี้|buddy/i.test(b.name);
