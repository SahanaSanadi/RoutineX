import { Router, type Response } from 'express';
import { and, asc, count, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicClasses,
  activityLogs,
  announcements,
  assignments,
  attendanceRecords,
  departments,
  institutionConfig,
  notifications,
  subjects,
  timetableEntries,
  users,
} from '../../db/schema.ts';
import { sanitizeUser, timeToMinutes, timesOverlap } from '../../lib/security.ts';
import { getUserDailyStreak, sanitizeDateParam } from '../../lib/streak.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireRole('ADMINISTRATOR'));

router.get('/dashboard', async (_req: AuthRequest, res: Response) => {
  try {
    const allUsers = await db.select().from(users);
    const studentsCount = allUsers.filter((u) => u.role === 'STUDENT').length;
    const teachers = allUsers.filter((u) => u.role === 'TEACHER');
    const approvedTeachers = teachers.filter((t) => t.teacherApprovalStatus === 'APPROVED').length;
    const pendingTeachers = teachers.filter((t) => t.teacherApprovalStatus === 'PENDING').length;
    const rejectedTeachers = teachers.filter((t) => t.teacherApprovalStatus === 'REJECTED').length;
    const activeUsers = allUsers.filter((u) => u.accountStatus === 'ACTIVE').length;

    const [deptCount] = await db.select({ total: count() }).from(departments);
    const [subjCount] = await db
      .select({ total: count() })
      .from(subjects)
      .where(eq(subjects.isArchived, false));
    const [classCount] = await db.select({ total: count() }).from(academicClasses);

    const logs = await db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        details: activityLogs.details,
        createdAt: activityLogs.createdAt,
        actorName: users.fullName,
        actorRole: users.role,
      })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.actorId, users.id))
      .orderBy(desc(activityLogs.createdAt))
      .limit(20);

    const allAtt = await db.select().from(attendanceRecords);
    const attPresent = allAtt.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
    const institutionalAttendancePct =
      allAtt.length > 0 ? Math.round((attPresent / allAtt.length) * 100) : 100;

    const streak = await getUserDailyStreak(
      _req.dbUser!.id,
      sanitizeDateParam(_req.query['date']),
    );

    res.json({
      stats: {
        totalStudents: studentsCount,
        approvedTeachers,
        pendingTeachers,
        rejectedTeachers,
        totalDepartments: deptCount?.total ?? 0,
        totalSubjects: subjCount?.total ?? 0,
        totalClasses: classCount?.total ?? 0,
        totalActiveUsers: activeUsers,
        institutionalAttendancePct,
      },
      streak,
      recentActivity: logs,
    });
  } catch (error) {
    console.error('Admin dashboard failed:', error);
    res.status(500).json({ error: 'Failed to load administrator dashboard.' });
  }
});

router.get('/teachers', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        departmentId: users.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        subjectSpecialization: users.subjectSpecialization,
        employeeId: users.employeeId,
        contactInfo: users.contactInfo,
        teacherApprovalStatus: users.teacherApprovalStatus,
        accountStatus: users.accountStatus,
        reviewedByAdminId: users.reviewedByAdminId,
        reviewedAt: users.reviewedAt,
        rejectionReason: users.rejectionReason,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .where(eq(users.role, 'TEACHER'))
      .orderBy(desc(users.createdAt));

    res.json({ teachers: rows });
  } catch (error) {
    console.error('List teachers failed:', error);
    res.status(500).json({ error: 'Failed to load teacher applications.' });
  }
});

router.post('/teachers/:id/approve', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.dbUser!;
    const teacherId = Number(req.params['id']);

    const result = await db.transaction(async (tx) => {
      const [teacher] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, teacherId), eq(users.role, 'TEACHER')))
        .limit(1);

      if (!teacher) {
        return { error: 'Teacher account not found.', status: 404 as const };
      }

      const [updated] = await tx
        .update(users)
        .set({
          teacherApprovalStatus: 'APPROVED',
          accountStatus: 'ACTIVE',
          reviewedByAdminId: admin.id,
          reviewedAt: new Date(),
          rejectionReason: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, teacherId))
        .returning();

      await tx.insert(notifications).values({
        userId: teacherId,
        type: 'TEACHER_APPROVED',
        title: 'Teacher Account Approved',
        message:
          'Your teacher registration has been approved. You now have full access to your RoutineX Teacher workspace.',
        link: '/dashboard',
      });

      await tx.insert(activityLogs).values({
        actorId: admin.id,
        action: 'TEACHER_APPROVED',
        entityType: 'USER',
        entityId: String(teacherId),
        details: `Approved teacher ${teacher.fullName} (${teacher.email})`,
      });

      return { teacher: sanitizeUser(updated) };
    });

    if ('error' in result && result.error) {
      res.status(result.status ?? 404).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (error) {
    console.error('Approve teacher failed:', error);
    res.status(500).json({ error: 'Failed to approve teacher.' });
  }
});

