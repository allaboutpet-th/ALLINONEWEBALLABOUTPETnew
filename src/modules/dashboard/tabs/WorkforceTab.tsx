import { useEffect, useState, useCallback } from 'react';
import { Users, Clock, CalendarOff, Timer, CheckCircle2, BarChart3, PieChart as PieIcon, MapPin, ExternalLink } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, StatCard, Badge, EmptyState, MultiLineChart, DonutChart, HelpIcon } from '@/components/ui';
import { bangkokStartOfDay, bangkokEndOfDay, bangkokToday, enumerateDates, toBangkokDate, formatBangkokTime } from '@/lib/timezone';
import { CHART_PALETTE } from '@/components/ui/Charts';
import { ChartEmptyState } from '../dashboardHelpers';

interface WorkforceTabData {
  totalStaff: number;
  presentToday: number;
  lateToday: number;
  onLeave: number;
  totalOTMinutes: number;
  todayRecords: { id: string; name: string; avatarUrl: string | null; branchName: string; checkIn: string; checkOut: string; status: string; isLate: boolean; workHours: number; otMinutes: number; gpsLat: number | null; gpsLng: number | null }[];
  dailyTrends: { date: string; present: number; late: number; leave: number }[];
  staffByBranch: { name: string; count: number }[];
  workDistribution: { label: string; value: number }[];
  notCheckedInToday: { id: string; name: string; avatarUrl: string | null }[];
  allStaffHistory: { id: string; name: string; avatarUrl: string | null; date: string; checkIn: string; checkOut: string; workHours: number; isLate: boolean; otMinutes: number }[];
}

const EMPTY: WorkforceTabData = {
  totalStaff: 0, presentToday: 0, lateToday: 0, onLeave: 0, totalOTMinutes: 0,
  todayRecords: [], dailyTrends: [], staffByBranch: [], workDistribution: [],
  notCheckedInToday: [],
  allStaffHistory: [],
};

