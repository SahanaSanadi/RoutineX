import { Router, type Response } from 'express';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  assignments,
  attendanceRecords,
  institutionConfig,
  notifications,
  personalEvents,
  routineLogs,
  routines,
  subjects,
  submissions,
  taskCompletions,
  tasks,
  timetableEntries,
  users,
} from '../../db/schema.ts';
import { timeToMinutes, timesOverlap } from '../../lib/security.ts';
import { getUserDailyStreak, sanitizeDateParam } from '../../lib/streak.ts';
import { uploadMiddleware } from '../../lib/uploads.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireRole('STUDENT'));

function routineAppliesToDate(
  routine: typeof routines.$inferSelect,
  dateStr: string,
): boolean {
  if (!routine.isActive) return false;
  if (dateStr < routine.startDate) return false;
  const dateObj = new Date(`${dateStr}T00:00:00`);
  const day = dateObj.getDay(); // 0-6
  switch (routine.repeatFrequency) {
    case 'NONE':
      return routine.startDate === dateStr;
    case 'DAILY':
      return true;
    case 'WEEKDAYS':
      return day >= 1 && day <= 5;
    case 'WEEKLY': {
      const startDay = new Date(`${routine.startDate}T00:00:00`).getDay();
      return day === startDay;
    }
    case 'CUSTOM':
      return Array.isArray(routine.repeatWeekdays) && routine.repeatWeekdays.includes(day);
    case 'MONTHLY': {
      const startDom = Number(routine.startDate.slice(8, 10));
      const curDom = Number(dateStr.slice(8, 10));
      return startDom === curDom;
    }
    default:
      return false;
  }
}

function routinesPotentiallyOverlapDays(
  a: { repeatFrequency: string; startDate: string; repeatWeekdays: number[] },
  b: { repeatFrequency: string; startDate: string; repeatWeekdays: number[] },
): boolean {
  if (a.repeatFrequency === 'NONE' && b.repeatFrequency === 'NONE') {
    return a.startDate === b.startDate;
  }
  if (a.repeatFrequency === 'DAILY' || b.repeatFrequency === 'DAILY') return true;
  if (a.repeatFrequency === 'WEEKDAYS' && b.repeatFrequency === 'WEEKDAYS') return true;
  if (a.repeatFrequency === 'WEEKLY' && b.repeatFrequency === 'WEEKLY') {
    return (
      new Date(`${a.startDate}T00:00:00`).getDay() ===
      new Date(`${b.startDate}T00:00:00`).getDay()
    );
  }
  if (a.repeatFrequency === 'CUSTOM' && b.repeatFrequency === 'CUSTOM') {
    return a.repeatWeekdays.some((d) => b.repeatWeekdays.includes(d));
  }
  return true;
}

