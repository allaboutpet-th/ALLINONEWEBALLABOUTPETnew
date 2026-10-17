import { Card, Badge } from '@/components/ui';
import { ShieldOff } from 'lucide-react';

interface NoAccessProps {
  moduleName?: string;
}

export function NoAccess({ moduleName }: NoAccessProps) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="max-w-md p-8 text-center">
        <div className="mb-4 flex justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-error-50 text-error-500">
            <ShieldOff className="h-8 w-8" />
          </div>
        </div>
        <h2 className="font-display text-xl text-primary-900">ไม่มีสิทธิ์เข้าถึง</h2>
        <p className="mt-2 text-sm text-surface-500">
          {moduleName ? `โมดูล "${moduleName}" ` : 'โมดูลนี้'}ไม่ได้เปิดให้บทบาทของคุณใช้งาน
          หากคิดว่าควรมีสิทธิ์ กรุณาติดต่อผู้ดูแลระบบ
        </p>
        <div className="mt-4 flex justify-center">
          <Badge tone="error">ไม่มีสิทธิ์เข้าถึง</Badge>
        </div>
      </Card>
    </div>
  );
}
