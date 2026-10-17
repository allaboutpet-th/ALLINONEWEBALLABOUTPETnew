import { useState, useEffect, useCallback } from 'react';
import { Save, Link2, Building2, Users, CheckCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Button, Badge } from '@/components/ui';
import { calcPlatformPrice } from '@/modules/stock/lib/pricing';
import type { PlatformSetting, ModuleKey, Lot } from '@/lib/types';

const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok Shop', shopee: 'Shopee', lazada: 'Lazada', line: 'LINE MyShop', storefront: 'หน้าร้าน',
};

const PLATFORM_COLORS: Record<string, string> = {
  tiktok: 'bg-surface-200 text-surface-700', shopee: 'bg-orange-100 text-orange-700',
  lazada: 'bg-blue-100 text-blue-700', line: 'bg-green-100 text-green-700', storefront: 'bg-surface-100 text-surface-700',
};

interface Props { canEdit: boolean; onNavigate?: (key: ModuleKey) => void }

export function PlatformsTab({ canEdit, onNavigate }: Props) {
  const [settings, setSettings] = useState<PlatformSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [savedAll, setSavedAll] = useState(false);
  const [error, setError] = useState('');
  const [priceUpdateMsg, setPriceUpdateMsg] = useState('');

  const recalcPricesForPlatform = async (platform: string, allSettings: PlatformSetting[]): Promise<number> => {
    if (platform === 'storefront') return 0;
    const priceField = `price_${platform}` as keyof Lot;
    const { data: lotData } = await supabase.from('lots').select('*');
    const lots = (lotData ?? []) as Lot[];
    if (lots.length === 0) return 0;

    const updates = lots
      .map((lot) => {
        const cost = Number(lot.cost_price) || 0;
        if (cost <= 0) return null;
        const newPrice = calcPlatformPrice({ costPrice: cost, platform: platform as 'storefront' | 'tiktok' | 'shopee' | 'lazada' | 'line', settings: allSettings });
        if (newPrice <= 0) return null;
        const currentPrice = Number(lot[priceField]) || 0;
        if (Math.abs(currentPrice - newPrice) < 0.01) return null;
        return { id: lot.id, [priceField]: newPrice } as { id: string; [k: string]: number };
      })
      .filter((u): u is { id: string; [k: string]: number } => u !== null);

    if (updates.length === 0) return 0;

    const batchSize = 50;
    for (let i = 0; i < updates.length; i += batchSize) {
      const batch = updates.slice(i, i + batchSize);
      await Promise.all(batch.map((u) => supabase.from('lots').update({ [priceField]: u[priceField] }).eq('id', u.id)));
    }
    return updates.length;
  };

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('platform_settings').select('*').order('platform');
    if (data) setSettings(data as PlatformSetting[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateField = (id: string, field: keyof PlatformSetting, value: string | boolean | number) => {
    setSettings(settings.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const saveOne = async (id: string) => {
    setSaving(id);
    setError('');
    const s = settings.find((x) => x.id === id);
    if (!s) { setSaving(null); return; }
    try {
      const { error: updErr } = await supabase.from('platform_settings').update({
        margin_percent: s.margin_percent,
        fee_percent: s.fee_percent,
        low_cost_threshold: s.low_cost_threshold,
        low_cost_margin_percent: s.low_cost_margin_percent,
        low_cost_fee_percent: s.low_cost_fee_percent,
        is_connected: s.is_connected,
      }).eq('id', id);
      if (updErr) throw updErr;
      const updatedCount = await recalcPricesForPlatform(s.platform, settings);
      await load();
      setSaved(id);
      if (updatedCount > 0) {
        setPriceUpdateMsg(`บันทึกสำเร็จ อัปเดตราคาสินค้า ${updatedCount} รายการเรียบร้อย`);
      } else {
        setPriceUpdateMsg('บันทึกสำเร็จ ไม่มีราคาที่ต้องอัปเดต');
      }
      setTimeout(() => { setSaved(null); setPriceUpdateMsg(''); }, 4000);
    } catch (err) {
      setError(`บันทึกไม่สำเร็จ: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`);
    } finally {
      setSaving(null);
    }
  };

  const saveAll = async () => {
    setSavingAll(true);
    setError('');
    try {
      for (const s of settings) {
        const { error: updErr } = await supabase.from('platform_settings').update({
          margin_percent: s.margin_percent,
          fee_percent: s.fee_percent,
          low_cost_threshold: s.low_cost_threshold,
          low_cost_margin_percent: s.low_cost_margin_percent,
          low_cost_fee_percent: s.low_cost_fee_percent,
          is_connected: s.is_connected,
        }).eq('id', s.id);
        if (updErr) throw updErr;
      }
      let totalUpdated = 0;
      for (const s of settings) {
        if (s.platform !== 'storefront' && s.is_connected) {
          totalUpdated += await recalcPricesForPlatform(s.platform, settings);
        }
      }
      await load();
      setSavedAll(true);
      if (totalUpdated > 0) {
        setPriceUpdateMsg(`บันทึกการตั้งค่าทั้งหมดสำเร็จ อัปเดตราคาสินค้า ${totalUpdated} รายการเรียบร้อย`);
      } else {
        setPriceUpdateMsg('บันทึกการตั้งค่าทั้งหมดสำเร็จ ไม่มีราคาที่ต้องอัปเดต');
      }
      setTimeout(() => { setSavedAll(false); setPriceUpdateMsg(''); }, 4000);
    } catch (err) {
      setError(`บันทึกไม่สำเร็จ: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`);
    } finally {
      setSavingAll(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>;
  }

  const onlinePlatforms = settings.filter((s) => s.platform !== 'storefront');

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center gap-2 rounded-card bg-error-50 px-4 py-3 text-sm text-error-700">
          <span>{error}</span>
        </div>
      )}
      {priceUpdateMsg && (
        <div className="flex items-center gap-2 rounded-card bg-success-50 px-4 py-3 text-sm text-success-700">
          <CheckCircle className="h-4 w-4 shrink-0" />
          <span>{priceUpdateMsg}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => onNavigate?.('branch_management')}
          className="flex items-center gap-2 rounded-pill bg-surface-soft px-4 py-2 text-sm font-medium text-surface-600 transition-colors duration-200 hover:bg-primary-50 hover:text-primary-700"
        >
          <Building2 className="h-4 w-4" /> จัดการสาขา
        </button>
        <button
          onClick={() => onNavigate?.('user_management')}
          className="flex items-center gap-2 rounded-pill bg-surface-soft px-4 py-2 text-sm font-medium text-surface-600 transition-colors duration-200 hover:bg-primary-50 hover:text-primary-700"
        >
          <Users className="h-4 w-4" /> จัดการผู้ใช้
        </button>
      </div>

      <p className="text-sm text-surface-500">
        ค่าเหล่านี้ใช้สำหรับคำนวณราคาออนไลน์อัตโนมัติในโมดูลสต็อกสินค้า
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {onlinePlatforms.map((s) => (
          <Card key={s.id} animate>
            <CardBody>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-pill text-sm font-bold ${PLATFORM_COLORS[s.platform]}`}>
                    {PLATFORM_LABEL[s.platform]?.slice(0, 2) ?? '??'}
                  </span>
                  <div>
                    <p className="font-display text-lg text-primary-900">{PLATFORM_LABEL[s.platform]}</p>
                    <Badge tone={s.is_connected ? 'success' : 'neutral'} dot>{s.is_connected ? 'เชื่อมต่อแล้ว' : 'ยังไม่เชื่อมต่อ'}</Badge>
                  </div>
                </div>
                {canEdit && (
                  <label className="flex items-center gap-2 text-sm text-surface-500">
                    <input
                      type="checkbox"
                      checked={s.is_connected}
                      onChange={(e) => updateField(s.id, 'is_connected', e.target.checked)}
                      className="rounded"
                    />
                    เชื่อมต่อกับ {PLATFORM_LABEL[s.platform]}
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-mono">Margin ขั้นต่ำ (%)</label>
                  <input
                    type="number"
                    value={s.margin_percent}
                    onChange={(e) => updateField(s.id, 'margin_percent', parseFloat(e.target.value) || 0)}
                    disabled={!canEdit}
                    className="input-field mt-1 text-sm"
                  />
                </div>
                <div>
                  <label className="label-mono">ค่าธรรมเนียมแพลตฟอร์ม (%)</label>
                  <input
                    type="number"
                    value={s.fee_percent}
                    onChange={(e) => updateField(s.id, 'fee_percent', parseFloat(e.target.value) || 0)}
                    disabled={!canEdit}
                    className="input-field mt-1 text-sm"
                  />
                </div>
                <div>
                  <label className="label-mono">Margin สินค้าต้นทุนต่ำ (%)</label>
                  <input
                    type="number"
                    value={s.low_cost_margin_percent}
                    onChange={(e) => updateField(s.id, 'low_cost_margin_percent', parseFloat(e.target.value) || 0)}
                    disabled={!canEdit}
                    className="input-field mt-1 text-sm"
                  />
                </div>
                <div>
                  <label className="label-mono">ค่าธรรมเนียมกลุ่มต่ำ (%)</label>
                  <input
                    type="number"
                    value={s.low_cost_fee_percent}
                    onChange={(e) => updateField(s.id, 'low_cost_fee_percent', parseFloat(e.target.value) || 0)}
                    disabled={!canEdit}
                    className="input-field mt-1 text-sm"
                  />
                </div>
                <div className="col-span-2">
                  <label className="label-mono">เกณฑ์ทุนต่ำ (บาท)</label>
                  <input
                    type="number"
                    value={s.low_cost_threshold}
                    onChange={(e) => updateField(s.id, 'low_cost_threshold', parseFloat(e.target.value) || 0)}
                    disabled={!canEdit}
                    className="input-field mt-1 text-sm"
                  />
                  <p className="mt-1 text-[10px] text-surface-400">สินค้าที่ต้นทุนต่ำกว่าค่านี้จะใช้ margin/fee ของกลุ่มต้นทุนต่ำ</p>
                </div>
              </div>

              {canEdit && (
                <div className="mt-4 flex justify-end">
                  <Button size="sm" onClick={() => saveOne(s.id)} loading={saving === s.id} leftIcon={<Save className="h-3.5 w-3.5" />}>
                    {saved === s.id ? 'บันทึกแล้ว' : 'บันทึก'}
                  </Button>
                </div>
              )}
            </CardBody>
          </Card>
        ))}
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={saveAll} loading={savingAll} leftIcon={<Save className="h-4 w-4" />}>
            {savedAll ? 'บันทึกการตั้งค่าทั้งหมดแล้ว' : 'บันทึกการตั้งค่าทั้งหมด'}
          </Button>
        </div>
      )}
    </div>
  );
}
