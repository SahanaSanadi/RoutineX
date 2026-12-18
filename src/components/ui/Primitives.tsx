import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function RoutineXLogo({
  collapsed = false,
  dark = true,
}: {
  collapsed?: boolean;
  dark?: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
          dark ? 'bg-[#7352B5] text-white' : 'bg-[#392568] text-white'
        }`}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="3"
            y="4"
            width="18"
            height="17"
            rx="3.5"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M3 9.5H21"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M8.5 14.5L11 17L15.8 12"
            stroke="#B9A4E8"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!collapsed && (
        <span
          className={`text-lg font-bold tracking-tight whitespace-nowrap shrink-0 ${
            dark ? 'text-white' : 'text-[#392568]'
          }`}
        >
          RoutineX
        </span>
      )}
    </div>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-[#B9A4E8]/25 ${className}`}
      aria-hidden="true"
    />
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="bg-white border border-[#B9A4E8]/40 rounded-xl p-5 space-y-3"
          >
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-8 w-20" />
            <SkeletonBlock className="h-3 w-40" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#B9A4E8]/40 rounded-xl p-5 space-y-3">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-44 w-full" />
        </div>
        <div className="bg-white border border-[#B9A4E8]/40 rounded-xl p-5 space-y-3">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-44 w-full" />
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-[#B9A4E8]/45 rounded-xl p-8 text-center flex flex-col items-center justify-center">
      <div className="w-12 h-12 rounded-xl bg-[#F3EFFB] text-[#7352B5] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[#1E1433]">{title}</h3>
      <p className="text-sm text-[#5E5278] mt-1 max-w-md">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 rounded-lg bg-[#7352B5] hover:bg-[#392568] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1433]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={`bg-white border border-[#B9A4E8]/50 rounded-2xl shadow-xl w-full ${maxWidthClass} max-h-[90vh] flex flex-col animate-fade-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#F3EFFB]">
          <div>
            <h2 className="text-lg font-bold text-[#1E1433]">{title}</h2>
            {subtitle && <p className="text-xs text-[#5E5278] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#5E5278] hover:text-[#1E1433] hover:bg-[#F3EFFB] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function StudyBarChart({
  data,
  unit = 'h',
}: {
  data: Array<{ label: string; value: number }>;
  unit?: string;
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="w-full">
      <div className="flex items-end justify-between gap-2 h-44 pt-6 pb-2 px-1">
        {data.map((item, idx) => {
          const heightPct = Math.max(6, Math.round((item.value / maxVal) * 100));
          return (
            <div
              key={`${item.label}-${idx}`}
              className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
            >
              <span className="text-[11px] font-mono tabular-nums text-[#5E5278] group-hover:text-[#392568] transition-colors">
                {item.value}
                {unit}
              </span>
              <div className="w-full max-w-[34px] h-28 bg-[#F3EFFB] rounded-lg flex items-end overflow-hidden">
                <div
                  className="w-full bg-[#7352B5] group-hover:bg-[#392568] rounded-lg transition-all duration-200"
                  style={{ height: `${heightPct}%` }}
                />
              </div>
              <span className="text-[11px] text-[#5E5278] truncate max-w-full">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function HorizontalProgressList({
  items,
}: {
  items: Array<{ label: string; percentage: number; subtext?: string }>;
}) {
  return (
    <div className="space-y-3.5">
      {items.map((item) => (
        <div key={item.label} className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium text-[#1E1433] truncate">{item.label}</span>
            <span className="font-mono tabular-nums text-xs font-semibold text-[#392568] shrink-0">
              {item.percentage}%{item.subtext ? ` · ${item.subtext}` : ''}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#F3EFFB] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#7352B5] transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
