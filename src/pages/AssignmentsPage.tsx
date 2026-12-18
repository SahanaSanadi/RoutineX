import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { SubjectItem } from '../types/routinex.ts';
import { TaskFormModal, type TaskDraftDefaults } from '../components/tasks/TaskModal.tsx';
import { EmptyState, Modal, SkeletonBlock } from '../components/ui/Primitives.tsx';

interface StudentAssignment {
  id: number;
  title: string;
  instructions: string;
  issueDate: string;
  dueDate: string;
  maxMarks: number;
  attachmentName: string | null;
  attachmentUrl: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  teacherName: string | null;
  effectiveStatus: string;
  submission: {
    id: number;
    status: string;
    fileName: string | null;
    fileUrl: string | null;
    comment: string | null;
    marks: number | null;
    feedback: string | null;
    submittedAt: string;
  } | null;
}

interface TeacherAssignment {
  id: number;
  title: string;
  instructions: string;
  subjectId: number;
  classId: number;
  issueDate: string;
  dueDate: string;
  maxMarks: number;
  attachmentName: string | null;
  attachmentUrl: string | null;
  subjectName: string | null;
  className: string | null;
  submissionCount: number;
  gradedCount: number;
}

interface SubmissionRow {
  student: { id: number; fullName: string; email: string; studentIdUsn: string | null };
  status: string;
  submission: {
    id: number;
    status: string;
    fileName: string | null;
    fileUrl: string | null;
    comment: string | null;
    marks: number | null;
    feedback: string | null;
    submittedAt: string;
  } | null;
}

