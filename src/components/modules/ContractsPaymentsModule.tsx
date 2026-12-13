import React, { useEffect, useState } from 'react';
import { AlertCircle, DollarSign, FilePlus2, Pencil, RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { ContractRecord, PaymentRecord, ProjectRecord, UserRole } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, TerminalSectionHeader, formatCurrency } from '../ui/Primitives.tsx';

export default function ContractsPaymentsModule({
  role,
  initialView = 'contracts',
}: {
  role: UserRole;
  initialView?: 'contracts' | 'payments';
}) {
  const [view, setView] = useState<'contracts' | 'payments'>(initialView);
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [contractModal, setContractModal] = useState(false);
  const [contractForm, setContractForm] = useState({
    project_id: 0,
    title: '',
    description: '',
    upcoming_obligations: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
    total_amount: 25000,
  });

  const [payContract, setPayContract] = useState<ContractRecord | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    payment_date: new Date().toISOString().slice(0, 10),
    payment_method: 'ACH Wire Transfer',
    reference_no: '',
    description: '',
  });

  const [renewContract, setRenewContract] = useState<ContractRecord | null>(null);
  const [renewForm, setRenewForm] = useState({
    new_end_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    additional_amount: 0,
    upcoming_obligations: '',
    renewal_notes: '',
  });

  const [editObligationsContract, setEditObligationsContract] = useState<ContractRecord | null>(null);
  const [obligationsForm, setObligationsForm] = useState({
    upcoming_obligations: '',
    description: '',
  });

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  async function loadAll() {
    setLoading(true);
    try {
      const [cRows, pRows] = await Promise.all([
        apiRequest<ContractRecord[]>(`/api/contracts?status=${encodeURIComponent(statusFilter)}`),
        apiRequest<PaymentRecord[]>(`/api/payments?search=${encodeURIComponent(paymentSearch)}`),
      ]);
      setContracts(cRows);
      setPayments(pRows);
      if (role === 'company') {
        const projRows = await apiRequest<ProjectRecord[]>('/api/projects');
        setProjects(projRows);
        if (projRows.length > 0 && contractForm.project_id === 0) {
          setContractForm((prev) => ({ ...prev, project_id: projRows[0].id }));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load contracts and payments.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  async function handleCreateContract(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ contract_code: string }>('/api/contracts', {
        method: 'POST',
        body: JSON.stringify(contractForm),
      });
      setContractModal(false);
      setContractForm((prev) => ({ ...prev, title: '', description: '', upcoming_obligations: '' }));
      setFeedback(`Contract ${res.contract_code} created and both parties notified.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create contract.');
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payContract) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ remaining_balance: number }>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({ contract_id: payContract.id, ...payForm }),
      });
      setPayContract(null);
      setFeedback(`Payment recorded. Remaining balance: ${formatCurrency(res.remaining_balance)}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record payment.');
    }
  }

  async function handleRenewContract(e: React.FormEvent) {
    e.preventDefault();
    if (!renewContract) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/contracts/${renewContract.id}/renew`, {
        method: 'POST',
        body: JSON.stringify(renewForm),
      });
      setRenewContract(null);
      setFeedback(res.message);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to renew contract.');
    }
  }

  async function handleSaveObligations(e: React.FormEvent) {
    e.preventDefault();
    if (!editObligationsContract) return;
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/contracts/${editObligationsContract.id}`, {
        method: 'PATCH',
        body: JSON.stringify(obligationsForm),
      });
      setEditObligationsContract(null);
      setFeedback('Contract obligations and terms updated.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update obligations.');
    }
  }

  const totalValue = contracts.reduce((acc, c) => acc + c.total_amount, 0);
  const totalPaid = contracts.reduce((acc, c) => acc + c.total_paid, 0);
  const totalOutstanding = contracts.reduce((acc, c) => acc + c.outstanding_amount, 0);
  const expiringSoonCount = contracts.filter((c) => c.is_expiring_within_7_days).length;

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // COMMERCIAL' : '> VENDOR // COMMERCIAL'}
        title={view === 'contracts' ? '[03] CONTRACT_REGISTRY' : '[06] PAYMENT_LEDGER'}
        subtitle="Track active agreements, renewal cycles, upcoming obligations, 7-day expiry alerts, and exact payment settlement balances."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center border border-[#262626] bg-[#0D0D0D]">
              <button
                type="button"
                onClick={() => setView('contracts')}
                className={`px-3 py-2 font-mono text-xs font-bold cursor-pointer ${
                  view === 'contracts' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                CONTRACTS ({contracts.length})
              </button>
              <button
                type="button"
                onClick={() => setView('payments')}
                className={`px-3 py-2 font-mono text-xs font-bold border-l border-[#262626] cursor-pointer ${
                  view === 'payments' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                PAYMENTS ({payments.length})
              </button>
            </div>

            {role === 'company' && (
              <button
                type="button"
                onClick={() => setContractModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] whitespace-nowrap cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>CREATE CONTRACT</span>
              </button>
            )}
          </div>
        }
      />

      {/* Accounting Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D0D0D] border border-[#262626] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">Total Contract Value</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#F5F5F5] tabular-nums">
            {formatCurrency(totalValue)}
          </p>
        </div>
        <div className="bg-[#0D0D0D] border border-[#262626] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">Total Settled</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#22C55E] tabular-nums">
            {formatCurrency(totalPaid)}
          </p>
        </div>
        <div className="bg-[#0D0D0D] border border-[#262626] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">Outstanding Exposure</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#F59E0B] tabular-nums">
            {formatCurrency(totalOutstanding)}
          </p>
        </div>
        <div className="bg-[#0D0D0D] border border-[#262626] p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">Expiring &lt;= 7 Days</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#EF4444] tabular-nums">{expiringSoonCount}</p>
        </div>
      </div>

      {expiringSoonCount > 0 && (
        <div className="p-3.5 bg-[#F59E0B]/10 border border-[#F59E0B]/50 flex items-start gap-3 text-xs text-[#F5F5F5]">
          <AlertCircle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
          <span>
            <strong className="font-mono text-[#F59E0B] uppercase">CONTRACT_EXPIRY_ALERT:</strong> {expiringSoonCount}{' '}
            contract{expiringSoonCount > 1 ? 's' : ''} expire within 7 days. Execute renewal or final settlement below.
          </span>
        </div>
      )}

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
          [OK] {feedback}
        </div>
      )}

      {view === 'contracts' && (
        <>
          <div className="flex flex-wrap items-center border border-[#262626] bg-[#0D0D0D] w-fit">
            {['All', 'Active', 'Expiring Soon', 'Completed', 'Expired'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 font-mono text-[11px] font-bold border-r last:border-r-0 border-[#262626] cursor-pointer ${
                  statusFilter === st ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                {st.toUpperCase()}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="h-52 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
          ) : contracts.length === 0 ? (
            <EmptyState
              title="No contracts found"
              description="Contracts bind approved projects with clear start/end dates, obligations, and payment tracking."
            />
          ) : (
            <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] font-semibold uppercase text-[#A1A1AA]">
                      <th className="py-3 px-4">Contract &amp; Obligations</th>
                      <th className="py-3 px-4">{role === 'company' ? 'Vendor' : 'Company'}</th>
                      <th className="py-3 px-4">Term &amp; Renewals</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4 text-right">Outstanding</th>
                      <th className="py-3 px-4">State</th>
                      {role === 'company' && <th className="py-3 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262626] text-sm">
                    {contracts.map((c) => (
                      <tr
                        key={c.id}
                        className={c.is_expiring_within_7_days ? 'bg-[#F59E0B]/5' : 'hover:bg-[#141414]'}
                      >
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="font-mono text-[11px] text-[#22C55E]">{c.contract_code}</div>
                          <div className="font-mono text-xs font-bold text-[#F5F5F5]">{c.title}</div>
                          <div className="text-xs text-[#A1A1AA]">{c.project_title}</div>
                          {c.upcoming_obligations && (
                            <p className="mt-1.5 p-1.5 bg-[#050505] border border-[#262626] font-mono text-[10px] text-[#A1A1AA]">
                              OBLIGATION: {c.upcoming_obligations}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#F5F5F5]">
                          {role === 'company' ? c.vendor_name : c.company_name}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                          <div className="text-[#F5F5F5] font-medium">END {c.end_date}</div>
                          {c.is_expiring_within_7_days && (
                            <div className="text-[#F59E0B] font-bold">EXPIRES IN {c.days_remaining}D</div>
                          )}
                          {(c.renewal_count ?? 0) > 0 && (
                            <div className="text-[10px] text-[#22C55E]">RENEWALS: {c.renewal_count}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#F5F5F5]">
                          {formatCurrency(c.total_amount)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#22C55E]">
                          {formatCurrency(c.total_paid)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs font-bold tabular-nums text-[#F5F5F5]">
                          {formatCurrency(c.outstanding_amount)}
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <div>
                            <StatusIndicator label={c.status} />
                          </div>
                          <div>
                            <StatusIndicator label={c.payment_status} />
                          </div>
                        </td>
                        {role === 'company' && (
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex flex-col items-end gap-1.5">
                              {c.outstanding_amount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayContract(c);
                                    setPayForm({
                                      amount: c.outstanding_amount,
                                      payment_date: new Date().toISOString().slice(0, 10),
                                      payment_method: 'ACH Wire Transfer',
                                      reference_no: '',
                                      description: '',
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[11px] font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer whitespace-nowrap"
                                >
                                  <DollarSign className="w-3 h-3" />
                                  <span>PAY</span>
                                </button>
                              ) : (
                                <span className="font-mono text-[10px] text-[#22C55E] font-bold">[SETTLED]</span>
                              )}

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenewContract(c);
                                    setRenewForm({
                                      new_end_date: new Date(
                                        Math.max(Date.now(), new Date(c.end_date).getTime()) + 180 * 86400000
                                      )
                                        .toISOString()
                                        .slice(0, 10),
                                      additional_amount: 0,
                                      upcoming_obligations: c.upcoming_obligations || '',
                                      renewal_notes: '',
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] font-semibold text-[#F5F5F5] bg-[#050505] border border-[#262626] hover:border-[#22C55E] cursor-pointer"
                                  title="Renew Contract"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>RENEW</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditObligationsContract(c);
                                    setObligationsForm({
                                      upcoming_obligations: c.upcoming_obligations || '',
                                      description: c.description || '',
                                    });
                                  }}
                                  className="p-1 text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#050505] border border-[#262626] cursor-pointer"
                                  title="Edit Obligations"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {view === 'payments' && (
        <div className="space-y-4">
          <div className="bg-[#0D0D0D] border border-[#262626] p-3 flex items-center gap-2 focus-within:border-[#22C55E]">
            <Search className="w-4 h-4 text-[#A1A1AA]" />
            <input
              type="text"
              value={paymentSearch}
              onChange={(e) => setPaymentSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadAll()}
              placeholder="Search payments by contract code, vendor, method, or reference..."
              className="w-full text-xs text-[#F5F5F5] bg-transparent placeholder:text-[#52525B] focus:outline-none"
            />
            <button
              type="button"
              onClick={loadAll}
              className="font-mono text-[11px] font-bold text-[#22C55E] hover:underline cursor-pointer uppercase"
            >
              Query
            </button>
          </div>

          {payments.length === 0 ? (
            <EmptyState
              title="No payment transactions recorded"
              description="Payments recorded against active contracts appear here with full audit details."
            />
          ) : (
            <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] font-semibold uppercase text-[#A1A1AA]">
                      <th className="py-3 px-4">Date &amp; Reference</th>
                      <th className="py-3 px-4">Contract</th>
                      <th className="py-3 px-4">{role === 'company' ? 'Vendor' : 'Company'}</th>
                      <th className="py-3 px-4">Method &amp; Description</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262626] text-sm">
                    {payments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-[#141414]">
                        <td className="py-3 px-4 font-mono text-xs">
                          <div className="font-semibold text-[#F5F5F5] tabular-nums">{pay.payment_date}</div>
                          <div className="text-[11px] text-[#A1A1AA]">{pay.reference_no || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-mono text-[#22C55E]">{pay.contract_code}</div>
                          <div className="font-medium text-[#F5F5F5]">{pay.contract_title}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#F5F5F5]">
                          {role === 'company' ? pay.vendor_name : pay.company_name}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#A1A1AA]">
                          <div className="font-mono text-[#F5F5F5]">{pay.payment_method}</div>
                          <div>{pay.description || 'Contract payment tranche'}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[#22C55E] tabular-nums">
                          {formatCurrency(pay.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Contract Modal */}
      <Modal
        open={contractModal}
        onClose={() => setContractModal(false)}
        title="Create Project Contract"
        subtitle="Issue a formal contract tied to an approved project."
      >
        {projects.length === 0 ? (
          <p className="text-sm text-[#A1A1AA]">
            You need at least one approved project before creating a contract. Approve a vendor application first.
          </p>
        ) : (
          <form onSubmit={handleCreateContract} className="space-y-3.5 text-sm">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Related Project
              </label>
              <select
                value={contractForm.project_id}
                onChange={(e) => setContractForm({ ...contractForm, project_id: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.vendor_name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Contract Title
              </label>
              <input
                type="text"
                required
                value={contractForm.title}
                onChange={(e) => setContractForm({ ...contractForm, title: e.target.value })}
                placeholder="Master Services Agreement — Phase 1"
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={contractForm.start_date}
                  onChange={(e) => setContractForm({ ...contractForm, start_date: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  required
                  value={contractForm.end_date}
                  onChange={(e) => setContractForm({ ...contractForm, end_date: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Amount (USD)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={contractForm.total_amount}
                  onChange={(e) => setContractForm({ ...contractForm, total_amount: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Upcoming Obligations / SLA Checkpoints
              </label>
              <input
                type="text"
                value={contractForm.upcoming_obligations}
                onChange={(e) => setContractForm({ ...contractForm, upcoming_obligations: e.target.value })}
                placeholder="e.g., Quarterly SOC2 attestation & Q3 SLA audit review"
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Contract Terms / Description
              </label>
              <textarea
                rows={3}
                value={contractForm.description}
                onChange={(e) => setContractForm({ ...contractForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setContractModal(false)}
                className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="submit"
                className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
              >
                CREATE CONTRACT
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payContract)}
        onClose={() => setPayContract(null)}
        title={`Record Payment (${payContract?.contract_code || ''})`}
        subtitle={
          payContract
            ? `Remaining Balance: ${formatCurrency(payContract.outstanding_amount)} · Vendor: ${payContract.vendor_name}`
            : ''
        }
      >
        <form onSubmit={handleRecordPayment} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Amount (USD)
              </label>
              <input
                type="number"
                required
                min={1}
                max={payContract?.outstanding_amount}
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Payment Date
              </label>
              <input
                type="date"
                required
                value={payForm.payment_date}
                onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Payment Method
              </label>
              <select
                value={payForm.payment_method}
                onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option>ACH Wire Transfer</option>
                <option>Corporate ACH</option>
                <option>Wire Transfer</option>
                <option>Corporate Check</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Reference Number
              </label>
              <input
                type="text"
                value={payForm.reference_no}
                onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })}
                placeholder="e.g. ACH-99104"
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Payment Description
            </label>
            <input
              type="text"
              value={payForm.description}
              onChange={(e) => setPayForm({ ...payForm, description: e.target.value })}
              placeholder="Milestone 2 settlement"
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPayContract(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              CONFIRM PAYMENT
            </button>
          </div>
        </form>
      </Modal>

      {/* Renew Contract Modal */}
      <Modal
        open={Boolean(renewContract)}
        onClose={() => setRenewContract(null)}
        title={`Renew Contract (${renewContract?.contract_code || ''})`}
        subtitle={
          renewContract
            ? `${renewContract.title} · Current End: ${renewContract.end_date} · Current Value: ${formatCurrency(renewContract.total_amount)}`
            : ''
        }
      >
        <form onSubmit={handleRenewContract} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                New End Date
              </label>
              <input
                type="date"
                required
                value={renewForm.new_end_date}
                onChange={(e) => setRenewForm({ ...renewForm, new_end_date: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Additional Value (USD)
              </label>
              <input
                type="number"
                min={0}
                value={renewForm.additional_amount}
                onChange={(e) => setRenewForm({ ...renewForm, additional_amount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Upcoming Obligations
            </label>
            <input
              type="text"
              value={renewForm.upcoming_obligations}
              onChange={(e) => setRenewForm({ ...renewForm, upcoming_obligations: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Renewal Notes
            </label>
            <textarea
              rows={2}
              value={renewForm.renewal_notes}
              onChange={(e) => setRenewForm({ ...renewForm, renewal_notes: e.target.value })}
              placeholder="Document extension terms, rate lock, or SLA updates..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRenewContract(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              EXECUTE RENEWAL
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Obligations Modal */}
      <Modal
        open={Boolean(editObligationsContract)}
        onClose={() => setEditObligationsContract(null)}
        title={`Update Obligations (${editObligationsContract?.contract_code || ''})`}
      >
        <form onSubmit={handleSaveObligations} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Upcoming Obligations
            </label>
            <input
              type="text"
              value={obligationsForm.upcoming_obligations}
              onChange={(e) => setObligationsForm({ ...obligationsForm, upcoming_obligations: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Contract Description
            </label>
            <textarea
              rows={3}
              value={obligationsForm.description}
              onChange={(e) => setObligationsForm({ ...obligationsForm, description: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditObligationsContract(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SAVE OBLIGATIONS
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
