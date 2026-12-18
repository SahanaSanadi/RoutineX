import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  ListTodo,
  Megaphone,
  Plus,
  SkipForward,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  emitStreakUpdated,
  getCategoryMeta,
  getLocalDateString,
  getPeriodKeyForTask,
  isTaskCompletedForDate,
  taskAppliesToDaily,
  taskAppliesToMonthly,
  taskAppliesToWeekly,
} from '../lib/taskUtils.ts';
import type {
  ActivePage,
  DailyStreakSummary,
  RoutineItem,
  TaskCadence,
  TaskCompletionItem,
  TaskItem,
} from '../types/routinex.ts';
import { DailyStreakCard } from '../components/tasks/DailyStreakCard.tsx';
import { TaskFormModal } from '../components/tasks/TaskModal.tsx';
import {
  DashboardSkeleton,
  EmptyState,
  HorizontalProgressList,
  StudyBarChart,
} from '../components/ui/Primitives.tsx';

interface StudentDashboardData {
  academicWeek: number;
  todayDate: string;
  streak: DailyStreakSummary;
  tasks: TaskItem[];
  taskCompletions: TaskCompletionItem[];
  cards: {
    todaysClassesCount: number;
    pendingAssignmentsCount: number;
    attendancePercent: number;
    totalSessions: number;
    weeklyStudyHours: number;
    completedTasksCount: number;
    todaysTasksTotal: number;
    todaysTasksCompleted: number;
    weeklyProductivity: number;
  };
  todaysClasses: Array<{
    id: number;
    title: string;
    entryType: string;
    classroom: string;
    startTime: string;
    endTime: string;
    subjectName: string | null;
    teacherName: string | null;
  }>;
  weeklyTimetablePreview: Array<{
    id: number;
    title: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    classroom: string;
    subjectName: string | null;
  }>;
  todaysRoutines: RoutineItem[];
  pendingAssignments: Array<{
    id: number;
    title: string;
    dueDate: string;
    maxMarks: number;
    subjectName: string | null;
  }>;
  upcomingExams: Array<{
    id: number;
    title: string;
    specificDate: string | null;
    startTime: string;
    classroom: string;
  }>;
  recentAnnouncements: Array<{
    id: number;
    title: string;
    publishDate: string;
    category: string;
    priority: string;
  }>;
  recentNotifications: Array<{
    id: number;
    title: string;
    message: string;
    createdAt: string;
  }>;
  weeklyStudy: Array<{ date: string; label: string; hours: number; completed: number }>;
  academicProgress: Array<{ subject: string; percentage: number }>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function StudentDashboard({
  onNavigate,
}: {
  onNavigate: (page: ActivePage) => void;
}) {
  const { user, department, academicClass, apiFetch } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taskCadence, setTaskCadence] = useState<TaskCadence>('DAILY');
  const [taskModalOpen, setTaskModalOpen] = useState(false);

