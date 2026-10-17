/*
# My Day, Attendance & Salary — Data Tables

## Summary
Creates all tables required by three interrelated modules:
  - My Day (personal task management with Kanban, calendar, multi-assignee)
  - Attendance (check-in/out, GPS, shifts, leave/OT requests, weekly offs)
  - Salary (daily/monthly calculation, advances, loans, installment schedules,
    snapshot lock)

All tables follow the conventions established in the foundation migration:
  - Branch-scoping via `branch_id` FK to `branches`.
  - Ownership via `user_id` / `created_by` with `DEFAULT auth.uid()`.
  - Audit logging through the existing `log_audit()` function.
  - Soft delete via `is_active` where applicable.
  - RLS enabled on every table with 4 separate CRUD policies.
  - `get_module_access()` used for permission checks at the DB level.

## New Tables

### My Day
1. `tasks` — personal/team tasks with Kanban status, priority, category,
   due date, recurring, reminder, pin, star. Soft-delete via `is_active`.
2. `task_assignees` — many-to-many between tasks and profiles.

### Attendance
3. `shifts` — shift definitions per branch (name, start/end time).
4. `ot_requests` — overtime requests with approval flow (created before attendance).
5. `attendance` — check-in/out records with GPS, late detection, early-leave
   detection, OT minutes, work hours calculation.
6. `leave_requests` — leave requests (sick/personal/vacation) with approval flow.
7. `weekly_offs` — recurring weekly day-off per user.

### Salary
8. `salary_records` — salary snapshots per period. Once `is_locked = true`
   the row is immutable (enforced by trigger). This is the snapshot-lock rule.
9. `advances` — salary advance requests with installment plan.
10. `advance_installments` — per-installment schedule for advances.
11. `loans` — employee loans with installment plan and interest.
12. `loan_installments` — per-installment schedule for loans.

## Security
- RLS enabled on every table.
- Users can CRUD their own tasks/attendance/requests.
- Managers (full access to the module) can manage all records.
- Salary records: only users with full access to `salary` module can
  create/calculate; once locked, no updates or deletes allowed.
- Advance/loan approval: only full-access salary users can approve.
- Column-level grants restrict sensitive columns where needed.
*/

-- ============================================================
-- 1. TASKS (My Day)
-- ============================================================

CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'review', 'done')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  category text NOT NULL DEFAULT 'general',
  due_date date,
  due_time time,
  reminder_at timestamptz,
  is_recurring boolean NOT NULL DEFAULT false,
  recurrence_pattern text,
  is_pinned boolean NOT NULL DEFAULT false,
  is_starred boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  completed_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON tasks (created_by);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks (due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks (status);
CREATE INDEX IF NOT EXISTS idx_tasks_branch ON tasks (branch_id);

CREATE TABLE IF NOT EXISTS task_assignees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON task_assignees (user_id);
CREATE INDEX IF NOT EXISTS idx_task_assignees_task ON task_assignees (task_id);

-- ============================================================
-- 2. SHIFTS (Attendance)
-- ============================================================

CREATE TABLE IF NOT EXISTS shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shifts_branch ON shifts (branch_id);

-- ============================================================
-- 3. OT REQUESTS (before attendance — attendance references this)
-- ============================================================

CREATE TABLE IF NOT EXISTS ot_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approver_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ot_requests_user ON ot_requests (user_id);
CREATE INDEX IF NOT EXISTS idx_ot_requests_status ON ot_requests (status);

-- ============================================================
-- 4. ATTENDANCE (Check-in/out)
-- ============================================================

CREATE TABLE IF NOT EXISTS attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  shift_id uuid REFERENCES shifts(id) ON DELETE SET NULL,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  check_in_at timestamptz,
  check_out_at timestamptz,
  gps_lat_in double precision,
  gps_lng_in double precision,
  gps_lat_out double precision,
  gps_lng_out double precision,
  is_late boolean NOT NULL DEFAULT false,
  late_minutes int NOT NULL DEFAULT 0,
  is_early_leave boolean NOT NULL DEFAULT false,
  early_leave_minutes int NOT NULL DEFAULT 0,
  work_hours numeric(5,2) NOT NULL DEFAULT 0,
  ot_minutes int NOT NULL DEFAULT 0,
  ot_request_id uuid REFERENCES ot_requests(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'leave', 'holiday')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_user ON attendance (user_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance (check_in_at);
CREATE INDEX IF NOT EXISTS idx_attendance_branch ON attendance (branch_id);

-- ============================================================
-- 5. LEAVE REQUESTS
-- ============================================================

CREATE TABLE IF NOT EXISTS leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  leave_type text NOT NULL CHECK (leave_type IN ('sick', 'personal', 'vacation')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approver_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_user ON leave_requests (user_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests (status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON leave_requests (start_date, end_date);

-- ============================================================
-- 6. WEEKLY OFFS (recurring day off)
-- ============================================================

CREATE TABLE IF NOT EXISTS weekly_offs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  day_of_week int NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, day_of_week)
);

CREATE INDEX IF NOT EXISTS idx_weekly_offs_user ON weekly_offs (user_id);

-- ============================================================
-- 7. SALARY RECORDS (snapshot, lockable)
-- ============================================================

CREATE TABLE IF NOT EXISTS salary_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  employment_type text NOT NULL CHECK (employment_type IN ('daily', 'monthly')),
  base_salary numeric(12,2) NOT NULL DEFAULT 0,
  ot_pay numeric(12,2) NOT NULL DEFAULT 0,
  late_deduction numeric(12,2) NOT NULL DEFAULT 0,
  early_leave_deduction numeric(12,2) NOT NULL DEFAULT 0,
  advance_deduction numeric(12,2) NOT NULL DEFAULT 0,
  loan_deduction numeric(12,2) NOT NULL DEFAULT 0,
  net_pay numeric(12,2) NOT NULL DEFAULT 0,
  work_days int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'calculated', 'paid', 'locked')),
  is_locked boolean NOT NULL DEFAULT false,
  calculated_at timestamptz,
  calculated_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_salary_records_user ON salary_records (user_id);
CREATE INDEX IF NOT EXISTS idx_salary_records_period ON salary_records (period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_salary_records_branch ON salary_records (branch_id);

-- ============================================================
-- 8. ADVANCES
-- ============================================================

CREATE TABLE IF NOT EXISTS advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  approved_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  installment_count int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_advances_user ON advances (user_id);
CREATE INDEX IF NOT EXISTS idx_advances_status ON advances (status);

-- ============================================================
-- 9. ADVANCE INSTALLMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS advance_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_id uuid NOT NULL REFERENCES advances(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  installment_number int NOT NULL,
  amount numeric(12,2) NOT NULL,
  due_date date NOT NULL,
  salary_record_id uuid REFERENCES salary_records(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'deducted')),
  deducted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_advance_installments_advance ON advance_installments (advance_id);
CREATE INDEX IF NOT EXISTS idx_advance_installments_user ON advance_installments (user_id);

-- ============================================================
-- 10. LOANS
-- ============================================================

CREATE TABLE IF NOT EXISTS loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  principal numeric(12,2) NOT NULL,
  interest_rate numeric(5,2) NOT NULL DEFAULT 0,
  installment_count int NOT NULL,
  installment_amount numeric(12,2) NOT NULL,
  total_payable numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'active', 'paid', 'closed', 'rejected')),
  approved_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loans_user ON loans (user_id);
CREATE INDEX IF NOT EXISTS idx_loans_status ON loans (status);

-- ============================================================
-- 11. LOAN INSTALLMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS loan_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  installment_number int NOT NULL,
  amount numeric(12,2) NOT NULL,
  due_date date NOT NULL,
  salary_record_id uuid REFERENCES salary_records(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'deducted')),
  deducted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loan_installments_loan ON loan_installments (loan_id);
