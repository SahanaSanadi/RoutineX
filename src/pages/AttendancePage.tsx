import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { AcademicClass, Department, SubjectItem } from '../types/routinex.ts';
import { EmptyState, HorizontalProgressList, SkeletonBlock } from '../components/ui/Primitives.tsx';

export function AttendancePage() {
  const { user, apiFetch } = useAuth();
  const { showToast } = useToast();
  const role = user?.role ?? 'STUDENT';

  const [loading, setLoading] = useState(true);

  // Student view state
  const [studentSummary, setStudentSummary] = useState({
    total: 0,
    present: 0,
    late: 0,
    absent: 0,
    percentage: 100,
  });
  const [subjectWise, setSubjectWise] = useState<
    Array<{ subjectId: number; subjectName: string; total: number; present: number; late: number; absent: number; percentage: number }>
  >([]);
  const [monthlySummary, setMonthlySummary] = useState<
    Array<{ month: string; total: number; present: number; late: number; absent: number; percentage: number }>
  >([]);
  const [studentRecords, setStudentRecords] = useState<
    Array<{ id: number; sessionDate: string; status: string; subjectName: string | null; remarks: string | null }>
  >([]);

  // Teacher view state
  const [teacherClasses, setTeacherClasses] = useState<Array<{ id: number; name: string }>>([]);
  const [teacherSubjects, setTeacherSubjects] = useState<SubjectItem[]>([]);
  const [selClassId, setSelClassId] = useState('');
  const [selSubjectId, setSelSubjectId] = useState('');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [roster, setRoster] = useState<
    Array<{ id: number; fullName: string; studentIdUsn: string | null; status: 'PRESENT' | 'ABSENT' | 'LATE'; remarks: string }>
  >([]);
  const [savingRoster, setSavingRoster] = useState(false);

  // Admin view state
  const [adminDepts, setAdminDepts] = useState<Department[]>([]);
  const [adminClasses, setAdminClasses] = useState<AcademicClass[]>([]);
  const [filterDeptId, setFilterDeptId] = useState('');
  const [filterSemester, setFilterSemester] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [adminReport, setAdminReport] = useState<{
    summary: { total: number; present: number; late: number; absent: number; percentage: number };
    records: Array<{
      id: number;
      sessionDate: string;
      status: string;
      studentName: string | null;
      studentIdUsn: string | null;
      className: string | null;
      subjectName: string | null;
    }>;
  }>({
    summary: { total: 0, present: 0, late: 0, absent: 0, percentage: 100 },
    records: [],
  });

  const loadStudentAttendance = useCallback(async () => {
    try {
      const res = await apiFetch('/api/student/attendance');
      if (res.ok) {
        const data = await res.json();
        setStudentSummary(data.summary);
        setSubjectWise(data.subjectWise ?? []);
        setMonthlySummary(data.monthlySummary ?? []);
        setStudentRecords(data.records ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const loadTeacherMeta = useCallback(async () => {
    try {
      const [cRes, sRes] = await Promise.all([
        apiFetch('/api/teacher/classes'),
        apiFetch('/api/teacher/subjects'),
      ]);
      if (cRes.ok) {
        const cls = (await cRes.json()).classes ?? [];
        setTeacherClasses(cls);
        if (cls[0]) setSelClassId(String(cls[0].id));
      }
      if (sRes.ok) {
        const subs = (await sRes.json()).subjects ?? [];
        setTeacherSubjects(subs);
        if (subs[0]) setSelSubjectId(String(subs[0].id));
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  const loadAdminReport = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filterDeptId) params.set('departmentId', filterDeptId);
      if (filterSemester) params.set('semester', filterSemester);
      if (filterClassId) params.set('classId', filterClassId);
      const [repRes, dRes, cRes] = await Promise.all([
        apiFetch(`/api/admin/attendance-report?${params.toString()}`),
        apiFetch('/api/admin/departments'),
        apiFetch('/api/admin/classes'),
      ]);
      if (repRes.ok) setAdminReport(await repRes.json());
      if (dRes.ok) setAdminDepts((await dRes.json()).departments ?? []);
      if (cRes.ok) setAdminClasses((await cRes.json()).classes ?? []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, filterDeptId, filterSemester, filterClassId]);

  useEffect(() => {
    if (role === 'STUDENT') loadStudentAttendance();
    else if (role === 'TEACHER') loadTeacherMeta();
    else loadAdminReport();
  }, [role, loadStudentAttendance, loadTeacherMeta, loadAdminReport]);

  const loadTeacherRoster = async () => {
    if (!selClassId || !selSubjectId || !sessionDate) return;
    const res = await apiFetch(
      `/api/teacher/attendance?classId=${selClassId}&subjectId=${selSubjectId}&sessionDate=${sessionDate}`,
    );
    const data = await res.json();
    if (!res.ok) {
      showToast('Unable to load students', data.error || 'Verify class and subject.', 'error');
      return;
    }
    setRoster(data.students ?? []);
  };

  const saveAttendance = async () => {
    if (roster.length === 0) return;
    setSavingRoster(true);
    try {
      const res = await apiFetch('/api/teacher/attendance', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(selClassId),
          subjectId: Number(selSubjectId),
          sessionDate,
          entries: roster.map((r) => ({
            studentId: r.id,
            status: r.status,
            remarks: r.remarks || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('Save failed', data.error || 'Could not save attendance.', 'error');
        return;
      }
      showToast('Attendance saved', `Updated ${data.count} student records.`, 'success');
    } finally {
      setSavingRoster(false);
    }
  };

  if (loading) return <SkeletonBlock className="h-72 w-full" />;

  if (role === 'STUDENT') {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
            <p className="text-xs text-[#5E5278]">Overall Attendance</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#392568] mt-1">
              {studentSummary.percentage}%
            </p>
          </div>
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
            <p className="text-xs text-[#5E5278]">Present</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {studentSummary.present}
            </p>
          </div>
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
            <p className="text-xs text-[#5E5278]">Late</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {studentSummary.late}
            </p>
          </div>
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
            <p className="text-xs text-[#5E5278]">Absences</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1">
              {studentSummary.absent}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#1E1433]">Subject-Wise Attendance</h3>
            {subjectWise.length === 0 ? (
              <p className="text-sm text-[#5E5278]">No subject attendance recorded yet.</p>
            ) : (
              <HorizontalProgressList
                items={subjectWise.map((s) => ({
                  label: s.subjectName,
                  percentage: s.percentage,
                  subtext: `${s.present + s.late}/${s.total}`,
                }))}
              />
            )}
          </section>

          <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#1E1433]">Monthly Summaries</h3>
            {monthlySummary.length === 0 ? (
              <p className="text-sm text-[#5E5278]">No monthly summaries available yet.</p>
            ) : (
              <HorizontalProgressList
                items={monthlySummary.map((m) => ({
                  label: m.month,
                  percentage: m.percentage,
                  subtext: `${m.present + m.late}/${m.total} sessions`,
                }))}
              />
            )}
          </section>
        </div>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#F3EFFB]">
            <h3 className="text-base font-bold text-[#1E1433]">Attendance History</h3>
          </div>
          {studentRecords.length === 0 ? (
            <p className="p-6 text-sm text-[#5E5278] text-center">
              Attendance logs recorded by your teachers will appear here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F3EFFB]/60 border-b border-[#F3EFFB] text-xs font-semibold text-[#392568]">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3EFFB] text-sm">
                  {studentRecords.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                        {r.sessionDate}
                      </td>
                      <td className="py-2.5 px-4 font-medium">{r.subjectName ?? 'Subject'}</td>
                      <td className="py-2.5 px-4 text-xs font-semibold">{r.status}</td>
                      <td className="py-2.5 px-4 text-xs text-[#5E5278]">{r.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  }

  if (role === 'TEACHER') {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Class</label>
            <select
              value={selClassId}
              onChange={(e) => setSelClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              {teacherClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Subject</label>
            <select
              value={selSubjectId}
              onChange={(e) => setSelSubjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              {teacherSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Session Date</label>
            <input
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs font-mono tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={loadTeacherRoster}
            className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors"
          >
            Load Enrolled Students
          </button>
        </div>

        {roster.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="w-6 h-6" />}
            title="Select Session to Mark Attendance"
            description="Choose an assigned class, subject, and date above, then load the enrolled student list."
          />
        ) : (
          <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#F3EFFB] flex items-center justify-between">
              <span className="text-sm font-bold text-[#1E1433]">
                Student Attendance Sheet · {sessionDate}
              </span>
              <button
                type="button"
                disabled={savingRoster}
                onClick={saveAttendance}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                {savingRoster ? 'Saving...' : 'Save Attendance'}
              </button>
            </div>
            <div className="divide-y divide-[#F3EFFB]">
              {roster.map((st, idx) => (
                <div
                  key={st.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1E1433]">{st.fullName}</p>
                    <p className="text-xs font-mono text-[#5E5278]">{st.studentIdUsn ?? '—'}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(['PRESENT', 'ABSENT', 'LATE'] as const).map((statusOpt) => (
                      <button
                        key={statusOpt}
                        type="button"
                        onClick={() =>
                          setRoster((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, status: statusOpt } : row)),
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          st.status === statusOpt
                            ? statusOpt === 'PRESENT'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : statusOpt === 'LATE'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-[#5E5278] border-[#B9A4E8]/60'
                        }`}
                      >
                        {statusOpt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Administrator Institutional Attendance Report
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select
          value={filterDeptId}
          onChange={(e) => setFilterDeptId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
        >
          <option value="">All Departments</option>
          {adminDepts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={filterSemester}
          onChange={(e) => setFilterSemester(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
        >
          <option value="">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
            <option key={s} value={s}>
              Semester {s}
            </option>
          ))}
        </select>
        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
        >
          <option value="">All Classes</option>
          {adminClasses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Institutional Rate</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#392568] mt-1">
            {adminReport.summary.percentage}%
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Total Records</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">
            {adminReport.summary.total}
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Present / Late</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {adminReport.summary.present + adminReport.summary.late}
          </p>
        </div>
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5">
          <p className="text-xs text-[#5E5278]">Absent</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-1">
            {adminReport.summary.absent}
          </p>
        </div>
      </div>

      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F3EFFB]/60 border-b border-[#F3EFFB] text-xs font-semibold text-[#392568]">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Student</th>
                <th className="py-2.5 px-4">Class</th>
                <th className="py-2.5 px-4">Subject</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3EFFB] text-sm">
              {adminReport.records.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-[#5E5278]">
                    No attendance records match the selected filters.
                  </td>
                </tr>
              ) : (
                adminReport.records.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs">{r.sessionDate}</td>
                    <td className="py-2.5 px-4 font-medium">
                      {r.studentName ?? 'Student'} ·{' '}
                      <span className="font-mono text-xs text-[#5E5278]">
                        {r.studentIdUsn ?? ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#5E5278]">{r.className ?? '—'}</td>
                    <td className="py-2.5 px-4 text-xs">{r.subjectName ?? '—'}</td>
                    <td className="py-2.5 px-4 text-xs font-semibold">{r.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
