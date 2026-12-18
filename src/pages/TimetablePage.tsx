import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { getLocalDateString } from '../lib/taskUtils.ts';
import type { AcademicClass, SubjectItem, TaskCategory, TimetableEntry } from '../types/routinex.ts';
import { TaskFormModal, type TaskDraftDefaults } from '../components/tasks/TaskModal.tsx';
import { EmptyState, Modal, SkeletonBlock } from '../components/ui/Primitives.tsx';

const DAYS = [
  { dow: 1, name: 'Monday' },
  { dow: 2, name: 'Tuesday' },
  { dow: 3, name: 'Wednesday' },
  { dow: 4, name: 'Thursday' },
  { dow: 5, name: 'Friday' },
  { dow: 6, name: 'Saturday' },
];

export function TimetablePage() {
  const { user, apiFetch } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'ADMINISTRATOR';

  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [teachers, setTeachers] = useState<Array<{ id: number; fullName: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState<'weekly' | 'daily'>('weekly');
  const [selectedDow, setSelectedDow] = useState<number>(new Date().getDay() || 1);

  // Admin modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [entryType, setEntryType] = useState<TimetableEntry['entryType']>('CLASS');
  const [subjectId, setSubjectId] = useState<string>('');
  const [teacherId, setTeacherId] = useState<string>('');
  const [classId, setClassId] = useState<string>('');
  const [classroom, setClassroom] = useState('Room 301');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [specificDate, setSpecificDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskDefaults, setTaskDefaults] = useState<TaskDraftDefaults | undefined>(undefined);

  const loadData = useCallback(async () => {
    try {
      const endpoint =
        user?.role === 'ADMINISTRATOR'
          ? '/api/admin/timetable'
          : user?.role === 'TEACHER'
            ? '/api/teacher/timetable'
            : '/api/student/timetable';
      const res = await apiFetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        setEntries(data.entries ?? []);
      }

      if (isAdmin) {
        const [subRes, clsRes, tchRes] = await Promise.all([
          apiFetch('/api/admin/subjects'),
          apiFetch('/api/admin/classes'),
          apiFetch('/api/admin/teachers'),
        ]);
        if (subRes.ok) setSubjects((await subRes.json()).subjects ?? []);
        if (clsRes.ok) setClasses((await clsRes.json()).classes ?? []);
        if (tchRes.ok) {
          const allT = (await tchRes.json()).teachers ?? [];
          setTeachers(
            allT.filter(
              (t: { teacherApprovalStatus: string }) => t.teacherApprovalStatus === 'APPROVED',
            ),
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isAdmin, user?.role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setConflictError(null);
    const res = await apiFetch('/api/admin/timetable', {
      method: 'POST',
      body: JSON.stringify({
        title,
        entryType,
        subjectId: subjectId ? Number(subjectId) : null,
        teacherId: teacherId ? Number(teacherId) : null,
        classId: classId ? Number(classId) : null,
        classroom,
        dayOfWeek,
        specificDate: specificDate || null,
        startTime,
        endTime,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setConflictError(data.error || 'Failed to schedule entry.');
      return;
    }
    setModalOpen(false);
    setTitle('');
    showToast('Timetable entry saved', 'Conflict checks passed.', 'success');
    loadData();
  };

  const handleDeleteEntry = async (id: number) => {
    const res = await apiFetch(`/api/admin/timetable/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Entry removed', undefined, 'info');
      loadData();
    }
  };

  const displayedDays = viewTab === 'weekly' ? DAYS : DAYS.filter((d) => d.dow === selectedDow);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFFB] rounded-lg">
            <button
              type="button"
              onClick={() => setViewTab('weekly')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                viewTab === 'weekly' ? 'bg-white text-[#392568] shadow-sm' : 'text-[#5E5278]'
              }`}
            >
              Weekly Grid
            </button>
            <button
              type="button"
              onClick={() => setViewTab('daily')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                viewTab === 'daily' ? 'bg-white text-[#392568] shadow-sm' : 'text-[#5E5278]'
              }`}
            >
              Daily View
            </button>
          </div>
          {viewTab === 'daily' && (
            <select
              value={selectedDow}
              onChange={(e) => setSelectedDow(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              {DAYS.map((d) => (
                <option key={d.dow} value={d.dow}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setConflictError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Timetable Slot
          </button>
        )}
      </div>

      {loading ? (
        <SkeletonBlock className="h-80 w-full" />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="w-6 h-6" />}
          title="No Timetable Entries Published"
          description={
            isAdmin
              ? 'Schedule institutional classes, laboratories, and examinations with automatic conflict detection.'
              : 'Institutional timetable entries for your academic class will appear here once published by an administrator.'
          }
          actionLabel={isAdmin ? 'Create Timetable Entry' : undefined}
          onAction={isAdmin ? () => setModalOpen(true) : undefined}
        />
      ) : (
        <div
          className={`grid gap-4 ${
            viewTab === 'weekly' ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1'
          }`}
        >
          {displayedDays.map((day) => {
            const dayItems = entries.filter((e) => e.dayOfWeek === day.dow);
            return (
              <section
                key={day.dow}
                className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#F3EFFB]">
                  <h3 className="text-sm font-bold text-[#392568]">{day.name}</h3>
                  <span className="text-xs font-mono tabular-nums text-[#5E5278]">
                    {dayItems.length} slots
                  </span>
                </div>
                {dayItems.length === 0 ? (
                  <p className="text-xs text-[#5E5278] py-4">No scheduled classes.</p>
                ) : (
                  <div className="space-y-2.5">
                    {dayItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-lg bg-[#F3EFFB]/65 border border-[#B9A4E8]/40 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1E1433] truncate">
                            {item.subjectName || item.title}
                          </p>
                          <p className="text-xs text-[#5E5278] mt-0.5">
                            {item.entryType} · Room {item.classroom}
                            {item.teacherName ? ` · ${item.teacherName}` : ''}
                            {item.className ? ` · ${item.className}` : ''}
                          </p>
                          {item.specificDate && (
                            <p className="text-[11px] font-mono tabular-nums text-[#7352B5] mt-0.5">
                              Date: {item.specificDate}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono tabular-nums font-semibold text-[#392568]">
                            {item.startTime}–{item.endTime}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const cat: TaskCategory =
                                item.entryType === 'LAB'
                                  ? 'LAB'
                                  : item.entryType === 'EXAM'
                                    ? 'EXAM'
                                    : item.entryType === 'HOLIDAY'
                                      ? 'HOLIDAY'
                                      : 'CLASS';
                              const label = item.subjectName || item.title;
                              setTaskDefaults({
                                title: `Prep for ${label}`,
                                category: cat,
                                cadence: viewTab === 'daily' ? 'DAILY' : 'WEEKLY',
                                targetDate: item.specificDate || getLocalDateString(),
                                dueTime: item.startTime,
                                referenceTitle: label,
                              });
                              setTaskModalOpen(true);
                            }}
                            className="px-2 py-1 rounded bg-white border border-[#B9A4E8]/60 hover:bg-[#7352B5] hover:text-white text-[11px] font-semibold text-[#392568] transition-colors"
                          >
                            + Task
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteEntry(item.id)}
                              className="p-1 rounded text-[#5E5278] hover:text-rose-600"
                              aria-label="Delete slot"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {isAdmin && (
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Schedule Institutional Timetable Entry"
          subtitle="Server-side validation checks teacher, classroom, and class overlaps."
        >
          <form onSubmit={handleCreateEntry} className="space-y-4">
            {conflictError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {conflictError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Session Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Algorithms Lecture"
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Entry Type</label>
                <select
                  value={entryType}
                  onChange={(e) => setEntryType(e.target.value as TimetableEntry['entryType'])}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                >
                  <option value="CLASS">Class Lecture</option>
                  <option value="LAB">Laboratory</option>
                  <option value="EXAM">Examination</option>
                  <option value="SPECIAL">Special Class</option>
                  <option value="HOLIDAY">Holiday</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Class</label>
                <select
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                >
                  <option value="">All / Holiday</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Subject</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                >
                  <option value="">None</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Teacher</label>
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                >
                  <option value="">Unassigned</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">
                  Classroom / Venue
                </label>
                <input
                  type="text"
                  required
                  value={classroom}
                  onChange={(e) => setClassroom(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Weekday</label>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                >
                  {DAYS.map((d) => (
                    <option key={d.dow} value={d.dow}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">
                  Specific Date (Optional)
                </label>
                <input
                  type="date"
                  value={specificDate}
                  onChange={(e) => setSpecificDate(e.target.value)}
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
                className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
              >
                Save Slot
              </button>
            </div>
          </form>
        </Modal>
      )}
      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onSaved={loadData}
        defaults={taskDefaults}
      />
    </div>
  );
}
