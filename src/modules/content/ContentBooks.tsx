import { GridBook } from './GridBook';

export const EngagementBook = () => <GridBook book="engagement" title="สรุปยอด Engagement" freeze={1} load={() => import('./engagement.json')} />;
export const ChecklistBook = () => <GridBook book="checklist" title="Check list" load={() => import('./checklist.json')} />;
