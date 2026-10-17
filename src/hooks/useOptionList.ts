import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';

const cache = new Map<string, string[]>();

export function useOptionList(listKey: string): {
  options: string[];
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const [options, setOptions] = useState<string[]>(cache.get(listKey) ?? []);
  const [loading, setLoading] = useState(!cache.has(listKey));

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('oc_option_lists')
      .select('label, sort_order')
      .eq('list_key', listKey)
      .order('sort_order', { ascending: true });
    const labels = (data ?? []).map((d: { label: string }) => d.label);
    cache.set(listKey, labels);
    setOptions(labels);
    setLoading(false);
  }, [listKey]);

  useEffect(() => {
    if (!cache.has(listKey)) {
      void load();
    }
  }, [listKey, load]);

  return { options, loading, refresh: load };
}

export function clearOptionListCache(listKey?: string) {
  if (listKey) {
    cache.delete(listKey);
  } else {
    cache.clear();
  }
}
