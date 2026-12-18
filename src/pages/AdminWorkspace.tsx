import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Building2,
  Check,
  Clock,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { getLocalDateString } from '../lib/taskUtils.ts';
import type {
  AcademicClass,
  ActivePage,
  DailyStreakSummary,
  Department,
  InstitutionConfig,
  SubjectItem,
} from '../types/routinex.ts';
import { DailyStreakCard } from '../components/tasks/DailyStreakCard.tsx';
import { DashboardSkeleton, EmptyState, Modal } from '../components/ui/Primitives.tsx';

interface AdminTeacher {
  id: number;
  fullName: string;
  email: string;
  departmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  subjectSpecialization: string | null;
  employeeId: string | null;
  contactInfo: string | null;
  teacherApprovalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  accountStatus: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

interface AdminUserRow {
  id: number;
  fullName: string;
  email: string;
  role: string;
  accountStatus: string;
  teacherApprovalStatus: string | null;
  studentIdUsn: string | null;
  departmentName: string | null;
  semester: number | null;
  classId: number | null;
  className: string | null;
}

export function AdminWorkspace({
  page,
  onNavigate,
}: {
  page: ActivePage;
  onNavigate: (p: ActivePage) => void;
}) {
  const { apiFetch, refreshBootstrap } = useAuth();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);

  const [dashboardStats, setDashboardStats] = useState<{
    stats: {
      totalStudents: number;
      approvedTeachers: number;
      pendingTeachers: number;
      rejectedTeachers: number;
      totalDepartments: number;
      totalSubjects: number;
      totalClasses: number;
      totalActiveUsers: number;
      institutionalAttendancePct: number;
    };
    streak?: DailyStreakSummary;
    recentActivity: Array<{
      id: number;
      action: string;
      entityType: string;
      details: string | null;
      createdAt: string;
      actorName: string | null;
    }>;
  } | null>(null);

  const [teachers, setTeachers] = useState<AdminTeacher[]>([]);
  const [teacherTab, setTeacherTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherDeptFilter, setTeacherDeptFilter] = useState('ALL');
  const [rejectModalTeacher, setRejectModalTeacher] = useState<AdminTeacher | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('ALL');

  const [departments, setDepartments] = useState<Department[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<
    Array<{
      id: number;
      action: string;
      entityType: string;
      details: string | null;
      createdAt: string;
      actorName: string | null;
      actorEmail: string | null;
    }>
  >([]);
  const [config, setConfig] = useState<InstitutionConfig | null>(null);

  // Forms
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [clsName, setClsName] = useState('');
  const [clsCode, setClsCode] = useState('');
  const [clsDeptId, setClsDeptId] = useState('');
  const [clsSem, setClsSem] = useState('4');

  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subDeptId, setSubDeptId] = useState('');
  const [subSem, setSubSem] = useState('4');
  const [subType, setSubType] = useState<SubjectItem['subjectType']>('Theory');
  const [subCredits, setSubCredits] = useState('4');
  const [subTeacherId, setSubTeacherId] = useState('');
  const [subClassId, setSubClassId] = useState('');

