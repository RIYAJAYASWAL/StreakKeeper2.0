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
    imageUrl: '/images/walking.png'
  },
];
