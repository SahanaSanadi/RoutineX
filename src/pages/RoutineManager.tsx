import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ListTodo,
  Plus,
  Search,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { emitStreakUpdated } from '../lib/taskUtils.ts';
import type { RoutineItem, RoutineLog } from '../types/routinex.ts';
import { TaskFormModal, type TaskDraftDefaults } from '../components/tasks/TaskModal.tsx';
import { EmptyState, Modal, SkeletonBlock } from '../components/ui/Primitives.tsx';

const CATEGORIES: RoutineItem['category'][] = [
  'Study',
  'Revision',
  'Reading',
  'Exercise',
  'Personal',
  'Assignment',
  'Examination preparation',
  'Other',
];

const REPEAT_OPTIONS: Array<{ value: RoutineItem['repeatFrequency']; label: string }> = [
  { value: 'NONE', label: 'Does not repeat' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKDAYS', label: 'Weekdays (Mon–Fri)' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'CUSTOM', label: 'Custom weekdays' },
  { value: 'MONTHLY', label: 'Monthly' },
];

const WEEKDAY_LABELS = [
  { idx: 1, label: 'Mon' },
  { idx: 2, label: 'Tue' },
  { idx: 3, label: 'Wed' },
  { idx: 4, label: 'Thu' },
  { idx: 5, label: 'Fri' },
  { idx: 6, label: 'Sat' },
  { idx: 0, label: 'Sun' },
];

const COLORS = ['#7352B5', '#392568', '#0D9488', '#D97706', '#2563EB', '#DB2777'];

function routineMatchesDate(r: RoutineItem, dateStr: string): boolean {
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

export function RoutineManager() {
  const { apiFetch } = useAuth();
  const { showToast } = useToast();

  const todayStr = new Date().toISOString().slice(0, 10);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [logs, setLogs] = useState<RoutineLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [filterTab, setFilterTab] = useState<'upcoming' | 'all' | 'missed'>('upcoming');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Modal & Form state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<RoutineItem['category']>('Study');
  const [startDate, setStartDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:30');
  const [repeatFrequency, setRepeatFrequency] = useState<RoutineItem['repeatFrequency']>('DAILY');
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([1, 3, 5]);
  const [priority, setPriority] = useState<RoutineItem['priority']>('MEDIUM');
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [colorIndicator, setColorIndicator] = useState('#7352B5');
  const [conflictPrompt, setConflictPrompt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [taskDefaults, setTaskDefaults] = useState<TaskDraftDefaults | undefined>(undefined);
  const [taskModalOpen, setTaskModalOpen] = useState(false);

  const loadRoutines = useCallback(async () => {
    try {
      const res = await apiFetch('/api/student/routines');
      if (res.ok) {
        const data = await res.json();
        setRoutines(data.routines ?? []);
        setLogs(data.logs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadRoutines();
  }, [loadRoutines]);

  const openCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCategory('Study');
    setStartDate(selectedDate);
    setStartTime('18:00');
    setEndTime('19:30');
    setRepeatFrequency('DAILY');
    setRepeatWeekdays([1, 3, 5]);
    setPriority('MEDIUM');
    setReminderMinutes(15);
    setColorIndicator('#7352B5');
    setConflictPrompt(null);
    setModalOpen(true);
  };

  const openEditModal = (r: RoutineItem) => {
    setEditingId(r.id);
    setTitle(r.title);
    setDescription(r.description ?? '');
    setCategory(r.category);
    setStartDate(r.startDate);
    setStartTime(r.startTime);
    setEndTime(r.endTime);
    setRepeatFrequency(r.repeatFrequency);
    setRepeatWeekdays(r.repeatWeekdays ?? []);
    setPriority(r.priority);
    setReminderMinutes(r.reminderMinutes);
    setColorIndicator(r.colorIndicator);
    setConflictPrompt(null);
    setModalOpen(true);
  };

  const saveRoutine = async (confirmConflict = false) => {
    setSaving(true);
    try {
      const payload = {
        title,
        description: description || null,
        category,
        startDate,
        startTime,
        endTime,
        repeatFrequency,
        repeatWeekdays,
        priority,
        reminderMinutes,
        colorIndicator,
        confirmConflict,
      };
      const res = await apiFetch(
        editingId ? `/api/student/routines/${editingId}` : '/api/student/routines',
        {
          method: editingId ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (res.status === 409 && data.conflict) {
        setConflictPrompt(data.error);
        return;
      }
      if (!res.ok) {
        showToast('Unable to save routine', data.error || 'Check your inputs.', 'error');
        return;
      }
      setModalOpen(false);
      setConflictPrompt(null);
      showToast(editingId ? 'Routine updated' : 'Routine created', undefined, 'success');
      loadRoutines();
    } finally {
      setSaving(false);
    }
  };

  const duplicateRoutine = async (id: number) => {
    const res = await apiFetch(`/api/student/routines/${id}/duplicate`, { method: 'POST' });
    if (res.ok) {
      showToast('Routine duplicated', undefined, 'success');
      loadRoutines();
    }
  };

  const deleteRoutine = async (id: number) => {
    const res = await apiFetch(`/api/student/routines/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Routine removed', undefined, 'info');
      loadRoutines();
    }
  };

  const markOccurrence = async (
    routineId: number,
    dateStr: string,
    status: 'COMPLETED' | 'SKIPPED' | 'RESET',
  ) => {
    const res = await apiFetch(`/api/student/routines/${routineId}/log`, {
      method: 'POST',
      body: JSON.stringify({ occurrenceDate: dateStr, status }),
    });
    if (res.ok) {
      emitStreakUpdated();
      showToast(
        status === 'COMPLETED' ? 'Marked completed' : status === 'SKIPPED' ? 'Occurrence skipped' : 'Status cleared',
        undefined,
        'success',
      );
      loadRoutines();
    }
  };

  const filteredRoutines = useMemo(() => {
    return routines.filter((r) => {
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (
        search.trim() &&
        !r.title.toLowerCase().includes(search.toLowerCase()) &&
        !(r.description ?? '').toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (filterTab === 'upcoming') {
        return routineMatchesDate(r, selectedDate);
      }
      return true;
    });
  }, [routines, categoryFilter, search, filterTab, selectedDate]);

  // Compute missed routines from past 7 days without a COMPLETED or SKIPPED log
  const missedOccurrences = useMemo(() => {
    const missed: Array<{ routine: RoutineItem; date: string }> = [];
    const base = new Date(`${todayStr}T00:00:00`);
    for (let i = 1; i <= 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const dStr = d.toISOString().slice(0, 10);
      for (const r of routines) {
        if (routineMatchesDate(r, dStr)) {
          const hasLog = logs.some((l) => l.routineId === r.id && l.occurrenceDate === dStr);
          if (!hasLog) {
            missed.push({ routine: r, date: dStr });
          }
        }
      }
    }
    return missed;
  }, [routines, logs, todayStr]);

  const toggleWeekday = (dayIdx: number) => {
    setRepeatWeekdays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx],
    );
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Toolbar */}
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFFB] rounded-lg">
            {(
              [
                { id: 'upcoming', label: 'Scheduled for Date' },
                { id: 'all', label: 'All Routines' },
                { id: 'missed', label: `Missed (${missedOccurrences.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filterTab === tab.id
                    ? 'bg-white text-[#392568] shadow-sm'
                    : 'text-[#5E5278] hover:text-[#1E1433]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filterTab === 'upcoming' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-[#B9A4E8]/60 text-xs font-mono tabular-nums text-[#1E1433]"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5E5278] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search routines..."
              className="pl-9 pr-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs w-44 sm:w-52 focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs text-[#1E1433]"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Routine
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-3">
          <SkeletonBlock className="h-24 w-full" />
          <SkeletonBlock className="h-24 w-full" />
        </div>
      ) : filterTab === 'missed' ? (
        missedOccurrences.length === 0 ? (
          <EmptyState
            icon={<Check className="w-6 h-6" />}
            title="Zero Missed Routines"
            description="You have stayed on top of every scheduled routine over the last 7 days."
          />
        ) : (
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl divide-y divide-[#F3EFFB]">
            {missedOccurrences.map(({ routine, date }) => (
              <div
                key={`${routine.id}-${date}`}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#1E1433]">{routine.title}</p>
                  <p className="text-xs text-[#5E5278] font-mono tabular-nums mt-0.5">
                    Missed on {date} · {routine.startTime}–{routine.endTime} · {routine.category}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => markOccurrence(routine.id, date, 'COMPLETED')}
                    className="px-3 py-1.5 rounded-lg bg-[#7352B5] text-white text-xs font-semibold hover:bg-[#392568]"
                  >
                    Mark Completed
                  </button>
                  <button
                    type="button"
                    onClick={() => markOccurrence(routine.id, date, 'SKIPPED')}
                    className="px-3 py-1.5 rounded-lg border border-[#B9A4E8] text-xs font-medium text-[#5E5278] hover:bg-[#F3EFFB]"
                  >
                    Skip
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : filteredRoutines.length === 0 ? (
        <EmptyState
          icon={<ListTodo className="w-6 h-6" />}
          title="No Personal Routines Found"
          description="Create structured daily study, revision, reading, or exercise blocks alongside your institutional classes."
          actionLabel="Create First Routine"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRoutines.map((r) => {
            const logForDate = logs.find(
              (l) => l.routineId === r.id && l.occurrenceDate === selectedDate,
            );
            const isDone = logForDate?.status === 'COMPLETED';
            const isSkipped = logForDate?.status === 'SKIPPED';

            return (
              <div
                key={r.id}
                className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: r.colorIndicator }}
                      />
                      <h3
                        className={`text-base font-bold truncate ${
                          isDone ? 'line-through text-[#5E5278]' : 'text-[#1E1433]'
                        }`}
                      >
                        {r.title}
                      </h3>
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#392568] shrink-0">
                      {r.startTime}–{r.endTime}
                    </span>
                  </div>

                  <p className="text-xs text-[#5E5278]">
                    {r.category} · {r.priority} Priority ·{' '}
                    {REPEAT_OPTIONS.find((o) => o.value === r.repeatFrequency)?.label} · Reminder{' '}
                    {r.reminderMinutes}m
                  </p>
                  {r.description && (
                    <p className="text-xs text-[#5E5278] leading-relaxed">{r.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#F3EFFB]">
                  {filterTab === 'upcoming' ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          markOccurrence(r.id, selectedDate, isDone ? 'RESET' : 'COMPLETED')
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          isDone
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-[#7352B5] text-white hover:bg-[#392568]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isDone ? 'Completed' : 'Complete'}
                      </button>
                      {!isDone && (
                        <button
                          type="button"
                          onClick={() =>
                            markOccurrence(r.id, selectedDate, isSkipped ? 'RESET' : 'SKIPPED')
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                            isSkipped
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'border-[#B9A4E8]/60 text-[#5E5278] hover:bg-[#F3EFFB]'
                          }`}
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                          {isSkipped ? 'Skipped' : 'Skip'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs font-mono tabular-nums text-[#5E5278]">
                      Starts {r.startDate}
                    </span>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setTaskDefaults({
                          title: `Task: ${r.title}`,
                          category: 'ROUTINE',
                          cadence: r.repeatFrequency === 'MONTHLY' ? 'MONTHLY' : r.repeatFrequency === 'WEEKLY' ? 'WEEKLY' : 'DAILY',
                          targetDate: selectedDate,
                          dueTime: r.startTime,
                          referenceTitle: r.title,
                        });
                        setTaskModalOpen(true);
                      }}
                      className="px-2 py-1 rounded-lg bg-[#F3EFFB] hover:bg-[#7352B5] text-[#392568] hover:text-white text-[11px] font-semibold transition-colors"
                    >
                      + Task
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(r)}
                      title="Edit routine"
                      className="p-1.5 rounded-lg text-[#5E5278] hover:text-[#392568] hover:bg-[#F3EFFB]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateRoutine(r.id)}
                      title="Duplicate routine"
                      className="p-1.5 rounded-lg text-[#5E5278] hover:text-[#392568] hover:bg-[#F3EFFB]"
                    >
                      <Copy className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteRoutine(r.id)}
                      title="Delete routine"
                      className="p-1.5 rounded-lg text-[#5E5278] hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Routine Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Personal Routine' : 'Create Personal Routine'}
        subtitle="Personal routines remain separate from official institutional timetable records."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveRoutine(false);
          }}
          className="space-y-4"
        >
          {conflictPrompt && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <p className="text-xs font-medium text-amber-900">{conflictPrompt}</p>
              <button
                type="button"
                onClick={() => saveRoutine(true)}
                className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800"
              >
                Schedule Anyway
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Routine Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Data Structures Problem Practice"
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Topics, chapters, or study goals..."
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RoutineItem['category'])}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as RoutineItem['priority'])}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Start Time</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">End Time</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Repeat</label>
              <select
                value={repeatFrequency}
                onChange={(e) =>
                  setRepeatFrequency(e.target.value as RoutineItem['repeatFrequency'])
                }
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                {REPEAT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Reminder (minutes before)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {repeatFrequency === 'CUSTOM' && (
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1.5">
                Select Weekdays
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((d) => {
                  const selected = repeatWeekdays.includes(d.idx);
                  return (
                    <button
                      key={d.idx}
                      type="button"
                      onClick={() => toggleWeekday(d.idx)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#7352B5] text-white border-[#7352B5]'
                          : 'bg-white text-[#5E5278] border-[#B9A4E8]/60'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1.5">
              Colour Indicator
            </label>
            <div className="flex items-center gap-2">
              {COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColorIndicator(hex)}
                  aria-label={`Color ${hex}`}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    colorIndicator === hex ? 'border-[#1E1433] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Routine'}
            </button>
          </div>
        </form>
      </Modal>
      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onSaved={loadRoutines}
        defaults={taskDefaults}
      />
    </div>
  );
}
