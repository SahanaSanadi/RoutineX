import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ListChecks,
  Plus,
  Repeat,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  emitStreakUpdated,
  getCategoryMeta,
  getLocalDateString,
  getPeriodKeyForTask,
  isTaskCompletedForDate,
  TASK_CATEGORIES,
  taskAppliesToDaily,
  taskAppliesToMonthly,
  taskAppliesToWeekly,
} from '../lib/taskUtils.ts';
import type {
  DailyStreakSummary,
  RoutineItem,
  TaskCadence,
  TaskCategory,
  TaskCompletionItem,
  TaskItem,
} from '../types/routinex.ts';
import { DailyStreakCard } from '../components/tasks/DailyStreakCard.tsx';
import { TaskFormModal, type TaskDraftDefaults } from '../components/tasks/TaskModal.tsx';
import { EmptyState, SkeletonBlock } from '../components/ui/Primitives.tsx';

interface ContextTimetableItem {
  id: number;
  title: string;
  entryType: string;
  classroom: string;
  dayOfWeek: number;
  specificDate: string | null;
  startTime: string;
  endTime: string;
  subjectName: string | null;
  teacherName: string | null;
}

interface ContextAssignmentItem {
  id: number;
  title: string;
  dueDate: string;
  subjectName: string | null;
}

interface ContextAnnouncementItem {
  id: number;
  title: string;
  publishDate: string;
  category: string;
  priority: string;
}

interface AcademicContextItem {
  key: string;
  title: string;
  subtitle: string;
  dateLabel: string;
  suggestedDate: string;
  suggestedTime?: string;
  category: TaskCategory;
}

function routineAppliesOnDate(r: RoutineItem, dateStr: string): boolean {
  if (!r.isActive || dateStr < r.startDate) return false;
  const day = new Date(`${dateStr}T00:00:00`).getDay();
  switch (r.repeatFrequency) {
    case 'NONE':
      return r.startDate === dateStr;
    case 'DAILY':
      return true;
    case 'WEEKDAYS':
      return day >= 1 && day <= 5;
    case 'WEEKLY':
      return new Date(`${r.startDate}T00:00:00`).getDay() === day;
    case 'CUSTOM':
      return r.repeatWeekdays.includes(day);
    case 'MONTHLY':
      return r.startDate.slice(8, 10) === dateStr.slice(8, 10);
    default:
      return false;
  }
}

