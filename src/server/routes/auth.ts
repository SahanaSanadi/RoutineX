import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { count, eq, or, asc } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  academicClasses,
  activityLogs,
  departments,
  institutionConfig,
  notifications,
  users,
} from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  hashPassword,
  sanitizeUser,
  signSessionToken,
  verifyPassword,
} from '../../lib/security.ts';
import { ensureBaseCatalogSeeded } from '../../lib/seed.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';

const router = Router();

const studentRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    studentIdUsn: z.string().trim().min(3).max(40),
    departmentId: z.coerce.number().int().positive(),
    semester: z.coerce.number().int().min(1).max(8),
    avatarUrl: z.string().max(400000).optional().nullable(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const teacherRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    departmentId: z.coerce.number().int().positive(),
    subjectSpecialization: z.string().trim().min(2).max(160),
    employeeId: z.string().trim().max(60).optional().nullable(),
    contactInfo: z.string().trim().max(120).optional().nullable(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});

const bootstrapAdminSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    passcode: z.string().optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

router.get('/bootstrap-status', async (_req: Request, res: Response) => {
  try {
    await ensureBaseCatalogSeeded();
    const [adminResult] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'ADMINISTRATOR'));
    const allDepts = await db
      .select()
      .from(departments)
      .where(eq(departments.isActive, true))
      .orderBy(asc(departments.name));
    const allClasses = await db
      .select()
      .from(academicClasses)
      .orderBy(asc(academicClasses.name));
    const [cfg] = await db.select().from(institutionConfig).limit(1);

    res.json({
      hasAdmin: (adminResult?.total ?? 0) > 0,
      requiresEnvPasscode: Boolean(process.env['ROUTINEX_ADMIN_PASSCODE']?.trim()),
      departments: allDepts,
      classes: allClasses,
      institutionConfig: cfg ?? null,
    });
  } catch (error) {
    console.error('Bootstrap status failed:', error);
    res.status(500).json({ error: 'Unable to load platform configuration.' });
  }
});

router.post('/bootstrap-admin', async (req: Request, res: Response) => {
  try {
    const parsed = bootstrapAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
      return;
    }

    const configuredPasscode = process.env['ROUTINEX_ADMIN_PASSCODE']?.trim();
    if (configuredPasscode && parsed.data.passcode !== configuredPasscode) {
      res.status(403).json({ error: 'Invalid administrator setup passcode.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();

    const createdAdmin = await db.transaction(async (tx) => {
      const [existingAdmin] = await tx
        .select({ total: count() })
        .from(users)
        .where(eq(users.role, 'ADMINISTRATOR'));

      if ((existingAdmin?.total ?? 0) > 0) {
        return { error: 'An administrator account has already been provisioned.', status: 403 as const };
      }

      const [existingEmail] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, emailLower))
        .limit(1);

      if (existingEmail) {
        return { error: 'Email address is already registered.', status: 409 as const };
      }

      const [inserted] = await tx
        .insert(users)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          email: emailLower,
          passwordHash: hashPassword(parsed.data.password),
          fullName: parsed.data.fullName,
          role: 'ADMINISTRATOR',
          accountStatus: 'ACTIVE',
          emailVerified: true,
        })
        .returning();

      await tx.insert(activityLogs).values({
        actorId: inserted.id,
        action: 'ADMIN_BOOTSTRAP',
        entityType: 'USER',
        entityId: String(inserted.id),
        details: `Initial administrator account provisioned for ${emailLower}`,
      });

      return { user: inserted };
    });

    if ('error' in createdAdmin || !('user' in createdAdmin) || !createdAdmin.user) {
      res
        .status(('status' in createdAdmin ? createdAdmin.status : undefined) ?? 400)
        .json({ error: ('error' in createdAdmin ? createdAdmin.error : undefined) ?? 'Failed to provision administrator.' });
      return;
    }

    const token = signSessionToken({
      uid: createdAdmin.user.uid,
      userId: createdAdmin.user.id,
      role: createdAdmin.user.role,
    });

    res.status(201).json({
      token,
      user: sanitizeUser(createdAdmin.user),
    });
  } catch (error) {
    console.error('Admin bootstrap failed:', error);
    res.status(500).json({ error: 'Failed to provision administrator account.' });
  }
});

