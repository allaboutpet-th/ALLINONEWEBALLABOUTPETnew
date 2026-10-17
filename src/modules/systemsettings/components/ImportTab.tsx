import { useState, useRef, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload, Download, CheckCircle, XCircle, AlertTriangle,
  FileSpreadsheet, ChevronRight, ArrowLeft, RefreshCw, Info,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Button, Badge } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import {
  IMPORT_TARGETS,
  type ImportTarget,
  type ColumnDef,
} from '../importDefinitions';
import { calcPlatformPrice } from '@/modules/stock/lib/pricing';
import type { PlatformSetting } from '@/lib/types';

type Step = 1 | 2 | 3 | 4;

interface ParsedRow {
  valid: boolean;
  errors: string[];
  data: Record<string, string>;
  rowNumber: number;
}

interface ImportResult {
  success: number;
  skipped: number;
  failed: number;
  errors: { row: number; reason: string }[];
  failedRows: ParsedRow[];
}

type ProgressReporter = (processed: number, total: number) => Promise<void>;

async function reportProgress(report: ProgressReporter | undefined, processed: number, total: number) {
  if (report && (processed === total || processed % 10 === 0)) {
    await report(processed, total);
  }
  if (processed % 25 === 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

function decodeCsvBuffer(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return text.replace(/^\uFEFF/, '');
}

function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const nextChar = text[index + 1];

    if (char === '"') {
      if (quoted && nextChar === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && nextChar === '\n') index += 1;
      row.push(cell.trim());
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  if (quoted) throw new Error('ไฟล์ CSV มีเครื่องหมายคำพูดไม่ครบคู่');
  row.push(cell.trim());
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

function checkThaiCorruption(text: string): { found: boolean; locations: string[] } {
  const lines = text.split('\n');
  const locations: string[] = [];
  for (let i = 0; i < lines.length && locations.length < 5; i++) {
    const line = lines[i];
    const match = line.match(/\?{4,}/);
    if (match && match.index !== undefined) {
      const start = Math.max(0, match.index - 10);
      const end = Math.min(line.length, match.index + match[0].length + 10);
      const excerpt = line.slice(start, end).trim();
      locations.push(`บรรทัดที่ ${i + 1}: ...${excerpt}...`);
    }
  }
  return { found: locations.length > 0, locations };
}

function parseFile(file: File): Promise<{ headers: string[]; rows: string[][]; encodingWarning: boolean }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        let headers: string[] = [];
        let rows: string[][] = [];
        let encodingWarning = false;

        if (file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv') {
          const text = decodeCsvBuffer(data as ArrayBuffer);
          const corruption = checkThaiCorruption(text);
          if (corruption.found) {
            throw new Error(
              `ตรวจพบอักขระ ? ต่อเนื่อง ซึ่งแปลว่าข้อมูลภาษาไทยเสียหายตั้งแต่ในไฟล์ต้นฉบับ\n` +
              `พบที่: ${corruption.locations.join(' | ')}\n` +
              `สาเหตุที่พบบ่อย: เซฟไฟล์จาก Excel/WPS เป็น "CSV (Comma delimited)" ธรรมดาแทน "CSV UTF-8"\n` +
              `แนะนำ: เซฟไฟล์ใหม่เป็น "CSV UTF-8" หรืออัปโหลดเป็นไฟล์ .xlsx แทน`
            );
          }
          const matrix = parseCsvText(text);
          if (matrix.length === 0) { resolve({ headers, rows, encodingWarning }); return; }
          const firstDataIdx = matrix.findIndex((r) => r.length > 0 && !r[0]?.startsWith('#'));
          if (firstDataIdx < 0) { resolve({ headers, rows, encodingWarning }); return; }
          headers = matrix[firstDataIdx].map((header) => header.trim());
          rows = matrix.slice(firstDataIdx + 1).filter((r) => !r[0]?.startsWith('#') && r.some((c) => c !== ''));
        } else {
          // Pass Uint8Array (not ArrayBuffer) and set codepage: 874 for Thai support.
          // SheetJS community v0.18.5 silently replaces undecodable Thai chars
          // with literal '?' when the codepage isn't specified — this is the
          // root cause of "บ้านใหม่" becoming "????????" in the database.
          const uint8 = new Uint8Array(data as ArrayBuffer);
          const wb = XLSX.read(uint8, { type: 'array', codepage: 874 });
          const ws = wb.Sheets[wb.SheetNames[0]];
          if (!ws) { resolve({ headers, rows, encodingWarning }); return; }
          const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { header: 1, raw: false });
          if (json.length === 0) { resolve({ headers, rows, encodingWarning }); return; }
          const matrix = json as unknown[][];
          const allRows = matrix.map((r) => (r as unknown[]).map((c) => String(c ?? '').trim()));
          const firstDataIdx = allRows.findIndex((r) => r.length > 0 && !r[0]?.startsWith('#'));
          if (firstDataIdx < 0) { resolve({ headers, rows, encodingWarning }); return; }
          headers = allRows[firstDataIdx];
          rows = allRows.slice(firstDataIdx + 1).filter((r) => !r[0]?.startsWith('#') && r.some((c) => c !== ''));

          const allText = headers.join(' ') + ' ' + rows.map((r) => r.join(' ')).join(' ');
          const corruption = checkThaiCorruption(allText);
          if (corruption.found) {
            encodingWarning = true;
          }
        }
        resolve({ headers, rows, encodingWarning });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
    reader.readAsArrayBuffer(file);
  });
}

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

function parseExcelDate(val: string): Date | null {
  const trimmed = val.trim();
  if (!trimmed) return null;

  // Pure number in Excel serial range (1–100000 covers years 1900–2173)
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const serial = parseFloat(trimmed);
    if (serial >= 1 && serial <= 100000) {
      return new Date(EXCEL_EPOCH_MS + serial * 86400000);
    }
  }

  // Already a date string (e.g. "2026-08-21")
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) return parsed;

  // Try with Bangkok timezone appended
  const withTz = new Date(trimmed + 'T00:00:00+07:00');
  if (!isNaN(withTz.getTime())) return withTz;

  return null;
}

