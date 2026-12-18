import { Router, type Response } from 'express';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicClasses,
  activityLogs,
  announcements,
  assignments,
  attendanceRecords,
  departments,
  notifications,
  subjects,
  submissions,
  timetableEntries,
  users,
} from '../../db/schema.ts';
import { getUserDailyStreak, sanitizeDateParam } from '../../lib/streak.ts';
import { uploadMiddleware } from '../../lib/uploads.ts';
import {
  requireApprovedTeacher,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requireApprovedTeacher);

async function getTeacherAuthorizedScope(teacherId: number) {
  const teacherSubjects = await db
    .select({
      id: subjects.id,
      name: subjects.name,
      code: subjects.code,
      departmentId: subjects.departmentId,
      departmentName: departments.name,
      semester: subjects.semester,
      subjectType: subjects.subjectType,
      credits: subjects.credits,
      classId: subjects.classId,
    })
    .from(subjects)
    .leftJoin(departments, eq(subjects.departmentId, departments.id))
    .where(and(eq(subjects.teacherId, teacherId), eq(subjects.isArchived, false)));

  const teacherTimetable = await db
    .select()
    .from(timetableEntries)
    .where(eq(timetableEntries.teacherId, teacherId));

  const classIdSet = new Set<number>();
  for (const s of teacherSubjects) {
    if (s.classId) classIdSet.add(s.classId);
  }
  for (const t of teacherTimetable) {
    if (t.classId) classIdSet.add(t.classId);
  }
  const classIds = Array.from(classIdSet);

  const authorizedClasses =
    classIds.length > 0
      ? await db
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
          .where(inArray(academicClasses.id, classIds))
      : [];

  return { teacherSubjects, authorizedClasses, classIds };
}

router.get('/dashboard', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const todayDow = today.getDay();

    const { teacherSubjects, authorizedClasses } = await getTeacherAuthorizedScope(teacher.id);

    const schedule = await db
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
        className: academicClasses.name,
      })
      .from(timetableEntries)
      .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .leftJoin(academicClasses, eq(timetableEntries.classId, academicClasses.id))
      .where(eq(timetableEntries.teacherId, teacher.id))
      .orderBy(asc(timetableEntries.startTime));

    const todaysLectures = schedule.filter(
      (s) => s.specificDate === todayStr || (!s.specificDate && s.dayOfWeek === todayDow),
    );

    const myAssignments = await db
      .select()
      .from(assignments)
      .where(eq(assignments.teacherId, teacher.id));

    const assignmentIds = myAssignments.map((a) => a.id);
    const allSubs =
      assignmentIds.length > 0
        ? await db
            .select()
            .from(submissions)
            .where(inArray(submissions.assignmentId, assignmentIds))
        : [];

    const ungradedSubmissions = allSubs.filter((s) => s.status !== 'GRADED').length;

    const attRecords = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.teacherId, teacher.id));
    const attPresent = attRecords.filter(
      (r) => r.status === 'PRESENT' || r.status === 'LATE',
    ).length;
    const attendanceRate =
      attRecords.length > 0 ? Math.round((attPresent / attRecords.length) * 100) : 100;

    const streak = await getUserDailyStreak(teacher.id, sanitizeDateParam(req.query['date']));

    res.json({
      cards: {
        assignedClassesCount: authorizedClasses.length,
        assignedSubjectsCount: teacherSubjects.length,
        todaysLecturesCount: todaysLectures.length,
        activeAssignmentsCount: myAssignments.length,
        totalSubmissionsCount: allSubs.length,
        ungradedSubmissionsCount: ungradedSubmissions,
        attendanceRate,
      },
      streak,
      todaysLectures,
      recentAssignments: myAssignments.slice(0, 5),
      authorizedClasses,
      teacherSubjects,
    });
  } catch (error) {
    console.error('Teacher dashboard failed:', error);
    res.status(500).json({ error: 'Failed to load teacher dashboard.' });
  }
});

