import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Users, Search, Plus, Phone, ShoppingBag, TrendingUp, Star, Mail, MapPin, MessageSquare, Crown, Award, Flame, X, Camera, Trash2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { EmptyState, Modal, Button } from '@/components/ui';
import type { OnlineCustomer, OnlineOrder, OnlineOrderItem } from '@/lib/types';
import { formatBangkokDate } from '@/lib/timezone';

type SortKey = 'name' | 'spent' | 'orders' | 'recent';

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'ชื่อ' },
  { key: 'spent', label: 'ยอดใช้จ่าย' },
  { key: 'orders', label: 'จำนวนออเดอร์' },
  { key: 'recent', label: 'ล่าสุด' },
];

function getTierBadge(orderCount: number) {
  if (orderCount >= 50) return { icon: Crown, label: 'VIP' };
  if (orderCount >= 20) return { icon: Award, label: 'Gold' };
  if (orderCount >= 5) return { icon: Flame, label: 'Silver' };
  return null;
}

const fmtBaht = (v: number) => `฿${Number(v).toLocaleString('th-TH', { maximumFractionDigits: 0 })}`;

export function OnlineCustomers() {
  const { activeBranch, access } = useAuth();
  const [customers, setCustomers] = useState<OnlineCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('recent');
  const [showForm, setShowForm] = useState(false);
  const [editCustomer, setEditCustomer] = useState<OnlineCustomer | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<OnlineCustomer | null>(null);
  const [detailOrders, setDetailOrders] = useState<(OnlineOrder & { items?: OnlineOrderItem[] })[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canEdit = access.online === 'full';

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('online_customers').select('*').order('name').limit(200);
    if (activeBranch) q = q.eq('branch_id', activeBranch.id);
    const { data } = await q;
    if (data) setCustomers(data as OnlineCustomer[]);
    setLoading(false);
  }, [activeBranch]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    let list = customers;
    if (search) {
      const s = search.toLowerCase();
      list = list.filter((c) =>
        c.name.toLowerCase().includes(s) ||
        (c.phone ?? '').includes(search) ||
        (c.platform_username ?? '').toLowerCase().includes(s)
      );
    }
    list = [...list];
    switch (sortBy) {
      case 'name': list.sort((a, b) => a.name.localeCompare(b.name, 'th')); break;
      case 'spent': list.sort((a, b) => Number(b.total_spent) - Number(a.total_spent)); break;
      case 'orders': list.sort((a, b) => b.order_count - a.order_count); break;
      case 'recent': list.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()); break;
    }
    return list;
  }, [customers, search, sortBy]);

  const totalSpent = useMemo(() => customers.reduce((s, c) => s + Number(c.total_spent), 0), [customers]);
  const totalOrders = useMemo(() => customers.reduce((s, c) => s + c.order_count, 0), [customers]);
  const avgOrderValue = totalOrders > 0 ? totalSpent / totalOrders : 0;
  const vipCount = useMemo(() => customers.filter((c) => c.order_count >= 20).length, [customers]);

  const openDetail = async (customer: OnlineCustomer) => {
    setDetailCustomer(customer);
    setDetailLoading(true);
    const { data } = await supabase
      .from('online_orders')
      .select('*, items:online_order_items(*)')
      .eq('customer_id', customer.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) setDetailOrders(data as (OnlineOrder & { items?: OnlineOrderItem[] })[]);
    setDetailLoading(false);
  };

  const deleteCustomer = async (customer: OnlineCustomer) => {
    if (!window.confirm(`ยืนยันลบลูกค้า "${customer.name}" หรือไม่? ประวัติออเดอร์จะยังคงอยู่ แต่จะไม่ผูกกับชื่อลูกค้านี้`)) return;

    setDeletingId(customer.id);
    const { error } = await supabase.from('online_customers').delete().eq('id', customer.id);
    if (error) {
      window.alert(`ลบลูกค้าไม่สำเร็จ: ${error.message}`);
    } else {
      setCustomers((prev) => prev.filter((item) => item.id !== customer.id));
      if (detailCustomer?.id === customer.id) setDetailCustomer(null);
    }
    setDeletingId(null);
  };

  const platformLabel = (p: string | null) =>
    p === 'tiktok' ? 'TikTok' : p === 'shopee' ? 'Shopee' : p === 'lazada' ? 'Lazada' : p === 'line' ? 'LINE' : 'อื่นๆ';

  const bestProduct = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const o of detailOrders) {
      for (const item of o.items ?? []) {
        counts[item.product_name] = (counts[item.product_name] ?? 0) + item.quantity;
      }
    }
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return entries[0] ? entries[0][0] : null;
  }, [detailOrders]);

  const detailTotalSpent = detailOrders.reduce((s, o) => s + Number(o.total_amount), 0);

  return (
    <div className="space-y-6">
      {/* Summary stats — hero card first */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Hero: avg order value */}
        <div
          className="flex flex-col justify-between rounded-[16px] p-4 text-white"
          style={{ background: 'linear-gradient(135deg, #06C755 0%, #05A847 100%)', boxShadow: '0 4px 16px rgba(6,199,85,0.25)' }}
        >
          <div className="flex items-center justify-between">
            <span style={{ fontSize: '12px', fontWeight: 600, opacity: 0.9 }}>ออเดอร์เฉลี่ย/คน</span>
            <ShoppingBag className="h-5 w-5" style={{ opacity: 0.9 }} />
          </div>
          <span style={{ fontSize: '24px', fontWeight: 700, marginTop: '8px' }}>{fmtBaht(avgOrderValue)}</span>
        </div>
        <StatBox icon={<Users className="h-5 w-5" />} label="ลูกค้าทั้งหมด" value={String(customers.length)} />
        <StatBox icon={<TrendingUp className="h-5 w-5" />} label="ยอดใช้จ่ายรวม" value={fmtBaht(totalSpent)} />
        <StatBox icon={<Crown className="h-5 w-5" />} label="ลูกค้า VIP" value={String(vipCount)} />
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--ink-3)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-sm"
            style={{
              width: '100%',
              borderRadius: '12px',
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              padding: '8px 12px 8px 36px',
              color: 'var(--ink)',
              fontSize: '13px',
              outline: 'none',
            }}
            placeholder="ค้นหาลูกค้า..."
          />
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs" style={{ color: 'var(--ink-3)' }}>เรียงตาม</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="text-sm"
              style={{ borderRadius: '10px', border: '1px solid var(--line)', background: 'var(--surface)', padding: '6px 10px', color: 'var(--ink)', width: '120px' }}
            >
              {SORT_OPTIONS.map((opt) => <option key={opt.key} value={opt.key}>{opt.label}</option>)}
            </select>
          </div>
          {canEdit && (
            <button
              onClick={() => { setEditCustomer(null); setShowForm(true); }}
              className="flex items-center gap-1.5 rounded-[12px] px-3 py-2 text-sm font-semibold text-white transition hover:opacity-90"
              style={{ background: '#06C755' }}
            >
              <Plus className="h-4 w-4" />
              เพิ่มลูกค้า
            </button>
          )}
        </div>
      </div>

      {/* Customer grid */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: '#06C755', borderTopColor: 'transparent' }} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[16px] p-8" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
          <EmptyState icon={<Users className="h-8 w-8" />} title="ยังไม่มีลูกค้า" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((c) => {
            const tier = getTierBadge(c.order_count);
            const TierIcon = tier?.icon;
            return (
              <div
                key={c.id}
                className="rounded-[16px] p-4"
                style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    <div className="relative flex h-11 w-11 items-center justify-center rounded-full" style={{ background: '#E7F7EE' }}>
                      <span className="text-sm font-bold" style={{ color: '#05A847' }}>{c.name.charAt(0).toUpperCase()}</span>
                      {tier && TierIcon && (
                        <div className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
                          <TierIcon className="h-3 w-3" style={{ color: tier.label === 'VIP' ? '#06C755' : tier.label === 'Gold' ? '#2FA86B' : 'var(--ink-2)' }} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold" style={{ color: 'var(--ink)' }}>{c.name}</p>
                      {c.phone && (
                        <p className="flex items-center gap-1 text-xs font-mono" style={{ color: 'var(--ink-2)' }}>
                          <Phone className="h-3 w-3" /> {c.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {c.platform && (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          background: c.platform === 'line' ? '#E7F7EE' : '#FDECE0',
                          color: c.platform === 'line' ? '#2FA86B' : '#E35D25',
                        }}
                      >
                        {platformLabel(c.platform)}
                      </span>
                    )}
                    {tier && (
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--bg)', color: 'var(--ink-2)' }}>
                        {tier.label}
                      </span>
                    )}
                  </div>
                </div>

                {/* Stats row */}
                <div className="mt-3 flex items-center justify-between rounded-[12px] px-3 py-2" style={{ background: 'var(--bg)' }}>
                  <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--ink-2)' }}>
                    <ShoppingBag className="h-3 w-3" /> {c.order_count} ออเดอร์
                  </span>
                  <span className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{fmtBaht(Number(c.total_spent))}</span>
                </div>

                {/* Action links */}
                <div className="mt-3 flex gap-3">
                  <button onClick={() => openDetail(c)} className="text-xs font-semibold transition hover:opacity-70" style={{ color: '#06C755' }}>
                    รายละเอียด
                  </button>
                  {canEdit && (
                    <>
                      <button onClick={() => { setEditCustomer(c); setShowForm(true); }} className="text-xs font-semibold transition hover:opacity-70" style={{ color: '#06C755' }}>
                        แก้ไข
                      </button>
                      <button
                        onClick={() => deleteCustomer(c)}
                        disabled={deletingId === c.id}
                        className="flex items-center gap-1 text-xs font-semibold transition hover:opacity-70 disabled:opacity-50"
                        style={{ color: '#E0554F' }}
                      >
                        <Trash2 className="h-3 w-3" />
                        {deletingId === c.id ? 'กำลังลบ...' : 'ลบ'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Customer form modal */}
      {showForm && (
        <CustomerFormModal
          editCustomer={editCustomer}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); load(); }}
        />
      )}

      {/* Customer detail modal */}
      {detailCustomer && (
        <CustomerDetailModal
          customer={detailCustomer}
          orders={detailOrders}
          loading={detailLoading}
          bestProduct={bestProduct}
          detailTotalSpent={detailTotalSpent}
          platformLabel={platformLabel}
          onClose={() => setDetailCustomer(null)}
        />
      )}
    </div>
  );
}

function StatBox({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex flex-col justify-between rounded-[16px] p-4" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
      <div className="flex items-center justify-between">
        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-2)' }}>{label}</span>
        <span style={{ color: 'var(--ink-3)' }}>{icon}</span>
      </div>
      <span style={{ fontSize: '24px', fontWeight: 700, color: 'var(--ink)', marginTop: '8px' }}>{value}</span>
    </div>
  );
}