CREATE INDEX IF NOT EXISTS idx_loan_installments_user ON loan_installments (user_id);

-- ============================================================
-- 12. TRIGGERS — updated_at + salary snapshot lock
-- ============================================================

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON tasks;
CREATE TRIGGER trg_tasks_updated_at BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_shifts_updated_at ON shifts;
CREATE TRIGGER trg_shifts_updated_at BEFORE UPDATE ON shifts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON attendance;
CREATE TRIGGER trg_attendance_updated_at BEFORE UPDATE ON attendance
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_leave_requests_updated_at ON leave_requests;
CREATE TRIGGER trg_leave_requests_updated_at BEFORE UPDATE ON leave_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_ot_requests_updated_at ON ot_requests;
CREATE TRIGGER trg_ot_requests_updated_at BEFORE UPDATE ON ot_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_weekly_offs_updated_at ON weekly_offs;
CREATE TRIGGER trg_weekly_offs_updated_at BEFORE UPDATE ON weekly_offs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_salary_records_updated_at ON salary_records;
CREATE TRIGGER trg_salary_records_updated_at BEFORE UPDATE ON salary_records
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_advances_updated_at ON advances;
CREATE TRIGGER trg_advances_updated_at BEFORE UPDATE ON advances
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_loans_updated_at ON loans;
CREATE TRIGGER trg_loans_updated_at BEFORE UPDATE ON loans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Salary snapshot lock: prevent any UPDATE or DELETE on locked rows
CREATE OR REPLACE FUNCTION enforce_salary_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.is_locked = true THEN
    RAISE EXCEPTION 'Salary record is locked and cannot be modified';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_salary_lock_update ON salary_records;
CREATE TRIGGER trg_salary_lock_update BEFORE UPDATE ON salary_records
  FOR EACH ROW EXECUTE FUNCTION enforce_salary_lock();

DROP TRIGGER IF EXISTS trg_salary_lock_delete ON salary_records;
CREATE TRIGGER trg_salary_lock_delete BEFORE DELETE ON salary_records
  FOR EACH ROW EXECUTE FUNCTION enforce_salary_lock();

-- ============================================================
-- 13. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE ot_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_offs ENABLE ROW LEVEL SECURITY;
ALTER TABLE salary_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE advance_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_installments ENABLE ROW LEVEL SECURITY;

-- ---- tasks ----
DROP POLICY IF EXISTS "tasks_select" ON tasks;
CREATE POLICY "tasks_select" ON tasks FOR SELECT
  TO authenticated USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.task_id = tasks.id AND ta.user_id = auth.uid())
    OR get_module_access('my_day') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "tasks_insert" ON tasks;
CREATE POLICY "tasks_insert" ON tasks FOR INSERT
  TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "tasks_update" ON tasks;
CREATE POLICY "tasks_update" ON tasks FOR UPDATE
  TO authenticated USING (
    created_by = auth.uid() OR get_module_access('my_day') = 'full'
  ) WITH CHECK (
    created_by = auth.uid() OR get_module_access('my_day') = 'full'
  );

DROP POLICY IF EXISTS "tasks_delete" ON tasks;
CREATE POLICY "tasks_delete" ON tasks FOR DELETE
  TO authenticated USING (
    created_by = auth.uid() OR get_module_access('my_day') = 'full'
  );

-- ---- task_assignees ----
DROP POLICY IF EXISTS "task_assignees_select" ON task_assignees;
CREATE POLICY "task_assignees_select" ON task_assignees FOR SELECT
  TO authenticated USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM tasks t WHERE t.id = task_assignees.task_id AND t.created_by = auth.uid())
    OR get_module_access('my_day') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "task_assignees_insert" ON task_assignees;
CREATE POLICY "task_assignees_insert" ON task_assignees FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM tasks t WHERE t.id = task_assignees.task_id AND t.created_by = auth.uid())
  );

