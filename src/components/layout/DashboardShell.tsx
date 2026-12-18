import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Flame,
  GraduationCap,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { getLocalDateString } from '../../lib/taskUtils.ts';
import type { ActivePage, DailyStreakSummary, NotificationItem } from '../../types/routinex.ts';
import { RoutineXLogo } from '../ui/Primitives.tsx';

interface NavItem {
  id: ActivePage;
  label: string;
  icon: React.ReactNode;
}

const STUDENT_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'tasks', label: 'Tasks & Streaks', icon: <CheckSquare className="w-4 h-4" /> },
  { id: 'routines', label: 'Personal Routines', icon: <ListTodo className="w-4 h-4" /> },
  { id: 'timetable', label: 'Timetable', icon: <CalendarCheck className="w-4 h-4" /> },
  { id: 'calendar', label: 'Unified Calendar', icon: <Calendar className="w-4 h-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <FileText className="w-4 h-4" /> },
  { id: 'attendance', label: 'Attendance', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'analytics', label: 'Progress Analytics', icon: <BarChart3 className="w-4 h-4" /> },
];

const TEACHER_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'tasks', label: 'Tasks & Streaks', icon: <CheckSquare className="w-4 h-4" /> },
  { id: 'classes', label: 'My Classes', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'subjects', label: 'My Subjects', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'timetable', label: 'My Timetable', icon: <CalendarCheck className="w-4 h-4" /> },
  { id: 'calendar', label: 'Academic Calendar', icon: <Calendar className="w-4 h-4" /> },
  { id: 'assignments', label: 'Assignments', icon: <FileText className="w-4 h-4" /> },
  { id: 'attendance', label: 'Attendance', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'analytics', label: 'Class Analytics', icon: <BarChart3 className="w-4 h-4" /> },
];

const ADMIN_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Admin Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'tasks', label: 'Tasks & Streaks', icon: <CheckSquare className="w-4 h-4" /> },
  { id: 'teacher-approvals', label: 'Teacher Approvals', icon: <ShieldCheck className="w-4 h-4" /> },
  { id: 'users', label: 'Users Directory', icon: <Users className="w-4 h-4" /> },
  { id: 'departments', label: 'Departments & Classes', icon: <Building2 className="w-4 h-4" /> },
  { id: 'subjects', label: 'Subjects', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'timetable', label: 'Timetable Manager', icon: <CalendarCheck className="w-4 h-4" /> },
  { id: 'calendar', label: 'Academic Calendar', icon: <Calendar className="w-4 h-4" /> },
  { id: 'attendance', label: 'Attendance Reports', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'activity-logs', label: 'Activity Logs', icon: <Activity className="w-4 h-4" /> },
  { id: 'config', label: 'Institution Settings', icon: <Settings className="w-4 h-4" /> },
];

