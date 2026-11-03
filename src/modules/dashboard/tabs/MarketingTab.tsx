import { useEffect, useState, useCallback } from 'react';
import { Megaphone, Target, TrendingUp, BarChart3, PieChart as PieIcon, FileText, Ticket, CalendarDays } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, Badge, EmptyState, BarChart, DonutChart, HelpIcon } from '@/components/ui';
import { fmtBaht } from '../dashboardTypes';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChartEmptyState } from '../dashboardHelpers';

interface MarketingTabData {
  activePromotions: number;
  totalBudget: number;
  totalSpend: number;
  totalRevenue: number;
  roi: number | null;
  campaigns: { id: string; name: string; budget: number; spend: number; revenue: number; platform: string; status: string; contentDetail: string; responseResult: string }[];
  campaignStatuses: { status: string; count: number }[];
  contentPlans: { planned: number; in_progress: number; published: number };
  recentContent: { id: string; title: string; platform: string; content_type: string; publish_date: string; status: string }[];
  lineCampaigns: { name: string; budget: number; spend: number; revenue: number }[];
  otherCampaigns: { name: string; budget: number; spend: number; revenue: number }[];
  promotions: { id: string; name: string; code: string; discount_type: string; discount_value: number; is_active: boolean; usage_count: number; revenue_generated: number }[];
}

const EMPTY: MarketingTabData = {
  activePromotions: 0, totalBudget: 0, totalSpend: 0, totalRevenue: 0, roi: null,
  campaigns: [], campaignStatuses: [], contentPlans: { planned: 0, in_progress: 0, published: 0 },
  recentContent: [], lineCampaigns: [], otherCampaigns: [], promotions: [],
};

const STATUS_COLORS: Record<string, string> = {
  active: '#12A150', paused: '#E5A50A', ended: '#A8A29A', cancelled: '#E5383B',
};
const STATUS_LABELS: Record<string, string> = {
  active: 'กำลังทำ', paused: 'หยุดชั่วคราว', ended: 'จบแล้ว', cancelled: 'ยกเลิก',
};

const CONTENT_STATUS_LABELS: Record<string, string> = {
  planned: 'วางแผน', in_progress: 'กำลังทำ', published: 'เผยแพร่', cancelled: 'ยกเลิก',
};

const PLATFORM_LABELS: Record<string, string> = {
  tiktok: 'TikTok', shopee: 'Shopee', lazada: 'Lazada', line: 'LINE',
  facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', other: 'อื่นๆ',
};