router.get('/classes', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const { authorizedClasses, classIds, teacherSubjects } = await getTeacherAuthorizedScope(
      teacher.id,
    );

    const enrolledStudents =
      classIds.length > 0
        ? await db
            .select({
              id: users.id,
              fullName: users.fullName,
              email: users.email,
              studentIdUsn: users.studentIdUsn,
              classId: users.classId,
              semester: users.semester,
              avatarUrl: users.avatarUrl,
            })
            .from(users)
            .where(and(eq(users.role, 'STUDENT'), inArray(users.classId, classIds)))
            .orderBy(asc(users.fullName))
        : [];

    res.json({
      classes: authorizedClasses.map((cls) => ({
        ...cls,
        subjects: teacherSubjects.filter((s) => s.classId === cls.id),
        students: enrolledStudents.filter((st) => st.classId === cls.id),
      })),
    });
  } catch (error) {
    console.error('Teacher classes failed:', error);
    res.status(500).json({ error: 'Failed to load assigned classes.' });
  }
});

router.get('/subjects', async (req: AuthRequest, res: Response) => {
  try {
    const { teacherSubjects, authorizedClasses } = await getTeacherAuthorizedScope(req.dbUser!.id);
    const classMap = new Map(authorizedClasses.map((c) => [c.id, c]));
    res.json({
      subjects: teacherSubjects.map((s) => ({
        ...s,
        className: s.classId ? classMap.get(s.classId)?.name ?? null : null,
      })),
    });
  } catch (error) {
    console.error('Teacher subjects failed:', error);
    res.status(500).json({ error: 'Failed to load assigned subjects.' });
  }
});

router.get('/timetable', async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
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
        subjectName: subjects.name,
        subjectCode: subjects.code,
        className: academicClasses.name,
        departmentName: departments.name,
      })
      .from(timetableEntries)
      .leftJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
      .leftJoin(academicClasses, eq(timetableEntries.classId, academicClasses.id))
      .leftJoin(departments, eq(academicClasses.departmentId, departments.id))
      .where(eq(timetableEntries.teacherId, req.dbUser!.id))
      .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.startTime));

    res.json({ entries: rows });
  } catch (error) {
    console.error('Teacher timetable failed:', error);
    res.status(500).json({ error: 'Failed to load teaching timetable.' });
  }
});

router.get('/assignments', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const rows = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        instructions: assignments.instructions,
        subjectId: assignments.subjectId,
        classId: assignments.classId,
        issueDate: assignments.issueDate,
        dueDate: assignments.dueDate,
        maxMarks: assignments.maxMarks,
        attachmentName: assignments.attachmentName,
        attachmentUrl: assignments.attachmentUrl,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        className: academicClasses.name,
        createdAt: assignments.createdAt,
      })
      .from(assignments)
      .leftJoin(subjects, eq(assignments.subjectId, subjects.id))
      .leftJoin(academicClasses, eq(assignments.classId, academicClasses.id))
      .where(eq(assignments.teacherId, teacher.id))
      .orderBy(desc(assignments.createdAt));

    const assignIds = rows.map((r) => r.id);
    const allSubs =
      assignIds.length > 0
        ? await db
            .select()
            .from(submissions)
            .where(inArray(submissions.assignmentId, assignIds))
        : [];

    res.json({
      assignments: rows.map((a) => {
        const subs = allSubs.filter((s) => s.assignmentId === a.id);
        return {
          ...a,
          submissionCount: subs.length,
          gradedCount: subs.filter((s) => s.status === 'GRADED').length,
        };
      }),
    });
  } catch (error) {
    console.error('Teacher assignments failed:', error);
    res.status(500).json({ error: 'Failed to load assignments.' });
  }
});