function parsePrice(val: string): number {
  if (!val || val.trim() === '') return 0;
  // Strip currency symbols, commas, spaces, Thai baht sign, and any non-numeric char except dot/minus
  const cleaned = val.replace(/[^0-9.\-]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function coerceValue(val: string, col: ColumnDef): unknown {
  if (val === '' || val == null) return null;
  switch (col.type) {
    case 'number':
      return parsePrice(val);
    case 'integer':
      return parseInt(val.replace(/[^0-9.\-]/g, ''), 10) || 0;
    case 'boolean': {
      const lower = val.toLowerCase().trim();
      return lower === 'true' || lower === '1' || lower === 'yes' || lower === 'ใช่';
    }
    case 'date':
      return val;
    case 'enum':
      return val.toLowerCase().trim();
    default:
      return val;
  }
}

function downloadTemplate(target: ImportTarget) {
  const headers = target.columns.map((c) => c.label);
  const sampleRow = target.columns.map((c) => c.example);

  const wsData: (string | number)[][] = [];

  if (target.isProductImport) {
    wsData.push(['# คำแนะนำ: row_type มี 3 แบบ — single, parent, variant']);
    wsData.push(['# single: กรอกข้อมูลทุกฟิลด์ในแถวเดียว (ไม่ต้องกรอก parent_ref, variant_name)']);
    wsData.push(['# parent: กรอกเฉพาะ parent_ref, product_name, category, brand, description, base_unit, min_stock_alert, product_type=parent, status']);
    wsData.push(['# variant: กรอก parent_ref ให้ตรงกับแถว parent ด้านบน + variant_name, sku, cost_price, sell_price, quantity']);
    wsData.push(['# แถวที่ขึ้นต้นด้วย # จะถูกข้าม']);
    wsData.push([]);
    wsData.push(['# --- ตัวอย่าง (ลบก่อนใช้งานจริง) ---']);
    wsData.push(['# single', '', 'อาหารสุนัขแบบแห้ง 1กก.', '', 'BD-001', 'อาหารสัตว์', 'Buddy', 'อาหารสุนัขพันธุ์เล็ก', '', '1kg', 'piece', 5, 'plain', 'active', 'new', 'LOT-2026-001', 300, 390, 50, '2027-01-31']);
    wsData.push(['# parent', 'P001', 'อาหารแมว Toro', '', '', 'อาหารสัตว์', 'Toro', 'อาหารแมวคุณภาพสูง', '', '', 'piece', 3, 'parent', 'active', '', '', '', '', '', '', '']);
    wsData.push(['# variant', 'P001', 'รสทูน่า 1กก.', 'TR-001', '', '', '', '', '1kg', 'piece', '', '', 'new', 'LOT-2026-002', 250, 350, 30, '2027-06-30']);
    wsData.push([]);
    wsData.push(['# --- กรอกข้อมูลจริงด้านล่าง ---']);
  }

  wsData.push(headers);
  wsData.push(sampleRow);

  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = target.columns.map((c) => ({ wch: Math.max(c.label.length + 2, 12) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template');
  XLSX.writeFile(wb, `แม่แบบ_${target.isProductImport ? 'สินค้า' : target.key}.xlsx`);
}

export function ImportTab({ canEdit }: { canEdit: boolean }) {
  const { activeBranch, user } = useAuth();
  const [activeTarget, setActiveTarget] = useState<ImportTarget | null>(null);
  const [step, setStep] = useState<Step>(1);
  const [file, setFile] = useState<File | null>(null);
  const [rawData, setRawData] = useState<{ headers: string[]; rows: string[][]; encodingWarning: boolean } | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ParsedRow[] | null>(null);
  const [importMode, setImportMode] = useState<'add' | 'update'>('add');
  const [committing, setCommitting] = useState(false);
  const [importProgress, setImportProgress] = useState({ processed: 0, total: 0 });
  const [result, setResult] = useState<ImportResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const openModal = (target: ImportTarget) => {
    setActiveTarget(target);
    setStep(1);
    setFile(null);
    setRawData(null);
    setMapping({});
    setPreview(null);
    setResult(null);
    setImportProgress({ processed: 0, total: 0 });
    setParseError(null);
  };

  const closeModal = () => {
    setActiveTarget(null);
    setStep(1);
    setFile(null);
    setRawData(null);
    setMapping({});
    setPreview(null);
    setResult(null);
    setImportProgress({ processed: 0, total: 0 });
    setParseError(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleFile = async (f: File) => {
    if (!activeTarget) return;
    setFile(f);
    setParseError(null);
    try {
      const parsed = await parseFile(f);
      if (parsed.headers.length === 0) {
        setParseError('ไฟล์ว่างหรืออ่านไม่ได้');
        return;
      }
      setRawData(parsed);

      // Auto-match headers to fields (exact, then contains, then field name)
      const autoMapping: Record<string, string> = {};
      for (const col of activeTarget.columns) {
        const colLabel = col.label.toLowerCase().trim();
        const colField = col.field.toLowerCase().trim();
        // Pass 1: exact match
        let match = parsed.headers.find(
          (h) => h.toLowerCase().trim() === colLabel || h.toLowerCase().trim() === colField,
        );
        // Pass 2: contains (handles extra whitespace, partial headers)
        if (!match) {
          match = parsed.headers.find(
            (h) => {
              const hl = h.toLowerCase().trim();
              return hl.includes(colLabel) || hl.includes(colField) || colLabel.includes(hl);
            },
          );
        }
        if (match) autoMapping[col.field] = match;
      }
      setMapping(autoMapping);
      setStep(2);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'อ่านไฟล์ไม่สำเร็จ');
    }
  };

  const buildPreview = useCallback(() => {
    if (!rawData || !activeTarget) return;

    const mappedRows: Record<string, string>[] = rawData.rows.map((vals) => {
      const obj: Record<string, string> = {};
      for (const col of activeTarget.columns) {
        const sourceHeader = mapping[col.field];
        if (sourceHeader) {
          const idx = rawData.headers.indexOf(sourceHeader);
          obj[col.field] = idx >= 0 ? (vals[idx] ?? '') : '';
        } else {
          obj[col.field] = '';
        }
      }
      return obj;
    });

    const parsed: ParsedRow[] = rawData.rows.map((_, idx) => {
      const data = mappedRows[idx];
      const errors: string[] = [];

      for (const col of activeTarget.columns) {
        const val = (data[col.field] ?? '').trim();
        if (col.required && !val) {
          errors.push(`ขาดคอลัมน์: ${col.label}`);
        }
        if (val && col.type === 'enum' && col.enumValues) {
          const normalizedVal = val.trim().normalize('NFC').toLowerCase();
          if (!col.enumValues.some((ev) => ev.trim().normalize('NFC').toLowerCase() === normalizedVal)) {
            errors.push(`${col.label} ต้องเป็น: ${col.enumValues.join(', ')} (ได้: "${val}")`);
          }
        }
      }

      // Stock movement: validate record_mode
      if (activeTarget.isStockMovement) {
        const modeVal = (data['record_mode'] ?? '').toLowerCase().trim();
        if (!modeVal) {
          errors.push('ขาดโหมดบันทึก (adjust หรือ history) — กรุณาระบุในคอลัมน์ "โหมดบันทึก"');
        } else if (modeVal !== 'adjust' && modeVal !== 'history') {
          errors.push(`โหมดบันทึกต้องเป็น "adjust" หรือ "history" (ได้: "${modeVal}")`);
        }
      }

      // Product-specific validation
      if (activeTarget.isProductImport) {
        const rowType = (data['row_type'] ?? '').toLowerCase().trim();
        if (!['single', 'parent', 'variant'].includes(rowType)) {
          errors.push(`row_type ต้องเป็น single, parent หรือ variant`);
        } else if (rowType === 'single') {
          if (!(data['product_name'] ?? '').trim()) errors.push('สินค้าเดี่ยวต้องกรอกชื่อสินค้า');
          if (!(data['sku'] ?? '').trim()) errors.push('สินค้าเดี่ยวต้องกรอก SKU');
          const cost = parsePrice(String(data['cost_price'] ?? '0'));
          if (!cost || cost <= 0) errors.push('สินค้าเดี่ยวต้องกรอกราคาทุน > 0');
          const qtyRaw = (data['quantity'] ?? '').trim();
          const qty = parseInt(qtyRaw || '0', 10);
          if (qtyRaw && (isNaN(qty) || qty < 0)) errors.push(`จำนวนต้องเป็นตัวเลขที่ไม่ติดลบ (ได้: '${qtyRaw}')`);
          // Warn about empty/invalid prices
          const sellVal = (data['sell_price'] ?? '').trim();
          if (!sellVal) errors.push('ราคาขายว่าง — จะตั้งเป็น 0');
          else if (parsePrice(sellVal) === 0) errors.push(`รูปแบบราคาขายไม่ถูกต้อง: '${sellVal}'`);
        } else if (rowType === 'parent') {
          if (!(data['parent_ref'] ?? '').trim()) errors.push('Parent ต้องกรอก parent_ref');
          if (!(data['product_name'] ?? '').trim()) errors.push('Parent ต้องกรอกชื่อสินค้า');
          const dupParent = mappedRows.some(
            (r, i) =>
              i !== idx &&
              (r['row_type'] ?? '').toLowerCase().trim() === 'parent' &&
              (r['parent_ref'] ?? '').trim() === (data['parent_ref'] ?? '').trim()
          );
          if (dupParent) errors.push(`parent_ref "${data['parent_ref']}" ซ้ำกับแถว parent อื่น`);
        } else if (rowType === 'variant') {
          const parentRef = (data['parent_ref'] ?? '').trim();
          if (!parentRef) {
            errors.push('Variant ต้องกรอก parent_ref');
          } else {
            const hasParent = mappedRows.some(
              (r, i) =>
                i < idx &&
                (r['row_type'] ?? '').toLowerCase().trim() === 'parent' &&
                (r['parent_ref'] ?? '').trim() === parentRef
            );
            if (!hasParent) errors.push(`ไม่พบ parent ที่มี parent_ref="${parentRef}" อยู่ด้านบน`);
          }
          if (!(data['variant_name'] ?? '').trim()) errors.push('Variant ต้องกรอกชื่อตัวเลือกย่อย');
          const cost = parsePrice(String(data['cost_price'] ?? '0'));
          if (!cost || cost <= 0) errors.push('Variant ต้องกรอกราคาทุน > 0');
          const qtyRaw = (data['quantity'] ?? '').trim();
          const qty = parseInt(qtyRaw || '0', 10);
          if (qtyRaw && (isNaN(qty) || qty < 0)) errors.push(`จำนวนต้องเป็นตัวเลขที่ไม่ติดลบ (ได้: '${qtyRaw}')`);
          const sellVal = (data['sell_price'] ?? '').trim();
          if (!sellVal) errors.push('ราคาขายว่าง — จะตั้งเป็น 0');
          else if (parsePrice(sellVal) === 0) errors.push(`รูปแบบราคาขายไม่ถูกต้อง: '${sellVal}'`);
        }
      }

      return { valid: errors.length === 0, errors, data, rowNumber: idx + 2 };
    });

    setPreview(parsed);
    setStep(3);
  }, [rawData, mapping, activeTarget]);

  const commitProductImport = async (rowsToCommit: ParsedRow[], report?: ProgressReporter): Promise<ImportResult> => {
    let success = 0, skipped = 0, failed = 0;
    const errors: { row: number; reason: string }[] = [];
    const failedRows: ParsedRow[] = [];
    const parents = new Map<string, string>();
    const branchId = activeBranch?.id ?? null;
    const { data: settingsData } = await supabase.from('platform_settings').select('*');
    const settings: PlatformSetting[] = (settingsData as PlatformSetting[]) ?? [];
    let processed = 0;

    // Pass 1: parents
    for (const row of rowsToCommit) {
      const rowType = (row.data['row_type'] ?? '').toLowerCase().trim();
      if (rowType !== 'parent') continue;
      const parentRef = (row.data['parent_ref'] ?? '').trim();
      const productName = (row.data['product_name'] ?? '').trim();
      const sku = (row.data['sku'] ?? '').trim();

      let existingId: string | null = null;
      if (sku) {
        const { data: existing } = await supabase.from('products').select('id').eq('sku', sku).maybeSingle();
        if (existing) {
          if (importMode === 'update') {
            const { error: updErr } = await supabase.from('products').update({
              name: productName,
              brand: (row.data['brand'] ?? '').trim() || null,
              category: (row.data['category'] ?? '').trim() || null,
              description: (row.data['description'] ?? '').trim() || null,
              image_url: (row.data['image_url'] ?? '').trim() || null,
              base_unit: (row.data['base_unit'] ?? 'piece').trim() || 'piece',
              min_stock_alert: parseInt(String(row.data['min_stock_alert'] ?? '0'), 10) || 0,
              status: (row.data['status'] ?? 'active').trim(),
            }).eq('id', existing.id);
            if (updErr) { failed++; errors.push({ row: row.rowNumber, reason: updErr.message }); failedRows.push(row); continue; }
            parents.set(parentRef, existing.id);
            success++;
            existingId = existing.id;
            continue;
          } else {
            skipped++;
            errors.push({ row: row.rowNumber, reason: `SKU "${sku}" มีอยู่แล้ว` });
            failedRows.push(row);
            continue;
          }
        }
      }

      const { data: product, error: prodErr } = await supabase.from('products').insert({
        name: productName,
        brand: (row.data['brand'] ?? '').trim() || null,
        category: (row.data['category'] ?? '').trim() || null,
        sku: sku || null,
        barcode: sku || null,
        description: (row.data['description'] ?? '').trim() || null,
        image_url: (row.data['image_url'] ?? '').trim() || null,
        product_type: 'parent',
        status: (row.data['status'] ?? 'active').trim(),
        size: (row.data['size'] ?? '').trim() || null,
        base_unit: (row.data['base_unit'] ?? 'piece').trim() || 'piece',
        min_stock_alert: parseInt(String(row.data['min_stock_alert'] ?? '0'), 10) || 0,
      }).select().single();

      if (prodErr) { failed++; errors.push({ row: row.rowNumber, reason: prodErr.message }); failedRows.push(row); continue; }
      parents.set(parentRef, product.id);
      success++;
    }

    // Pass 2: singles + variants
    for (const row of rowsToCommit) {
      const rowType = (row.data['row_type'] ?? '').toLowerCase().trim();
      if (rowType === 'parent') continue;

      const sku = (row.data['sku'] ?? '').trim();
      const productName = (row.data['product_name'] ?? '').trim();
      const variantName = (row.data['variant_name'] ?? '').trim();
      const costPrice = parsePrice(String(row.data['cost_price'] ?? '0'));
      const sellPrice = parsePrice(String(row.data['sell_price'] ?? '0'));
      const quantity = parseInt(String(row.data['quantity'] ?? '0'), 10) || 0;
      const lotType = (row.data['lot_type'] ?? 'new').trim() as 'new' | 'old';
      const lotNumber = (row.data['lot_number'] ?? '').trim() || null;
      const expiryDate = (row.data['expiry_date'] ?? '').trim() || null;
      const barcode = sku || null;

      const priceStorefront = sellPrice;
      const priceTiktok = calcPlatformPrice({ costPrice: costPrice, platform: 'tiktok', settings });
      const priceShopee = calcPlatformPrice({ costPrice: costPrice, platform: 'shopee', settings });
      const priceLazada = calcPlatformPrice({ costPrice: costPrice, platform: 'lazada', settings });
      const priceLine = calcPlatformPrice({ costPrice: costPrice, platform: 'line', settings });

      let existingProductId: string | null = null;
      if (sku) {
        const { data: existing } = await supabase.from('products').select('id, product_type').eq('sku', sku).maybeSingle();
        if (existing && importMode === 'add') {
          skipped++;
          errors.push({ row: row.rowNumber, reason: `SKU "${sku}" มีอยู่แล้ว` });
          failedRows.push(row);
          continue;
        }
        if (existing) existingProductId = existing.id;
      }

      if (rowType === 'single') {
        let productId: string;
        if (existingProductId) {
          const { error: updErr } = await supabase.from('products').update({
            name: productName,
            brand: (row.data['brand'] ?? '').trim() || null,
            category: (row.data['category'] ?? '').trim() || null,
            barcode,
            description: (row.data['description'] ?? '').trim() || null,
            image_url: (row.data['image_url'] ?? '').trim() || null,
            product_type: 'plain',
            status: (row.data['status'] ?? 'active').trim(),
            size: (row.data['size'] ?? '').trim() || null,
            base_unit: (row.data['base_unit'] ?? 'piece').trim() || 'piece',
            min_stock_alert: parseInt(String(row.data['min_stock_alert'] ?? '0'), 10) || 0,
          }).eq('id', existingProductId);
          if (updErr) { failed++; errors.push({ row: row.rowNumber, reason: updErr.message }); failedRows.push(row); continue; }
          productId = existingProductId;
        } else {
          const { data: product, error: prodErr } = await supabase.from('products').insert({
            name: productName,
            brand: (row.data['brand'] ?? '').trim() || null,
            category: (row.data['category'] ?? '').trim() || null,
            sku: sku || null,
            barcode,
            description: (row.data['description'] ?? '').trim() || null,
            image_url: (row.data['image_url'] ?? '').trim() || null,
            product_type: 'plain',
            status: (row.data['status'] ?? 'active').trim(),
            size: (row.data['size'] ?? '').trim() || null,
            base_unit: (row.data['base_unit'] ?? 'piece').trim() || 'piece',
            min_stock_alert: parseInt(String(row.data['min_stock_alert'] ?? '0'), 10) || 0,
          }).select().single();
          if (prodErr) { failed++; errors.push({ row: row.rowNumber, reason: prodErr.message }); failedRows.push(row); continue; }
          productId = product.id;
        }

        const { error: lotErr } = await supabase.from('lots').insert({
          product_id: productId,
          branch_id: branchId,
          lot_number: lotNumber,
          lot_type: lotType,
          cost_price: costPrice,
          sell_price: sellPrice,
          quantity,
          expiry_date: expiryDate,
          price_storefront: priceStorefront,
          price_tiktok: priceTiktok,
          price_shopee: priceShopee,
          price_lazada: priceLazada,
          price_line: priceLine,
        });
        if (lotErr) { failed++; errors.push({ row: row.rowNumber, reason: lotErr.message }); failedRows.push(row); continue; }
        success++;
      } else if (rowType === 'variant') {
        const parentRef = (row.data['parent_ref'] ?? '').trim();
        const parentId = parents.get(parentRef);
        if (!parentId) {
          failed++;
          errors.push({ row: row.rowNumber, reason: `ไม่พบ parent "${parentRef}"` });
          failedRows.push(row);
          continue;
        }

        let variantId: string | null = null;
        if (sku) {
          const { data: existingVar } = await supabase.from('product_variants').select('id').eq('sku', sku).maybeSingle();
          if (existingVar && importMode === 'add') {
            skipped++;
            errors.push({ row: row.rowNumber, reason: `SKU variant "${sku}" มีอยู่แล้ว` });
            failedRows.push(row);
            continue;
          }
          if (existingVar) variantId = existingVar.id;
        }

        if (variantId) {
          const { error: updErr } = await supabase.from('product_variants').update({
            name: variantName,
            sku: sku || null,
            barcode,
            price: sellPrice,
            cost_price: costPrice,
            image_url: (row.data['image_url'] ?? '').trim() || null,
            unit: (row.data['base_unit'] ?? 'piece').trim() || 'piece',
            unit_multiplier: 1,
            is_active: true,
          }).eq('id', variantId);
          if (updErr) { failed++; errors.push({ row: row.rowNumber, reason: updErr.message }); failedRows.push(row); continue; }
        } else {
          const { data: variant, error: varErr } = await supabase.from('product_variants').insert({
            product_id: parentId,
            name: variantName,
            sku: sku || null,
            barcode,
            price: sellPrice,
            cost_price: costPrice,
            image_url: (row.data['image_url'] ?? '').trim() || null,
            unit: (row.data['base_unit'] ?? 'piece').trim() || 'piece',
            unit_multiplier: 1,
            is_active: true,
          }).select().single();
          if (varErr) { failed++; errors.push({ row: row.rowNumber, reason: varErr.message }); failedRows.push(row); continue; }
          variantId = variant.id;
        }

        const { error: lotErr } = await supabase.from('lots').insert({
          product_id: parentId,
          variant_id: variantId,
          branch_id: branchId,
          lot_number: lotNumber,
          lot_type: lotType,
          cost_price: costPrice,
          sell_price: sellPrice,
          quantity,
          expiry_date: expiryDate,
          price_storefront: priceStorefront,
          price_tiktok: priceTiktok,
          price_shopee: priceShopee,
          price_lazada: priceLazada,
          price_line: priceLine,
        });
        if (lotErr) { failed++; errors.push({ row: row.rowNumber, reason: lotErr.message }); failedRows.push(row); continue; }
        success++;
      }
      processed += 1;
      await reportProgress(report, processed, rowsToCommit.length);
    }

    return { success, skipped, failed, errors, failedRows };
  };

  const commitStockImport = async (target: ImportTarget, rowsToCommit: ParsedRow[], report?: ProgressReporter): Promise<ImportResult> => {
    let success = 0, skipped = 0, failed = 0;
    const errors: { row: number; reason: string }[] = [];
    const failedRows: ParsedRow[] = [];
    const branchId = activeBranch?.id ?? null;
    const isReceive = target.isStockReceive === true;
    let processed = 0;

    for (const row of rowsToCommit) {
      console.log('[Import] Stock row', row.rowNumber, ':', row.data['sku'] ?? '(no sku)');
      const sku = (row.data['sku'] ?? '').trim();
      const qty = parseInt(String(row.data['quantity'] ?? '0'), 10) || 0;
      const note = (row.data['note'] ?? '').trim() || null;
      const unitCost = parsePrice(String(row.data['unit_cost'] ?? '0')) || null;
      const unitPrice = parsePrice(String(row.data['unit_price'] ?? '0')) || 0;
      const discount = parsePrice(String(row.data['discount'] ?? '0')) || 0;
      const receiveType = (row.data['receive_type'] ?? '').trim() || null;
      // Map Thai receive_type labels to internal enum values
      const RECEIVE_TYPE_MAP: Record<string, string> = {
        'ซื้อเข้าจากซัพ': 'supplier',
        'ซื้อเข้าจากบัตรเครดิต': 'supplier_credit',
        'รับโอนจากสาขา': 'transfer_from_branch',
        'ของตีกลับ': 'claim_return',
        'ลูกค้าหน้าร้านเปลี่ยน/คืนสินค้า': 'customer_return',
        'ออดิตปรับสต็อก': 'audit_adjust',
        'ปรับสต็อก': 'adjust',
      };
      const mappedReceiveType = receiveType ? (RECEIVE_TYPE_MAP[receiveType] ?? receiveType) : null;
      const withdrawTypeRaw = (row.data['withdraw_type'] ?? '').trim() || null;
      const lotType = (row.data['lot_type'] ?? 'new').trim() as 'new' | 'old';
      const lotNumber = (row.data['lot_number'] ?? '').trim() || null;
      const dateStr = (row.data['received_date'] ?? row.data['withdraw_date'] ?? '').trim();
      const recordMode = (row.data['record_mode'] ?? 'adjust').toLowerCase().trim() as 'adjust' | 'history';
      const adjustsStock = recordMode === 'adjust';

      // Map Thai withdraw_type labels to internal enum values
      const WITHDRAW_TYPE_MAP: Record<string, string> = {
        'ขายไลน์แอด': 'online_line', 'Tiktok': 'online_tiktok', 'TikTok': 'online_tiktok', 'Lazada': 'online_lazada', 'Shopee': 'online_shopee',
        'ส่งด่วน_SPX': 'express_spx', 'ส่งด่วน SPX': 'express_spx', 'ส่งด่วน_FOOD': 'express_food', 'ส่งด่วน FOOD': 'express_food',
        'ขายรอวางบิล': 'credit_partner', 'ขายNikeรอวางบิล': 'credit_partner', 'ขาย Nike รอวางบิล': 'credit_partner',
        'ขายบัดดี้รอวางบิล': 'buddy_credit',
        'ขายราคาทุน': 'cost_partner',
        'โอนไปสาขาอื่น': 'adjust', 'รพส.ลาดพร้าว': 'adjust', 'ขายพม่า': 'adjust', 'หมอประสะ': 'adjust', 'รพส.ศรีวรา': 'adjust',
        'ปรับสต๊อก': 'adjust', 'ปรับสต็อก': 'adjust', 'ส่งเคลม': 'claim', 'เติมหน้าร้าน': 'refill_storefront', 'ออกปุ๊ก': 'pook', 'ของแถม': 'freebie', 'ขายหน้าร้าน': 'storefront', 'พี่มด': 'adjust',
      };
      const withdrawType = withdrawTypeRaw ? (WITHDRAW_TYPE_MAP[withdrawTypeRaw] ?? withdrawTypeRaw) : null;
      const importedPartnerName = (row.data['partner_name'] ?? '').trim();
      const partnerName = importedPartnerName || (
        withdrawTypeRaw === 'ขายบัดดี้รอวางบิล' ? 'Buddy' :
        withdrawTypeRaw === 'ขาย Nike รอวางบิล' || withdrawTypeRaw === 'ขายNikeรอวางบิล' ? 'Nike' :
        null
      );

      if (!sku) {
        failed++; errors.push({ row: row.rowNumber, reason: 'ไม่พบ SKU' }); failedRows.push(row); continue;
      }
      if (qty <= 0) {
        failed++; errors.push({ row: row.rowNumber, reason: 'จำนวนต้องมากกว่า 0' }); failedRows.push(row); continue;
      }
      if (isReceive && adjustsStock && (!unitCost || unitCost <= 0)) {
        failed++; errors.push({ row: row.rowNumber, reason: 'รับเข้าปรับสต็อกต้องระบุต้นทุนมากกว่า 0' }); failedRows.push(row); continue;
      }

      // Look up product by SKU — try products table first, then product_variants
      let product: { id: string; name: string } | null = null;
      let variantId: string | null = null;
      let productSku: string | null = null;
      let productImage: string | null = null;

      const { data: prodRow, error: prodErr } = await supabase
        .from('products')
        .select('id, name, sku, image_url')
        .eq('sku', sku)
        .maybeSingle();

      if (!prodErr && prodRow) {
        product = prodRow;
        productSku = prodRow.sku ?? null;
        productImage = prodRow.image_url ?? null;
      } else {
        // Try variant SKU
        const { data: varRow } = await supabase
          .from('product_variants')
          .select('id, product_id, name, sku, product:products(id, name, image_url, sku)')
          .eq('sku', sku)
          .maybeSingle();
        if (varRow) {
          variantId = varRow.id;
          const parent = varRow.product as { id: string; name: string; image_url: string | null; sku: string | null } | null;
          product = parent ? { id: parent.id, name: `${parent.name} — ${varRow.name}` } : null;
          productSku = varRow.sku ?? parent?.sku ?? null;
          productImage = parent?.image_url ?? null;
        }
      }

      if (!product) {
        skipped++; errors.push({ row: row.rowNumber, reason: `ไม่พบสินค้าที่มี SKU "${sku}"` }); failedRows.push(row); continue;
      }

      // Auto-fill unit_price from product's lot when not provided
      let effectiveUnitPrice = unitPrice;
      let effectiveUnitCost = unitCost;
      if (!isReceive && (!effectiveUnitPrice || effectiveUnitPrice === 0)) {
        const PLATFORM_FIELD_MAP: Record<string, string> = {
          online_tiktok: 'price_tiktok', online_shopee: 'price_shopee',
          online_lazada: 'price_lazada', online_line: 'price_storefront',
          storefront: 'price_storefront', express_spx: 'price_shopee', express_food: 'price_lazada',
        };
        const COST_WITHDRAW_TYPES = ['credit_partner', 'cost_partner', 'adjust', 'claim', 'refill_storefront', 'pook', 'freebie'];

        let lotDataQ = supabase.from('lots')
          .select('cost_price, price_storefront, price_tiktok, price_shopee, price_lazada, price_line')
          .eq('product_id', product.id).eq('branch_id', branchId);
        if (variantId) lotDataQ = lotDataQ.eq('variant_id', variantId);
        const { data: lotData } = await lotDataQ.limit(1);
        const lot = lotData?.[0];
        if (lot) {
          if (withdrawType && COST_WITHDRAW_TYPES.includes(withdrawType)) {
            effectiveUnitPrice = Number(lot.cost_price ?? 0);
          } else if (withdrawType && PLATFORM_FIELD_MAP[withdrawType]) {
            const field = PLATFORM_FIELD_MAP[withdrawType];
            effectiveUnitPrice = Number((lot as Record<string, unknown>)[field] ?? 0);
          } else {
            effectiveUnitPrice = Number(lot.price_storefront ?? 0);
          }
          if (!effectiveUnitCost) effectiveUnitCost = Number(lot.cost_price ?? 0) || null;
          console.log('[Import] Auto-filled unit_price for', sku, ':', effectiveUnitPrice, '(channel:', withdrawType, ')');
        }
      }

      // Find or create a lot — only when adjusting stock
      let lotId: string | null = null;

      if (adjustsStock) {
        let lotQuery = supabase.from('lots').select('id, quantity').eq('product_id', product.id).eq('branch_id', branchId).eq('lot_type', lotType);
        if (variantId) lotQuery = lotQuery.eq('variant_id', variantId);
        if (lotNumber) lotQuery = lotQuery.eq('lot_number', lotNumber);
        const { data: existingLots } = await lotQuery.limit(1);

        if (existingLots && existingLots.length > 0) {
          lotId = existingLots[0].id;
          const currentQty = Number(existingLots[0].quantity);
          if (!isReceive && qty > currentQty) {
            failed++; errors.push({ row: row.rowNumber, reason: `สต็อกไม่พอ (มี ${currentQty}, เบิก ${qty}) — เปลี่ยนเป็นโหมด history เพื่อบันทึกโดยไม่หักสต็อก` }); failedRows.push(row); continue;
          }
          const newQty = isReceive ? currentQty + qty : Math.max(0, currentQty - qty);
          const { error: lotUpdErr } = await supabase.from('lots').update({ quantity: newQty }).eq('id', lotId);
          if (lotUpdErr) {
            failed++; errors.push({ row: row.rowNumber, reason: `อัปเดตสต็อกไม่สำเร็จ: ${lotUpdErr.message}` }); failedRows.push(row); continue;
          }
        } else {
          // No existing lot — for receive, create one with the quantity; for withdraw, skip
          if (isReceive) {
            const { data: newLot, error: lotInsErr } = await supabase.from('lots').insert({
              product_id: product.id,
              variant_id: variantId,
              branch_id: branchId,
              lot_number: lotNumber,
              lot_type: lotType,
              quantity: qty,
              cost_price: unitCost ?? 0,
              sell_price: 0,
            }).select().single();
            if (lotInsErr || !newLot) {
              failed++; errors.push({ row: row.rowNumber, reason: `สร้างล็อตไม่สำเร็จ: ${lotInsErr?.message ?? 'unknown'}` }); failedRows.push(row); continue;
            }
            lotId = newLot.id;
          } else {
            skipped++; errors.push({ row: row.rowNumber, reason: `ไม่มีล็อตสต็อกสำหรับ SKU "${sku}" จึงเบิกไม่ได้` }); failedRows.push(row); continue;
          }
        }
      }

      // Record movement in stock_movements
      const movementReason = [
        receiveType ?? withdrawTypeRaw ?? '',
        note ?? '',
      ].filter(Boolean).join(' — ') || null;

      // Compute total_amount: qty * unit_price - discount (for withdrawals)
      // For receives, total_amount = qty * unit_cost
      const ZERO_RECEIVE_IMPORT: string[] = ['adjust', 'audit_adjust', 'claim_return', 'transfer_from_storefront', 'transfer_from_branch', 'promo_return', 'customer_return', 'pook_return', 'cancel_order', 'freebie_receive'];
      const computedTotal = isReceive
        ? (mappedReceiveType && ZERO_RECEIVE_IMPORT.includes(mappedReceiveType) ? 0 : qty * (effectiveUnitCost ?? 0))
        : Math.max(0, qty * effectiveUnitPrice - discount);

      // Resolve partner_id for credit_partner / cost_partner withdrawals
      let partnerId: string | null = null;
      if (!isReceive && partnerName && (withdrawType === 'credit_partner' || withdrawType === 'buddy_credit' || withdrawType === 'cost_partner')) {
        const partnerFilter = withdrawType === 'credit_partner' || withdrawType === 'buddy_credit'
          ? { is_credit_partner: true }
          : { is_cost_partner: true };
        const { data: partnerRow } = await supabase
          .from('partners')
          .select('id')
          .eq('is_active', true)
          .eq(Object.keys(partnerFilter)[0], true)
          .ilike('name', partnerName)
          .maybeSingle();
        if (partnerRow) {
          partnerId = partnerRow.id;
        } else {
          // Try partial match
          const { data: partnerPartial } = await supabase
            .from('partners')
            .select('id')
            .eq('is_active', true)
            .eq(Object.keys(partnerFilter)[0], true)
            .ilike('name', `%${partnerName}%`)
            .limit(1);
          if (partnerPartial && partnerPartial.length > 0) partnerId = partnerPartial[0].id;
        }

      }

      const insertData: Record<string, unknown> = {
        product_id: product.id,
        branch_id: branchId,
        lot_id: lotId,
        movement_type: isReceive ? 'receive' : 'withdraw',
        quantity: isReceive ? qty : -qty,
        unit_cost: isReceive ? (mappedReceiveType && ZERO_RECEIVE_IMPORT.includes(mappedReceiveType) ? 0 : (effectiveUnitCost ?? null)) : null,
        unit_price: isReceive ? 0 : effectiveUnitPrice,
        total_amount: computedTotal,
        reason: movementReason,
        created_by: user?.id ?? null,
        adjusts_stock: adjustsStock,
      };
      if (variantId) insertData['variant_id'] = variantId;

      if (!isReceive && withdrawType) {
        insertData['withdraw_type'] = withdrawType;
      }
      if (!isReceive && partnerId) {
        insertData['partner_id'] = partnerId;
      }
      if (!isReceive && discount > 0) {
        insertData['discount_type'] = 'fixed';
        insertData['discount_value'] = discount;
      }

      if (dateStr) {
        const parsed = parseExcelDate(dateStr);
        if (parsed) {
          insertData.created_at = parsed.toISOString();
        }
      }

      console.log('[Import] Inserting stock_movement for', sku);
      const { data: mvData, error: mvErr } = await supabase.from('stock_movements').insert(insertData).select().single();
      if (mvErr) {
        console.error('[Import] Insert failed for row', row.rowNumber, ':', mvErr.message);
        failed++; errors.push({ row: row.rowNumber, reason: `บันทึกประวัติไม่สำเร็จ: ${mvErr.message}` }); failedRows.push(row); continue;
      }

      // Auto-create partner_bill for credit_partner, buddy_credit, or cost_partner withdrawals
      if (!isReceive && (withdrawType === 'credit_partner' || withdrawType === 'buddy_credit' || withdrawType === 'cost_partner') && mvData && (partnerId || partnerName)) {
        const { error: billErr } = await supabase.rpc('create_partner_bill_from_stock', {
          p_partner_id: partnerId,
          p_product_id: product.id,
          p_product_name: product.name,
          p_product_sku: productSku,
          p_product_image_url: productImage,
          p_lot_label: lotType,
          p_quantity: qty,
          p_unit_price: effectiveUnitPrice,
          p_total_amount: computedTotal,
          p_branch_id: branchId,
          p_withdraw_type: withdrawType,
          p_discount_type: discount > 0 ? 'fixed' : 'percent',
          p_discount_value: discount,
          p_stock_movement_id: mvData.id,
        });
        if (billErr) console.error('[Import] Failed to create partner bill for row', row.rowNumber, ':', billErr.message);
      }

      console.log('[Import] Row', row.rowNumber, 'committed successfully');
      success++;
      processed += 1;
      await reportProgress(report, processed, rowsToCommit.length);
    }

    console.log('[Import] commitStockImport done:', success, 'success,', failed, 'failed');
    return { success, skipped, failed, errors, failedRows };
  };

  const commitStockMovementsImport = async (target: ImportTarget, rowsToCommit: ParsedRow[], report?: ProgressReporter): Promise<ImportResult> => {
    let success = 0, skipped = 0, failed = 0;
    const errors: { row: number; reason: string }[] = [];
    const failedRows: ParsedRow[] = [];
    const branchId = activeBranch?.id ?? null;
    let processed = 0;

    for (const row of rowsToCommit) {
      const productRef = (row.data['product_id'] ?? '').trim();
      const qty = parseInt(String(row.data['quantity'] ?? '0'), 10) || 0;
      const movementType = (row.data['movement_type'] ?? '').toLowerCase().trim();
      const unitCost = parsePrice(String(row.data['unit_cost'] ?? '0')) || null;
      const reason = (row.data['reason'] ?? '').trim() || null;
      const dateStr = (row.data['created_at'] ?? '').trim();
      const recordMode = (row.data['record_mode'] ?? 'adjust').toLowerCase().trim() as 'adjust' | 'history';
      const adjustsStock = recordMode === 'adjust';

      if (!productRef) {
        failed++; errors.push({ row: row.rowNumber, reason: 'ขาดรหัสสินค้า' }); failedRows.push(row); continue;
      }
      if (qty <= 0) {
        failed++; errors.push({ row: row.rowNumber, reason: 'จำนวนต้องมากกว่า 0' }); failedRows.push(row); continue;
      }

      // Resolve product — try UUID first, then product SKU, then variant SKU
      let productId: string | null = null;
      let variantId: string | null = null;
      const { data: prodByUuid } = await supabase.from('products').select('id').eq('id', productRef).maybeSingle();
      if (prodByUuid) {
        productId = prodByUuid.id;
      } else {
        const { data: prodBySku } = await supabase.from('products').select('id').eq('sku', productRef).maybeSingle();
        if (prodBySku) {
          productId = prodBySku.id;
        } else {
          const { data: varBySku } = await supabase
            .from('product_variants')
            .select('id, product_id')
            .eq('sku', productRef)
            .maybeSingle();
          if (varBySku) {
            variantId = varBySku.id;
            productId = varBySku.product_id;
          }
        }
      }

      if (!productId) {
        skipped++; errors.push({ row: row.rowNumber, reason: `ไม่พบสินค้า "${productRef}"` }); failedRows.push(row); continue;
      }

      // Handle stock adjustment for adjust mode
      let lotId: string | null = null;
      if (adjustsStock && (movementType === 'receive' || movementType === 'withdraw' || movementType === 'adjust')) {
        let lotQ = supabase.from('lots')
          .select('id, quantity').eq('product_id', productId).eq('branch_id', branchId);
        if (variantId) lotQ = lotQ.eq('variant_id', variantId);
        const { data: existingLots } = await lotQ.limit(1);

        if (existingLots && existingLots.length > 0) {
          lotId = existingLots[0].id;
          const currentQty = Number(existingLots[0].quantity);
          const signedQty = movementType === 'receive' ? qty : movementType === 'withdraw' ? -qty : qty;
          if (signedQty < 0 && Math.abs(signedQty) > currentQty) {
            failed++; errors.push({ row: row.rowNumber, reason: `สต็อกไม่พอ (มี ${currentQty}, เบิก ${qty}) — เปลี่ยนเป็นโหมด history เพื่อบันทึกโดยไม่หักสต็อก` }); failedRows.push(row); continue;
          }
          const newQty = Math.max(0, currentQty + signedQty);
          await supabase.from('lots').update({ quantity: newQty }).eq('id', lotId);
        } else if (movementType === 'receive') {
          const { data: newLot, error: lotInsErr } = await supabase.from('lots').insert({
            product_id: productId, variant_id: variantId, branch_id: branchId, lot_type: 'new',
            quantity: qty, cost_price: unitCost ?? 0, sell_price: 0,
          }).select().single();
          if (lotInsErr || !newLot) {
            failed++; errors.push({ row: row.rowNumber, reason: `สร้างล็อตไม่สำเร็จ: ${lotInsErr?.message ?? 'unknown'}` }); failedRows.push(row); continue;
          }
          lotId = newLot.id;
        }
      }

      const insertData: Record<string, unknown> = {
        product_id: productId,
        branch_id: branchId,
        lot_id: lotId,
        movement_type: movementType,
        quantity: qty,
        unit_cost: unitCost,
        reason,
        created_by: user?.id ?? null,
        adjusts_stock: adjustsStock,
      };
      if (variantId) insertData['variant_id'] = variantId;

      if (dateStr) {
        const parsed = parseExcelDate(dateStr);
        if (parsed) {
          insertData.created_at = parsed.toISOString();
        }
      }

      const { error: mvErr } = await supabase.from('stock_movements').insert(insertData);
      if (mvErr) {
        failed++; errors.push({ row: row.rowNumber, reason: `บันทึกประวัติไม่สำเร็จ: ${mvErr.message}` }); failedRows.push(row); continue;
      }

      success++;
      processed += 1;
      await reportProgress(report, processed, rowsToCommit.length);
    }

    return { success, skipped, failed, errors, failedRows };
  };

  const commitStockBalanceImport = async (rowsToCommit: ParsedRow[], report?: ProgressReporter): Promise<ImportResult> => {
    let success = 0, skipped = 0, failed = 0;
    const errors: { row: number; reason: string }[] = [];
    const failedRows: ParsedRow[] = [];
    const branchId = activeBranch?.id ?? null;
    let processed = 0;

    for (const row of rowsToCommit) {
      const sku = (row.data['sku'] ?? '').trim();
      const targetQty = parseInt(String(row.data['quantity'] ?? '0'), 10) || 0;

      if (!sku) {
        failed++; errors.push({ row: row.rowNumber, reason: 'ไม่พบ SKU' }); failedRows.push(row); continue;
      }
      if (targetQty < 0) {
        failed++; errors.push({ row: row.rowNumber, reason: 'จำนวนคงเหลือต้องไม่ติดลบ' }); failedRows.push(row); continue;
      }

      // Look up product by SKU — try products table first, then product_variants
      let productId: string | null = null;
      let variantId: string | null = null;

      const { data: prodRow } = await supabase
        .from('products')
        .select('id, name')
        .eq('sku', sku)
        .maybeSingle();

      if (prodRow) {
        productId = prodRow.id;
      } else {
        const { data: varRow } = await supabase
          .from('product_variants')
          .select('id, product_id')
          .eq('sku', sku)
          .maybeSingle();
        if (varRow) {
          variantId = varRow.id;
          productId = varRow.product_id;
        }
      }

      if (!productId) {
        skipped++; errors.push({ row: row.rowNumber, reason: `ไม่พบสินค้าที่มี SKU "${sku}"` }); failedRows.push(row); continue;
      }

      // Find existing lot(s) for this product+branch
      let lotQuery = supabase.from('lots')
        .select('id, quantity, lot_type, lot_number, cost_price, sell_price')
        .eq('product_id', productId)
        .eq('branch_id', branchId);
      if (variantId) lotQuery = lotQuery.eq('variant_id', variantId);
      const { data: existingLots } = await lotQuery;

      if (existingLots && existingLots.length > 0) {
        // Sum current stock across all lots
        const currentTotal = existingLots.reduce((sum, l) => sum + Number(l.quantity), 0);
        const diff = targetQty - currentTotal;

        if (diff === 0) {
          skipped++; errors.push({ row: row.rowNumber, reason: `SKU "${sku}" คงเหลือเท่าเดิม (${targetQty})` }); failedRows.push(row);
        } else if (diff > 0) {
          // Add to first lot (or the one with stock)
          const targetLot = existingLots.find((l) => Number(l.quantity) > 0) ?? existingLots[0];
          const { error: updErr } = await supabase.from('lots')
            .update({ quantity: Number(targetLot.quantity) + diff })
            .eq('id', targetLot.id);
          if (updErr) {
            failed++; errors.push({ row: row.rowNumber, reason: `อัปเดตสต็อกไม่สำเร็จ: ${updErr.message}` }); failedRows.push(row); continue;
          }
          // Record stock movement
          const { error: mvErr } = await supabase.from('stock_movements').insert({
            product_id: productId,
            variant_id: variantId,
            lot_id: targetLot.id,
            branch_id: branchId,
            movement_type: 'adjust',
            quantity: diff,
            unit_cost: Number(targetLot.cost_price) || null,
            reason: `ปรับคงเหลือจากการนับสต็อก (${currentTotal} → ${targetQty})`,
            created_by: user?.id ?? null,
            adjusts_stock: true,
          });
          if (mvErr) console.error('[Import] Failed to record balance movement:', mvErr.message);
          success++;
        } else {
          // diff < 0: subtract from lots (FIFO: old lots first)
          let remaining = Math.abs(diff);
          for (const lot of existingLots.sort((a, b) => a.lot_type === 'old' ? -1 : 1)) {
            if (remaining <= 0) break;
            const lotQty = Number(lot.quantity);
            if (lotQty <= 0) continue;
            const subtract = Math.min(lotQty, remaining);
            const { error: updErr } = await supabase.from('lots')
              .update({ quantity: Math.max(0, lotQty - subtract) })
              .eq('id', lot.id);
            if (updErr) {
              failed++; errors.push({ row: row.rowNumber, reason: `อัปเดตสต็อกไม่สำเร็จ: ${updErr.message}` }); failedRows.push(row); continue;
            }
            remaining -= subtract;
          }
          if (remaining > 0) {
            // Couldn't subtract enough — stock was lower than expected
            console.warn('[Import] Could not fully adjust stock for', sku, '— remaining:', remaining);
          }
          // Record stock movement
          const { error: mvErr } = await supabase.from('stock_movements').insert({
            product_id: productId,
            variant_id: variantId,
            branch_id: branchId,
            movement_type: 'adjust',
            quantity: diff,
            reason: `ปรับคงเหลือจากการนับสต็อก (${currentTotal} → ${targetQty})`,
            created_by: user?.id ?? null,
            adjusts_stock: true,
          });
          if (mvErr) console.error('[Import] Failed to record balance movement:', mvErr.message);
          success++;
        }
      } else {
        // No existing lot — create one with the target quantity
        if (targetQty === 0) {
          skipped++; errors.push({ row: row.rowNumber, reason: `SKU "${sku}" ไม่มีล็อตและจำนวนเป้าหมายเป็น 0` }); failedRows.push(row); continue;
        }
        const { data: newLot, error: lotInsErr } = await supabase.from('lots').insert({
          product_id: productId,
          variant_id: variantId,
          branch_id: branchId,
          lot_type: 'new',
          quantity: targetQty,
          cost_price: 0,
          sell_price: 0,
        }).select().single();
        if (lotInsErr || !newLot) {
          failed++; errors.push({ row: row.rowNumber, reason: `สร้างล็อตไม่สำเร็จ: ${lotInsErr?.message ?? 'unknown'}` }); failedRows.push(row); continue;
        }
        // Record stock movement
        const { error: mvErr } = await supabase.from('stock_movements').insert({
          product_id: productId,
          variant_id: variantId,
          lot_id: newLot.id,
          branch_id: branchId,
          movement_type: 'adjust',
          quantity: targetQty,
          reason: `ตั้งคงเหลือจากการนับสต็อก (0 → ${targetQty})`,
          created_by: user?.id ?? null,
          adjusts_stock: true,
        });
        if (mvErr) console.error('[Import] Failed to record balance movement:', mvErr.message);
        success++;
      }

      processed += 1;
      await reportProgress(report, processed, rowsToCommit.length);
    }

    return { success, skipped, failed, errors, failedRows };
  };

  const commitGenericImport = async (target: ImportTarget, rowsToCommit: ParsedRow[], report?: ProgressReporter): Promise<ImportResult> => {
    let success = 0, skipped = 0, failed = 0;
    const errors: { row: number; reason: string }[] = [];
    const failedRows: ParsedRow[] = [];
    const branchId = activeBranch?.id ?? null;
    let processed = 0;

    for (const row of rowsToCommit) {
      const insertData: Record<string, unknown> = {};

      for (const col of target.columns) {
        const rawVal = row.data[col.field] ?? '';
        const val = rawVal.trim();
        if (val === '') {
          if (col.required) { continue; }
          insertData[col.field] = null;
        } else {
          insertData[col.field] = coerceValue(val, col);
        }
      }

      // Remove pseudo-columns for product import
      if (target.isProductImport) {
        delete insertData['row_type'];
        delete insertData['parent_ref'];
        delete insertData['variant_name'];
        delete insertData['product_name'];
      }

      // Auto-fill branch_id
      if (target.needsBranch && branchId && !insertData['branch_id']) {
        insertData['branch_id'] = branchId;
      }

      // Special handling for purchase_requests
      if (target.key === 'purchase_requests') {
        const itemName = String(insertData['item_name'] ?? '');
        const itemQty = parseInt(String(insertData['item_quantity'] ?? '1'), 10) || 1;
        const itemPrice = parseFloat(String(insertData['item_unit_price'] ?? '0')) || 0;
        delete insertData['item_name'];
        delete insertData['item_quantity'];
        delete insertData['item_unit_price'];

        const { data: pr, error: prErr } = await supabase.from('purchase_requests').insert({
          ...insertData,
          pr_number: `PR-IMP-${Date.now()}-${success}`,
          total_amount: itemQty * itemPrice,
          created_by: user?.id,
        }).select().single();
        if (prErr) {
          failed++;
          errors.push({ row: row.rowNumber, reason: prErr.message });
          failedRows.push(row);
          continue;
        }
        const { error: itemErr } = await supabase.from('purchase_request_items').insert({
          purchase_request_id: pr.id,
          name: itemName,
          quantity: itemQty,
          unit_price: itemPrice,
          subtotal: itemQty * itemPrice,
        });
        if (itemErr) {
          failed++;
          errors.push({ row: row.rowNumber, reason: itemErr.message });
          failedRows.push(row);
          continue;
        }
        success++;
        continue;
      }

      if (importMode === 'update' && insertData['id']) {
        const idVal = String(insertData['id']);
        delete insertData['id'];
        const { error } = await supabase.from(target.table).update(insertData).eq('id', idVal);
        if (error) {
          failed++;
          errors.push({ row: row.rowNumber, reason: error.message });
          failedRows.push(row);
        } else {
          success++;
        }
      } else {
        delete insertData['id'];
        const { error } = await supabase.from(target.table).insert(insertData);
        if (error) {
          if (error.code === '23505') {
            skipped++;
            errors.push({ row: row.rowNumber, reason: 'ข้อมูลซ้ำ (unique constraint)' });
          } else {
            failed++;
            errors.push({ row: row.rowNumber, reason: error.message });
          }
          failedRows.push(row);
        } else {
          success++;
        }
      }
      processed += 1;
      await reportProgress(report, processed, rowsToCommit.length);
    }

    return { success, skipped, failed, errors, failedRows };
  };

  const commit = async (rowsToCommit?: ParsedRow[]) => {
    if (!preview || !activeTarget) return;
    const rows = rowsToCommit ?? preview.filter((r) => r.valid);
    setCommitting(true);
    setImportProgress({ processed: 0, total: rows.length });
    setResult(null);

    try {
      console.log('[Import] Starting commit for', activeTarget.key, 'with', rows.length, 'rows');

      const reportFn: ProgressReporter = async (processed, total) => {
        setImportProgress({ processed, total });
      };

      const res = activeTarget.isProductImport
        ? await commitProductImport(rows, reportFn)
        : activeTarget.isStockBalance
          ? await commitStockBalanceImport(rows, reportFn)
          : activeTarget.isStockReceive || activeTarget.isStockWithdraw
            ? await commitStockImport(activeTarget, rows, reportFn)
            : activeTarget.isStockMovement
              ? await commitStockMovementsImport(activeTarget, rows, reportFn)
              : await commitGenericImport(activeTarget, rows, reportFn);

      console.log('[Import] Commit complete:', res.success, 'success,', res.failed, 'failed');
      setResult(res);
      setStep(4);
    } catch (e) {
      console.error('[Import] Commit threw unexpectedly:', e);
      setResult({
        success: 0, skipped: 0, failed: rows.length,
        errors: [{ row: 0, reason: e instanceof Error ? e.message : 'เกิดข้อผิดพลาดที่ไม่คาดคิด' }],
        failedRows: rows,
      });
      setStep(4);
    } finally {
      setCommitting(false);
    }
  };

  const retryFailed = () => {
    if (!result?.failedRows.length) return;
    commit(result.failedRows);
  };

  if (!canEdit) {
    return (
      <Card><CardBody>
        <p className="text-sm text-surface-500 text-center py-8">ไม่มีสิทธิ์นำเข้าข้อมูล</p>
      </CardBody></Card>
    );
  }

  const validCount = preview?.filter((r) => r.valid).length ?? 0;
  const invalidCount = preview ? preview.length - validCount : 0;

  const stepLabels = ['อัปโหลด', 'แผนผังคอลัมน์', 'ตรวจสอบ', 'เสร็จสิ้น'];

  return (
    <div className="space-y-4">
      <Card>
        <CardBody>
          <div className="mb-4">
            <h3 className="font-display text-lg text-primary-900 mb-1">ศูนย์นำเข้าข้อมูล</h3>
            <p className="text-sm text-surface-400">
              ดาวน์โหลดแม่แบบ กรอกข้อมูล แล้วอัปโหลดกลับเข้าระบบได้เลย — โครงสร้างคอลัมน์ตรงกับไฟล์ที่ส่งออก
              ระบบจะตรวจสอบข้อมูลก่อนนำเข้าจริง และให้เลือกว่าจะเพิ่มใหม่หรืออัปเดตข้อมูลเดิม
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {IMPORT_TARGETS.map((target) => {
              const Icon = target.icon;
              return (
                <div
                  key={target.key}
                  className="flex flex-col rounded-card border border-surface-100 p-4 transition hover:border-primary-300 hover:bg-surface-soft hover:shadow-card"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <span className={`flex h-10 w-10 items-center justify-center rounded-pill ${target.color}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-primary-900">{target.label}</p>
                      <p className="text-xs text-surface-400 line-clamp-2">{target.desc}</p>
                    </div>
                  </div>
                  <div className="mt-auto flex gap-2 pt-3">
                    <Button size="sm" variant="tertiary" onClick={() => downloadTemplate(target)} leftIcon={<Download className="h-3.5 w-3.5" />}>
                      แม่แบบ
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => openModal(target)} leftIcon={<Upload className="h-3.5 w-3.5" />}>
                      นำเข้าข้อมูล
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <Modal
        open={!!activeTarget}
        onClose={closeModal}
        title={activeTarget ? `นำเข้าข้อมูล: ${activeTarget.label}` : ''}
        subtitle={activeTarget?.desc}
        size="xl"
        footer={
          <div className="flex w-full items-center justify-between">
            <div>
              {step > 1 && step < 4 && (
                <Button variant="tertiary" size="sm" onClick={() => setStep((s) => (s > 1 ? ((s - 1) as Step) : s))} leftIcon={<ArrowLeft className="h-4 w-4" />}>
                  ย้อนกลับ
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {step === 2 && (
                <Button size="sm" onClick={buildPreview} rightIcon={<ChevronRight className="h-4 w-4" />}>
                  ตรวจสอบข้อมูล
                </Button>
              )}
              {step === 3 && (
                <Button size="sm" onClick={() => commit()} loading={committing} disabled={validCount === 0}>
                  นำเข้า {validCount} แถว
                </Button>
              )}
              {step === 4 && (
                <Button size="sm" variant="secondary" onClick={closeModal}>ปิด</Button>
              )}
            </div>
          </div>
        }
      >
        {activeTarget && (
          <div className="space-y-4">
            {/* Step indicator */}
            <div className="flex items-center gap-1 sm:gap-2">
              {stepLabels.map((label, idx) => {
                const stepNum = (idx + 1) as Step;
                const isActive = step === stepNum;
                const isDone = step > stepNum;
                return (
                  <div key={label} className="flex items-center flex-1">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium transition ${
                        isActive ? 'bg-primary-900 text-primary-50' : isDone ? 'bg-success-500 text-white' : 'bg-surface-100 text-surface-400'
                      }`}>
                        {isDone ? <CheckCircle className="h-4 w-4" /> : idx + 1}
                      </span>
                      <span className={`text-xs font-medium hidden sm:inline ${isActive ? 'text-primary-900' : 'text-surface-400'}`}>{label}</span>
                    </div>
                    {idx < stepLabels.length - 1 && (
                      <div className={`flex-1 h-px mx-2 ${isDone ? 'bg-success-400' : 'bg-surface-200'}`} />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Step 1: Upload */}
            {step === 1 && (
              <div className="space-y-4">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
                />
                <div
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleFile(f);
                  }}
                  className={`cursor-pointer rounded-card border-2 border-dashed p-8 text-center transition ${
                    dragOver ? 'border-primary-400 bg-primary-50' : 'border-surface-200 hover:border-primary-300 hover:bg-surface-soft'
                  }`}
                >
                  <Upload className="mx-auto h-10 w-10 text-surface-300 mb-3" />
                  <p className="text-sm font-medium text-primary-900">คลิกหรือลากไฟล์มาวางที่นี่</p>
                  <p className="text-xs text-surface-400 mt-1">รองรับไฟล์ .xlsx, .xls, .csv</p>
                </div>

                {parseError && (
                  <div className="flex items-center gap-2 rounded-card bg-error-50 p-3 text-sm text-error-700">
                    <AlertTriangle className="h-4 w-4" />
                    <span>{parseError}</span>
                  </div>
                )}

                <div className="flex justify-center">
                  <Button variant="tertiary" size="sm" onClick={() => downloadTemplate(activeTarget)} leftIcon={<Download className="h-4 w-4" />}>
                    ดาวน์โหลดไฟล์แม่แบบ (Template)
                  </Button>
                </div>

                {/* Column guide table */}
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <Info className="h-4 w-4 text-primary-600" />
                    <p className="text-sm font-medium text-primary-900">รายละเอียดคอลัมน์ ({activeTarget.columns.length} คอลัมน์)</p>
                  </div>
                  <div className="overflow-x-auto rounded-card border border-surface-100">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-surface-soft text-left">
                          <th className="px-3 py-2 font-medium text-surface-600">ชื่อคอลัมน์</th>
                          <th className="px-3 py-2 font-medium text-surface-600">บังคับ</th>
                          <th className="px-3 py-2 font-medium text-surface-600">รูปแบบข้อมูล</th>
                          <th className="px-3 py-2 font-medium text-surface-600">ตัวอย่าง</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeTarget.columns.map((col) => (
                          <tr key={col.field} className="border-t border-surface-50">
                            <td className="px-3 py-2 text-surface-700">{col.label}</td>
                            <td className="px-3 py-2">
                              {col.required ? <span className="text-error-600 font-bold">*</span> : <span className="text-surface-300">-</span>}
                            </td>
                            <td className="px-3 py-2 text-surface-500">
                              {col.type === 'enum' && col.enumValues ? col.enumValues.join(', ') : col.type}
                            </td>
                            <td className="px-3 py-2 text-surface-400 font-mono">{col.example}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Import mode */}
                <div>
                  <label className="label-mono">รูปแบบการนำเข้า</label>
                  <div className="mt-1 flex gap-2">
                    <button
                      onClick={() => setImportMode('add')}
                      className={`rounded-pill px-4 py-2 text-sm font-medium transition ${importMode === 'add' ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-600'}`}
                    >
                      เพิ่มใหม่
                    </button>
                    <button
                      onClick={() => setImportMode('update')}
                      className={`rounded-pill px-4 py-2 text-sm font-medium transition ${importMode === 'update' ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-600'}`}
                    >
                      อัปเดตข้อมูลเดิม
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] text-surface-400">
                    {importMode === 'add'
                      ? 'โหมดเพิ่มใหม่: ถ้ามีข้อมูลซ้ำ แถวนั้นจะถูกข้าม'
                      : 'โหมดอัปเดต: ถ้ามีข้อมูลซ้ำ จะอัปเดตแทนการเพิ่มใหม่'}
                  </p>
                </div>
              </div>
            )}

            {/* Step 2: Column mapping */}
            {step === 2 && rawData && (
              <div className="space-y-4">
                <div className="rounded-card bg-primary-50/50 border border-primary-100 p-3 text-xs text-surface-600">
                  <p>ระบบจับคู่หัวคอลัมน์ในไฟล์กับฟิลด์ในระบบอัตโนมัติ ถ้าจับคู่ผิดหรือไม่ได้ ให้เลือกคอลัมน์ที่ถูกต้องได้</p>
                </div>
                <div className="overflow-x-auto rounded-card border border-surface-100">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-surface-soft text-left">
                        <th className="px-3 py-2 font-medium text-surface-600">ฟิลด์ในระบบ</th>
                        <th className="px-3 py-2 font-medium text-surface-600">คอลัมน์ในไฟล์</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeTarget.columns.map((col) => (
                        <tr key={col.field} className="border-t border-surface-50">
                          <td className="px-3 py-2">
                            <span className="text-surface-700">{col.label}</span>
                            {col.required && <span className="text-error-600 font-bold ml-1">*</span>}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={mapping[col.field] ?? ''}
                              onChange={(e) => setMapping((m) => ({ ...m, [col.field]: e.target.value }))}
                              className="input-field w-full text-xs py-1"
                            >
                              <option value="">— ไม่ใช้ —</option>
                              {rawData.headers.map((h) => (
                                <option key={h} value={h}>{h}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {file && (
                  <p className="text-xs text-surface-400">ไฟล์: {file.name} ({rawData.rows.length} แถว)</p>
                )}
                {rawData.encodingWarning && (
                  <div className="flex items-center gap-2 rounded-card bg-warning-50 p-3 text-xs text-warning-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>ตรวจพบปัญหาการเข้ารหัสภาษาไทย — บางตัวอักษรอาจกลายเป็น "?" แนะนำให้บันทึกไฟล์เป็น "CSV UTF-8" จาก Excel แล้วนำเข้าใหม่</span>
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Validation preview */}
            {step === 3 && preview && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge tone="success">{validCount} ถูกต้อง</Badge>
                  {invalidCount > 0 && <Badge tone="error">{invalidCount} ผิดพลาด</Badge>}
                  <span className="text-xs text-surface-400">ทั้งหมด {preview.length} แถว</span>
                </div>

                {activeTarget.isStockMovement && validCount > 0 && (() => {
                  const adjustCount = preview.filter((r) => r.valid && (r.data['record_mode'] ?? '').toLowerCase().trim() === 'adjust').length;
                  const historyCount = preview.filter((r) => r.valid && (r.data['record_mode'] ?? '').toLowerCase().trim() === 'history').length;
                  return (
                    <div className="flex items-center gap-3 rounded-card bg-primary-50 p-3 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-primary-900">สรุปโหมดบันทึก:</span>
                      </div>
                      <Badge tone="success">{adjustCount} รายการ ปรับสต็อกจริง</Badge>
                      <Badge tone="warning">{historyCount} รายการ ประวัติเท่านั้น</Badge>
                    </div>
                  );
                })()}

                {invalidCount > 0 && (
                  <div className="flex items-center gap-2 rounded-card bg-error-50 p-3 text-sm text-error-700">
                    <AlertTriangle className="h-4 w-4" />
                    <span>แถวที่มีข้อผิดพลาดจะไม่ถูกนำเข้า สามารถนำเข้าเฉพาะแถวที่ถูกต้องได้</span>
                  </div>
                )}

                <div className="overflow-x-auto rounded-card border border-surface-100">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-surface-soft text-left">
                        <th className="px-2 py-2">แถว</th>
                        <th className="px-2 py-2">สถานะ</th>
                        {activeTarget.columns.slice(0, 6).map((col) => (
                          <th key={col.field} className="px-2 py-2 font-medium text-surface-600">{col.label}</th>
                        ))}
                        <th className="px-2 py-2 font-medium text-surface-600">ข้อผิดพลาด</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.slice(0, 100).map((row, i) => (
                        <tr key={i} className={row.valid ? 'border-t border-surface-50' : 'border-t border-surface-50 bg-error-50/50'}>
                          <td className="px-2 py-1.5 font-mono text-surface-400">{row.rowNumber}</td>
                          <td className="px-2 py-1.5">
                            {row.valid ? <CheckCircle className="h-4 w-4 text-success-500" /> : <XCircle className="h-4 w-4 text-error-500" />}
                          </td>
                          {activeTarget.columns.slice(0, 6).map((col) => (
                            <td key={col.field} className="px-2 py-1.5 text-surface-600 max-w-24 truncate">{String(row.data[col.field] ?? '')}</td>
                          ))}
                          <td className="px-2 py-1.5 text-error-600">{row.errors.join('; ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {preview.length > 100 && (
                  <p className="text-xs text-surface-400">แสดง 100 จาก {preview.length} แถว</p>
                )}

                {committing && importProgress.total > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-surface-500">กำลังนำเข้าข้อมูล...</span>
                      <span className="font-mono text-surface-600">{importProgress.processed} / {importProgress.total}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-100">
                      <div
                        className="h-full rounded-full bg-primary-600 transition-all duration-300 ease-out"
                        style={{ width: `${importProgress.total > 0 ? Math.round((importProgress.processed / importProgress.total) * 100) : 0}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Step 4: Result */}
            {step === 4 && result && (
              <div className="space-y-4">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    {result.failed === 0 && result.skipped === 0 && result.success > 0 ? (
                      <CheckCircle className="h-6 w-6 text-success-500" />
                    ) : result.success > 0 ? (
                      <AlertTriangle className="h-6 w-6 text-warning-500" />
                    ) : (
                      <XCircle className="h-6 w-6 text-error-500" />
                    )}
                    <h3 className="font-display text-lg text-primary-900">ผลการนำเข้า</h3>
                  </div>
                  <Badge tone="success">{result.success} สำเร็จ</Badge>
                  {result.skipped > 0 && <Badge tone="warning">{result.skipped} ข้าม</Badge>}
                  {result.failed > 0 && <Badge tone="error">{result.failed} ล้มเหลว</Badge>}
                </div>

                {result.failed === 0 && result.skipped === 0 && result.success > 0 && (
                  <div className="flex items-center gap-2 rounded-card bg-success-50 p-3 text-sm text-success-700">
                    <CheckCircle className="h-4 w-4" />
                    <span>นำเข้าข้อมูลสำเร็จทั้งหมด {result.success} รายการ</span>
                  </div>
                )}

                {result.errors.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-medium text-surface-500">รายละเอียดข้อผิดพลาด:</p>
                      {result.failedRows.length > 0 && (
                        <Button size="sm" variant="tertiary" onClick={retryFailed} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
                          ลองนำเข้าใหม่ ({result.failedRows.length} แถว)
                        </Button>
                      )}
                    </div>
                    <div className="rounded-card bg-surface-soft p-3 max-h-60 overflow-y-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-surface-100 text-left">
                            <th className="pb-1 pr-3 text-surface-400">แถว</th>
                            <th className="pb-1 text-surface-400">เหตุผล</th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.errors.map((e, i) => (
                            <tr key={i} className="border-b border-surface-50">
                              <td className="py-1.5 pr-3 font-mono text-surface-400">{e.row}</td>
                              <td className="py-1.5 text-surface-600">{e.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
