import { formatInTimeZone } from 'date-fns-tz';
import { FrequencyType, NotificationType } from '@prisma/client';
import { isScheduledDay, toLocalDate } from '@/server/domain/streak';
import { isValidIANATimezone } from '@/server/domain/timezone';

export interface NotificationPrefs {
  notifFreezeAlerts: boolean;
  notifDailyCheckIn: boolean;
  notifCommunityActivity: boolean;
  notifWeeklyDigest: boolean;
}

export interface SchedulableHabitSnapshot {
  id: string;
  name: string;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
  intervalDays: number | null;
  startDate: Date;
  targetPerPeriod: number | null;
  completedToday: boolean;
  frozenToday: boolean;
}

export interface WeeklyDigestSnapshot {
  completedLast7Days: number;
  xpEarnedLast7Days: number;
}

export interface ScheduledNotificationInput {
  nowUtc: Date;
  timezone: string;
  prefs: Pick<NotificationPrefs, 'notifFreezeAlerts' | 'notifDailyCheckIn' | 'notifWeeklyDigest'>;
  habits: SchedulableHabitSnapshot[];
  weeklyStats: WeeklyDigestSnapshot;
}

export interface NotificationDraft {
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
}

export interface LocalClock {
  ymd: string;
  hour: number;
  minute: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  localDate: Date;
}

export function getLocalClock(instantUtc: Date, timezone: string): LocalClock {
  const safeTz = isValidIANATimezone(timezone) ? timezone.trim() : 'UTC';
  const ymd = formatInTimeZone(instantUtc, safeTz, 'yyyy-MM-dd');
  const hour = Number(formatInTimeZone(instantUtc, safeTz, 'H'));
  const minute = Number(formatInTimeZone(instantUtc, safeTz, 'm'));
  const localDate = toLocalDate(instantUtc, safeTz);

  return {
    ymd,
    hour,
    minute,
    dayOfWeek: localDate.getUTCDay(),
    localDate,
  };
}

function summarizeHabitNames(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length <= 2) return names.join(' & ');
  return `${names.slice(0, 2).join(', ')} +${names.length - 2} more`;
}

/**
 * Computes any scheduled notifications due for the user at `nowUtc` in their local timezone.
 * Dedupe keys ensure each notification is emitted at most once per day or Sunday week.
 */
export function buildScheduledNotifications(
  input: ScheduledNotificationInput
): NotificationDraft[] {
  const { nowUtc, timezone, prefs, habits, weeklyStats } = input;
  const clock = getLocalClock(nowUtc, timezone);
  const drafts: NotificationDraft[] = [];

  const pendingToday = habits.filter(
    (h) => !h.completedToday && !h.frozenToday && isScheduledDay(h, clock.localDate)
  );

  // 1. Streak Freeze Alerts: 2 hours before midnight (22:00 - 23:59 local time)
  if (prefs.notifFreezeAlerts && clock.hour >= 22 && pendingToday.length > 0) {
    const names = summarizeHabitNames(pendingToday.map((h) => h.name));
    const countLabel =
      pendingToday.length === 1 ? '1 unchecked habit' : `${pendingToday.length} unchecked habits`;
    drafts.push({
      type: NotificationType.STREAK_FREEZE_ALERT,
      title: 'Streak Freeze Alert',
      body: `Less than 2 hours before midnight — ${countLabel} (${names}). Check in or use a streak freeze to protect your streak!`,
      href: '/home',
      dedupeKey: `freeze-alert:${clock.ymd}`,
    });
  }

  // 2. Daily Check-in Reminder: evening (>= 18:00 local time) when habits are unchecked
  // Skip if the 22:00+ freeze alert already fired so the user isn't double-notified at night.
  const freezeAlertAlreadyHandling = prefs.notifFreezeAlerts && clock.hour >= 22;
  if (
    prefs.notifDailyCheckIn &&
    clock.hour >= 18 &&
    !freezeAlertAlreadyHandling &&
    pendingToday.length > 0
  ) {
    const names = summarizeHabitNames(pendingToday.map((h) => h.name));
    drafts.push({
      type: NotificationType.DAILY_CHECKIN_REMINDER,
      title: 'Daily Check-in Reminder',
      body: `Evening check-in: ${pendingToday.length} habit${pendingToday.length === 1 ? '' : 's'} remaining today (${names}).`,
      href: '/home',
      dedupeKey: `daily-checkin:${clock.ymd}`,
    });
  }

  // 3. Weekly Consistency Digest: Sunday morning onwards (dayOfWeek === 0, hour >= 7)
  if (prefs.notifWeeklyDigest && clock.dayOfWeek === 0 && clock.hour >= 7) {
    const completedLabel =
      weeklyStats.completedLast7Days === 1
        ? '1 habit check-in'
        : `${weeklyStats.completedLast7Days} habit check-ins`;
    drafts.push({
      type: NotificationType.WEEKLY_DIGEST,
      title: 'Weekly Consistency Digest',
      body: `Sunday summary: ${completedLabel} completed and ${weeklyStats.xpEarnedLast7Days} XP earned over the last 7 days.`,
      href: '/analytics',
      dedupeKey: `weekly-digest:${clock.ymd}`,
    });
  }

  return drafts;
}

export function formatJournalReactionNotification(params: {
  actorId: string;
  actorName: string | null;
  journalId: string;
  journalTitle: string;
}): NotificationDraft {
  const actor = params.actorName?.trim() || 'Someone';
  return {
    type: NotificationType.JOURNAL_REACTION,
    title: 'New reaction on your journal',
    body: `${actor} liked "${params.journalTitle}".`,
    href: `/journals/${params.journalId}`,
    dedupeKey: `journal-like:${params.journalId}:${params.actorId}`,
  };
}

export function formatJournalCommentNotification(params: {
  commentId: string;
  actorName: string | null;
  journalId: string;
  journalTitle: string;
  content: string;
}): NotificationDraft {
  const actor = params.actorName?.trim() || 'Someone';
  const trimmed = params.content.trim();
  const preview = trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed;
  return {
    type: NotificationType.JOURNAL_COMMENT,
    title: 'New comment on your journal',
    body: `${actor} commented on "${params.journalTitle}": "${preview}"`,
    href: `/journals/${params.journalId}`,
    dedupeKey: `journal-comment:${params.commentId}`,
  };
}
