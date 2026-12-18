import { Router, type Response } from 'express';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  assignments,
  routines,
  subjects,
  taskCompletions,
  tasks,
  timetableEntries,
  users,
} from '../../db/schema.ts';
import { getUserDailyStreak, sanitizeDateParam } from '../../lib/streak.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth);

const taskSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(600).optional().nullable(),
  category: z.enum([
    'CLASS',
    'LAB',
    'ROUTINE',
    'ASSIGNMENT',
    'EXAM',
    'HOLIDAY',
    'ANNOUNCEMENT',
    'OTHER',
  ]),
  cadence: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
  isRecurring: z.boolean().default(false),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal('')),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  referenceTitle: z.string().trim().max(140).optional().nullable(),
});

router.get('/streak', async (req: AuthRequest, res: Response) => {
  try {
    const todayStr = sanitizeDateParam(req.query['date']);
    const streak = await getUserDailyStreak(req.dbUser!.id, todayStr);
    res.json({ streak });
  } catch (error) {
    console.error('Fetch streak failed:', error);
    res.status(500).json({ error: 'Failed to calculate daily streak.' });
  }
});

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const todayStr = sanitizeDateParam(req.query['date']);

    const [userTasks, completions, streak] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, user.id), eq(tasks.isActive, true)))
        .orderBy(asc(tasks.targetDate), asc(tasks.dueTime), desc(tasks.id)),
      db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.userId, user.id)),
      getUserDailyStreak(user.id, todayStr),
    ]);

    // Also provide scoped academic items (classes, labs, exams, holidays, routines, assignments, announcements)
    // so users can add tasks directly under any academic item in Daily / Weekly / Monthly views.
    const ttQuery = db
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
        teacherName: users.fullName,
      })
      .from(timetableEntries)
      .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .leftJoin(users, eq(timetableEntries.teacherId, users.id));

    let timetableItems: Array<{
      id: number;
      title: string;
      entryType: string;
      classroom: string;
      dayOfWeek: number;
      specificDate: string | null;
      startTime: string;
      endTime: string;
      subjectName: string | null;
      teacherName: string | null;
    }> = [];

    if (user.role === 'STUDENT') {
      timetableItems = user.classId
        ? await ttQuery.where(
            or(
              eq(timetableEntries.classId, user.classId),
              isNull(timetableEntries.classId),
            ),
          )
        : await ttQuery.where(isNull(timetableEntries.classId));
    } else if (user.role === 'TEACHER' && user.teacherApprovalStatus === 'APPROVED') {
      timetableItems = await ttQuery.where(
        or(
          eq(timetableEntries.teacherId, user.id),
          eq(timetableEntries.entryType, 'HOLIDAY'),
        ),
      );
    } else if (user.role === 'ADMINISTRATOR') {
      timetableItems = await ttQuery;
    }

    const userRoutines =
      user.role === 'STUDENT'
        ? await db
            .select()
            .from(routines)
            .where(and(eq(routines.studentId, user.id), eq(routines.isActive, true)))
        : [];

    let userAssignments: Array<{
      id: number;
      title: string;
      dueDate: string;
      subjectName: string | null;
    }> = [];

    if (user.role === 'STUDENT' && user.classId) {
      userAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueDate: assignments.dueDate,
          subjectName: subjects.name,
        })
        .from(assignments)
        .leftJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(eq(assignments.classId, user.classId));
    } else if (user.role === 'TEACHER' && user.teacherApprovalStatus === 'APPROVED') {
      userAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueDate: assignments.dueDate,
          subjectName: subjects.name,
        })
        .from(assignments)
        .leftJoin(subjects, eq(assignments.subjectId, subjects.id))
        .where(eq(assignments.teacherId, user.id));
    } else if (user.role === 'ADMINISTRATOR') {
      userAssignments = await db
        .select({
          id: assignments.id,
          title: assignments.title,
          dueDate: assignments.dueDate,
          subjectName: subjects.name,
        })
        .from(assignments)
        .leftJoin(subjects, eq(assignments.subjectId, subjects.id));
    }

    const rawAnnouncements = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        publishDate: announcements.publishDate,
        category: announcements.category,
        priority: announcements.priority,
        targetAudience: announcements.targetAudience,
        targetDepartmentId: announcements.targetDepartmentId,
        targetSemester: announcements.targetSemester,
        targetClassId: announcements.targetClassId,
      })
      .from(announcements)
      .where(eq(announcements.isPublished, true))
      .orderBy(desc(announcements.publishDate));

    const visibleAnnouncements = rawAnnouncements.filter((a) => {
      if (user.role === 'ADMINISTRATOR') return true;
      if (a.targetAudience === 'ALL') return true;
      if (a.targetAudience === 'STUDENTS' && user.role === 'STUDENT') return true;
      if (a.targetAudience === 'TEACHERS' && user.role === 'TEACHER') return true;
      if (a.targetAudience === 'DEPARTMENT' && a.targetDepartmentId === user.departmentId) return true;
      if (a.targetAudience === 'SEMESTER' && a.targetSemester === user.semester) return true;
      if (a.targetAudience === 'CLASS' && a.targetClassId === user.classId) return true;
      return false;
    });

    res.json({
      tasks: userTasks,
      completions,
      streak,
      context: {
        timetableEntries: timetableItems,
        routines: userRoutines,
        assignments: userAssignments,
        announcements: visibleAnnouncements,
      },
    });
  } catch (error) {
    console.error('Fetch tasks failed:', error);
    res.status(500).json({ error: 'Failed to load tasks.' });
  }
});

