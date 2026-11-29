import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FrequencyType, NotificationType, Prisma } from '@prisma/client';
import {
  buildScheduledNotifications,
  formatJournalCommentNotification,
  formatJournalReactionNotification,
  getLocalClock,
} from '@/server/domain/notifications';
import { prisma } from '@/server/lib/prisma';
import {
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyJournalComment,
  notifyJournalLike,
} from '@/server/services/notifications';
import { GET as getNotificationsHandler, PATCH as patchNotificationsHandler } from '@app/api/notifications/route';
import { POST as markNotificationReadHandler } from '@app/api/notifications/[id]/read/route';
import { PATCH as patchMeHandler } from '@app/api/me/route';
import { AppError } from '@/server/lib/api';

vi.mock('@/server/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    habit: {
      findMany: vi.fn(),
    },
    checkIn: {
      count: vi.fn(),
    },
    xpEvent: {
      aggregate: vi.fn(),
    },
    journal: {
      findUnique: vi.fn(),
    },
    notification: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

const mockHabit = (overrides: Partial<{
  id: string;
  name: string;
  completedToday: boolean;
  frozenToday: boolean;
  frequencyType: FrequencyType;
  daysOfWeek: number[];
}> = {}) => ({
  id: overrides.id ?? 'habit-1',
  name: overrides.name ?? 'Read a book',
  frequencyType: overrides.frequencyType ?? FrequencyType.DAILY,
  daysOfWeek: overrides.daysOfWeek ?? [],
  intervalDays: null,
  startDate: new Date('2026-11-01T00:00:00Z'),
  targetPerPeriod: null,
  completedToday: overrides.completedToday ?? false,
  frozenToday: overrides.frozenToday ?? false,
});

describe('Domain: Notification triggers & timezone windows', () => {
  it('triggers Streak Freeze Alert within 2 hours of midnight in user timezone', () => {
    // 2026-11-29T17:00:00Z is 22:30 in Asia/Kolkata (within 2h of midnight)
    const nowUtc = new Date('2026-11-29T17:00:00Z');
    const clock = getLocalClock(nowUtc, 'Asia/Kolkata');
    expect(clock.ymd).toBe('2026-11-29');
    expect(clock.hour).toBe(22);

    const drafts = buildScheduledNotifications({
      nowUtc,
      timezone: 'Asia/Kolkata',
      prefs: {
        notifFreezeAlerts: true,
        notifDailyCheckIn: true,
        notifWeeklyDigest: false,
      },
      habits: [mockHabit({ name: 'Drink 2L water', completedToday: false })],
      weeklyStats: { completedLast7Days: 5, xpEarnedLast7Days: 100 },
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      type: NotificationType.STREAK_FREEZE_ALERT,
      dedupeKey: 'freeze-alert:2026-11-29',
      href: '/home',
    });
    expect(drafts[0].body).toContain('Drink 2L water');
  });

  it('triggers Daily Check-in Reminder in evening before 22:00 and respects preference flag', () => {
    // 19:00 UTC on Monday 2026-11-30
    const nowUtc = new Date('2026-11-30T19:00:00Z');

    const enabledDrafts = buildScheduledNotifications({
      nowUtc,
      timezone: 'UTC',
      prefs: {
        notifFreezeAlerts: true,
        notifDailyCheckIn: true,
        notifWeeklyDigest: true,
      },
      habits: [mockHabit({ name: 'Meditate', completedToday: false })],
      weeklyStats: { completedLast7Days: 3, xpEarnedLast7Days: 60 },
    });

    expect(enabledDrafts).toHaveLength(1);
    expect(enabledDrafts[0].type).toBe(NotificationType.DAILY_CHECKIN_REMINDER);
    expect(enabledDrafts[0].dedupeKey).toBe('daily-checkin:2026-11-30');

    const disabledDrafts = buildScheduledNotifications({
      nowUtc,
      timezone: 'UTC',
      prefs: {
        notifFreezeAlerts: true,
        notifDailyCheckIn: false,
        notifWeeklyDigest: true,
      },
      habits: [mockHabit({ name: 'Meditate', completedToday: false })],
      weeklyStats: { completedLast7Days: 3, xpEarnedLast7Days: 60 },
    });

    expect(disabledDrafts).toHaveLength(0);
  });

  it('does not trigger freeze or daily reminder when all scheduled habits are completed or frozen', () => {
    const nowUtc = new Date('2026-11-29T22:30:00Z');
    const drafts = buildScheduledNotifications({
      nowUtc,
      timezone: 'UTC',
      prefs: {
        notifFreezeAlerts: true,
        notifDailyCheckIn: true,
        notifWeeklyDigest: false,
      },
      habits: [
        mockHabit({ id: 'h1', completedToday: true }),
        mockHabit({ id: 'h2', frozenToday: true }),
      ],
      weeklyStats: { completedLast7Days: 7, xpEarnedLast7Days: 140 },
    });

    expect(drafts).toHaveLength(0);
  });

  it('triggers Weekly Consistency Digest on Sunday morning when enabled', () => {
    // 2026-11-29 is Sunday, 09:00 UTC
    const sundayMorning = new Date('2026-11-29T09:00:00Z');
    const drafts = buildScheduledNotifications({
      nowUtc: sundayMorning,
      timezone: 'UTC',
      prefs: {
        notifFreezeAlerts: true,
        notifDailyCheckIn: true,
        notifWeeklyDigest: true,
      },
      habits: [mockHabit({ completedToday: false })],
      weeklyStats: { completedLast7Days: 12, xpEarnedLast7Days: 240 },
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      type: NotificationType.WEEKLY_DIGEST,
      dedupeKey: 'weekly-digest:2026-11-29',
      href: '/analytics',
    });
    expect(drafts[0].body).toContain('12 habit check-ins completed');
    expect(drafts[0].body).toContain('240 XP earned');
  });

  it('formats reaction and truncated comment notifications accurately', () => {
    const reaction = formatJournalReactionNotification({
      actorId: 'u2',
      actorName: 'Alex',
      journalId: 'j1',
      journalTitle: 'Morning Focus',
    });
    expect(reaction.type).toBe(NotificationType.JOURNAL_REACTION);
    expect(reaction.dedupeKey).toBe('journal-like:j1:u2');
    expect(reaction.href).toBe('/journals/j1');

    const longComment = 'a'.repeat(100);
    const comment = formatJournalCommentNotification({
      commentId: 'c1',
      actorName: 'Alex',
      journalId: 'j1',
      journalTitle: 'Morning Focus',
      content: longComment,
    });
    expect(comment.type).toBe(NotificationType.JOURNAL_COMMENT);
    expect(comment.dedupeKey).toBe('journal-comment:c1');
    expect(comment.body).toContain('...');
  });
});

