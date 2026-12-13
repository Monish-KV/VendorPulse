import React, { useEffect, useState } from 'react';
import { AlertCircle, DollarSign, FilePlus2, Search } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { ContractRecord, PaymentRecord, ProjectRecord, UserRole } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, formatCurrency } from '../ui/Primitives.tsx';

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
    try {
      const res = await apiRequest<{ contract_code: string }>('/api/contracts', {
        method: 'POST',
        body: JSON.stringify(contractForm),
      });
      setContractModal(false);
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
    try {
      const res = await apiRequest<{ remaining_balance: number }>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({ contract_id: payContract.id, ...payForm }),
      });
      setPayContract(null);
      setFeedback(`Payment recorded. Remaining contract balance: ${formatCurrency(res.remaining_balance)}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record payment.');
    }
  }

  const totalValue = contracts.reduce((acc, c) => acc + c.total_amount, 0);
  const totalPaid = contracts.reduce((acc, c) => acc + c.total_paid, 0);
  const totalOutstanding = contracts.reduce((acc, c) => acc + c.outstanding_amount, 0);
  const expiringSoonCount = contracts.filter((c) => c.is_expiring_within_7_days).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Contracts &amp; Payment Ledger</h2>
          <p className="text-sm text-slate-500">
            Track contract terms, 7-day expiry alerts, paid amounts, and exact outstanding balances.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setView('contracts')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                view === 'contracts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Contracts ({contracts.length})
            </button>
            <button
              type="button"
              onClick={() => setView('payments')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                view === 'payments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Payment History ({payments.length})
            </button>
          </div>

          {role === 'company' && (
            <button
              type="button"
              onClick={() => setContractModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>Create Contract</span>
            </button>
          )}
        </div>
      </div>

      {/* Accounting Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Contract Value</p>
          <p className="mt-1 text-xl font-bold font-mono text-slate-900 tabular-nums">{formatCurrency(totalValue)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Paid</p>
          <p className="mt-1 text-xl font-bold font-mono text-emerald-700 tabular-nums">{formatCurrency(totalPaid)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Outstanding Amount</p>
          <p className="mt-1 text-xl font-bold font-mono text-amber-700 tabular-nums">
            {formatCurrency(totalOutstanding)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Expiring Within 7 Days</p>
          <p className="mt-1 text-xl font-bold font-mono text-red-700 tabular-nums">{expiringSoonCount}</p>
        </div>
      </div>

      {expiringSoonCount > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>Contract Expiry Alert:</strong> {expiringSoonCount} contract{expiringSoonCount > 1 ? 's' : ''} will expire within the next 7 days. Review renewal or final settlement below.
          </span>
        </div>
      )}

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
      {feedback && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{feedback}</div>
      )}

      {view === 'contracts' && (
        <>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            {['All', 'Active', 'Expiring Soon', 'Completed', 'Expired'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="h-52 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ) : contracts.length === 0 ? (
            <EmptyState
              title="No contracts found"
              description="Contracts bind approved projects with clear start/end dates, amounts, and payment tracking."
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Contract &amp; Project</th>
                      <th className="py-3 px-4">{role === 'company' ? 'Vendor' : 'Company'}</th>
                      <th className="py-3 px-4">Expiry Date</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4 text-right">Outstanding</th>
                      <th className="py-3 px-4">Status</th>
                      {role === 'company' && <th className="py-3 px-4 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {contracts.map((c) => (
                      <tr
                        key={c.id}
                        className={c.is_expiring_within_7_days ? 'bg-amber-50/40' : 'hover:bg-slate-50/80'}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-mono text-xs text-slate-500">{c.contract_code}</div>
                          <div className="font-semibold text-slate-900">{c.title}</div>
                          <div className="text-xs text-slate-500">{c.project_title}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700">
                          {role === 'company' ? c.vendor_name : c.company_name}
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums">
                          <div className="text-slate-800 font-medium">{c.end_date}</div>
                          {c.is_expiring_within_7_days && (
                            <div className="text-amber-700 font-semibold">
                              Expires in {c.days_remaining}d
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrency(c.total_amount)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatCurrency(c.total_paid)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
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
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <DollarSign className="w-3.5 h-3.5" />
                                <span>Record Payment</span>
                              </button>
                            ) : (
                              <span className="text-xs text-emerald-700 font-medium">Settled</span>
                            )}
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
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={paymentSearch}
              onChange={(e) => setPaymentSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadAll()}
              placeholder="Search payments by contract code, vendor, method, or reference..."
              className="w-full text-sm focus:outline-none"
            />
            <button type="button" onClick={loadAll} className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer">
              Search
            </button>
          </div>

          {payments.length === 0 ? (
            <EmptyState
              title="No payment transactions recorded"
              description="Payments recorded against active contracts appear here with full audit details."
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Date &amp; Reference</th>
                      <th className="py-3 px-4">Contract</th>
                      <th className="py-3 px-4">{role === 'company' ? 'Vendor' : 'Company'}</th>
                      <th className="py-3 px-4">Method &amp; Description</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {payments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-xs">
                          <div className="font-medium text-slate-900 tabular-nums">{pay.payment_date}</div>
                          <div className="font-mono text-slate-500">{pay.reference_no || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-mono text-slate-500">{pay.contract_code}</div>
                          <div className="font-medium text-slate-800">{pay.contract_title}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {role === 'company' ? pay.vendor_name : pay.company_name}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div className="font-medium text-slate-800">{pay.payment_method}</div>
                          <div>{pay.description || 'Contract payment tranche'}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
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
          <p className="text-sm text-slate-600">
            You need at least one approved project before creating a contract. Approve a vendor application first.
          </p>
        ) : (
          <form onSubmit={handleCreateContract} className="space-y-3.5 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Related Project</label>
              <select
                value={contractForm.project_id}
                onChange={(e) => setContractForm({ ...contractForm, project_id: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.vendor_name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contract Title</label>
              <input
                type="text"
                required
                value={contractForm.title}
                onChange={(e) => setContractForm({ ...contractForm, title: e.target.value })}
                placeholder="Master Services Agreement — Phase 1"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={contractForm.start_date}
                  onChange={(e) => setContractForm({ ...contractForm, start_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={contractForm.end_date}
                  onChange={(e) => setContractForm({ ...contractForm, end_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Total Amount (USD)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={contractForm.total_amount}
                  onChange={(e) => setContractForm({ ...contractForm, total_amount: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contract Terms / Description</label>
              <textarea
                rows={3}
                value={contractForm.description}
                onChange={(e) => setContractForm({ ...contractForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setContractModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
              >
                Create Contract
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (USD)</label>
              <input
                type="number"
                required
                min={1}
                max={payContract?.outstanding_amount}
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={payForm.payment_date}
                onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
              <select
                value={payForm.payment_method}
                onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option>ACH Wire Transfer</option>
                <option>Corporate ACH</option>
                <option>Wire Transfer</option>
                <option>Corporate Check</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reference Number</label>
              <input
                type="text"
                value={payForm.reference_no}
                onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })}
                placeholder="e.g. ACH-99104"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Payment Description</label>
            <input
              type="text"
              value={payForm.description}
              onChange={(e) => setPayForm({ ...payForm, description: e.target.value })}
              placeholder="Milestone 2 settlement"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPayContract(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Confirm Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
