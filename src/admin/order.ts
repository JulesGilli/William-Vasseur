import { supabase } from './supabase';

interface Row {
  id: string;
  ref?: unknown;
  position: number;
}

/**
 * Moves one row and numbers the whole list again. Swapping two neighbours'
 * numbers is not enough: once something has been deleted the numbers have
 * gaps, and a row could land in the wrong place.
 */
export async function moveRow(table: 'projects' | 'products', rows: Row[], from: number, to: number) {
  const next = [...rows];
  next.splice(to, 0, ...next.splice(from, 1));
  const results = await Promise.all(
    next.flatMap((row, i) =>
    row.position === i ? [] : [supabase.from(table).update({ position: i }).eq('id', row.id)]
    )
  );
  return results.find((r) => r.error)?.error ?? null;
}

/** After the last one, whatever has been deleted before it. */
export const nextPosition = (rows: Row[]) => Math.max(-1, ...rows.map((r) => r.position)) + 1;

/** "ART—06" after "ART—05": from the highest number in use, never the count. */
export function nextRef(prefix: string, digits: number, rows: Row[]) {
  const used = rows.map((r) => Number(/(\d+)\s*$/.exec(String(r.ref ?? ''))?.[1] ?? 0));
  return `${prefix}—${String(Math.max(0, ...used) + 1).padStart(digits, '0')}`;
}
