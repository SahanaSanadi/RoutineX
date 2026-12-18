import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, GraduationCap, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { SubjectItem } from '../types/routinex.ts';
import { EmptyState, SkeletonBlock } from '../components/ui/Primitives.tsx';

interface TeacherClassItem {
  id: number;
  name: string;
  code: string;
  departmentName: string | null;
  semester: number;
  academicYear: string;
  subjects: SubjectItem[];
  students: Array<{
    id: number;
    fullName: string;
    email: string;
    studentIdUsn: string | null;
    semester: number | null;
  }>;
}

export function TeacherClassesSubjects({ mode }: { mode: 'classes' | 'subjects' }) {
  const { apiFetch } = useAuth();
  const [classes, setClasses] = useState<TeacherClassItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedClassId, setSelectedClassId] = useState<number | 'ALL'>('ALL');

  const loadData = useCallback(async () => {
    try {
      const [clsRes, subRes] = await Promise.all([
        apiFetch('/api/teacher/classes'),
        apiFetch('/api/teacher/subjects'),
      ]);
      if (clsRes.ok) setClasses((await clsRes.json()).classes ?? []);
      if (subRes.ok) setSubjects((await subRes.json()).subjects ?? []);
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) return <SkeletonBlock className="h-64 w-full" />;

  if (mode === 'subjects') {
    if (subjects.length === 0) {
      return (
        <EmptyState
          icon={<BookOpen className="w-6 h-6" />}
          title="No Subjects Assigned"
          description="Subjects assigned to you by an administrator will appear here."
        />
      );
    }
    return (
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden animate-fade-in">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F3EFFB]/70 border-b border-[#B9A4E8]/40 text-xs font-semibold text-[#392568]">
                <th className="py-3 px-4">Subject Code</th>
                <th className="py-3 px-4">Subject Name</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Semester</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Assigned Class</th>
                <th className="py-3 px-4 text-right">Credits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3EFFB] text-sm">
              {subjects.map((sub) => (
                <tr key={sub.id} className="hover:bg-[#F3EFFB]/40">
                  <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#7352B5]">
                    {sub.code}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#1E1433]">{sub.name}</td>
                  <td className="py-3 px-4 text-xs text-[#5E5278]">{sub.departmentName ?? '—'}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-xs">Sem {sub.semester}</td>
                  <td className="py-3 px-4 text-xs text-[#5E5278]">{sub.subjectType}</td>
                  <td className="py-3 px-4 text-xs text-[#1E1433]">{sub.className ?? 'Unassigned'}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                    {sub.credits}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={<GraduationCap className="w-6 h-6" />}
        title="No Assigned Classes"
        description="Classes linked to your teaching subjects or timetable entries will appear here."
      />
    );
  }

  const visibleClasses =
    selectedClassId === 'ALL' ? classes : classes.filter((c) => c.id === selectedClassId);

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <select
          value={selectedClassId}
          onChange={(e) =>
            setSelectedClassId(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
          }
          className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs font-medium"
        >
          <option value="ALL">All Assigned Classes ({classes.length})</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5E5278] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter enrolled students..."
            className="pl-9 pr-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs w-full sm:w-64"
          />
        </div>
      </div>

      {visibleClasses.map((cls) => {
        const filteredStudents = cls.students.filter(
          (st) =>
            !search.trim() ||
            st.fullName.toLowerCase().includes(search.toLowerCase()) ||
            (st.studentIdUsn ?? '').toLowerCase().includes(search.toLowerCase()),
        );
        return (
          <section
            key={cls.id}
            className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#F3EFFB] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1E1433]">{cls.name}</h3>
                <p className="text-xs text-[#5E5278]">
                  {cls.code} · {cls.departmentName ?? 'Department'} · Semester {cls.semester} ·{' '}
                  {cls.academicYear}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#392568]">
                {filteredStudents.length} students
              </span>
            </div>

            {filteredStudents.length === 0 ? (
              <p className="p-6 text-xs text-[#5E5278] text-center">
                No enrolled students match your search.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F3EFFB]/50 border-b border-[#F3EFFB] text-xs font-semibold text-[#392568]">
                      <th className="py-2.5 px-4">Student ID / USN</th>
                      <th className="py-2.5 px-4">Full Name</th>
                      <th className="py-2.5 px-4">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3EFFB] text-sm">
                    {filteredStudents.map((st) => (
                      <tr key={st.id} className="hover:bg-[#F3EFFB]/35">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs font-semibold text-[#7352B5]">
                          {st.studentIdUsn ?? '—'}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#1E1433]">{st.fullName}</td>
                        <td className="py-2.5 px-4 text-xs text-[#5E5278]">{st.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
