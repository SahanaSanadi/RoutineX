import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { getLocalDateString, TASK_CADENCES, TASK_CATEGORIES } from '../../lib/taskUtils.ts';
import type { TaskCadence, TaskCategory, TaskItem } from '../../types/routinex.ts';
import { Modal } from '../ui/Primitives.tsx';

export interface TaskDraftDefaults {
  title?: string;
  description?: string;
  category?: TaskCategory;
  cadence?: TaskCadence;
  isRecurring?: boolean;
  targetDate?: string;
  dueTime?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  referenceTitle?: string;
}

export function TaskFormModal({
  open,
  onClose,
  onSaved,
  editingTask,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingTask?: TaskItem | null;
  defaults?: TaskDraftDefaults;
}) {
  const { apiFetch } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskCategory>('CLASS');
  const [cadence, setCadence] = useState<TaskCadence>('DAILY');
  const [isRecurring, setIsRecurring] = useState(false);
  const [targetDate, setTargetDate] = useState(getLocalDateString());
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [referenceTitle, setReferenceTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description ?? '');
      setCategory(editingTask.category);
      setCadence(editingTask.cadence);
      setIsRecurring(editingTask.isRecurring);
      setTargetDate(editingTask.targetDate);
      setDueTime(editingTask.dueTime ?? '');
      setPriority(editingTask.priority);
      setReferenceTitle(editingTask.referenceTitle ?? '');
    } else {
      setTitle(defaults?.title ?? '');
      setDescription(defaults?.description ?? '');
      setCategory(defaults?.category ?? 'CLASS');
      setCadence(defaults?.cadence ?? 'DAILY');
      setIsRecurring(defaults?.isRecurring ?? false);
      setTargetDate(defaults?.targetDate ?? getLocalDateString());
      setDueTime(defaults?.dueTime ?? '');
      setPriority(defaults?.priority ?? 'MEDIUM');
      setReferenceTitle(defaults?.referenceTitle ?? '');
    }
  }, [open, editingTask, defaults]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        title,
        description: description.trim() || null,
        category,
        cadence,
        isRecurring,
        targetDate,
        dueTime: dueTime.trim() || null,
        priority,
        referenceTitle: referenceTitle.trim() || null,
      };
      const res = await apiFetch(
        editingTask ? `/api/tasks/${editingTask.id}` : '/api/tasks',
        {
          method: editingTask ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        showToast('Could not save task', data.error || 'Please check your task inputs.', 'error');
        return;
      }
      showToast(editingTask ? 'Task updated' : 'Task added', undefined, 'success');
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingTask ? 'Edit Task' : 'Add Task'}
      subtitle="Organize tasks across classes, labs, routines, assignments, exams, holidays, and announcements."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#1E1433] mb-1">Task Title</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Review Lab 4 circuit schematic before session"
            className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm focus:outline-none focus:ring-2 focus:ring-[#7352B5]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Cadence View</label>
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as TaskCadence)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            >
              {TASK_CADENCES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">
              {isRecurring ? 'Start Date' : 'Target Date'}
            </label>
            <input
              type="date"
              required
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">
              Time (Optional)
            </label>
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1E1433] mb-1">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
              className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#F3EFFB]/70 border border-[#B9A4E8]/40">
          <div>
            <p className="text-xs font-semibold text-[#1E1433]">
              Repeat every {cadence.toLowerCase().replace('ly', '') === 'dai' ? 'day' : cadence.toLowerCase().replace('ly', '')}
            </p>
            <p className="text-[11px] text-[#5E5278]">
              Recurring tasks reset each {cadence.toLowerCase()} period and build your daily streak.
            </p>
          </div>
          <input
            type="checkbox"
            checked={isRecurring}
            onChange={(e) => setIsRecurring(e.target.checked)}
            className="w-4 h-4 accent-[#7352B5] shrink-0"
            aria-label="Repeat task"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#1E1433] mb-1">
            Linked Item / Subject (Optional)
          </label>
          <input
            type="text"
            value={referenceTitle}
            onChange={(e) => setReferenceTitle(e.target.value)}
            placeholder="e.g. Digital Signal Processing Lab or Midterm Exam"
            className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#1E1433] mb-1">Notes</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Checklist steps, chapter numbers, or reminders..."
            className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[#B9A4E8] text-xs font-semibold text-[#5E5278]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingTask ? 'Save Changes' : 'Add Task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