router.post('/teachers/:id/reject', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.dbUser!;
    const teacherId = Number(req.params['id']);
    const reason = String(req.body?.reason ?? '').trim();
    if (reason.length < 3) {
      res.status(400).json({ error: 'Please provide a rejection reason (at least 3 characters).' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [teacher] = await tx
        .select()
        .from(users)
        .where(and(eq(users.id, teacherId), eq(users.role, 'TEACHER')))
        .limit(1);

      if (!teacher) {
        return { error: 'Teacher account not found.', status: 404 as const };
      }

      const [updated] = await tx
        .update(users)
        .set({
          teacherApprovalStatus: 'REJECTED',
          accountStatus: 'RESTRICTED',
          reviewedByAdminId: admin.id,
          reviewedAt: new Date(),
          rejectionReason: reason,
          updatedAt: new Date(),
        })
        .where(eq(users.id, teacherId))
        .returning();

      await tx.insert(notifications).values({
        userId: teacherId,
        type: 'TEACHER_REJECTED',
        title: 'Teacher Application Update',
        message: `Your teacher application was not approved: ${reason}`,
        link: '/',
      });

      await tx.insert(activityLogs).values({
        actorId: admin.id,
        action: 'TEACHER_REJECTED',
        entityType: 'USER',
        entityId: String(teacherId),
        details: `Rejected teacher ${teacher.fullName} (${teacher.email}). Reason: ${reason}`,
      });

      return { teacher: sanitizeUser(updated) };
    });

    if ('error' in result && result.error) {
      res.status(result.status ?? 404).json({ error: result.error });
      return;
    }
    res.json(result);
  } catch (error) {
    console.error('Reject teacher failed:', error);
    res.status(500).json({ error: 'Failed to reject teacher.' });
  }
});

