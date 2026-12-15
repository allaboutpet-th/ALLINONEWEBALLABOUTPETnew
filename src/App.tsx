import { useEffect, useState, type ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ThemeProvider } from '@/lib/theme';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { PendingApprovalScreen } from '@/components/auth/PendingApprovalScreen';
import { Layout, NavContext } from '@/components/mobile/Layout';
import { Spinner } from '@/components/mobile/ui';
import { HomePage } from '@/modules/mobile/HomePage';
import { CheckInPage } from '@/modules/mobile/CheckInPage';
import { ScanPage } from '@/modules/mobile/ScanPage';
import { SalesRecordPage, SalesHistoryPage, SalesStatsPage } from '@/modules/mobile/SalesRecordPage';
import { PosImportGuidePage } from '@/modules/mobile/PosImportGuide';
import { StoreOrdersPage } from '@/modules/mobile/StoreOrdersPage';
import { ArtReportPage } from './modules/report/ArtReportPage';
import { MePage } from '@/modules/mobile/MePage';
import { ServicesPage } from '@/modules/mobile/ServicesPage';
import { Dashboard } from '@/modules/dashboard/Dashboard';
import { Attendance } from '@/modules/attendance/Attendance';
import { Salary } from '@/modules/salary/Salary';
import { Sales } from '@/modules/sales/Sales';
import { Stock } from '@/modules/stock/Stock';
import { PicklistPage } from '@/modules/stock/picklist/PicklistPage';
import { RoutineSheet } from '@/modules/myday/RoutineSheet';
import { SalesV2 } from '@/modules/salesv2/SalesV2';
import { CouponCalc } from '@/modules/coupons/CouponCalc';
import { PriceSheet } from '@/modules/pricesheet/PriceSheet';
import { CouponWeb } from '@/modules/coupons/CouponWeb';
import { ActivityLog } from '@/modules/activity/ActivityLog';
import { CompanyInfo } from '@/modules/company/CompanyInfo';
import { Purchasing } from '@/modules/purchasing/Purchasing';
import { Online } from '@/modules/online/Online';
import { Marketing } from '@/modules/marketing/Marketing';
import { CustomerService } from '@/modules/customerservice/CustomerService';
import { OrderCenter } from '@/modules/ordercenter/OrderCenter';
import { PlatformReports } from '@/modules/platform/PlatformReports';
import { UserManagement } from '@/modules/usermanagement/UserManagement';
import { BranchManagement } from '@/modules/branchmanagement/BranchManagement';
import { DataTables } from '@/modules/datatables/DataTables';
import { CalculatorModule } from '@/modules/calculator/Calculator';
import { SystemSettings } from '@/modules/systemsettings/SystemSettings';
import { MyProfile } from '@/modules/profile/MyProfile';
import { AdPlan } from '@/modules/online/adplan/AdPlan';
import { EngagementBook, ChecklistBook } from '@/modules/content/ContentBooks';
import type { ModuleKey } from '@/lib/types';
import { EXTERNAL_LINKS } from '@/lib/menu';

const SUB_TITLES: Record<string, string> = {
  'sales-history': 'ประวัติการบันทึก',
  'sales-stats': 'ยอดขายทั้งหมด',
  'sales-import-guide': 'คู่มือนำเข้าออเดอร์ขายหน้าร้าน',
  'store-orders': 'ดูออเดอร์หน้าร้าน',
  'report-art': 'รายงานพี่อาร์ท',
  my_profile: 'โปรไฟล์ของฉัน',
  services: 'บริการทั้งหมด',
  picklist: 'ใบหยิบสินค้า',
  company: 'ข้อมูลบริษัท',
  store_evaluation: 'ประเมินแพลตฟอร์ม',
  activity: 'ประวัติการใช้งาน',
  'sales-v2': 'รายงานยอดขาย V.2',
  'ext-coupons': 'เว็บคุมคูปอง',
  'online-price': 'ใบราคาออนไลน์',
  'online-price-c': 'ใบราคาออนไลน์',
  'coupon-calc': 'เครื่องคิดเลขคูปอง',
  'onl-adplan': 'แพลน LINE OA',
  'content-engagement': 'สรุปยอด Engagement',
  'content-checklist': 'Check list',
};

function AppContent() {
  const { session, profile, loading, modules } = useAuth();
  const [page, setPage] = useState<string>(() => (history.state?.page as string) || 'home');

  // Phone back button / swipe-back walks the in-app stack.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setPage((e.state?.page as string) || 'home');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (loading) return <Spinner className="min-h-[100dvh]" />;
  if (!session) return <AuthScreen />;
  if (profile && profile.status === 'pending') return <PendingApprovalScreen />;

  const go = (p: string) => {
    if (EXTERNAL_LINKS[p]) { window.open(EXTERNAL_LINKS[p], '_blank', 'noopener'); return; }
    if (p === page) return;
    history.pushState({ page: p }, '');
    setPage(p);
    window.scrollTo(0, 0);
  };
  const back = () => (history.state?.page ? history.back() : setPage('home'));

  const pages: Record<string, ReactNode> = {
    home: <HomePage />,
    checkin: <CheckInPage />,
    scan: <ScanPage />,
    sales: <SalesRecordPage />,
    me: <MePage />,
    'sales-history': <SalesHistoryPage />,
    'sales-stats': <SalesStatsPage />,
    'sales-import-guide': <PosImportGuidePage />,
    'store-orders': <StoreOrdersPage />,
    'report-art': <ArtReportPage />,
    my_profile: <MyProfile />,
    services: <ServicesPage />,
    dashboard: <Dashboard onNavigateModule={(k) => go(k)} />,
    my_day: <RoutineSheet />,
    attendance: <Attendance />,
    salary: <Salary />,
    sales_module: <Sales />,
    stock: <Stock />,
    picklist: <PicklistPage />,
    company: <CompanyInfo />,
    activity: <ActivityLog />,
    'sales-v2': <SalesV2 />,
    'ext-coupons': <CouponWeb />,
    'online-price': <PriceSheet />,
    'online-price-c': <PriceSheet />,
    'coupon-calc': <CouponCalc />,
    'onl-adplan': <AdPlan />,
    'content-engagement': <EngagementBook />,
    'content-checklist': <ChecklistBook />,
    purchasing: <Purchasing />,
    online: <Online />,
    marketing: <Marketing />,
    customer_service: <CustomerService />,
    order_center: <OrderCenter />,
    store_evaluation: <PlatformReports />,
    user_management: <UserManagement />,
    branch_management: <BranchManagement />,
    data_tables: <DataTables />,
    calculator: <CalculatorModule />,
    system_settings: <SystemSettings onNavigate={(k) => go(k as string)} />,
  };

  const base = page.split('@')[0]; // 'xxx@stk' = same page listed in another category
  const current = pages[base] ? page : 'home';
  const cur = current.split('@')[0];
  const moduleKey = (cur === 'sales_module' ? 'sales' : cur) as ModuleKey;
  const title = SUB_TITLES[cur] ?? modules.find((m) => m.key === moduleKey)?.name ?? '';

  return (
    <ErrorBoundary>
      <NavContext.Provider value={{ go, back }}>
        <Layout current={current} title={title} onNavigate={go} onBack={back}>
          {pages[cur]}
        </Layout>
      </NavContext.Provider>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}