router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const todayStr = sanitizeDateParam(req.query['date']);
    const today = new Date(`${todayStr}T12:00:00Z`);
    const todayDow = today.getUTCDay();

    const [cfg] = await db.select().from(institutionConfig).limit(1);

    // Today's & upcoming institutional classes
    const allTimetable = student.classId
      ? await db
          .select({
            id: timetableEntries.id,
            title: timetableEntries.title,
            entryType: timetableEntries.entryType,
            classroom: timetableEntries.classroom,
            dayOfWeek: timetableEntries.dayOfWeek,
            specificDate: timetableEntries.specificDate,
            startTime: timetableEntries.startTime,
            endTime: timetableEntries.endTime,
            subjectName: subjects.name,
            subjectCode: subjects.code,
            teacherName: users.fullName,
          })
          .from(timetableEntries)
          .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
          .leftJoin(users, eq(timetableEntries.teacherId, users.id))
          .where(
            or(
              eq(timetableEntries.classId, student.classId),
              isNull(timetableEntries.classId),
            ),
          )
          .orderBy(asc(timetableEntries.startTime))
      : [];

    const todaysClasses = allTimetable.filter(
      (t) =>
        (t.specificDate === todayStr || (!t.specificDate && t.dayOfWeek === todayDow)) &&
        t.entryType !== 'HOLIDAY',
    );
    const upcomingExams = allTimetable.filter(
      (t) => t.entryType === 'EXAM' && (!t.specificDate || t.specificDate >= todayStr),
    );

    // Personal routines & logs
    const myRoutines = await db
      .select()
      .from(routines)
      .where(eq(routines.studentId, student.id))
      .orderBy(asc(routines.startTime));

    const myLogs = await db
      .select()
      .from(routineLogs)
      .where(eq(routineLogs.studentId, student.id));

    const todaysRoutines = myRoutines
      .filter((r) => routineAppliesToDate(r, todayStr))
      .map((r) => {
        const log = myLogs.find(
          (l) => l.routineId === r.id && l.occurrenceDate === todayStr,
        );
        return {
          ...r,
          todayStatus: log?.status ?? 'PENDING',
        };
      });

    // Assignments & submissions
    const classAssignments = student.classId
      ? await db
          .select({
            id: assignments.id,
            title: assignments.title,
            dueDate: assignments.dueDate,
            maxMarks: assignments.maxMarks,
            subjectName: subjects.name,
            subjectCode: subjects.code,
          })
          .from(assignments)
          .leftJoin(subjects, eq(assignments.subjectId, subjects.id))
          .where(eq(assignments.classId, student.classId))
          .orderBy(asc(assignments.dueDate))
      : [];

    const mySubmissions = await db
      .select()
      .from(submissions)
      .where(eq(submissions.studentId, student.id));
    const subMap = new Map(mySubmissions.map((s) => [s.assignmentId, s]));

    const pendingAssignments = classAssignments.filter((a) => !subMap.has(a.id));

    // Attendance percentage
    const myAttendance = await db
      .select({
        id: attendanceRecords.id,
        status: attendanceRecords.status,
        subjectId: attendanceRecords.subjectId,
        subjectName: subjects.name,
      })
      .from(attendanceRecords)
      .leftJoin(subjects, eq(attendanceRecords.subjectId, subjects.id))
      .where(eq(attendanceRecords.studentId, student.id));

    const totalSessions = myAttendance.length;
    const attendedSessions = myAttendance.filter(
      (a) => a.status === 'PRESENT' || a.status === 'LATE',
    ).length;
    const attendancePercent =
      totalSessions > 0 ? Math.round((attendedSessions / totalSessions) * 100) : 100;

    // Weekly study activity (last 7 days)
    const weeklyStudy: Array<{ date: string; label: string; hours: number; completed: number }> = [];
    let weeklyMinutes = 0;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dStr = d.toISOString().slice(0, 10);
      const dayLogs = myLogs.filter(
        (l) => l.occurrenceDate === dStr && l.status === 'COMPLETED',
      );
      const mins = dayLogs.reduce((acc, l) => acc + l.studyMinutes, 0);
      weeklyMinutes += mins;
      weeklyStudy.push({
        date: dStr,
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        hours: Number((mins / 60).toFixed(1)),
        completed: dayLogs.length,
      });
    }

    const totalCompletedTasks = myLogs.filter((l) => l.status === 'COMPLETED').length;
    const todaysCompletedCount = todaysRoutines.filter(
      (r) => r.todayStatus === 'COMPLETED',
    ).length;
    const weeklyProductivity =
      todaysRoutines.length > 0
        ? Math.round((todaysCompletedCount / todaysRoutines.length) * 100)
        : totalCompletedTasks > 0
          ? 100
          : 0;

    // Subject performance from graded submissions
    const subjectGradesMap = new Map<string, { total: number; obtained: number }>();
    for (const sub of mySubmissions) {
      if (sub.status === 'GRADED' && sub.marks !== null) {
        const assign = classAssignments.find((a) => a.id === sub.assignmentId);
        const key = assign?.subjectName ?? 'Subject';
        const cur = subjectGradesMap.get(key) ?? { total: 0, obtained: 0 };
        cur.total += assign?.maxMarks ?? 100;
        cur.obtained += sub.marks;
        subjectGradesMap.set(key, cur);
      }
    }
    const academicProgress = Array.from(subjectGradesMap.entries()).map(([subject, val]) => ({
      subject,
      percentage: val.total > 0 ? Math.round((val.obtained / val.total) * 100) : 0,
    }));

    // Recent announcements
    const allAnnouncements = await db
      .select()
      .from(announcements)
      .where(eq(announcements.isPublished, true))
      .orderBy(desc(announcements.publishDate))
      .limit(20);
    const recentAnnouncements = allAnnouncements
      .filter(
        (a) =>
          a.targetAudience === 'ALL' ||
          a.targetAudience === 'STUDENTS' ||
          (a.targetAudience === 'DEPARTMENT' && a.targetDepartmentId === student.departmentId) ||
          (a.targetAudience === 'CLASS' && a.targetClassId === student.classId),
      )
      .slice(0, 4);

    // Recent notifications
    const recentNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, student.id))
      .orderBy(desc(notifications.createdAt))
      .limit(5);

    // Tasks, completions & daily streak
    const [myTasks, myTaskCompletions, streak] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, student.id), eq(tasks.isActive, true)))
        .orderBy(asc(tasks.targetDate)),
      db.select().from(taskCompletions).where(eq(taskCompletions.userId, student.id)),
      getUserDailyStreak(student.id, todayStr),
    ]);

    res.json({
      academicWeek: cfg?.currentAcademicWeek ?? 12,
      todayDate: todayStr,
      cards: {
        todaysClassesCount: todaysClasses.length,
        pendingAssignmentsCount: pendingAssignments.length,
        attendancePercent,
        totalSessions,
        weeklyStudyHours: Number((weeklyMinutes / 60).toFixed(1)),
        completedTasksCount: totalCompletedTasks + myTaskCompletions.length,
        todaysTasksTotal: todaysRoutines.length,
        todaysTasksCompleted: todaysCompletedCount,
        weeklyProductivity,
      },
      streak,
      tasks: myTasks,
      taskCompletions: myTaskCompletions,
      todaysClasses,
      weeklyTimetablePreview: allTimetable.slice(0, 12),
      todaysRoutines,
      pendingAssignments: pendingAssignments.slice(0, 5),
      upcomingExams: upcomingExams.slice(0, 4),
      recentAnnouncements,
      recentNotifications,
      weeklyStudy,
      academicProgress,
    });
  } catch (error) {
    console.error('Student dashboard failed:', error);
    res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

router.get('/routines', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const rows = await db
      .select()
      .from(routines)
      .where(eq(routines.studentId, student.id))
      .orderBy(asc(routines.startTime));

    const logs = await db
      .select()
      .from(routineLogs)
      .where(eq(routineLogs.studentId, student.id))
      .orderBy(desc(routineLogs.occurrenceDate));

    res.json({ routines: rows, logs });
  } catch (error) {
    console.error('Fetch routines failed:', error);
    res.status(500).json({ error: 'Failed to load personal routines.' });
  }
});

const routineSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(500).optional().nullable(),
  category: z.enum([
    'Study',
    'Revision',
    'Reading',
    'Exercise',
    'Personal',
    'Assignment',
    'Examination preparation',
    'Other',
  ]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  repeatFrequency: z.enum(['NONE', 'DAILY', 'WEEKDAYS', 'WEEKLY', 'CUSTOM', 'MONTHLY']),
  repeatWeekdays: z.array(z.number().int().min(0).max(6)).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  reminderMinutes: z.coerce.number().int().min(0).max(1440).default(15),
  colorIndicator: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#7352B5'),
  confirmConflict: z.boolean().optional(),
});

router.post('/routines', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const parsed = routineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid routine fields.' });
      return;
    }

    if (timeToMinutes(parsed.data.startTime) >= timeToMinutes(parsed.data.endTime)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const existing = await db
      .select()
      .from(routines)
      .where(and(eq(routines.studentId, student.id), eq(routines.isActive, true)));

    const conflicts = existing.filter(
      (r) =>
        timesOverlap(parsed.data.startTime, parsed.data.endTime, r.startTime, r.endTime) &&
        routinesPotentiallyOverlapDays(
          {
            repeatFrequency: parsed.data.repeatFrequency,
            startDate: parsed.data.startDate,
            repeatWeekdays: parsed.data.repeatWeekdays ?? [],
          },
          r,
        ),
    );

    if (conflicts.length > 0 && !parsed.data.confirmConflict) {
      res.status(409).json({
        conflict: true,
        error: `This routine overlaps with "${conflicts[0].title}" (${conflicts[0].startTime}–${conflicts[0].endTime}). Confirm to schedule anyway.`,
        conflictingRoutines: conflicts.map((c) => ({
          id: c.id,
          title: c.title,
          startTime: c.startTime,
          endTime: c.endTime,
        })),
      });
      return;
    }

    const [created] = await db
      .insert(routines)
      .values({
        studentId: student.id,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        category: parsed.data.category,
        startDate: parsed.data.startDate,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        repeatFrequency: parsed.data.repeatFrequency,
        repeatWeekdays: parsed.data.repeatWeekdays ?? [],
        priority: parsed.data.priority,
        reminderMinutes: parsed.data.reminderMinutes,
        colorIndicator: parsed.data.colorIndicator,
      })
      .returning();

    res.status(201).json({ routine: created });
  } catch (error) {
    console.error('Create routine failed:', error);
    res.status(500).json({ error: 'Failed to create routine.' });
  }
});

