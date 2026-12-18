import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { routineLogs, taskCompletions } from '../db/schema.ts';
import type { DailyStreakSummary, StreakDayEntry } from '../types/routinex.ts';

function shiftDate(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function dayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

export function sanitizeDateParam(raw: unknown): string {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  return new Date().toISOString().slice(0, 10);
}

export async function getUserDailyStreak(
  userId: number,
  todayStrInput?: string,
): Promise<DailyStreakSummary> {
  const todayStr = sanitizeDateParam(todayStrInput);

  const [rLogs, tLogs] = await Promise.all([
    db
      .select({ occurrenceDate: routineLogs.occurrenceDate })
      .from(routineLogs)
      .where(and(eq(routineLogs.studentId, userId), eq(routineLogs.status, 'COMPLETED'))),
    db
      .select({ completedDate: taskCompletions.completedDate })
      .from(taskCompletions)
      .where(eq(taskCompletions.userId, userId)),
  ]);

  const dateCounts = new Map<string, number>();
  for (const r of rLogs) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(r.occurrenceDate)) {
      dateCounts.set(r.occurrenceDate, (dateCounts.get(r.occurrenceDate) ?? 0) + 1);
    }
  }
  for (const t of tLogs) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(t.completedDate)) {
      dateCounts.set(t.completedDate, (dateCounts.get(t.completedDate) ?? 0) + 1);
    }
  }

  const todayCompletions = dateCounts.get(todayStr) ?? 0;
  const completedToday = todayCompletions > 0;

  // Current streak: consecutive days ending today (or yesterday if today isn't completed yet)
  let currentStreak = 0;
  let cursor = completedToday ? todayStr : shiftDate(todayStr, -1);
  while ((dateCounts.get(cursor) ?? 0) > 0) {
    currentStreak += 1;
    cursor = shiftDate(cursor, -1);
  }

  // Longest streak across all recorded dates
  const activeDates = Array.from(dateCounts.keys())
    .filter((d) => (dateCounts.get(d) ?? 0) > 0)
    .sort();

  let longestStreak = 0;
  let run = 0;
  let prevDate: string | null = null;
  for (const d of activeDates) {
    if (prevDate && shiftDate(prevDate, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDate = d;
  }

  let totalCompletions = 0;
  for (const c of dateCounts.values()) {
    totalCompletions += c;
  }

  const last14Days: StreakDayEntry[] = [];
  for (let i = 13; i >= 0; i--) {
    const dStr = shiftDate(todayStr, -i);
    const cnt = dateCounts.get(dStr) ?? 0;
    last14Days.push({
      date: dStr,
      label: dayLabel(dStr),
      completed: cnt > 0,
      count: cnt,
    });
  }

  return {
    currentStreak,
    longestStreak,
    completedToday,
    todayCompletions,
    totalActiveDays: activeDates.length,
    totalCompletions,
    last7Days: last14Days.slice(-7),
    last14Days,
  };
}