router.get('/users', async (_req: AuthRequest, res: Response) => {
  try {
    const all = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        role: users.role,
        accountStatus: users.accountStatus,
        teacherApprovalStatus: users.teacherApprovalStatus,
        studentIdUsn: users.studentIdUsn,
        departmentId: users.departmentId,
        departmentName: departments.name,
        semester: users.semester,
        classId: users.classId,
        className: academicClasses.name,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .leftJoin(academicClasses, eq(users.classId, academicClasses.id))
      .orderBy(desc(users.createdAt));

    res.json({ users: all });
  } catch (error) {
    console.error('List users failed:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

router.patch('/users/:id/status', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.dbUser!;
    const targetId = Number(req.params['id']);
    if (targetId === admin.id) {
      res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
      return;
    }
    const status = req.body?.accountStatus;
    if (!['ACTIVE', 'RESTRICTED', 'SUSPENDED'].includes(status)) {
      res.status(400).json({ error: 'Invalid account status.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ accountStatus: status, updatedAt: new Date() })
      .where(eq(users.id, targetId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await db.insert(activityLogs).values({
      actorId: admin.id,
      action: 'USER_STATUS_CHANGED',
      entityType: 'USER',
      entityId: String(targetId),
      details: `Set account status of ${updated.email} to ${status}`,
    });

    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Update user status failed:', error);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

router.patch('/users/:id/class', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.dbUser!;
    const targetId = Number(req.params['id']);
    const classId = req.body?.classId ? Number(req.body.classId) : null;

    const [updated] = await db
      .update(users)
      .set({ classId, updatedAt: new Date() })
      .where(and(eq(users.id, targetId), eq(users.role, 'STUDENT')))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    await db.insert(activityLogs).values({
      actorId: admin.id,
      action: 'STUDENT_CLASS_ASSIGNED',
      entityType: 'USER',
      entityId: String(targetId),
      details: `Assigned student ${updated.email} to class ID ${classId}`,
    });

    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Assign student class failed:', error);
    res.status(500).json({ error: 'Failed to assign student class.' });
  }
});

router.get('/departments', async (_req: AuthRequest, res: Response) => {
  try {
    const depts = await db.select().from(departments).orderBy(asc(departments.name));
    const allUsers = await db.select({ role: users.role, departmentId: users.departmentId }).from(users);
    const allSubjects = await db.select({ departmentId: subjects.departmentId, isArchived: subjects.isArchived }).from(subjects);

    res.json({
      departments: depts.map((d) => ({
        ...d,
        studentCount: allUsers.filter((u) => u.departmentId === d.id && u.role === 'STUDENT').length,
        teacherCount: allUsers.filter((u) => u.departmentId === d.id && u.role === 'TEACHER').length,
        subjectCount: allSubjects.filter((s) => s.departmentId === d.id && !s.isArchived).length,
      })),
    });
  } catch (error) {
    console.error('List departments failed:', error);
    res.status(500).json({ error: 'Failed to load departments.' });
  }
});

router.post('/departments', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(16).toUpperCase(),
      description: z.string().trim().max(400).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid department fields.' });
      return;
    }

    const [created] = await db
      .insert(departments)
      .values({
        name: parsed.data.name,
        code: parsed.data.code,
        description: parsed.data.description ?? null,
        isActive: true,
      })
      .returning();

    await db.insert(activityLogs).values({
      actorId: req.dbUser!.id,
      action: 'DEPARTMENT_CREATED',
      entityType: 'DEPARTMENT',
      entityId: String(created.id),
      details: `Created department ${created.name} (${created.code})`,
    });

    res.status(201).json({ department: created });
  } catch (error) {
    console.error('Create department failed:', error);
    res.status(409).json({ error: 'Department name or code already exists.' });
  }
});

router.patch('/departments/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      code: z.string().trim().min(2).max(16).toUpperCase().optional(),
      description: z.string().trim().max(400).optional().nullable(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid department update.' });
      return;
    }
    const [updated] = await db
      .update(departments)
      .set(parsed.data)
      .where(eq(departments.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    res.json({ department: updated });
  } catch (error) {
    console.error('Update department failed:', error);
    res.status(500).json({ error: 'Failed to update department.' });
  }
});

router.delete('/departments/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const [linkedUsers] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.departmentId, id));
    const [linkedSubjects] = await db
      .select({ total: count() })
      .from(subjects)
      .where(eq(subjects.departmentId, id));
    const [linkedClasses] = await db
      .select({ total: count() })
      .from(academicClasses)
      .where(eq(academicClasses.departmentId, id));

    if (
      (linkedUsers?.total ?? 0) > 0 ||
      (linkedSubjects?.total ?? 0) > 0 ||
      (linkedClasses?.total ?? 0) > 0
    ) {
      res.status(409).json({
        error:
          'Cannot delete department with linked users, classes, or subjects. Deactivate it instead.',
      });
      return;
    }

    await db.delete(departments).where(eq(departments.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete department failed:', error);
    res.status(500).json({ error: 'Failed to delete department.' });
  }
});

router.get('/classes', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: academicClasses.id,
        name: academicClasses.name,
        code: academicClasses.code,
        departmentId: academicClasses.departmentId,
        departmentName: departments.name,
        semester: academicClasses.semester,
        academicYear: academicClasses.academicYear,
      })
      .from(academicClasses)
      .leftJoin(departments, eq(academicClasses.departmentId, departments.id))
      .orderBy(asc(academicClasses.name));
    res.json({ classes: rows });
  } catch (error) {
    console.error('List classes failed:', error);
    res.status(500).json({ error: 'Failed to load classes.' });
  }
});

router.post('/classes', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(24).toUpperCase(),
      departmentId: z.coerce.number().int().positive(),
      semester: z.coerce.number().int().min(1).max(8),
      academicYear: z.string().trim().min(4).max(20).default('2026-27'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid class fields.' });
      return;
    }
    const [created] = await db.insert(academicClasses).values(parsed.data).returning();
    res.status(201).json({ academicClass: created });
  } catch (error) {
    console.error('Create class failed:', error);
    res.status(409).json({ error: 'Class code already exists or invalid department.' });
  }
});

