import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { TabRail } from '@/components/ui';
import { Settings, SlidersHorizontal, Download, Upload, Archive, AlertTriangle, PackageCheck, Database } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { PlatformsTab } from './components/PlatformsTab';
import { ExportTab } from './components/ExportTab';
import { ImportTab } from './components/ImportTab';
import { BackupTab } from './components/BackupTab';
import { ClearStockTab } from './components/ClearStockTab';
import { StorageTab } from './components/StorageTab';
import { MasterSetTab } from './components/MasterSetTab';
import type { ModuleKey } from '@/lib/types';
import { setHash } from '@/lib/hash';

type TabKey = 'platforms' | 'export' | 'import' | 'master_set' | 'backup' | 'storage' | 'clear_stock';

const TABS: { key: TabKey; label: string; icon: typeof Settings; desc: string; adminOnly?: boolean }[] = [
  { key: 'platforms', label: 'แพลตฟอร์ม', icon: SlidersHorizontal, desc: 'เปิด-ปิดโมดูลและช่องทางขายของร้าน' },
  { key: 'export', label: 'ส่งออก', icon: Download, desc: 'ดาวน์โหลดข้อมูลเป็นไฟล์ Excel' },
  { key: 'import', label: 'นำเข้า', icon: Upload, desc: 'เพิ่มข้อมูลจำนวนมากจากไฟล์' },
  { key: 'master_set', label: 'ชุดสินค้าใหม่', icon: PackageCheck, desc: 'แทนรายการสินค้าด้วยชุดใหม่ พร้อมรูปและราคาออนไลน์', adminOnly: true },
  { key: 'backup', label: 'สำรองข้อมูล', icon: Archive, desc: 'เก็บสำเนาข้อมูลทั้งระบบ', adminOnly: true },
  { key: 'storage', label: 'พื้นที่เก็บข้อมูล', icon: Database, desc: 'ใช้ไปเท่าไหร่ และจะเต็มเมื่อไหร่', adminOnly: true },
  { key: 'clear_stock', label: 'ล้างสต๊อก', icon: AlertTriangle, desc: 'ลบข้อมูลสต๊อกทั้งหมด ใช้อย่างระวัง', adminOnly: true },
];

interface Props {
  onNavigate?: (key: ModuleKey) => void;
}

export function SystemSettings({ onNavigate }: Props) {
  const { access, hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>('platforms');

  useEffect(() => {
    const hash = window.location.hash.replace('#ss-', '') as TabKey;
    if (hash && TABS.some((t) => t.key === hash)) setActiveTab(hash);
  }, []);

  if (access.system_settings === 'none') return <NoAccess moduleName="ตั้งค่าระบบ" />;

  const isAdmin = hasRole(['owner', 'super_admin', 'admin']);
  const canEdit = access.system_settings === 'full' && isAdmin;

  const handleTabChange = (key: TabKey) => {
    setActiveTab(key);
    setHash(`ss-${key}`);
  };

  const visibleTabs = TABS.filter((t) => !t.adminOnly || isAdmin);

  const current = visibleTabs.find((t) => t.key === activeTab) ?? visibleTabs[0];
  const CurIcon = current.icon;

  return (
    <div className="space-y-4 sm:space-y-5">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[24px] p-5 text-white shadow-[0_12px_30px_rgb(var(--brand-rgb)/.25)] sm:p-6"
        style={{ background: 'var(--brand-grad)' }}
      >
        <span className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10" />
        <motion.span
          aria-hidden
          className="pointer-events-none absolute right-6 top-1/2 hidden -translate-y-1/2 text-white/15 sm:block"
          animate={{ rotate: 360 }}
          transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
        >
          <Settings className="h-28 w-28" />
        </motion.span>
        <div className="relative flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20 backdrop-blur"><CurIcon className="h-7 w-7" /></span>
          <div className="min-w-0">
            <p className="text-sm text-white/80">ตั้งค่าระบบ</p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={current.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
                <h2 className="truncate text-2xl font-bold">{current.label}</h2>
                <p className="truncate text-sm text-white/85">{current.desc}</p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.section>

      <TabRail id="ss" label="เมนูตั้งค่าระบบ" tabs={visibleTabs} active={activeTab} onChange={handleTabChange} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={activeTab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
          {activeTab === 'platforms' && <PlatformsTab canEdit={canEdit} onNavigate={onNavigate} />}
          {activeTab === 'export' && <ExportTab />}
          {activeTab === 'import' && <ImportTab canEdit={canEdit} />}
          {activeTab === 'master_set' && isAdmin && <MasterSetTab canEdit={canEdit} />}
          {activeTab === 'backup' && isAdmin && <BackupTab canEdit={canEdit} />}
          {activeTab === 'storage' && isAdmin && <StorageTab />}
          {activeTab === 'clear_stock' && isAdmin && <ClearStockTab canEdit={canEdit} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
