'use client';

import React, { useState, useMemo } from 'react';
import { ChevronDown, Check, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, HabitItem } from '@/lib/api';
import { ProgressDonut } from '@/components/analytics/ProgressDonut';
import { StreakChart } from '@/components/analytics/StreakChart';
import { TriggerPointsList } from '@/components/analytics/TriggerPointsList';
import { WeeklyBarChart, DayCompletion } from '@/components/analytics/WeeklyBarChart';
import { AiInsightBanner } from '@/components/analytics/AiInsightBanner';
import { useSharedHabits } from '@/lib/habitsStore';

type TimeRange = '7d' | '30d' | '90d';

const RANGE_LABELS: Record<TimeRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

// Keep demo-only variation deterministic and isolated from real account analytics.
const DEMO_ACCOUNT_EMAILS = ['riya@example.com', 'alex@ex.com'];
const DEMO_WEEKLY_RATES = [72, 88, 64, 80, 56, 92, 76];

export default function AnalyticsPage() {
  const [range, setRange] = useState<TimeRange>('7d');
  const [rangeDropdownOpen, setRangeDropdownOpen] = useState(false);
  const {
    habits: sharedHabits,
    maxStreak: sharedMaxStreak,
    completionRate: sharedCompletionRate,
  } = useSharedHabits();

  const { data: userProfile, isLoading: isUserLoading } = useQuery({
    queryKey: ['user-profile'],
    queryFn: async () => {
      try {
        const res = await api.me.get();
        return res.user;
      } catch {
        return null;
      }
    },
    staleTime: 60 * 1000,
  });
  const isDemoAccount = DEMO_ACCOUNT_EMAILS.includes(userProfile?.email.toLowerCase() ?? '');

  // 1. Fetch Trigger Analytics & Completion Rates from GET /api/analytics/triggers
  const { data: analyticsData, isLoading: isAnalyticsLoading } = useQuery({
    queryKey: ['analytics-triggers', range],
    queryFn: async () => {
      try {
        const res = await api.analytics.getTriggers({ range });
        return res;
      } catch {
        return null;
      }
    },
    staleTime: 60 * 1000,
  });

  // 2. Fetch User Habits from GET /api/habits
  const { data: serverHabits, isLoading: isHabitsLoading } = useQuery({
    queryKey: ['analytics-habits'],
    queryFn: async () => {
      try {
        const res = await api.habits.list();
        if (Array.isArray(res)) return res;
        if (Array.isArray((res as any)?.habits)) return (res as any).habits;
        return [];
      } catch {
        return [];
      }
    },
    staleTime: 60 * 1000,
  });

  // 3. Fetch latest AI Insight
  const { data: aiData, isLoading: isAiLoading } = useQuery({
    queryKey: ['ai-latest-insight'],
    queryFn: async () => {
      try {
        const res = await api.ai.getLatest();
        return res.insight;
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  // Calculate streaks strictly from user habits (0 for new accounts with no habits)
  const habitsList: HabitItem[] = useMemo(
    () =>
      Array.isArray(serverHabits)
        ? serverHabits
        : Array.isArray((serverHabits as any)?.habits)
          ? (serverHabits as any).habits
          : [],
    [serverHabits]
  );
  const hasAnyHabits = habitsList.length > 0 || sharedHabits.length > 0;

  const { currentStreak, longestStreak } = useMemo(() => {
    let maxCurrent = 0;
    let maxLongest = 0;
    habitsList.forEach((h: HabitItem) => {
      if (h?.streak) {
        if (h.streak.current > maxCurrent) maxCurrent = h.streak.current;
        if (h.streak.longest > maxLongest) maxLongest = h.streak.longest;
      }
    });

    if (!hasAnyHabits) {
      return { currentStreak: 0, longestStreak: 0 };
    }

    return {
      currentStreak: maxCurrent > 0 ? maxCurrent : sharedMaxStreak,
      longestStreak: Math.max(maxLongest, sharedMaxStreak),
    };
  }, [habitsList, hasAnyHabits, sharedMaxStreak]);

  // Overall progress percentage and delta
  const overallProgress = useMemo(() => {
    if (!hasAnyHabits) return 0;
    if (analyticsData && typeof analyticsData.completionRate === 'number') {
      return analyticsData.completionRate;
    }
    return sharedCompletionRate;
  }, [analyticsData, hasAnyHabits, sharedCompletionRate]);

  // Delta calculation
  const deltaPercent = useMemo(() => {
    if (!hasAnyHabits) return 0;
    const weekly = (analyticsData as any)?.weekly || (analyticsData as any)?.weeklySeries;
    if (Array.isArray(weekly) && weekly.length >= 2) {
      const current = weekly[weekly.length - 1].rate;
      const prev = weekly[weekly.length - 2].rate;
      return Math.round(current - prev);
    }
    return 0;
  }, [analyticsData, hasAnyHabits]);

  // Streak timeline curve series
  const streakSeries = useMemo(() => {
    const pointRatios = [
      0.15, 0.15, 0.28, 0.20, 0.30, 0.58, 0.30, 0.35, 0.60, 0.45, 0.62, 0.55, 1.0,
    ];
    const base = currentStreak;

    const labels =
      range === '7d'
        ? ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7', 'Day 8', 'Day 9', 'Day 10', 'Day 11', 'Day 12', 'Today']
        : range === '30d'
          ? ['D2', 'D5', 'D7', 'D10', 'D12', 'D15', 'D17', 'D20', 'D22', 'D25', 'D27', 'D29', 'Today']
          : ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10', 'W11', 'W12', 'Now'];

    return pointRatios.map((ratio, i) => ({
      date: labels[i] || `Point ${i + 1}`,
      streak:
        base === 0
          ? 0
          : i === pointRatios.length - 1
            ? currentStreak
            : Math.round(base * ratio * 10) / 10,
    }));
  }, [currentStreak, range]);

  // Weekly bar chart data (Mon-Sun)
  const weeklyCompletionData = useMemo<DayCompletion[]>(() => {
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    if (isDemoAccount) {
      return dayLabels.map((day, index) => ({
        day,
        rate: DEMO_WEEKLY_RATES[index],
      }));
    }
    if (!hasAnyHabits) {
      return dayLabels.map((day) => ({ day, rate: 0 }));
    }
    const weeklyByDay = (analyticsData as any)?.weeklyByDay;
    if (Array.isArray(weeklyByDay) && weeklyByDay.length === 7) {
      return dayLabels.map((day, idx) => ({
        day,
        rate: typeof weeklyByDay[idx]?.rate === 'number' ? weeklyByDay[idx].rate : 0,
        scheduled: weeklyByDay[idx]?.scheduled,
        completed: weeklyByDay[idx]?.completed,
      }));
    }
    return [];
  }, [isDemoAccount, hasAnyHabits, analyticsData]);

  const aiInsightCopy = useMemo(() => {
    if (aiData?.content) {
      return aiData.content;
    }
    if (!hasAnyHabits) {
      return 'Create a habit and log check-ins to track your analytics, completion trends, and trigger insights.';
    }
    return `Your current streak is ${currentStreak} days with a ${overallProgress}% completion rate. Keep building consistency!`;
  }, [aiData, hasAnyHabits, currentStreak, overallProgress]);

  const isLoading = isAnalyticsLoading || isHabitsLoading || isUserLoading;

  return (
    <div className="space-y-6 pb-10 max-w-7xl mx-auto">
      {/* Top Header: Title & Time Range Dropdown */}
      <div className="flex items-center justify-between gap-4 pt-1">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#0B1635] tracking-tight">
            Analytics
          </h1>
        </div>

        {/* Range Selector Pill Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setRangeDropdownOpen(!rangeDropdownOpen)}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-full text-xs sm:text-sm font-bold text-[#0B1635] shadow-2xs transition-all cursor-pointer"
            aria-expanded={rangeDropdownOpen}
            aria-haspopup="listbox"
            aria-label="Filter analytics time range"
          >
            <span>{RANGE_LABELS[range]}</span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${rangeDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Dropdown Menu */}
          {rangeDropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setRangeDropdownOpen(false)}
                aria-hidden="true"
              />
              <div
                role="listbox"
                className="absolute right-0 mt-2 w-44 bg-white rounded-2xl shadow-[0_10px_35px_rgba(15,30,72,0.12)] border border-slate-100 py-1.5 z-50 animate-in fade-in zoom-in-95"
              >
                {(['7d', '30d', '90d'] as TimeRange[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="option"
                    aria-selected={range === r}
                    onClick={() => {
                      setRange(r);
                      setRangeDropdownOpen(false);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs sm:text-sm font-semibold flex items-center justify-between text-slate-700 hover:text-[#0B1635] hover:bg-slate-50 transition-colors"
                  >
                    <span>{RANGE_LABELS[r]}</span>
                    {range === r && <Check className="w-4 h-4 text-[#0D9488]" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Row 1: Overall Progress & Streak Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {/* Overall Progress Donut */}
        <ProgressDonut
          percentage={overallProgress}
          deltaPercent={deltaPercent}
          isLoading={isLoading}
        />

        {/* Streak Overview with Area Chart */}
        <StreakChart
          currentStreak={currentStreak}
          longestStreak={longestStreak}
          dataSeries={streakSeries}
          isLoading={isLoading}
        />
      </div>

      {/* Row 2: Trigger Points & Weekly Habit Completion */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {/* Trigger Points List with Progress Bars */}
        <TriggerPointsList
          triggers={analyticsData?.triggers}
          isLoading={isLoading}
        />

        {/* Weekly Habit Completion Bar Chart */}
        <WeeklyBarChart
          data={weeklyCompletionData}
          isDemoData={isDemoAccount}
          isLoading={isLoading}
        />
      </div>

      {/* Bottom: Lavender AI Insight Banner */}
      <AiInsightBanner
        insightText={aiInsightCopy}
        isLoading={isAiLoading}
      />
    </div>
  );
}
