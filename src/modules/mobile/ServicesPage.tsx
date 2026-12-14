import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, X, Plus, Minus, Star } from 'lucide-react';
import { useNav } from '@/components/mobile/Layout';
import { CATEGORIES, FAV_MAX, useFavourites, useMenu, type MenuItem } from '@/lib/menu';

/** "ดูทั้งหมด": every menu grouped by category, with editable favourites on top. */
export function ServicesPage() {
  const { go } = useNav();
  const menu = useMenu();
  const [favs, toggle] = useFavourites(menu);
  const [editing, setEditing] = useState(false);
  const [q, setQ] = useState('');
  const term = q.trim();
  const found = term ? menu.filter((m) => m.label.includes(term)) : null;
  const full = favs.length >= FAV_MAX;

  const tile = (m: MenuItem, i: number) => {
    const fav = favs.some((f) => f.key === m.key);
    const canAdd = !fav && !full;
    return (
      <motion.button
        layout
        key={m.key}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(i, 12) * 0.02 }}
        whileTap={{ scale: 0.92 }}
        onClick={() => (editing ? (fav || canAdd) && toggle(m.key) : go(m.key))}
        aria-label={editing ? `${fav ? 'เอาออกจาก' : 'เพิ่มใน'}รายการโปรด: ${m.label}` : m.label}
        className={`relative flex min-h-[96px] flex-col items-center gap-2 rounded-2xl px-1 pt-2 transition hover:bg-[var(--bg)] ${editing && !fav && !canAdd ? 'opacity-40' : ''}`}
      >
        <span className="grid h-[52px] w-[52px] place-items-center rounded-2xl" style={{ background: `${m.tint}14`, color: m.tint }}>
          <m.icon size={26} strokeWidth={1.9} />
        </span>
        <span className="line-clamp-2 w-full break-words text-center text-[13px] leading-tight text-[var(--ink-2)]">{m.label}</span>
        {m.soon && <span className="-mt-1 rounded-full bg-[var(--bg)] px-2 text-[10px] font-semibold text-[var(--ink-3)]">เร็วๆ นี้</span>}
        <AnimatePresence>
          {editing && (fav || canAdd) && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
              className={`absolute right-2 top-1 grid h-6 w-6 place-items-center rounded-full text-white shadow ${fav ? 'bg-[var(--danger)]' : 'bg-[var(--success)]'}`}>
              {fav ? <Minus size={14} strokeWidth={3} /> : <Plus size={14} strokeWidth={3} />}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    );
  };

  const grid = 'grid grid-cols-4 gap-y-1 sm:grid-cols-6 lg:grid-cols-8';

  return (
    <div className="space-y-3">
      <label className="m-card flex h-12 items-center gap-2 px-4">
        <Search size={20} className="shrink-0 text-[var(--ink-3)]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเมนู" aria-label="ค้นหาเมนู"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-[var(--ink)] outline-none focus:ring-0" />
        {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้นหา" className="grid h-9 w-9 place-items-center"><X size={18} /></button>}
      </label>

      {found ? (
        <section className="m-card p-4">
          <h2 className="mb-2 text-[17px] font-bold text-[var(--ink)]">ผลการค้นหา "{term}"</h2>
          {found.length ? <div className={grid}>{found.map(tile)}</div> : <p className="py-8 text-center text-[var(--ink-3)]">ไม่พบเมนูที่ค้นหา</p>}
        </section>
      ) : (
        <>
          <section className="m-card p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[17px] font-bold text-[var(--ink)]">
                <Star size={18} className="text-[var(--c-amber)]" /> รายการโปรด
                <span className="num text-sm font-medium text-[var(--ink-3)]">{favs.length}/{FAV_MAX}</span>
              </h2>
              <button onClick={() => setEditing((v) => !v)} className={`min-h-[40px] rounded-full px-4 text-sm font-bold ${editing ? 'text-white' : 'text-[var(--link)]'}`}
                style={editing ? { background: 'var(--brand-grad)' } : undefined}>
                {editing ? 'เสร็จ' : 'แก้ไข'}
              </button>
            </div>
            {editing && <p className="mb-2 text-sm text-[var(--ink-3)]">แตะ − เพื่อเอาออก แตะ + ที่เมนูด้านล่างเพื่อเพิ่ม (สูงสุด {FAV_MAX})</p>}
            {favs.length ? <div className={grid}>{favs.map(tile)}</div>
              : <p className="py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มีรายการโปรด กด "แก้ไข" เพื่อเพิ่ม</p>}
          </section>

          {CATEGORIES.map((c) => {
            const items = menu.filter((m) => m.cat === c.key);
            if (!items.length) return null;
            return (
              <section key={c.key} className="m-card p-4">
                <h2 className="mb-2 text-[17px] font-bold text-[var(--ink)]">{c.label}</h2>
                {c.note && <p className="-mt-1 mb-2 text-xs text-[var(--ink-3)]">{c.note}</p>}
                <div className={grid}>{items.map(tile)}</div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