  const loadSection = useCallback(async () => {
    try {
      if (page === 'dashboard') {
        const res = await apiFetch(`/api/admin/dashboard?date=${encodeURIComponent(getLocalDateString())}`);
        if (res.ok) setDashboardStats(await res.json());
      } else if (page === 'teacher-approvals') {
        const [tRes, dRes] = await Promise.all([
          apiFetch('/api/admin/teachers'),
          apiFetch('/api/admin/departments'),
        ]);
        if (tRes.ok) setTeachers((await tRes.json()).teachers ?? []);
        if (dRes.ok) setDepartments((await dRes.json()).departments ?? []);
      } else if (page === 'users') {
        const [uRes, cRes] = await Promise.all([
          apiFetch('/api/admin/users'),
          apiFetch('/api/admin/classes'),
        ]);
        if (uRes.ok) setUsersList((await uRes.json()).users ?? []);
        if (cRes.ok) setClasses((await cRes.json()).classes ?? []);
      } else if (page === 'departments') {
        const [dRes, cRes] = await Promise.all([
          apiFetch('/api/admin/departments'),
          apiFetch('/api/admin/classes'),
        ]);
        if (dRes.ok) {
          const depts = (await dRes.json()).departments ?? [];
          setDepartments(depts);
          if (depts[0] && !clsDeptId) setClsDeptId(String(depts[0].id));
        }
        if (cRes.ok) setClasses((await cRes.json()).classes ?? []);
      } else if (page === 'subjects') {
        const [sRes, dRes, tRes, cRes] = await Promise.all([
          apiFetch('/api/admin/subjects'),
          apiFetch('/api/admin/departments'),
          apiFetch('/api/admin/teachers'),
          apiFetch('/api/admin/classes'),
        ]);
        if (sRes.ok) setSubjects((await sRes.json()).subjects ?? []);
        if (dRes.ok) {
          const depts = (await dRes.json()).departments ?? [];
          setDepartments(depts);
          if (depts[0] && !subDeptId) setSubDeptId(String(depts[0].id));
        }
        if (tRes.ok) setTeachers((await tRes.json()).teachers ?? []);
        if (cRes.ok) setClasses((await cRes.json()).classes ?? []);
      } else if (page === 'activity-logs') {
        const res = await apiFetch('/api/admin/activity-logs');
        if (res.ok) setActivityLogs((await res.json()).logs ?? []);
      } else if (page === 'config') {
        const res = await apiFetch('/api/admin/config');
        if (res.ok) setConfig((await res.json()).config ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, page, clsDeptId, subDeptId]);

  useEffect(() => {
    setLoading(true);
    loadSection();
  }, [loadSection]);

  const approveTeacher = async (teacherId: number) => {
    const res = await apiFetch(`/api/admin/teachers/${teacherId}/approve`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      showToast('Approval failed', data.error || 'Could not approve teacher.', 'error');
      return;
    }
    showToast('Teacher approved', 'Account activated and notification sent.', 'success');
    loadSection();
  };

  const confirmRejectTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalTeacher) return;
    const res = await apiFetch(`/api/admin/teachers/${rejectModalTeacher.id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: rejectReason }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Rejection failed', data.error || 'Provide a clear reason.', 'error');
      return;
    }
    setRejectModalTeacher(null);
    setRejectReason('');
    showToast('Application rejected', 'Rejection reason recorded.', 'info');
    loadSection();
  };

  const updateUserStatus = async (userId: number, accountStatus: string) => {
    const res = await apiFetch(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Update failed', data.error, 'error');
      return;
    }
    showToast('Account status updated', undefined, 'success');
    loadSection();
  };

  const assignStudentClass = async (userId: number, classId: string) => {
    const res = await apiFetch(`/api/admin/users/${userId}/class`, {
      method: 'PATCH',
      body: JSON.stringify({ classId: classId ? Number(classId) : null }),
    });
    if (res.ok) {
      showToast('Class assignment updated', undefined, 'success');
      loadSection();
    }
  };

  const createDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/departments', {
      method: 'POST',
      body: JSON.stringify({ name: deptName, code: deptCode, description: deptDesc || null }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Failed', data.error, 'error');
      return;
    }
    setDeptName('');
    setDeptCode('');
    setDeptDesc('');
    showToast('Department created', undefined, 'success');
    refreshBootstrap();
    loadSection();
  };

  const toggleDepartmentActive = async (dept: Department) => {
    const res = await apiFetch(`/api/admin/departments/${dept.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !dept.isActive }),
    });
    if (res.ok) {
      showToast('Department updated', undefined, 'success');
      loadSection();
    }
  };

  const createClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/classes', {
      method: 'POST',
      body: JSON.stringify({
        name: clsName,
        code: clsCode,
        departmentId: Number(clsDeptId),
        semester: Number(clsSem),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Failed', data.error, 'error');
      return;
    }
    setClsName('');
    setClsCode('');
    showToast('Class cohort created', undefined, 'success');
    refreshBootstrap();
    loadSection();
  };

  const createSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/api/admin/subjects', {
      method: 'POST',
      body: JSON.stringify({
        name: subName,
        code: subCode,
        departmentId: Number(subDeptId),
        semester: Number(subSem),
        subjectType: subType,
        credits: Number(subCredits),
        teacherId: subTeacherId ? Number(subTeacherId) : null,
        classId: subClassId ? Number(subClassId) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Failed', data.error, 'error');
      return;
    }
    setSubName('');
    setSubCode('');
    showToast('Subject created', undefined, 'success');
    loadSection();
  };

  const deleteOrArchiveSubject = async (id: number) => {
    const res = await apiFetch(`/api/admin/subjects/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      showToast(data.archived ? 'Subject archived' : 'Subject removed', data.message, 'info');
      loadSection();
    }
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    const res = await apiFetch('/api/admin/config', {
      method: 'PATCH',
      body: JSON.stringify({
        institutionName: config.institutionName,
        currentAcademicYear: config.currentAcademicYear,
        currentAcademicWeek: config.currentAcademicWeek,
        requireEmailVerification: config.requireEmailVerification,
      }),
    });
    if (res.ok) {
      showToast('Configuration updated', undefined, 'success');
      refreshBootstrap();
    }
  };

  if (loading) return <DashboardSkeleton />;

  if (page === 'dashboard' && dashboardStats) {
    const s = dashboardStats.stats;
    return (
      <div className="space-y-6 animate-fade-in">
        {s.pendingTeachers > 0 && (
          <div className="bg-white border border-[#7352B5] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#F3EFFB] text-[#7352B5] flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#1E1433]">
                  {s.pendingTeachers} Pending Teacher Approval{s.pendingTeachers > 1 ? 's' : ''}
                </h2>
                <p className="text-xs text-[#5E5278]">
                  Review faculty credentials and approve or reject dashboard access.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('teacher-approvals')}
              className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Review Requests
            </button>
          </div>
        )}

        {dashboardStats.streak && (
          <DailyStreakCard
            streak={dashboardStats.streak}
            compact
            onOpenPlanner={() => onNavigate('tasks')}
          />
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Registered Students', val: s.totalStudents },
            { label: 'Approved Teachers', val: s.approvedTeachers },
            { label: 'Pending Approvals', val: s.pendingTeachers },
            { label: 'Rejected Applications', val: s.rejectedTeachers },
            { label: 'Departments', val: s.totalDepartments },
            { label: 'Active Subjects', val: s.totalSubjects },
            { label: 'Total Active Users', val: s.totalActiveUsers },
            { label: 'Institutional Attendance', val: `${s.institutionalAttendancePct}%` },
          ].map((card) => (
            <div
              key={card.label}
              className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5"
            >
              <p className="text-xs text-[#5E5278]">{card.label}</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#1E1433] mt-1.5">
                {card.val}
              </p>
            </div>
          ))}
        </section>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#F3EFFB] flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1E1433]">Recent Audit &amp; Activity Logs</h3>
            <button
              type="button"
              onClick={() => onNavigate('activity-logs')}
              className="text-xs font-semibold text-[#7352B5]"
            >
              Full Audit Trail
            </button>
          </div>
          {dashboardStats.recentActivity.length === 0 ? (
            <p className="p-6 text-xs text-[#5E5278] text-center">No logged activity yet.</p>
          ) : (
            <div className="divide-y divide-[#F3EFFB]">
              {dashboardStats.recentActivity.map((log) => (
                <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1E1433] truncate">
                      {log.details || log.action}
                    </p>
                    <p className="text-xs text-[#5E5278]">
                      {log.action} · {log.actorName ?? 'System'}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#5E5278] shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (page === 'teacher-approvals') {
    const filteredTeachers = teachers.filter((t) => {
      if (teacherTab !== 'ALL' && t.teacherApprovalStatus !== teacherTab) return false;
      if (teacherDeptFilter !== 'ALL' && String(t.departmentId) !== teacherDeptFilter) return false;
      if (
        teacherSearch.trim() &&
        !t.fullName.toLowerCase().includes(teacherSearch.toLowerCase()) &&
        !t.email.toLowerCase().includes(teacherSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    return (
      <div className="space-y-6 animate-fade-in">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFFB] rounded-lg w-fit">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTeacherTab(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  teacherTab === tab ? 'bg-white text-[#392568] shadow-sm' : 'text-[#5E5278]'
                }`}
              >
                {tab === 'ALL'
                  ? `All (${teachers.length})`
                  : `${tab.charAt(0) + tab.slice(1).toLowerCase()} (${
                      teachers.filter((t) => t.teacherApprovalStatus === tab).length
                    })`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5E5278] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Search teachers..."
                className="pl-9 pr-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs w-52"
              />
            </div>
            <select
              value={teacherDeptFilter}
              onChange={(e) => setTeacherDeptFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredTeachers.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="w-6 h-6" />}
            title="No Teacher Applications Found"
            description="Teacher applications matching this status and department filter will appear here."
          />
        ) : (
          <div className="space-y-3">
            {filteredTeachers.map((t) => (
              <div
                key={t.id}
                className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-[#1E1433]">{t.fullName}</h3>
                    <span className="text-xs font-semibold text-[#7352B5]">
                      · {t.teacherApprovalStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#5E5278]">
                    {t.email} · {t.departmentName ?? 'Department'} · Specialization:{' '}
                    {t.subjectSpecialization ?? '—'}
                    {t.employeeId ? ` · Employee ID: ${t.employeeId}` : ''}
                    {t.contactInfo ? ` · Contact: ${t.contactInfo}` : ''}
                  </p>
                  {t.rejectionReason && (
                    <p className="text-xs text-rose-700 mt-1">
                      Rejection reason: {t.rejectionReason}
                    </p>
                  )}
                  {t.reviewedAt && (
                    <p className="text-[11px] font-mono tabular-nums text-[#5E5278]">
                      Reviewed on {new Date(t.reviewedAt).toLocaleString()}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {t.teacherApprovalStatus !== 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => approveTeacher(t.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                  )}
                  {t.teacherApprovalStatus !== 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRejectModalTeacher(t);
                        setRejectReason('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal
          open={Boolean(rejectModalTeacher)}
          onClose={() => setRejectModalTeacher(null)}
          title={`Reject Application: ${rejectModalTeacher?.fullName ?? ''}`}
          subtitle="Provide a clear reason that will be recorded in the audit log and sent to the applicant."
        >
          <form onSubmit={confirmRejectTeacher} className="space-y-4">
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Institutional employee ID could not be verified with HR records."
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalTeacher(null)}
                className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  if (page === 'users') {
    const filteredUsers = usersList.filter((u) => {
      if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
      if (
        userSearch.trim() &&
        !u.fullName.toLowerCase().includes(userSearch.toLowerCase()) &&
        !u.email.toLowerCase().includes(userSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    return (
      <div className="space-y-5 animate-fade-in">
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#7352B5]" />
            <span className="text-sm font-bold text-[#1E1433]">
              Platform Directory ({filteredUsers.length})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name or email..."
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs w-52"
            />
            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              <option value="ALL">All Roles</option>
              <option value="STUDENT">Students</option>
              <option value="TEACHER">Teachers</option>
              <option value="ADMINISTRATOR">Administrators</option>
            </select>
          </div>
        </div>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F3EFFB]/60 border-b border-[#F3EFFB] text-xs font-semibold text-[#392568]">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Class Assignment</th>
                  <th className="py-3 px-4">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFFB] text-sm">
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#1E1433]">{u.fullName}</p>
                      <p className="text-xs text-[#5E5278]">
                        {u.email}
                        {u.studentIdUsn ? ` · ${u.studentIdUsn}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#392568]">
                      {u.role}
                      {u.teacherApprovalStatus ? ` (${u.teacherApprovalStatus})` : ''}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5E5278]">
                      {u.departmentName ?? '—'}
                      {u.semester ? ` · Sem ${u.semester}` : ''}
                    </td>
                    <td className="py-3 px-4">
                      {u.role === 'STUDENT' ? (
                        <select
                          value={u.classId ?? ''}
                          onChange={(e) => assignStudentClass(u.id, e.target.value)}
                          className="px-2 py-1 rounded border border-[#B9A4E8]/60 text-xs"
                        >
                          <option value="">Unassigned</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-[#5E5278]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {u.role !== 'ADMINISTRATOR' ? (
                        <select
                          value={u.accountStatus}
                          onChange={(e) => updateUserStatus(u.id, e.target.value)}
                          className="px-2 py-1 rounded border border-[#B9A4E8]/60 text-xs font-medium"
                        >
                          <option value="ACTIVE">ACTIVE</option>
                          <option value="RESTRICTED">RESTRICTED</option>
                          <option value="SUSPENDED">SUSPENDED</option>
                        </select>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-700">
                          {u.accountStatus}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (page === 'departments') {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={createDepartment}
            className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-base font-bold text-[#1E1433] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#7352B5]" />
              Add Department
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Department Name"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Code (e.g. ISE)"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs uppercase"
              />
            </div>
            <input
              type="text"
              placeholder="Short description (optional)"
              value={deptDesc}
              onChange={(e) => setDeptDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Department
            </button>
          </form>

          <form
            onSubmit={createClass}
            className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-base font-bold text-[#1E1433]">Add Academic Class / Section</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Class Name (e.g. CSE Sem 2 - B)"
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Code (e.g. CSE-2B)"
                value={clsCode}
                onChange={(e) => setClsCode(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs uppercase"
              />
              <select
                value={clsDeptId}
                onChange={(e) => setClsDeptId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={clsSem}
                onChange={(e) => setClsSem(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#392568] hover:bg-[#7352B5] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Class
            </button>
          </form>
        </div>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#F3EFFB]">
            <h3 className="text-base font-bold text-[#1E1433]">Departments</h3>
          </div>
          <div className="divide-y divide-[#F3EFFB]">
            {departments.map((d) => (
              <div key={d.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#1E1433]">
                    {d.name} · <span className="font-mono text-[#7352B5]">{d.code}</span>
                  </p>
                  <p className="text-xs text-[#5E5278] font-mono tabular-nums">
                    {d.studentCount ?? 0} students · {d.teacherCount ?? 0} teachers ·{' '}
                    {d.subjectCount ?? 0} subjects · {d.isActive ? 'Active' : 'Inactive'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleDepartmentActive(d)}
                  className="px-3 py-1.5 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#392568] hover:bg-[#F3EFFB]"
                >
                  {d.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#F3EFFB]">
            <h3 className="text-base font-bold text-[#1E1433]">Academic Classes ({classes.length})</h3>
          </div>
          <div className="divide-y divide-[#F3EFFB]">
            {classes.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#1E1433]">{c.name}</p>
                  <p className="text-xs text-[#5E5278]">
                    {c.code} · {c.departmentName} · Semester {c.semester} · {c.academicYear}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (page === 'subjects') {
    const approvedTeachers = teachers.filter((t) => t.teacherApprovalStatus === 'APPROVED');
    return (
      <div className="space-y-6 animate-fade-in">
        <form
          onSubmit={createSubject}
          className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 space-y-4"
        >
          <h3 className="text-base font-bold text-[#1E1433] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#7352B5]" />
            Create &amp; Assign Subject
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="text"
              required
              placeholder="Subject Name"
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Code (e.g. CS401)"
              value={subCode}
              onChange={(e) => setSubCode(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs uppercase"
            />
            <select
              value={subDeptId}
              onChange={(e) => setSubDeptId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={subSem}
              onChange={(e) => setSubSem(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  Semester {s}
                </option>
              ))}
            </select>
            <select
              value={subType}
              onChange={(e) => setSubType(e.target.value as SubjectItem['subjectType'])}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              <option value="Theory">Theory</option>
              <option value="Practical">Practical</option>
              <option value="Laboratory">Laboratory</option>
              <option value="Elective">Elective</option>
              <option value="Other">Other</option>
            </select>
            <input
              type="number"
              min={1}
              max={12}
              value={subCredits}
              onChange={(e) => setSubCredits(e.target.value)}
              placeholder="Credits"
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs font-mono tabular-nums"
            />
            <select
              value={subTeacherId}
              onChange={(e) => setSubTeacherId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              <option value="">Assign Teacher (Optional)</option>
              {approvedTeachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
            <select
              value={subClassId}
              onChange={(e) => setSubClassId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
            >
              <option value="">Assign Class (Optional)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Subject
          </button>
        </form>

        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F3EFFB]/60 border-b border-[#F3EFFB] text-xs font-semibold text-[#392568]">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Department / Sem</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Teacher</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EFFB] text-sm">
                {subjects.map((sub) => (
                  <tr key={sub.id} className={sub.isArchived ? 'opacity-50' : ''}>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#7352B5]">
                      {sub.code}
                    </td>
                    <td className="py-3 px-4 font-medium">{sub.name}</td>
                    <td className="py-3 px-4 text-xs text-[#5E5278]">
                      {sub.departmentName} · Sem {sub.semester}
                    </td>
                    <td className="py-3 px-4 text-xs">{sub.subjectType}</td>
                    <td className="py-3 px-4 text-xs">{sub.teacherName ?? 'Unassigned'}</td>
                    <td className="py-3 px-4 text-xs">{sub.className ?? 'Unassigned'}</td>
                    <td className="py-3 px-4 text-right">
                      {!sub.isArchived && (
                        <button
                          type="button"
                          onClick={() => deleteOrArchiveSubject(sub.id)}
                          className="p-1.5 text-[#5E5278] hover:text-rose-600"
                          title="Delete or archive subject"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (page === 'activity-logs') {
    return (
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl overflow-hidden animate-fade-in">
        <div className="px-5 py-4 border-b border-[#F3EFFB] flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#7352B5]" />
          <h2 className="text-base font-bold text-[#1E1433]">System Activity &amp; Audit Logs</h2>
        </div>
        <div className="divide-y divide-[#F3EFFB]">
          {activityLogs.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#5E5278]">No activity logs recorded.</p>
          ) : (
            activityLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#1E1433]">{log.details || log.action}</p>
                  <p className="text-xs text-[#5E5278]">
                    {log.action} · {log.entityType} · {log.actorName ?? 'System'}{' '}
                    {log.actorEmail ? `(${log.actorEmail})` : ''}
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#5E5278] shrink-0">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (page === 'config' && config) {
    return (
      <div className="max-w-xl bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-5 animate-fade-in">
        <div className="flex items-center gap-2">
          <Settings className="w-5 h-5 text-[#7352B5]" />
          <h2 className="text-lg font-bold text-[#1E1433]">Institutional Configuration</h2>
        </div>
        <form onSubmit={saveConfig} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">
              Institution Name
            </label>
            <input
              type="text"
              required
              value={config.institutionName}
              onChange={(e) => setConfig({ ...config, institutionName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Academic Year
              </label>
              <input
                type="text"
                required
                value={config.currentAcademicYear}
                onChange={(e) => setConfig({ ...config, currentAcademicYear: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Current Academic Week
              </label>
              <input
                type="number"
                min={1}
                max={52}
                required
                value={config.currentAcademicWeek}
                onChange={(e) =>
                  setConfig({ ...config, currentAcademicWeek: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
          <label className="flex items-center gap-2.5 text-xs text-[#1E1433] cursor-pointer">
            <input
              type="checkbox"
              checked={config.requireEmailVerification}
              onChange={(e) =>
                setConfig({ ...config, requireEmailVerification: e.target.checked })
              }
              className="rounded border-[#B9A4E8] text-[#7352B5]"
            />
            Require email verification before new student accounts become active
          </label>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
          >
            Save Configuration
          </button>
        </form>
      </div>
    );
  }

  return null;
}