router.post(
  '/assignments',
  uploadMiddleware.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      const teacher = req.dbUser!;
      const schema = z.object({
        title: z.string().trim().min(2).max(160),
        instructions: z.string().trim().min(4).max(3000),
        subjectId: z.coerce.number().int().positive(),
        classId: z.coerce.number().int().positive(),
        issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        dueDate: z.string().min(10).max(20),
        maxMarks: z.coerce.number().int().min(1).max(1000).default(100),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid assignment fields.' });
        return;
      }

      const { teacherSubjects, classIds } = await getTeacherAuthorizedScope(teacher.id);
      const ownsSubject = teacherSubjects.some((s) => s.id === parsed.data.subjectId);
      const ownsClass = classIds.includes(parsed.data.classId);
      if (!ownsSubject || !ownsClass) {
        res.status(403).json({ error: 'You can only create assignments for your assigned subjects and classes.' });
        return;
      }

      const file = req.file;
      const [created] = await db
        .insert(assignments)
        .values({
          title: parsed.data.title,
          instructions: parsed.data.instructions,
          subjectId: parsed.data.subjectId,
          classId: parsed.data.classId,
          teacherId: teacher.id,
          issueDate: parsed.data.issueDate,
          dueDate: parsed.data.dueDate,
          maxMarks: parsed.data.maxMarks,
          attachmentName: file?.originalname ?? null,
          attachmentUrl: file ? `/api/uploads/${file.filename}` : null,
        })
        .returning();

      const classStudents = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'STUDENT'), eq(users.classId, parsed.data.classId)));

      if (classStudents.length > 0) {
        await db.insert(notifications).values(
          classStudents.map((st) => ({
            userId: st.id,
            type: 'NEW_ASSIGNMENT',
            title: 'New Assignment Posted',
            message: `${parsed.data.title} is due on ${parsed.data.dueDate.replace('T', ' ')}.`,
            link: '/assignments',
          })),
        );
      }

      res.status(201).json({ assignment: created });
    } catch (error) {
      console.error('Create assignment failed:', error);
      res.status(500).json({ error: 'Failed to create assignment.' });
    }
  },
);

router.delete('/assignments/:id', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const id = Number(req.params['id']);
    await db
      .delete(assignments)
      .where(and(eq(assignments.id, id), eq(assignments.teacherId, teacher.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete assignment failed:', error);
    res.status(500).json({ error: 'Failed to delete assignment.' });
  }
});

router.get('/assignments/:id/submissions', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const assignmentId = Number(req.params['id']);
    const [assign] = await db
      .select()
      .from(assignments)
      .where(and(eq(assignments.id, assignmentId), eq(assignments.teacherId, teacher.id)))
      .limit(1);
    if (!assign) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }

    const students = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        studentIdUsn: users.studentIdUsn,
      })
      .from(users)
      .where(and(eq(users.role, 'STUDENT'), eq(users.classId, assign.classId)))
      .orderBy(asc(users.fullName));

    const subs = await db
      .select()
      .from(submissions)
      .where(eq(submissions.assignmentId, assignmentId));
    const subMap = new Map(subs.map((s) => [s.studentId, s]));

    res.json({
      assignment: assign,
      submissions: students.map((st) => {
        const sub = subMap.get(st.id) ?? null;
        return {
          student: st,
          submission: sub,
          status: sub ? sub.status : 'NOT SUBMITTED',
        };
      }),
    });
  } catch (error) {
    console.error('Fetch submissions failed:', error);
    res.status(500).json({ error: 'Failed to load student submissions.' });
  }
});

router.patch('/submissions/:id/grade', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const submissionId = Number(req.params['id']);
    const schema = z.object({
      marks: z.coerce.number().int().min(0).max(1000),
      feedback: z.string().trim().max(1000).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid marks are required.' });
      return;
    }

    const [sub] = await db
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId))
      .limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const [assign] = await db
      .select()
      .from(assignments)
      .where(and(eq(assignments.id, sub.assignmentId), eq(assignments.teacherId, teacher.id)))
      .limit(1);
    if (!assign) {
      res.status(403).json({ error: 'Forbidden: You do not own this assignment.' });
      return;
    }

    if (parsed.data.marks > assign.maxMarks) {
      res.status(400).json({ error: `Marks cannot exceed maximum marks (${assign.maxMarks}).` });
      return;
    }

    const [updated] = await db
      .update(submissions)
      .set({
        marks: parsed.data.marks,
        feedback: parsed.data.feedback ?? null,
        status: 'GRADED',
        gradedAt: new Date(),
        gradedById: teacher.id,
      })
      .where(eq(submissions.id, submissionId))
      .returning();

    await db.insert(notifications).values({
      userId: sub.studentId,
      type: 'ASSIGNMENT_GRADED',
      title: 'Assignment Graded',
      message: `Your submission for "${assign.title}" received ${parsed.data.marks}/${assign.maxMarks}.`,
      link: '/assignments',
    });

    res.json({ submission: updated });
  } catch (error) {
    console.error('Grade submission failed:', error);
    res.status(500).json({ error: 'Failed to save grade.' });
  }
});

