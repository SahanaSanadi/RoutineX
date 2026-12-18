import React, { useCallback, useEffect, useState } from 'react';
import { Check, Megaphone, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { AnnouncementItem } from '../types/routinex.ts';
import { TaskFormModal, type TaskDraftDefaults } from '../components/tasks/TaskModal.tsx';
import { EmptyState, Modal, SkeletonBlock } from '../components/ui/Primitives.tsx';

export function AnnouncementsPage() {
  const { user, departments, apiFetch } = useAuth();
  const { showToast } = useToast();
  const canPublish = user?.role === 'ADMINISTRATOR' || user?.role === 'TEACHER';
  const isAdmin = user?.role === 'ADMINISTRATOR';

  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [teacherClasses, setTeacherClasses] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Academic');
  const [targetAudience, setTargetAudience] = useState(isAdmin ? 'ALL' : 'CLASS');
  const [targetDepartmentId, setTargetDepartmentId] = useState('');
  const [targetSemester, setTargetSemester] = useState('4');
  const [targetClassId, setTargetClassId] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [publishDate, setPublishDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState('');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskDefaults, setTaskDefaults] = useState<TaskDraftDefaults | undefined>(undefined);

  const loadAnnouncements = useCallback(async () => {
    try {
      const res = await apiFetch('/api/announcements');
      if (res.ok) setItems((await res.json()).announcements ?? []);
      if (user?.role === 'TEACHER') {
        const clsRes = await apiFetch('/api/teacher/classes');
        if (clsRes.ok) {
          const cls = (await clsRes.json()).classes ?? [];
          setTeacherClasses(cls);
          if (cls[0]) setTargetClassId(String(cls[0].id));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user?.role]);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  const markRead = async (id: number) => {
    const res = await apiFetch(`/api/announcements/${id}/read`, { method: 'POST' });
    if (res.ok) {
      setItems((prev) => prev.map((a) => (a.id === id ? { ...a, isRead: true } : a)));
    }
  };

  const publishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const endpoint = isAdmin ? '/api/admin/announcements' : '/api/teacher/announcements';
    const body = isAdmin
      ? {
          title,
          description,
          category,
          targetAudience,
          targetDepartmentId: targetAudience === 'DEPARTMENT' ? Number(targetDepartmentId) : null,
          targetSemester: targetAudience === 'SEMESTER' ? Number(targetSemester) : null,
          priority,
          publishDate,
          expiryDate: expiryDate || null,
        }
      : {
          title,
          description,
          category,
          targetClassId: Number(targetClassId),
          priority,
          publishDate,
          expiryDate: expiryDate || null,
        };

    const res = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok) {
      showToast('Unable to publish', data.error || 'Check announcement details.', 'error');
      return;
    }
    setModalOpen(false);
    setTitle('');
    setDescription('');
    showToast('Announcement published', 'Recipients have been notified.', 'success');
    loadAnnouncements();
  };

  const deleteAnnouncement = async (id: number) => {
    const res = await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Announcement deleted', undefined, 'info');
      loadAnnouncements();
    }
  };

  const filtered = items.filter((a) => {
    if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
    if (
      search.trim() &&
      !a.title.toLowerCase().includes(search.toLowerCase()) &&
      !a.description.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  if (loading) return <SkeletonBlock className="h-72 w-full" />;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5E5278] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search announcements..."
              className="pl-9 pr-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs w-56"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-xs"
          >
            <option value="ALL">All Categories</option>
            <option value="Academic">Academic</option>
            <option value="Examination">Examination</option>
            <option value="Event">Event</option>
            <option value="Urgent">Urgent</option>
            <option value="General">General</option>
          </select>
        </div>

        {canPublish && (
          <button
            type="button"
            onClick={() => {
              if (isAdmin && departments[0]) setTargetDepartmentId(String(departments[0].id));
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Publish Announcement
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="w-6 h-6" />}
          title="No Announcements"
          description="Official institutional and class announcements will appear here."
          actionLabel={canPublish ? 'Publish Announcement' : undefined}
          onAction={canPublish ? () => setModalOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((a) => (
            <article
              key={a.id}
              className={`bg-white border rounded-xl p-5 space-y-2 ${
                !a.isRead ? 'border-[#7352B5]' : 'border-[#B9A4E8]/45'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1E1433]">{a.title}</h3>
                  <p className="text-xs text-[#5E5278] mt-0.5">
                    {a.category} · {a.priority} Priority · Audience: {a.targetAudience} ·{' '}
                    <span className="font-mono tabular-nums">{a.publishDate}</span>
                    {a.authorName ? ` · By ${a.authorName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setTaskDefaults({
                        title: `Follow up: ${a.title}`,
                        category: 'ANNOUNCEMENT',
                        cadence: 'DAILY',
                        targetDate: a.publishDate,
                        referenceTitle: a.title,
                      });
                      setTaskModalOpen(true);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[#B9A4E8]/60 hover:bg-[#F3EFFB] text-[#392568] text-xs font-semibold"
                  >
                    + Task
                  </button>
                  {!a.isRead && (
                    <button
                      type="button"
                      onClick={() => markRead(a.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F3EFFB] text-[#392568] text-xs font-semibold hover:bg-[#B9A4E8]/40"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark Read
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => deleteAnnouncement(a.id)}
                      className="p-1.5 rounded-lg text-[#5E5278] hover:text-rose-600"
                      aria-label="Delete announcement"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-sm text-[#1E1433]/85 leading-relaxed whitespace-pre-line">
                {a.description}
              </p>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Publish Academic Announcement"
        subtitle={
          isAdmin
            ? 'Broadcast to all users, specific roles, departments, or semesters.'
            : 'Publish an announcement to one of your assigned classes.'
        }
      >
        <form onSubmit={publishAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                <option value="Academic">Academic</option>
                <option value="Examination">Examination</option>
                <option value="Event">Event</option>
                <option value="Urgent">Urgent</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
              </select>
            </div>
          </div>

          {isAdmin ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#1E1433] mb-1">
                  Target Audience
                </label>
                <select
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                >
                  <option value="ALL">All Users</option>
                  <option value="STUDENTS">Students Only</option>
                  <option value="TEACHERS">Teachers Only</option>
                  <option value="DEPARTMENT">Selected Department</option>
                  <option value="SEMESTER">Selected Semester</option>
                </select>
              </div>
              {targetAudience === 'DEPARTMENT' && (
                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">Department</label>
                  <select
                    value={targetDepartmentId}
                    onChange={(e) => setTargetDepartmentId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {targetAudience === 'SEMESTER' && (
                <div>
                  <label className="block text-xs font-medium text-[#1E1433] mb-1">Semester</label>
                  <select
                    value={targetSemester}
                    onChange={(e) => setTargetSemester(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Target Assigned Class
              </label>
              <select
                required
                value={targetClassId}
                onChange={(e) => setTargetClassId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              >
                {teacherClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Publish Date
              </label>
              <input
                type="date"
                required
                value={publishDate}
                onChange={(e) => setPublishDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Description</label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold"
            >
              Publish
            </button>
          </div>
        </form>
      </Modal>
      <TaskFormModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onSaved={loadAnnouncements}
        defaults={taskDefaults}
      />
    </div>
  );
}