  const localTodayStr = getLocalDateString();

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch(`/api/student/dashboard?date=${encodeURIComponent(localTodayStr)}`);
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error || 'Unable to load dashboard.');
      }
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, localTodayStr]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const logRoutine = async (routineId: number, status: 'COMPLETED' | 'SKIPPED' | 'RESET') => {
    if (!data) return;
    try {
      const res = await apiFetch(`/api/student/routines/${routineId}/log`, {
        method: 'POST',
        body: JSON.stringify({ occurrenceDate: localTodayStr, status }),
      });
      if (!res.ok) throw new Error('Could not update routine.');
      emitStreakUpdated();
      showToast(
        status === 'COMPLETED' ? 'Routine completed' : status === 'SKIPPED' ? 'Routine skipped' : 'Status reset',
        undefined,
        'success',
      );
      loadDashboard();
    } catch {
      showToast('Update failed', 'Please try again.', 'error');
    }
  };

  const toggleDashboardTask = async (task: TaskItem) => {
    const periodKey = getPeriodKeyForTask(task, localTodayStr);
    const done = isTaskCompletedForDate(task, data?.taskCompletions ?? [], localTodayStr);
    const res = await apiFetch(`/api/tasks/${task.id}/toggle`, {
      method: 'POST',
      body: JSON.stringify({
        periodKey,
        completedDate: localTodayStr,
        completed: !done,
        todayDate: localTodayStr,
      }),
    });
    if (res.ok) {
      emitStreakUpdated();
      showToast(!done ? 'Task completed' : 'Task reopened', undefined, 'success');
      loadDashboard();
    }
  };

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <EmptyState
        icon={<GraduationCap className="w-6 h-6" />}
        title="Dashboard Unavailable"
        description={error || 'Unable to retrieve your dashboard metrics.'}
        actionLabel="Retry"
        onAction={loadDashboard}
      />
    );
  }

  const formattedDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Welcome Header Banner */}
      <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#7352B5]">
            {formattedDate} · Academic Week {data.academicWeek}
          </p>
          <h2 className="text-2xl font-bold text-[#1E1433] [text-wrap:balance]">
            Welcome back, {user?.fullName}
          </h2>
          <p className="text-xs text-[#5E5278]">
            {user?.studentIdUsn ?? 'Student'} · {department?.name ?? 'Department Pending'} · Semester{' '}
            {user?.semester ?? '—'} {academicClass ? `· ${academicClass.name}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setTaskModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            + Add Task
          </button>
          <button
            type="button"
            onClick={() => onNavigate('routines')}
            className="px-4 py-2 rounded-lg border border-[#B9A4E8] bg-white hover:bg-[#F3EFFB] text-[#392568] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Personal Routines
          </button>
          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="px-4 py-2 rounded-lg border border-[#B9A4E8] bg-white hover:bg-[#F3EFFB] text-[#392568] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Open Calendar
          </button>
        </div>
      </section>

      {/* Daily Streak Strip */}
      {data.streak && (
        <DailyStreakCard
          streak={data.streak}
          compact
          onOpenPlanner={() => onNavigate('tasks')}
        />
      )}

      {/* 6 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Today&apos;s Classes</span>
            <BookOpen className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.todaysClassesCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1">
            Scheduled institutional sessions today
          </p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Pending Assignments</span>
            <FileText className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.pendingAssignmentsCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1">
            Awaiting submission in your class
          </p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Attendance Overview</span>
            <CheckCircle2 className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.attendancePercent}%
          </p>
          <p className="text-xs text-[#5E5278] mt-1 tabular-nums">
            Across {data.cards.totalSessions} recorded sessions
          </p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Weekly Study Hours</span>
            <Clock className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.weeklyStudyHours} hrs
          </p>
          <p className="text-xs text-[#5E5278] mt-1">
            Logged from completed personal routines
          </p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Completed Tasks</span>
            <ListTodo className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.completedTasksCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1 tabular-nums">
            Today: {data.cards.todaysTasksCompleted}/{data.cards.todaysTasksTotal} routines done
          </p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Weekly Productivity</span>
            <TrendingUp className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.weeklyProductivity}%
          </p>
          <p className="text-xs text-[#5E5278] mt-1">
            Today&apos;s routine adherence rate
          </p>
        </div>
      </section>

      {/* Main 2-Column Interactive Widgets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Timetable */}
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1E1433]">Today&apos;s Timetable</h3>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs font-semibold text-[#7352B5] hover:text-[#392568]"
            >
              Full Schedule
            </button>
          </div>

          {data.todaysClasses.length === 0 ? (
            <p className="text-sm text-[#5E5278] py-6 text-center">
              No institutional classes scheduled for today.
            </p>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {data.todaysClasses.map((cls) => (
                <div key={cls.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1E1433] truncate">
                      {cls.subjectName || cls.title}
                    </p>
                    <p className="text-xs text-[#5E5278] mt-0.5">
                      {cls.entryType} · Room {cls.classroom}
                      {cls.teacherName ? ` · ${cls.teacherName}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#392568] shrink-0">
                    {cls.startTime} – {cls.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Daily Routine Checklist */}
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1E1433]">Daily Routine Checklist</h3>
            <button
              type="button"
              onClick={() => onNavigate('routines')}
              className="text-xs font-semibold text-[#7352B5] hover:text-[#392568]"
            >
              Manage Routines
            </button>
          </div>

          {data.todaysRoutines.length === 0 ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm text-[#5E5278]">
                No personal routines scheduled for today yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('routines')}
                className="px-3.5 py-1.5 rounded-lg bg-[#F3EFFB] text-[#392568] text-xs font-semibold hover:bg-[#B9A4E8]/40 transition-colors"
              >
                Create First Routine
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {data.todaysRoutines.map((routine) => {
                const isDone = routine.todayStatus === 'COMPLETED';
                const isSkipped = routine.todayStatus === 'SKIPPED';
                return (
                  <div key={routine.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: routine.colorIndicator }}
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isDone ? 'line-through text-[#5E5278]' : 'text-[#1E1433]'
                          }`}
                        >
                          {routine.title}
                        </p>
                        <p className="text-xs text-[#5E5278] font-mono tabular-nums">
                          {routine.startTime}–{routine.endTime} · {routine.category} ·{' '}
                          {routine.todayStatus}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          logRoutine(routine.id, isDone ? 'RESET' : 'COMPLETED')
                        }
                        title={isDone ? 'Undo completion' : 'Mark completed'}
                        className={`p-1.5 rounded-lg border text-xs transition-colors ${
                          isDone
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'border-[#B9A4E8]/60 text-[#392568] hover:bg-[#F3EFFB]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      {!isDone && (
                        <button
                          type="button"
                          onClick={() =>
                            logRoutine(routine.id, isSkipped ? 'RESET' : 'SKIPPED')
                          }
                          title={isSkipped ? 'Undo skip' : 'Skip occurrence'}
                          className={`p-1.5 rounded-lg border text-xs transition-colors ${
                            isSkipped
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'border-[#B9A4E8]/60 text-[#5E5278] hover:bg-[#F3EFFB]'
                          }`}
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-base font-bold text-[#1E1433]">Weekly Study Activity</h3>
              <p className="text-xs text-[#5E5278]">Completed routine hours over the last 7 days</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-[#7352B5] hover:text-[#392568]"
            >
              Details
            </button>
          </div>
          <StudyBarChart
            data={data.weeklyStudy.map((d) => ({ label: d.label, value: d.hours }))}
            unit="h"
          />
        </section>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#1E1433]">Academic Progress</h3>
            <p className="text-xs text-[#5E5278]">Subject-wise graded coursework performance</p>
          </div>
          {data.academicProgress.length === 0 ? (
            <p className="text-sm text-[#5E5278] py-10 text-center">
              Graded assignment scores will appear here once evaluated by teachers.
            </p>
          ) : (
            <HorizontalProgressList
              items={data.academicProgress.map((p) => ({
                label: p.subject,
                percentage: p.percentage,
              }))}
            />
          )}
        </section>
      </div>

      {/* Deadlines, Exams, Weekly Preview, Announcements & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upcoming Deadlines */}
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1E1433]">Upcoming Deadlines</h3>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-xs font-semibold text-[#7352B5]"
            >
              View All
            </button>
          </div>
          {data.pendingAssignments.length === 0 ? (
            <p className="text-xs text-[#5E5278] py-4">No pending assignments right now.</p>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {data.pendingAssignments.map((a) => (
                <div key={a.id} className="py-2.5">
                  <p className="text-sm font-medium text-[#1E1433] truncate">{a.title}</p>
                  <p className="text-xs text-[#5E5278] font-mono tabular-nums mt-0.5">
                    {a.subjectName ?? 'Course'} · Due {a.dueDate.replace('T', ' ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming Exams & Weekly Preview */}
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#7352B5]" />
            <h3 className="text-sm font-bold text-[#1E1433]">
              Exams &amp; Weekly Schedule Preview
            </h3>
          </div>
          {data.upcomingExams.length > 0 && (
            <div className="space-y-2 pb-2 border-b border-[#F3EFFB]">
              {data.upcomingExams.map((ex) => (
                <div key={ex.id} className="text-xs">
                  <span className="font-semibold text-[#392568]">{ex.title}</span>
                  <span className="text-[#5E5278] font-mono tabular-nums">
                    {' '}
                    · {ex.specificDate ?? 'Scheduled'} {ex.startTime} · {ex.classroom}
                  </span>
                </div>
              ))}
            </div>
          )}
          {data.weeklyTimetablePreview.length === 0 ? (
            <p className="text-xs text-[#5E5278] py-3">No weekly timetable entries published yet.</p>
          ) : (
            <div className="space-y-2">
              {data.weeklyTimetablePreview.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-center justify-between text-xs gap-2">
                  <span className="font-medium text-[#1E1433] truncate">
                    {WEEKDAYS[item.dayOfWeek]} · {item.subjectName || item.title}
                  </span>
                  <span className="font-mono tabular-nums text-[#5E5278] shrink-0">
                    {item.startTime}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Announcements & Notifications */}
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#7352B5]" />
              <h3 className="text-sm font-bold text-[#1E1433]">Recent Announcements</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-[#7352B5]"
            >
              All
            </button>
          </div>
          {data.recentAnnouncements.length === 0 ? (
            <p className="text-xs text-[#5E5278] py-2">No announcements published.</p>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {data.recentAnnouncements.map((ann) => (
                <div key={ann.id} className="py-2">
                  <p className="text-sm font-medium text-[#1E1433] truncate">{ann.title}</p>
                  <p className="text-xs text-[#5E5278] font-mono tabular-nums">
                    {ann.category} · {ann.publishDate}
                  </p>
                </div>
              ))}
            </div>
          )}

          {data.recentNotifications.length > 0 && (
            <div className="pt-2 border-t border-[#F3EFFB] space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#392568]">
                <Bell className="w-3.5 h-3.5" />
                <span>Latest Alerts</span>
              </div>
              {data.recentNotifications.slice(0, 2).map((n) => (
                <p key={n.id} className="text-xs text-[#5E5278] truncate">
                  {n.title} — {n.message}
                </p>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Daily / Weekly / Monthly Tasks Widget */}
      <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#1E1433]">
              Tasks Planner ({taskCadence.toLowerCase()})
            </h3>
            <p className="text-xs text-[#5E5278]">
              Action items across classes, labs, routines, assignments, exams, holidays, and
              announcements.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#F3EFFB] rounded-lg">
              {(['DAILY', 'WEEKLY', 'MONTHLY'] as TaskCadence[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTaskCadence(mode)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition-colors ${
                    taskCadence === mode
                      ? 'bg-white text-[#392568] shadow-sm'
                      : 'text-[#5E5278] hover:text-[#1E1433]'
                  }`}
                >
                  {mode.toLowerCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTaskModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="text-xs font-semibold text-[#7352B5] hover:text-[#392568] px-2"
            >
              Full Planner
            </button>
          </div>
        </div>

        {(() => {
          const filtered = (data.tasks ?? []).filter((t) =>
            taskCadence === 'DAILY'
              ? taskAppliesToDaily(t, localTodayStr)
              : taskCadence === 'WEEKLY'
                ? taskAppliesToWeekly(t, localTodayStr)
                : taskAppliesToMonthly(t, localTodayStr),
          );
          if (filtered.length === 0) {
            return (
              <p className="text-sm text-[#5E5278] py-4 text-center">
                No {taskCadence.toLowerCase()} tasks scheduled yet. Add one to build your daily
                streak.
              </p>
            );
          }
          return (
            <div className="divide-y divide-[#F3EFFB]">
              {filtered.slice(0, 6).map((task) => {
                const done = isTaskCompletedForDate(
                  task,
                  data.taskCompletions ?? [],
                  localTodayStr,
                );
                const cat = getCategoryMeta(task.category);
                return (
                  <div
                    key={task.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleDashboardTask(task)}
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          done
                            ? 'bg-[#7352B5] border-[#7352B5] text-white'
                            : 'border-[#B9A4E8] hover:border-[#7352B5]'
                        }`}
                        aria-label={done ? 'Undo task' : 'Complete task'}
                      >
                        {done && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            done ? 'line-through text-[#5E5278]' : 'text-[#1E1433]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-[#5E5278] font-mono tabular-nums">
                          {cat.singular} · {task.priority} · {task.targetDate}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>

      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onSaved={loadDashboard}
        defaults={{ cadence: taskCadence, targetDate: localTodayStr }}
      />
    </div>
  );
}
