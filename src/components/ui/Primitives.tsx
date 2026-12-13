import React from 'react';
import { Star, X } from 'lucide-react';

function formatBracketTag(label: string): string {
  const n = label.trim().toLowerCase();
  if (n === 'low risk') return 'LOW_RISK';
  if (n === 'medium risk') return 'MED_RISK';
  if (n === 'high risk') return 'HIGH_RISK';
  if (n === 'pending review') return 'PENDING_REVIEW';
  if (n === 'submitted for review') return 'SUBMITTED_REVIEW';
  if (n === 'expiring soon') return 'EXPIRING_SOON';
  if (n === 'under investigation') return 'INVESTIGATING';
  if (n === 'not started') return 'NOT_STARTED';
  if (n === 'in progress') return 'IN_PROGRESS';
  if (n === 'fully paid') return 'FULLY_PAID';
  if (n === 'partially paid') return 'PARTIAL_PAID';
  if (n === 'smtp not configured') return 'SMTP_OFFLINE';
  if (n === 'not configured') return 'UNCONFIGURED';
  if (n === 'email sent') return 'EMAIL_SENT';
  if (n === 'email failed') return 'EMAIL_FAILED';
  return label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function StatusIndicator({ label }: { label: string }) {
  const normalized = label.toLowerCase();
  let tone = 'bg-[#0D0D0D] text-[#A1A1AA] border-[#262626]';

  if (
    normalized.includes('low risk') ||
    normalized === 'verified' ||
    normalized === 'high' && normalized.includes('confidence') ||
    normalized.includes('completed') ||
    normalized.includes('approved') ||
    normalized === 'valid' ||
    normalized.includes('fully paid') ||
    normalized.includes('resolved') ||
    normalized.includes('improving') ||
    normalized === 'active' ||
    normalized === 'configured' ||
    normalized === 'sent' ||
    normalized === 'email sent'
  ) {
    tone = 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/50';
  } else if (
    normalized.includes('medium') ||
    normalized.includes('expiring') ||
    normalized.includes('partially') ||
    normalized.includes('investigation') ||
    normalized.includes('submitted for review') ||
    normalized.includes('pending') ||
    normalized === 'in progress' ||
    normalized === 'open' ||
    normalized.includes('not_configured') ||
    normalized.includes('not configured')
  ) {
    tone = 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/50';
  } else if (
    normalized.includes('high risk') ||
    normalized === 'high' ||
    normalized.includes('critical') ||
    normalized.includes('delayed') ||
    normalized.includes('expired') ||
    normalized.includes('non-compliant') ||
    normalized.includes('rejected') ||
    normalized.includes('overdue') ||
    normalized.includes('deteriorating') ||
    normalized.includes('revoked') ||
    normalized.includes('failed') ||
    normalized === 'missing'
  ) {
    tone = 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/50';
  }

  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 font-mono text-[11px] font-semibold border whitespace-nowrap shrink-0 tracking-tight ${tone}`}
    >
      [{formatBracketTag(label)}]
    </span>
  );
}

export function ConfidenceTag({ confidence }: { confidence?: 'High' | 'Medium' | 'Low' }) {
  const val = confidence || 'Low';
  const tone =
    val === 'High'
      ? 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/50'
      : val === 'Medium'
      ? 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/50'
      : 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/50';
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 font-mono text-[11px] font-semibold border whitespace-nowrap ${tone}`}>
      [CONF:{val.toUpperCase()}]
    </span>
  );
}

export function TerminalSectionHeader({
  prefix,
  title,
  subtitle,
  actions,
}: {
  prefix: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#262626] pb-4">
      <div>
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#22C55E]">
          {prefix}
        </p>
        <h2 className="mt-1 font-mono text-lg font-bold text-[#F5F5F5] tracking-tight">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-[#A1A1AA] max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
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
          className={star <= rounded ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#3F3F46]'}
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
          className="p-1 hover:bg-[#171717] border border-transparent hover:border-[#262626] transition-colors cursor-pointer"
          aria-label={`Rate ${star} stars`}
        >
          <Star
            className={`w-5 h-5 transition-colors ${
              star <= value ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#52525B] hover:text-[#F59E0B]'
            }`}
          />
        </button>
      ))}
      <span className="ml-2 text-xs font-mono font-semibold text-[#F5F5F5] tabular-nums">{value}.0 / 5.0</span>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
      <div className={`w-full ${maxWidth} bg-[#0D0D0D] border border-[#262626] overflow-hidden my-8`}>
        <div className="flex items-start justify-between gap-4 px-5 py-3.5 border-b border-[#262626] bg-[#050505]">
          <div>
            <h3 className="font-mono text-sm font-bold text-[#F5F5F5] uppercase tracking-wide">{title}</h3>
            {subtitle && <p className="text-xs text-[#A1A1AA] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#171717] border border-[#262626] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[82vh] overflow-y-auto">{children}</div>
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
    <div className="bg-[#0D0D0D] border border-[#262626] p-10 text-center">
      <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#F5F5F5]">[EMPTY] {title}</p>
      <p className="text-xs text-[#A1A1AA] mt-2 max-w-md mx-auto leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] transition-colors whitespace-nowrap cursor-pointer"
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