export function MarketingTab({ dateRange, branchId, userBranchIds }: {
  dateRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
}) {
  const [data, setData] = useState<MarketingTabData>(EMPTY);
  const [loading, setLoading] = useState(true);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    (async () => {
      setLoading(true);

      let promoQ = supabase.from('promotions').select('id, name, code, discount_type, discount_value, is_active, usage_count, revenue_generated');
      promoQ = branchFilter(promoQ);
      const { data: promoData } = await promoQ;
      const promos = (promoData ?? []) as any[];
      const activePromotions = promos.filter((p) => p.is_active).length;

      let campQ = supabase.from('campaigns').select('id, name, budget, spend, revenue, status, platform, content_detail, response_result');
      campQ = branchFilter(campQ);
      const { data: campData } = await campQ;
      const campaigns = (campData ?? []) as any[];
      const totalBudget = campaigns.reduce((s, c) => s + Number(c.budget || 0), 0);
      const totalSpend = campaigns.reduce((s, c) => s + Number(c.spend || 0), 0);
      const totalRevenue = campaigns.reduce((s, c) => s + Number(c.revenue || 0), 0);
      const roi = totalSpend > 0 ? ((totalRevenue - totalSpend) / totalSpend) * 100 : null;

      const statusMap = new Map<string, number>();
      for (const c of campaigns) {
        const s = c.status || 'unknown';
        statusMap.set(s, (statusMap.get(s) ?? 0) + 1);
      }
      const campaignStatuses = Array.from(statusMap.entries()).map(([status, count]) => ({ status, count }));

      // Separate LINE vs other campaigns
      const lineCampaigns = campaigns
        .filter((c) => c.platform === 'line')
        .map((c) => ({ name: c.name, budget: Number(c.budget || 0), spend: Number(c.spend || 0), revenue: Number(c.revenue || 0) }));
      const otherCampaigns = campaigns
        .filter((c) => c.platform !== 'line')
        .map((c) => ({ name: c.name, budget: Number(c.budget || 0), spend: Number(c.spend || 0), revenue: Number(c.revenue || 0) }));

      const campaignList = campaigns.map((c) => ({
        id: c.id,
        name: c.name,
        budget: Number(c.budget || 0),
        spend: Number(c.spend || 0),
        revenue: Number(c.revenue || 0),
        platform: c.platform ?? 'other',
        status: c.status ?? 'active',
        contentDetail: c.content_detail ?? '',
        responseResult: c.response_result ?? '',
      }));

      let contentQ = supabase.from('content_plans').select('id, title, platform, content_type, publish_date, status');
      contentQ = branchFilter(contentQ);
      const { data: contentData } = await contentQ;
      const plans = (contentData ?? []) as any[];
      const contentPlans = {
        planned: plans.filter((p) => p.status === 'planned').length,
        in_progress: plans.filter((p) => p.status === 'in_progress').length,
        published: plans.filter((p) => p.status === 'published').length,
      };

      const recentContent = plans
        .sort((a, b) => (b.publish_date ?? '').localeCompare(a.publish_date ?? ''))
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          title: p.title,
          platform: p.platform ?? 'other',
          content_type: p.content_type ?? 'other',
          publish_date: p.publish_date ?? '',
          status: p.status ?? 'planned',
        }));

      const promotions = promos.map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code ?? '',
        discount_type: p.discount_type,
        discount_value: Number(p.discount_value || 0),
        is_active: p.is_active,
        usage_count: p.usage_count || 0,
        revenue_generated: Number(p.revenue_generated || 0),
      }));

      setData({
        activePromotions, totalBudget, totalSpend, totalRevenue, roi,
        campaigns: campaignList, campaignStatuses, contentPlans,
        recentContent, lineCampaigns, otherCampaigns, promotions,
      });
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, branchId, userBranchIds, branchFilter]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  return (
    <div className="space-y-6">
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="โปรโมชั่นใช้งาน" value={String(data.activePromotions)} hint="จาก promotions" icon={<Megaphone className="h-5 w-5" />} animate
          extra={<HelpIcon text="จำนวนโปรโมชั่นที่เปิดใช้งานอยู่ จาก promotions.is_active" />} />
        <StatCard label="งบแคมเปญ" value={fmtBaht(data.totalBudget)} hint="งบประมาณรวม" icon={<Target className="h-5 w-5" />} variant="dark" animate
          extra={<HelpIcon text="งบประมาณรวมของทุกแคมเปญ จาก campaigns.budget" />} />
        <StatCard label="ใช้ไป" value={fmtBaht(data.totalSpend)} hint="ค่าใช้จ่ายรวม" icon={<TrendingUp className="h-5 w-5" />} animate
          extra={<HelpIcon text="ค่าใช้จ่ายรวมที่ใช้ไปแล้ว จาก campaigns.spend" />} />
        <StatCard label="รายได้" value={fmtBaht(data.totalRevenue)} hint={data.roi !== null ? `ROI ${data.roi.toFixed(1)}%` : 'รายได้รวม'} icon={<Target className="h-5 w-5" />} animate
          extra={<HelpIcon text="รายได้รวมจากแคมเปญ จาก campaigns.revenue" />} />
      </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              แคมเปญ LINE OA
              <HelpIcon text="แคมเปญที่รันบนแพลตฟอร์ม LINE แยกจากแพลตฟอร์มอื่น" />
            </h3>
            {data.lineCampaigns.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="ยังไม่มีแคมเปญ LINE OA" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.lineCampaigns.slice(0, 6).map((c) => ({
                  label: c.name.slice(0, 12),
                  values: [
                    { value: c.budget, color: 'var(--c-green)' },
                    { value: c.spend, color: 'var(--c-amber)' },
                    { value: c.revenue, color: 'var(--c-green)' },
                  ],
                }))} height={200} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              แคมเปญแพลตฟอร์มอื่น
              <HelpIcon text="แคมเปญจาก TikTok, Shopee, Lazada, Facebook, Instagram ฯลฯ" />
            </h3>
            {data.otherCampaigns.length === 0 ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="ยังไม่มีแคมเปญแพลตฟอร์มอื่น" />
            ) : (
              <div className="mt-4">
                <BarChart data={data.otherCampaigns.slice(0, 6).map((c) => ({
                  label: c.name.slice(0, 12),
                  values: [
                    { value: c.budget, color: CHART_PALETTE[0] },
                    { value: c.spend, color: CHART_PALETTE[1] },
                    { value: c.revenue, color: CHART_PALETTE[2] },
                  ],
                }))} height={200} />
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              สถานะแคมเปญ
              <HelpIcon text="สัดส่วนแคมเปญตามสถานะ จาก campaigns" />
            </h3>
            {data.campaignStatuses.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีแคมเปญ" />
            ) : (
              <div className="mt-4">
                <DonutChart data={data.campaignStatuses.map((c) => ({
                  label: STATUS_LABELS[c.status] ?? c.status,
                  value: c.count,
                  color: STATUS_COLORS[c.status] ?? '#94A3B8',
                }))} centerLabel="แคมเปญทั้งหมด" centerValue={String(data.campaignStatuses.reduce((s, c) => s + c.count, 0))} valueFormatter={(v) => `${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })} แคมเปญ`} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              <Ticket className="h-5 w-5 text-primary-500" />
              โปรโมชั่นล่าสุด
              <HelpIcon text="รายการโปรโมชั่นพร้อมสถานะและยอดใช้งาน" />
            </h3>
            {data.promotions.length === 0 ? (
              <ChartEmptyState icon={<Ticket className="h-6 w-6" />} message="ยังไม่มีโปรโมชั่น" />
            ) : (
              <div className="mt-4 space-y-2">
                {data.promotions.slice(0, 5).map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-card bg-surface-50/50 px-3 py-2 transition hover:bg-surface-50">
                    <div className="flex-1">
                      <p className="text-sm text-surface-700">{p.name}</p>
                      {p.code && <p className="font-mono text-xs text-surface-400">{p.code}</p>}
                    </div>
                    <Badge tone={p.discount_type === 'percent' ? 'primary' : 'info'}>
                      {p.discount_type === 'percent' ? `${p.discount_value}%` : fmtBaht(p.discount_value)}
                    </Badge>
                    <Badge tone={p.is_active ? 'success' : 'neutral'} dot>{p.is_active ? 'เปิด' : 'ปิด'}</Badge>
                    <span className="font-mono text-xs text-surface-500">{p.usage_count} ครั้ง</span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
              แผนคอนเทนต์
              <HelpIcon text="สรุปแผนคอนเทนต์ตามสถานะ จาก content_plans" />
            </h3>
            <div className="flex gap-4">
              <div className="flex-1 rounded-card bg-surface-50 p-4 text-center">
                <p className="font-display text-2xl text-primary-700">{data.contentPlans.planned}</p>
                <p className="label-mono mt-1">วางแผน</p>
              </div>
              <div className="flex-1 rounded-card bg-warning-50 p-4 text-center">
                <p className="font-display text-2xl text-warning-700">{data.contentPlans.in_progress}</p>
                <p className="label-mono mt-1">กำลังทำ</p>
              </div>
              <div className="flex-1 rounded-card bg-success-50 p-4 text-center">
                <p className="font-display text-2xl text-success-700">{data.contentPlans.published}</p>
                <p className="label-mono mt-1">เผยแพร่</p>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
              <CalendarDays className="h-5 w-5 text-primary-500" />
              คอนเทนต์ล่าสุด
              <HelpIcon text="5 รายการล่าสุดจาก content_plans" />
            </h3>
            {data.recentContent.length === 0 ? (
              <ChartEmptyState icon={<FileText className="h-6 w-6" />} message="ยังไม่มีแผนคอนเทนต์" />
            ) : (
              <div className="space-y-2">
                {data.recentContent.map((c) => (
                  <div key={c.id} className="flex items-center gap-3 rounded-card bg-surface-50/50 px-3 py-2 transition hover:bg-surface-50">
                    <FileText className="h-4 w-4 shrink-0 text-surface-400" />
                    <div className="flex-1">
                      <p className="text-sm text-surface-700">{c.title}</p>
                      <p className="text-xs text-surface-400">{PLATFORM_LABELS[c.platform] ?? c.platform} · {c.publish_date}</p>
                    </div>
                    <Badge tone={c.status === 'published' ? 'success' : c.status === 'in_progress' ? 'info' : 'neutral'} dot>
                      {CONTENT_STATUS_LABELS[c.status] ?? c.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            ผลลัพธ์แคมเปญ
            <HelpIcon text="รายละเอียดเนื้อหาโปรโมทและผลตอบรับของแต่ละแคมเปญ" />
          </h3>
          {data.campaigns.length === 0 ? (
            <EmptyState icon={<BarChart3 className="h-8 w-8" />} title="ยังไม่มีแคมเปญ" description="ข้อมูลแคมเปญจะแสดงที่นี่" />
          ) : (
            <div className="space-y-3">
              {data.campaigns.filter((c) => c.contentDetail || c.responseResult).slice(0, 5).map((c) => (
                <div key={c.id} className="rounded-card border border-surface-100 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-primary-900">{c.name}</p>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{PLATFORM_LABELS[c.platform] ?? c.platform}</Badge>
                      <Badge tone={c.status === 'active' ? 'success' : 'neutral'} dot>{STATUS_LABELS[c.status] ?? c.status}</Badge>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {c.contentDetail && (
                      <div>
                        <p className="label-mono text-xs">เนื้อหาโปรโมท</p>
                        <p className="mt-0.5 text-xs text-surface-600 line-clamp-2">{c.contentDetail}</p>
                      </div>
                    )}
                    {c.responseResult && (
                      <div>
                        <p className="label-mono text-xs">ผลตอบรับ</p>
                        <p className="mt-0.5 text-xs text-surface-600 line-clamp-2">{c.responseResult}</p>
                      </div>
                    )}
                  </div>
                  <div className="mt-2 flex gap-4 text-xs text-surface-500">
                    <span>งบ: {fmtBaht(c.budget)}</span>
                    <span>ใช้: {fmtBaht(c.spend)}</span>
                    <span>รายได้: {fmtBaht(c.revenue)}</span>
                    {c.spend > 0 && (
                      <span className={c.revenue - c.spend >= 0 ? 'text-success-600' : 'text-error-500'}>
                        ROI: {(((c.revenue - c.spend) / c.spend) * 100).toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
              ))}
              {data.campaigns.filter((c) => c.contentDetail || c.responseResult).length === 0 && (
                <p className="text-sm text-surface-400">ยังไม่มีแคมเปญที่กรอกเนื้อหาหรือผลตอบรับ</p>
              )}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