router.post('/register/student', async (req: Request, res: Response) => {
  try {
    await ensureBaseCatalogSeeded();
    const parsed = studentRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();
    const usnUpper = parsed.data.studentIdUsn.toUpperCase();

    const [existingEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, emailLower))
      .limit(1);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const [existingUsn] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.studentIdUsn, usnUpper))
      .limit(1);
    if (existingUsn) {
      res.status(409).json({ error: 'This Student ID / USN is already registered.' });
      return;
    }

    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, parsed.data.departmentId))
      .limit(1);
    if (!dept) {
      res.status(400).json({ error: 'Selected department does not exist.' });
      return;
    }

    const matchingClasses = await db
      .select()
      .from(academicClasses)
      .where(eq(academicClasses.departmentId, parsed.data.departmentId));
    const matchedClass = matchingClasses.find((c) => c.semester === parsed.data.semester) ?? null;

    const [cfg] = await db.select().from(institutionConfig).limit(1);
    const requireVerify = cfg?.requireEmailVerification ?? false;
    const verificationToken = requireVerify ? crypto.randomBytes(24).toString('hex') : null;

    const safeAvatar =
      parsed.data.avatarUrl && parsed.data.avatarUrl.startsWith('data:image/')
        ? parsed.data.avatarUrl
        : null;

    const [created] = await db
      .insert(users)
      .values({
        uid: `local_${crypto.randomUUID()}`,
        email: emailLower,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
        role: 'STUDENT',
        accountStatus: requireVerify ? 'RESTRICTED' : 'ACTIVE',
        emailVerified: !requireVerify,
        emailVerificationToken: verificationToken,
        avatarUrl: safeAvatar,
        studentIdUsn: usnUpper,
        departmentId: parsed.data.departmentId,
        semester: parsed.data.semester,
        classId: matchedClass?.id ?? null,
      })
      .returning();

    await db.insert(notifications).values({
      userId: created.id,
      type: 'WELCOME',
      title: 'Welcome to RoutineX',
      message: `Your student profile (${usnUpper}) is active. Start organizing your daily routines and academic schedule.`,
      link: '/routines',
    });

    const token = requireVerify
      ? null
      : signSessionToken({ uid: created.uid, userId: created.id, role: created.role });

    res.status(201).json({
      requiresVerification: requireVerify,
      message: requireVerify
        ? 'Account created. Please verify your email before signing in.'
        : 'Student registration successful.',
      token,
      user: sanitizeUser(created),
    });
  } catch (error) {
    console.error('Student registration error:', error);
    res.status(500).json({ error: 'Unable to complete student registration.' });
  }
});

router.post('/register/teacher', async (req: Request, res: Response) => {
  try {
    await ensureBaseCatalogSeeded();
    const parsed = teacherRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();

    const [existingEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, emailLower))
      .limit(1);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this official email address already exists.' });
      return;
    }

    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, parsed.data.departmentId))
      .limit(1);
    if (!dept) {
      res.status(400).json({ error: 'Selected department does not exist.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [teacher] = await tx
        .insert(users)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          email: emailLower,
          passwordHash: hashPassword(parsed.data.password),
          fullName: parsed.data.fullName,
          role: 'TEACHER',
          accountStatus: 'RESTRICTED',
          emailVerified: true,
          departmentId: parsed.data.departmentId,
          subjectSpecialization: parsed.data.subjectSpecialization,
          employeeId: parsed.data.employeeId || null,
          contactInfo: parsed.data.contactInfo || null,
          teacherApprovalStatus: 'PENDING',
        })
        .returning();

      const admins = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'ADMINISTRATOR'));

      if (admins.length > 0) {
        await tx.insert(notifications).values(
          admins.map((admin) => ({
            userId: admin.id,
            type: 'TEACHER_REGISTRATION',
            title: 'New Teacher Approval Request',
            message: `${parsed.data.fullName} (${dept.code}) registered as a teacher and is awaiting approval.`,
            link: '/admin/teacher-approvals',
          })),
        );
      }

      await tx.insert(activityLogs).values({
        actorId: teacher.id,
        action: 'TEACHER_REGISTERED',
        entityType: 'USER',
        entityId: String(teacher.id),
        details: `Teacher ${parsed.data.fullName} (${emailLower}) submitted registration for ${dept.name}`,
      });

      return teacher;
    });

    res.status(201).json({
      pendingApproval: true,
      message:
        'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.',
      user: sanitizeUser(created),
    });
  } catch (error) {
    console.error('Teacher registration error:', error);
    res.status(500).json({ error: 'Unable to complete teacher registration.' });
  }
});

