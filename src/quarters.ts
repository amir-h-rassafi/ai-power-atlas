/** Survey periods of the AI-use data. They are read from the data, so a new quarter needs no change here. */
import type { QuarterMeta } from './types';

const ENDS: Record<string, string> = { q1: '03-31', q2: '06-30', h1: '06-30', q3: '09-30', q4: '12-31', h2: '12-31' };

/** The periods a country record holds, oldest first: 'adoption_q2_2026' becomes { key: 'q2_2026', label: 'Q2 2026' }. */
export function quartersOf(record: object | undefined): QuarterMeta[] {
  return Object.keys(record ?? {}).flatMap((k) => {
    const m = /^adoption_([hq][1-4])_(\d{4})$/.exec(k);
    return m && ENDS[m[1]] ? [{ key: `${m[1]}_${m[2]}`, label: `${m[1].toUpperCase()} ${m[2]}`, end: `${m[2]}-${ENDS[m[1]]}` }] : [];
  }).sort((a, b) => a.end.localeCompare(b.end)).map(({ key, label }) => ({ key, label }));
}