export function WorkforceTab({ dateRange, branchId, userBranchIds, isTopAdmin, userId }: {
  dateRange: { from: string; to: string };
  branchId: string | null;
  userBranchIds: string[] | null;
  isTopAdmin: boolean;
  userId: string | null;
}) {
  const [data, setData] = useState<WorkforceTabData>(EMPTY);
  const [loading, setLoading] = useState(true);

  const branchFilter = useCallback((q: any) => {
    if (branchId) return q.eq('branch_id', branchId);
    if (userBranchIds && userBranchIds.length > 0) return q.in('branch_id', userBranchIds);
    return q;
  }, [branchId, userBranchIds]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const today = bangkokToday();

      if (!isTopAdmin && userId) {
        // Employee view — own data only
        let attRangeQ = supabase.from('attendance')
          .select('id, check_in_at, check_out_at, is_late, late_minutes, status, work_hours, ot_minutes')
          .eq('user_id', userId)
          .gte('check_in_at', bangkokStartOfDay(dateRange.from))
          .lte('check_in_at', bangkokEndOfDay(dateRange.to))
          .order('check_in_at', { ascending: false });
        const { data: attRangeData } = await attRangeQ;
        const myAtt = (attRangeData ?? []) as any[];

        const allDates = enumerateDates(dateRange.from, dateRange.to);
        const dailyMap = new Map<string, { present: number; late: number; leave: number }>();
        for (const d of allDates) dailyMap.set(d, { present: 0, late: 0, leave: 0 });
        for (const a of myAtt) {
          if (!a.check_in_at) continue;
          const d = toBangkokDate(new Date(a.check_in_at));
          const e = dailyMap.get(d);
          if (!e) continue;
          if (a.is_late) e.late += 1;
          else if (a.status === 'present') e.present += 1;
          else if (a.status === 'leave') e.leave += 1;
        }
        const dailyTrends = allDates.map((d) => ({ date: d, ...dailyMap.get(d)! }));

        // Today's record
        let attTodayQ = supabase.from('attendance')
          .select('id, branch_id, gps_lat_in, gps_lng_in, check_in_at, check_out_at, is_late, status, work_hours, ot_minutes, branch:branches(name)')
          .eq('user_id', userId)
          .gte('check_in_at', bangkokStartOfDay(today))
          .lte('check_in_at', bangkokEndOfDay(today));
        const { data: attTodayData } = await attTodayQ;
        const todayAtt = (attTodayData ?? []) as any[];

        // Leave today
        let leaveQ = supabase.from('leave_requests')
          .select('id')
          .eq('user_id', userId)
          .eq('status', 'approved')
          .lte('start_date', today).gte('end_date', today);
        const { data: leaveData } = await leaveQ;
        const onLeave = (leaveData ?? []).length;

        const presentToday = todayAtt.filter((a) => a.status === 'present' || (a.check_in_at && !a.is_late)).length;
        const lateToday = todayAtt.filter((a) => a.is_late).length;
        const totalOTMinutes = todayAtt.reduce((s, a) => s + (a.ot_minutes || 0), 0);

        const todayRecords = todayAtt.map((a) => ({
          id: a.id, name: 'ฉัน', avatarUrl: null, checkIn: a.check_in_at ? formatBangkokTime(a.check_in_at) : '—',
          branchName: Array.isArray(a.branch) ? (a.branch[0]?.name ?? 'ไม่ระบุสาขา') : (a.branch?.name ?? 'ไม่ระบุสาขา'), checkOut: a.check_out_at ? formatBangkokTime(a.check_out_at) : '—',
          status: a.status, isLate: a.is_late, workHours: Number(a.work_hours || 0), otMinutes: a.ot_minutes || 0,
          gpsLat: a.gps_lat_in ?? null, gpsLng: a.gps_lng_in ?? null,
        }));

        const workDistribution = [
          { label: 'มาตรงเวลา', value: presentToday },
          { label: 'มาสาย', value: lateToday },
          { label: 'ลา', value: onLeave },
        ].filter((w) => w.value > 0);

        // Own history
        const allStaffHistory = myAtt.slice(0, 30).map((a) => ({
          id: a.id, name: 'ฉัน', avatarUrl: null, date: a.check_in_at ? toBangkokDate(new Date(a.check_in_at)) : '—',
          checkIn: a.check_in_at ? formatBangkokTime(a.check_in_at) : '—',
          checkOut: a.check_out_at ? formatBangkokTime(a.check_out_at) : '—',
          workHours: Number(a.work_hours || 0), isLate: a.is_late, otMinutes: a.ot_minutes || 0,
        }));

        setData({ ...EMPTY, dailyTrends, todayRecords, presentToday, lateToday, onLeave, totalOTMinutes, workDistribution, allStaffHistory });
        setLoading(false);
        return;
      }

      // Admin view — all staff
      let profQ = supabase.from('profiles').select('*'); // '*' so it still works before the track_attendance column exists
      if (branchId) profQ = profQ.eq('default_branch_id', branchId);
      else if (userBranchIds && userBranchIds.length > 0) profQ = profQ.in('default_branch_id', userBranchIds);
      const [{ data: profData }, { data: userRoleData }, { data: roleData }] = await Promise.all([
        profQ,
        supabase.from('user_roles').select('user_id, role_id'),
        supabase.from('roles').select('id, key'),
      ]);
      const profiles = (profData ?? []) as any[];
      const superAdminRoleIds = new Set((roleData ?? []).filter((role: any) => role.key === 'super_admin').map((role: any) => role.id));
      const superAdminIds = new Set((userRoleData ?? [])
        .filter((userRole: any) => superAdminRoleIds.has(userRole.role_id))
        .map((userRole: any) => userRole.user_id));
      const activeProfiles = profiles.filter((p) => p.status === 'active' && p.track_attendance !== false && !superAdminIds.has(p.id));
      const totalStaff = activeProfiles.length;
      const profileMap = new Map(profiles.map((p) => [p.id, p.full_name]));

      let branchQ = supabase.from('branches').select('id, name');
      const { data: branchData } = await branchQ;
      const branchNameMap = new Map((branchData ?? []).map((b: any) => [b.id, b.name]));
      const branchStaffMap = new Map<string, number>();
      for (const p of activeProfiles) {
        const bName = branchNameMap.get(p.default_branch_id) ?? 'ไม่ระบุ';
        branchStaffMap.set(bName, (branchStaffMap.get(bName) ?? 0) + 1);
      }
      const staffByBranch = Array.from(branchStaffMap.entries()).map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count);

      let attTodayQ = supabase.from('attendance')
        .select('id, user_id, branch_id, check_in_at, check_out_at, gps_lat_in, gps_lng_in, is_late, late_minutes, status, work_hours, ot_minutes, profile:profiles(full_name, avatar_url)')
        .gte('check_in_at', bangkokStartOfDay(today))
        .lte('check_in_at', bangkokEndOfDay(today));
      attTodayQ = branchFilter(attTodayQ);
      const { data: attTodayData } = await attTodayQ;
      const todayAtt = (attTodayData ?? []) as any[];
      const presentToday = todayAtt.filter((a) => a.status === 'present' || (a.check_in_at && !a.is_late)).length;
      const lateToday = todayAtt.filter((a) => a.is_late).length;
      const totalOTMinutes = todayAtt.reduce((s, a) => s + (a.ot_minutes || 0), 0);

      const { data: leaveData } = await supabase.from('leave_requests')
        .select('id, user_id, start_date, end_date, status')
        .eq('status', 'approved')
        .lte('start_date', today).gte('end_date', today);
      const onLeave = (leaveData ?? []).length;
      const checkedInUserIds = new Set(todayAtt.filter((a) => a.check_in_at).map((a) => a.user_id));
      const leaveUserIds = new Set((leaveData ?? []).map((leave) => leave.user_id));
      const notCheckedInToday = activeProfiles
        .filter((p) => !checkedInUserIds.has(p.id) && !leaveUserIds.has(p.id))
        .map((p) => ({ id: p.id, name: p.full_name ?? 'ไม่ระบุชื่อ', avatarUrl: p.avatar_url ?? null }));

      const workDistribution = [
        { label: 'มาตรงเวลา', value: presentToday },
        { label: 'มาสาย', value: lateToday },
        { label: 'ลา', value: onLeave },
      ].filter((w) => w.value > 0);

      const todayRecords = todayAtt.map((a) => ({
        id: a.id, name: a.profile?.full_name ?? profileMap.get(a.user_id) ?? 'ไม่ระบุ', avatarUrl: a.profile?.avatar_url ?? null,
        branchName: branchNameMap.get(a.branch_id) ?? 'ไม่ระบุสาขา',
        checkIn: a.check_in_at ? formatBangkokTime(a.check_in_at) : '—',
        checkOut: a.check_out_at ? formatBangkokTime(a.check_out_at) : '—',
        status: a.status, isLate: a.is_late, workHours: Number(a.work_hours || 0), otMinutes: a.ot_minutes || 0,
        gpsLat: a.gps_lat_in ?? null, gpsLng: a.gps_lng_in ?? null,
      })).sort((a, b) => a.checkIn.localeCompare(b.checkIn));

      let attRangeQ = supabase.from('attendance')
        .select('check_in_at, is_late, status')
        .gte('check_in_at', bangkokStartOfDay(dateRange.from))
        .lte('check_in_at', bangkokEndOfDay(dateRange.to));
      attRangeQ = branchFilter(attRangeQ);
      const { data: attRangeData } = await attRangeQ;
      const allDates = enumerateDates(dateRange.from, dateRange.to);
      const dailyMap = new Map<string, { present: number; late: number; leave: number }>();
      for (const d of allDates) dailyMap.set(d, { present: 0, late: 0, leave: 0 });
      for (const a of (attRangeData ?? []) as any[]) {
        if (!a.check_in_at) continue;
        const d = toBangkokDate(new Date(a.check_in_at));
        const e = dailyMap.get(d);
        if (!e) continue;
        if (a.is_late) e.late += 1;
        else if (a.status === 'present') e.present += 1;
        else if (a.status === 'leave') e.leave += 1;
      }
      const dailyTrends = allDates.map((d) => ({ date: d, ...dailyMap.get(d)! }));

      // All staff history table for date range
      let histQ = supabase.from('attendance')
        .select('id, user_id, check_in_at, check_out_at, is_late, work_hours, ot_minutes, profile:profiles(full_name, avatar_url)')
        .gte('check_in_at', bangkokStartOfDay(dateRange.from))
        .lte('check_in_at', bangkokEndOfDay(dateRange.to))
        .order('check_in_at', { ascending: false }).limit(200);
      histQ = branchFilter(histQ);
      const { data: histData } = await histQ;
      const allStaffHistory = ((histData ?? []) as any[]).map((a) => ({
        id: a.id, name: a.profile?.full_name ?? profileMap.get(a.user_id) ?? 'ไม่ระบุ', avatarUrl: a.profile?.avatar_url ?? null,
        date: a.check_in_at ? toBangkokDate(new Date(a.check_in_at)) : '—',
        checkIn: a.check_in_at ? formatBangkokTime(a.check_in_at) : '—',
        checkOut: a.check_out_at ? formatBangkokTime(a.check_out_at) : '—',
        workHours: Number(a.work_hours || 0), isLate: a.is_late, otMinutes: a.ot_minutes || 0,
      }));

      setData({ totalStaff, presentToday, lateToday, onLeave, totalOTMinutes, todayRecords, dailyTrends, staffByBranch, workDistribution, notCheckedInToday, allStaffHistory });
      setLoading(false);
    })();
  }, [dateRange.from, dateRange.to, branchId, userBranchIds, branchFilter, isTopAdmin, userId]);

  if (loading) return <div className="flex justify-center py-16"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" /></div>;

  return (
    <div className="space-y-6">
      <div className="dashboard-stat-panel">
      <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isTopAdmin && (
          <StatCard label="พนักงานทั้งหมด" value={String(data.totalStaff)} hint="ใช้งานอยู่ (ไม่นับแอดมิน)" icon={<Users className="h-5 w-5" />} animate />
        )}
        <StatCard label="มาวันนี้" value={String(data.presentToday)} hint={isTopAdmin ? "ตรงเวลา (ไม่นับแอดมิน)" : "ตรงเวลา"} icon={<CheckCircle2 className="h-5 w-5" />} variant="dark" animate />
        <StatCard label="สายวันนี้" value={String(data.lateToday)} hint={isTopAdmin ? "มาสาย (ไม่นับแอดมิน)" : "มาสาย"} icon={<Clock className="h-5 w-5" />} animate />
        <StatCard label="ลาวันนี้" value={String(data.onLeave)} hint={isTopAdmin ? "ลาที่อนุมัติแล้ว (ไม่นับแอดมิน)" : "ลาที่อนุมัติแล้ว"} icon={<CalendarOff className="h-5 w-5" />} animate />
      </div>
      </div>

      {data.totalOTMinutes > 0 && (
        <div className="dashboard-stat-panel">
          <div className="dashboard-stat-items grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="OT วันนี้" value={`${(data.totalOTMinutes / 60).toFixed(1)} ชม.`} hint="รวมชั่วโมงทำงานล่วงเวลา" icon={<Timer className="h-5 w-5" />} animate />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              {isTopAdmin ? 'แนวโน้มการเข้างาน' : 'แนวโน้มการเข้างานของฉัน'}
              <HelpIcon text={isTopAdmin ? "กราฟเส้นเปรียบเทียบจำนวนคนมา สาย และลา รายวัน" : "กราฟเส้นการเข้างานของคุณ รายวัน"} />
            </h3>
            {data.dailyTrends.every((d) => d.present === 0 && d.late === 0 && d.leave === 0) ? (
              <ChartEmptyState icon={<BarChart3 className="h-6 w-6" />} message="จะแสดงเมื่อมีข้อมูลการเข้างานในช่วงเวลาที่เลือก" />
            ) : (
              <div className="mt-4">
                <MultiLineChart series={[
                  { label: 'มาตรงเวลา', color: CHART_PALETTE[0], points: data.dailyTrends.map((d) => ({ label: d.date.slice(5), value: d.present })) },
                  { label: 'สาย', color: CHART_PALETTE[1], points: data.dailyTrends.map((d) => ({ label: d.date.slice(5), value: d.late })) },
                  { label: 'ลา', color: CHART_PALETTE[2], points: data.dailyTrends.map((d) => ({ label: d.date.slice(5), value: d.leave })) },
                ]} height={220} valueFormatter={(v) => `${v} คน`} />
              </div>
            )}
          </CardBody>
        </Card>

        <Card animate>
          <CardBody>
            <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
              การกระจายเวลาทำงาน
              <HelpIcon text={isTopAdmin ? "สัดส่วนพนักงานที่มาตรงเวลา มาสาย และลา ในวันนี้" : "สัดส่วนการเข้างานของคุณในวันนี้"} />
            </h3>
            {data.workDistribution.length === 0 ? (
              <ChartEmptyState icon={<PieIcon className="h-6 w-6" />} message="จะแสดงเมื่อมีข้อมูลการเข้างานวันนี้" />
            ) : (
              <div className="mt-4">
                <DonutChart
                  data={data.workDistribution.map((w, i) => ({ label: w.label, value: w.value, color: CHART_PALETTE[i % CHART_PALETTE.length] }))}
                  centerLabel={isTopAdmin ? "พนักงานวันนี้" : "ฉันวันนี้"}
                  centerValue={String(data.presentToday + data.lateToday + data.onLeave)}
                  valueFormatter={(v) => `${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })} คน`}
                />
              </div>
            )}
          </CardBody>
        </Card>

        {isTopAdmin && (
          <Card animate>
            <CardBody>
              <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
                <MapPin className="h-5 w-5 text-primary-500" />
                พนักงานแยกสาขา
                <HelpIcon text="จำนวนพนักงานที่ใช้งานอยู่แยกตามสาขา จาก profiles ที่ status = active" />
              </h3>
              {data.staffByBranch.length === 0 ? (
                <ChartEmptyState icon={<MapPin className="h-6 w-6" />} message="จะแสดงเมื่อมีพนักงานในระบบ" />
              ) : (
                <div className="mt-4">
                  <DonutChart
                    data={data.staffByBranch.map((b, i) => ({ label: b.name, value: b.count, color: CHART_PALETTE[i % CHART_PALETTE.length] }))}
                    centerLabel="พนักงานทั้งหมด"
                    centerValue={String(data.totalStaff)}
                    valueFormatter={(v) => `${v.toLocaleString('th-TH', { maximumFractionDigits: 0 })} คน`}
                  />
                </div>
              )}
            </CardBody>
          </Card>
        )}
      </div>

      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            {isTopAdmin ? 'การเข้างานวันนี้' : 'การเข้างานของฉันวันนี้'}
            <HelpIcon text="ชั่วโมงทำงานจริงจากระบบลงเวลา คำนวณจากเวลาเข้า-ออกจริง" />
          </h3>
          {data.todayRecords.length === 0 ? (
            <EmptyState icon={<Users className="h-8 w-8" />} title={isTopAdmin ? "ยังไม่มีการเช็คอินวันนี้" : "คุณยังไม่ได้เช็คอินวันนี้"} description="ข้อมูลจาก attendance จะแสดงที่นี่" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    <th className="pb-2 pr-4">พนักงาน</th>
                    <th className="pb-2 pr-4">สาขา</th>
                    <th className="pb-2 pr-4">เข้า</th>
                    <th className="pb-2 pr-4">ออก</th>
                    <th className="pb-2 pr-4">สถานะ</th>
                    <th className="pb-2 pr-4 text-right">ชม.</th>
                    <th className="pb-2 text-right">OT</th>
                  </tr>
                </thead>
                <tbody>
                  {data.todayRecords.map((r) => (
                    <tr key={r.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                      <td className="py-2 pr-4 text-surface-700"><EmployeeIdentity name={r.name} avatarUrl={r.avatarUrl} /></td>
                      <td className="py-2 pr-4 text-xs text-surface-600">{r.branchName}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-surface-600">{r.checkIn}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-surface-600">{r.checkOut}</td>
                      <td className="py-2 pr-4">
                        <Badge tone={r.isLate ? 'warning' : 'success'}>
                          {r.isLate ? 'สาย' : r.status === 'leave' ? 'ลา' : 'มา'}
                        </Badge>
                      </td>
                      <td className="py-2 pr-4">
                        {r.gpsLat !== null && r.gpsLng !== null ? (
                          <a href={`https://www.google.com/maps?q=${r.gpsLat},${r.gpsLng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-pill bg-primary-50 px-2 py-1 text-[10px] font-medium text-primary-700 transition hover:bg-primary-100">
                            <MapPin className="h-3 w-3" /> GPS <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ) : <span className="text-[10px] text-surface-400">ไม่มีพิกัด</span>}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono text-surface-600">{r.workHours.toFixed(1)}</td>
                      <td className="py-2 text-right font-mono text-surface-600">{r.otMinutes > 0 ? `${(r.otMinutes / 60).toFixed(1)} ชม.` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {isTopAdmin && (
            <div className="mt-6 border-t border-surface-100 pt-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-lg text-primary-900">
                  <Users className="h-5 w-5 text-warning-500" />
                  ยังไม่เช็คอินวันนี้
                </h3>
                <p className="mt-1 text-xs text-surface-500">ไม่นับพนักงานที่มีใบลาอนุมัติแล้ว</p>
              </div>
              <Badge tone={data.notCheckedInToday.length > 0 ? 'warning' : 'success'}>{data.notCheckedInToday.length} คน</Badge>
            </div>
            {data.notCheckedInToday.length === 0 ? (
              <div className="rounded-card bg-success-50 px-4 py-5 text-center text-sm text-success-700">พนักงานเช็คอินครบแล้ว</div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.notCheckedInToday.map((person) => (
                  <div key={person.id} className="flex items-center gap-2.5 rounded-card border border-warning-100 bg-warning-50/50 px-3 py-2.5">
                    <EmployeeIdentity name={person.name} avatarUrl={person.avatarUrl} />
                    <span className="ml-auto text-[10px] text-warning-700">ยังไม่มา</span>
                  </div>
                ))}
              </div>
            )}
            </div>
          )}
        </CardBody>
      </Card>

      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4 flex items-center gap-1.5">
            {isTopAdmin ? 'ประวัติการเข้างานทั้งหมด' : 'ประวัติการเข้างานของฉัน'}
            <HelpIcon text={isTopAdmin ? "ตามช่วงวันที่ที่เลือก แสดง วันที่ เวลาเข้า ชั่วโมงทำงาน" : "ประวัติการเข้างานของคุณตามช่วงวันที่ที่เลือก"} />
          </h3>
          {data.allStaffHistory.length === 0 ? (
            <EmptyState icon={<Clock className="h-8 w-8" />} title="ยังไม่มีข้อมูล" description="ข้อมูลจะแสดงเมื่อมีการเช็คอินในช่วงเวลาที่เลือก" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left text-xs text-surface-400">
                    {isTopAdmin && <th className="pb-2 pr-4">พนักงาน</th>}
                    <th className="pb-2 pr-4">วันที่</th>
                    <th className="pb-2 pr-4">เข้า</th>
                    <th className="pb-2 pr-4">ออก</th>
                    <th className="pb-2 pr-4">สถานะ</th>
                    <th className="pb-2 pr-4 text-right">ชม.</th>
                    <th className="pb-2 text-right">OT</th>
                  </tr>
                </thead>
                <tbody>
                  {data.allStaffHistory.map((r) => (
                    <tr key={r.id} className="border-b border-surface-50 transition hover:bg-surface-50/50">
                      {isTopAdmin && <td className="py-2 pr-4 text-surface-700"><EmployeeIdentity name={r.name} avatarUrl={r.avatarUrl} /></td>}
                      <td className="py-2 pr-4 font-mono text-xs text-surface-600">{r.date}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-surface-600">{r.checkIn}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-surface-600">{r.checkOut}</td>
                      <td className="py-2 pr-4">
                        <Badge tone={r.isLate ? 'warning' : 'success'}>
                          {r.isLate ? 'สาย' : 'มา'}
                        </Badge>
                      </td>
                      <td className="py-2 pr-4 text-right font-mono text-surface-600">{r.workHours.toFixed(1)}</td>
                      <td className="py-2 text-right font-mono text-surface-600">{r.otMinutes > 0 ? `${(r.otMinutes / 60).toFixed(1)} ชม.` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function EmployeeIdentity({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  return (
    <span className="flex items-center gap-2">
      {avatarUrl ? (
        <img src={avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-50 text-[10px] font-semibold text-primary-700">
          {name.slice(0, 2)}
        </span>
      )}
      <span>{name}</span>
    </span>
  );
}