describe('Services & API: Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('notifyJournalLike creates notification for author and ignores duplicate P2002', async () => {
    vi.mocked(prisma.journal.findUnique).mockResolvedValue({
      id: 'j1',
      title: 'Deep Work',
      authorId: 'author-1',
      author: { notifCommunityActivity: true },
    } as any);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ name: 'Maya' } as any);
    vi.mocked(prisma.notification.create).mockResolvedValue({ id: 'n1' } as any);

    const created = await notifyJournalLike({ actorId: 'actor-2', journalId: 'j1' });
    expect(created).toBe(true);
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'author-1',
          type: NotificationType.JOURNAL_REACTION,
          dedupeKey: 'journal-like:j1:actor-2',
        }),
      })
    );

    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002',
      clientVersion: '5.10.0',
    });
    vi.mocked(prisma.notification.create).mockRejectedValueOnce(p2002);
    const duplicateResult = await notifyJournalLike({ actorId: 'actor-2', journalId: 'j1' });
    expect(duplicateResult).toBe(false);
  });

  it('notifyJournalComment skips self-comments and disabled preferences', async () => {
    vi.mocked(prisma.journal.findUnique).mockResolvedValue({
      id: 'j1',
      title: 'Deep Work',
      authorId: 'user-1',
      author: { notifCommunityActivity: true },
    } as any);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ name: 'Riya' } as any);

    const selfResult = await notifyJournalComment({
      actorId: 'user-1',
      journalId: 'j1',
      commentId: 'c1',
      content: 'My own note',
    });
    expect(selfResult).toBe(false);
    expect(prisma.notification.create).not.toHaveBeenCalled();

    vi.mocked(prisma.journal.findUnique).mockResolvedValue({
      id: 'j1',
      title: 'Deep Work',
      authorId: 'user-2',
      author: { notifCommunityActivity: false },
    } as any);
    const disabledResult = await notifyJournalComment({
      actorId: 'user-1',
      journalId: 'j1',
      commentId: 'c2',
      content: 'Nice entry!',
    });
    expect(disabledResult).toBe(false);
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('scopes markNotificationRead to userId and rejects foreign notification IDs', async () => {
    vi.mocked(prisma.notification.findFirst).mockResolvedValue(null);

    await expect(markNotificationRead('user-1', 'notif-other')).rejects.toThrow(AppError);
    expect(prisma.notification.findFirst).toHaveBeenCalledWith({
      where: { id: 'notif-other', userId: 'user-1' },
      select: { id: true, readAt: true },
    });

    vi.mocked(prisma.notification.findFirst).mockResolvedValue({
      id: 'notif-1',
      readAt: null,
    } as any);
    vi.mocked(prisma.notification.update).mockResolvedValue({ id: 'notif-1' } as any);
    vi.mocked(prisma.notification.count).mockResolvedValue(2);

    const res = await markNotificationRead('user-1', 'notif-1');
    expect(res).toEqual({ success: true, unreadCount: 2 });
  });

  it('GET /api/notifications, PATCH /api/notifications, POST /read, and PATCH /api/me prefs work end-to-end', async () => {
    const authUser = {
      id: 'user-1',
      email: 'riya@example.com',
      name: 'Riya',
      timezone: 'UTC',
      xp: 100,
      level: 2,
      freezesRemaining: 3,
      createdAt: new Date(),
    };
    vi.mocked(prisma.user.findFirst).mockResolvedValue(authUser as any);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-1',
      timezone: 'UTC',
      notifFreezeAlerts: false,
      notifDailyCheckIn: false,
      notifWeeklyDigest: false,
    } as any);
    vi.mocked(prisma.notification.findMany).mockResolvedValue([
      {
        id: 'n-1',
        type: NotificationType.JOURNAL_REACTION,
        title: 'New reaction on your journal',
        body: 'Alex liked "Focus".',
        href: '/journals/j1',
        readAt: null,
        createdAt: new Date('2026-11-29T10:00:00Z'),
      },
    ] as any);
    vi.mocked(prisma.notification.count).mockResolvedValue(1);

    const listReq = new Request('http://localhost/api/notifications?limit=10', {
      headers: { authorization: 'Bearer user-1' },
    });
    const listRes = await getNotificationsHandler(listReq);
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.data.unreadCount).toBe(1);
    expect(listJson.data.notifications).toHaveLength(1);

    vi.mocked(prisma.notification.updateMany).mockResolvedValue({ count: 1 });
    const markAllReq = new Request('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: { authorization: 'Bearer user-1' },
    });
    const markAllRes = await patchNotificationsHandler(markAllReq);
    expect(markAllRes.status).toBe(200);
    expect((await markAllRes.json()).data).toEqual({ success: true, unreadCount: 0 });

    vi.mocked(prisma.notification.findFirst).mockResolvedValue({ id: 'n-1', readAt: null } as any);
    vi.mocked(prisma.notification.count).mockResolvedValue(0);
    const markOneReq = new Request('http://localhost/api/notifications/n-1/read', {
      method: 'POST',
      headers: { authorization: 'Bearer user-1' },
    });
    const markOneRes = await markNotificationReadHandler(markOneReq, { params: { id: 'n-1' } });
    expect(markOneRes.status).toBe(200);
    expect((await markOneRes.json()).data).toEqual({ success: true, unreadCount: 0 });

    vi.mocked(prisma.user.update).mockResolvedValue({
      ...authUser,
      notifFreezeAlerts: false,
      notifDailyCheckIn: true,
      notifCommunityActivity: true,
      notifWeeklyDigest: true,
      freezesResetAt: new Date(),
      updatedAt: new Date(),
    } as any);
    const patchMeReq = new Request('http://localhost/api/me', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        authorization: 'Bearer user-1',
      },
      body: JSON.stringify({
        notifFreezeAlerts: false,
        notifWeeklyDigest: true,
      }),
    });
    const patchMeRes = await patchMeHandler(patchMeReq);
    expect(patchMeRes.status).toBe(200);
    const patchMeJson = await patchMeRes.json();
    expect(patchMeJson.data.user.notifFreezeAlerts).toBe(false);
    expect(patchMeJson.data.user.notifWeeklyDigest).toBe(true);
  });

  it('listUserNotifications fetches habits and weekly stats when scheduled preferences are enabled', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: 'user-1',
      timezone: 'UTC',
      notifFreezeAlerts: true,
      notifDailyCheckIn: true,
      notifWeeklyDigest: true,
    } as any);
    vi.mocked(prisma.habit.findMany).mockResolvedValue([
      {
        id: 'h1',
        name: 'Read',
        frequencyType: FrequencyType.DAILY,
        daysOfWeek: [],
        intervalDays: null,
        startDate: new Date('2026-11-01T00:00:00Z'),
        targetPerPeriod: null,
        checkIns: [],
      },
    ] as any);
    vi.mocked(prisma.checkIn.count).mockResolvedValue(5);
    vi.mocked(prisma.xpEvent.aggregate).mockResolvedValue({ _sum: { amount: 120 } } as any);
    vi.mocked(prisma.notification.create).mockResolvedValue({ id: 'n-digest' } as any);
    vi.mocked(prisma.notification.findMany).mockResolvedValue([] as any);
    vi.mocked(prisma.notification.count).mockResolvedValue(1);

    const res = await listUserNotifications('user-1', {
      limit: 10,
      nowUtc: new Date('2026-11-29T09:00:00Z'),
    });

    expect(res.unreadCount).toBe(1);
    expect(prisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          type: NotificationType.WEEKLY_DIGEST,
        }),
      })
    );
  });

  it('markAllNotificationsRead clears unread rows only for authenticated userId', async () => {
    vi.mocked(prisma.notification.updateMany).mockResolvedValue({ count: 3 });
    const res = await markAllNotificationsRead('user-1');
    expect(res).toEqual({ success: true, unreadCount: 0 });
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });
});