router.post('/login', async (req: Request, res: Response) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email address and password.' });
      return;
    }

    const emailLower = parsed.data.email.toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, emailLower))
      .limit(1);

    if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email address or password.' });
      return;
    }

    if (user.accountStatus === 'SUSPENDED') {
      res.status(403).json({ error: 'Your account has been suspended. Contact your administrator.' });
      return;
    }

    if (user.role === 'TEACHER') {
      if (user.teacherApprovalStatus === 'PENDING') {
        res.status(403).json({
          code: 'TEACHER_PENDING',
          error:
            'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.',
        });
        return;
      }
      if (user.teacherApprovalStatus === 'REJECTED') {
        res.status(403).json({
          code: 'TEACHER_REJECTED',
          error: user.rejectionReason
            ? `Your teacher registration was rejected: ${user.rejectionReason}`
            : 'Your teacher registration was rejected by an administrator.',
        });
        return;
      }
      if (user.teacherApprovalStatus !== 'APPROVED' || user.accountStatus !== 'ACTIVE') {
        res.status(403).json({ error: 'Teacher account access is currently restricted.' });
        return;
      }
    }

    const token = signSessionToken(
      { uid: user.uid, userId: user.id, role: user.role },
      parsed.data.rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24,
    );

    if (parsed.data.rememberMe) {
      res.setHeader(
        'Set-Cookie',
        `routinex_session=${encodeURIComponent(token)}; Path=/; Max-Age=${60 * 60 * 24 * 30}; HttpOnly; Secure; SameSite=None; Partitioned`,
      );
    }

    res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Authentication service failed. Please try again.' });
  }
});

router.post('/google', async (req: Request, res: Response) => {
  try {
    await ensureBaseCatalogSeeded();
    const authHeader = req.headers.authorization;
    const idToken =
      authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : req.body?.idToken;

    if (!idToken || typeof idToken !== 'string') {
      res.status(401).json({ error: 'Missing Google authentication token.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const emailLower = (decoded.email ?? '').toLowerCase();

    const conditions = [eq(users.uid, decoded.uid)];
    if (emailLower) {
      conditions.push(eq(users.email, emailLower));
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(conditions.length > 1 ? or(...conditions) : conditions[0])
      .limit(1);

    if (!existing) {
      res.json({
        needsOnboarding: true,
        firebaseUser: {
          uid: decoded.uid,
          email: emailLower,
          fullName: decoded.name ?? emailLower.split('@')[0] ?? 'RoutineX User',
          avatarUrl: decoded.picture ?? null,
        },
      });
      return;
    }

    // Link Firebase UID if registered previously via email
    let activeUser = existing;
    if (existing.uid !== decoded.uid) {
      const [updated] = await db
        .update(users)
        .set({ uid: decoded.uid, emailVerified: true, updatedAt: new Date() })
        .where(eq(users.id, existing.id))
        .returning();
      if (updated) activeUser = updated;
    }

    if (activeUser.accountStatus === 'SUSPENDED') {
      res.status(403).json({ error: 'Your account has been suspended.' });
      return;
    }

    if (activeUser.role === 'TEACHER') {
      if (activeUser.teacherApprovalStatus === 'PENDING') {
        res.status(403).json({
          code: 'TEACHER_PENDING',
          error:
            'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.',
        });
        return;
      }
      if (activeUser.teacherApprovalStatus === 'REJECTED') {
        res.status(403).json({
          code: 'TEACHER_REJECTED',
          error: activeUser.rejectionReason
            ? `Your teacher registration was rejected: ${activeUser.rejectionReason}`
            : 'Your teacher registration was rejected by an administrator.',
        });
        return;
      }
    }

    res.json({
      needsOnboarding: false,
      user: sanitizeUser(activeUser),
    });
  } catch (error) {
    console.error('Google sign-in verification failed:', error);
    res.status(401).json({ error: 'Google sign-in verification failed.' });
  }
});

router.post('/google/complete', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    const idToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!idToken) {
      res.status(401).json({ error: 'Missing Firebase token.' });
      return;
    }
    const decoded = await adminAuth.verifyIdToken(idToken);
    const emailLower = (decoded.email ?? '').toLowerCase();
    if (!emailLower) {
      res.status(400).json({ error: 'Google account must provide an email address.' });
      return;
    }

    const role = req.body?.role;
    if (role !== 'STUDENT' && role !== 'TEACHER') {
      res.status(400).json({ error: 'Only Student or Teacher registration is permitted.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, decoded.uid), eq(users.email, emailLower)))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'Profile already exists for this account.' });
      return;
    }

    if (role === 'STUDENT') {
      const studentIdUsn = String(req.body?.studentIdUsn ?? '').trim().toUpperCase();
      const departmentId = Number(req.body?.departmentId);
      const semester = Number(req.body?.semester);
      if (studentIdUsn.length < 3 || !departmentId || semester < 1 || semester > 8) {
        res.status(400).json({ error: 'Valid Student ID, department, and semester are required.' });
        return;
      }

      const [existingUsn] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.studentIdUsn, studentIdUsn))
        .limit(1);
      if (existingUsn) {
        res.status(409).json({ error: 'This Student ID / USN is already registered.' });
        return;
      }

      const matchingClasses = await db
        .select()
        .from(academicClasses)
        .where(eq(academicClasses.departmentId, departmentId));
      const matchedClass = matchingClasses.find((c) => c.semester === semester) ?? null;

      const [created] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email: emailLower,
          fullName: String(req.body?.fullName || decoded.name || 'Student').trim(),
          role: 'STUDENT',
          accountStatus: 'ACTIVE',
          emailVerified: true,
          avatarUrl: decoded.picture ?? null,
          studentIdUsn,
          departmentId,
          semester,
          classId: matchedClass?.id ?? null,
        })
        .returning();

      res.status(201).json({ user: sanitizeUser(created) });
      return;
    }

    const departmentId = Number(req.body?.departmentId);
    const subjectSpecialization = String(req.body?.subjectSpecialization ?? '').trim();
    if (!departmentId || subjectSpecialization.length < 2) {
      res.status(400).json({ error: 'Department and subject specialization are required.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [teacher] = await tx
        .insert(users)
        .values({
          uid: decoded.uid,
          email: emailLower,
          fullName: String(req.body?.fullName || decoded.name || 'Teacher').trim(),
          role: 'TEACHER',
          accountStatus: 'RESTRICTED',
          emailVerified: true,
          avatarUrl: decoded.picture ?? null,
          departmentId,
          subjectSpecialization,
          employeeId: req.body?.employeeId ? String(req.body.employeeId).trim() : null,
          contactInfo: req.body?.contactInfo ? String(req.body.contactInfo).trim() : null,
          teacherApprovalStatus: 'PENDING',
        })
        .returning();

      const admins = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'ADMINISTRATOR'));
      if (admins.length > 0) {
        await tx.insert(notifications).values(
          admins.map((admin) => ({
            userId: admin.id,
            type: 'TEACHER_REGISTRATION',
            title: 'New Teacher Approval Request',
            message: `${teacher.fullName} submitted a teacher registration request.`,
            link: '/admin/teacher-approvals',
          })),
        );
      }

      return teacher;
    });

    res.status(201).json({
      pendingApproval: true,
      message:
        'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.',
      user: sanitizeUser(created),
    });
  } catch (error) {
    console.error('Google profile completion failed:', error);
    res.status(500).json({ error: 'Unable to complete registration.' });
  }
});

