import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { RoutineXLogo } from '../ui/Primitives.tsx';

type AuthView = 'login' | 'register-student' | 'register-teacher' | 'forgot' | 'bootstrap-admin';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional(),
});

const studentSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required.'),
    email: z.string().email('Valid email is required.'),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string().min(8, 'Please confirm your password.'),
    studentIdUsn: z.string().min(3, 'Student ID / USN is required.'),
    departmentId: z.coerce.number().int().positive('Select a department.'),
    semester: z.coerce.number().int().min(1).max(8),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const teacherSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required.'),
    email: z.string().email('Official email is required.'),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string().min(8, 'Please confirm your password.'),
    departmentId: z.coerce.number().int().positive('Select a department.'),
    subjectSpecialization: z.string().min(2, 'Subject specialization is required.'),
    employeeId: z.string().optional(),
    contactInfo: z.string().optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

const adminBootstrapSchema = z
  .object({
    fullName: z.string().min(2, 'Administrator name is required.'),
    email: z.string().email('Valid email is required.'),
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string().min(8, 'Please confirm your password.'),
    passcode: z.string().optional(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export function AuthPortal() {
  const {
    departments,
    hasAdmin,
    requiresEnvPasscode,
    loginWithEmail,
    loginWithGooglePopup,
    setSessionFromToken,
    googleOnboarding,
    clearGoogleOnboarding,
    refreshProfile,
    logout,
  } = useAuth();
  const { showToast } = useToast();

  const [view, setView] = useState<AuthView>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [teacherPendingMsg, setTeacherPendingMsg] = useState<string | null>(null);
  const [forgotSentMsg, setForgotSentMsg] = useState<string | null>(null);
  const [forgotEmail, setForgotEmail] = useState('');
  const [studentAvatar, setStudentAvatar] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Google Onboarding state
  const [googleRole, setGoogleRole] = useState<'STUDENT' | 'TEACHER'>('STUDENT');
  const [gStudentId, setGStudentId] = useState('');
  const [gDeptId, setGDeptId] = useState<number>(departments[0]?.id ?? 1);
  const [gSemester, setGSemester] = useState<number>(4);
  const [gSpec, setGSpec] = useState('');
  const [gEmpId, setGEmpId] = useState('');
  const [gContact, setGContact] = useState('');

  const loginForm = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: false },
  });

  const studentForm = useForm({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      studentIdUsn: '',
      departmentId: departments[0]?.id ?? 1,
      semester: 4,
    },
  });

  const teacherForm = useForm({
    resolver: zodResolver(teacherSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      departmentId: departments[0]?.id ?? 1,
      subjectSpecialization: '',
      employeeId: '',
      contactInfo: '',
    },
  });

  const adminForm = useForm({
    resolver: zodResolver(adminBootstrapSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
      passcode: '',
    },
  });

  useEffect(() => {
    const firstDept = departments[0]?.id;
    if (!firstDept) return;
    setGDeptId((prev) => (departments.some((d) => d.id === prev) ? prev : firstDept));
    studentForm.setValue('departmentId', firstDept);
    teacherForm.setValue('departmentId', firstDept);
  }, [departments, studentForm, teacherForm]);

  const handleLogin = loginForm.handleSubmit(async (values) => {
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await loginWithEmail(values.email, values.password, values.rememberMe);
      if (!res.ok) {
        setAuthError(res.error || 'Sign in failed.');
      } else {
        showToast('Signed in', 'Welcome back to RoutineX.', 'success');
      }
    } finally {
      setSubmitting(false);
    }
  });

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await loginWithGooglePopup();
      if (!res.ok) {
        setAuthError(res.error || 'Google sign-in failed.');
      } else if (!res.needsOnboarding) {
        showToast('Signed in with Google', 'Welcome to RoutineX.', 'success');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300 * 1024) {
      showToast('Image too large', 'Please choose an image under 300 KB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setStudentAvatar(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleStudentRegister = studentForm.handleSubmit(async (values) => {
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, avatarUrl: studentAvatar }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Student registration failed.');
        return;
      }
      if (data.token && data.user) {
        await setSessionFromToken(data.token, data.user);
        showToast('Registration complete', 'Your student dashboard is ready.', 'success');
      } else {
        showToast('Account created', data.message, 'info');
        setView('login');
      }
    } finally {
      setSubmitting(false);
    }
  });

  const handleTeacherRegister = teacherForm.handleSubmit(async (values) => {
    setAuthError(null);
    setTeacherPendingMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Teacher registration failed.');
        return;
      }
      setTeacherPendingMsg(
        data.message ||
          'Your registration is awaiting administrator approval. You will receive a notification after your account has been reviewed.',
      );
      teacherForm.reset();
    } finally {
      setSubmitting(false);
    }
  });

  const handleBootstrapAdmin = adminForm.handleSubmit(async (values) => {
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Failed to provision administrator.');
        return;
      }
      await setSessionFromToken(data.token, data.user);
      showToast('Administrator provisioned', 'Your RoutineX admin console is active.', 'success');
    } finally {
      setSubmitting(false);
    }
  });

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setForgotSentMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Request failed.');
      } else {
        setForgotSentMsg(data.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleOnboarding) return;
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/google/complete', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${googleOnboarding.idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: googleRole,
          fullName: googleOnboarding.fullName,
          departmentId: gDeptId || departments[0]?.id,
          studentIdUsn: gStudentId,
          semester: gSemester,
          subjectSpecialization: gSpec,
          employeeId: gEmpId,
          contactInfo: gContact,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Failed to complete registration.');
        return;
      }
      if (data.pendingApproval) {
        await logout();
        setTeacherPendingMsg(data.message);
        setView('register-teacher');
        return;
      }
      clearGoogleOnboarding();
      await refreshProfile();
      showToast('Profile completed', 'Welcome to RoutineX.', 'success');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3EFFB] flex flex-col lg:flex-row">
      {/* Left Institutional Brand Panel */}
      <div className="lg:w-[44%] bg-[#392568] text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <RoutineXLogo dark />
          <p className="text-sm text-[#B9A4E8] mt-3 font-medium">Learn. Organize. Progress.</p>
        </div>

        <div className="my-10 space-y-6 max-w-md">
          <h1 className="text-3xl lg:text-4xl font-bold leading-tight text-white [text-wrap:balance]">
            Academic clarity meets daily personal discipline.
          </h1>
          <p className="text-sm text-[#B9A4E8]/90 leading-relaxed">
            RoutineX brings together institutional timetables, coursework deadlines, attendance
            tracking, and personal study routines in a single role-secured workspace.
          </p>

          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-start gap-3">
              <CalendarCheck className="w-5 h-5 text-[#B9A4E8] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Unified Schedule & Routines</p>
                <p className="text-xs text-[#B9A4E8]/80">
                  Combine official classes and labs with conflict-aware personal study blocks.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <GraduationCap className="w-5 h-5 text-[#B9A4E8] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">Verified Academic Workflows</p>
                <p className="text-xs text-[#B9A4E8]/80">
                  Role-isolated workspaces for Students, Administrator-approved Teachers, and Deans.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#B9A4E8] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-white">PostgreSQL-Backed Security</p>
                <p className="text-xs text-[#B9A4E8]/80">
                  Every approval, submission, grade, and attendance entry is enforced server-side.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#B9A4E8]/70">
          RoutineX Academic Platform · Institutional &amp; Personal Productivity
        </p>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-[#B9A4E8]/45 rounded-2xl shadow-sm p-7 sm:p-8 animate-fade-in">
          {googleOnboarding ? (
            <form onSubmit={handleGoogleOnboardingSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-[#1E1433]">Complete Your Profile</h2>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="text-xs font-medium text-[#7352B5] hover:underline"
                >
                  Cancel
                </button>
              </div>
              <p className="text-xs text-[#5E5278]">
                Signed in as <span className="font-semibold">{googleOnboarding.email}</span>. Select
                your academic role to continue.
              </p>

              <div className="grid grid-cols-2 gap-2 p-1 bg-[#F3EFFB] rounded-lg">
                <button
                  type="button"
                  onClick={() => setGoogleRole('STUDENT')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    googleRole === 'STUDENT'
                      ? 'bg-white text-[#392568] shadow-sm'
                      : 'text-[#5E5278]'
                  }`}
                >
                  Student
                </button>
                <button
                  type="button"
                  onClick={() => setGoogleRole('TEACHER')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                    googleRole === 'TEACHER'
                      ? 'bg-white text-[#392568] shadow-sm'
                      : 'text-[#5E5278]'
                  }`}
                >
                  Teacher
                </button>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {authError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">Department</label>
                <select
                  value={gDeptId}
                  onChange={(e) => setGDeptId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              {googleRole === 'STUDENT' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Student ID / USN
                    </label>
                    <input
                      type="text"
                      required
                      value={gStudentId}
                      onChange={(e) => setGStudentId(e.target.value)}
                      placeholder="e.g. 1RX24CS001"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">Semester</label>
                    <select
                      value={gSemester}
                      onChange={(e) => setGSemester(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Subject Specialization
                    </label>
                    <input
                      type="text"
                      required
                      value={gSpec}
                      onChange={(e) => setGSpec(e.target.value)}
                      placeholder="e.g. Data Structures & Algorithms"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1E1433] mb-1">
                        Employee ID (Optional)
                      </label>
                      <input
                        type="text"
                        value={gEmpId}
                        onChange={(e) => setGEmpId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1433] mb-1">
                        Contact (Optional)
                      </label>
                      <input
                        type="text"
                        value={gContact}
                        onChange={(e) => setGContact(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                      />
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {submitting ? 'Saving Profile...' : 'Complete Registration'}
              </button>
            </form>
          ) : view === 'login' ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold text-[#1E1433]">Sign in to RoutineX</h2>
                <p className="text-xs text-[#5E5278] mt-1">
                  Access your Student, Teacher, or Administrator workspace.
                </p>
              </div>

              {!hasAdmin && (
                <div className="p-3.5 rounded-xl bg-[#F3EFFB] border border-[#B9A4E8]/60 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#392568]">Initial Setup Required</p>
                    <p className="text-xs text-[#5E5278]">
                      No administrator exists yet. Claim the primary admin account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError(null);
                      setView('bootstrap-admin');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#392568] text-white text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-[#7352B5] transition-colors"
                  >
                    Setup Admin
                  </button>
                </div>
              )}

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                  {authError}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">
                    Email address
                  </label>
                  <input
                    type="email"
                    {...loginForm.register('email')}
                    placeholder="name@institution.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                  />
                  {loginForm.formState.errors.email && (
                    <p className="text-xs text-rose-600 mt-1">
                      {loginForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#1E1433]">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError(null);
                        setForgotSentMsg(null);
                        setView('forgot');
                      }}
                      className="text-xs font-medium text-[#7352B5] hover:text-[#392568]"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      {...loginForm.register('password')}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5E5278] hover:text-[#1E1433]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className="text-xs text-rose-600 mt-1">
                      {loginForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-[#5E5278] cursor-pointer">
                  <input
                    type="checkbox"
                    {...loginForm.register('rememberMe')}
                    className="rounded border-[#B9A4E8] text-[#7352B5] focus:ring-[#7352B5]"
                  />
                  Remember me on this device
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-[#F3EFFB]" />
                <span className="flex-shrink mx-3 text-xs text-[#5E5278]">or</span>
                <div className="flex-grow border-t border-[#F3EFFB]" />
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 px-4 rounded-lg border border-[#B9A4E8]/70 bg-white hover:bg-[#F3EFFB] text-[#1E1433] text-sm font-medium transition-colors flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Continue with Google
              </button>

              <div className="pt-3 border-t border-[#F3EFFB] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setView('register-student');
                  }}
                  className="font-semibold text-[#7352B5] hover:text-[#392568] whitespace-nowrap"
                >
                  Student Registration
                </button>
                <span className="hidden sm:inline text-[#B9A4E8]">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    setTeacherPendingMsg(null);
                    setView('register-teacher');
                  }}
                  className="font-semibold text-[#7352B5] hover:text-[#392568] whitespace-nowrap"
                >
                  Teacher Registration
                </button>
              </div>
            </div>
          ) : view === 'register-student' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setView('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7352B5] hover:text-[#392568]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>

              <div>
                <h2 className="text-xl font-bold text-[#1E1433]">Student Registration</h2>
                <p className="text-xs text-[#5E5278] mt-0.5">
                  Create your personal student account and connect to your academic class.
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {authError}
                </div>
              )}

              <form onSubmit={handleStudentRegister} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">Full Name</label>
                  <input
                    type="text"
                    {...studentForm.register('fullName')}
                    placeholder="Aarav Sharma"
                    className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                  />
                  {studentForm.formState.errors.fullName && (
                    <p className="text-xs text-rose-600 mt-1">
                      {studentForm.formState.errors.fullName.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      {...studentForm.register('email')}
                      placeholder="aarav@university.edu"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                    {studentForm.formState.errors.email && (
                      <p className="text-xs text-rose-600 mt-1">
                        {studentForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Student ID / USN
                    </label>
                    <input
                      type="text"
                      {...studentForm.register('studentIdUsn')}
                      placeholder="1RX24CS012"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                    {studentForm.formState.errors.studentIdUsn && (
                      <p className="text-xs text-rose-600 mt-1">
                        {studentForm.formState.errors.studentIdUsn.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Department
                    </label>
                    <select
                      {...studentForm.register('departmentId')}
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Semester
                    </label>
                    <select
                      {...studentForm.register('semester')}
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                        <option key={s} value={s}>
                          Semester {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      {...studentForm.register('password')}
                      placeholder="Min 8 characters"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                    {studentForm.formState.errors.password && (
                      <p className="text-xs text-rose-600 mt-1">
                        {studentForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      {...studentForm.register('confirmPassword')}
                      placeholder="Repeat password"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                    />
                    {studentForm.formState.errors.confirmPassword && (
                      <p className="text-xs text-rose-600 mt-1">
                        {studentForm.formState.errors.confirmPassword.message}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">
                    Profile Photo (Optional)
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#B9A4E8] text-xs text-[#5E5278] hover:bg-[#F3EFFB] cursor-pointer">
                    <Upload className="w-4 h-4 text-[#7352B5]" />
                    <span>{studentAvatar ? 'Photo selected' : 'Upload portrait (max 300 KB)'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Creating Account...' : 'Create Student Account'}
                </button>
              </form>
            </div>
          ) : view === 'register-teacher' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setView('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7352B5] hover:text-[#392568]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>

              {teacherPendingMsg ? (
                <div className="py-6 text-center space-y-4">
                  <div className="w-12 h-12 rounded-xl bg-[#F3EFFB] text-[#7352B5] flex items-center justify-center mx-auto">
                    <Clock className="w-6 h-6" />
                  </div>
                  <h2 className="text-xl font-bold text-[#1E1433]">Registration Submitted</h2>
                  <p className="text-sm text-[#5E5278] leading-relaxed">{teacherPendingMsg}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setTeacherPendingMsg(null);
                      setView('login');
                    }}
                    className="px-5 py-2.5 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <h2 className="text-xl font-bold text-[#1E1433]">Teacher Registration</h2>
                    <p className="text-xs text-[#5E5278] mt-0.5">
                      Teacher accounts require administrator verification before accessing class
                      tools.
                    </p>
                  </div>

                  {authError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleTeacherRegister} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[#1E1433] mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        {...teacherForm.register('fullName')}
                        placeholder="Dr. Meera Kulkarni"
                        className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                      />
                      {teacherForm.formState.errors.fullName && (
                        <p className="text-xs text-rose-600 mt-1">
                          {teacherForm.formState.errors.fullName.message}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#1E1433] mb-1">
                        Official Email Address
                      </label>
                      <input
                        type="email"
                        {...teacherForm.register('email')}
                        placeholder="meera.k@university.edu"
                        className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                      />
                      {teacherForm.formState.errors.email && (
                        <p className="text-xs text-rose-600 mt-1">
                          {teacherForm.formState.errors.email.message}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#1E1433] mb-1">
                          Department
                        </label>
                        <select
                          {...teacherForm.register('departmentId')}
                          className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                        >
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#1E1433] mb-1">
                          Subject Specialization
                        </label>
                        <input
                          type="text"
                          {...teacherForm.register('subjectSpecialization')}
                          placeholder="Operating Systems"
                          className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                        />
                        {teacherForm.formState.errors.subjectSpecialization && (
                          <p className="text-xs text-rose-600 mt-1">
                            {teacherForm.formState.errors.subjectSpecialization.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#1E1433] mb-1">
                          Employee ID (Optional)
                        </label>
                        <input
                          type="text"
                          {...teacherForm.register('employeeId')}
                          placeholder="EMP-204"
                          className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#1E1433] mb-1">
                          Contact Info (Optional)
                        </label>
                        <input
                          type="text"
                          {...teacherForm.register('contactInfo')}
                          placeholder="Ext. 412 / Phone"
                          className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#1E1433] mb-1">
                          Password
                        </label>
                        <input
                          type="password"
                          {...teacherForm.register('password')}
                          placeholder="Min 8 characters"
                          className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                        />
                        {teacherForm.formState.errors.password && (
                          <p className="text-xs text-rose-600 mt-1">
                            {teacherForm.formState.errors.password.message}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#1E1433] mb-1">
                          Confirm Password
                        </label>
                        <input
                          type="password"
                          {...teacherForm.register('confirmPassword')}
                          placeholder="Repeat password"
                          className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                        />
                        {teacherForm.formState.errors.confirmPassword && (
                          <p className="text-xs text-rose-600 mt-1">
                            {teacherForm.formState.errors.confirmPassword.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                    >
                      {submitting ? 'Submitting Application...' : 'Submit Teacher Registration'}
                    </button>
                  </form>
                </>
              )}
            </div>
          ) : view === 'bootstrap-admin' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setView('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7352B5] hover:text-[#392568]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>

              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#F3EFFB] text-[#392568] flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-[#1E1433]">Initial Administrator Setup</h2>
                  <p className="text-xs text-[#5E5278]">
                    One-time setup to provision the first RoutineX Administrator.
                  </p>
                </div>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {authError}
                </div>
              )}

              <form onSubmit={handleBootstrapAdmin} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">Full Name</label>
                  <input
                    type="text"
                    {...adminForm.register('fullName')}
                    placeholder="Dean / System Administrator"
                    className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                  />
                  {adminForm.formState.errors.fullName && (
                    <p className="text-xs text-rose-600 mt-1">
                      {adminForm.formState.errors.fullName.message}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">
                    Administrator Email
                  </label>
                  <input
                    type="email"
                    {...adminForm.register('email')}
                    placeholder="admin@university.edu"
                    className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                  />
                  {adminForm.formState.errors.email && (
                    <p className="text-xs text-rose-600 mt-1">
                      {adminForm.formState.errors.email.message}
                    </p>
                  )}
                </div>
                {requiresEnvPasscode && (
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Setup Passcode
                    </label>
                    <input
                      type="password"
                      {...adminForm.register('passcode')}
                      placeholder="Configured server passcode"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">Password</label>
                    <input
                      type="password"
                      {...adminForm.register('password')}
                      placeholder="Min 8 characters"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                    />
                    {adminForm.formState.errors.password && (
                      <p className="text-xs text-rose-600 mt-1">
                        {adminForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1E1433] mb-1">
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      {...adminForm.register('confirmPassword')}
                      placeholder="Repeat password"
                      className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                    />
                    {adminForm.formState.errors.confirmPassword && (
                      <p className="text-xs text-rose-600 mt-1">
                        {adminForm.formState.errors.confirmPassword.message}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#392568] hover:bg-[#7352B5] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Provisioning Admin...' : 'Claim Administrator Account'}
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setView('login');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7352B5] hover:text-[#392568]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>
              <h2 className="text-xl font-bold text-[#1E1433]">Reset Password</h2>
              <p className="text-xs text-[#5E5278]">
                Enter your registered RoutineX email address to log a password reset request.
              </p>

              {forgotSentMsg && (
                <div className="p-3 rounded-lg bg-[#F3EFFB] border border-[#B9A4E8] text-xs text-[#392568] flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#7352B5]" />
                  <span>{forgotSentMsg}</span>
                </div>
              )}

              <form onSubmit={handleForgotSubmit} className="space-y-3">
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-semibold transition-colors"
                >
                  {submitting ? 'Submitting...' : 'Request Password Reset'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
