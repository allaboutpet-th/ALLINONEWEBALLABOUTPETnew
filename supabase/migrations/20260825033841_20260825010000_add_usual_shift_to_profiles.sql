-- Add usual_shift_id to profiles so admins can set a recurring shift per employee
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS usual_shift_id uuid REFERENCES shifts(id) ON DELETE SET NULL;

-- Allow managers to update usual_shift_id (same roles that can already update profiles)
-- The existing profiles update policy already covers all columns, so no new policy needed.