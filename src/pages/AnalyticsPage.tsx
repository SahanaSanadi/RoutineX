import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { getLocalDateString } from '../lib/taskUtils.ts';
import type { DailyStreakSummary } from '../types/routinex.ts';
import { DailyStreakCard } from '../components/tasks/DailyStreakCard.tsx';
import {
  EmptyState,
  HorizontalProgressList,
  SkeletonBlock,
  StudyBarChart,
} from '../components/ui/Primitives.tsx';

export function AnalyticsPage() {
  const { user, apiFetch } = useAuth();
  const role = user?.role ?? 'STUDENT';
  const [loading, setLoading] = useState(true);

  const [studentAnalytics, setStudentAnalytics] = useState<{
    dailyStudyHours: number;
    weeklyStudyHours: number;
    monthlyStudyHours: number;
    routineCompletionPct: number;
    assignmentCompletionPct: number;
    attendancePct: number;
    streak?: DailyStreakSummary;
    subjectPerformance: Array<{ subject: string; percentage: number }>;
    dailyTrend: Array<{ date: string; label: string; studyHours: number }>;
  } | null>(null);

  const [teacherProgress, setTeacherProgress] = useState<
    Array<{
      studentId: number;
      fullName: string;
      studentIdUsn: string | null;
      attendancePct: number;
      submissionsCount: number;
      totalAssignments: number;
      averageGradePct: number | null;
    }>
  >([]);

  const loadAnalytics = useCallback(async () => {
    try {
      if (role === 'STUDENT') {
        const res = await apiFetch(`/api/student/analytics?date=${encodeURIComponent(getLocalDateString())}`);
        if (res.ok) setStudentAnalytics(await res.json());
      } else if (role === 'TEACHER') {
        const res = await apiFetch('/api/teacher/student-progress');
        if (res.ok) setTeacherProgress((await res.json()).progress ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, role]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) return <SkeletonBlock className="h-72 w-full" />;

  if (role === 'TEACHER') {
    return (
      <div className="space-y-6 animate-fade-in">
        {teacherProgress.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="w-6 h-6" />}
            title="No Student Analytics Yet"
            description="Student attendance and assignment performance metrics for your assigned classes will appear here."
          />
        ) : (
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F3EFFB]">
              <h2 className="text-base font-bold text-[#1E1433]">
                Class Performance &amp; Attendance Summary
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F3EFFB]/60 border-b border-[#F3EFFB] text-xs font-semibold text-[#392568]">
                    <th className="py-3 px-4">Student ID</th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4 text-right">Attendance</th>
                    <th className="py-3 px-4 text-right">Submissions</th>
                    <th className="py-3 px-4 text-right">Avg Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EFFB] text-sm">
                  {teacherProgress.map((p) => (
                    <tr key={p.studentId}>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#7352B5]">
                        {p.studentIdUsn ?? '—'}
                      </td>
                      <td className="py-3 px-4 font-medium">{p.fullName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                        {p.attendancePct}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {p.submissionsCount}/{p.totalAssignments}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                        {p.averageGradePct !== null ? `${p.averageGradePct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!studentAnalytics) return null;

  return (
    <div className="space-y-6 animate-fade-in">
      {studentAnalytics.streak && <DailyStreakCard streak={studentAnalytics.streak} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Daily Study Hours</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-1">
            {studentAnalytics.dailyStudyHours} hrs
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Weekly Study Hours</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-1">
            {studentAnalytics.weeklyStudyHours} hrs
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Monthly Study Hours</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-1">
            {studentAnalytics.monthlyStudyHours} hrs
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Routine Completion</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#392568] mt-1">
            {studentAnalytics.routineCompletionPct}%
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Assignment Completion</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#392568] mt-1">
            {studentAnalytics.assignmentCompletionPct}%
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Attendance Rate</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#392568] mt-1">
            {studentAnalytics.attendancePct}%
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6">
          <h3 className="text-base font-bold text-[#1E1433]">14-Day Study Productivity Trend</h3>
          <p className="text-xs text-[#5E5278] mb-2">Completed routine study hours per day</p>
          <StudyBarChart
            data={studentAnalytics.dailyTrend.slice(-7).map((d) => ({
              label: d.label,
              value: d.studyHours,
            }))}
            unit="h"
          />
        </section>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#1E1433]">Subject-Wise Performance</h3>
          {studentAnalytics.subjectPerformance.length === 0 ? (
            <p className="text-sm text-[#5E5278] py-8 text-center">
              Graded assignments will populate subject performance trends here.
            </p>
          ) : (
            <HorizontalProgressList
              items={studentAnalytics.subjectPerformance.map((s) => ({
                label: s.subject,
                percentage: s.percentage,
              }))}
            />
          )}
        </section>
      </div>
    </div>
  );
}