router.get('/attendance', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const classId = Number(req.query['classId']);
    const subjectId = Number(req.query['subjectId']);
    const sessionDate = String(req.query['sessionDate'] || '');

    if (!classId || !subjectId || !/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)) {
      res.status(400).json({ error: 'Valid classId, subjectId, and sessionDate are required.' });
      return;
    }

    const { classIds, teacherSubjects } = await getTeacherAuthorizedScope(teacher.id);
    if (!classIds.includes(classId) || !teacherSubjects.some((s) => s.id === subjectId)) {
      res.status(403).json({ error: 'Access restricted to your assigned classes and subjects.' });
      return;
    }

    const students = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        studentIdUsn: users.studentIdUsn,
        email: users.email,
      })
      .from(users)
      .where(and(eq(users.role, 'STUDENT'), eq(users.classId, classId)))
      .orderBy(asc(users.fullName));

    const existing = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.classId, classId),
          eq(attendanceRecords.subjectId, subjectId),
          eq(attendanceRecords.sessionDate, sessionDate),
        ),
      );
    const recordMap = new Map(existing.map((r) => [r.studentId, r]));

    res.json({
      students: students.map((st) => {
        const rec = recordMap.get(st.id);
        return {
          ...st,
          status: rec?.status ?? 'PRESENT',
          remarks: rec?.remarks ?? '',
          isSaved: Boolean(rec),
        };
      }),
    });
  } catch (error) {
    console.error('Load attendance sheet failed:', error);
    res.status(500).json({ error: 'Failed to load attendance sheet.' });
  }
});

router.post('/attendance', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const schema = z.object({
      classId: z.coerce.number().int().positive(),
      subjectId: z.coerce.number().int().positive(),
      sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      entries: z
        .array(
          z.object({
            studentId: z.coerce.number().int().positive(),
            status: z.enum(['PRESENT', 'ABSENT', 'LATE']),
            remarks: z.string().max(250).optional().nullable(),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid attendance payload.' });
      return;
    }

    const { classIds, teacherSubjects } = await getTeacherAuthorizedScope(teacher.id);
    if (
      !classIds.includes(parsed.data.classId) ||
      !teacherSubjects.some((s) => s.id === parsed.data.subjectId)
    ) {
      res.status(403).json({ error: 'Unauthorized class or subject.' });
      return;
    }

    await db.transaction(async (tx) => {
      for (const entry of parsed.data.entries) {
        await tx
          .insert(attendanceRecords)
          .values({
            studentId: entry.studentId,
            classId: parsed.data.classId,
            subjectId: parsed.data.subjectId,
            teacherId: teacher.id,
            sessionDate: parsed.data.sessionDate,
            status: entry.status,
            remarks: entry.remarks ?? null,
            updatedById: teacher.id,
          })
          .onConflictDoUpdate({
            target: [
              attendanceRecords.studentId,
              attendanceRecords.classId,
              attendanceRecords.subjectId,
              attendanceRecords.sessionDate,
            ],
            set: {
              status: entry.status,
              remarks: entry.remarks ?? null,
              updatedById: teacher.id,
              updatedAt: new Date(),
            },
          });
      }

      await tx.insert(activityLogs).values({
        actorId: teacher.id,
        action: 'ATTENDANCE_SAVED',
        entityType: 'ATTENDANCE',
        entityId: `${parsed.data.classId}:${parsed.data.subjectId}:${parsed.data.sessionDate}`,
        details: `Saved attendance for ${parsed.data.entries.length} students on ${parsed.data.sessionDate}`,
      });
    });

    res.json({ ok: true, count: parsed.data.entries.length });
  } catch (error) {
    console.error('Save attendance failed:', error);
    res.status(500).json({ error: 'Failed to save attendance.' });
  }
});

router.get('/attendance/history', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const rows = await db
      .select({
        id: attendanceRecords.id,
        sessionDate: attendanceRecords.sessionDate,
        status: attendanceRecords.status,
        studentName: users.fullName,
        studentIdUsn: users.studentIdUsn,
        subjectName: subjects.name,
        className: academicClasses.name,
      })
      .from(attendanceRecords)
      .leftJoin(users, eq(attendanceRecords.studentId, users.id))
      .leftJoin(subjects, eq(attendanceRecords.subjectId, subjects.id))
      .leftJoin(academicClasses, eq(attendanceRecords.classId, academicClasses.id))
      .where(eq(attendanceRecords.teacherId, teacher.id))
      .orderBy(desc(attendanceRecords.sessionDate))
      .limit(120);

    res.json({ history: rows });
  } catch (error) {
    console.error('Attendance history failed:', error);
    res.status(500).json({ error: 'Failed to load attendance history.' });
  }
});