export function TasksPlanner() {
  const { apiFetch } = useAuth();
  const { showToast } = useToast();

  const todayStr = getLocalDateString();
  const [cadenceView, setCadenceView] = useState<TaskCadence>('DAILY');
  const [cursorDate, setCursorDate] = useState<Date>(new Date());
  const [categoryFilter, setCategoryFilter] = useState<TaskCategory | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [completions, setCompletions] = useState<TaskCompletionItem[]>([]);
  const [streak, setStreak] = useState<DailyStreakSummary>({
    currentStreak: 0,
    longestStreak: 0,
    completedToday: false,
    todayCompletions: 0,
    totalActiveDays: 0,
    totalCompletions: 0,
    last7Days: [],
    last14Days: [],
  });
  const [context, setContext] = useState<{
    timetableEntries: ContextTimetableItem[];
    routines: RoutineItem[];
    assignments: ContextAssignmentItem[];
    announcements: ContextAnnouncementItem[];
  }>({
    timetableEntries: [],
    routines: [],
    assignments: [],
    announcements: [],
  });

  // Quick inline task bar
  const [quickTitle, setQuickTitle] = useState('');
  const [quickCategory, setQuickCategory] = useState<TaskCategory>('CLASS');
  const [quickPriority, setQuickPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [quickRecurring, setQuickRecurring] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [draftDefaults, setDraftDefaults] = useState<TaskDraftDefaults | undefined>(undefined);

  const cursorStr = format(cursorDate, 'yyyy-MM-dd');

  const loadTasks = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/tasks?date=${encodeURIComponent(todayStr)}`);
      if (res.ok) {
        const data = await res.json();
        setTasks(data.tasks ?? []);
        setCompletions(data.completions ?? []);
        if (data.streak) setStreak(data.streak);
        if (data.context) setContext(data.context);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, todayStr]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const stepPeriod = (dir: -1 | 1) => {
    if (cadenceView === 'DAILY') {
      setCursorDate((d) => (dir === 1 ? addDays(d, 1) : subDays(d, 1)));
    } else if (cadenceView === 'WEEKLY') {
      setCursorDate((d) => (dir === 1 ? addDays(d, 7) : subDays(d, 7)));
    } else {
      setCursorDate((d) => (dir === 1 ? addMonths(d, 1) : subMonths(d, 1)));
    }
  };

  const periodLabel = useMemo(() => {
    if (cadenceView === 'DAILY') return format(cursorDate, 'EEEE, MMM d, yyyy');
    if (cadenceView === 'WEEKLY') {
      const ws = startOfWeek(cursorDate, { weekStartsOn: 1 });
      const we = endOfWeek(cursorDate, { weekStartsOn: 1 });
      return `${format(ws, 'MMM d')} – ${format(we, 'MMM d, yyyy')}`;
    }
    return format(cursorDate, 'MMMM yyyy');
  }, [cadenceView, cursorDate]);

  const visibleTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (cadenceView === 'DAILY') return taskAppliesToDaily(t, cursorStr);
      if (cadenceView === 'WEEKLY') return taskAppliesToWeekly(t, cursorStr);
      return taskAppliesToMonthly(t, cursorStr);
    });
  }, [tasks, categoryFilter, cadenceView, cursorStr]);

  // Build contextual academic items (classes, labs, routines, assignments, exams, holidays, announcements)
  // for the active Daily / Weekly / Monthly window so users can add tasks directly inside them
  const contextItems = useMemo(() => {
    const items: AcademicContextItem[] = [];
    const windowDays: Date[] = [];

    if (cadenceView === 'DAILY') {
      windowDays.push(cursorDate);
    } else if (cadenceView === 'WEEKLY') {
      const ws = startOfWeek(cursorDate, { weekStartsOn: 1 });
      for (let i = 0; i < 7; i++) windowDays.push(addDays(ws, i));
    } else {
      const ms = startOfMonth(cursorDate);
      const me = endOfMonth(cursorDate);
      let d = ms;
      while (d <= me) {
        windowDays.push(d);
        d = addDays(d, 1);
      }
    }

    const windowSet = new Set(windowDays.map((d) => format(d, 'yyyy-MM-dd')));

    // 1. Classes, Labs, Exams, Holidays from timetable
    for (const day of windowDays) {
      const dStr = format(day, 'yyyy-MM-dd');
      const dow = day.getDay();
      for (const tt of context.timetableEntries) {
        const matches = tt.specificDate ? tt.specificDate === dStr : tt.dayOfWeek === dow;
        if (!matches) continue;
        const cat: TaskCategory =
          tt.entryType === 'LAB'
            ? 'LAB'
            : tt.entryType === 'EXAM'
              ? 'EXAM'
              : tt.entryType === 'HOLIDAY'
                ? 'HOLIDAY'
                : 'CLASS';
        if (categoryFilter !== 'ALL' && categoryFilter !== cat) continue;
        items.push({
          key: `tt-${tt.id}-${dStr}`,
          title: tt.subjectName || tt.title,
          subtitle: `${tt.entryType} · ${tt.classroom}${tt.teacherName ? ` · ${tt.teacherName}` : ''}`,
          dateLabel: `${format(day, 'EEE d MMM')} · ${tt.startTime}`,
          suggestedDate: dStr,
          suggestedTime: tt.startTime,
          category: cat,
        });
      }
    }

    // 2. Routines (for students)
    if (categoryFilter === 'ALL' || categoryFilter === 'ROUTINE') {
      if (cadenceView === 'DAILY') {
        for (const r of context.routines) {
          if (!routineAppliesOnDate(r, cursorStr)) continue;
          items.push({
            key: `rt-${r.id}-${cursorStr}`,
            title: r.title,
            subtitle: `Routine · ${r.category}`,
            dateLabel: `${cursorStr} · ${r.startTime}`,
            suggestedDate: cursorStr,
            suggestedTime: r.startTime,
            category: 'ROUTINE',
          });
        }
      } else {
        for (const r of context.routines) {
          items.push({
            key: `rt-${r.id}`,
            title: r.title,
            subtitle: `Routine · ${r.repeatFrequency} · ${r.category}`,
            dateLabel: r.startTime,
            suggestedDate: cursorStr,
            suggestedTime: r.startTime,
            category: 'ROUTINE',
          });
        }
      }
    }

    // 3. Assignments due in window
    if (categoryFilter === 'ALL' || categoryFilter === 'ASSIGNMENT') {
      for (const a of context.assignments) {
        const dStr = a.dueDate.slice(0, 10);
        if (!windowSet.has(dStr)) continue;
        items.push({
          key: `as-${a.id}`,
          title: a.title,
          subtitle: `Assignment · ${a.subjectName ?? 'Coursework'}`,
          dateLabel: `Due ${a.dueDate.replace('T', ' ')}`,
          suggestedDate: dStr,
          suggestedTime: a.dueDate.slice(11, 16) || undefined,
          category: 'ASSIGNMENT',
        });
      }
    }

    // 4. Announcements published in window
    if (categoryFilter === 'ALL' || categoryFilter === 'ANNOUNCEMENT') {
      for (const ann of context.announcements) {
        if (!windowSet.has(ann.publishDate)) continue;
        items.push({
          key: `ann-${ann.id}`,
          title: ann.title,
          subtitle: `Announcement · ${ann.category}`,
          dateLabel: ann.publishDate,
          suggestedDate: ann.publishDate,
          category: 'ANNOUNCEMENT',
        });
      }
    }

    return items.slice(0, 24);
  }, [context, cadenceView, cursorDate, cursorStr, categoryFilter]);

  const toggleTask = async (task: TaskItem) => {
    const periodKey = getPeriodKeyForTask(task, cursorStr);
    const currentlyDone = isTaskCompletedForDate(task, completions, cursorStr);
    const nextDone = !currentlyDone;

    const res = await apiFetch(`/api/tasks/${task.id}/toggle`, {
      method: 'POST',
      body: JSON.stringify({
        periodKey,
        completedDate: todayStr,
        completed: nextDone,
        todayDate: todayStr,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Update failed', data.error || 'Could not update task.', 'error');
      return;
    }

    if (data.streak) setStreak(data.streak);
    emitStreakUpdated();
    showToast(
      nextDone ? 'Task completed' : 'Task reopened',
      nextDone ? `Daily streak: ${data.streak?.currentStreak ?? streak.currentStreak} day(s)` : undefined,
      'success',
    );
    loadTasks();
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    const res = await apiFetch('/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: quickTitle.trim(),
        category: quickCategory,
        cadence: cadenceView,
        isRecurring: quickRecurring,
        targetDate: cursorStr,
        priority: quickPriority,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Could not add task', data.error || 'Check inputs.', 'error');
      return;
    }
    setQuickTitle('');
    showToast(`${cadenceView.toLowerCase()} task added`, undefined, 'success');
    loadTasks();
  };

  const deleteTask = async (id: number) => {
    const res = await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Task deleted', undefined, 'info');
      loadTasks();
    }
  };

  const openModalForItem = (item?: AcademicContextItem) => {
    setEditingTask(null);
    if (item) {
      setDraftDefaults({
        title: `Task for ${item.title}`,
        category: item.category,
        cadence: cadenceView,
        targetDate: item.suggestedDate,
        dueTime: item.suggestedTime ?? '',
        referenceTitle: item.title,
      });
    } else {
      setDraftDefaults({
        category: categoryFilter === 'ALL' ? 'CLASS' : categoryFilter,
        cadence: cadenceView,
        targetDate: cursorStr,
      });
    }
    setModalOpen(true);
  };

  const completedCount = visibleTasks.filter((t) =>
    isTaskCompletedForDate(t, completions, cursorStr),
  ).length;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Daily Streak Hero */}
      <DailyStreakCard streak={streak} />

      {/* Cadence Toolbar (Daily / Weekly / Monthly) */}
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFFB] rounded-lg">
            {(['DAILY', 'WEEKLY', 'MONTHLY'] as TaskCadence[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setCadenceView(mode)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                  cadenceView === mode
                    ? 'bg-white text-[#392568] shadow-sm'
                    : 'text-[#5E5278] hover:text-[#1E1433]'
                }`}
              >
                {mode.toLowerCase()}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              className="p-2 rounded-lg border border-[#B9A4E8]/60 hover:bg-[#F3EFFB] text-[#392568]"
              aria-label="Previous period"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="px-3 py-1.5 rounded-lg border border-[#B9A4E8]/60 text-xs font-semibold text-[#392568] hover:bg-[#F3EFFB]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              className="p-2 rounded-lg border border-[#B9A4E8]/60 hover:bg-[#F3EFFB] text-[#392568]"
              aria-label="Next period"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2 className="text-sm sm:text-base font-bold text-[#1E1433]">{periodLabel}</h2>
        </div>

        <button
          type="button"
          onClick={() => openModalForItem()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add {cadenceView.toLowerCase()} task
        </button>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter('ALL')}
          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
            categoryFilter === 'ALL'
              ? 'bg-[#392568] border-[#392568] text-white'
              : 'bg-white border-[#B9A4E8]/50 text-[#5E5278] hover:text-[#1E1433]'
          }`}
        >
          All Categories
        </button>
        {TASK_CATEGORIES.map((cat) => {
          const active = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                active
                  ? 'bg-white border-[#7352B5] text-[#1E1433]'
                  : 'bg-[#F3EFFB]/60 border-[#B9A4E8]/40 text-[#5E5278] hover:text-[#1E1433]'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: cat.color }}
              />
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Quick Inline Add Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="bg-white border border-[#B9A4E8]/45 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3"
      >
        <input
          type="text"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder={`Quick add a ${cadenceView.toLowerCase()} task (e.g. Lab prep, Exam revision, Assignment draft)...`}
          className="flex-1 px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={quickCategory}
            onChange={(e) => setQuickCategory(e.target.value as TaskCategory)}
            className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
          >
            {TASK_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={quickPriority}
            onChange={(e) => setQuickPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
            className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
          >
            <option value="LOW">Low Priority</option>
            <option value="MEDIUM">Medium Priority</option>
            <option value="HIGH">High Priority</option>
          </select>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#B9A4E8]/50 text-xs text-[#5E5278] cursor-pointer">
            <input
              type="checkbox"
              checked={quickRecurring}
              onChange={(e) => setQuickRecurring(e.target.checked)}
              className="accent-[#7352B5]"
            />
            Repeat
          </label>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            Quick Add
          </button>
        </div>
      </form>

      {loading ? (
        <SkeletonBlock className="h-72 w-full" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Task Checklist Column (2/3 width on desktop) */}
          <section className="lg:col-span-2 bg-white border border-[#B9A4E8]/45 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F3EFFB]">
              <div>
                <h3 className="text-base font-bold text-[#1E1433]">
                  {cadenceView === 'DAILY'
                    ? 'Daily Tasks'
                    : cadenceView === 'WEEKLY'
                      ? 'Weekly Tasks'
                      : 'Monthly Tasks'}
                </h3>
                <p className="text-xs text-[#5E5278] font-mono tabular-nums">
                  {completedCount}/{visibleTasks.length} completed in this view
                </p>
              </div>
            </div>

            {visibleTasks.length === 0 ? (
              <EmptyState
                icon={<ListChecks className="w-6 h-6" />}
                title={`No ${cadenceView.toLowerCase()} tasks yet`}
                description="Add tasks for your classes, labs, routines, assignments, exams, holidays, or announcements."
                actionLabel="Create Task"
                onAction={() => openModalForItem()}
              />
            ) : (
              <div className="divide-y divide-[#F3EFFB]">
                {visibleTasks.map((task) => {
                  const done = isTaskCompletedForDate(task, completions, cursorStr);
                  const cat = getCategoryMeta(task.category);
                  return (
                    <div
                      key={task.id}
                      className="py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleTask(task)}
                          aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            done
                              ? 'bg-[#7352B5] border-[#7352B5] text-white'
                              : 'border-[#B9A4E8] hover:border-[#7352B5] bg-white'
                          }`}
                        >
                          {done && <Check className="w-3.5 h-3.5" />}
                        </button>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <p
                              className={`text-sm font-semibold ${
                                done ? 'line-through text-[#5E5278]' : 'text-[#1E1433]'
                              }`}
                            >
                              {task.title}
                            </p>
                            {task.isRecurring && (
                              <span
                                title="Recurring task"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7352B5]"
                              >
                                <Repeat className="w-3 h-3" />
                                {task.cadence.toLowerCase()}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#5E5278] font-mono tabular-nums">
                            {cat.singular} · {task.priority} Priority · {task.targetDate}
                            {task.dueTime ? ` at ${task.dueTime}` : ''}
                            {task.referenceTitle ? ` · ${task.referenceTitle}` : ''}
                          </p>
                          {task.description && (
                            <p className="text-xs text-[#5E5278] leading-relaxed">
                              {task.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(task);
                            setDraftDefaults(undefined);
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-[#5E5278] hover:text-[#392568] hover:bg-[#F3EFFB]"
                          aria-label="Edit task"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTask(task.id)}
                          className="p-1.5 rounded-lg text-[#5E5278] hover:text-rose-600 hover:bg-rose-50"
                          aria-label="Delete task"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Academic Items in Window -> 1-click "+ Task" */}
          <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="pb-3 border-b border-[#F3EFFB]">
              <h3 className="text-base font-bold text-[#1E1433]">
                Schedule &amp; Academic Items
              </h3>
              <p className="text-xs text-[#5E5278]">
                Classes, labs, routines, assignments, exams, holidays, and announcements in this{' '}
                {cadenceView.toLowerCase()} period.
              </p>
            </div>

            {contextItems.length === 0 ? (
              <p className="text-xs text-[#5E5278] py-6 text-center">
                No classes, labs, exams, assignments, holidays, or announcements matched for this
                period.
              </p>
            ) : (
              <div className="divide-y divide-[#F3EFFB] max-h-[520px] overflow-y-auto pr-1">
                {contextItems.map((item) => {
                  const cat = getCategoryMeta(item.category);
                  return (
                    <div
                      key={item.key}
                      className="py-3 flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <p className="text-xs font-semibold text-[#1E1433] truncate">
                            {item.title}
                          </p>
                        </div>
                        <p className="text-[11px] text-[#5E5278] mt-0.5 truncate">
                          {item.subtitle}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#7352B5]">
                          {item.dateLabel}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openModalForItem(item)}
                        className="px-2.5 py-1 rounded-lg bg-[#F3EFFB] hover:bg-[#7352B5] text-[#392568] hover:text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        + Task
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      <TaskFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={loadTasks}
        editingTask={editingTask}
        defaults={draftDefaults}
      />
    </div>
  );
}
