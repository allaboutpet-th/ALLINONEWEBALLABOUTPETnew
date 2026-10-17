import { Settings, Store, Users, Building2, Link2 } from 'lucide-react';
import { Card, CardBody, Badge, HelpIcon } from '@/components/ui';
import type { TabKey } from '../dashboardTypes';

export function SettingsTab({ onNavigate, onNavigateModule }: { onNavigate: (tab: TabKey) => void; onNavigateModule?: (key: string) => void }) {
  const items: { tab: TabKey; label: string; desc: string; icon: typeof Settings; target: string }[] = [
    { tab: 'settings', label: 'ตั้งค่าระบบ', desc: 'แพลตฟอร์ม สาขา ผู้ใช้ ข้อมูล', icon: Settings, target: 'system_settings' },
    { tab: 'store_eval', label: 'ประเมินร้านค้า', desc: 'เกณฑ์การประเมิน ผลลัพธ์', icon: Store, target: 'store_evaluation' },
  ];

  const handleClick = (item: { tab: TabKey; target: string }) => {
    if (onNavigateModule) {
      onNavigateModule(item.target);
    } else {
      onNavigate(item.tab);
    }
  };

  return (
    <div className="space-y-6">
      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 flex items-center gap-1.5">
            ตั้งค่าระบบ
            <HelpIcon text="ลิงก์ไปยังโมดูลตั้งค่าระบบและการประเมินร้านค้า" />
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.tab}
                  onClick={() => handleClick(item)}
                  className="w-full rounded-card border border-surface-100 p-4 text-left transition hover:border-primary-300 hover:bg-primary-50/30"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-card bg-surface-50">
                      <Icon className="h-5 w-5 text-primary-600" />
                    </div>
                    <div>
                      <p className="font-medium text-primary-900">{item.label}</p>
                      <p className="text-xs text-surface-500">{item.desc}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <Card animate>
        <CardBody>
          <h3 className="font-display text-lg text-primary-900 mb-4">แพลตฟอร์มเชื่อมต่อ</h3>
          <div className="flex flex-wrap gap-3">
            <Badge tone="info" dot>TikTok Shop</Badge>
            <Badge tone="warning" dot>Shopee</Badge>
            <Badge tone="primary" dot>Lazada</Badge>
            <Badge tone="success" dot>LINE</Badge>
            <Badge tone="neutral" dot>หน้าร้าน</Badge>
          </div>
          <p className="mt-4 text-sm text-surface-500">ตั้งค่า margin และค่าธรรมเนียมได้ที่โมดูลตั้งค่าระบบ</p>
        </CardBody>
      </Card>
    </div>
  );
}