router.patch('/routines/:id', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const routineId = Number(req.params['id']);
    const parsed = routineSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update data.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(routines)
      .where(and(eq(routines.id, routineId), eq(routines.studentId, student.id)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Routine not found.' });
      return;
    }

    const nextStart = parsed.data.startTime ?? existing.startTime;
    const nextEnd = parsed.data.endTime ?? existing.endTime;
    if (timeToMinutes(nextStart) >= timeToMinutes(nextEnd)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const { confirmConflict: _c, ...fields } = parsed.data;
    const [updated] = await db
      .update(routines)
      .set(fields)
      .where(and(eq(routines.id, routineId), eq(routines.studentId, student.id)))
      .returning();

    res.json({ routine: updated });
  } catch (error) {
    console.error('Update routine failed:', error);
    res.status(500).json({ error: 'Failed to update routine.' });
  }
});

router.post('/routines/:id/duplicate', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const routineId = Number(req.params['id']);
    const [existing] = await db
      .select()
      .from(routines)
      .where(and(eq(routines.id, routineId), eq(routines.studentId, student.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Routine not found.' });
      return;
    }

    const [duplicated] = await db
      .insert(routines)
      .values({
        studentId: student.id,
        title: `${existing.title} (Copy)`,
        description: existing.description,
        category: existing.category,
        startDate: existing.startDate,
        startTime: existing.startTime,
        endTime: existing.endTime,
        repeatFrequency: existing.repeatFrequency,
        repeatWeekdays: existing.repeatWeekdays,
        priority: existing.priority,
        reminderMinutes: existing.reminderMinutes,
        colorIndicator: existing.colorIndicator,
      })
      .returning();

    res.status(201).json({ routine: duplicated });
  } catch (error) {
    console.error('Duplicate routine failed:', error);
    res.status(500).json({ error: 'Failed to duplicate routine.' });
  }
});

router.delete('/routines/:id', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const routineId = Number(req.params['id']);
    await db
      .delete(routines)
      .where(and(eq(routines.id, routineId), eq(routines.studentId, student.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete routine failed:', error);
    res.status(500).json({ error: 'Failed to delete routine.' });
  }
});

router.post('/routines/:id/log', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const routineId = Number(req.params['id']);
    const schema = z.object({
      occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['COMPLETED', 'SKIPPED', 'RESET']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid completion log request.' });
      return;
    }

    const [routine] = await db
      .select()
      .from(routines)
      .where(and(eq(routines.id, routineId), eq(routines.studentId, student.id)))
      .limit(1);

    if (!routine) {
      res.status(404).json({ error: 'Routine not found.' });
      return;
    }

    if (parsed.data.status === 'RESET') {
      await db
        .delete(routineLogs)
        .where(
          and(
            eq(routineLogs.routineId, routineId),
            eq(routineLogs.occurrenceDate, parsed.data.occurrenceDate),
          ),
        );
      res.json({ ok: true, status: 'PENDING' });
      return;
    }

    const minutes =
      parsed.data.status === 'COMPLETED'
        ? Math.max(0, timeToMinutes(routine.endTime) - timeToMinutes(routine.startTime))
        : 0;

    const [log] = await db
      .insert(routineLogs)
      .values({
        routineId,
        studentId: student.id,
        occurrenceDate: parsed.data.occurrenceDate,
        status: parsed.data.status,
        studyMinutes: minutes,
      })
      .onConflictDoUpdate({
        target: [routineLogs.routineId, routineLogs.occurrenceDate],
        set: {
          status: parsed.data.status,
          studyMinutes: minutes,
          completedAt: new Date(),
        },
      })
      .returning();

    const streak = await getUserDailyStreak(student.id, parsed.data.occurrenceDate);
    res.json({ log, streak });
  } catch (error) {
    console.error('Log routine occurrence failed:', error);
    res.status(500).json({ error: 'Failed to update routine occurrence.' });
  }
});

