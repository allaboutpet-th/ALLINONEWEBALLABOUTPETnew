// Self-check for the pick-list parser: node --experimental-strip-types scripts/check-picklist.ts
import assert from 'node:assert/strict';
import { parsePicklist } from '../src/lib/picklist.ts';

// Shopee: "<parent> <name> <sku> <qty> <order>", continuation lines carry more orders
const shopee = parsePicklist(`1   31825509153   Royal canin Renal   3182550915359   1   2610313SYXSKJW
3   90035790158   (12 ซอง) Royal Canin   9003579015872   7   2610313YE5YV5J
                                                          26103145453DBQ
                                                          package 1`);
assert.deepEqual(shopee.map((i) => [i.sku, i.qty, i.orders.length]), [['3182550915359', 1, 1], ['9003579015872', 7, 2]]);

// TikTok / Lazada: "<sku> <name with 40 L.> <order> <qty>" — the 40 must not be read as qty
const tiktok = parsePicklist('4002973213094   Cat\'s Best Original ทรายไม้สน 40   1126366210200818   1');
assert.equal(tiktok[0].qty, 1);

console.log('picklist ok');
