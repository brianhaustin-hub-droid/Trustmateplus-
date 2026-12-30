import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Modal';
import {
  getAdminPaymentSettings,
  getAdminPaymentSummary,
  listAdminContactUnlocks,
  listAdminPaymentAuditLogs,
  listAdminPayments,
  listAdminWebhookEvents,
  reconcileAdminPayment,
  setAdminPaymentCheckoutEnabled,
  type AdminContactUnlockRow,
  type AdminPaymentAuditRow,
  type AdminPaymentRow,
  type AdminPaymentSettings,
  type AdminPaymentSummary,
  type AdminWebhookEventRow,
} from '../../services/adminService';
import { formatKes } from '../../utils/format';

type Section = 'transactions' | 'webhooks' | 'unlocks' | 'audit';

const PAGE_SIZE = 25;
const fieldClass = 'w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]';
const labelClass = 'block text-xs font-semibold text-[#262626] mb-1';

function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusTone(status: string): string {
  if (['successful', 'processed', 'active', 'enabled', 'verified'].includes(status)) return 'text-[#16864A] bg-[#16864A]/10';
  if (['failed', 'rejected', 'reversed', 'revoked', 'blocked', 'unverified'].includes(status)) return 'text-[#B42318] bg-[#B42318]/10';
  if (['pending', 'received', 'ignored', 'disabled', 'inactive'].includes(status)) return 'text-[#9A6700] bg-[#9A6700]/10';
  return 'text-[#737373] bg-[#F5F5F5]';
}

