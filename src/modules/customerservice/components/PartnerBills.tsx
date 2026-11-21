import { useState, useEffect, useCallback, useMemo } from 'react';
import { Receipt, Plus, Undo2, Image as ImageIcon, Trash2, Clipboard, CheckSquare, Square, ArrowRight, CheckCircle, Loader } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, Modal } from '@/components/ui';
import type { PartnerBill, Product, Partner } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

type TimeFilter = '7d' | '30d' | 'custom' | 'all';
type BillTab = 'unpaid' | 'in_progress' | 'paid';

const WITHDRAW_TYPE_LABELS: Record<string, string> = {
  express_spx: 'ส่งด่วน SPX',
  express_food: 'ส่งด่วน FOOD',
  credit_partner: 'ขายรอวางบิล',
  buddy_credit: 'ขายบัดดี้รอวางบิล',
  cost_partner: 'ขายราคาทุน',
  storefront: 'ขายหน้าร้าน',
  online_tiktok: 'TikTok',
  online_shopee: 'Shopee',
  online_lazada: 'Lazada',
  online_line: 'LINE',
};

const CREDIT_WITHDRAW_TYPES = ['credit_partner', 'buddy_credit'];
const COST_WITHDRAW_TYPES = ['cost_partner'];
const PARTNER_BILL_WITHDRAW_TYPES = ['credit_partner', 'buddy_credit', 'cost_partner'];

const TAB_LABELS: Record<BillTab, string> = {
  unpaid: 'ค้างชำระ',
  in_progress: 'กำลังดำเนินการ',
  paid: 'ชำระแล้ว',
};

function calcBillTotal(unitPrice: number, qty: number, discType: string | null, discValue: number): number {
  const subtotal = unitPrice * qty;
  if (discType === 'percent') return subtotal * (1 - discValue / 100);
  return Math.max(0, subtotal - discValue);
}

