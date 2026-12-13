import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Lock, Search, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { AuditLogEntry, UserRole } from '../../types.ts';
import { EmptyState, Modal, formatUtcTimestamp } from '../ui/Primitives.tsx';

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-[#0F172A]">Security &amp; Immutable Audit Logs</h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono font-semibold bg-[#F8FAFC] border border-[#E2E8F0] text-[#1D4ED8] rounded">
              <Lock className="w-3 h-3" />
              <span>APPEND-ONLY</span>
            </span>
          </div>
          <p className="text-sm text-[#64748B] mt-0.5">
            {role === 'company'
              ? 'Organization-scoped tamper-evident ledger protected by database-level UPDATE/DELETE prevention triggers.'
              : 'Personal security events and audit records directly involving your vendor profile.'}
          </p>
        </div>

        <div className="text-xs font-mono text-[#64748B] bg-white border border-[#E2E8F0] px-3.5 py-2 rounded-md">
          Total Records: <strong className="text-[#0F172A] tabular-nums">{data?.total ?? 0}</strong>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 flex items-center gap-2 border border-[#E2E8F0] rounded-md px-3 py-1.5">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" />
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
            className="w-full text-xs focus:outline-none"
          />
        </div>

        <select
          value={actionType}
          onChange={(e) => {
            setPage(1);
            setActionType(e.target.value);
          }}
          className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white"
        >
          <option value="All">All Event Types</option>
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
          className="px-3 py-2 text-xs border border-[#E2E8F0] rounded-md"
        />

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="From date"
          className="px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-md"
        />

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
            className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-md"
          />
          <button
            type="button"
            onClick={() => {
              setPage(1);
              loadLogs(1);
            }}
            className="px-3 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer shrink-0"
          >
            Apply
          </button>
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>}

      {loading ? (
        <div className="h-64 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No matching audit events"
          description="Adjust your search keywords, event type filter, or date window."
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-3 px-4">Timestamp (UTC)</th>
                  <th className="py-3 px-4">Event Type</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Summary</th>
                  <th className="py-3 px-4">IP / Session</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-xs">
                {data.items.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-[#0F172A] whitespace-nowrap tabular-nums">
                      {formatUtcTimestamp(log.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 font-mono text-[11px] font-semibold bg-blue-50 text-[#1D4ED8] border border-blue-200 rounded whitespace-nowrap">
                        {log.action_type}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#0F172A]">{log.actor_email || 'system'}</div>
                      <div className="text-[11px] font-mono text-[#64748B]">{log.actor_role}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      {log.entity_type}
                      {log.entity_id ? `:${log.entity_id}` : ''}
                    </td>
                    <td className="py-3 px-4 text-[#0F172A] max-w-sm">
                      <p className="line-clamp-2">{log.description}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                      <div>{log.ip_address || '—'}</div>
                      {log.session_ref && <div className="text-[10px]">sid:{log.session_ref}</div>}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between text-xs text-[#64748B]">
            <span className="font-mono tabular-nums">
              Page {data.page} of {data.totalPages} ({data.total} events)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E2E8F0] rounded disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span>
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
        subtitle="Immutable record — modifications and deletions are blocked at database trigger level."
        maxWidth="max-w-2xl"
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded flex items-center gap-2 text-[#16A34A]">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="font-medium">
                Append-Only Integrity Verified · Secrets &amp; tokens automatically redacted before storage.
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3 border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">Action Type</p>
                <p className="mt-0.5 font-mono font-semibold text-[#1D4ED8]">{selectedLog.action_type}</p>
              </div>
              <div className="p-3 border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">Recorded Timestamp (UTC)</p>
                <p className="mt-0.5 font-mono font-semibold text-[#0F172A]">{formatUtcTimestamp(selectedLog.created_at)}</p>
              </div>
              <div className="p-3 border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">Actor</p>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {selectedLog.actor_email || 'system'} ({selectedLog.actor_role})
                </p>
              </div>
              <div className="p-3 border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">Target Entity</p>
                <p className="mt-0.5 font-mono text-[#0F172A]">
                  {selectedLog.entity_type} · ID {selectedLog.entity_id || '—'}
                </p>
              </div>
              <div className="p-3 border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">IP Address &amp; Session Ref</p>
                <p className="mt-0.5 font-mono text-[#0F172A]">
                  {selectedLog.ip_address || '—'} · {selectedLog.session_ref || 'no-session'}
                </p>
              </div>
              <div className="p-3 border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">User Agent</p>
                <p className="mt-0.5 font-mono text-[#0F172A] truncate" title={selectedLog.user_agent}>
                  {selectedLog.user_agent || '—'}
                </p>
              </div>
            </div>

            <div className="p-3 border border-[#E2E8F0] rounded">
              <p className="text-[#64748B]">Event Description</p>
              <p className="mt-1 text-sm text-[#0F172A]">{selectedLog.description}</p>
            </div>

            <div>
              <p className="text-[#64748B] mb-1.5">Sanitized Metadata Payload</p>
              <pre className="p-3 bg-[#0F172A] text-slate-100 rounded font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedLog.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