router.post('/forgot-password', async (req: Request, res: Response) => {
  try {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email address is required.' });
      return;
    }

    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (user) {
      const token = crypto.randomBytes(24).toString('hex');
      await db
        .update(users)
        .set({
          passwordResetToken: token,
          passwordResetExpiresAt: new Date(Date.now() + 3600 * 1000),
        })
        .where(eq(users.id, user.id));
    }

    res.json({
      message:
        'Your password reset request has been recorded. External email delivery is not configured in this environment—please contact your institution administrator or sign in with Google.',
    });
  } catch (error) {
    console.error('Forgot password failed:', error);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

router.post('/logout', (_req: Request, res: Response) => {
  res.setHeader(
    'Set-Cookie',
    'routinex_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned',
  );
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    let department = null;
    if (user.departmentId) {
      const [dept] = await db
        .select()
        .from(departments)
        .where(eq(departments.id, user.departmentId))
        .limit(1);
      department = dept ?? null;
    }
    let academicClass = null;
    if (user.classId) {
      const [cls] = await db
        .select()
        .from(academicClasses)
        .where(eq(academicClasses.id, user.classId))
        .limit(1);
      academicClass = cls ?? null;
    }
    const [cfg] = await db.select().from(institutionConfig).limit(1);

    res.json({
      user: sanitizeUser(user),
      department,
      academicClass,
      institutionConfig: cfg ?? null,
    });
  } catch (error) {
    console.error('Fetch current user failed:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.patch('/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.dbUser!;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      contactInfo: z.string().trim().max(120).optional().nullable(),
      avatarUrl: z.string().max(400000).optional().nullable(),
      sidebarCollapsed: z.boolean().optional(),
      notificationPrefs: z
        .object({
          emailAlerts: z.boolean(),
          routineReminders: z.boolean(),
          assignmentDeadlines: z.boolean(),
          announcements: z.boolean(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update.' });
      return;
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.fullName !== undefined) updates['fullName'] = parsed.data.fullName;
    if (parsed.data.contactInfo !== undefined) updates['contactInfo'] = parsed.data.contactInfo;
    if (parsed.data.sidebarCollapsed !== undefined) {
      updates['sidebarCollapsed'] = parsed.data.sidebarCollapsed;
    }
    if (parsed.data.notificationPrefs !== undefined) {
      updates['notificationPrefs'] = parsed.data.notificationPrefs;
    }
    if (parsed.data.avatarUrl !== undefined) {
      if (parsed.data.avatarUrl === null || parsed.data.avatarUrl.startsWith('data:image/') || parsed.data.avatarUrl.startsWith('https://')) {
        updates['avatarUrl'] = parsed.data.avatarUrl;
      }
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('Update profile failed:', error);
    res.status(500).json({ error: 'Unable to update profile.' });
  }
});

export default router;
