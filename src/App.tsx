import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ThemeProvider } from '@/lib/theme';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { PendingApprovalScreen } from '@/components/auth/PendingApprovalScreen';
import { AppShell } from '@/components/shell/AppShell';
import { Dashboard } from '@/modules/dashboard/Dashboard';
import { MyDay } from '@/modules/myday/MyDay';
import { Attendance } from '@/modules/attendance/Attendance';
import { Salary } from '@/modules/salary/Salary';
import { Sales } from '@/modules/sales/Sales';
import { Stock } from '@/modules/stock/Stock';
import { Purchasing } from '@/modules/purchasing/Purchasing';
import { Online } from '@/modules/online/Online';
import { Marketing } from '@/modules/marketing/Marketing';
import { CustomerService } from '@/modules/customerservice/CustomerService';
import { OrderCenter } from '@/modules/ordercenter/OrderCenter';
import { StoreEvaluation } from '@/modules/storeevaluation/StoreEvaluation';
import { UserManagement } from '@/modules/usermanagement/UserManagement';
import { BranchManagement } from '@/modules/branchmanagement/BranchManagement';
import { DataTables } from '@/modules/datatables/DataTables';
import { CalculatorModule } from '@/modules/calculator/Calculator';
import { SystemSettings } from '@/modules/systemsettings/SystemSettings';
import { MyProfile } from '@/modules/profile/MyProfile';
import type { ModuleKey } from '@/lib/types';

function AppContent() {
  const { session, profile, loading } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleKey | 'my_profile' | null>(null);

  useEffect(() => {
    if (session && profile?.status === 'active' && !activeModule) {
      setActiveModule('attendance');
    }
  }, [session, profile, activeModule]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-soft">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  if (profile && profile.status === 'pending') {
    return <PendingApprovalScreen />;
  }

  const handleNavigate = (key: ModuleKey | 'my_profile') => {
    setActiveModule(key);
  };

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <Dashboard onNavigateModule={(k) => handleNavigate(k as ModuleKey)} />;
      case 'my_day':
        return <MyDay />;
      case 'attendance':
        return <Attendance />;
      case 'salary':
        return <Salary />;
      case 'sales':
        return <Sales />;
      case 'stock':
        return <Stock />;
      case 'purchasing':
        return <Purchasing />;
      case 'online':
        return <Online />;
      case 'marketing':
        return <Marketing />;
      case 'customer_service':
        return <CustomerService />;
      case 'order_center':
        return <OrderCenter />;
      case 'store_evaluation':
        return <StoreEvaluation />;
      case 'user_management':
        return <UserManagement />;
      case 'branch_management':
        return <BranchManagement />;
      case 'data_tables':
        return <DataTables />;
      case 'calculator':
        return <CalculatorModule />;
      case 'system_settings':
        return <SystemSettings onNavigate={handleNavigate} />;
      case 'my_profile':
        return <MyProfile />;
      default:
        return null;
    }
  };

  return (
    <ErrorBoundary>
      <AppShell activeModule={activeModule} onNavigate={handleNavigate}>
        {renderModule()}
      </AppShell>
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