router.get('/subjects', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: subjects.id,
        name: subjects.name,
        code: subjects.code,
        departmentId: subjects.departmentId,
        departmentName: departments.name,
        semester: subjects.semester,
        subjectType: subjects.subjectType,
        credits: subjects.credits,
        teacherId: subjects.teacherId,
        teacherName: users.fullName,
        classId: subjects.classId,
        className: academicClasses.name,
        isArchived: subjects.isArchived,
      })
      .from(subjects)
      .leftJoin(departments, eq(subjects.departmentId, departments.id))
      .leftJoin(users, eq(subjects.teacherId, users.id))
      .leftJoin(academicClasses, eq(subjects.classId, academicClasses.id))
      .orderBy(asc(subjects.semester), asc(subjects.name));

    res.json({ subjects: rows });
  } catch (error) {
    console.error('List subjects failed:', error);
    res.status(500).json({ error: 'Failed to load subjects.' });
  }
});

router.post('/subjects', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(20).toUpperCase(),
      departmentId: z.coerce.number().int().positive(),
      semester: z.coerce.number().int().min(1).max(8),
      subjectType: z.enum(['Theory', 'Practical', 'Laboratory', 'Elective', 'Other']),
      credits: z.coerce.number().int().min(1).max(12),
      teacherId: z.coerce.number().int().positive().optional().nullable(),
      classId: z.coerce.number().int().positive().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid subject fields.' });
      return;
    }

    if (parsed.data.teacherId) {
      const [t] = await db
        .select()
        .from(users)
        .where(
          and(
            eq(users.id, parsed.data.teacherId),
            eq(users.role, 'TEACHER'),
            eq(users.teacherApprovalStatus, 'APPROVED'),
          ),
        )
        .limit(1);
      if (!t) {
        res.status(400).json({ error: 'Assigned teacher must be an approved teacher.' });
        return;
      }
    }

    const [created] = await db
      .insert(subjects)
      .values({
        name: parsed.data.name,
        code: parsed.data.code,
        departmentId: parsed.data.departmentId,
        semester: parsed.data.semester,
        subjectType: parsed.data.subjectType,
        credits: parsed.data.credits,
        teacherId: parsed.data.teacherId ?? null,
        classId: parsed.data.classId ?? null,
      })
      .returning();

    await db.insert(activityLogs).values({
      actorId: req.dbUser!.id,
      action: 'SUBJECT_CREATED',
      entityType: 'SUBJECT',
      entityId: String(created.id),
      details: `Created subject ${created.name} (${created.code})`,
    });

    res.status(201).json({ subject: created });
  } catch (error) {
    console.error('Create subject failed:', error);
    res.status(409).json({ error: 'Subject code already exists.' });
  }
});

router.patch('/subjects/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      teacherId: z.coerce.number().int().positive().optional().nullable(),
      classId: z.coerce.number().int().positive().optional().nullable(),
      credits: z.coerce.number().int().min(1).max(12).optional(),
      subjectType: z.enum(['Theory', 'Practical', 'Laboratory', 'Elective', 'Other']).optional(),
      isArchived: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subject update.' });
      return;
    }

    const [updated] = await db
      .update(subjects)
      .set(parsed.data)
      .where(eq(subjects.id, id))
      .returning();

    res.json({ subject: updated });
  } catch (error) {
    console.error('Update subject failed:', error);
    res.status(500).json({ error: 'Failed to update subject.' });
  }
});

router.delete('/subjects/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    const [attCount] = await db
      .select({ total: count() })
      .from(attendanceRecords)
      .where(eq(attendanceRecords.subjectId, id));
    const [assignCount] = await db
      .select({ total: count() })
      .from(assignments)
      .where(eq(assignments.subjectId, id));
    const [ttCount] = await db
      .select({ total: count() })
      .from(timetableEntries)
      .where(eq(timetableEntries.subjectId, id));

    if (
      (attCount?.total ?? 0) > 0 ||
      (assignCount?.total ?? 0) > 0 ||
      (ttCount?.total ?? 0) > 0
    ) {
      const [archived] = await db
        .update(subjects)
        .set({ isArchived: true })
        .where(eq(subjects.id, id))
        .returning();
      res.json({
        archived: true,
        message: 'Subject has active academic records and was archived instead of permanently deleted.',
        subject: archived,
      });
      return;
    }

    await db.delete(subjects).where(eq(subjects.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete subject failed:', error);
    res.status(500).json({ error: 'Failed to remove subject.' });
  }
});

