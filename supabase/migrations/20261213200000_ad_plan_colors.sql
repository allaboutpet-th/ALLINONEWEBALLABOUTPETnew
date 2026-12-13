-- แพลนยิงแอด: per-day colour + the "ลงเฟสบุ๊ค" status (was typed as a note line when imported). Safe to run once after 20261213190000_ad_plan.sql.
ALTER TABLE ad_plan_days ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '';
ALTER TABLE ad_plan_days DROP CONSTRAINT IF EXISTS ad_plan_days_status_check;
ALTER TABLE ad_plan_days ADD CONSTRAINT ad_plan_days_status_check CHECK (status IN ('', 'fb', 'wait', 'done'));
UPDATE ad_plan_days SET
  status = CASE WHEN status = '' THEN 'fb' ELSE status END,
  note = btrim(regexp_replace(note, '(^|\n)ลงเฟสบุ๊ค(?=\n|$)', '', 'g'), E'\n')
WHERE note ~ '(^|\n)ลงเฟสบุ๊ค(\n|$)';
