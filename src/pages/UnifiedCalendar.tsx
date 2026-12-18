import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import { Calendar as CalendarIcon, Check, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  emitStreakUpdated,
  getCategoryMeta,
  getLocalDateString,
  getPeriodKeyForTask,
  isTaskCompletedForDate,
  taskAppliesToDaily,
} from '../lib/taskUtils.ts';
import type {
  PersonalEvent,
  RoutineItem,
  TaskCategory,
  TaskCompletionItem,
  TaskItem,
  TimetableEntry,
} from '../types/routinex.ts';
import { TaskFormModal, type TaskDraftDefaults } from '../components/tasks/TaskModal.tsx';
import { Modal, SkeletonBlock } from '../components/ui/Primitives.tsx';

type ViewMode = 'day' | 'week' | 'month' | 'agenda';
type EventKind = 'CLASS' | 'LAB' | 'EXAM' | 'HOLIDAY' | 'ROUTINE' | 'ASSIGNMENT' | 'ANNOUNCEMENT' | 'PERSONAL' | 'TASK';

interface CalendarEventItem {
  id: string;
  title: string;
  kind: EventKind;
  date: string;
  startTime: string;
  endTime: string;
  meta: string;
  color: string;
  personalEventId?: number;
  taskItem?: TaskItem;
  taskCompleted?: boolean;
  taskCategory?: TaskCategory;
}

const KIND_COLORS: Record<EventKind, string> = {
  CLASS: '#392568',
  LAB: '#2563EB',
  EXAM: '#DC2626',
  HOLIDAY: '#059669',
  ROUTINE: '#7352B5',
  ASSIGNMENT: '#D97706',
  ANNOUNCEMENT: '#4F46E5',
  PERSONAL: '#8B5CF6',
  TASK: '#0D9488',
};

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