router.get('/timetable', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: timetableEntries.id,
        title: timetableEntries.title,
        entryType: timetableEntries.entryType,
        subjectId: timetableEntries.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        teacherId: timetableEntries.teacherId,
        teacherName: users.fullName,
        classId: timetableEntries.classId,
        className: academicClasses.name,
        classroom: timetableEntries.classroom,
        dayOfWeek: timetableEntries.dayOfWeek,
        specificDate: timetableEntries.specificDate,
        startTime: timetableEntries.startTime,
        endTime: timetableEntries.endTime,
        academicWeek: timetableEntries.academicWeek,
        notes: timetableEntries.notes,
      })
      .from(timetableEntries)
      .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .leftJoin(users, eq(timetableEntries.teacherId, users.id))
      .leftJoin(academicClasses, eq(timetableEntries.classId, academicClasses.id))
      .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.startTime));

    res.json({ entries: rows });
  } catch (error) {
    console.error('Admin timetable list failed:', error);
    res.status(500).json({ error: 'Failed to load institutional timetable.' });
  }
});

const timetableSchema = z.object({
  title: z.string().trim().min(2).max(140),
  entryType: z.enum(['CLASS', 'LAB', 'EXAM', 'HOLIDAY', 'SPECIAL']),
  subjectId: z.coerce.number().int().positive().optional().nullable(),
  teacherId: z.coerce.number().int().positive().optional().nullable(),
  classId: z.coerce.number().int().positive().optional().nullable(),
  classroom: z.string().trim().min(1).max(60),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  specificDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  academicWeek: z.coerce.number().int().min(1).max(52).default(12),
  notes: z.string().trim().max(400).optional().nullable(),
});

async function detectTimetableConflict(
  payload: z.infer<typeof timetableSchema>,
  excludeId?: number,
) {
  const existing = await db.select().from(timetableEntries);
  for (const row of existing) {
    if (excludeId && row.id === excludeId) continue;
    const sameDay =
      payload.specificDate && row.specificDate
        ? payload.specificDate === row.specificDate
        : !payload.specificDate && !row.specificDate && row.dayOfWeek === payload.dayOfWeek;
    if (!sameDay) continue;
    if (!timesOverlap(payload.startTime, payload.endTime, row.startTime, row.endTime)) continue;

    if (payload.entryType !== 'HOLIDAY' && row.entryType !== 'HOLIDAY') {
      if (payload.teacherId && row.teacherId === payload.teacherId) {
        return `Teacher conflict: already scheduled for "${row.title}" (${row.startTime}–${row.endTime}).`;
      }
      if (
        payload.classroom.toLowerCase() !== 'online' &&
        row.classroom.toLowerCase() === payload.classroom.toLowerCase()
      ) {
        return `Classroom conflict: ${row.classroom} is booked for "${row.title}" (${row.startTime}–${row.endTime}).`;
      }
      if (payload.classId && row.classId === payload.classId) {
        return `Class conflict: class already has "${row.title}" (${row.startTime}–${row.endTime}).`;
      }
    }
  }
  return null;
}

router.post('/timetable', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.dbUser!;
    const parsed = timetableSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid timetable fields.' });
      return;
    }

    if (timeToMinutes(parsed.data.startTime) >= timeToMinutes(parsed.data.endTime)) {
      res.status(400).json({ error: 'Invalid time range: end time must be after start time.' });
      return;
    }

    const conflictMsg = await detectTimetableConflict(parsed.data);
    if (conflictMsg) {
      res.status(409).json({ error: conflictMsg, conflict: true });
      return;
    }

    const [created] = await db
      .insert(timetableEntries)
      .values({
        ...parsed.data,
        subjectId: parsed.data.subjectId ?? null,
        teacherId: parsed.data.teacherId ?? null,
        classId: parsed.data.classId ?? null,
        specificDate: parsed.data.specificDate ?? null,
        notes: parsed.data.notes ?? null,
        createdById: admin.id,
      })
      .returning();

    if (created.teacherId) {
      await db.insert(notifications).values({
        userId: created.teacherId,
        type: 'TIMETABLE_CHANGE',
        title: 'Timetable Updated',
        message: `Scheduled "${created.title}" in ${created.classroom} (${created.startTime}–${created.endTime}).`,
        link: '/timetable',
      });
    }

    await db.insert(activityLogs).values({
      actorId: admin.id,
      action: 'TIMETABLE_CREATED',
      entityType: 'TIMETABLE',
      entityId: String(created.id),
      details: `Added ${created.entryType}: ${created.title} (${created.startTime}–${created.endTime})`,
    });

    res.status(201).json({ entry: created });
  } catch (error) {
    console.error('Create timetable entry failed:', error);
    res.status(500).json({ error: 'Failed to create timetable entry.' });
  }
});

