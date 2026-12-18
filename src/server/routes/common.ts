import fs from 'node:fs';
import { Router, type Response } from 'express';
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  announcementReads,
  announcements,
  assignments,
  notifications,
  personalEvents,
  routineLogs,
  routines,
  subjects,
  taskCompletions,
  tasks,
  timetableEntries,
  users,
} from '../../db/schema.ts';
import { resolveSafeUploadPath } from '../../lib/uploads.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();

router.get('/announcements', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const all = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        description: announcements.description,
        category: announcements.category,
        targetAudience: announcements.targetAudience,
        targetDepartmentId: announcements.targetDepartmentId,
        targetSemester: announcements.targetSemester,
        targetClassId: announcements.targetClassId,
        priority: announcements.priority,
        publishDate: announcements.publishDate,
        expiryDate: announcements.expiryDate,
        isPublished: announcements.isPublished,
        attachmentName: announcements.attachmentName,
        attachmentUrl: announcements.attachmentUrl,
        authorId: announcements.authorId,
        authorName: users.fullName,
        authorRole: users.role,
        createdAt: announcements.createdAt,
      })
      .from(announcements)
      .leftJoin(users, eq(announcements.authorId, users.id))
      .where(eq(announcements.isPublished, true))
      .orderBy(desc(announcements.publishDate), desc(announcements.id));

    const reads = await db
      .select({ announcementId: announcementReads.announcementId })
      .from(announcementReads)
      .where(eq(announcementReads.userId, user.id));
    const readSet = new Set(reads.map((r) => r.announcementId));

    const today = new Date().toISOString().slice(0, 10);

    const visible = all.filter((a) => {
      if (a.expiryDate && a.expiryDate < today && user.role !== 'ADMINISTRATOR') {
        return false;
      }
      if (user.role === 'ADMINISTRATOR') return true;
      if (a.authorId === user.id) return true;
      if (a.targetAudience === 'ALL') return true;
      if (a.targetAudience === 'STUDENTS' && user.role === 'STUDENT') return true;
      if (a.targetAudience === 'TEACHERS' && user.role === 'TEACHER') return true;
      if (a.targetAudience === 'DEPARTMENT' && a.targetDepartmentId === user.departmentId) return true;
      if (a.targetAudience === 'SEMESTER' && a.targetSemester === user.semester) return true;
      if (a.targetAudience === 'CLASS' && a.targetClassId === user.classId) return true;
      return false;
    });

    res.json({
      announcements: visible.map((a) => ({
        ...a,
        isRead: readSet.has(a.id),
      })),
    });
  } catch (error) {
    console.error('Fetch announcements failed:', error);
    res.status(500).json({ error: 'Failed to load announcements.' });
  }
});

router.post('/announcements/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const announcementId = Number(req.params['id']);
    if (!Number.isInteger(announcementId) || announcementId <= 0) {
      res.status(400).json({ error: 'Invalid announcement ID.' });
      return;
    }

    await db
      .insert(announcementReads)
      .values({ announcementId, userId: user.id })
      .onConflictDoNothing();

    res.json({ ok: true });
  } catch (error) {
    console.error('Mark announcement read failed:', error);
    res.status(500).json({ error: 'Failed to update announcement status.' });
  }
});

router.get('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    res.json({
      notifications: items,
      unreadCount: items.filter((n) => !n.isRead).length,
    });
  } catch (error) {
    console.error('Fetch notifications failed:', error);
    res.status(500).json({ error: 'Failed to fetch notifications.' });
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const notifId = Number(req.params['id']);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.userId, user.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read failed:', error);
    res.status(500).json({ error: 'Failed to mark notification read.' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, user.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark all notifications read failed:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

router.get('/calendar', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;

    // 1. Institutional timetable entries scoped by role
    let timetableRows: Array<{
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
      classId: number | null;
    }> = [];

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
        classId: timetableEntries.classId,
      })
      .from(timetableEntries)
      .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .leftJoin(users, eq(timetableEntries.teacherId, users.id));

    if (user.role === 'STUDENT') {
      timetableRows = user.classId
        ? await ttQuery.where(
            or(
              eq(timetableEntries.classId, user.classId),
              isNull(timetableEntries.classId),
            ),
          )
        : await ttQuery.where(isNull(timetableEntries.classId));
    } else if (user.role === 'TEACHER') {
      if (user.teacherApprovalStatus === 'APPROVED') {
        timetableRows = await ttQuery.where(
          or(
            eq(timetableEntries.teacherId, user.id),
            eq(timetableEntries.entryType, 'HOLIDAY'),
          ),
        );
      }
    } else {
      timetableRows = await ttQuery;
    }

    // 2. Personal routines & logs (for students)
    const userRoutines =
      user.role === 'STUDENT'
        ? await db.select().from(routines).where(eq(routines.studentId, user.id))
        : [];
    const userRoutineLogs =
      user.role === 'STUDENT'
        ? await db.select().from(routineLogs).where(eq(routineLogs.studentId, user.id))
        : [];

    // 3. Personal events
    const userPersonalEvents = await db
      .select()
      .from(personalEvents)
      .where(eq(personalEvents.userId, user.id));

    // 4. Assignments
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

    // 5. Announcements with publishDate
    const recentAnnouncements = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        publishDate: announcements.publishDate,
        category: announcements.category,
        priority: announcements.priority,
        targetAudience: announcements.targetAudience,
        targetDepartmentId: announcements.targetDepartmentId,
        targetClassId: announcements.targetClassId,
      })
      .from(announcements)
      .where(eq(announcements.isPublished, true));

    const filteredAnnouncements = recentAnnouncements.filter((a) => {
      if (user.role === 'ADMINISTRATOR') return true;
      if (a.targetAudience === 'ALL') return true;
      if (a.targetAudience === 'STUDENTS' && user.role === 'STUDENT') return true;
      if (a.targetAudience === 'TEACHERS' && user.role === 'TEACHER') return true;
      if (a.targetAudience === 'DEPARTMENT' && a.targetDepartmentId === user.departmentId) return true;
      if (a.targetAudience === 'CLASS' && a.targetClassId === user.classId) return true;
      return false;
    });

    // 6. Tasks & Completions
    const [userTasks, userTaskCompletions] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, user.id), eq(tasks.isActive, true))),
      db
        .select()
        .from(taskCompletions)
        .where(eq(taskCompletions.userId, user.id)),
    ]);

    res.json({
      timetableEntries: timetableRows,
      routines: userRoutines,
      routineLogs: userRoutineLogs,
      personalEvents: userPersonalEvents,
      assignments: userAssignments,
      announcements: filteredAnnouncements,
      tasks: userTasks,
      taskCompletions: userTaskCompletions,
    });
  } catch (error) {
    console.error('Fetch unified calendar failed:', error);
    res.status(500).json({ error: 'Failed to load calendar feed.' });
  }
});

router.get('/uploads/:filename', requireAuth, (req: AuthRequest, res: Response) => {
  const filename = String(req.params['filename'] || '');
  const safePath = resolveSafeUploadPath(filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  res.download(safePath);
});

export default router;
