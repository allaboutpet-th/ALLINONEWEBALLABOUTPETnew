import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const CACHE = 'aap:logo';

/** Shop logo URL from app_settings (cached locally so the sidebar paints it instantly). */
export function useBrandLogo(): [string | null, (file: File, userId: string) => Promise<string | null>] {
  const [url, setUrl] = useState<string | null>(() => {
    try { return localStorage.getItem(CACHE); } catch { return null; }
  });

  useEffect(() => {
    supabase.from('app_settings').select('value').eq('key', 'logo_url').maybeSingle().then(({ data, error }) => {
      if (error) return; // table not created yet: keep the cached/default logo
      const v = (data?.value as string | null) ?? null;
      setUrl(v);
      try { if (v) localStorage.setItem(CACHE, v); else localStorage.removeItem(CACHE); } catch { /* ignore */ }
    });
  }, []);

  /** Uploads into the user's own avatars folder (the only place storage lets them write) and saves the URL. Returns an error message or null. */
  const upload = async (file: File, userId: string) => {
    if (!file.type.startsWith('image/')) return 'ต้องเป็นไฟล์รูปภาพ';
    if (file.size > 2 * 1024 * 1024) return 'รูปต้องไม่เกิน 2MB';
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const path = `${userId}/brand-logo-${Date.now()}.${ext}`;
    const up = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
    if (up.error) return 'อัปโหลดรูปไม่สำเร็จ';
    const publicUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from('app_settings').upsert({ key: 'logo_url', value: publicUrl, updated_at: new Date().toISOString() });
    if (error) return 'บันทึกโลโก้ไม่สำเร็จ (ต้องมีสิทธิ์ตั้งค่าระบบ และรัน migration app_settings ก่อน)';
    setUrl(publicUrl);
    try { localStorage.setItem(CACHE, publicUrl); } catch { /* ignore */ }
    return null;
  };

  return [url, upload];
}