// ---- Customer Detail Modal ----

interface CustomerDetailModalProps {
  customer: OnlineCustomer;
  orders: (OnlineOrder & { items?: OnlineOrderItem[] })[];
  loading: boolean;
  bestProduct: string | null;
  detailTotalSpent: number;
  platformLabel: (p: string | null) => string;
  onClose: () => void;
}

function CustomerDetailModal({ customer, orders, loading, bestProduct, detailTotalSpent, platformLabel, onClose }: CustomerDetailModalProps) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center backdrop-blur-[3px] sm:items-center sm:p-4"
      style={{ background: 'rgba(0, 0, 0, 0.4)' }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[28px] animate-fade-in-up sm:rounded-[28px]"
        style={{ background: 'var(--surface)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Orange gradient banner */}
        <div
          className="relative px-6 pt-6 pb-12"
          style={{ background: 'linear-gradient(135deg, #06C755 0%, #05A847 100%)' }}
        >
          <button
            onClick={onClose}
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full transition hover:bg-white/20"
            style={{ color: 'var(--surface)' }}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Avatar overlapping banner */}
        <div className="px-6 -mt-10">
          <div className="flex items-end justify-between">
            <div className="relative">
              <div
                className="flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold"
                style={{ background: '#E7F7EE', color: '#05A847', border: '4px solid var(--surface)' }}
              >
                {customer.name.charAt(0).toUpperCase()}
              </div>
              <div
                className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full"
                style={{ background: 'var(--ink)', border: '2px solid var(--surface)' }}
              >
                <Camera className="h-3 w-3" style={{ color: 'var(--surface)' }} />
              </div>
            </div>
            {/* Platform badge */}
            <span
              className="rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                background: customer.platform === 'line' ? '#E7F7EE' : '#FDECE0',
                color: customer.platform === 'line' ? '#2FA86B' : '#E35D25',
              }}
            >
              {platformLabel(customer.platform)}
            </span>
          </div>

          {/* Name + phone */}
          <div className="mt-3">
            <h3 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--ink)' }}>{customer.name}</h3>
            {customer.phone && (
              <p className="mt-0.5 flex items-center gap-1.5 text-sm font-mono" style={{ color: 'var(--ink-2)' }}>
                <Phone className="h-3.5 w-3.5" /> {customer.phone}
              </p>
            )}
          </div>
        </div>

        {/* Stats — 3 boxes */}
        <div className="mt-5 grid grid-cols-3 gap-3 px-6">
          <div className="rounded-[14px] p-3" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
            <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--ink-2)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>ยอดใช้จ่ายรวม</span>
            <p style={{ fontSize: '18px', fontWeight: 700, color: 'var(--ink)', marginTop: '4px' }}>{fmtBaht(detailTotalSpent)}</p>
          </div>
          <div className="rounded-[14px] p-3" style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}>
            <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--ink-2)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>จำนวนออเดอร์</span>
            <p style={{ fontSize: '18px', fontWeight: 700, color: 'var(--ink)', marginTop: '4px' }}>{orders.length}</p>
          </div>
              <div className="rounded-[14px] p-3" style={{ background: '#E7F7EE' }}>
            <span style={{ fontSize: '10px', fontWeight: 600, color: '#2FA86B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>สินค้าขายดี</span>
            <p style={{ fontSize: '13px', fontWeight: 700, color: '#2FA86B', marginTop: '4px', lineHeight: 1.3 }}>{bestProduct ?? '—'}</p>
          </div>
        </div>

        {/* Contact info card */}
        <div className="mt-4 mx-6 rounded-[14px] p-4 space-y-2" style={{ background: 'var(--bg)' }}>
          {customer.phone && (
            <p className="flex items-center gap-2 text-xs" style={{ color: 'var(--ink-2)' }}>
              <Phone className="h-3.5 w-3.5" style={{ color: 'var(--ink-3)' }} /> {customer.phone}
            </p>
          )}
          {customer.email && (
            <p className="flex items-center gap-2 text-xs" style={{ color: 'var(--ink-2)' }}>
              <Mail className="h-3.5 w-3.5" style={{ color: 'var(--ink-3)' }} /> {customer.email}
            </p>
          )}
          {customer.platform_username && (
            <p className="flex items-center gap-2 text-xs" style={{ color: 'var(--ink-2)' }}>
              <MessageSquare className="h-3.5 w-3.5" style={{ color: 'var(--ink-3)' }} /> {platformLabel(customer.platform)} · {customer.platform_username}
            </p>
          )}
          {customer.address && (
            <p className="flex items-start gap-2 text-xs" style={{ color: 'var(--ink-2)' }}>
              <MapPin className="h-3.5 w-3.5 mt-0.5" style={{ color: 'var(--ink-3)' }} /> {customer.address}
            </p>
          )}
        </div>

        {/* Order history */}
        <div className="mt-5 px-6 pb-6">
          <h4 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--ink)', marginBottom: '12px' }}>ประวัติออเดอร์</h4>
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: '#06C755', borderTopColor: 'transparent' }} />
            </div>
          ) : orders.length === 0 ? (
            <EmptyState icon={<ShoppingBag className="h-6 w-6" />} title="ยังไม่มีออเดอร์" />
          ) : (
            <div className="space-y-2">
              {orders.map((o) => (
                <div key={o.id} className="rounded-[14px] p-3" style={{ background: 'var(--bg)' }}>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>{o.order_number}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--ink-3)' }}>{formatBangkokDate(o.created_at)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{fmtBaht(Number(o.total_amount))}</p>
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold mt-1"
                        style={{
                          background: o.status === 'completed' ? '#E7F7EE' : o.status === 'cancelled' ? '#FCEEED' : '#FDECE0',
                          color: o.status === 'completed' ? '#2FA86B' : o.status === 'cancelled' ? '#E0554F' : '#E35D25',
                        }}
                      >
                        {o.status === 'completed' && <span className="h-1.5 w-1.5 rounded-full" style={{ background: '#2FA86B' }} />}
                        {o.status === 'completed' ? 'สำเร็จ' : o.status === 'cancelled' ? 'ยกเลิก' : o.status === 'shipped' ? 'จัดส่งแล้ว' : o.status === 'to_ship' ? 'รอจัดส่ง' : o.status === 'returned' ? 'คืนสินค้า' : 'รอดำเนินการ'}
                      </span>
                    </div>
                  </div>
                  {o.items && o.items.length > 0 && (
                    <div className="mt-2 pt-2" style={{ borderTop: '1px solid var(--line)' }}>
                      {o.items.map((item) => (
                        <div key={item.id} className="flex justify-between text-xs" style={{ color: 'var(--ink-2)' }}>
                          <span>{item.product_name} ×{item.quantity}</span>
                          <span className="font-mono">{fmtBaht(Number(item.subtotal))}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- Customer Form Modal ----

interface CustomerFormModalProps {
  editCustomer: OnlineCustomer | null;
  onClose: () => void;
  onSaved: () => void;
}

function CustomerFormModal({ editCustomer, onClose, onSaved }: CustomerFormModalProps) {
  const { activeBranch } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(editCustomer?.name ?? '');
  const [phone, setPhone] = useState(editCustomer?.phone ?? '');
  const [email, setEmail] = useState(editCustomer?.email ?? '');
  const [platform, setPlatform] = useState<OnlineCustomer['platform']>(editCustomer?.platform ?? 'line');
  const [platformUsername, setPlatformUsername] = useState(editCustomer?.platform_username ?? '');
  const [address, setAddress] = useState(editCustomer?.address ?? '');
  const [notes, setNotes] = useState(editCustomer?.notes ?? '');

  const submit = async () => {
    if (!name) { setError('กรุณากรอกชื่อ'); return; }
    setSaving(true);
    setError('');
    try {
      const payload = {
        name,
        phone: phone || null,
        email: email || null,
        platform,
        platform_username: platformUsername || null,
        address: address || null,
        notes: notes || null,
        branch_id: activeBranch?.id ?? null,
      };
      if (editCustomer) {
        const { error: updErr } = await supabase.from('online_customers').update(payload).eq('id', editCustomer.id);
        if (updErr) throw updErr;
        await supabase.rpc('log_audit', {
          p_table_name: 'online_customers',
          p_record_id: editCustomer.id,
          p_action: 'update',
          p_old_value: JSON.stringify(editCustomer),
          p_new_value: JSON.stringify(payload),
        });
      } else {
        const { error: insErr } = await supabase.from('online_customers').insert(payload);
        if (insErr) throw insErr;
      }
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เกิดข้อผิดพลาด');
    }
    setSaving(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editCustomer ? 'แก้ไขลูกค้า' : 'เพิ่มลูกค้า'}
      footer={<><Button variant="tertiary" onClick={onClose}>ยกเลิก</Button><Button onClick={submit} loading={saving}>บันทึก</Button></>}
    >
      <div className="space-y-4">
        {error && <div className="rounded-lg p-3 text-sm" style={{ background: '#FCEEED', color: '#E0554F' }}>{error}</div>}
        <div>
          <label className="label-mono">ชื่อ *</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field mt-1" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">เบอร์โทร</label>
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">อีเมล</label>
            <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label-mono">แพลตฟอร์ม</label>
            <select value={platform ?? ''} onChange={(e) => setPlatform(e.target.value as OnlineCustomer['platform'])} className="input-field mt-1">
              <option value="line">LINE</option>
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee</option>
              <option value="lazada">Lazada</option>
              <option value="other">อื่นๆ</option>
            </select>
          </div>
          <div>
            <label className="label-mono">ชื่อผู้ใช้ในแพลตฟอร์ม</label>
            <input type="text" value={platformUsername} onChange={(e) => setPlatformUsername(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
        <div>
          <label className="label-mono">ที่อยู่</label>
          <textarea value={address} onChange={(e) => setAddress(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
        <div>
          <label className="label-mono">หมายเหตุ</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="input-field mt-1" rows={2} />
        </div>
      </div>
    </Modal>
  );
}