router.delete('/timetable/:id', async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    await db.delete(timetableEntries).where(eq(timetableEntries.id, id));
    await db.insert(activityLogs).values({
      actorId: req.dbUser!.id,
      action: 'TIMETABLE_DELETED',
      entityType: 'TIMETABLE',
      entityId: String(id),
      details: `Removed timetable entry #${id}`,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete timetable entry failed:', error);
    res.status(500).json({ error: 'Failed to delete timetable entry.' });
  }
});

router.get('/attendance-report', async (req: AuthRequest, res: Response) => {
  try {
    const departmentId = req.query['departmentId'] ? Number(req.query['departmentId']) : null;
    const semester = req.query['semester'] ? Number(req.query['semester']) : null;
    const classId = req.query['classId'] ? Number(req.query['classId']) : null;

    const rows = await db
      .select({
        id: attendanceRecords.id,
        sessionDate: attendanceRecords.sessionDate,
        status: attendanceRecords.status,
        studentId: attendanceRecords.studentId,
        studentName: users.fullName,
        studentIdUsn: users.studentIdUsn,
        classId: attendanceRecords.classId,
        className: academicClasses.name,
        departmentId: academicClasses.departmentId,
        semester: academicClasses.semester,
        subjectName: subjects.name,
      })
      .from(attendanceRecords)
      .leftJoin(users, eq(attendanceRecords.studentId, users.id))
      .leftJoin(academicClasses, eq(attendanceRecords.classId, academicClasses.id))
      .leftJoin(subjects, eq(attendanceRecords.subjectId, subjects.id))
      .orderBy(desc(attendanceRecords.sessionDate));

    const filtered = rows.filter((r) => {
      if (departmentId && r.departmentId !== departmentId) return false;
      if (semester && r.semester !== semester) return false;
      if (classId && r.classId !== classId) return false;
      return true;
    });

    const total = filtered.length;
    const present = filtered.filter((r) => r.status === 'PRESENT').length;
    const late = filtered.filter((r) => r.status === 'LATE').length;
    const absent = filtered.filter((r) => r.status === 'ABSENT').length;

    res.json({
      summary: {
        total,
        present,
        late,
        absent,
        percentage: total > 0 ? Math.round(((present + late) / total) * 100) : 100,
      },
      records: filtered.slice(0, 200),
    });
  } catch (error) {
    console.error('Admin attendance report failed:', error);
    res.status(500).json({ error: 'Failed to generate attendance report.' });
  }
});

