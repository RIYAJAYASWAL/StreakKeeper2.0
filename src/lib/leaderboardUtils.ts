import type { LeaderboardEntry } from '@/lib/api';

export interface CurrentUserLeaderboardInfo {
  id?: string;
  name?: string | null;
  image?: string | null;
  streak: number;
  longestStreak: number;
  xp: number;
  level: number;
}

export function isCurrentUserLeaderboardEntry(
  entry: LeaderboardEntry,
  currentUserId?: string
): boolean {
  if (entry.userId === 'user-self' || entry.name === 'You') {
    return true;
  }
  if (currentUserId) {
    return entry.userId === currentUserId;
  }
  return entry.name === 'Riya';
}

/**
 * Merges server leaderboard rows with fallback community profiles, deduplicates
 * the authenticated user so they appear once, replaces stale 0-streak seed rows
 * with realistic community streaks, and ranks strictly by streak days descending.
 */
export function buildRankedLeaderboard(
  serverEntries: LeaderboardEntry[],
  fallbackEntries: LeaderboardEntry[],
  currentUser: CurrentUserLeaderboardInfo
): LeaderboardEntry[] {
  const fallbackByName = new Map<string, LeaderboardEntry>();
  for (const fb of fallbackEntries) {
    const key = String(fb.name || '').trim().toLowerCase();
    if (key && key !== 'you') {
      fallbackByName.set(key, fb);
    }
  }

  const normalizedDisplayName =
    currentUser.name?.split(' ')[0]?.trim() || 'You';

  const makeSelfEntry = (base?: LeaderboardEntry): LeaderboardEntry => ({
    userId: currentUser.id || base?.userId || 'user-self',
    name: normalizedDisplayName,
    xp: currentUser.xp,
    level: currentUser.level,
    image: currentUser.image || base?.image || '/images/avatar-riya.jpg',
    currentStreak: currentUser.streak,
    longestStreak: Math.max(currentUser.longestStreak, currentUser.streak),
    rank: 1,
  });

  let selfEntry: LeaderboardEntry | null = null;
  const othersByName = new Map<string, LeaderboardEntry>();

  const considerOther = (entry: LeaderboardEntry) => {
    const key = String(entry.name || '').trim().toLowerCase();
    if (!key || key === 'you') return;
    if (currentUser.id && entry.userId === currentUser.id) return;

    const existing = othersByName.get(key);
    if (!existing || entry.currentStreak > existing.currentStreak) {
      othersByName.set(key, entry);
    }
  };

  for (const entry of serverEntries) {
    if (isCurrentUserLeaderboardEntry(entry, currentUser.id)) {
      if (!selfEntry) {
        selfEntry = makeSelfEntry(entry);
      }
      continue;
    }

    const nameKey = String(entry.name || '').trim().toLowerCase();
    const fallbackMatch = fallbackByName.get(nameKey);
    if (entry.currentStreak > 0) {
      considerOther({
        ...entry,
        image: entry.image || fallbackMatch?.image || null,
      });
    } else if (fallbackMatch) {
      // Stale seed user in DB whose check-ins aged out -> use realistic community streak
      considerOther({
        ...fallbackMatch,
        userId: entry.userId,
        image: entry.image || fallbackMatch.image,
      });
    }
  }

  // Supplement with active fallback entries so the global board is never sparse or all-zero
  for (const fb of fallbackEntries) {
    if (isCurrentUserLeaderboardEntry(fb, currentUser.id)) {
      if (!selfEntry) {
        selfEntry = makeSelfEntry(fb);
      }
      continue;
    }
    considerOther(fb);
  }

  if (!selfEntry) {
    selfEntry = makeSelfEntry();
  }

  const combined = [selfEntry, ...Array.from(othersByName.values())];

  // Sort strictly by currentStreak DESC, then longestStreak DESC, then xp DESC
  combined.sort((a, b) => {
    if (b.currentStreak !== a.currentStreak) {
      return b.currentStreak - a.currentStreak;
    }
    if (b.longestStreak !== a.longestStreak) {
      return b.longestStreak - a.longestStreak;
    }
    return b.xp - a.xp;
  });

  // Assign ranks strictly according to sorted streak order
  let currentRank = 1;
  return combined.map((entry, idx) => {
    if (idx > 0) {
      const prev = combined[idx - 1];
      if (
        entry.currentStreak !== prev.currentStreak ||
        entry.longestStreak !== prev.longestStreak ||
        entry.xp !== prev.xp
      ) {
        currentRank = idx + 1;
      }
    }
    return {
      ...entry,
      rank: currentRank,
    };
  });
}