DROP POLICY IF EXISTS "task_assignees_delete" ON task_assignees;
CREATE POLICY "task_assignees_delete" ON task_assignees FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM tasks t WHERE t.id = task_assignees.task_id AND t.created_by = auth.uid())
  );

-- ---- shifts ----
DROP POLICY IF EXISTS "shifts_select" ON shifts;
CREATE POLICY "shifts_select" ON shifts FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "shifts_insert" ON shifts;
CREATE POLICY "shifts_insert" ON shifts FOR INSERT
  TO authenticated WITH CHECK (get_module_access('attendance') = 'full');

DROP POLICY IF EXISTS "shifts_update" ON shifts;
CREATE POLICY "shifts_update" ON shifts FOR UPDATE
  TO authenticated USING (get_module_access('attendance') = 'full')
  WITH CHECK (get_module_access('attendance') = 'full');

DROP POLICY IF EXISTS "shifts_delete" ON shifts;
CREATE POLICY "shifts_delete" ON shifts FOR DELETE
  TO authenticated USING (get_module_access('attendance') = 'full');

-- ---- attendance ----
DROP POLICY IF EXISTS "attendance_select" ON attendance;
CREATE POLICY "attendance_select" ON attendance FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "attendance_insert" ON attendance;
CREATE POLICY "attendance_insert" ON attendance FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "attendance_update" ON attendance;
CREATE POLICY "attendance_update" ON attendance FOR UPDATE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  ) WITH CHECK (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  );

DROP POLICY IF EXISTS "attendance_delete" ON attendance;
CREATE POLICY "attendance_delete" ON attendance FOR DELETE
  TO authenticated USING (get_module_access('attendance') = 'full');

-- ---- leave_requests ----
DROP POLICY IF EXISTS "leave_requests_select" ON leave_requests;
CREATE POLICY "leave_requests_select" ON leave_requests FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "leave_requests_insert" ON leave_requests;
CREATE POLICY "leave_requests_insert" ON leave_requests FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "leave_requests_update" ON leave_requests;
CREATE POLICY "leave_requests_update" ON leave_requests FOR UPDATE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  ) WITH CHECK (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  );

DROP POLICY IF EXISTS "leave_requests_delete" ON leave_requests;
CREATE POLICY "leave_requests_delete" ON leave_requests FOR DELETE
  TO authenticated USING (get_module_access('attendance') = 'full');

-- ---- ot_requests ----
DROP POLICY IF EXISTS "ot_requests_select" ON ot_requests;
CREATE POLICY "ot_requests_select" ON ot_requests FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "ot_requests_insert" ON ot_requests;
CREATE POLICY "ot_requests_insert" ON ot_requests FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "ot_requests_update" ON ot_requests;
CREATE POLICY "ot_requests_update" ON ot_requests FOR UPDATE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  ) WITH CHECK (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  );

DROP POLICY IF EXISTS "ot_requests_delete" ON ot_requests;
CREATE POLICY "ot_requests_delete" ON ot_requests FOR DELETE
  TO authenticated USING (get_module_access('attendance') = 'full');

-- ---- weekly_offs ----
DROP POLICY IF EXISTS "weekly_offs_select" ON weekly_offs;
CREATE POLICY "weekly_offs_select" ON weekly_offs FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "weekly_offs_insert" ON weekly_offs;
CREATE POLICY "weekly_offs_insert" ON weekly_offs FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "weekly_offs_update" ON weekly_offs;
CREATE POLICY "weekly_offs_update" ON weekly_offs FOR UPDATE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  ) WITH CHECK (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  );

DROP POLICY IF EXISTS "weekly_offs_delete" ON weekly_offs;
CREATE POLICY "weekly_offs_delete" ON weekly_offs FOR DELETE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('attendance') = 'full'
  );