export function DashboardShell({
  activePage,
  onNavigate,
  children,
}: {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  children: React.ReactNode;
}) {
  const { user, institutionConfig, apiFetch, refreshProfile, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(Boolean(user?.sidebarCollapsed));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [streak, setStreak] = useState<DailyStreakSummary | null>(null);

  const navItems =
    user?.role === 'ADMINISTRATOR'
      ? ADMIN_NAV
      : user?.role === 'TEACHER'
        ? TEACHER_NAV
        : STUDENT_NAV;

  const activeNav = navItems.find((n) => n.id === activePage) ?? {
    id: activePage,
    label: activePage === 'profile' ? 'Profile Settings' : 'Dashboard',
    icon: <User className="w-4 h-4" />,
  };

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications');
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch {
      // Ignore transient errors
    }
  }, [apiFetch]);

  const loadStreak = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/tasks/streak?date=${encodeURIComponent(getLocalDateString())}`);
      if (res.ok) {
        const data = await res.json();
        setStreak(data.streak ?? null);
      }
    } catch {
      // Ignore transient errors
    }
  }, [apiFetch]);

  useEffect(() => {
    loadNotifications();
    loadStreak();
    const timer = setInterval(loadNotifications, 30000);
    const onStreakUpdate = () => loadStreak();
    window.addEventListener('routinex:streak-updated', onStreakUpdate);
    return () => {
      clearInterval(timer);
      window.removeEventListener('routinex:streak-updated', onStreakUpdate);
    };
  }, [loadNotifications, loadStreak]);

  const toggleSidebar = async () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ sidebarCollapsed: next }),
      });
      refreshProfile();
    } catch {
      // Ignore preference save errors
    }
  };

  const markNotifRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    loadNotifications();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    loadNotifications();
  };

  const roleLabel =
    user?.role === 'ADMINISTRATOR'
      ? 'Administrator'
      : user?.role === 'TEACHER'
        ? 'Teacher'
        : 'Student';

  const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
    <div className="flex flex-col h-full bg-[#392568] text-white">
      <div className="flex items-center justify-between px-4 py-5 border-b border-white/10">
        <RoutineXLogo collapsed={!isMobile && collapsed} dark />
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg text-[#B9A4E8] hover:bg-white/10"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-[#B9A4E8] hover:bg-white/10 transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                if (isMobile) setMobileOpen(false);
              }}
              title={!isMobile && collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#7352B5] text-white'
                  : 'text-[#B9A4E8] hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="shrink-0">{item.icon}</span>
              {(isMobile || !collapsed) && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1">
        <button
          type="button"
          onClick={() => {
            onNavigate('profile');
            if (isMobile) setMobileOpen(false);
          }}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
            activePage === 'profile'
              ? 'bg-[#7352B5] text-white'
              : 'text-[#B9A4E8] hover:bg-white/10 hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          {(isMobile || !collapsed) && <span>Profile Settings</span>}
        </button>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-[#B9A4E8] hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {(isMobile || !collapsed) && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F3EFFB] flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1E1433]/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            <SidebarContent isMobile />
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-[#B9A4E8]/40 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-[#392568] hover:bg-[#F3EFFB]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#5E5278]">
                <span className="truncate">
                  {institutionConfig?.institutionName ?? 'RoutineX'}
                </span>
                <span aria-hidden="true">/</span>
                <span className="truncate">{roleLabel}</span>
                <span aria-hidden="true">/</span>
                <span className="text-[#7352B5] font-medium truncate">{activeNav.label}</span>
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-[#1E1433] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Daily Streak Indicator */}
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              title={
                streak?.completedToday
                  ? `${streak.currentStreak}-day streak active today`
                  : 'Open Tasks & Daily Streak'
              }
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                streak?.completedToday
                  ? 'border-[#7352B5] bg-[#F3EFFB] text-[#392568]'
                  : 'border-[#B9A4E8]/50 bg-white hover:bg-[#F3EFFB] text-[#5E5278]'
              }`}
            >
              <Flame
                className={`w-4 h-4 ${
                  (streak?.currentStreak ?? 0) > 0 ? 'text-[#7352B5]' : 'text-[#5E5278]'
                }`}
              />
              <span className="font-mono tabular-nums">{streak?.currentStreak ?? 0}d</span>
              <span className="hidden sm:inline">streak</span>
            </button>

            {/* Notification Centre */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-2.5 rounded-lg border border-[#B9A4E8]/50 bg-white hover:bg-[#F3EFFB] text-[#392568] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#7352B5] text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#B9A4E8]/60 rounded-xl shadow-lg z-40 overflow-hidden animate-fade-in">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#F3EFFB]">
                    <span className="text-sm font-bold text-[#1E1433]">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#7352B5] hover:text-[#392568]"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#F3EFFB]">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-[#5E5278]">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => markNotifRead(n.id)}
                          className={`w-full text-left px-4 py-3 hover:bg-[#F3EFFB]/70 transition-colors ${
                            !n.isRead ? 'bg-[#F3EFFB]/50' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#1E1433] truncate">
                              {n.title}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-[#5E5278] shrink-0">
                              {new Date(n.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs text-[#5E5278] mt-1 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-[#B9A4E8]/50 bg-white hover:bg-[#F3EFFB] transition-colors"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-lg object-cover"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-[#7352B5] text-white text-xs font-bold flex items-center justify-center">
                    {user?.fullName?.slice(0, 1).toUpperCase() ?? 'R'}
                  </div>
                )}
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold text-[#1E1433] leading-tight max-w-[130px] truncate">
                    {user?.fullName}
                  </p>
                  <p className="text-[11px] text-[#5E5278] leading-tight">{roleLabel}</p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#5E5278]" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white border border-[#B9A4E8]/60 rounded-xl shadow-lg z-40 py-1.5 animate-fade-in">
                  <div className="px-4 py-2 border-b border-[#F3EFFB]">
                    <p className="text-xs font-semibold text-[#1E1433] truncate">
                      {user?.fullName}
                    </p>
                    <p className="text-[11px] text-[#5E5278] truncate">{user?.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('profile');
                    }}
                    className="w-full text-left px-4 py-2 text-xs font-medium text-[#1E1433] hover:bg-[#F3EFFB] flex items-center gap-2"
                  >
                    <User className="w-3.5 h-3.5 text-[#7352B5]" />
                    Profile Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                    }}
                    className="w-full text-left px-4 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
