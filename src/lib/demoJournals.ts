export interface JournalItem {
  id: string;
  title: string;
  body: string;
  category: 'FITNESS' | 'MINDFULNESS' | 'PRODUCTIVITY' | 'LEARNING' | 'HEALTH' | 'OTHER';
  visibility: 'PUBLIC' | 'PRIVATE';
  createdAt: string;
  authorId?: string;
  author?: {
    id: string;
    name: string;
  };
  habitId?: string | null;
  habit?: {
    id: string;
    name: string;
    category: string;
  } | null;
  likesCount?: number;
  commentsCount?: number;
  likeCount?: number;
  commentCount?: number;
  imageUrl?: string;
}

const JOURNAL_TITLE_IMAGES: Array<{ match: string; imageUrl: string }> = [
  { match: 'Finding Balance', imageUrl: '/images/finding-balance.png' },
  { match: 'Small Changes', imageUrl: '/images/small-changes.png' },
  { match: 'Fitness Journey', imageUrl: '/images/fitness-journey.png' },
  { match: 'Clarity in Stillness', imageUrl: '/images/meditation.png' },
  { match: 'System Design Insights', imageUrl: '/images/settings.png' },
];

/**
 * Resolve custom card/badge artwork for a journal entry by explicit imageUrl or title.
 */
export function resolveJournalImageUrl(journal: {
  imageUrl?: string | null;
  title: string;
}): string | undefined {
  if (journal.imageUrl) return journal.imageUrl;
  const hit = JOURNAL_TITLE_IMAGES.find((entry) =>
    journal.title.toLowerCase().includes(entry.match.toLowerCase())
  );
  return hit?.imageUrl;
}

export const JOURNAL_CATEGORY_META: Record<
  string,
  {
    gradient: string;
    tags: string[];
    accent: string;
    bgAccent: string;
    icon: string;
  }
