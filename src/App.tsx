import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { AuthPortal } from './components/auth/AuthPortal.tsx';
import { DashboardShell } from './components/layout/DashboardShell.tsx';
import { DashboardSkeleton } from './components/ui/Primitives.tsx';
import { StudentDashboard } from './pages/StudentDashboard.tsx';
import { RoutineManager } from './pages/RoutineManager.tsx';
import { UnifiedCalendar } from './pages/UnifiedCalendar.tsx';
import { TimetablePage } from './pages/TimetablePage.tsx';
import { TeacherDashboard } from './pages/TeacherDashboard.tsx';
import { TeacherClassesSubjects } from './pages/TeacherClassesSubjects.tsx';
import { AssignmentsPage } from './pages/AssignmentsPage.tsx';
import { AttendancePage } from './pages/AttendancePage.tsx';
import { AnnouncementsPage } from './pages/AnnouncementsPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { AdminWorkspace } from './pages/AdminWorkspace.tsx';
import { ProfileSettings } from './pages/ProfileSettings.tsx';
import { TasksPlanner } from './pages/TasksPlanner.tsx';
import type { ActivePage } from './types/routinex.ts';

function AuthenticatedRouter() {
  const { user, loading, logout } = useAuth();
  const [activePage, setActivePage] = useState<ActivePage>('dashboard');

  useEffect(() => {
    setActivePage('dashboard');
  }, [user?.id, user?.role]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3EFFB] p-8 max-w-6xl mx-auto">
        <DashboardSkeleton />
      </div>
    );
  }

  if (!user) {
    return <AuthPortal />;
  }

  // Enforce Teacher Approval Gate on client shell too (backend also blocks all teacher APIs!)
  if (user.role === 'TEACHER' && user.teacherApprovalStatus !== 'APPROVED') {
    return (
      <div className="min-h-screen bg-[#F3EFFB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#B9A4E8]/60 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#1E1433]">
            {user.teacherApprovalStatus === 'REJECTED'
              ? 'Teacher Application Not Approved'
              : 'Administrator Approval Pending'}
          </h1>
          <p className="text-sm text-[#5E5278] leading-relaxed">
            {user.teacherApprovalStatus === 'REJECTED'
              ? user.rejectionReason || 'Your teacher application was declined by an administrator.'
              : 'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.'}
          </p>
          <button
            type="button"
            onClick={logout}
            className="px-5 py-2.5 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    if (activePage === 'profile') return <ProfileSettings />;
    if (activePage === 'tasks') return <TasksPlanner />;
    if (activePage === 'announcements') return <AnnouncementsPage />;
    if (activePage === 'calendar') return <UnifiedCalendar />;
    if (activePage === 'timetable') return <TimetablePage />;
    if (activePage === 'attendance') return <AttendancePage />;

    if (user.role === 'STUDENT') {
      switch (activePage) {
        case 'routines':
          return <RoutineManager />;
        case 'assignments':
          return <AssignmentsPage />;
        case 'analytics':
          return <AnalyticsPage />;
        case 'dashboard':
        default:
          return <StudentDashboard onNavigate={setActivePage} />;
      }
    }

    if (user.role === 'TEACHER') {
      switch (activePage) {
        case 'classes':
          return <TeacherClassesSubjects mode="classes" />;
        case 'subjects':
          return <TeacherClassesSubjects mode="subjects" />;
        case 'assignments':
          return <AssignmentsPage />;
        case 'analytics':
          return <AnalyticsPage />;
        case 'dashboard':
        default:
          return <TeacherDashboard onNavigate={setActivePage} />;
      }
    }

    // ADMINISTRATOR
    switch (activePage) {
      case 'teacher-approvals':
      case 'users':
      case 'departments':
      case 'subjects':
      case 'activity-logs':
      case 'config':
      case 'dashboard':
      default:
        return <AdminWorkspace page={activePage} onNavigate={setActivePage} />;
    }
  };

  return (
    <DashboardShell activePage={activePage} onNavigate={setActivePage}>
      {renderPage()}
    </DashboardShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AuthenticatedRouter />
      </AuthProvider>
    </ToastProvider>
  );
}