router.get('/student-progress', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const { classIds } = await getTeacherAuthorizedScope(teacher.id);
    if (classIds.length === 0) {
      res.json({ progress: [] });
      return;
    }

    const students = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        studentIdUsn: users.studentIdUsn,
        classId: users.classId,
      })
      .from(users)
      .where(and(eq(users.role, 'STUDENT'), inArray(users.classId, classIds)))
      .orderBy(asc(users.fullName));

    const teacherAssignments = await db
      .select()
      .from(assignments)
      .where(eq(assignments.teacherId, teacher.id));
    const assignIds = teacherAssignments.map((a) => a.id);
    const allSubs =
      assignIds.length > 0
        ? await db
            .select()
            .from(submissions)
            .where(inArray(submissions.assignmentId, assignIds))
        : [];

    const attRows = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.teacherId, teacher.id));

    const progress = students.map((st) => {
      const stAtt = attRows.filter((r) => r.studentId === st.id);
      const stPresent = stAtt.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
      const attendancePct = stAtt.length > 0 ? Math.round((stPresent / stAtt.length) * 100) : 100;

      const classAssigns = teacherAssignments.filter((a) => a.classId === st.classId);
      const stSubs = allSubs.filter((s) => s.studentId === st.id);
      const graded = stSubs.filter((s) => s.status === 'GRADED' && s.marks !== null);
      const avgScore =
        graded.length > 0
          ? Math.round(
              graded.reduce((sum, s) => {
                const a = classAssigns.find((x) => x.id === s.assignmentId);
                return sum + ((s.marks ?? 0) / (a?.maxMarks || 100)) * 100;
              }, 0) / graded.length,
            )
          : null;

      return {
        studentId: st.id,
        fullName: st.fullName,
        studentIdUsn: st.studentIdUsn,
        classId: st.classId,
        attendancePct,
        submissionsCount: stSubs.length,
        totalAssignments: classAssigns.length,
        averageGradePct: avgScore,
      };
    });

    res.json({ progress });
  } catch (error) {
    console.error('Teacher student progress failed:', error);
    res.status(500).json({ error: 'Failed to load student progress.' });
  }
});

router.post('/announcements', async (req: AuthRequest, res: Response) => {
  try {
    const teacher = req.dbUser!;
    const schema = z.object({
      title: z.string().trim().min(3).max(160),
      description: z.string().trim().min(5).max(3000),
      category: z.enum(['Academic', 'Examination', 'Event', 'Urgent', 'General']).default('Academic'),
      targetClassId: z.coerce.number().int().positive(),
      priority: z.enum(['LOW', 'NORMAL', 'HIGH']).default('NORMAL'),
      publishDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement fields.' });
      return;
    }

    const { classIds } = await getTeacherAuthorizedScope(teacher.id);
    if (!classIds.includes(parsed.data.targetClassId)) {
      res.status(403).json({ error: 'Teachers can only publish announcements to their assigned classes.' });
      return;
    }

    const [created] = await db
      .insert(announcements)
      .values({
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        targetAudience: 'CLASS',
        targetClassId: parsed.data.targetClassId,
        priority: parsed.data.priority,
        publishDate: parsed.data.publishDate,
        expiryDate: parsed.data.expiryDate ?? null,
        isPublished: true,
        authorId: teacher.id,
      })
      .returning();

    const students = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'STUDENT'), eq(users.classId, parsed.data.targetClassId)));

    if (students.length > 0) {
      await db.insert(notifications).values(
        students.map((s) => ({
          userId: s.id,
          type: 'ANNOUNCEMENT',
          title: `Class Announcement: ${parsed.data.title}`,
          message: parsed.data.description.slice(0, 140),
          link: '/announcements',
        })),
      );
    }

    res.status(201).json({ announcement: created });
  } catch (error) {
    console.error('Teacher announcement failed:', error);
    res.status(500).json({ error: 'Failed to publish announcement.' });
  }
});

export default router;
