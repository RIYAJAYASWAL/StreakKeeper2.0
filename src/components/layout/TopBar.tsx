'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Bell,
  Menu,
  ChevronDown,
  Snowflake,
  Heart,
  MessageSquare,
  Sparkles,
  CheckCheck,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { api, NotificationItem, NotificationType } from '@/lib/api';

export interface TopBarProps {
  onMenuToggle?: () => void;
  user?: {
    name: string;
    email?: string;
    image?: string;
    freezesRemaining?: number;
  };
}

function NotificationTypeIcon({ type }: { type: NotificationType }) {
  switch (type) {
    case 'STREAK_FREEZE_ALERT':
      return <Snowflake className="w-4 h-4 text-sky-600" />;
    case 'JOURNAL_REACTION':
      return <Heart className="w-4 h-4 text-rose-500" />;
    case 'JOURNAL_COMMENT':
      return <MessageSquare className="w-4 h-4 text-indigo-600" />;
    case 'WEEKLY_DIGEST':
      return <Sparkles className="w-4 h-4 text-amber-500" />;
    case 'DAILY_CHECKIN_REMINDER':
    default:
      return <Bell className="w-4 h-4 text-emerald-600" />;
  }
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function TopBar({ onMenuToggle, user }: TopBarProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      try {
        return await api.notifications.list(15);
      } catch {
        return { notifications: [] as NotificationItem[], unreadCount: 0 };
      }
    },
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => api.notifications.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => api.notifications.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const notifications = notifData?.notifications ?? [];
  const unreadCount = notifData?.unreadCount ?? 0;

  const currentUser = user ?? {
    name: 'Riya',
    image: '/images/avatar-riya.jpg',
    freezesRemaining: 3,
  };

  const displayName = currentUser.name ? currentUser.name.split(' ')[0] : 'Riya';

  const handleNotificationClick = (item: NotificationItem) => {
    if (!item.readAt) {
      markReadMutation.mutate(item.id);
    }
    setIsDropdownOpen(false);
    if (item.href) {
      router.push(item.href);
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/70 backdrop-blur-md border-b border-border-soft/80 px-4 sm:px-6 flex items-center justify-between gap-4">
      {/* Left: Mobile Toggle & Global Search */}
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          onClick={onMenuToggle}
          className="p-2 rounded-xl text-navy-900 hover:bg-slate-100 lg:hidden shrink-0"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Search Input */}
        <div className="relative w-full">
          <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search habits, journals, groups..."
            className="w-full bg-cream-50/70 hover:bg-white text-navy-900 placeholder:text-slate-400 text-sm rounded-btn border border-border-soft hover:border-slate-300 focus:border-navy-900 focus:bg-white focus:ring-2 focus:ring-navy-900/10 transition-all duration-150 py-2 pl-9 pr-4 outline-hidden"
          />
        </div>
      </div>

      {/* Right: Actions & Profile */}
      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
        {/* Notification Bell & Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            className="relative p-2 rounded-xl text-slate-600 hover:text-navy-900 hover:bg-cream-100 transition-colors cursor-pointer"
            aria-label="Notifications"
            aria-expanded={isDropdownOpen}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[8px] h-2 px-1 rounded-full bg-rose-500 ring-2 ring-white" />
            )}
          </button>

          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white border border-border-soft shadow-xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-border-soft flex items-center justify-between bg-cream-50/60">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-navy-900">Notifications</span>
                  {unreadCount > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => markAllReadMutation.mutate()}
                      disabled={markAllReadMutation.isPending}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-navy-900 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark all read</span>
                    </button>
                  )}
                  <Link
                    href="/settings?tab=notifications"
                    onClick={() => setIsDropdownOpen(false)}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                  >
                    Preferences
                  </Link>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <p className="text-xs font-bold text-slate-700">You&apos;re all caught up!</p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Habit reminders, freeze alerts, and journal activity will appear here.
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const isUnread = !item.readAt;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNotificationClick(item)}
                        className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                          isUnread ? 'bg-sky-50/45' : ''
                        }`}
                      >
                        <div className="mt-0.5 w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                          <NotificationTypeIcon type={item.type} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-navy-900 truncate">{item.title}</p>
                            <span className="text-[10px] font-medium text-slate-400 shrink-0">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{item.body}</p>
                        </div>
                        {isUnread && (
                          <span className="mt-1.5 w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar Menu Trigger */}
        <Link
          href="/settings"
          className="flex items-center gap-2 hover:opacity-85 transition-opacity"
          aria-label="User menu"
        >
          <Avatar
            name={currentUser.name}
            src={currentUser.image || '/images/avatar-riya.jpg'}
            size="sm"
          />
          <span className="text-xs sm:text-sm font-bold text-navy-900">
            {displayName}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
        </Link>
      </div>
    </header>
  );
}