export function AssignmentsPage() {
  const { user, apiFetch } = useAuth();
  const { showToast } = useToast();
  const isTeacher = user?.role === 'TEACHER';

  const [loading, setLoading] = useState(true);
  const [studentAssignments, setStudentAssignments] = useState<StudentAssignment[]>([]);
  const [teacherAssignments, setTeacherAssignments] = useState<TeacherAssignment[]>([]);
  const [teacherSubjects, setTeacherSubjects] = useState<SubjectItem[]>([]);
  const [teacherClasses, setTeacherClasses] = useState<Array<{ id: number; name: string }>>([]);

  // Student submit modal
  const [submitTarget, setSubmitTarget] = useState<StudentAssignment | null>(null);
  const [submitComment, setSubmitComment] = useState('');
  const [submitFile, setSubmitFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Teacher create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(
    `${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}T23:59`,
  );
  const [maxMarks, setMaxMarks] = useState(100);
  const [refFile, setRefFile] = useState<File | null>(null);

  // Teacher review submissions modal
  const [reviewTarget, setReviewTarget] = useState<TeacherAssignment | null>(null);
  const [submissionRows, setSubmissionRows] = useState<SubmissionRow[]>([]);
  const [gradeInputs, setGradeInputs] = useState<Record<number, { marks: string; feedback: string }>>({});
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskDefaults, setTaskDefaults] = useState<TaskDraftDefaults | undefined>(undefined);

  const loadData = useCallback(async () => {
    try {
      if (isTeacher) {
        const [aRes, sRes, cRes] = await Promise.all([
          apiFetch('/api/teacher/assignments'),
          apiFetch('/api/teacher/subjects'),
          apiFetch('/api/teacher/classes'),
        ]);
        if (aRes.ok) setTeacherAssignments((await aRes.json()).assignments ?? []);
        if (sRes.ok) setTeacherSubjects((await sRes.json()).subjects ?? []);
        if (cRes.ok) setTeacherClasses((await cRes.json()).classes ?? []);
      } else {
        const res = await apiFetch('/api/student/assignments');
        if (res.ok) setStudentAssignments((await res.json()).assignments ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isTeacher]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const downloadProtectedFile = async (url: string, filename: string) => {
    const res = await apiFetch(url);
    if (!res.ok) {
      showToast('Download failed', 'Could not download attachment.', 'error');
      return;
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(objUrl);
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTarget) return;
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('comment', submitComment);
      if (submitFile) formData.append('file', submitFile);

      const res = await apiFetch(`/api/student/assignments/${submitTarget.id}/submit`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('Submission failed', data.error || 'Please try again.', 'error');
        return;
      }
      setSubmitTarget(null);
      setSubmitComment('');
      setSubmitFile(null);
      showToast('Assignment submitted', undefined, 'success');
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const handleTeacherCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('instructions', instructions);
      formData.append('subjectId', subjectId);
      formData.append('classId', classId);
      formData.append('issueDate', issueDate);
      formData.append('dueDate', dueDate);
      formData.append('maxMarks', String(maxMarks));
      if (refFile) formData.append('file', refFile);

      const res = await apiFetch('/api/teacher/assignments', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('Unable to publish assignment', data.error || 'Check inputs.', 'error');
        return;
      }
      setCreateOpen(false);
      setTitle('');
      setInstructions('');
      setRefFile(null);
      showToast('Assignment published', 'Students in the class have been notified.', 'success');
      loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const openSubmissionsModal = async (assign: TeacherAssignment) => {
    setReviewTarget(assign);
    const res = await apiFetch(`/api/teacher/assignments/${assign.id}/submissions`);
    if (res.ok) {
      const data = await res.json();
      const rows: SubmissionRow[] = data.submissions ?? [];
      setSubmissionRows(rows);
      const nextInputs: Record<number, { marks: string; feedback: string }> = {};
      for (const r of rows) {
        if (r.submission) {
          nextInputs[r.submission.id] = {
            marks: r.submission.marks !== null ? String(r.submission.marks) : '',
            feedback: r.submission.feedback ?? '',
          };
        }
      }
      setGradeInputs(nextInputs);
    }
  };

  const saveGrade = async (submissionId: number) => {
    const val = gradeInputs[submissionId];
    if (!val || val.marks === '') {
      showToast('Marks required', 'Enter numeric marks before saving.', 'error');
      return;
    }
    const res = await apiFetch(`/api/teacher/submissions/${submissionId}/grade`, {
      method: 'PATCH',
      body: JSON.stringify({ marks: Number(val.marks), feedback: val.feedback }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('Grading failed', data.error || 'Check marks limit.', 'error');
      return;
    }
    showToast('Grade saved', 'Student notified.', 'success');
    if (reviewTarget) openSubmissionsModal(reviewTarget);
    loadData();
  };

  const deleteAssignment = async (id: number) => {
    const res = await apiFetch(`/api/teacher/assignments/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Assignment deleted', undefined, 'info');
      loadData();
    }
  };

  if (loading) return <SkeletonBlock className="h-72 w-full" />;

  return (
    <div className="space-y-6 animate-fade-in">
      {isTeacher && (
        <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#1E1433]">Coursework &amp; Grading</h2>
            <p className="text-xs text-[#5E5278]">
              Create assignments for your assigned classes, attach instructions, and grade submissions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (teacherSubjects[0]) setSubjectId(String(teacherSubjects[0].id));
              if (teacherClasses[0]) setClassId(String(teacherClasses[0].id));
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create Assignment
          </button>
        </div>
      )}

      {isTeacher ? (
        teacherAssignments.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="No Assignments Created"
            description="Create your first assignment for an authorized class."
            actionLabel="Create Assignment"
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {teacherAssignments.map((a) => (
              <div
                key={a.id}
                className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-bold text-[#1E1433]">{a.title}</h3>
                    <span className="text-xs font-mono tabular-nums font-semibold text-[#392568] shrink-0">
                      Max {a.maxMarks} pts
                    </span>
                  </div>
                  <p className="text-xs text-[#5E5278]">
                    {a.subjectName ?? 'Subject'} · {a.className ?? 'Class'} · Due{' '}
                    <span className="font-mono tabular-nums">{a.dueDate.replace('T', ' ')}</span>
                  </p>
                  <p className="text-xs text-[#5E5278] line-clamp-3">{a.instructions}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#F3EFFB]">
                  <span className="text-xs font-mono tabular-nums text-[#392568]">
                    {a.submissionCount} submitted · {a.gradedCount} graded
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTaskDefaults({
                          title: `Review: ${a.title}`,
                          category: 'ASSIGNMENT',
                          cadence: 'WEEKLY',
                          targetDate: a.dueDate.slice(0, 10),
                          referenceTitle: a.title,
                        });
                        setTaskModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F3EFFB] hover:bg-[#7352B5] text-[#392568] hover:text-white text-xs font-semibold transition-colors"
                    >
                      + Task
                    </button>
                    <button
                      type="button"
                      onClick={() => openSubmissionsModal(a)}
                      className="px-3 py-1.5 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
                    >
                      Review Submissions
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAssignment(a.id)}
                      className="p-1.5 rounded-lg text-[#5E5278] hover:text-rose-600 hover:bg-rose-50"
                      aria-label="Delete assignment"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : studentAssignments.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title="No Assignments Assigned"
          description="Coursework posted by your teachers will appear here."
        />
      ) : (
        <div className="space-y-4">
          {studentAssignments.map((a) => (
            <div
              key={a.id}
              className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-[#1E1433]">{a.title}</h3>
                  <span className="text-xs font-semibold text-[#7352B5]">
                    · {a.effectiveStatus}
                  </span>
                </div>
                <p className="text-xs text-[#5E5278]">
                  {a.subjectName ?? 'Subject'} ({a.subjectCode ?? '—'}) · {a.teacherName ?? 'Faculty'}{' '}
                  · Due <span className="font-mono tabular-nums">{a.dueDate.replace('T', ' ')}</span> ·{' '}
                  <span className="font-mono tabular-nums">Max {a.maxMarks} marks</span>
                </p>
                <p className="text-sm text-[#1E1433]/85 leading-relaxed">{a.instructions}</p>

                {a.attachmentUrl && a.attachmentName && (
                  <button
                    type="button"
                    onClick={() => downloadProtectedFile(a.attachmentUrl!, a.attachmentName!)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7352B5] hover:underline pt-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Reference: {a.attachmentName}
                  </button>
                )}

                {a.submission && (
                  <div className="mt-2 pt-2 border-t border-[#F3EFFB] text-xs text-[#5E5278] space-y-1">
                    <p>
                      Submitted: <span className="font-medium">{a.submission.fileName || 'Comment only'}</span>
                      {a.submission.marks !== null && (
                        <span className="font-mono tabular-nums font-bold text-[#392568]">
                          {' '}
                          · Grade: {a.submission.marks}/{a.maxMarks}
                        </span>
                      )}
                    </p>
                    {a.submission.feedback && (
                      <p className="text-[#1E1433]">Teacher feedback: {a.submission.feedback}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTaskDefaults({
                      title: `Work on: ${a.title}`,
                      category: 'ASSIGNMENT',
                      cadence: 'DAILY',
                      targetDate: a.dueDate.slice(0, 10),
                      referenceTitle: a.title,
                    });
                    setTaskModalOpen(true);
                  }}
                  className="px-3 py-2 rounded-lg border border-[#B9A4E8] hover:bg-[#F3EFFB] text-[#392568] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  + Task
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitTarget(a);
                    setSubmitComment(a.submission?.comment ?? '');
                    setSubmitFile(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {a.submission ? 'Update Submission' : 'Submit Work'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Student Submission Modal */}
      <Modal
        open={Boolean(submitTarget)}
        onClose={() => setSubmitTarget(null)}
        title={`Submit: ${submitTarget?.title ?? ''}`}
        subtitle="Accepted formats: PDF, Word, Markdown, TXT, CSV, ZIP, or images (max 10 MB)."
      >
        <form onSubmit={handleStudentSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">
              Upload Submission File
            </label>
            <label className="flex items-center gap-2 px-3 py-3 rounded-lg border border-dashed border-[#B9A4E8] text-xs text-[#5E5278] hover:bg-[#F3EFFB] cursor-pointer">
              <Upload className="w-4 h-4 text-[#7352B5]" />
              <span>{submitFile ? submitFile.name : 'Choose a file to upload'}</span>
              <input
                type="file"
                onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">
              Submission Comment
            </label>
            <textarea
              rows={3}
              value={submitComment}
              onChange={(e) => setSubmitComment(e.target.value)}
              placeholder="Notes or summary for your teacher..."
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubmitTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold disabled:opacity-60"
            >
              {submitting ? 'Uploading...' : 'Submit Assignment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Teacher Create Assignment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Assignment"
        subtitle="Only classes and subjects assigned to you can receive coursework."
      >
        <form onSubmit={handleTeacherCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lab 4: Binary Search Trees"
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Subject</label>
              <select
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                <option value="">Select subject</option>
                {teacherSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Class</label>
              <select
                required
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                <option value="">Select class</option>
                {teacherClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Instructions</label>
            <textarea
              required
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Detailed coursework guidelines and evaluation criteria..."
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Issue Date</label>
              <input
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Due Date</label>
              <input
                type="datetime-local"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Max Marks</label>
              <input
                type="number"
                min={1}
                max={1000}
                required
                value={maxMarks}
                onChange={(e) => setMaxMarks(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">
              Reference File (Optional)
            </label>
            <input
              type="file"
              onChange={(e) => setRefFile(e.target.files?.[0] ?? null)}
              className="text-xs text-[#5E5278]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
            >
              {submitting ? 'Publishing...' : 'Publish Assignment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Teacher Review & Grade Submissions Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Submissions: ${reviewTarget?.title ?? ''}`}
        subtitle={`Max Marks: ${reviewTarget?.maxMarks ?? 100}`}
        maxWidthClass="max-w-3xl"
      >
        <div className="divide-y divide-[#F3EFFB]">
          {submissionRows.length === 0 ? (
            <p className="text-sm text-[#5E5278] py-6 text-center">
              No students enrolled in this class yet.
            </p>
          ) : (
            submissionRows.map((row) => (
              <div key={row.student.id} className="py-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#1E1433]">
                      {row.student.fullName}{' '}
                      <span className="text-xs font-mono text-[#7352B5]">
                        · {row.student.studentIdUsn ?? row.student.email}
                      </span>
                    </p>
                    <p className="text-xs text-[#5E5278]">Status: {row.status}</p>
                  </div>

                  {row.submission?.fileUrl && row.submission?.fileName && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadProtectedFile(row.submission!.fileUrl!, row.submission!.fileName!)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#392568] hover:bg-[#F3EFFB]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {row.submission.fileName}
                    </button>
                  )}
                </div>

                {row.submission && (
                  <div className="bg-[#F3EFFB]/55 rounded-lg p-3 space-y-2">
                    {row.submission.comment && (
                      <p className="text-xs text-[#1E1433]">Student note: {row.submission.comment}</p>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="number"
                        min={0}
                        max={reviewTarget?.maxMarks ?? 100}
                        placeholder="Marks"
                        value={gradeInputs[row.submission.id]?.marks ?? ''}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [row.submission!.id]: {
                              marks: e.target.value,
                              feedback: prev[row.submission!.id]?.feedback ?? '',
                            },
                          }))
                        }
                        className="w-28 px-2.5 py-1.5 rounded-lg border border-[#B9A4E8]/60 bg-white text-xs font-mono tabular-nums"
                      />
                      <input
                        type="text"
                        placeholder="Evaluation feedback..."
                        value={gradeInputs[row.submission.id]?.feedback ?? ''}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [row.submission!.id]: {
                              marks: prev[row.submission!.id]?.marks ?? '',
                              feedback: e.target.value,
                            },
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#B9A4E8]/60 bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => saveGrade(row.submission!.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold shrink-0"
                      >
                        Save Grade
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Modal>
      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onSaved={loadData}
        defaults={taskDefaults}
      />
    </div>
  );
}
