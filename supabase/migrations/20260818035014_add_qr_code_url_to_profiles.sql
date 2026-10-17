-- Add QR code URL column to profiles for PromptPay/bank account QR code image
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS qr_code_url text;