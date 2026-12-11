import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';
import { loadStock, type SItem } from '../data';
import { PickEnvCtx, type PickEnv } from './env';
import { Picklist } from './Picklist';

/** Menu page "ใบหยิบสินค้า": same permission as stock (view = look, full = work). */
export function PicklistPage() {
  const { access, branches, profile, user } = useAuth();
  const [items, setItems] = useState<SItem[]>([]);
  // Stock products are read once, quietly, just to recognise scanned barcodes. If it fails the pick list still works from the PDF alone.
  useEffect(() => { if (access.stock !== 'none') loadStock().then(setItems).catch(() => {}); }, [access.stock]);
  const env = useMemo<PickEnv>(() => ({
    items,
    branchList: branches.filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name })),
    branch: null,
    canEdit: access.stock === 'full',
    demo: false,
    userName: 'เว็บ:' + (profile?.nickname || profile?.full_name || user?.email?.split('@')[0] || ''),
  }), [items, branches, access.stock, profile, user]);
  if (access.stock === 'none') return <NoAccess moduleName="ใบหยิบสินค้า" />;
  return <PickEnvCtx.Provider value={env}><Picklist /></PickEnvCtx.Provider>;
}