export function UnifiedCalendar() {
  const { apiFetch } = useAuth();
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [cursorDate, setCursorDate] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [enabledKinds, setEnabledKinds] = useState<Set<EventKind>>(
    new Set(['CLASS', 'LAB', 'EXAM', 'HOLIDAY', 'ROUTINE', 'ASSIGNMENT', 'ANNOUNCEMENT', 'PERSONAL', 'TASK']),
  );

  const [timetableEntries, setTimetableEntries] = useState<TimetableEntry[]>([]);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [personalEvents, setPersonalEvents] = useState<PersonalEvent[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskCompletions, setTaskCompletions] = useState<TaskCompletionItem[]>([]);
  const [assignments, setAssignments] = useState<
    Array<{ id: number; title: string; dueDate: string; subjectName: string | null }>
  >([]);
  const [announcements, setAnnouncements] = useState<
    Array<{ id: number; title: string; publishDate: string; category: string }>
  >([]);

  // Task Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskDefaults, setTaskDefaults] = useState<TaskDraftDefaults | undefined>(undefined);

  // Personal Event Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [peTitle, setPeTitle] = useState('');
  const [peDate, setPeDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [peStart, setPeStart] = useState('16:00');
  const [peEnd, setPeEnd] = useState('17:00');
  const [peDesc, setPeDesc] = useState('');

  const loadFeed = useCallback(async () => {
    try {
      const res = await apiFetch('/api/calendar');
      if (res.ok) {
        const data = await res.json();
        setTimetableEntries(data.timetableEntries ?? []);
        setRoutines(data.routines ?? []);
        setPersonalEvents(data.personalEvents ?? []);
        setAssignments(data.assignments ?? []);
        setAnnouncements(data.announcements ?? []);
        setTasks(data.tasks ?? []);
        setTaskCompletions(data.taskCompletions ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const dateWindow = useMemo(() => {
    if (viewMode === 'day') {
      return [cursorDate];
    }
    if (viewMode === 'week') {
      const start = startOfWeek(cursorDate, { weekStartsOn: 1 });
      return Array.from({ length: 7 }).map((_, i) => addDays(start, i));
    }
    if (viewMode === 'month') {
      const start = startOfWeek(startOfMonth(cursorDate), { weekStartsOn: 1 });
      const end = endOfWeek(endOfMonth(cursorDate), { weekStartsOn: 1 });
      const days: Date[] = [];
      let cur = start;
      while (cur <= end) {
        days.push(cur);
        cur = addDays(cur, 1);
      }
      return days;
    }
    // Agenda: next 14 days
    return Array.from({ length: 14 }).map((_, i) => addDays(cursorDate, i));
  }, [viewMode, cursorDate]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const d of dateWindow) {
      const dateStr = format(d, 'yyyy-MM-dd');
      const dow = d.getDay();
      const items: CalendarEventItem[] = [];

      for (const tt of timetableEntries) {
        const matches = tt.specificDate ? tt.specificDate === dateStr : tt.dayOfWeek === dow;
        if (!matches) continue;
        const kind: EventKind =
          tt.entryType === 'LAB'
            ? 'LAB'
            : tt.entryType === 'EXAM'
              ? 'EXAM'
              : tt.entryType === 'HOLIDAY'
                ? 'HOLIDAY'
                : 'CLASS';
        if (!enabledKinds.has(kind)) continue;
        items.push({
          id: `tt-${tt.id}-${dateStr}`,
          title: tt.subjectName || tt.title,
          kind,
          date: dateStr,
          startTime: tt.startTime,
          endTime: tt.endTime,
          meta: `${tt.entryType} · ${tt.classroom}`,
          color: KIND_COLORS[kind],
        });
      }

      if (enabledKinds.has('ROUTINE')) {
        for (const r of routines) {
          if (!routineAppliesOnDate(r, dateStr)) continue;
          items.push({
            id: `rt-${r.id}-${dateStr}`,
            title: r.title,
            kind: 'ROUTINE',
            date: dateStr,
            startTime: r.startTime,
            endTime: r.endTime,
            meta: `Routine · ${r.category}`,
            color: r.colorIndicator || KIND_COLORS.ROUTINE,
          });
        }
      }

      if (enabledKinds.has('PERSONAL')) {
        for (const pe of personalEvents) {
          if (pe.eventDate !== dateStr) continue;
          items.push({
            id: `pe-${pe.id}`,
            title: pe.title,
            kind: 'PERSONAL',
            date: dateStr,
            startTime: pe.startTime,
            endTime: pe.endTime,
            meta: `Personal · ${pe.category}`,
            color: pe.colorIndicator || KIND_COLORS.PERSONAL,
            personalEventId: pe.id,
          });
        }
      }

      if (enabledKinds.has('ASSIGNMENT')) {
        for (const a of assignments) {
          if (a.dueDate.slice(0, 10) !== dateStr) continue;
          items.push({
            id: `as-${a.id}`,
            title: `Due: ${a.title}`,
            kind: 'ASSIGNMENT',
            date: dateStr,
            startTime: a.dueDate.slice(11, 16) || '23:59',
            endTime: a.dueDate.slice(11, 16) || '23:59',
            meta: `Assignment · ${a.subjectName ?? 'Course'}`,
            color: KIND_COLORS.ASSIGNMENT,
          });
        }
      }

      if (enabledKinds.has('ANNOUNCEMENT')) {
        for (const ann of announcements) {
          if (ann.publishDate !== dateStr) continue;
          items.push({
            id: `ann-${ann.id}`,
            title: ann.title,
            kind: 'ANNOUNCEMENT',
            date: dateStr,
            startTime: '09:00',
            endTime: '09:30',
            meta: `Announcement · ${ann.category}`,
            color: KIND_COLORS.ANNOUNCEMENT,
          });
        }
      }

      if (enabledKinds.has('TASK')) {
        for (const t of tasks) {
          const matchesDate =
            t.cadence === 'DAILY'
              ? taskAppliesToDaily(t, dateStr)
              : t.isRecurring
                ? t.cadence === 'WEEKLY'
                  ? new Date(`${t.targetDate}T12:00:00`).getDay() === dow && dateStr >= t.targetDate
                  : t.targetDate.slice(8, 10) === dateStr.slice(8, 10) && dateStr >= t.targetDate
                : t.targetDate === dateStr;
          if (!matchesDate) continue;
          const catMeta = getCategoryMeta(t.category);
          const done = isTaskCompletedForDate(t, taskCompletions, dateStr);
          items.push({
            id: `tk-${t.id}-${dateStr}`,
            title: t.title,
            kind: 'TASK',
            date: dateStr,
            startTime: t.dueTime || '08:00',
            endTime: t.dueTime || '08:30',
            meta: `Task · ${catMeta.singular} · ${t.cadence.toLowerCase()}`,
            color: catMeta.color,
            taskItem: t,
            taskCompleted: done,
            taskCategory: t.category,
          });
        }
      }

      items.sort((a, b) => a.startTime.localeCompare(b.startTime));
      map.set(dateStr, items);
    }
    return map;
  }, [
    dateWindow,
    timetableEntries,
    routines,
    personalEvents,
    assignments,
    announcements,
    tasks,
    taskCompletions,
    enabledKinds,
  ]);

  const toggleKind = (k: EventKind) => {
    setEnabledKinds((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const stepCalendar = (dir: -1 | 1) => {
    if (viewMode === 'day') setCursorDate((d) => (dir === 1 ? addDays(d, 1) : subDays(d, 1)));
    else if (viewMode === 'week' || viewMode === 'agenda')
      setCursorDate((d) => (dir === 1 ? addDays(d, 7) : subDays(d, 7)));
    else setCursorDate((d) => (dir === 1 ? addMonths(d, 1) : subMonths(d, 1)));
  };

  const createPersonalEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/student/personal-events', {
      method: 'POST',
      body: JSON.stringify({
        title: peTitle,
        description: peDesc || null,
        eventDate: peDate,
        startTime: peStart,
        endTime: peEnd,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Unable to save event', data.error || 'Check event times.', 'error');
      return;
    }
    setModalOpen(false);
    setPeTitle('');
    setPeDesc('');
    showToast('Personal event added', undefined, 'success');
    loadFeed();
  };

  const deletePersonalEvent = async (id: number) => {
    const res = await apiFetch(`/api/student/personal-events/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Event deleted', undefined, 'info');
      loadFeed();
    }
  };

  const toggleCalendarTask = async (task: TaskItem, dateStr: string) => {
    const periodKey = getPeriodKeyForTask(task, dateStr);
    const done = isTaskCompletedForDate(task, taskCompletions, dateStr);
    const localToday = getLocalDateString();
    const res = await apiFetch(`/api/tasks/${task.id}/toggle`, {
      method: 'POST',
      body: JSON.stringify({
        periodKey,
        completedDate: localToday,
        completed: !done,
        todayDate: localToday,
      }),
    });
    if (res.ok) {
      emitStreakUpdated();
      showToast(!done ? 'Task completed' : 'Task reopened', undefined, 'success');
      loadFeed();
    }
  };

  const openAddTaskModal = (defaults?: TaskDraftDefaults) => {
    setTaskDefaults({
      targetDate: format(cursorDate, 'yyyy-MM-dd'),
      cadence: viewMode === 'month' ? 'MONTHLY' : viewMode === 'week' ? 'WEEKLY' : 'DAILY',
      ...defaults,
    });
    setTaskModalOpen(true);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header Toolbar */}
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepCalendar(-1)}
              className="p-2 rounded-lg border border-[#B9A4E8]/60 hover:bg-[#F3EFFB] text-[#392568]"
              aria-label="Previous"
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
              onClick={() => stepCalendar(1)}
              className="p-2 rounded-lg border border-[#B9A4E8]/60 hover:bg-[#F3EFFB] text-[#392568]"
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-[#1E1433]">
            {format(cursorDate, 'MMMM yyyy')}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFFB] rounded-lg">
            {(['day', 'week', 'month', 'agenda'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                  viewMode === mode
                    ? 'bg-white text-[#392568] shadow-sm'
                    : 'text-[#5E5278] hover:text-[#1E1433]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openAddTaskModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Task
          </button>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#B9A4E8] bg-white hover:bg-[#F3EFFB] text-[#392568] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Personal Event
          </button>
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'CLASS', label: 'Classes' },
            { id: 'LAB', label: 'Labs' },
            { id: 'ROUTINE', label: 'Routines' },
            { id: 'ASSIGNMENT', label: 'Assignments' },
            { id: 'EXAM', label: 'Exams' },
            { id: 'HOLIDAY', label: 'Holidays' },
            { id: 'ANNOUNCEMENT', label: 'Announcements' },
            { id: 'TASK', label: 'Tasks' },
            { id: 'PERSONAL', label: 'Personal' },
          ] as Array<{ id: EventKind; label: string }>
        ).map((cat) => {
          const active = enabledKinds.has(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => toggleKind(cat.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                active
                  ? 'bg-white border-[#7352B5] text-[#1E1433]'
                  : 'bg-[#F3EFFB]/50 border-[#B9A4E8]/40 text-[#5E5278]'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: active ? KIND_COLORS[cat.id] : '#CBD5E1' }}
              />
              {cat.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <SkeletonBlock className="h-96 w-full" />
      ) : viewMode === 'month' ? (
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[#F3EFFB] bg-[#F3EFFB]/50">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div
                key={d}
                className="py-2.5 px-2 text-center text-xs font-semibold text-[#392568]"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-[#F3EFFB]">
            {dateWindow.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const dayEvents = eventsByDate.get(dStr) ?? [];
              const inMonth = isSameMonth(day, cursorDate);
              return (
                <div
                  key={dStr}
                  className={`min-h-[112px] p-2 space-y-1 ${inMonth ? 'bg-white' : 'bg-[#F3EFFB]/35'}`}
                >
                  <p
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      inMonth ? 'text-[#1E1433]' : 'text-[#5E5278]/60'
                    }`}
                  >
                    {format(day, 'd')}
                  </p>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className="px-1.5 py-0.5 rounded text-[11px] text-white truncate"
                        style={{ backgroundColor: ev.color }}
                        title={`${ev.title} (${ev.startTime})`}
                      >
                        {ev.startTime} {ev.title}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <p className="text-[10px] text-[#7352B5] font-semibold">
                        +{dayEvents.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : viewMode === 'week' ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {dateWindow.map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const items = eventsByDate.get(dStr) ?? [];
            const isToday = dStr === format(new Date(), 'yyyy-MM-dd');
            return (
              <div
                key={dStr}
                className={`bg-white border rounded-xl p-3 flex flex-col gap-2 min-h-[260px] ${
                  isToday ? 'border-[#7352B5]' : 'border-[#B9A4E8]/45'
                }`}
              >
                <div className="pb-2 border-b border-[#F3EFFB] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#5E5278]">
                    {format(day, 'EEE')}
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums font-bold ${
                      isToday ? 'text-[#7352B5]' : 'text-[#1E1433]'
                    }`}
                  >
                    {format(day, 'd MMM')}
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="text-[11px] text-[#5E5278]/70 py-4 text-center">Free</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-2 rounded-lg bg-[#F3EFFB]/70 border border-[#B9A4E8]/40 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono tabular-nums font-semibold text-[#392568]">
                            {ev.startTime}
                          </span>
                          <div className="flex items-center gap-1">
                            {ev.taskItem && (
                              <button
                                type="button"
                                onClick={() => toggleCalendarTask(ev.taskItem!, dStr)}
                                className={`w-4 h-4 rounded border flex items-center justify-center ${
                                  ev.taskCompleted
                                    ? 'bg-[#7352B5] border-[#7352B5] text-white'
                                    : 'border-[#B9A4E8] bg-white'
                                }`}
                                aria-label="Toggle task"
                              >
                                {ev.taskCompleted && <Check className="w-2.5 h-2.5" />}
                              </button>
                            )}
                            {ev.personalEventId && (
                              <button
                                type="button"
                                onClick={() => deletePersonalEvent(ev.personalEventId!)}
                                className="text-[#5E5278] hover:text-rose-600"
                                aria-label="Delete personal event"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p
                          className={`text-xs font-semibold leading-snug ${
                            ev.taskCompleted ? 'line-through text-[#5E5278]' : 'text-[#1E1433]'
                          }`}
                        >
                          {ev.title}
                        </p>
                        <p className="text-[10px] text-[#5E5278] truncate">{ev.meta}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl divide-y divide-[#F3EFFB]">
          {dateWindow.map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const items = eventsByDate.get(dStr) ?? [];
            if (viewMode === 'agenda' && items.length === 0) return null;
            return (
              <div key={dStr} className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-[#7352B5]" />
                  <h3 className="text-sm font-bold text-[#1E1433]">
                    {format(day, 'EEEE, MMMM d, yyyy')}
                  </h3>
                </div>
                {items.length === 0 ? (
                  <p className="text-xs text-[#5E5278]">No events scheduled for this day.</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#F3EFFB]/55 border border-[#B9A4E8]/40"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {ev.taskItem ? (
                            <button
                              type="button"
                              onClick={() => toggleCalendarTask(ev.taskItem!, dStr)}
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                ev.taskCompleted
                                  ? 'bg-[#7352B5] border-[#7352B5] text-white'
                                  : 'border-[#B9A4E8] bg-white'
                              }`}
                              aria-label="Toggle task"
                            >
                              {ev.taskCompleted && <Check className="w-3 h-3" />}
                            </button>
                          ) : (
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: ev.color }}
                            />
                          )}
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-semibold truncate ${
                                ev.taskCompleted ? 'line-through text-[#5E5278]' : 'text-[#1E1433]'
                              }`}
                            >
                              {ev.title}
                            </p>
                            <p className="text-xs text-[#5E5278]">{ev.meta}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono tabular-nums font-semibold text-[#392568]">
                            {ev.startTime}–{ev.endTime}
                          </span>
                          {!ev.taskItem && ev.kind !== 'PERSONAL' && (
                            <button
                              type="button"
                              onClick={() =>
                                openAddTaskModal({
                                  title: `Task: ${ev.title}`,
                                  category: ev.kind as TaskCategory,
                                  targetDate: dStr,
                                  dueTime: ev.startTime,
                                  referenceTitle: ev.title,
                                })
                              }
                              className="px-2 py-1 rounded border border-[#B9A4E8]/60 bg-white hover:bg-[#7352B5] hover:text-white text-[11px] font-semibold text-[#392568]"
                            >
                              + Task
                            </button>
                          )}
                          {ev.personalEventId && (
                            <button
                              type="button"
                              onClick={() => deletePersonalEvent(ev.personalEventId!)}
                              className="p-1 text-[#5E5278] hover:text-rose-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Personal Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Personal Event"
        subtitle="Personal events appear only in your calendar and never alter institutional records."
      >
        <form onSubmit={createPersonalEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Event Title</label>
            <input
              type="text"
              required
              value={peTitle}
              onChange={(e) => setPeTitle(e.target.value)}
              placeholder="e.g. Library Group Study"
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Date</label>
              <input
                type="date"
                required
                value={peDate}
                onChange={(e) => setPeDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Start Time</label>
              <input
                type="time"
                required
                value={peStart}
                onChange={(e) => setPeStart(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">End Time</label>
              <input
                type="time"
                required
                value={peEnd}
                onChange={(e) => setPeEnd(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Notes</label>
            <textarea
              rows={2}
              value={peDesc}
              onChange={(e) => setPeDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
            >
              Save Event
            </button>
          </div>
        </form>
      </Modal>

      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onSaved={loadFeed}
        defaults={taskDefaults}
      />
    </div>
  );
}
