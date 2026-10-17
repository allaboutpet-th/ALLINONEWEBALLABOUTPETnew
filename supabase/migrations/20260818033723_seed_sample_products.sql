-- Seed sample products covering both structures:
-- 1. Parent with sub-rows (variants) — "Toro" with 2 variants
-- 2. Plain products (no sub-rows) — 3 standalone products

-- Branch: กม.9 = bef08f72-405c-4dc5-be07-aa159875b18e
-- Platform margins: storefront 40%, tiktok 25%+5%, shopee 20%+6%, lazada 20%+5%, line 30%

-- ===== Structure 1: Parent WITH sub-rows =====
-- Parent product "Toro" (no SKU, no price — just a category header)
INSERT INTO products (id, name, brand, category, product_type, status, branch_id, base_unit, min_stock_alert)
VALUES (
  'a1000000-0000-0000-0000-000000000001',
  'Toro',
  'Toro',
  'อาหารแมว',
  'parent',
  'active',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'ถุง',
  5
);

-- Variant 1: โตโร่ รสทูน่า
INSERT INTO product_variants (id, product_id, name, sku, price, cost_price, unit, unit_multiplier, is_active)
VALUES (
  'a2000000-0000-0000-0000-000000000001',
  'a1000000-0000-0000-0000-000000000001',
  'โตโร่ รสทูน่า',
  'TORO-TUNA-1KG',
  180,
  120,
  'ถุง',
  1,
  true
);

-- Variant 2: โตโร่ รสแซลมอน
INSERT INTO product_variants (id, product_id, name, sku, price, cost_price, unit, unit_multiplier, is_active)
VALUES (
  'a2000000-0000-0000-0000-000000000002',
  'a1000000-0000-0000-0000-000000000001',
  'โตโร่ รสแซลมอน',
  'TORO-SALMON-1KG',
  190,
  130,
  'ถุง',
  1,
  true
);

-- Lots for variant 1 (old + new)
-- cost=120, storefront=120*1.4=168, tiktok=120*1.25=150, shopee=120*1.2=144, lazada=120*1.2=144, line=120*1.3=156
INSERT INTO lots (product_id, variant_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'a1000000-0000-0000-0000-000000000001',
  'a2000000-0000-0000-0000-000000000001',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-TORO-T-OLD-001',
  'old',
  120,
  168,
  30,
  '2026-12-31',
  168, 150, 144, 144, 156,
  true
);

INSERT INTO lots (product_id, variant_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'a1000000-0000-0000-0000-000000000001',
  'a2000000-0000-0000-0000-000000000001',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-TORO-T-NEW-002',
  'new',
  115,
  161,
  50,
  '2027-06-30',
  161, 144, 138, 138, 150,
  true
);

-- Lot for variant 2 (new only)
-- cost=130, storefront=130*1.4=182, tiktok=130*1.25=163, shopee=130*1.2=156, lazada=130*1.2=156, line=130*1.3=169
INSERT INTO lots (product_id, variant_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'a1000000-0000-0000-0000-000000000001',
  'a2000000-0000-0000-0000-000000000002',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-TORO-S-NEW-001',
  'new',
  130,
  182,
  25,
  '2027-03-31',
  182, 163, 156, 156, 169,
  true
);

-- ===== Structure 2: Plain products (no sub-rows) =====

-- Product 1: น้ำดื่ม สิงห์ 600ml
INSERT INTO products (id, name, brand, category, sku, product_type, status, branch_id, base_unit, min_stock_alert)
VALUES (
  'b1000000-0000-0000-0000-000000000001',
  'น้ำดื่ม สิงห์ 600ml',
  'Singha',
  'เครื่องดื่ม',
  'SINGHA-600ML',
  'plain',
  'active',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'ขวด',
  10
);
-- cost=5, storefront=5*1.4=7, tiktok=5*1.25=6, shopee=5*1.2=6, lazada=5*1.2=6, line=5*1.3=7
INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'b1000000-0000-0000-0000-000000000001',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-SINGHA-OLD-001',
  'old',
  5,
  7,
  100,
  '2027-01-31',
  7, 6, 6, 6, 7,
  true
);
INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'b1000000-0000-0000-0000-000000000001',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-SINGHA-NEW-002',
  'new',
  4,
  6,
  200,
  '2027-08-31',
  6, 5, 5, 5, 5,
  true
);

-- Product 2: นมเย็น Bear Brand 180ml
INSERT INTO products (id, name, brand, category, sku, product_type, status, branch_id, base_unit, min_stock_alert)
VALUES (
  'b1000000-0000-0000-0000-000000000002',
  'นมเย็น Bear Brand 180ml',
  'Bear Brand',
  'นม',
  'BEAR-180ML',
  'plain',
  'active',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'กล่อง',
  8
);
-- cost=10, storefront=10*1.4=14, tiktok=10*1.25=13, shopee=10*1.2=12, lazada=10*1.2=12, line=10*1.3=13
INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'b1000000-0000-0000-0000-000000000002',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-BEAR-NEW-001',
  'new',
  10,
  14,
  40,
  '2026-11-30',
  14, 13, 12, 12, 13,
  true
);

-- Product 3: ขนมปัง ฟาร์มเฮ้าส์
INSERT INTO products (id, name, brand, category, sku, product_type, status, branch_id, base_unit, min_stock_alert)
VALUES (
  'b1000000-0000-0000-0000-000000000003',
  'ขนมปัง ฟาร์มเฮ้าส์',
  'Farmhouse',
  'ขนมปัง',
  'FARM-BREAD-01',
  'plain',
  'active',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'แพ็ค',
  5
);
-- cost=25, storefront=25*1.4=35, tiktok=25*1.25=31, shopee=25*1.2=30, lazada=25*1.2=30, line=25*1.3=33
INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, expiry_date, price_storefront, price_tiktok, price_shopee, price_lazada, price_line, is_active)
VALUES (
  'b1000000-0000-0000-0000-000000000003',
  'bef08f72-405c-4dc5-be07-aa159875b18e',
  'LOT-FARM-OLD-001',
  'old',
  25,
  35,
  15,
  '2026-09-15',
  35, 31, 30, 30, 33,
  true
);
