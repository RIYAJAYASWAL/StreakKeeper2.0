import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '@/server/lib/prisma';
import { HabitCategory, FrequencyType, CheckInStatus } from '@prisma/client';
import {
  POST as checkInPostHandler,
  DELETE as checkInDeleteHandler,
} from '@app/api/habits/[id]/checkins/route';
import { toLocalDate, addUtcDays } from '@/server/domain/streak';

describe('Check-in Undo / Revert (DELETE /api/habits/:id/checkins)', () => {
  let ownerId: string;
  let otherUserId: string;
  let habitId: string;

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const owner = await prisma.user.create({
      data: {
        email: `undo_owner_${suffix}@example.com`,
        name: 'Undo Owner',
        timezone: 'UTC',
        xp: 0,
        level: 1,
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `undo_other_${suffix}@example.com`,
        name: 'Other User',
        timezone: 'UTC',
      },
    });
    ownerId = owner.id;
    otherUserId = other.id;

    const yesterday = addUtcDays(toLocalDate(new Date(), 'UTC'), -1);
    const habit = await prisma.habit.create({
      data: {
        userId: ownerId,
        name: 'Daily Reading',
        category: HabitCategory.LEARNING,
        frequencyType: FrequencyType.DAILY,
        startDate: yesterday,
        streak: { create: { current: 1, longest: 1, lastCountedDate: yesterday } },
        checkIns: {
          create: {
            userId: ownerId,
            localDate: yesterday,
            status: CheckInStatus.COMPLETED,
          },
        },
      },
    });
    habitId = habit.id;
  }, 60000);

  afterAll(async () => {
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => {});
    }
    if (otherUserId) {
      await prisma.user.delete({ where: { id: otherUserId } }).catch(() => {});
    }
  }, 60000);

  it('persists undo across refreshes: deletes today check-in, reverts streak 2 -> 1 and XP 10 -> 0, and stays scoped to owner', async () => {
    // 1. Check in today -> streak becomes 2, XP becomes 10
    const postRes = await checkInPostHandler(
      new Request(`http://localhost/api/habits/${habitId}/checkins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${ownerId}`,
        },
        body: JSON.stringify({}),
      }),
      { params: { id: habitId } }
    );
    expect(postRes.status).toBe(201);
    const postJson = await postRes.json();
    expect(postJson.data.streak.current).toBe(2);

    const userAfterCheckIn = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(userAfterCheckIn?.xp).toBe(10);

    // 2. Other user gets 404 (cannot revert another user's check-in)
    const unauthDel = await checkInDeleteHandler(
      new Request(`http://localhost/api/habits/${habitId}/checkins`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${otherUserId}` },
      }),
      { params: { id: habitId } }
    );
    expect(unauthDel.status).toBe(404);

    // 3. Owner undoes today's check-in -> streak reverts to 1, XP reverts to 0, today check-in deleted
    const delRes = await checkInDeleteHandler(
      new Request(`http://localhost/api/habits/${habitId}/checkins`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${ownerId}` },
      }),
      { params: { id: habitId } }
    );
    expect(delRes.status).toBe(200);
    const delJson = await delRes.json();
    expect(delJson.data.reverted).toBe(true);
    expect(delJson.data.streak.current).toBe(1);
    expect(delJson.data.xp).toBe(0);

    // 4. Verify database reflects unmarked state for today & allows re-check-in cleanly
    const today = toLocalDate(new Date(), 'UTC');
    const todayRow = await prisma.checkIn.findUnique({
      where: { habitId_localDate: { habitId, localDate: today } },
    });
    expect(todayRow).toBeNull();

    const userAfterUndo = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(userAfterUndo?.xp).toBe(0);

    const rePostRes = await checkInPostHandler(
      new Request(`http://localhost/api/habits/${habitId}/checkins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${ownerId}`,
        },
        body: JSON.stringify({}),
      }),
      { params: { id: habitId } }
    );
    expect(rePostRes.status).toBe(201);
    const userAfterReCheck = await prisma.user.findUnique({ where: { id: ownerId } });
    expect(userAfterReCheck?.xp).toBe(10);
  }, 60000);
});