> = {
  FITNESS: {
    gradient: 'from-amber-400 via-orange-500 to-rose-500',
    tags: ['#Fitness', '#Wellness', '#Discipline'],
    accent: 'text-amber-700',
    bgAccent: 'bg-amber-50 border-amber-200/60',
    icon: '⚡',
  },
  MINDFULNESS: {
    gradient: 'from-indigo-400 via-purple-500 to-pink-500',
    tags: ['#Mindfulness', '#Peace', '#Stillness'],
    accent: 'text-purple-700',
    bgAccent: 'bg-purple-50 border-purple-200/60',
    icon: '✨',
  },
  PRODUCTIVITY: {
    gradient: 'from-cyan-400 via-blue-500 to-indigo-600',
    tags: ['#Productivity', '#SelfCare', '#Focus'],
    accent: 'text-sky-700',
    bgAccent: 'bg-sky-50 border-sky-200/60',
    icon: '🚀',
  },
  LEARNING: {
    gradient: 'from-emerald-400 via-teal-500 to-cyan-600',
    tags: ['#Learning', '#Reading', '#Growth'],
    accent: 'text-emerald-700',
    bgAccent: 'bg-emerald-50 border-emerald-200/60',
    icon: '📚',
  },
  HEALTH: {
    gradient: 'from-rose-400 via-pink-500 to-amber-500',
    tags: ['#Health', '#Nutrition', '#Vitality'],
    accent: 'text-rose-700',
    bgAccent: 'bg-rose-50 border-rose-200/60',
    icon: '🌱',
  },
  OTHER: {
    gradient: 'from-slate-400 via-slate-600 to-navy-900',
    tags: ['#Reflections', '#Habits', '#Consistency'],
    accent: 'text-slate-700',
    bgAccent: 'bg-slate-50 border-slate-200/60',
    icon: '📓',
  },
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEMO_JOURNALS: JournalItem[] = [
  {
    id: 'demo-1',
    title: 'Finding Balance in My Routine',
    body: 'Over the past two weeks, balancing intense work hours with daily evening mindfulness has transformed my resting heart rate and sleep clarity.\n\nKey takeaways:\n1. Consistent small efforts compound faster than periodic marathons.\n2. Protecting 15 minutes before bed prepares the nervous system for restorative sleep.\n3. Keep going even when momentum dips!',
    category: 'MINDFULNESS',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 1 * DAY_MS).toISOString(),
    author: { id: 'u-aarav', name: 'Aarav' },
    likesCount: 24,
    commentsCount: 6,
    imageUrl: '/images/finding-balance.png',
  },
  {
    id: 'demo-2',
    title: 'Small Changes, Big Results',
    body: 'Waking up just 20 minutes earlier to organize my top three needle-moving tasks before opening emails reduced daily fatigue by half.\n\nKey takeaways:\n1. Focus on tiny daily habit shifts.\n2. Momentum breeds energy and discipline.\n3. Action before motivation every time.',
    category: 'PRODUCTIVITY',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 2 * DAY_MS).toISOString(),
    author: { id: 'u-aarav', name: 'Aarav' },
    likesCount: 18,
    commentsCount: 4,
    imageUrl: '/images/small-changes.png',
  },
  {
    id: 'demo-3',
    title: 'My 30-Day Fitness Journey',
    body: 'Completed 30 consecutive days of outdoor intervals. The habit tracking streaks kept me accountable on chilly rainy mornings!\n\nKey takeaways:\n1. Small continuous efforts beat intermittent bursts.\n2. Tracking progress builds real momentum.\n3. Celebrate each active day!',
    category: 'FITNESS',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 3 * DAY_MS).toISOString(),
    author: { id: 'u-neha', name: 'Neha' },
    likesCount: 32,
    commentsCount: 8,
    imageUrl: '/images/fitness-journey.png',
  },
  {
    id: 'demo-4',
    title: 'Why 10 Pages a Day Beats Weekend Cramming',
    body: 'I used to buy books and abandon them halfway. Committing to just 10 pages with my morning tea helped me finish four books in two months without ever feeling overwhelmed.\n\nLowering the daily friction made reading automatic.',
    category: 'LEARNING',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 4 * DAY_MS).toISOString(),
    author: { id: 'u-nadia', name: 'Nadia Sharma' },
    likesCount: 41,
    commentsCount: 11,
    imageUrl: '/images/ten-pages-reading.png',
  },
  {
    id: 'demo-5',
    title: 'The 2-Liter Hydration Experiment',
    body: 'Keeping a filled 1L bottle right next to my keyboard removed all decision fatigue. Within ten days, afternoon headaches disappeared and my energy stayed steady through 5 PM.',
    category: 'HEALTH',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 5 * DAY_MS).toISOString(),
    author: { id: 'u-devon', name: 'Devon Miles' },
    likesCount: 27,
    commentsCount: 5,
    imageUrl: '/images/hydration.png',

  },
  {
    id: 'demo-6',
    title: 'Phone-Free First Hour of the Morning',
    body: 'Leaving my phone charging in the living room overnight forced me to get out of bed without doomscrolling. That single boundary gave me back 45 calm minutes every morning for stretching and journaling.',
    category: 'MINDFULNESS',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 6 * DAY_MS).toISOString(),
    author: { id: 'u-camille', name: 'Camille Laurent' },
    likesCount: 53,
    commentsCount: 14,
    imageUrl: '/images/smartphone.png'
  },
  {
    id: 'demo-7',
    title: 'Two-Day Rule: Never Miss Twice',
    body: 'Perfectionism used to derail my streaks—one missed workout turned into a lost month. Adopting the rule to never miss two scheduled days in a row kept my yearly consistency above 88%.',
    category: 'OTHER',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 7 * DAY_MS).toISOString(),
    author: { id: 'u-mateo', name: 'Mateo Alvarez' },
    likesCount: 64,
    commentsCount: 17,
    imageUrl: '/images/time.png'
  },
  {
    id: 'demo-8',
    title: 'Deep Work Blocks Without Slack',
    body: 'Closing chat tabs for two 50-minute focus blocks before lunch doubled my output on complex engineering tasks. Batching messages twice a day kept everyone updated without constant context switching.',
    category: 'PRODUCTIVITY',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 8 * DAY_MS).toISOString(),
    author: { id: 'u-kenji', name: 'Kenji Takahashi' },
    likesCount: 36,
    commentsCount: 9,
    imageUrl: '/images/meeting.png'

  },
  {
    id: 'demo-9',
    title: 'Evening Walk to Reset After Work',
    body: 'A brisk 20-minute walk right after shutting my laptop acts as a clear psychological boundary between work and rest. My sleep latency dropped noticeably within the first week.',
    category: 'HEALTH',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 9 * DAY_MS).toISOString(),
    author: { id: 'u-sofia', name: 'Sofia Lindqvist' },
    likesCount: 29,
    commentsCount: 7,
    imageUrl: '/images/walking.png',
  },
  {
    id: 'demo-10',
    title: 'Five-Minute Box Breathing Before Meetings',
    body: 'Pausing for four rounds of 4-4-4-4 breathing before high-stakes calls keeps my tone calm and my thinking sharp.\n\nIt takes under two minutes and prevents carrying stress from one meeting into the next.',
    category: 'MINDFULNESS',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 10 * DAY_MS).toISOString(),
    author: { id: 'u-ananya', name: 'Ananya Iyer' },
    likesCount: 38,
    commentsCount: 9,
    imageUrl: '/images/meditation.png',
  },
  {
    id: 'demo-11',
    title: 'Weekly Review: 15 Minutes Every Sunday',
    body: 'Reviewing completed habits and clearing loose calendar tasks every Sunday afternoon removes Monday dread. Small weekly resets keep long-term goals realistic.',
    category: 'PRODUCTIVITY',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 11 * DAY_MS).toISOString(),
    author: { id: 'u-rohan', name: 'Rohan Kapoor' },
    likesCount: 44,
    commentsCount: 10,
    imageUrl: '/images/review.png',
  },
  {
    id: 'demo-12',
    title: 'Strength Consistency Over Heavy PRs',
    body: 'Showing up for three 35-minute kettlebell sessions every week beat chasing max lifts once a month. Zero joint soreness and steady weekly volume.',
    category: 'FITNESS',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 12 * DAY_MS).toISOString(),
    author: { id: 'u-vikram', name: 'Vikram Rao' },
    likesCount: 47,
    commentsCount: 12,
    imageUrl: '/images/strength.png',
  },
  {
    id: 'demo-13',
    title: 'Learning One Concept Deeply Each Morning',
    body: 'Writing a 4-sentence summary in plain language after reading documentation exposes blind spots immediately. Retention jumped once I stopped passively skimming tutorials.',
    category: 'LEARNING',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 13 * DAY_MS).toISOString(),
    author: { id: 'u-kavita', name: 'Kavita Chawla' },
    likesCount: 35,
    commentsCount: 8,
    imageUrl: '/images/learn.png',
  },
  {
    id: 'demo-14',
    title: 'Consistent Sleep Anchor Time',
    body: 'Waking up within the same 30-minute window even on weekends stabilized my morning energy far better than catching up with 11 AM sleep-ins.',
    category: 'HEALTH',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 14 * DAY_MS).toISOString(),
    author: { id: 'u-sneha', name: 'Sneha Patel' },
    likesCount: 51,
    commentsCount: 13,
    imageUrl: '/images/sleeping.png',
  },
  {
    id: 'demo-15',
    title: 'Habit Stacking With Morning Coffee',
    body: 'Linking my 5-minute stretch directly after pouring morning coffee removed willpower from the equation. Existing routines make reliable triggers for new habits.',
    category: 'OTHER',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 15 * DAY_MS).toISOString(),
    author: { id: 'u-dev', name: 'Dev Malhotra' },
    likesCount: 39,
    commentsCount: 6,
    imageUrl: '/images/flame.png',
  },
  {
    id: 'demo-16',
    title: 'Mobility Flow Between Desk Sprints',
    body: 'Doing 3 minutes of thoracic twists and calf raises between work pomodoros eliminated my lower-back stiffness completely by week two.',
    category: 'FITNESS',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 16 * DAY_MS).toISOString(),
    author: { id: 'u-ishaan', name: 'Ishaan Verma' },
    likesCount: 30,
    commentsCount: 7,
    imageUrl: '/images/fire-icon.png',
  },
  {
    id: 'demo-17',
    title: 'Spaced Repetition for Language Vocabulary',
    body: 'Reviewing 12 flashcards while waiting for lunch keeps my streak alive on busy days. Five quiet minutes daily beats one exhausting cram session.',
    category: 'LEARNING',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 17 * DAY_MS).toISOString(),
    author: { id: 'u-claire', name: 'Claire Moreau' },
    likesCount: 42,
    commentsCount: 11,
    imageUrl: '/images/lang.png',
  },
  {
    id: 'demo-18',
    title: 'Lowering the Bar on Low-Energy Days',
    body: 'Keeping a "minimum viable habit" version—1 page read or 5 pushups—kept my identity intact during travel weeks when full sessions felt impossible.',
    category: 'OTHER',
    visibility: 'PUBLIC',
    createdAt: new Date(Date.now() - 18 * DAY_MS).toISOString(),
    author: { id: 'u-maya', name: 'Maya Chen' },
    likesCount: 58,
    commentsCount: 15,
    imageUrl: '/images/low.png',
  },
];

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic Fisher-Yates shuffle driven by a string seed.
 * Equal seeds yield equal ordering; different user IDs or nonces yield distinct feeds.
 */
export function shuffleJournalsWithSeed<T>(items: readonly T[], seed: string): T[] {
  const copy = [...items];
  let state = hashSeed(seed) || 1;

  for (let i = copy.length - 1; i > 0; i -= 1) {
    // Mulberry32 step
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const rand = ((t ^ (t >>> 14)) >>> 0) / 4294967296;

    const j = Math.floor(rand * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }

  return copy;
}

/**
 * Picks a shuffled subset of curated journals tailored per user/session seed.
 */
export function selectJournalsForUser(params: {
  pool?: readonly JournalItem[];
  seedKey: string;
  shuffleNonce?: number;
  count?: number;
  excludeTitles?: Set<string>;
}): JournalItem[] {
  const pool = params.pool ?? DEMO_JOURNALS;
  const filtered = params.excludeTitles
    ? pool.filter((j) => !params.excludeTitles!.has(j.title.toLowerCase()))
    : [...pool];

  const seed = `${params.seedKey}:${params.shuffleNonce ?? 0}`;
  const shuffled = shuffleJournalsWithSeed(filtered, seed);
  const limit = params.count ?? 9;

  return shuffled.slice(0, Math.min(limit, shuffled.length));
}
