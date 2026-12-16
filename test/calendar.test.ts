import { describe, expect, it } from 'vitest';
import { addMonths, monthGrid, monthLabel, monthOf } from '../shared/calendar';

describe('calendar months', () => {
  it('moves across a year end in both directions', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-11', 14)).toBe('2028-01');
    expect(monthOf('2026-12-16')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('December 2026');
  });

  it('lays December 2026 out Monday first, padded with empty cells', () => {
    const weeks = monthGrid('2026-12'); // 1 December 2026 is a Tuesday
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0].slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(weeks[weeks.length - 1].at(-1)).toBeNull();
  });

  it('handles a month that starts on Monday and a leap February', () => {
    expect(monthGrid('2027-02')[0][0]).toBe('2027-02-01'); // Monday
    expect(monthGrid('2028-02').flat().filter(Boolean)).toHaveLength(29);
  });
});
