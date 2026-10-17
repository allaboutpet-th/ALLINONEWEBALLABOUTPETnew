import { useState, useCallback, useRef } from 'react';
import { Upload, X, Link as LinkIcon, Image as ImageIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
  label?: string;
}

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function ImageUpload({ value, onChange, label = 'รูปภาพ' }: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const uploadFile = useCallback(async (file: File) => {
    setError('');
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('รองรับเฉพาะไฟล์ JPG, PNG, WebP');
      return;
    }
    if (file.size > MAX_SIZE) {
      setError('ขนาดไฟล์ต้องไม่เกิน 5MB');
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      const path = `products/${fileName}`;

      const { error: uploadErr } = await supabase.storage
        .from('product-images')
        .upload(path, file, { cacheControl: '3600', upsert: false });

      if (uploadErr) throw uploadErr;

      const { data } = supabase.storage.from('product-images').getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'อัปโหลดไม่สำเร็จ');
    }
    setUploading(false);
  }, [onChange]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }, [uploadFile]);

  const handleRemove = useCallback(() => {
    onChange('');
    setError('');
  }, [onChange]);

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label className="label-mono">{label}</label>
        <button
          type="button"
          onClick={() => setShowUrlInput(!showUrlInput)}
          className="flex items-center gap-1 font-mono text-[10px] text-surface-400 transition hover:text-primary-700"
        >
          <LinkIcon className="h-3 w-3" />
          {showUrlInput ? 'อัปโหลดไฟล์' : 'ใส่ URL'}
        </button>
      </div>

      {showUrlInput ? (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="input-field"
          placeholder="https://..."
        />
      ) : value ? (
        <div className="relative inline-block">
          <img
            src={value}
            alt="preview"
            className="h-28 w-28 rounded-card border border-surface-200 bg-white object-cover"
            referrerPolicy="no-referrer"
          />
          <button
            type="button"
            onClick={handleRemove}
            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-error-500 text-white shadow-md transition hover:bg-error-600"
            aria-label="ลบรูป"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`flex h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-card border-2 border-dashed transition ${
            dragOver
              ? 'border-primary-500 bg-primary-50'
              : 'border-surface-200 bg-surface-soft hover:border-primary-300 hover:bg-primary-50/50'
          }`}
        >
          {uploading ? (
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
          ) : (
            <>
              <Upload className="h-6 w-6 text-surface-400" />
              <span className="font-mono text-[10px] text-surface-500">ลากไฟล์มาวาง หรือคลิกเพื่อเลือก</span>
              <span className="font-mono text-[9px] text-surface-400">JPG, PNG, WebP · สูงสุด 5MB</span>
            </>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) uploadFile(file);
          e.target.value = '';
        }}
      />

      {error && <p className="mt-1 text-xs text-error-600">{error}</p>}
    </div>
  );
}
