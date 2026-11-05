/*
# Profiles: schedule nickname, attendance tracking flag, and a guard on pay fields

## New columns
- `nickname`         the name used in the work-schedule Google Sheet ("กอย", "พี่เอ").
                     Links a person to their row. Staff may set it once for themselves; after that only managers change it.
- `track_attendance` false for shop/test accounts so they never show as absent or count in attendance stats.

## Guard (trigger)
RLS lets everyone update their own profile row, and the column grant covers every column.
That let any employee raise their own pay. Now only people with full access to
user_management or salary may change pay, employment, status and attendance fields.
Server-side calls without a user (service role, edge functions) are not affected.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS nickname text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS track_attendance boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION guard_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR get_module_access('user_management') = 'full'
     OR get_module_access('salary') = 'full' THEN
    RETURN NEW;
  END IF;

  IF NEW.salary_pay_type   IS DISTINCT FROM OLD.salary_pay_type
  OR NEW.salary_ot_type    IS DISTINCT FROM OLD.salary_ot_type
  OR NEW.salary_ot_value   IS DISTINCT FROM OLD.salary_ot_value
  OR NEW.base_salary_rate  IS DISTINCT FROM OLD.base_salary_rate
  OR NEW.employment_type   IS DISTINCT FROM OLD.employment_type
  OR NEW.status            IS DISTINCT FROM OLD.status
  OR NEW.track_attendance  IS DISTINCT FROM OLD.track_attendance THEN
    RAISE EXCEPTION 'เงินเดือน OT และสถานะ แก้ได้เฉพาะผู้ดูแลระดับสูง' USING ERRCODE = '42501';
  END IF;

  -- Nickname: a person may claim it once for themselves.
  IF NEW.nickname IS DISTINCT FROM OLD.nickname AND (OLD.nickname IS NOT NULL OR NEW.id <> auth.uid()) THEN
    RAISE EXCEPTION 'ชื่อในตารางงานตั้งแล้ว ให้หัวหน้าเป็นคนแก้' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard_privileged ON profiles;
CREATE TRIGGER profiles_guard_privileged
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION guard_profile_privileged_columns();
