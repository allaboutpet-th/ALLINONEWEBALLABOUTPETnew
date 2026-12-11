import { createContext, useContext } from 'react';
import type { SItem } from '../data';

/** What the pick list needs from its surroundings. It is its own menu page now, not a tab inside the stock page. */
export interface PickEnv {
  /** Stock products: only used to understand a scanned barcode, never to rename or match what the PDF says. */
  items: SItem[];
  branchList: { id: string; name: string }[];
  branch: string | null;
  canEdit: boolean;
  demo: boolean;
  userName: string;
}
export const PickEnvCtx = createContext<PickEnv | null>(null);
export const usePickEnv = () => useContext(PickEnvCtx)!;