const Badge: React.FC<{ label: string; tone?: string }> = ({ label, tone }) => (
  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize whitespace-nowrap ${tone ?? statusTone(label)}`}>
    {label.replace(/_/g, ' ')}
  </span>
);

const Pager: React.FC<{
  page: number;
  total: number;
  onPage: (page: number) => void;
}> = ({ page, total, onPage }) => {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-[#DBDBDB] text-xs text-[#737373]">
      <span>
        Page {page} of {pages} · {total} record{total === 1 ? '' : 's'}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DBDBDB] bg-white disabled:opacity-40"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Previous
        </button>
        <button
          type="button"
          onClick={() => onPage(Math.min(pages, page + 1))}
          disabled={page >= pages}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DBDBDB] bg-white disabled:opacity-40"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const AdminPaymentsDashboard: React.FC = () => {
  const { pushToast } = useApp();

  const [settings, setSettings] = useState<AdminPaymentSettings | null>(null);
  const [summary, setSummary] = useState<AdminPaymentSummary | null>(null);
  const [section, setSection] = useState<Section>('transactions');

  // Transactions
  const [payItems, setPayItems] = useState<AdminPaymentRow[]>([]);
  const [payTotal, setPayTotal] = useState(0);
  const [payPage, setPayPage] = useState(1);
  const [paySearchDraft, setPaySearchDraft] = useState('');
  const [paySearch, setPaySearch] = useState('');
  const [payStatus, setPayStatus] = useState('all');
  const [payFrom, setPayFrom] = useState('');
  const [payTo, setPayTo] = useState('');
  const [payLoading, setPayLoading] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);

  // Webhooks
  const [hookItems, setHookItems] = useState<AdminWebhookEventRow[]>([]);
  const [hookTotal, setHookTotal] = useState(0);
  const [hookPage, setHookPage] = useState(1);
  const [hookSearchDraft, setHookSearchDraft] = useState('');
  const [hookSearch, setHookSearch] = useState('');
  const [hookStatus, setHookStatus] = useState('all');
  const [hookVerified, setHookVerified] = useState('all');
  const [hookLoading, setHookLoading] = useState(false);

  // Unlocks
  const [unlockItems, setUnlockItems] = useState<AdminContactUnlockRow[]>([]);
  const [unlockTotal, setUnlockTotal] = useState(0);
  const [unlockPage, setUnlockPage] = useState(1);
  const [unlockSearchDraft, setUnlockSearchDraft] = useState('');
  const [unlockSearch, setUnlockSearch] = useState('');
  const [unlockLoading, setUnlockLoading] = useState(false);

  // Audit
  const [auditItems, setAuditItems] = useState<AdminPaymentAuditRow[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditSearchDraft, setAuditSearchDraft] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);

  // Checkout switch
  const [switchBusy, setSwitchBusy] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableReason, setDisableReason] = useState('');

  const loadCore = useCallback(async () => {
    const [settingsRes, summaryRes] = await Promise.all([
      getAdminPaymentSettings(),
      getAdminPaymentSummary(),
    ]);
    if (settingsRes.ok) setSettings(settingsRes.data);
    if (summaryRes.ok) setSummary(summaryRes.data);
  }, []);

  const loadPayments = useCallback(async () => {
    setPayLoading(true);
    const res = await listAdminPayments({
      search: paySearch,
      status: payStatus,
      dateFrom: payFrom,
      dateTo: payTo,
      page: payPage,
      pageSize: PAGE_SIZE,
    });
    setPayLoading(false);
    if (!res.ok) {
      pushToast('error', 'Payments unavailable', res.error.message);
      return;
    }
    setPayItems(res.data.items);
    setPayTotal(res.data.total);
  }, [paySearch, payStatus, payFrom, payTo, payPage, pushToast]);

  const loadHooks = useCallback(async () => {
    setHookLoading(true);
    const res = await listAdminWebhookEvents({
      search: hookSearch,
      status: hookStatus,
      verified: hookVerified,
      page: hookPage,
      pageSize: PAGE_SIZE,
    });
    setHookLoading(false);
    if (!res.ok) {
      pushToast('error', 'Webhook history unavailable', res.error.message);
      return;
    }
    setHookItems(res.data.items);
    setHookTotal(res.data.total);
  }, [hookSearch, hookStatus, hookVerified, hookPage, pushToast]);

  const loadUnlocks = useCallback(async () => {
    setUnlockLoading(true);
    const res = await listAdminContactUnlocks({
      search: unlockSearch,
      page: unlockPage,
      pageSize: PAGE_SIZE,
    });
    setUnlockLoading(false);
    if (!res.ok) {
      pushToast('error', 'Unlock history unavailable', res.error.message);
      return;
    }
    setUnlockItems(res.data.items);
    setUnlockTotal(res.data.total);
  }, [unlockSearch, unlockPage, pushToast]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    const res = await listAdminPaymentAuditLogs({
      search: auditSearch,
      action: auditAction,
      page: auditPage,
      pageSize: PAGE_SIZE,
    });
    setAuditLoading(false);
    if (!res.ok) {
      pushToast('error', 'Payment audit history unavailable', res.error.message);
      return;
    }
    setAuditItems(res.data.items);
    setAuditTotal(res.data.total);
  }, [auditSearch, auditAction, auditPage, pushToast]);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    void loadHooks();
  }, [loadHooks]);

  useEffect(() => {
    void loadUnlocks();
  }, [loadUnlocks]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const refreshAll = () => {
    void loadCore();
    void loadPayments();
    void loadHooks();
    void loadUnlocks();
    void loadAudit();
  };

  const submitPaySearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (paySearch === paySearchDraft.trim() && payPage === 1) void loadPayments();
    else {
      setPayPage(1);
      setPaySearch(paySearchDraft.trim());
    }
  };

  const submitHookSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (hookSearch === hookSearchDraft.trim() && hookPage === 1) void loadHooks();
    else {
      setHookPage(1);
      setHookSearch(hookSearchDraft.trim());
    }
  };

  const submitUnlockSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (unlockSearch === unlockSearchDraft.trim() && unlockPage === 1) void loadUnlocks();
    else {
      setUnlockPage(1);
      setUnlockSearch(unlockSearchDraft.trim());
    }
  };

  const submitAuditSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (auditSearch === auditSearchDraft.trim() && auditPage === 1) void loadAudit();
    else {
      setAuditPage(1);
      setAuditSearch(auditSearchDraft.trim());
    }
  };

  const handleReconcile = async (row: AdminPaymentRow) => {
    setReconcilingId(row.id);
    const res = await reconcileAdminPayment({ paymentId: row.id, reference: row.reference });
    setReconcilingId(null);
    if (!res.ok) {
      pushToast('error', 'Reconciliation failed', res.error.message);
      void loadAudit();
      return;
    }
    pushToast(
      res.data.verified ? 'success' : 'error',
      res.data.verified ? 'Payment verified and reconciled' : 'Reconciliation checked',
      res.data.message || res.data.outcome
    );
    void loadPayments();
    void loadCore();
    void loadAudit();
    void loadUnlocks();
  };

  const applyCheckoutSwitch = async (enabled: boolean, reason?: string) => {
    setSwitchBusy(true);
    const res = await setAdminPaymentCheckoutEnabled(enabled, reason);
    setSwitchBusy(false);
    if (!res.ok) {
      pushToast('error', 'Payment switch not updated', res.error.message);
      return;
    }
    setSettings(res.data);
    setDisableOpen(false);
    setDisableReason('');
    pushToast('success', enabled ? 'Live checkout enabled' : 'Live checkout disabled', 'The change was recorded in the payment audit log.');
    void loadAudit();
    void loadCore();
  };

  const summaryCards = [
    { label: 'Successful payments', value: String(summary?.successful_count ?? 0) },
    { label: 'Pending payments', value: String(summary?.pending_count ?? 0) },
    { label: 'Failed payments', value: String(summary?.failed_count ?? 0) },
    { label: 'Expired payments', value: String(summary?.expired_count ?? 0) },
    { label: 'Reversed payments', value: String(summary?.reversed_count ?? 0) },
    { label: 'Total KES collected', value: formatKes(Number(summary?.total_collected_kes ?? 0)) },
  ];

  const sections: Array<{ id: Section; label: string }> = [
    { id: 'transactions', label: 'Transactions' },
    { id: 'webhooks', label: 'Webhook events' },
    { id: 'unlocks', label: 'Contact unlocks' },
    { id: 'audit', label: 'Payment audit log' },
  ];

  const statusBadge = settings?.status === 'enabled'
    ? { label: 'Live checkout enabled', tone: 'text-[#16864A] bg-[#16864A]/10' }
    : settings?.status === 'disabled'
    ? { label: 'Live checkout disabled', tone: 'text-[#9A6700] bg-[#9A6700]/10' }
    : { label: 'Blocked by missing configuration', tone: 'text-[#B42318] bg-[#B42318]/10' };

  return (
    <div className="space-y-6">
      {/* Emergency switch and configuration status */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Power className="w-4 h-4 text-[#262626]" />
              <h3 className="text-sm font-semibold text-[#262626]">Live M-PESA checkout control</h3>
            </div>
            <p className="text-xs text-[#737373] leading-relaxed max-w-2xl">
              This switch controls only NEW checkout requests. Existing pending payments can still be verified and finalized by Paystack webhooks, and paid contact unlocks keep working.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge label={statusBadge.label} tone={statusBadge.tone} />
              <span className="text-xs text-[#737373]">
                Fee: <strong className="text-[#262626]">{formatKes(Number(settings?.feeKes ?? 100))}</strong> ({settings?.currency ?? 'KES'})
              </span>
              <span className="text-xs text-[#737373]">
                Paystack secret: <strong className={settings?.paystackSecretConfigured ? 'text-[#16864A]' : 'text-[#B42318]'}>{settings?.paystackSecretConfigured ? 'configured' : 'missing'}</strong>
              </span>
              <span className="text-xs text-[#737373]">
                Webhook signing secret: <strong className={settings?.webhookSecretConfigured ? 'text-[#16864A]' : 'text-[#B42318]'}>{settings?.webhookSecretConfigured ? 'configured' : 'missing'}</strong>
              </span>
            </div>
            {settings?.missingSecrets?.length ? (
              <p className="text-xs text-[#B42318] pt-1">
                Missing server secrets: {settings.missingSecrets.join(', ')}. New checkout stays blocked until these names are configured in Supabase Edge Function secrets.
              </p>
            ) : null}
            {settings?.checkoutNote ? (
              <p className="text-xs text-[#737373] pt-1">Last note: {settings.checkoutNote}</p>
            ) : null}
            {settings?.webhookUrl ? (
              <p className="text-xs text-[#737373] pt-1 break-all">Webhook URL: {settings.webhookUrl}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {settings?.checkoutEnabled ? (
              <button
                type="button"
                onClick={() => setDisableOpen(true)}
                disabled={switchBusy}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#B42318] text-white disabled:opacity-50"
              >
                Disable new checkout
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void applyCheckoutSwitch(true, 'Enabled from admin payment settings.')}
                disabled={switchBusy || settings?.status === 'blocked'}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#16864A] text-white disabled:opacity-50"
              >
                Enable new checkout
              </button>
            )}
            <button
              type="button"
              onClick={refreshAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {summaryCards.map((card) => (
          <div key={card.label} className="bg-white rounded-xl border border-[#DBDBDB] p-4">
            <p className="text-[11px] text-[#737373]">{card.label}</p>
            <p className="font-mono-num text-lg font-semibold text-[#262626] mt-1">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {sections.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border ${
              section === item.id
                ? 'bg-[#262626] text-white border-[#262626]'
                : 'bg-white text-[#262626] border-[#DBDBDB]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Transactions */}
      {section === 'transactions' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
          <form onSubmit={submitPaySearch} className="p-4 border-b border-[#DBDBDB] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className={labelClass} htmlFor="pay-search">Search reference, provider or payer</label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="pay-search"
                  value={paySearchDraft}
                  onChange={(e) => setPaySearchDraft(e.target.value)}
                  placeholder="e.g. TMP-ABC123"
                  className={`${fieldClass} pl-9`}
                />
              </div>
            </div>
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="pay-status">Status</label>
              <select
                id="pay-status"
                value={payStatus}
                onChange={(e) => { setPayStatus(e.target.value); setPayPage(1); }}
                className={fieldClass}
              >
                <option value="all">All</option>
                <option value="successful">Successful</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="expired">Expired</option>
                <option value="reversed">Reversed</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="pay-from">From date</label>
              <input id="pay-from" type="date" value={payFrom} onChange={(e) => { setPayFrom(e.target.value); setPayPage(1); }} className={fieldClass} />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="pay-to">To date</label>
              <input id="pay-to" type="date" value={payTo} onChange={(e) => { setPayTo(e.target.value); setPayPage(1); }} className={fieldClass} />
            </div>
            <div className="md:col-span-2">
              <button type="submit" className="w-full px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white">Apply filters</button>
            </div>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                <tr>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Provider / Payer</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Payment status</th>
                  <th className="py-3 px-4">M-PESA status</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">Unlock</th>
                  <th className="py-3 px-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBDBDB]">
                {payLoading && (
                  <tr><td colSpan={9} className="py-8 px-4 text-center text-sm text-[#737373]">Loading payments…</td></tr>
                )}
                {!payLoading && payItems.length === 0 && (
                  <tr><td colSpan={9} className="py-8 px-4 text-center text-sm text-[#737373]">No payment transactions match these filters.</td></tr>
                )}
                {!payLoading && payItems.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="py-3 px-4">
                      <p className="font-mono-num text-xs text-[#262626] whitespace-nowrap">{row.reference}</p>
                      {row.paystack_reference && row.paystack_reference !== row.reference ? (
                        <p className="font-mono-num text-[11px] text-[#737373] whitespace-nowrap">Paystack: {row.paystack_reference}</p>
                      ) : null}
                      {row.failed_reason ? <p className="text-[11px] text-[#B42318] max-w-xs">{row.failed_reason}</p> : null}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#262626] font-medium whitespace-nowrap">{row.provider_name || 'Provider removed'}</p>
                      <p className="text-[11px] text-[#737373] whitespace-nowrap">
                        {row.payer_name} · {row.masked_email || 'no email'} · {row.masked_phone || 'no phone'}
                      </p>
                      <p className="text-[11px] text-[#737373] capitalize">{row.payer_type} · {row.channel}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#737373] whitespace-nowrap">{fmtDateTime(row.created_at)}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#262626] whitespace-nowrap">{formatKes(Number(row.amount_kes))}</td>
                    <td className="py-3 px-4"><Badge label={row.status} /></td>
                    <td className="py-3 px-4 text-xs text-[#262626] whitespace-nowrap">{row.mpesa_status}</td>
                    <td className="py-3 px-4">
                      <Badge label={row.verification_result} />
                      <p className="text-[11px] text-[#737373] mt-1 whitespace-nowrap">
                        {row.verified_at ? fmtDateTime(row.verified_at) : 'Not verified'}
                        {row.finalized_source ? ` · ${row.finalized_source}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <Badge label={row.unlock_status} />
                      <p className="text-[11px] text-[#737373] mt-1 whitespace-nowrap">
                        {row.unlocked_at ? fmtDateTime(row.unlocked_at) : row.unlock_id ? 'Unlock recorded' : 'No unlock'}
                      </p>
                      {row.unlock_token_issued ? <p className="text-[11px] text-[#737373]">Token issued</p> : null}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleReconcile(row)}
                        disabled={reconcilingId === row.id}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] disabled:opacity-50 whitespace-nowrap"
                      >
                        {reconcilingId === row.id ? 'Checking Paystack…' : 'Reconcile'}
                      </button>
                      {row.webhook_event_count > 0 ? (
                        <p className="text-[11px] text-[#737373] mt-1 whitespace-nowrap">
                          {row.webhook_event_count} webhook{row.webhook_event_count === 1 ? '' : 's'}
                          {row.last_webhook_status ? ` · ${row.last_webhook_status}` : ''}
                          {row.duplicate_webhook_deliveries > 0 ? ` · ${row.duplicate_webhook_deliveries} duplicate` : ''}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={payPage} total={payTotal} onPage={setPayPage} />
        </div>
      )}

      {/* Webhook events */}
      {section === 'webhooks' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
          <form onSubmit={submitHookSearch} className="p-4 border-b border-[#DBDBDB] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className={labelClass} htmlFor="hook-search">Search reference, event or failure reason</label>
              <input id="hook-search" value={hookSearchDraft} onChange={(e) => setHookSearchDraft(e.target.value)} placeholder="e.g. TMP-ABC123 or signature_mismatch" className={fieldClass} />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="hook-verified">Signature</label>
              <select id="hook-verified" value={hookVerified} onChange={(e) => { setHookVerified(e.target.value); setHookPage(1); }} className={fieldClass}>
                <option value="all">All</option>
                <option value="verified">Verified</option>
                <option value="unverified">Unverified (rejected)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className={labelClass} htmlFor="hook-status">Processing status</label>
              <select id="hook-status" value={hookStatus} onChange={(e) => { setHookStatus(e.target.value); setHookPage(1); }} className={fieldClass}>
                <option value="all">All</option>
                <option value="received">Received</option>
                <option value="processed">Processed</option>
                <option value="ignored">Ignored</option>
                <option value="failed">Failed</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <button type="submit" className="w-full px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white">Apply filters</button>
            </div>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                <tr>
                  <th className="py-3 px-4">Received</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Signature verification</th>
                  <th className="py-3 px-4">Status / result</th>
                  <th className="py-3 px-4">Duplicates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBDBDB]">
                {hookLoading && (
                  <tr><td colSpan={7} className="py-8 px-4 text-center text-sm text-[#737373]">Loading webhook events…</td></tr>
                )}
                {!hookLoading && hookItems.length === 0 && (
                  <tr><td colSpan={7} className="py-8 px-4 text-center text-sm text-[#737373]">No webhook events recorded.</td></tr>
                )}
                {!hookLoading && hookItems.map((row) => (
                  <tr key={`${row.source}-${row.id}`} className="align-top">
                    <td className="py-3 px-4 text-xs text-[#737373] whitespace-nowrap">{fmtDateTime(row.received_at)}</td>
                    <td className="py-3 px-4">
                      <Badge label={row.source} />
                    </td>
                    <td className="py-3 px-4 text-xs text-[#262626] whitespace-nowrap">{row.event_type}</td>
                    <td className="py-3 px-4">
                      <p className="font-mono-num text-xs text-[#262626] whitespace-nowrap">{row.reference || '—'}</p>
                      {row.reference_unverified ? (
                        <p className="text-[11px] text-[#B42318] whitespace-nowrap">Unverified claim — never processed</p>
                      ) : null}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs text-[#262626] whitespace-nowrap">{row.signature_scheme} · {row.verification_result}</p>
                      {row.failure_reason ? <p className="text-[11px] text-[#B42318] max-w-xs break-words">{row.failure_reason}</p> : null}
                    </td>
                    <td className="py-3 px-4">
                      <Badge label={row.status} />
                      {row.processing_note ? <p className="text-[11px] text-[#737373] mt-1 max-w-xs">{row.processing_note}</p> : null}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#262626] whitespace-nowrap">
                      {row.source === 'unverified'
                        ? `${row.attempt_count} attempt${row.attempt_count === 1 ? '' : 's'}`
                        : `${row.duplicate_count} duplicate${row.duplicate_count === 1 ? '' : 's'}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={hookPage} total={hookTotal} onPage={setHookPage} />
        </div>
      )}

      {/* Contact unlocks */}
      {section === 'unlocks' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
          <form onSubmit={submitUnlockSearch} className="p-4 border-b border-[#DBDBDB] flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className={labelClass} htmlFor="unlock-search">Search reference, provider or payer</label>
              <input id="unlock-search" value={unlockSearchDraft} onChange={(e) => setUnlockSearchDraft(e.target.value)} placeholder="e.g. TMP-ABC123" className={fieldClass} />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white">Search</button>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                <tr>
                  <th className="py-3 px-4">Unlocked</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Provider / Payer</th>
                  <th className="py-3 px-4">Channel</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Payment status</th>
                  <th className="py-3 px-4">Authorization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBDBDB]">
                {unlockLoading && (
                  <tr><td colSpan={7} className="py-8 px-4 text-center text-sm text-[#737373]">Loading contact unlocks…</td></tr>
                )}
                {!unlockLoading && unlockItems.length === 0 && (
                  <tr><td colSpan={7} className="py-8 px-4 text-center text-sm text-[#737373]">No contact unlocks recorded.</td></tr>
                )}
                {!unlockLoading && unlockItems.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="py-3 px-4 text-xs text-[#737373] whitespace-nowrap">{fmtDateTime(row.unlocked_at)}</td>
                    <td className="py-3 px-4 font-mono-num text-xs text-[#262626] whitespace-nowrap">{row.payment_reference}</td>
                    <td className="py-3 px-4">
                      <p className="text-[#262626] font-medium whitespace-nowrap">{row.provider_name || 'Provider removed'}</p>
                      <p className="text-[11px] text-[#737373] whitespace-nowrap">
                        {row.payer_name} · {row.masked_email || 'no email'} · {row.masked_phone || 'no phone'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#262626] capitalize">{row.channel}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-xs font-semibold text-[#262626] whitespace-nowrap">{formatKes(Number(row.amount_kes))}</td>
                    <td className="py-3 px-4"><Badge label={row.payment_status} /></td>
                    <td className="py-3 px-4">
                      <Badge label={row.authorization_active ? 'active' : 'revoked'} />
                      <p className="text-[11px] text-[#737373] mt-1 whitespace-nowrap">{row.unlock_token_issued ? 'Guest token issued' : 'No guest token'}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={unlockPage} total={unlockTotal} onPage={setUnlockPage} />
        </div>
      )}

      {/* Audit log */}
      {section === 'audit' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
          <form onSubmit={submitAuditSearch} className="p-4 border-b border-[#DBDBDB] grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className={labelClass} htmlFor="audit-search">Search action, entity or reason</label>
              <input id="audit-search" value={auditSearchDraft} onChange={(e) => setAuditSearchDraft(e.target.value)} placeholder="e.g. payment.reconcile" className={fieldClass} />
            </div>
            <div className="md:col-span-4">
              <label className={labelClass} htmlFor="audit-action">Action</label>
              <select id="audit-action" value={auditAction} onChange={(e) => { setAuditAction(e.target.value); setAuditPage(1); }} className={fieldClass}>
                <option value="">All payment actions</option>
                <option value="payment.reconcile">payment.reconcile</option>
                <option value="payment_settings.checkout_changed">payment_settings.checkout_changed</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <button type="submit" className="w-full px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white">Apply filters</button>
            </div>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                <tr>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Administrator</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Before / after</th>
                  <th className="py-3 px-4">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBDBDB]">
                {auditLoading && (
                  <tr><td colSpan={6} className="py-8 px-4 text-center text-sm text-[#737373]">Loading audit log…</td></tr>
                )}
                {!auditLoading && auditItems.length === 0 && (
                  <tr><td colSpan={6} className="py-8 px-4 text-center text-sm text-[#737373]">No payment audit entries recorded.</td></tr>
                )}
                {!auditLoading && auditItems.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="py-3 px-4 text-xs text-[#737373] whitespace-nowrap">{fmtDateTime(row.created_at)}</td>
                    <td className="py-3 px-4 text-xs text-[#262626] whitespace-nowrap">
                      <p>{row.actor_role}</p>
                      <p className="font-mono-num text-[11px] text-[#737373]">{row.actor_user_id ? `${row.actor_user_id.slice(0, 8)}…` : 'system'}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-[#262626] whitespace-nowrap">{row.action}</td>
                    <td className="py-3 px-4 text-xs text-[#737373] whitespace-nowrap">
                      {row.entity_type}
                      {row.entity_id ? ` · ${row.entity_id.length > 12 ? `${row.entity_id.slice(0, 8)}…` : row.entity_id}` : ''}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-[#737373] max-w-md">
                      {row.before_state ? <pre className="whitespace-pre-wrap break-words font-mono-num">before: {JSON.stringify(row.before_state)}</pre> : null}
                      {row.after_state ? <pre className="whitespace-pre-wrap break-words font-mono-num">after: {JSON.stringify(row.after_state)}</pre> : null}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#737373] max-w-xs">{row.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={auditPage} total={auditTotal} onPage={setAuditPage} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#16864A]" />
        <span>Verified webhooks and unverified security events are stored separately. Unverified events never change payment status.</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#737373]">
        <ShieldCheck className="w-3.5 h-3.5 text-[#16864A]" />
        <span>Private provider contacts, raw phone numbers, session tokens and unlock tokens are never shown here.</span>
      </div>

      <Modal
        isOpen={disableOpen}
        onClose={() => setDisableOpen(false)}
        title="Disable new M-PESA checkout"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3">
          <div className="flex items-start gap-2 text-xs text-[#9A3412] bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-lg p-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <p>New customer checkout requests will be blocked. Existing payments can still be verified, finalized by webhooks, and unlocked.</p>
          </div>
          <div>
            <label className={labelClass} htmlFor="disable-reason">Reason (recorded in the audit log)</label>
            <textarea
              id="disable-reason"
              rows={3}
              value={disableReason}
              onChange={(e) => setDisableReason(e.target.value)}
              className={fieldClass}
              placeholder="For example: maintenance window or payment provider incident"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDisableOpen(false)}
              className="px-4 py-2 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void applyCheckoutSwitch(false, disableReason.trim())}
              disabled={switchBusy}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#B42318] text-white disabled:opacity-50"
            >
              {switchBusy ? 'Saving…' : 'Disable new checkout'}
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
};
