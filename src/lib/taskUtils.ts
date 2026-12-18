import { endOfWeek, format, startOfWeek } from 'date-fns';
import type { TaskCadence, TaskCategory, TaskCompletionItem, TaskItem } from '../types/routinex.ts';

export const TASK_CATEGORIES: Array<{
  id: TaskCategory;
  label: string;
  singular: string;
  color: string;
}> = [
  { id: 'CLASS', label: 'Classes', singular: 'Class', color: '#392568' },
  { id: 'LAB', label: 'Labs', singular: 'Lab', color: '#2563EB' },
  { id: 'ROUTINE', label: 'Routines', singular: 'Routine', color: '#7352B5' },
  { id: 'ASSIGNMENT', label: 'Assignments', singular: 'Assignment', color: '#D97706' },
  { id: 'EXAM', label: 'Exams', singular: 'Exam', color: '#DC2626' },
  { id: 'HOLIDAY', label: 'Holidays', singular: 'Holiday', color: '#059669' },
  { id: 'ANNOUNCEMENT', label: 'Announcements', singular: 'Announcement', color: '#4F46E5' },
  { id: 'OTHER', label: 'Other', singular: 'Other', color: '#64748B' },
];

export const TASK_CADENCES: Array<{ id: TaskCadence; label: string; description: string }> = [
  { id: 'DAILY', label: 'Daily', description: 'Day-by-day checklist & habits' },
  { id: 'WEEKLY', label: 'Weekly', description: 'Week goals & deliverables' },
  { id: 'MONTHLY', label: 'Monthly', description: 'Month milestones & prep' },
];

export function getCategoryMeta(cat: TaskCategory) {
  return TASK_CATEGORIES.find((c) => c.id === cat) ?? TASK_CATEGORIES[TASK_CATEGORIES.length - 1];
}

export function getLocalDateString(d: Date = new Date()): string {
  return format(d, 'yyyy-MM-dd');
}

export function getWeekStartKey(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  return format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

export function getWeekEndKey(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00`);
  return format(endOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getPeriodKeyForTask(task: TaskItem, dateStr: string): string {
  if (!task.isRecurring) return 'ONCE';
  if (task.cadence === 'DAILY') return dateStr;
  if (task.cadence === 'WEEKLY') return getWeekStartKey(dateStr);
  return getMonthKey(dateStr);
}

export function isTaskCompletedForDate(
  task: TaskItem,
  completions: TaskCompletionItem[],
  dateStr: string,
): boolean {
  const key = getPeriodKeyForTask(task, dateStr);
  return completions.some((c) => c.taskId === task.id && c.periodKey === key);
}

export function taskAppliesToDaily(task: TaskItem, dateStr: string): boolean {
  if (!task.isActive) return false;
  if (task.cadence === 'DAILY') {
    return task.isRecurring ? dateStr >= task.targetDate : task.targetDate === dateStr;
  }
  return !task.isRecurring && task.targetDate === dateStr;
}

export function taskAppliesToWeekly(task: TaskItem, dateStr: string): boolean {
  if (!task.isActive) return false;
  const weekStart = getWeekStartKey(dateStr);
  const weekEnd = getWeekEndKey(dateStr);
  if (task.cadence === 'WEEKLY') {
    if (task.isRecurring) return task.targetDate <= weekEnd;
    return task.targetDate >= weekStart && task.targetDate <= weekEnd;
  }
  return !task.isRecurring && task.targetDate >= weekStart && task.targetDate <= weekEnd;
}

export function taskAppliesToMonthly(task: TaskItem, dateStr: string): boolean {
  if (!task.isActive) return false;
  const monthKey = getMonthKey(dateStr);
  if (task.cadence === 'MONTHLY') {
    if (task.isRecurring) return task.targetDate.slice(0, 7) <= monthKey;
    return task.targetDate.startsWith(monthKey);
  }
  return !task.isRecurring && task.targetDate.startsWith(monthKey);
}

export function emitStreakUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('routinex:streak-updated'));
  }
}
