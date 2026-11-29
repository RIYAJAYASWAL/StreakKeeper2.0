import { CheckInStatus, Prisma } from '@prisma/client';
import { prisma } from '@/server/lib/prisma';
import { NotFoundError } from '@/server/lib/api';
import { addUtcDays, toLocalDate } from '@/server/domain/streak';
import {
  buildScheduledNotifications,
  formatJournalCommentNotification,
  formatJournalReactionNotification,
  NotificationDraft,
} from '@/server/domain/notifications';

async function insertNotificationIfNew(userId: string, draft: NotificationDraft): Promise<boolean> {
  try {
    await prisma.notification.create({
      data: {
        userId,
        type: draft.type,
        title: draft.title,
        body: draft.body,
        href: draft.href,
        dedupeKey: draft.dedupeKey,
      },
    });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return false;
    }
    throw err;
  }
}

/**
 * Evaluates timezone-aware reminders (freeze alerts, daily evening reminder, weekly digest)
 * for a single user and persists any newly triggered ones idempotently.
 */
export async function evaluateScheduledNotificationsForUser(
  userId: string,
  nowUtc: Date = new Date()
): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      timezone: true,
      notifFreezeAlerts: true,
      notifDailyCheckIn: true,
      notifWeeklyDigest: true,
    },
  });

  if (!user) return 0;
  if (!user.notifFreezeAlerts && !user.notifDailyCheckIn && !user.notifWeeklyDigest) {
    return 0;
  }

  const todayLocal = toLocalDate(nowUtc, user.timezone);

  const needsHabitCheck = user.notifFreezeAlerts || user.notifDailyCheckIn;
  const habits = needsHabitCheck
    ? await prisma.habit.findMany({
        where: { userId, archivedAt: null },
        select: {
          id: true,
          name: true,
          frequencyType: true,
          daysOfWeek: true,
          intervalDays: true,
          startDate: true,
          targetPerPeriod: true,
          checkIns: {
            where: { localDate: todayLocal },
            select: { status: true },
          },
        },
      })
    : [];

  let weeklyStats = { completedLast7Days: 0, xpEarnedLast7Days: 0 };
  if (user.notifWeeklyDigest) {
    const sevenDaysAgoLocal = addUtcDays(todayLocal, -6);
    const sevenDaysAgoInstant = new Date(nowUtc.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [completedLast7Days, xpAgg] = await Promise.all([
      prisma.checkIn.count({
        where: {
          userId,
          status: CheckInStatus.COMPLETED,
          localDate: { gte: sevenDaysAgoLocal, lte: todayLocal },
        },
      }),
      prisma.xpEvent.aggregate({
        where: {
          userId,
          createdAt: { gte: sevenDaysAgoInstant, lte: nowUtc },
        },
        _sum: { amount: true },
      }),
    ]);

    weeklyStats = {
      completedLast7Days,
      xpEarnedLast7Days: xpAgg._sum.amount ?? 0,
    };
  }

  const drafts = buildScheduledNotifications({
    nowUtc,
    timezone: user.timezone,
    prefs: {
      notifFreezeAlerts: user.notifFreezeAlerts,
      notifDailyCheckIn: user.notifDailyCheckIn,
      notifWeeklyDigest: user.notifWeeklyDigest,
    },
    habits: habits.map((h) => ({
      id: h.id,
      name: h.name,
      frequencyType: h.frequencyType,
      daysOfWeek: h.daysOfWeek,
      intervalDays: h.intervalDays,
      startDate: h.startDate,
      targetPerPeriod: h.targetPerPeriod,
      completedToday: h.checkIns.some((c) => c.status === CheckInStatus.COMPLETED),
      frozenToday: h.checkIns.some((c) => c.status === CheckInStatus.FROZEN),
    })),
    weeklyStats,
  });

  let created = 0;
  for (const draft of drafts) {
    if (await insertNotificationIfNew(userId, draft)) {
      created += 1;
    }
  }
  return created;
}

export async function listUserNotifications(
  userId: string,
  options: { limit?: number; nowUtc?: Date } = {}
) {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);

  await evaluateScheduledNotificationsForUser(userId, options.nowUtc ?? new Date());

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        href: true,
        readAt: true,
        createdAt: true,
      },
    }),
    prisma.notification.count({
      where: { userId, readAt: null },
    }),
  ]);

  return { notifications, unreadCount };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const existing = await prisma.notification.findFirst({
    where: { id: notificationId, userId },
    select: { id: true, readAt: true },
  });

  if (!existing) {
    throw new NotFoundError('Notification not found', 'NOT_FOUND');
  }

  if (!existing.readAt) {
    await prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
  }

  const unreadCount = await prisma.notification.count({
    where: { userId, readAt: null },
  });

  return { success: true, unreadCount };
}

export async function markAllNotificationsRead(userId: string) {
  await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });

  return { success: true, unreadCount: 0 };
}

async function resolveJournalNotificationTarget(actorId: string, journalId: string) {
  const [journal, actor] = await Promise.all([
    prisma.journal.findUnique({
      where: { id: journalId },
      select: {
        id: true,
        title: true,
        authorId: true,
        author: { select: { notifCommunityActivity: true } },
      },
    }),
    prisma.user.findUnique({
      where: { id: actorId },
      select: { name: true },
    }),
  ]);

  if (!journal || journal.authorId === actorId || !journal.author.notifCommunityActivity) {
    return null;
  }

  return {
    journalId: journal.id,
    journalTitle: journal.title,
    authorId: journal.authorId,
    actorName: actor?.name ?? null,
  };
}

export async function notifyJournalLike(params: { actorId: string; journalId: string }) {
  const target = await resolveJournalNotificationTarget(params.actorId, params.journalId);
  if (!target) return false;

  const draft = formatJournalReactionNotification({
    actorId: params.actorId,
    actorName: target.actorName,
    journalId: target.journalId,
    journalTitle: target.journalTitle,
  });

  return insertNotificationIfNew(target.authorId, draft);
}

export async function notifyJournalComment(params: {
  actorId: string;
  journalId: string;
  commentId: string;
  content: string;
}) {
  const target = await resolveJournalNotificationTarget(params.actorId, params.journalId);
  if (!target) return false;

  const draft = formatJournalCommentNotification({
    commentId: params.commentId,
    actorName: target.actorName,
    journalId: target.journalId,
    journalTitle: target.journalTitle,
    content: params.content,
  });

  return insertNotificationIfNew(target.authorId, draft);
}
