import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { getLocalDateString } from '../lib/taskUtils.ts';
import type { ActivePage, DailyStreakSummary } from '../types/routinex.ts';
import { DailyStreakCard } from '../components/tasks/DailyStreakCard.tsx';
import { DashboardSkeleton, EmptyState } from '../components/ui/Primitives.tsx';

interface TeacherDashboardData {
  cards: {
    assignedClassesCount: number;
    assignedSubjectsCount: number;
    todaysLecturesCount: number;
    activeAssignmentsCount: number;
    totalSubmissionsCount: number;
    ungradedSubmissionsCount: number;
    attendanceRate: number;
  };
  streak?: DailyStreakSummary;
  todaysLectures: Array<{
    id: number;
    title: string;
    entryType: string;
    classroom: string;
    startTime: string;
    endTime: string;
    subjectName: string | null;
    className: string | null;
  }>;
  recentAssignments: Array<{
    id: number;
    title: string;
    dueDate: string;
    maxMarks: number;
  }>;
  authorizedClasses: Array<{
    id: number;
    name: string;
    code: string;
    semester: number;
  }>;
  teacherSubjects: Array<{
    id: number;
    name: string;
    code: string;
    subjectType: string;
  }>;
}

export function TeacherDashboard({
  onNavigate,
}: {
  onNavigate: (page: ActivePage) => void;
}) {
  const { user, department, apiFetch } = useAuth();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const res = await apiFetch(`/api/teacher/dashboard?date=${encodeURIComponent(getLocalDateString())}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to load teacher workspace.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <EmptyState
        icon={<GraduationCap className="w-6 h-6" />}
        title="Teacher Workspace Unavailable"
        description={error || 'Unable to load teacher workspace.'}
        actionLabel="Retry"
        onAction={loadDashboard}
      />
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#7352B5]">
            Approved Faculty Workspace · {department?.name ?? 'Department'}
          </p>
          <h2 className="text-2xl font-bold text-[#1E1433] mt-0.5">
            Welcome, {user?.fullName}
          </h2>
          <p className="text-xs text-[#5E5278] mt-1">
            Specialization: {user?.subjectSpecialization ?? 'General'}
            {user?.employeeId ? ` · Employee ID: ${user.employeeId}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors whitespace-nowrap"
          >
            Mark Attendance
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assignments')}
            className="px-4 py-2 rounded-lg border border-[#B9A4E8] bg-white hover:bg-[#F3EFFB] text-[#392568] text-sm font-medium transition-colors whitespace-nowrap"
          >
            Manage Assignments
          </button>
        </div>
      </section>

      {data.streak && (
        <DailyStreakCard
          streak={data.streak}
          compact
          onOpenPlanner={() => onNavigate('tasks')}
        />
      )}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Assigned Classes</span>
            <GraduationCap className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.assignedClassesCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1">Authorized student cohorts</p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Assigned Subjects</span>
            <BookOpen className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.assignedSubjectsCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1">Active teaching courses</p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Today&apos;s Lectures</span>
            <CalendarCheck className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.todaysLecturesCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1">Scheduled for today</p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Active Assignments</span>
            <FileText className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.activeAssignmentsCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1">Published coursework items</p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Student Submissions</span>
            <CheckCircle2 className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.totalSubmissionsCount}
          </p>
          <p className="text-xs text-[#5E5278] mt-1 tabular-nums">
            {data.cards.ungradedSubmissionsCount} pending review
          </p>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#5E5278]">
            <span>Attendance Rate</span>
            <ClipboardCheck className="w-4 h-4 text-[#7352B5]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-2">
            {data.cards.attendanceRate}%
          </p>
          <p className="text-xs text-[#5E5278] mt-1">Across your recorded sessions</p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1E1433]">Today&apos;s Teaching Schedule</h3>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs font-semibold text-[#7352B5]"
            >
              Weekly Timetable
            </button>
          </div>
          {data.todaysLectures.length === 0 ? (
            <p className="text-sm text-[#5E5278] py-6 text-center">
              No lectures scheduled for today.
            </p>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {data.todaysLectures.map((lec) => (
                <div key={lec.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#1E1433]">
                      {lec.subjectName || lec.title}
                    </p>
                    <p className="text-xs text-[#5E5278]">
                      {lec.className ?? 'Class'} · Room {lec.classroom}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#392568]">
                    {lec.startTime}–{lec.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1E1433]">Assigned Subjects &amp; Classes</h3>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="text-xs font-semibold text-[#7352B5]"
            >
              View Students
            </button>
          </div>
          {data.teacherSubjects.length === 0 ? (
            <p className="text-sm text-[#5E5278] py-6 text-center">
              No subjects have been assigned yet. An administrator can assign subjects to your
              profile.
            </p>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {data.teacherSubjects.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[#1E1433]">{s.name}</p>
                    <p className="text-xs text-[#5E5278]">
                      {s.code} · {s.subjectType}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
