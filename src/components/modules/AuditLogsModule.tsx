import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye, Lock, Search, ShieldCheck } from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../../api.ts';
import type { AuditLogEntry, UserRole } from '../../types.ts';
import { EmptyState, Modal, TerminalSectionHeader, formatUtcTimestamp } from '../ui/Primitives.tsx';

interface AuditLogsResponse {
  items: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  actionTypes: string[];
}

export default function AuditLogsModule({ role }: { role: UserRole }) {
  const [data, setData] = useState<AuditLogsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [actionType, setActionType] = useState('All');
  const [actor, setActor] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  async function loadLogs(targetPage = page) {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        search,
        action_type: actionType,
        actor,
        date_from: dateFrom,
        date_to: dateTo,
        page: String(targetPage),
        limit: '15',
      });
      const res = await apiRequest<AuditLogsResponse>(`/api/audit-logs?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs(page);
  }, [actionType, page]);

  async function handleExportCsv() {
    setExporting(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        search,
        action_type: actionType,
        actor,
        date_from: dateFrom,
        date_to: dateTo,
      });
      const stamp = new Date().toISOString().slice(0, 10);
      await downloadProtectedFile(`/api/audit-logs/export?${qs.toString()}`, `vendorpulse-audit-logs-${stamp}.csv`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to export audit logs CSV.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // AUDIT_LEDGER' : '> VENDOR // AUDIT_LEDGER'}
        title="[10] APPEND_ONLY_AUDIT_LEDGER"
        subtitle={
          role === 'company'
            ? 'Organization-scoped append-only audit ledger protected by database-level UPDATE/DELETE prevention triggers.'
            : 'Personal security events and audit records involving your vendor profile.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-2 font-mono text-[11px] font-bold bg-[#050505] border border-[#262626] text-[#22C55E]">
              <Lock className="w-3.5 h-3.5" />
              <span>TRIGGER-LOCKED · {data?.total ?? 0} EVENTS</span>
            </span>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exporting ? 'EXPORTING...' : 'EXPORT CSV'}</span>
            </button>
          </div>
        }
      />

      {/* Filters */}
      <div className="bg-[#0D0D0D] border border-[#262626] p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 flex items-center gap-2 bg-[#050505] border border-[#262626] focus-within:border-[#22C55E] px-3 py-1.5">
          <Search className="w-4 h-4 text-[#A1A1AA] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setPage(1);
                loadLogs(1);
              }
            }}
            placeholder="Search description, entity ID, IP..."
            className="w-full text-xs text-[#F5F5F5] bg-transparent placeholder:text-[#52525B] focus:outline-none"
          />
        </div>

        <select
          value={actionType}
          onChange={(e) => {
            setPage(1);
            setActionType(e.target.value);
          }}
          className="px-3 py-2 font-mono text-xs text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
        >
          <option value="All">ALL_EVENT_TYPES</option>
          {(data?.actionTypes || []).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          placeholder="Filter actor email..."
          className="px-3 py-2 font-mono text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none placeholder:text-[#52525B]"
        />

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="From date"
          className="px-3 py-2 font-mono text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
        />

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
            className="w-full px-3 py-2 font-mono text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setPage(1);
              loadLogs(1);
            }}
            className="px-3 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer shrink-0"
          >
            FILTER
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}

      {loading ? (
        <div className="h-64 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No matching audit events"
          description="Adjust your search keywords, event type filter, or date window."
        />
      ) : (
        <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] font-semibold uppercase text-[#A1A1AA]">
                  <th className="py-3 px-4">Timestamp (UTC)</th>
                  <th className="py-3 px-4">Event Type</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Summary</th>
                  <th className="py-3 px-4">IP / Session</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-xs">
                {data.items.map((log) => (
                  <tr key={log.id} className="hover:bg-[#141414] transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-[#F5F5F5] whitespace-nowrap tabular-nums">
                      {formatUtcTimestamp(log.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-1.5 py-0.5 font-mono text-[11px] font-semibold bg-[#22C55E]/10 text-[#22C55E] border border-[#22C55E]/40 whitespace-nowrap">
                        {log.action_type}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-[#F5F5F5]">{log.actor_email || 'system'}</div>
                      <div className="text-[10px] font-mono text-[#A1A1AA] uppercase">{log.actor_role}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA] whitespace-nowrap">
                      {log.entity_type}
                      {log.entity_id ? `:${log.entity_id}` : ''}
                    </td>
                    <td className="py-3 px-4 text-[#F5F5F5] max-w-sm">
                      <p className="line-clamp-2">{log.description}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA] whitespace-nowrap">
                      <div>{log.ip_address || '—'}</div>
                      {log.session_ref && <div className="text-[10px]">sid:{log.session_ref}</div>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>INSPECT</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-[#262626] bg-[#050505] flex items-center justify-between text-xs text-[#A1A1AA]">
            <span className="font-mono tabular-nums">
              PAGE {data.page} OF {data.totalPages} ({data.total} EVENTS)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 font-mono bg-[#0D0D0D] border border-[#262626] text-[#F5F5F5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>PREV</span>
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 font-mono bg-[#0D0D0D] border border-[#262626] text-[#F5F5F5] disabled:opacity-40 cursor-pointer"
              >
                <span>NEXT</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detailed Log Inspection Modal */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Audit Event #${selectedLog?.id || ''}`}
        subtitle="Append-only ledger record — updates and deletions are blocked by SQLite database triggers."
        maxWidth="max-w-2xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/40 flex items-center gap-2 text-[#22C55E]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="font-mono font-semibold">
                APPEND-ONLY TRIGGER PROTECTED · Secrets &amp; tokens automatically redacted before storage.
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Action Type</p>
                <p className="mt-0.5 font-mono font-bold text-[#22C55E]">{selectedLog.action_type}</p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Recorded Timestamp (UTC)</p>
                <p className="mt-0.5 font-mono font-bold text-[#F5F5F5]">
                  {formatUtcTimestamp(selectedLog.created_at)}
                </p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Actor</p>
                <p className="mt-0.5 font-mono font-semibold text-[#F5F5F5]">
                  {selectedLog.actor_email || 'system'} ({selectedLog.actor_role})
                </p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Target Entity</p>
                <p className="mt-0.5 font-mono text-[#F5F5F5]">
                  {selectedLog.entity_type} · ID {selectedLog.entity_id || '—'}
                </p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">IP Address &amp; Session Ref</p>
                <p className="mt-0.5 font-mono text-[#F5F5F5]">
                  {selectedLog.ip_address || '—'} · {selectedLog.session_ref || 'no-session'}
                </p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">User Agent</p>
                <p className="mt-0.5 font-mono text-[#F5F5F5] truncate" title={selectedLog.user_agent}>
                  {selectedLog.user_agent || '—'}
                </p>
              </div>
            </div>

            <div className="p-3 bg-[#050505] border border-[#262626]">
              <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Event Description</p>
              <p className="mt-1 text-sm text-[#F5F5F5]">{selectedLog.description}</p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase text-[#A1A1AA] mb-1.5">Sanitized Metadata Payload</p>
              <pre className="p-3 bg-[#050505] border border-[#262626] text-[#22C55E] font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedLog.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
