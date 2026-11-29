import { describe, it, expect } from 'vitest';
import {
  applyFrozenEntriesToHeatmapDays,
  applyTodayCompletionToHeatmapDays,
  computeStreaksFromHeatmapDays,
  formatHeatmapDayDate,
  formatLocalYmd,
  generateMockHeatmapData,
  getHeatmapCellDescription,
  isValidHeatmapYmd,
  type HeatmapDay,
} from '@/components/habits/HistoryHeatmap';

describe('HistoryHeatmap simultaneous completion updates', () => {
  it('marks today as kept when habit is marked complete, even if today was absent or pending', () => {
    const today = '2026-11-28';
    const initialDays: HeatmapDay[] = [
      { date: '2026-11-27', status: 'kept', note: 'Yesterday' },
      { date: today, status: 'not_scheduled', note: 'Pending' },
    ];

    const updated = applyTodayCompletionToHeatmapDays(initialDays, today, true);
    const todayEntry = updated.find((d) => d.date === today);

    expect(todayEntry?.status).toBe('kept');
    expect(todayEntry?.note).toContain('+10 XP');

    // Also works when today was not yet present in days array
    const appended = applyTodayCompletionToHeatmapDays(
      [{ date: '2026-11-27', status: 'kept' }],
      today,
      true
    );
    expect(appended.find((d) => d.date === today)?.status).toBe('kept');
  });

  it('reverts today from kept to not_scheduled when unchecked without overwriting frozen days', () => {
    const today = '2026-11-28';
    const keptDays: HeatmapDay[] = [
      { date: '2026-11-27', status: 'kept' },
      { date: today, status: 'kept', note: 'Completed today! +10 XP' },
    ];

    const reverted = applyTodayCompletionToHeatmapDays(keptDays, today, false);
    expect(reverted.find((d) => d.date === today)?.status).toBe('not_scheduled');

    const frozenDays: HeatmapDay[] = [{ date: today, status: 'frozen', freezeReason: 'Travel' }];
    const stillFrozen = applyTodayCompletionToHeatmapDays(frozenDays, today, false);
    expect(stillFrozen.find((d) => d.date === today)?.status).toBe('frozen');
  });

  it('formats local dates without UTC day shifting', () => {
    const d = new Date(2026, 10, 28, 0, 15, 0); // Nov 28, 2026 00:15 local
    expect(formatLocalYmd(d)).toBe('2026-11-28');
  });

  it('overlays restored freeze entries onto heatmap days as frozen with reason and note', () => {
    const baseDays: HeatmapDay[] = [
      { date: '2026-11-27', status: 'missed', note: 'Goal not met' },
      { date: '2026-11-28', status: 'kept' },
    ];

    const updated = applyFrozenEntriesToHeatmapDays(baseDays, [
      { date: '2026-11-27', reason: 'Sick', note: 'Had a fever' },
      { date: '2026-11-26', reason: 'Travel', note: 'Flight day' },
    ]);

    const nov27 = updated.find((d) => d.date === '2026-11-27');
    const nov26 = updated.find((d) => d.date === '2026-11-26');
    expect(nov27?.status).toBe('frozen');
    expect(nov27?.freezeReason).toBe('Sick');
    expect(nov27?.freezeNote).toBe('Had a fever');
    expect(nov26?.status).toBe('frozen');
    expect(nov26?.freezeReason).toBe('Travel');
  });

  it('never renders "Invalid Date" or "Scheduled for today" for invalid, padding, future, or past off-plan cells', () => {
    const today = '2026-11-29';

    expect(isValidHeatmapYmd('pad-5-4-0-0')).toBe(false);
    expect(isValidHeatmapYmd('2026-02-30')).toBe(false);
    expect(isValidHeatmapYmd('2026-11-29')).toBe(true);

    expect(formatHeatmapDayDate('pad-5-4-0-0')).toBe('Not Scheduled');
    expect(formatHeatmapDayDate('future-11-0-0-0')).toBe('Future Month');
    expect(formatHeatmapDayDate('2026-02-30')).toBe('Not Scheduled');

    const padDesc = getHeatmapCellDescription(
      { date: 'pad-5-4-0-0', status: 'not_scheduled', note: 'Off-schedule.' },
      today
    );
    expect(padDesc.label).toBe('Not Scheduled');
    expect(padDesc.detail).not.toContain('Scheduled for today');

    const pastRestDesc = getHeatmapCellDescription(
      { date: '2026-03-10', status: 'not_scheduled', note: 'Habit not started yet.' },
      today
    );
    expect(pastRestDesc.detail).toBe('Habit not started yet.');

    const futureDesc = getHeatmapCellDescription(
      { date: '2026-12-05', status: 'not_scheduled' },
      today
    );
    expect(futureDesc.detail).not.toContain('Scheduled for today');

    const todayDueDesc = getHeatmapCellDescription(
      { date: today, status: 'not_scheduled' },
      today
    );
    expect(todayDueDesc.label).toContain('(Today)');
    expect(todayDueDesc.detail).toContain('Scheduled for today');
  });

  it('keeps generated heatmap current and longest streaks strictly in sync with habit stats', () => {
    const today = formatLocalYmd(new Date());

    const completedDays = generateMockHeatmapData(
      52,
      undefined,
      'demo-2',
      7,
      10,
      '2026-06-01',
      true
    );
    const streaksCompleted = computeStreaksFromHeatmapDays(completedDays, today);
    expect(streaksCompleted).toEqual({ current: 7, longest: 10 });

    const activeDays = completedDays.filter(
      (d) => d.date >= '2026-06-01' && d.date <= today
    );
    expect(activeDays.some((d) => d.status === 'missed')).toBe(true);
    expect(activeDays.some((d) => d.status === 'kept')).toBe(true);

    const pendingDays = generateMockHeatmapData(
      52,
      undefined,
      'demo-2',
      6,
      10,
      '2026-06-01',
      false
    );
    expect(pendingDays.find((d) => d.date === today)?.status).toBe('not_scheduled');
    expect(computeStreaksFromHeatmapDays(pendingDays, today)).toEqual({
      current: 6,
      longest: 10,
    });
  });
});