export function PartnerBills() {
  const { activeBranch, access } = useAuth();
  const [bills, setBills] = useState<(PartnerBill & { product?: { brand: string | null; sku: string | null } | null })[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [billPartners, setBillPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [activeTab, setActiveTab] = useState<BillTab>('unpaid');
  const [partnerFilter, setPartnerFilter] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [movingStatus, setMovingStatus] = useState(false);

  const canEdit = access.customer_service === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('partner_bills').select('*, partner:partners(*), product:products(brand, sku)').order('created_at', { ascending: false }).limit(500);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setBills(data as (PartnerBill & { product?: { brand: string | null; sku: string | null } | null })[]);

    const { data: pData } = await supabase.from('partners').select('*').eq('is_active', true).order('name');
    if (pData) setPartners(pData as Partner[]);

    const { data: billPartnerData } = await supabase.from('partners').select('*').eq('is_active', true).eq('is_credit_partner', true).order('name');
    if (billPartnerData) setBillPartners(billPartnerData as Partner[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  // Reset selection when tab changes
  useEffect(() => { setSelectedIds(new Set()); }, [activeTab]);

  const copyCode = async (code: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await navigator.clipboard.writeText(code);
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const partnerBills = useMemo(() => bills.filter((b) => PARTNER_BILL_WITHDRAW_TYPES.includes(b.withdraw_type ?? '')), [bills]);

  // Get brands that actually have partner bills in the current tab
  const availableBrands = useMemo(() => {
    const brands = new Set<string>();
    for (const b of partnerBills) {
      const inTab = activeTab === 'unpaid' ? (b.bill_status === 'unpaid' || (!b.bill_status && !b.is_billed)) : b.bill_status === activeTab;
      if (inTab && b.product?.brand) brands.add(b.product.brand);
    }
    return Array.from(brands).sort();
  }, [partnerBills, activeTab]);

  const filtered = useMemo(() => {
    let list = partnerBills;
    // Status filter
    if (activeTab === 'unpaid') list = list.filter((b) => b.bill_status === 'unpaid' || (!b.bill_status && !b.is_billed));
    else if (activeTab === 'in_progress') list = list.filter((b) => b.bill_status === 'in_progress');
    else list = list.filter((b) => b.bill_status === 'paid' || b.is_billed);

    if (partnerFilter !== 'all') {
      if (partnerFilter === 'none') list = list.filter((b) => !b.partner_id);
      else list = list.filter((b) => b.partner_id === partnerFilter);
    }
    if (brandFilter !== 'all') {
      list = list.filter((b) => (b.product?.brand ?? '') === brandFilter);
    }
    if (timeFilter === '7d') {
      const start = new Date(); start.setDate(start.getDate() - 7);
      list = list.filter((b) => new Date(b.created_at) >= start);
    } else if (timeFilter === '30d') {
      const start = new Date(); start.setDate(start.getDate() - 30);
      list = list.filter((b) => new Date(b.created_at) >= start);
    } else if (timeFilter === 'custom') {
      if (customStart) {
        const s = new Date(customStart); s.setHours(0, 0, 0, 0);
        list = list.filter((b) => new Date(b.created_at) >= s);
      }
      if (customEnd) {
        const e = new Date(customEnd); e.setHours(23, 59, 59, 999);
        list = list.filter((b) => new Date(b.created_at) <= e);
      }
    }
    return list;
  }, [partnerBills, activeTab, partnerFilter, brandFilter, timeFilter, customStart, customEnd]);

  const unpaidTotal = useMemo(() => partnerBills.filter((b) => b.bill_status === 'unpaid' || (!b.bill_status && !b.is_billed)).reduce((s, b) => s + Number(b.total_amount), 0), [partnerBills]);
  const inProgressTotal = useMemo(() => partnerBills.filter((b) => b.bill_status === 'in_progress').reduce((s, b) => s + Number(b.total_amount), 0), [partnerBills]);
  const paidTotal = useMemo(() => partnerBills.filter((b) => b.bill_status === 'paid' || b.is_billed).reduce((s, b) => s + Number(b.total_amount), 0), [partnerBills]);

  const getPartnerName = (b: PartnerBill): string => {
    if (b.partner) return b.partner.name;
    return b.partner === 'buddy' ? 'Buddy' : b.partner === 'nike' ? 'Nikke' : 'อื่นๆ';
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const moveSelectedToInProgress = async () => {
    if (selectedIds.size === 0) return;
    setMovingStatus(true);
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      await supabase.from('partner_bills').update({ bill_status: 'in_progress' }).eq('id', id);
    }
    setSelectedIds(new Set());
    setMovingStatus(false);
    load();
  };

  const moveSelectedToPaid = async () => {
    if (selectedIds.size === 0) return;
    setMovingStatus(true);
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      await supabase.from('partner_bills').update({ bill_status: 'paid', is_billed: true, billed_at: new Date().toISOString() }).eq('id', id);
    }
    setSelectedIds(new Set());
    setMovingStatus(false);
    load();
  };

  const markPaid = async (bill: PartnerBill) => {
    const { error } = await supabase.from('partner_bills').update({ bill_status: 'paid', is_billed: true, billed_at: new Date().toISOString() }).eq('id', bill.id);
    if (error) { console.error('markPaid error:', error); return; }
    await supabase.rpc('log_audit', {
      p_table_name: 'partner_bills', p_record_id: bill.id, p_action: 'update',
      p_old_value: JSON.stringify(bill), p_new_value: JSON.stringify({ bill_status: 'paid', is_billed: true }),
    });
    load();
  };

  const moveToInProgress = async (bill: PartnerBill) => {
    const { error } = await supabase.from('partner_bills').update({ bill_status: 'in_progress' }).eq('id', bill.id);
    if (error) { console.error('moveToInProgress error:', error); return; }
    load();
  };

  const undoPaid = async (bill: PartnerBill) => {
    const { error } = await supabase.from('partner_bills').update({ bill_status: 'in_progress', is_billed: false, billed_at: null }).eq('id', bill.id);
    if (error) { console.error('undoBilled error:', error); return; }
    await supabase.rpc('log_audit', {
      p_table_name: 'partner_bills', p_record_id: bill.id, p_action: 'update',
      p_old_value: JSON.stringify(bill), p_new_value: JSON.stringify({ bill_status: 'in_progress', is_billed: false }),
    });
    load();
  };

  const handleDelete = async (bill: PartnerBill) => {
    if (!confirm('ลบบิลนี้?')) return;
    const { error } = await supabase.from('partner_bills').delete().eq('id', bill.id);
    if (error) { console.error('delete error:', error); return; }
    await supabase.rpc('log_audit', {
      p_table_name: 'partner_bills', p_record_id: bill.id, p_action: 'delete',
      p_old_value: JSON.stringify(bill), p_new_value: null,
    });
    load();
  };

  return (
    <div className="space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="บิลค้างชำระ" value={`฿${unpaidTotal.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Receipt className="h-5 w-5" />} animate />
        <StatCard label="กำลังดำเนินการ" value={`฿${inProgressTotal.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Loader className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="บิลชำระแล้ว" value={`฿${paidTotal.toLocaleString('th-TH', { maximumFractionDigits: 0 })}`} icon={<Receipt className="h-5 w-5" />} animate />
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-pill bg-surface-soft p-1">
          {(['unpaid', 'in_progress', 'paid'] as BillTab[]).map((t) => (
            <button key={t} onClick={() => setActiveTab(t)}
              className={`rounded-pill px-4 py-1.5 text-xs font-medium transition ${activeTab === t ? 'bg-primary-900 text-primary-50' : 'text-surface-600 hover:text-primary-700'}`}>
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={partnerFilter} onChange={(e) => setPartnerFilter(e.target.value)} className="input-field w-40 text-xs">
            <option value="all">พาร์ทเนอร์ทั้งหมด</option>
            {billPartners.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="input-field w-36 text-xs">
            <option value="all">แบรนด์ทั้งหมด</option>
            {availableBrands.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value as TimeFilter)} className="input-field w-36 text-xs">
            <option value="all">ทั้งหมด</option>
            <option value="7d">7 วันล่าสุด</option>
            <option value="30d">30 วันล่าสุด</option>
            <option value="custom">กำหนดเอง</option>
          </select>
          {timeFilter === 'custom' && (
            <div className="flex items-center gap-1">
              <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="input-field w-36 text-xs" placeholder="วันที่เริ่ม" />
              <span className="text-xs text-surface-400">—</span>
              <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="input-field w-36 text-xs" placeholder="วันที่สิ้นสุด" />
            </div>
          )}
          {canEdit && (
            <Button size="sm" onClick={() => setShowForm(true)} leftIcon={<Plus className="h-4 w-4" />}>เพิ่มบิล</Button>
          )}
        </div>
      </div>

      {/* Multi-select action bar */}
      {selectedIds.size > 0 && canEdit && (
        <div className="flex items-center justify-between rounded-card bg-primary-50 p-3">
          <span className="text-sm text-primary-700">เลือก {selectedIds.size} รายการ</span>
          <div className="flex gap-2">
            <Button size="sm" variant="tertiary" onClick={() => setSelectedIds(new Set())}>ล้าง</Button>
            {activeTab === 'unpaid' && (
              <Button size="sm" variant="secondary" onClick={moveSelectedToInProgress} loading={movingStatus} leftIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                ย้ายไปกำลังดำเนินการ
              </Button>
            )}
            {activeTab === 'in_progress' && (
              <Button size="sm" variant="secondary" onClick={moveSelectedToPaid} loading={movingStatus} leftIcon={<CheckCircle className="h-3.5 w-3.5" />}>
                ทำเครื่องหมายชำระแล้ว
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Copied toast */}
      {copiedCode && (
        <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-pill bg-primary-900 px-4 py-2 text-sm text-primary-50 shadow-lg">
          คัดลอกแล้ว: {copiedCode}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /></div>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Receipt className="h-8 w-8" />} title={`ไม่มีบิล${TAB_LABELS[activeTab]}`} /></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((b) => (
            <Card key={b.id} animate className={canEdit && (activeTab === 'unpaid' || activeTab === 'in_progress') ? 'cursor-pointer transition' : ''}>
              <CardBody
                onClick={canEdit && (activeTab === 'unpaid' || activeTab === 'in_progress') ? () => toggleSelect(b.id) : undefined}
                className={canEdit && (activeTab === 'unpaid' || activeTab === 'in_progress') ? (selectedIds.has(b.id) ? 'ring-2 ring-primary-500 rounded-card' : '') : ''}
              >
                <div className="flex items-start gap-3">
                  {canEdit && (activeTab === 'unpaid' || activeTab === 'in_progress') && (
                    <div className="mt-1 shrink-0 pointer-events-none">
                      {selectedIds.has(b.id) ? <CheckSquare className="h-4 w-4 text-primary-700" /> : <Square className="h-4 w-4 text-surface-300" />}
                    </div>
                  )}
                  {b.product_image_url ? (
                    <img src={b.product_image_url} alt={b.product_name ?? ''} className="h-14 w-14 rounded-card object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-card bg-surface-soft text-surface-300">
                      <ImageIcon className="h-6 w-6" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={CREDIT_WITHDRAW_TYPES.includes(b.withdraw_type ?? '') ? 'warning' : COST_WITHDRAW_TYPES.includes(b.withdraw_type ?? '') ? 'info' : 'neutral'}>
                        {getPartnerName(b)}
                      </Badge>
                      {b.lot_label && <Badge tone={b.lot_label === 'new' ? 'success' : 'warning'}>{b.lot_label === 'new' ? 'ต้นทุนใหม่' : 'ต้นทุนเก่า'}</Badge>}
                      {b.withdraw_type && WITHDRAW_TYPE_LABELS[b.withdraw_type] && (
                        <Badge tone={CREDIT_WITHDRAW_TYPES.includes(b.withdraw_type) ? 'warning' : 'neutral'}>{WITHDRAW_TYPE_LABELS[b.withdraw_type]}</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-medium text-primary-900 truncate">{b.product_name ?? '—'}</p>
                    {/* SKU with copy button */}
                    {(b.product_sku || b.product?.sku) && (
                      <div className="mt-0.5 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <span className="font-mono text-[11px] text-surface-500">{b.product_sku ?? b.product?.sku}</span>
                        <button onClick={(e) => copyCode((b.product_sku ?? b.product?.sku)!, e)} className="rounded p-0.5 text-surface-400 transition hover:bg-primary-50 hover:text-primary-700" title="คัดลอก SKU">
                          {copiedCode === (b.product_sku ?? b.product?.sku) ? <CheckCircle className="h-3 w-3 text-success-600" /> : <Clipboard className="h-3 w-3" />}
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-surface-400">{b.quantity} ชิ้น · ฿{Number(b.unit_price).toLocaleString('th-TH', { maximumFractionDigits: 0 })}/ชิ้น</p>
                    {b.discount_value > 0 && (
                      <p className="text-xs text-accent-600">ส่วนลด{b.discount_type === 'percent' ? ` ${b.discount_value}%` : ` ฿${Number(b.discount_value).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`}</p>
                    )}
                    <p className="font-display text-sm text-primary-900">฿{Number(b.total_amount).toLocaleString('th-TH', { maximumFractionDigits: 0 })}</p>
                    {b.bill_status === 'paid' && b.billed_at && <p className="text-xs text-success-600">ชำระแล้ว: {formatBangkokDate(b.billed_at)}</p>}
                  </div>
                </div>
                {canEdit && (
                  <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {activeTab === 'unpaid' && (
                      <Button size="sm" onClick={() => moveToInProgress(b)} leftIcon={<ArrowRight className="h-3.5 w-3.5" />}>เริ่มดำเนินการ</Button>
                    )}
                    {activeTab === 'in_progress' && (
                      <Button size="sm" onClick={() => markPaid(b)} leftIcon={<CheckCircle className="h-3.5 w-3.5" />}>ทำเครื่องหมายชำระแล้ว</Button>
                    )}
                    {activeTab === 'paid' && (
                      <Button size="sm" variant="tertiary" onClick={() => undoPaid(b)} leftIcon={<Undo2 className="h-3.5 w-3.5" />}>ยกเลิกการชำระ</Button>
                    )}
                    <button onClick={() => handleDelete(b)} className="rounded-pill p-2 text-surface-400 hover:bg-error-50 hover:text-error-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      {showForm && <BillFormModal partners={partners} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}
    </div>
  );
}

interface BillFormModalProps {
  partners: Partner[];
  onClose: () => void;
  onSaved: () => void;
}

function BillFormModal({ partners, onClose, onSaved }: BillFormModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [partnerId, setPartnerId] = useState('');
  const [withdrawType, setWithdrawType] = useState<'credit_partner' | 'cost_partner'>('credit_partner');
  const [productId, setProductId] = useState('');
  const [productImageUrl, setProductImageUrl] = useState('');
  const [lotLabel, setLotLabel] = useState<'old' | 'new' | ''>('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('0');

  const creditPartners = partners.filter((p) => p.is_credit_partner);
  const costPartners = partners.filter((p) => p.is_cost_partner);
  const availablePartners = withdrawType === 'credit_partner' ? creditPartners : costPartners;

  useEffect(() => {
    let q = supabase.from('products').select('*').eq('status', 'active').order('name').limit(200);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    q.then(({ data }) => { if (data) setProducts(data as Product[]); });
  }, [activeBranch]);

  const totalAmount = calcBillTotal(
    parseFloat(unitPrice) || 0,
    parseInt(quantity) || 0,
    discountType,
    parseFloat(discountValue) || 0,
  );

  const submit = async () => {
    if (!activeBranch) { setError('ไม่ได้เลือกสาขา'); return; }
    if (!partnerId) { setError('เลือกพาร์ทเนอร์'); return; }
    setSaving(true);
    setError('');
    try {
      const product = products.find((p) => p.id === productId);
      const { error: insErr } = await supabase.from('partner_bills').insert({
        partner: 'other',
        partner_id: partnerId,
        product_id: productId || null,
        product_name: product?.name ?? null,
        product_sku: product?.sku ?? null,
        product_image_url: productImageUrl || (product?.image_url ?? null),
        lot_label: lotLabel || null,
        quantity: parseInt(quantity) || 0,
        unit_price: parseFloat(unitPrice) || 0,
        discount_type: discountType,
        discount_value: parseFloat(discountValue) || 0,
        total_amount: totalAmount,
        branch_id: activeBranch.id,
        withdraw_type: withdrawType,
        bill_status: 'unpaid',
      });
      if (insErr) throw insErr;

      const qty = parseInt(quantity) || 0;
      if (productId && qty > 0) {
        let lq = supabase.from('lots').select('id, quantity').eq('product_id', productId).gt('quantity', 0).order('created_at', { ascending: true }).limit(1);
        if (activeBranch) lq = lq.eq('branch_id', activeBranch.id);
        const { data: lotData } = await lq;
        if (lotData && lotData.length > 0) {
          const lot = lotData[0] as { id: string; quantity: number };
          await supabase.from('lots').update({ quantity: Math.max(0, lot.quantity - qty) }).eq('id', lot.id);
          const partnerName = partners.find((p) => p.id === partnerId)?.name ?? 'พาร์ทเนอร์';
          await supabase.from('stock_movements').insert({
            product_id: productId,
            lot_id: lot.id,
            branch_id: activeBranch.id,
            movement_type: 'withdraw',
            quantity: -qty,
            unit_cost: parseFloat(unitPrice) || 0,
            reason: `${withdrawType === 'credit_partner' ? 'ขายรอวางบิล' : 'ขายราคาทุน'} - ${partnerName}`,
            reference_type: 'partner_bill',
            created_by: null,
          });
        }
      }

      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal open onClose={onClose} title="เพิ่มบิลพาร์ทเนอร์"
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}>
      <div className="space-y-4">
        {error && <div className="rounded-card bg-error-50 p-3 text-sm text-error-700">{error}</div>}
        <div>
          <label className="label-mono">ประเภทบิล</label>
          <div className="mt-1 flex rounded-pill bg-surface-100 p-0.5">
            <button
              onClick={() => { setWithdrawType('credit_partner'); setPartnerId(''); }}
              className={`flex-1 rounded-pill px-3 py-1.5 text-xs font-medium transition ${withdrawType === 'credit_partner' ? 'bg-primary-900 text-primary-50' : 'text-surface-500'}`}
            >ขายรอวางบิล</button>
            <button
              onClick={() => { setWithdrawType('cost_partner'); setPartnerId(''); }}
              className={`flex-1 rounded-pill px-3 py-1.5 text-xs font-medium transition ${withdrawType === 'cost_partner' ? 'bg-primary-900 text-primary-50' : 'text-surface-500'}`}
            >ขายราคาทุน</button>
          </div>
        </div>
        <div>
          <label className="label-mono">พาร์ทเนอร์</label>
          <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} className="input-field mt-1">
            <option value="">เลือกพาร์ทเนอร์...</option>
            {availablePartners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label-mono">ป้ายล็อต</label>
          <select value={lotLabel} onChange={(e) => setLotLabel(e.target.value as 'old' | 'new' | '')} className="input-field mt-1">
            <option value="">ไม่ระบุ</option>
            <option value="old">ต้นทุนเก่า</option>
            <option value="new">ต้นทุนใหม่</option>
          </select>
        </div>
        <div>
          <label className="label-mono">สินค้า</label>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="input-field mt-1">
            <option value="">เลือกสินค้า...</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label-mono">รูปสินค้า (URL)</label>
          <input type="text" value={productImageUrl} onChange={(e) => setProductImageUrl(e.target.value)} className="input-field mt-1" placeholder="https://..." />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">จำนวน</label>
            <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input-field mt-1" min="0" />
          </div>
          <div>
            <label className="label-mono">ราคา/หน่วย</label>
            <input type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="label-mono">ประเภทส่วนลด</label>
            <div className="mt-1 flex rounded-pill bg-surface-100 p-0.5">
              <button
                onClick={() => setDiscountType('percent')}
                className={`flex-1 rounded-pill px-2 py-1.5 text-xs font-medium transition ${discountType === 'percent' ? 'bg-primary-900 text-primary-50' : 'text-surface-500'}`}
              >%</button>
              <button
                onClick={() => setDiscountType('fixed')}
                className={`flex-1 rounded-pill px-2 py-1.5 text-xs font-medium transition ${discountType === 'fixed' ? 'bg-primary-900 text-primary-50' : 'text-surface-500'}`}
              >฿</button>
            </div>
          </div>
          <div>
            <label className="label-mono">ส่วนลด{discountType === 'percent' ? ' (%)' : ' (บาท)'}</label>
            <input type="number" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="input-field mt-1" min="0" />
          </div>
          <div>
            <label className="label-mono">รวม</label>
            <p className="font-display text-lg text-primary-900 mt-1">฿{totalAmount.toLocaleString('th-TH', { maximumFractionDigits: 0 })}</p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
