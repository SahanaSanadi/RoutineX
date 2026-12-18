import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  code: text('code').notNull().unique(),
  description: text('description'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const academicClasses = pgTable('academic_classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  semester: integer('semester').notNull(),
  academicYear: text('academic_year').notNull().default('2026-27'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('STUDENT'), // STUDENT | TEACHER | ADMINISTRATOR
  accountStatus: text('account_status').notNull().default('ACTIVE'), // ACTIVE | RESTRICTED | SUSPENDED
  emailVerified: boolean('email_verified').notNull().default(false),
  emailVerificationToken: text('email_verification_token'),
  passwordResetToken: text('password_reset_token'),
  passwordResetExpiresAt: timestamp('password_reset_expires_at'),
  avatarUrl: text('avatar_url'),
  studentIdUsn: text('student_id_usn').unique(),
  departmentId: integer('department_id').references(() => departments.id),
  semester: integer('semester'),
  classId: integer('class_id').references(() => academicClasses.id),
  subjectSpecialization: text('subject_specialization'),
  employeeId: text('employee_id'),
  contactInfo: text('contact_info'),
  teacherApprovalStatus: text('teacher_approval_status'), // PENDING | APPROVED | REJECTED
  reviewedByAdminId: integer('reviewed_by_admin_id'),
  reviewedAt: timestamp('reviewed_at'),
  rejectionReason: text('rejection_reason'),
  sidebarCollapsed: boolean('sidebar_collapsed').default(false).notNull(),
  notificationPrefs: jsonb('notification_prefs')
    .$type<{
      emailAlerts: boolean;
      routineReminders: boolean;
      assignmentDeadlines: boolean;
      announcements: boolean;
    }>()
    .default({
      emailAlerts: true,
      routineReminders: true,
      assignmentDeadlines: true,
      announcements: true,
    })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  departmentId: integer('department_id')
    .references(() => departments.id)
    .notNull(),
  semester: integer('semester').notNull(),
  subjectType: text('subject_type').notNull().default('Theory'), // Theory | Practical | Laboratory | Elective | Other
  credits: integer('credits').notNull().default(4),
  teacherId: integer('teacher_id').references(() => users.id),
  classId: integer('class_id').references(() => academicClasses.id),
  isArchived: boolean('is_archived').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const timetableEntries = pgTable('timetable_entries', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  entryType: text('entry_type').notNull().default('CLASS'), // CLASS | LAB | EXAM | HOLIDAY | SPECIAL
  subjectId: integer('subject_id').references(() => subjects.id),
  teacherId: integer('teacher_id').references(() => users.id),
  classId: integer('class_id').references(() => academicClasses.id),
  classroom: text('classroom').notNull(),
  dayOfWeek: integer('day_of_week').notNull(), // 0 (Sun) - 6 (Sat)
  specificDate: text('specific_date'), // YYYY-MM-DD optional
  startTime: text('start_time').notNull(), // HH:MM
  endTime: text('end_time').notNull(), // HH:MM
  academicWeek: integer('academic_week').default(1).notNull(),
  notes: text('notes'),
  createdById: integer('created_by_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const routines = pgTable('routines', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  category: text('category').notNull().default('Study'),
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(), // HH:MM
  endTime: text('end_time').notNull(), // HH:MM
  repeatFrequency: text('repeat_frequency').notNull().default('NONE'), // NONE | DAILY | WEEKDAYS | WEEKLY | CUSTOM | MONTHLY
  repeatWeekdays: jsonb('repeat_weekdays').$type<number[]>().default([]).notNull(),
  priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
  reminderMinutes: integer('reminder_minutes').default(15).notNull(),
  colorIndicator: text('color_indicator').notNull().default('#7352B5'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const routineLogs = pgTable(
  'routine_logs',
  {
    id: serial('id').primaryKey(),
    routineId: integer('routine_id')
      .references(() => routines.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    occurrenceDate: text('occurrence_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // COMPLETED | SKIPPED
    studyMinutes: integer('study_minutes').notNull().default(0),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('routine_log_unique_idx').on(table.routineId, table.occurrenceDate),
  ],
);

export const personalEvents = pgTable('personal_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  eventDate: text('event_date').notNull(), // YYYY-MM-DD
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  category: text('category').notNull().default('Personal'),
  colorIndicator: text('color_indicator').notNull().default('#B9A4E8'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description'),
  category: text('category').notNull().default('CLASS'), // CLASS | LAB | ROUTINE | ASSIGNMENT | EXAM | HOLIDAY | ANNOUNCEMENT | OTHER
  cadence: text('cadence').notNull().default('DAILY'), // DAILY | WEEKLY | MONTHLY
  isRecurring: boolean('is_recurring').notNull().default(false),
  targetDate: text('target_date').notNull(), // YYYY-MM-DD
  dueTime: text('due_time'), // HH:MM optional
  priority: text('priority').notNull().default('MEDIUM'), // LOW | MEDIUM | HIGH
  referenceTitle: text('reference_title'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const taskCompletions = pgTable(
  'task_completions',
  {
    id: serial('id').primaryKey(),
    taskId: integer('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    periodKey: text('period_key').notNull(), // ONCE | YYYY-MM-DD | week Monday YYYY-MM-DD | YYYY-MM
    completedDate: text('completed_date').notNull(), // YYYY-MM-DD
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('task_completion_unique_idx').on(table.taskId, table.periodKey),
  ],
);

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  instructions: text('instructions').notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id)
    .notNull(),
  classId: integer('class_id')
    .references(() => academicClasses.id)
    .notNull(),
  teacherId: integer('teacher_id')
    .references(() => users.id)
    .notNull(),
  issueDate: text('issue_date').notNull(),
  dueDate: text('due_date').notNull(),
  maxMarks: integer('max_marks').notNull().default(100),
  attachmentName: text('attachment_name'),
  attachmentUrl: text('attachment_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const submissions = pgTable(
  'submissions',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .references(() => assignments.id, { onDelete: 'cascade' })
      .notNull(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('SUBMITTED'), // SUBMITTED | LATE | GRADED
    fileName: text('file_name'),
    fileUrl: text('file_url'),
    fileSize: integer('file_size'),
    comment: text('comment'),
    marks: integer('marks'),
    feedback: text('feedback'),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
    gradedAt: timestamp('graded_at'),
    gradedById: integer('graded_by_id').references(() => users.id),
  },
  (table) => [
    uniqueIndex('submission_assignment_student_idx').on(table.assignmentId, table.studentId),
  ],
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => academicClasses.id)
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id)
      .notNull(),
    teacherId: integer('teacher_id')
      .references(() => users.id)
      .notNull(),
    sessionDate: text('session_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // PRESENT | ABSENT | LATE
    remarks: text('remarks'),
    updatedById: integer('updated_by_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_unique_session_idx').on(
      table.studentId,
      table.classId,
      table.subjectId,
      table.sessionDate,
    ),
  ],
);

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('Academic'),
  targetAudience: text('target_audience').notNull().default('ALL'), // ALL | STUDENTS | TEACHERS | DEPARTMENT | SEMESTER | CLASS
  targetDepartmentId: integer('target_department_id').references(() => departments.id),
  targetSemester: integer('target_semester'),
  targetClassId: integer('target_class_id').references(() => academicClasses.id),
  priority: text('priority').notNull().default('NORMAL'), // LOW | NORMAL | HIGH
  publishDate: text('publish_date').notNull(),
  expiryDate: text('expiry_date'),
  isPublished: boolean('is_published').notNull().default(true),
  attachmentName: text('attachment_name'),
  attachmentUrl: text('attachment_url'),
  authorId: integer('author_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const announcementReads = pgTable(
  'announcement_reads',
  {
    id: serial('id').primaryKey(),
    announcementId: integer('announcement_id')
      .references(() => announcements.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    readAt: timestamp('read_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('announcement_read_unique_idx').on(table.announcementId, table.userId),
  ],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  link: text('link'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: text('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const institutionConfig = pgTable('institution_config', {
  id: serial('id').primaryKey(),
  institutionName: text('institution_name').notNull().default('RoutineX University'),
  currentAcademicYear: text('current_academic_year').notNull().default('2026-27'),
  currentAcademicWeek: integer('current_academic_week').notNull().default(12),
  requireEmailVerification: boolean('require_email_verification').notNull().default(false),
  workingDays: jsonb('working_days').$type<number[]>().default([1, 2, 3, 4, 5, 6]).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
