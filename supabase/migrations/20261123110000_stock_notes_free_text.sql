/*
  The two bottom cells of a stock card hold any text staff like (often a lot or an EXP, written their own way).
  stock_notes.lot = bottom-left text, right_text = bottom-right text; exp = a date found in either, for the expiring list.
  products.box_size holds JSON {"w","l","h","size"} (free text each), web only.
*/
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS right_text text NOT NULL DEFAULT '';