router.get('/personal-events', async (req: AuthRequest, res: Response) => {
  try {
    const events = await db
      .select()
      .from(personalEvents)
      .where(eq(personalEvents.userId, req.dbUser!.id))
      .orderBy(asc(personalEvents.eventDate), asc(personalEvents.startTime));
    res.json({ events });
  } catch (error) {
    console.error('Fetch personal events failed:', error);
    res.status(500).json({ error: 'Failed to fetch personal events.' });
  }
});

router.post('/personal-events', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(2).max(140),
      description: z.string().trim().max(400).optional().nullable(),
      eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      category: z.string().trim().min(2).max(40).default('Personal'),
      colorIndicator: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#B9A4E8'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid event details.' });
      return;
    }
    if (timeToMinutes(parsed.data.startTime) >= timeToMinutes(parsed.data.endTime)) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }

    const [created] = await db
      .insert(personalEvents)
      .values({
        userId: req.dbUser!.id,
        ...parsed.data,
        description: parsed.data.description ?? null,
      })
      .returning();

    res.status(201).json({ event: created });
  } catch (error) {
    console.error('Create personal event failed:', error);
    res.status(500).json({ error: 'Failed to create personal event.' });
  }
});

router.delete('/personal-events/:id', async (req: AuthRequest, res: Response) => {
  try {
    await db
      .delete(personalEvents)
      .where(
        and(
          eq(personalEvents.id, Number(req.params['id'])),
          eq(personalEvents.userId, req.dbUser!.id),
        ),
      );
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete personal event failed:', error);
    res.status(500).json({ error: 'Failed to delete personal event.' });
  }
});

router.get('/timetable', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const rows = student.classId
      ? await db
          .select({
            id: timetableEntries.id,
            title: timetableEntries.title,
            entryType: timetableEntries.entryType,
            classroom: timetableEntries.classroom,
            dayOfWeek: timetableEntries.dayOfWeek,
            specificDate: timetableEntries.specificDate,
            startTime: timetableEntries.startTime,
            endTime: timetableEntries.endTime,
            academicWeek: timetableEntries.academicWeek,
            notes: timetableEntries.notes,
            subjectName: subjects.name,
            subjectCode: subjects.code,
            teacherName: users.fullName,
          })
          .from(timetableEntries)
          .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
          .leftJoin(users, eq(timetableEntries.teacherId, users.id))
          .where(
            or(
              eq(timetableEntries.classId, student.classId),
              isNull(timetableEntries.classId),
            ),
          )
          .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.startTime))
      : [];

    res.json({ entries: rows });
  } catch (error) {
    console.error('Student timetable failed:', error);
    res.status(500).json({ error: 'Failed to load timetable.' });
  }
});

router.get('/assignments', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    if (!student.classId) {
      res.json({ assignments: [] });
      return;
    }

    const rows = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        instructions: assignments.instructions,
        issueDate: assignments.issueDate,
        dueDate: assignments.dueDate,
        maxMarks: assignments.maxMarks,
        attachmentName: assignments.attachmentName,
        attachmentUrl: assignments.attachmentUrl,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        teacherName: users.fullName,
      })
      .from(assignments)
      .leftJoin(subjects, eq(assignments.subjectId, subjects.id))
      .leftJoin(users, eq(assignments.teacherId, users.id))
      .where(eq(assignments.classId, student.classId))
      .orderBy(desc(assignments.dueDate));

    const mySubs = await db
      .select()
      .from(submissions)
      .where(eq(submissions.studentId, student.id));
    const subMap = new Map(mySubs.map((s) => [s.assignmentId, s]));

    res.json({
      assignments: rows.map((a) => {
        const sub = subMap.get(a.id) ?? null;
        return {
          ...a,
          submission: sub,
          effectiveStatus: sub ? sub.status : 'NOT SUBMITTED',
        };
      }),
    });
  } catch (error) {
    console.error('Student assignments failed:', error);
    res.status(500).json({ error: 'Failed to load assignments.' });
  }
});

