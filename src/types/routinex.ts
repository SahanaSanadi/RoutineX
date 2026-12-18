export type UserRole = 'STUDENT' | 'TEACHER' | 'ADMINISTRATOR';
export type AccountStatus = 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED';
export type TeacherApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface NotificationPrefs {
  emailAlerts: boolean;
  routineReminders: boolean;
  assignmentDeadlines: boolean;
  announcements: boolean;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  avatarUrl: string | null;
  studentIdUsn: string | null;
  departmentId: number | null;
  semester: number | null;
  classId: number | null;
  subjectSpecialization: string | null;
  employeeId: string | null;
  contactInfo: string | null;
  teacherApprovalStatus: TeacherApprovalStatus | null;
  reviewedByAdminId: number | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  sidebarCollapsed: boolean;
  notificationPrefs: NotificationPrefs;
  createdAt: string;
}

export interface Department {
  id: number;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  studentCount?: number;
  teacherCount?: number;
  subjectCount?: number;
}

export interface AcademicClass {
  id: number;
  name: string;
  code: string;
  departmentId: number;
  departmentName?: string | null;
  semester: number;
  academicYear: string;
}

export interface InstitutionConfig {
  id: number;
  institutionName: string;
  currentAcademicYear: string;
  currentAcademicWeek: number;
  requireEmailVerification: boolean;
  workingDays: number[];
}

export interface SubjectItem {
  id: number;
  name: string;
  code: string;
  departmentId: number;
  departmentName?: string | null;
  semester: number;
  subjectType: 'Theory' | 'Practical' | 'Laboratory' | 'Elective' | 'Other';
  credits: number;
  teacherId: number | null;
  teacherName?: string | null;
  classId: number | null;
  className?: string | null;
  isArchived: boolean;
}

export interface TimetableEntry {
  id: number;
  title: string;
  entryType: 'CLASS' | 'LAB' | 'EXAM' | 'HOLIDAY' | 'SPECIAL';
  subjectId?: number | null;
  subjectName?: string | null;
  subjectCode?: string | null;
  teacherId?: number | null;
  teacherName?: string | null;
  classId?: number | null;
  className?: string | null;
  classroom: string;
  dayOfWeek: number;
  specificDate: string | null;
  startTime: string;
  endTime: string;
  academicWeek?: number;
  notes?: string | null;
}

export interface RoutineItem {
  id: number;
  studentId: number;
  title: string;
  description: string | null;
  category:
    | 'Study'
    | 'Revision'
    | 'Reading'
    | 'Exercise'
    | 'Personal'
    | 'Assignment'
    | 'Examination preparation'
    | 'Other';
  startDate: string;
  startTime: string;
  endTime: string;
  repeatFrequency: 'NONE' | 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'CUSTOM' | 'MONTHLY';
  repeatWeekdays: number[];
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  reminderMinutes: number;
  colorIndicator: string;
  isActive: boolean;
  todayStatus?: 'PENDING' | 'COMPLETED' | 'SKIPPED';
}

export interface RoutineLog {
  id: number;
  routineId: number;
  studentId: number;
  occurrenceDate: string;
  status: 'COMPLETED' | 'SKIPPED';
  studyMinutes: number;
  completedAt: string;
}

export interface PersonalEvent {
  id: number;
  userId: number;
  title: string;
  description: string | null;
  eventDate: string;
  startTime: string;
  endTime: string;
  category: string;
  colorIndicator: string;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  description: string;
  category: string;
  targetAudience: string;
  targetDepartmentId: number | null;
  targetSemester: number | null;
  targetClassId: number | null;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  publishDate: string;
  expiryDate: string | null;
  isPublished: boolean;
  attachmentName: string | null;
  attachmentUrl: string | null;
  authorId: number;
  authorName?: string | null;
  authorRole?: string | null;
  isRead?: boolean;
}

export interface NotificationItem {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export type TaskCategory =
  | 'CLASS'
  | 'LAB'
  | 'ROUTINE'
  | 'ASSIGNMENT'
  | 'EXAM'
  | 'HOLIDAY'
  | 'ANNOUNCEMENT'
  | 'OTHER';

export type TaskCadence = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface TaskItem {
  id: number;
  userId: number;
  title: string;
  description: string | null;
  category: TaskCategory;
  cadence: TaskCadence;
  isRecurring: boolean;
  targetDate: string;
  dueTime: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  referenceTitle: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface TaskCompletionItem {
  id: number;
  taskId: number;
  userId: number;
  periodKey: string;
  completedDate: string;
  completedAt: string;
}

export interface StreakDayEntry {
  date: string;
  label: string;
  completed: boolean;
  count: number;
}

export interface DailyStreakSummary {
  currentStreak: number;
  longestStreak: number;
  completedToday: boolean;
  todayCompletions: number;
  totalActiveDays: number;
  totalCompletions: number;
  last7Days: StreakDayEntry[];
  last14Days: StreakDayEntry[];
}

export type ActivePage =
  | 'dashboard'
  | 'tasks'
  | 'routines'
  | 'timetable'
  | 'calendar'
  | 'assignments'
  | 'attendance'
  | 'announcements'
  | 'analytics'
  | 'classes'
  | 'subjects'
  | 'teacher-approvals'
  | 'users'
  | 'departments'
  | 'activity-logs'
  | 'config'
  | 'profile';