router.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const parsed = taskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task details.' });
      return;
    }

    const [created] = await db
      .insert(tasks)
      .values({
        userId: user.id,
        title: parsed.data.title,
        description: parsed.data.description || null,
        category: parsed.data.category,
        cadence: parsed.data.cadence,
        isRecurring: parsed.data.isRecurring,
        targetDate: parsed.data.targetDate,
        dueTime: parsed.data.dueTime ? parsed.data.dueTime : null,
        priority: parsed.data.priority,
        referenceTitle: parsed.data.referenceTitle || null,
      })
      .returning();

    res.status(201).json({ task: created });
  } catch (error) {
    console.error('Create task failed:', error);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

router.patch('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const taskId = Number(req.params['id']);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const parsed = taskSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task update.' });
      return;
    }

    const updateValues: Partial<typeof tasks.$inferInsert> = {};
    if (parsed.data.title !== undefined) updateValues.title = parsed.data.title;
    if (parsed.data.description !== undefined) updateValues.description = parsed.data.description || null;
    if (parsed.data.category !== undefined) updateValues.category = parsed.data.category;
    if (parsed.data.cadence !== undefined) updateValues.cadence = parsed.data.cadence;
    if (parsed.data.isRecurring !== undefined) updateValues.isRecurring = parsed.data.isRecurring;
    if (parsed.data.targetDate !== undefined) updateValues.targetDate = parsed.data.targetDate;
    if (parsed.data.dueTime !== undefined) updateValues.dueTime = parsed.data.dueTime || null;
    if (parsed.data.priority !== undefined) updateValues.priority = parsed.data.priority;
    if (parsed.data.referenceTitle !== undefined) updateValues.referenceTitle = parsed.data.referenceTitle || null;

    const [updated] = await db
      .update(tasks)
      .set(updateValues)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, user.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    res.json({ task: updated });
  } catch (error) {
    console.error('Update task failed:', error);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const taskId = Number(req.params['id']);
    await db
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, user.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete task failed:', error);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

router.post('/:id/toggle', async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const taskId = Number(req.params['id']);
    const schema = z.object({
      periodKey: z.string().trim().min(1).max(32),
      completedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      completed: z.boolean(),
      todayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid completion payload.' });
      return;
    }

    const [task] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, user.id)))
      .limit(1);

    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    if (parsed.data.completed) {
      await db
        .insert(taskCompletions)
        .values({
          taskId,
          userId: user.id,
          periodKey: parsed.data.periodKey,
          completedDate: parsed.data.completedDate,
        })
        .onConflictDoUpdate({
          target: [taskCompletions.taskId, taskCompletions.periodKey],
          set: {
            completedDate: parsed.data.completedDate,
            completedAt: new Date(),
          },
        });
    } else {
      await db
        .delete(taskCompletions)
        .where(
          and(
            eq(taskCompletions.taskId, taskId),
            eq(taskCompletions.periodKey, parsed.data.periodKey),
          ),
        );
    }

    const streak = await getUserDailyStreak(
      user.id,
      parsed.data.todayDate ?? parsed.data.completedDate,
    );

    res.json({
      ok: true,
      completed: parsed.data.completed,
      periodKey: parsed.data.periodKey,
      streak,
    });
  } catch (error) {
    console.error('Toggle task completion failed:', error);
    res.status(500).json({ error: 'Failed to update task status.' });
  }
});

export default router;