router.post(
  '/assignments/:id/submit',
  uploadMiddleware.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      const student = req.dbUser!;
      const assignmentId = Number(req.params['id']);
      const [assign] = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, assignmentId))
        .limit(1);

      if (!assign || assign.classId !== student.classId) {
        res.status(404).json({ error: 'Assignment not found for your class.' });
        return;
      }

      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : null;
      const file = req.file;
      if (!file && !comment) {
        res.status(400).json({ error: 'Please attach a submission file or enter a comment.' });
        return;
      }

      const nowIso = new Date().toISOString().slice(0, 16);
      const isLate = nowIso > assign.dueDate;
      const status = isLate ? 'LATE' : 'SUBMITTED';

      const [saved] = await db
        .insert(submissions)
        .values({
          assignmentId,
          studentId: student.id,
          status,
          fileName: file?.originalname ?? null,
          fileUrl: file ? `/api/uploads/${file.filename}` : null,
          fileSize: file?.size ?? null,
          comment,
          submittedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [submissions.assignmentId, submissions.studentId],
          set: {
            status,
            fileName: file?.originalname ?? undefined,
            fileUrl: file ? `/api/uploads/${file.filename}` : undefined,
            fileSize: file?.size ?? undefined,
            comment,
            submittedAt: new Date(),
          },
        })
        .returning();

      await db.insert(notifications).values({
        userId: assign.teacherId,
        type: 'ASSIGNMENT_SUBMISSION',
        title: 'New Assignment Submission',
        message: `${student.fullName} submitted "${assign.title}" (${status}).`,
        link: '/assignments',
      });

      res.status(201).json({ submission: saved });
    } catch (error) {
      console.error('Submit assignment failed:', error);
      res.status(500).json({ error: 'Failed to submit assignment.' });
    }
  },
);

router.get('/attendance', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const records = await db
      .select({
        id: attendanceRecords.id,
        sessionDate: attendanceRecords.sessionDate,
        status: attendanceRecords.status,
        remarks: attendanceRecords.remarks,
        subjectId: attendanceRecords.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
      })
      .from(attendanceRecords)
      .leftJoin(subjects, eq(attendanceRecords.subjectId, subjects.id))
      .where(eq(attendanceRecords.studentId, student.id))
      .orderBy(desc(attendanceRecords.sessionDate));

    const total = records.length;
    const present = records.filter((r) => r.status === 'PRESENT').length;
    const late = records.filter((r) => r.status === 'LATE').length;
    const absent = records.filter((r) => r.status === 'ABSENT').length;
    const percentage = total > 0 ? Math.round(((present + late) / total) * 100) : 100;

    const bySubjectMap = new Map<
      number,
      { subjectId: number; subjectName: string; subjectCode: string; total: number; present: number; late: number; absent: number }
    >();
    const byMonthMap = new Map<
      string,
      { month: string; total: number; present: number; late: number; absent: number }
    >();

    for (const r of records) {
      const sub = bySubjectMap.get(r.subjectId) ?? {
        subjectId: r.subjectId,
        subjectName: r.subjectName ?? 'Subject',
        subjectCode: r.subjectCode ?? '',
        total: 0,
        present: 0,
        late: 0,
        absent: 0,
      };
      sub.total++;
      if (r.status === 'PRESENT') sub.present++;
      else if (r.status === 'LATE') sub.late++;
      else sub.absent++;
      bySubjectMap.set(r.subjectId, sub);

      const month = r.sessionDate.slice(0, 7);
      const mon = byMonthMap.get(month) ?? { month, total: 0, present: 0, late: 0, absent: 0 };
      mon.total++;
      if (r.status === 'PRESENT') mon.present++;
      else if (r.status === 'LATE') mon.late++;
      else mon.absent++;
      byMonthMap.set(month, mon);
    }

    res.json({
      summary: { total, present, late, absent, percentage },
      subjectWise: Array.from(bySubjectMap.values()).map((s) => ({
        ...s,
        percentage: s.total > 0 ? Math.round(((s.present + s.late) / s.total) * 100) : 100,
      })),
      monthlySummary: Array.from(byMonthMap.values()).map((m) => ({
        ...m,
        percentage: m.total > 0 ? Math.round(((m.present + m.late) / m.total) * 100) : 100,
      })),
      records,
    });
  } catch (error) {
    console.error('Student attendance failed:', error);
    res.status(500).json({ error: 'Failed to load attendance.' });
  }
});

