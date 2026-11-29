'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Globe,
  Heart,
  Lock,
  MessageCircle,
  Share2,
  Sparkles,
  Tag,
  User,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import { Skeleton } from '@/components/ui/Skeleton';
import { DEMO_JOURNALS, JOURNAL_CATEGORY_META as categoryMeta } from '@/lib/demoJournals';
import { useSharedHabits } from '@/lib/habitsStore';
import { enqueueOfflineAction, isNavigatorOffline, isNetworkError } from '@/lib/offlineSync';

export default function JournalDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { error: showErrorToast, success: showSuccessToast } = useToast();
  const journalId = params?.id as string;
  const { claimDailyJournalReadXp } = useSharedHabits();
  const [earnedXpNow, setEarnedXpNow] = useState(false);
  const processedJournalRef = useRef<string | null>(null);

  // Fetch journal details
  const { data: journal, isLoading, error } = useQuery({
    queryKey: ['journal', journalId],
    queryFn: async () => {
      if (journalId.startsWith('demo-')) {
        return DEMO_JOURNALS.find((j) => j.id === journalId) || DEMO_JOURNALS[0];
      }
      const res = await fetch(`/api/journals/${journalId}`);
      if (!res.ok) {
        throw new Error('Journal not found');
      }
      const json = await res.json();
      return json?.data ?? json;
    },
    enabled: !!journalId,
  });

  // Call POST /api/journals/:id/read on mount and award +5 XP once per day
  const markAsReadMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/journals/${journalId}/read`, {
        method: 'POST',
      });
      if (!res.ok) {
        const err = new Error(`HTTP_${res.status}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      const json = await res.json();
      return json?.data ?? json;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['journal-read-status'] });
      if (data?.xpAwarded) {
        const claimedLocally = claimDailyJournalReadXp();
        if (claimedLocally) {
          setEarnedXpNow(true);
          showSuccessToast('+5 XP earned for reading today\'s journal!', 'Daily Reading Reward');
        }
        queryClient.invalidateQueries({ queryKey: ['user-profile'] });
      }
    },
    onError: (err) => {
      if (isNetworkError(err)) {
        const awarded = claimDailyJournalReadXp();
        if (awarded) {
          setEarnedXpNow(true);
          showSuccessToast('+5 XP earned for reading today\'s journal!', 'Daily Reading Reward');
        }
        enqueueOfflineAction({ type: 'READ_JOURNAL', journalId });
      }
    },
  });

  const { mutate: markAsRead } = markAsReadMutation;

  useEffect(() => {
    if (!journalId || processedJournalRef.current === journalId) return;
    processedJournalRef.current = journalId;

    if (journalId.startsWith('demo-')) {
      const awarded = claimDailyJournalReadXp();
      if (awarded) {
        setEarnedXpNow(true);
        showSuccessToast('+5 XP earned for reading today\'s journal!', 'Daily Reading Reward');
        if (isNavigatorOffline()) {
          enqueueOfflineAction({ type: 'ADD_XP', amount: 5, action: 'READ_JOURNAL' });
        } else {
          api.me
            .addXp({ amount: 5, action: 'READ_JOURNAL' })
            .then(() => {
              queryClient.invalidateQueries({ queryKey: ['user-profile'] });
              queryClient.invalidateQueries({ queryKey: ['journal-read-status'] });
            })
            .catch((err) => {
              if (isNetworkError(err)) {
                enqueueOfflineAction({ type: 'ADD_XP', amount: 5, action: 'READ_JOURNAL' });
              }
            });
        }
      }
    } else if (isNavigatorOffline()) {
      const awarded = claimDailyJournalReadXp();
      if (awarded) {
        setEarnedXpNow(true);
        showSuccessToast('+5 XP earned for reading today\'s journal!', 'Daily Reading Reward');
      }
      enqueueOfflineAction({ type: 'READ_JOURNAL', journalId });
    } else {
      markAsRead();
    }
  }, [journalId, claimDailyJournalReadXp, queryClient, showSuccessToast, markAsRead]);

  const meta = categoryMeta[journal?.category || 'OTHER'] || categoryMeta.OTHER;

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 pt-4 pb-20">
        <Skeleton className="h-8 w-32 rounded-xl" />
        <div className="bg-white/90 rounded-[26px] p-6 sm:p-8 space-y-4 border border-slate-100">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-4 w-40" />
          <div className="pt-4 space-y-2.5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
    );
  }

  const displayJournal =
    journal || DEMO_JOURNALS.find((j) => j.id === journalId) || DEMO_JOURNALS[0];

  return (
    <div className="relative min-h-[calc(100vh-2rem)] pb-20">
      <div className="max-w-3xl mx-auto space-y-6 pt-0">
        {/* Top Header Navigation */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.push('/journals')}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-700 hover:text-navy-950 px-3.5 py-1.5 rounded-full bg-white/80 hover:bg-white border border-slate-200/80 shadow-2xs transition-all group"
          >
            <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
            <span>Back to Journals</span>
          </button>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              showSuccessToast('Link copied to clipboard', 'Copied');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-navy-950 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-slate-200/80 shadow-2xs transition-all"
          >
            <Share2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Share</span>
          </button>
        </div>

        {/* Read Notification Badge */}
        <div className="bg-emerald-50/90 border border-emerald-200/70 rounded-2xl p-3 flex items-center justify-between gap-3 text-emerald-950 text-xs sm:text-sm font-bold shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
            <span>
              {earnedXpNow
                ? 'Entry read! +5 XP added to your score for today.'
                : 'Entry read! Daily +5 XP already claimed for today (once per 24h).'}
            </span>
          </div>
          <span className="shrink-0 text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-200/70 text-emerald-900">
            {earnedXpNow ? '+5 XP' : '1/1 Today'}
          </span>
        </div>

        {/* Main Journal Card */}
        <article className="bg-white/95 rounded-[26px] p-6 sm:p-9 border border-slate-100 shadow-[0_4px_30px_rgba(11,22,53,0.04)] space-y-6">
          {/* Header Area */}
          <div className="space-y-3.5 pb-5 border-b border-slate-100">
            {/* Category & Visibility Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-extrabold px-3 py-1 rounded-full border ${meta.bgAccent} ${meta.accent} flex items-center gap-1.5`}
              >
                {displayJournal.title.includes('Finding Balance') ? (
                  <img src="/images/finding-balance.png" alt="Finding Balance" className="w-3.5 h-3.5 object-contain inline-block" />
                ) : displayJournal.title.includes('Small Changes') ? (
                  <img src="/images/small-changes.png" alt="Small Changes" className="w-3.5 h-3.5 object-contain inline-block" />
                ) : displayJournal.title.includes('Fitness Journey') ? (
                  <img src="/images/fitness-journey.png" alt="Fitness Journey" className="w-3.5 h-3.5 object-contain inline-block" />
                ) : (
                  <span>{meta.icon}</span>
                )}
                <span className="capitalize">{displayJournal.category.toLowerCase()}</span>
              </span>

              {displayJournal.visibility === 'PUBLIC' ? (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60 flex items-center gap-1">
                  <Globe className="w-3 h-3 text-emerald-500" />
                  <span>Public</span>
                </span>
              ) : (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/60 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-500" />
                  <span>Private</span>
                </span>
              )}
            </div>

            {/* Title */}
            <div className="flex items-center gap-3.5">
              {(displayJournal.imageUrl || displayJournal.title.includes('Finding Balance') || displayJournal.title.includes('Small Changes') || displayJournal.title.includes('Fitness Journey')) && (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#FFF5F5] border border-slate-100/80 p-2 flex items-center justify-center shrink-0 shadow-2xs">
                  <img
                    src={
                      displayJournal.imageUrl ||
                      (displayJournal.title.includes('Fitness Journey')
                        ? '/images/fitness-journey.png'
                        : displayJournal.title.includes('Small Changes')
                          ? '/images/small-changes.png'
                          : '/images/finding-balance.png')
                    }
                    alt={displayJournal.title}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
              <h1 className="text-2xl sm:text-3xl font-black text-navy-950 tracking-tight leading-tight">
                {displayJournal.title}
              </h1>
            </div>

            {/* Author & Timestamp */}
            <div className="flex items-center gap-3 text-xs sm:text-sm font-semibold text-slate-500">
              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-bold flex items-center justify-center text-xs shadow-2xs">
                {displayJournal.author?.name?.[0] || 'A'}
              </div>
              <span>By {displayJournal.author?.name || 'Aarav'}</span>
              <span>·</span>
              <span className="flex items-center gap-1 text-slate-400">
                <Calendar className="w-3.5 h-3.5" />
                {new Date(displayJournal.createdAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </div>
          </div>

          {/* Linked Habit Box if attached */}
          {displayJournal.habit && (
            <div className="bg-indigo-50/60 border border-indigo-100 rounded-2xl p-4 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Sparkles className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider">
                  Linked Habit
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-navy-950 truncate">
                  {displayJournal.habit.name}
                </div>
              </div>
            </div>
          )}

          {/* Journal Body */}
          <div className="prose prose-slate max-w-none text-sm sm:text-base text-slate-800 leading-relaxed font-medium whitespace-pre-line">
            {displayJournal.body}
          </div>

          {/* Hashtag pills */}
          <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-100">
            {meta.tags.map((tag) => (
              <span
                key={tag}
                className="text-xs font-bold text-sky-700 bg-sky-50 px-3 py-1 rounded-full border border-sky-100/70"
              >
                {tag}
              </span>
            ))}
          </div>

          {/* Bottom Actions */}
          <div className="pt-2 flex items-center justify-between text-slate-500">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => showSuccessToast('Liked this reflection', 'Liked')}
                className="flex items-center gap-1.5 text-xs font-bold hover:text-rose-600 transition-colors py-1 px-2.5 rounded-lg hover:bg-rose-50"
              >
                <Heart className="w-4 h-4 text-slate-400 hover:text-rose-500" />
                <span>{displayJournal.likeCount ?? displayJournal.likesCount ?? 24} Likes</span>
              </button>

              <div className="flex items-center gap-1.5 text-xs font-bold py-1 px-2.5">
                <MessageCircle className="w-4 h-4 text-slate-400" />
                <span>{displayJournal.commentCount ?? displayJournal.commentsCount ?? 6} Comments</span>
              </div>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
