import React from 'react';
import { Award, CheckCircle2, Flame } from 'lucide-react';
import type { DailyStreakSummary } from '../../types/routinex.ts';

export function DailyStreakCard({
  streak,
  compact = false,
  onOpenPlanner,
}: {
  streak: DailyStreakSummary;
  compact?: boolean;
  onOpenPlanner?: () => void;
}) {
  const days = compact ? streak.last7Days : streak.last14Days;

  return (
    <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
              streak.currentStreak > 0
                ? 'bg-[#392568] text-white'
                : 'bg-[#F3EFFB] text-[#7352B5]'
            }`}
          >
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-[#1E1433]">
                {streak.currentStreak}
              </span>
              <span className="text-sm font-semibold text-[#392568]">
                {streak.currentStreak === 1 ? 'Day Streak' : 'Days Streak'}
              </span>
            </div>
            <p className="text-xs text-[#5E5278] mt-0.5">
              {streak.completedToday
                ? `${streak.todayCompletions} completed today · Streak secured for today`
                : streak.currentStreak > 0
                  ? 'Complete 1 task or routine today to keep your streak going'
                  : 'Complete any daily task or routine to start your streak'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="text-right">
            <p className="text-[#5E5278] flex items-center justify-end gap-1">
              <Award className="w-3.5 h-3.5 text-[#7352B5]" />
              Best
            </p>
            <p className="font-mono tabular-nums font-bold text-[#1E1433]">
              {streak.longestStreak}d
            </p>
          </div>
          <div className="text-right">
            <p className="text-[#5E5278] flex items-center justify-end gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#7352B5]" />
              Active Days
            </p>
            <p className="font-mono tabular-nums font-bold text-[#1E1433]">
              {streak.totalActiveDays}
            </p>
          </div>
          {onOpenPlanner && (
            <button
              type="button"
              onClick={onOpenPlanner}
              className="px-3 py-1.5 rounded-lg bg-[#F3EFFB] hover:bg-[#B9A4E8]/40 text-[#392568] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Tasks Planner
            </button>
          )}
        </div>
      </div>

      {/* Activity Consistency Strip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[#5E5278]">
          <span>Last {days.length} days activity</span>
          <span className="font-mono tabular-nums">
            {streak.totalCompletions} total completions
          </span>
        </div>
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
        >
          {days.map((d) => (
            <div
              key={d.date}
              title={`${d.date}: ${d.count} completed`}
              className="flex flex-col items-center gap-1"
            >
              <div
                className={`w-full h-7 rounded-md border flex items-center justify-center text-[10px] font-mono tabular-nums font-semibold transition-colors ${
                  d.completed
                    ? 'bg-[#7352B5] border-[#7352B5] text-white'
                    : 'bg-[#F3EFFB]/70 border-[#B9A4E8]/40 text-[#5E5278]'
                }`}
              >
                {d.count > 0 ? d.count : '—'}
              </div>
              <span className="text-[10px] text-[#5E5278] truncate">{d.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