router.post('/announcements', async (req: AuthRequest, res: Response) => {
  try {
    const admin = req.dbUser!;
    const schema = z.object({
      title: z.string().trim().min(3).max(160),
      description: z.string().trim().min(5).max(3000),
      category: z.enum(['Academic', 'Examination', 'Event', 'Urgent', 'General']).default('Academic'),
      targetAudience: z.enum(['ALL', 'STUDENTS', 'TEACHERS', 'DEPARTMENT', 'SEMESTER']),
      targetDepartmentId: z.coerce.number().int().positive().optional().nullable(),
      targetSemester: z.coerce.number().int().min(1).max(8).optional().nullable(),
      priority: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
      publishDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement fields.' });
      return;
    }

    const [created] = await db
      .insert(announcements)
      .values({
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        targetAudience: parsed.data.targetAudience,
        targetDepartmentId: parsed.data.targetDepartmentId ?? null,
        targetSemester: parsed.data.targetSemester ?? null,
        priority: parsed.data.priority,
        publishDate: parsed.data.publishDate,
        expiryDate: parsed.data.expiryDate ?? null,
        isPublished: true,
        authorId: admin.id,
      })
      .returning();

    const targetUsers = await db.select().from(users);
    const recipients = targetUsers.filter((u) => {
      if (u.id === admin.id) return false;
      if (parsed.data.targetAudience === 'ALL') return true;
      if (parsed.data.targetAudience === 'STUDENTS' && u.role === 'STUDENT') return true;
      if (parsed.data.targetAudience === 'TEACHERS' && u.role === 'TEACHER') return true;
      if (
        parsed.data.targetAudience === 'DEPARTMENT' &&
        u.departmentId === parsed.data.targetDepartmentId
      )
        return true;
      if (
        parsed.data.targetAudience === 'SEMESTER' &&
        u.semester === parsed.data.targetSemester
      )
        return true;
      return false;
    });

    if (recipients.length > 0) {
      await db.insert(notifications).values(
        recipients.map((r) => ({
          userId: r.id,
          type: 'ANNOUNCEMENT',
          title: parsed.data.title,
          message: parsed.data.description.slice(0, 140),
          link: '/announcements',
        })),
      );
    }

    await db.insert(activityLogs).values({
      actorId: admin.id,
      action: 'ANNOUNCEMENT_PUBLISHED',
      entityType: 'ANNOUNCEMENT',
      entityId: String(created.id),
      details: `Published institutional announcement "${created.title}" to ${created.targetAudience}`,
    });

    res.status(201).json({ announcement: created });
  } catch (error) {
    console.error('Admin announcement failed:', error);
    res.status(500).json({ error: 'Failed to publish announcement.' });
  }
});

router.delete('/announcements/:id', async (req: AuthRequest, res: Response) => {
  try {
    await db.delete(announcements).where(eq(announcements.id, Number(req.params['id'])));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete announcement failed:', error);
    res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

router.get('/activity-logs', async (_req: AuthRequest, res: Response) => {
  try {
    const logs = await db
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        details: activityLogs.details,
        createdAt: activityLogs.createdAt,
        actorName: users.fullName,
        actorEmail: users.email,
        actorRole: users.role,
      })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.actorId, users.id))
      .orderBy(desc(activityLogs.createdAt))
      .limit(100);

    res.json({ logs });
  } catch (error) {
    console.error('Fetch activity logs failed:', error);
    res.status(500).json({ error: 'Failed to load activity logs.' });
  }
});

router.get('/config', async (_req: AuthRequest, res: Response) => {
  try {
    const [cfg] = await db.select().from(institutionConfig).limit(1);
    res.json({ config: cfg ?? null });
  } catch (error) {
    console.error('Get config failed:', error);
    res.status(500).json({ error: 'Failed to load institutional config.' });
  }
});

router.patch('/config', async (req: AuthRequest, res: Response) => {
  try {
    const schema = z.object({
      institutionName: z.string().trim().min(2).max(160).optional(),
      currentAcademicYear: z.string().trim().min(4).max(20).optional(),
      currentAcademicWeek: z.coerce.number().int().min(1).max(52).optional(),
      requireEmailVerification: z.boolean().optional(),
      workingDays: z.array(z.number().int().min(0).max(6)).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid institutional configuration.' });
      return;
    }

    const [existing] = await db.select().from(institutionConfig).limit(1);
    if (!existing) {
      const [created] = await db
        .insert(institutionConfig)
        .values({
          institutionName: parsed.data.institutionName ?? 'RoutineX Academic Institute',
          currentAcademicYear: parsed.data.currentAcademicYear ?? '2026-27',
          currentAcademicWeek: parsed.data.currentAcademicWeek ?? 12,
          requireEmailVerification: parsed.data.requireEmailVerification ?? false,
          workingDays: parsed.data.workingDays ?? [1, 2, 3, 4, 5, 6],
        })
        .returning();
      res.json({ config: created });
      return;
    }

    const [updated] = await db
      .update(institutionConfig)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(institutionConfig.id, existing.id))
      .returning();

    await db.insert(activityLogs).values({
      actorId: req.dbUser!.id,
      action: 'CONFIG_UPDATED',
      entityType: 'CONFIG',
      entityId: String(updated.id),
      details: `Updated institutional configuration (${updated.institutionName}, Week ${updated.currentAcademicWeek})`,
    });

    res.json({ config: updated });
  } catch (error) {
    console.error('Update config failed:', error);
    res.status(500).json({ error: 'Failed to update institutional configuration.' });
  }
});

export default router;
