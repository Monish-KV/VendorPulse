import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, Star, X } from 'lucide-react';

export function StatusIndicator({ label }: { label: string }) {
  const normalized = label.toLowerCase();
  let style = 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]';
  let Icon = Clock;

  if (
    normalized.includes('low risk') ||
    normalized.includes('completed') ||
    normalized.includes('approved') ||
    normalized.includes('valid') ||
    normalized.includes('fully paid') ||
    normalized.includes('resolved') ||
    normalized.includes('improving') ||
    normalized === 'active' ||
    normalized === 'open' ||
    normalized === 'configured' ||
    normalized === 'sent' ||
    normalized === 'email sent'
  ) {
    style = 'bg-green-50 text-[#16A34A] border-green-200';
    Icon = CheckCircle2;
  } else if (
    normalized.includes('medium') ||
    normalized.includes('expiring') ||
    normalized.includes('partially') ||
    normalized.includes('investigation') ||
    normalized.includes('submitted for review') ||
    normalized === 'pending' ||
    normalized === 'in progress' ||
    normalized === 'not_configured' ||
    normalized === 'not configured' ||
    normalized === 'smtp not configured'
  ) {
    style = 'bg-amber-50 text-[#D97706] border-amber-200';
    Icon = AlertTriangle;
  } else if (
    normalized.includes('high') ||
    normalized.includes('critical') ||
    normalized.includes('delayed') ||
    normalized.includes('expired') ||
    normalized.includes('rejected') ||
    normalized.includes('overdue') ||
    normalized.includes('deteriorating') ||
    normalized.includes('revoked') ||
    normalized.includes('failed')
  ) {
    style = 'bg-red-50 text-[#DC2626] border-red-200';
    Icon = ShieldAlert;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold border rounded whitespace-nowrap shrink-0 tracking-tight ${style}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function StarRatingDisplay({ rating, size = 14 }: { rating: number; size?: number }) {
  const rounded = Math.round(rating);
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          style={{ width: size, height: size }}
          className={star <= rounded ? 'fill-amber-400 text-[#D97706]' : 'text-slate-300'}
        />
      ))}
    </span>
  );
}

export function StarRatingInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          onClick={() => onChange(star)}
          className="p-1 rounded hover:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-[#1D4ED8]"
          aria-label={`Rate ${star} stars`}
        >
          <Star
            className={`w-6 h-6 transition-colors ${
              star <= value ? 'fill-amber-400 text-[#D97706]' : 'text-slate-300 hover:text-amber-300'
            }`}
          />
        </button>
      ))}
      <span className="ml-2 text-sm font-mono font-semibold text-[#0F172A] tabular-nums">{value} / 5</span>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 overflow-y-auto">
      <div className={`w-full ${maxWidth} bg-white border border-[#E2E8F0] rounded-lg shadow-lg overflow-hidden my-8`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-10 text-center">
      <h4 className="text-sm font-semibold text-[#0F172A]">{title}</h4>
      <p className="text-xs text-[#64748B] mt-1.5 max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatUtcTimestamp(ts: string | null | undefined): string {
  if (!ts) return '—';
  return ts.replace('T', ' ').slice(0, 19);
}