router.get('/analytics', async (req: AuthRequest, res: Response) => {
  try {
    const student = req.dbUser!;
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);

    const logs = await db
      .select()
      .from(routineLogs)
      .where(eq(routineLogs.studentId, student.id));

    const completedLogs = logs.filter((l) => l.status === 'COMPLETED');
    const dailyMinutes = completedLogs
      .filter((l) => l.occurrenceDate === todayStr)
      .reduce((a, b) => a + b.studyMinutes, 0);

    const weekAgo = new Date(today);
    weekAgo.setDate(today.getDate() - 6);
    const weekAgoStr = weekAgo.toISOString().slice(0, 10);
    const weeklyMinutes = completedLogs
      .filter((l) => l.occurrenceDate >= weekAgoStr)
      .reduce((a, b) => a + b.studyMinutes, 0);

    const monthPrefix = todayStr.slice(0, 7);
    const monthlyMinutes = completedLogs
      .filter((l) => l.occurrenceDate.startsWith(monthPrefix))
      .reduce((a, b) => a + b.studyMinutes, 0);

    const routineCompletionPct =
      logs.length > 0 ? Math.round((completedLogs.length / logs.length) * 100) : 0;

    const classAssignments = student.classId
      ? await db
          .select({
            id: assignments.id,
            maxMarks: assignments.maxMarks,
            subjectName: subjects.name,
          })
          .from(assignments)
          .leftJoin(subjects, eq(assignments.subjectId, subjects.id))
          .where(eq(assignments.classId, student.classId))
      : [];

    const mySubs = await db
      .select()
      .from(submissions)
      .where(eq(submissions.studentId, student.id));

    const assignmentCompletionPct =
      classAssignments.length > 0
        ? Math.round((mySubs.length / classAssignments.length) * 100)
        : 100;

    const attRows = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.studentId, student.id));
    const attPresent = attRows.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
    const attendancePct = attRows.length > 0 ? Math.round((attPresent / attRows.length) * 100) : 100;

    const subjectPerfMap = new Map<string, { obtained: number; max: number }>();
    for (const s of mySubs) {
      if (s.status === 'GRADED' && s.marks !== null) {
        const a = classAssignments.find((x) => x.id === s.assignmentId);
        const name = a?.subjectName ?? 'Subject';
        const cur = subjectPerfMap.get(name) ?? { obtained: 0, max: 0 };
        cur.obtained += s.marks;
        cur.max += a?.maxMarks ?? 100;
        subjectPerfMap.set(name, cur);
      }
    }

    const dailyTrend: Array<{ date: string; label: string; studyHours: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dStr = d.toISOString().slice(0, 10);
      const mins = completedLogs
        .filter((l) => l.occurrenceDate === dStr)
        .reduce((acc, l) => acc + l.studyMinutes, 0);
      dailyTrend.push({
        date: dStr,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        studyHours: Number((mins / 60).toFixed(1)),
      });
    }

    const [streak, myTasks, myTaskCompletions] = await Promise.all([
      getUserDailyStreak(student.id, todayStr),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, student.id), eq(tasks.isActive, true))),
      db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.userId, student.id)),
    ]);

    res.json({
      dailyStudyHours: Number((dailyMinutes / 60).toFixed(1)),
      weeklyStudyHours: Number((weeklyMinutes / 60).toFixed(1)),
      monthlyStudyHours: Number((monthlyMinutes / 60).toFixed(1)),
      routineCompletionPct,
      assignmentCompletionPct,
      attendancePct,
      tasksCount: myTasks.length,
      taskCompletionsCount: myTaskCompletions.length,
      streak,
      subjectPerformance: Array.from(subjectPerfMap.entries()).map(([subject, v]) => ({
        subject,
        percentage: v.max > 0 ? Math.round((v.obtained / v.max) * 100) : 0,
      })),
      dailyTrend,
    });
  } catch (error) {
    console.error('Student analytics failed:', error);
    res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

export default router;