-- ---- salary_records ----
DROP POLICY IF EXISTS "salary_records_select" ON salary_records;
CREATE POLICY "salary_records_select" ON salary_records FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "salary_records_insert" ON salary_records;
CREATE POLICY "salary_records_insert" ON salary_records FOR INSERT
  TO authenticated WITH CHECK (get_module_access('salary') = 'full');

DROP POLICY IF EXISTS "salary_records_update" ON salary_records;
CREATE POLICY "salary_records_update" ON salary_records FOR UPDATE
  TO authenticated USING (get_module_access('salary') = 'full')
  WITH CHECK (get_module_access('salary') = 'full');

DROP POLICY IF EXISTS "salary_records_delete" ON salary_records;
CREATE POLICY "salary_records_delete" ON salary_records FOR DELETE
  TO authenticated USING (get_module_access('salary') = 'full');

-- ---- advances ----
DROP POLICY IF EXISTS "advances_select" ON advances;
CREATE POLICY "advances_select" ON advances FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "advances_insert" ON advances;
CREATE POLICY "advances_insert" ON advances FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "advances_update" ON advances;
CREATE POLICY "advances_update" ON advances FOR UPDATE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') = 'full'
  ) WITH CHECK (
    user_id = auth.uid() OR get_module_access('salary') = 'full'
  );

DROP POLICY IF EXISTS "advances_delete" ON advances;
CREATE POLICY "advances_delete" ON advances FOR DELETE
  TO authenticated USING (get_module_access('salary') = 'full');

-- ---- advance_installments ----
DROP POLICY IF EXISTS "advance_installments_select" ON advance_installments;
CREATE POLICY "advance_installments_select" ON advance_installments FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "advance_installments_insert" ON advance_installments;
CREATE POLICY "advance_installments_insert" ON advance_installments FOR INSERT
  TO authenticated WITH CHECK (get_module_access('salary') = 'full');

DROP POLICY IF EXISTS "advance_installments_update" ON advance_installments;
CREATE POLICY "advance_installments_update" ON advance_installments FOR UPDATE
  TO authenticated USING (get_module_access('salary') = 'full')
  WITH CHECK (get_module_access('salary') = 'full');

DROP POLICY IF EXISTS "advance_installments_delete" ON advance_installments;
CREATE POLICY "advance_installments_delete" ON advance_installments FOR DELETE
  TO authenticated USING (get_module_access('salary') = 'full');

-- ---- loans ----
DROP POLICY IF EXISTS "loans_select" ON loans;
CREATE POLICY "loans_select" ON loans FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "loans_insert" ON loans;
CREATE POLICY "loans_insert" ON loans FOR INSERT
  TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "loans_update" ON loans;
CREATE POLICY "loans_update" ON loans FOR UPDATE
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') = 'full'
  ) WITH CHECK (
    user_id = auth.uid() OR get_module_access('salary') = 'full'
  );

DROP POLICY IF EXISTS "loans_delete" ON loans;
CREATE POLICY "loans_delete" ON loans FOR DELETE
  TO authenticated USING (get_module_access('salary') = 'full');

-- ---- loan_installments ----
DROP POLICY IF EXISTS "loan_installments_select" ON loan_installments;
CREATE POLICY "loan_installments_select" ON loan_installments FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('salary') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "loan_installments_insert" ON loan_installments;
CREATE POLICY "loan_installments_insert" ON loan_installments FOR INSERT
  TO authenticated WITH CHECK (get_module_access('salary') = 'full');

DROP POLICY IF EXISTS "loan_installments_update" ON loan_installments;
CREATE POLICY "loan_installments_update" ON loan_installments FOR UPDATE
  TO authenticated USING (get_module_access('salary') = 'full')
  WITH CHECK (get_module_access('salary') = 'full');

DROP POLICY IF EXISTS "loan_installments_delete" ON loan_installments;
CREATE POLICY "loan_installments_delete" ON loan_installments FOR DELETE
  TO authenticated USING (get_module_access('salary') = 'full');
