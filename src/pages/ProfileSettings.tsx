import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';

export function ProfileSettings() {
  const { user, department, academicClass, apiFetch, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [contactInfo, setContactInfo] = useState(user?.contactInfo ?? '');
  const [prefs, setPrefs] = useState(
    user?.notificationPrefs ?? {
      emailAlerts: true,
      routineReminders: true,
      assignmentDeadlines: true,
      announcements: true,
    },
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          contactInfo: contactInfo || null,
          notificationPrefs: prefs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('Update failed', data.error || 'Unable to save settings.', 'error');
        return;
      }
      await refreshProfile();
      showToast('Settings saved', 'Your profile preferences have been updated.', 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6 animate-fade-in">
      <section className="bg-white border border-[#B9A4E8]/45 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#1E1433]">Account &amp; Profile Settings</h2>
          <p className="text-xs text-[#5E5278]">
            Role: {user?.role} · Status: {user?.accountStatus} · Email: {user?.email}
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1E1433] mb-1">
                Contact Information
              </label>
              <input
                type="text"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="Phone or office extension"
                className="w-full px-3 py-2 rounded-lg border border-[#B9A4E8]/60 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#F3EFFB] text-xs">
            <div>
              <p className="text-[#5E5278]">Department</p>
              <p className="font-semibold text-[#1E1433] mt-0.5">{department?.name ?? '—'}</p>
            </div>
            <div>
              <p className="text-[#5E5278]">
                {user?.role === 'STUDENT' ? 'Student ID / USN' : 'Specialization'}
              </p>
              <p className="font-semibold text-[#1E1433] mt-0.5">
                {user?.role === 'STUDENT'
                  ? user.studentIdUsn ?? '—'
                  : user?.subjectSpecialization ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-[#5E5278]">Class / Cohort</p>
              <p className="font-semibold text-[#1E1433] mt-0.5">{academicClass?.name ?? '—'}</p>
            </div>
          </div>

          <div className="pt-3 border-t border-[#F3EFFB] space-y-2.5">
            <h3 className="text-sm font-bold text-[#1E1433]">Notification Preferences</h3>
            {(
              [
                { key: 'routineReminders', label: 'Routine reminders & study blocks' },
                { key: 'assignmentDeadlines', label: 'Assignment deadlines & grading updates' },
                { key: 'announcements', label: 'Institutional & class announcements' },
                { key: 'emailAlerts', label: 'Account security & status alerts' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center gap-2.5 text-xs text-[#1E1433] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))
                  }
                  className="rounded border-[#B9A4E8] text-[#7352B5] focus:ring-[#7352B5]"
                />
                {item.label}
              </label>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-xs font-semibold transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
