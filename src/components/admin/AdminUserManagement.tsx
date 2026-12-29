import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, UserPlus, KeyRound, ShieldCheck, RefreshCw, Ban, CheckCircle2, Phone } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Modal';
import {
  createProviderLoginAccount,
  disableProviderLogin,
  listAdminProviders,
  listAdminUsers,
  reactivateProviderLogin,
  resetProviderPassword,
  revokeUserSessions,
  setUserRole,
  verifyProviderPhone,
  type AdminProviderOption,
  type AdminUserRow,
} from '../../services/adminService';
import { passwordPolicyError } from '../../services/authService';
import type { UserRole } from '../../types';

function authMethodText(user: AdminUserRow): string {
  if (user.auth_method === 'username_phone') return 'Username/password (phone-backed)';
  if (user.auth_method === 'google') return 'Google OAuth (future)';
  return 'Email/password';
}

const fieldClass = 'w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]';
const labelClass = 'block text-xs font-semibold text-[#262626] mb-1';

export const AdminUserManagement: React.FC = () => {
  const { pushToast } = useApp();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [providers, setProviders] = useState<AdminProviderOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [cFullName, setCFullName] = useState('');
  const [cUsername, setCUsername] = useState('');
  const [cProviderId, setCProviderId] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPassword, setCPassword] = useState('');
  const [cConfirm, setCConfirm] = useState('');
  const [cStatus, setCStatus] = useState<'active' | 'suspended'>('active');
  const [cRequireChange, setCRequireChange] = useState(true);

  const [verifyUser, setVerifyUser] = useState<AdminUserRow | null>(null);
  const [verifyMethod, setVerifyMethod] = useState<'in_person' | 'verified_call' | 'official_document'>('in_person');
  const [verifyNote, setVerifyNote] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);

  const [resetUser, setResetUser] = useState<AdminUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoadError('');
    const [usersRes, providersRes] = await Promise.all([listAdminUsers(), listAdminProviders()]);
    if (!usersRes.ok) {
      setLoadError(usersRes.error.message);
    } else {
      setUsers(usersRes.data.users);
    }
    if (providersRes.ok) setProviders(providersRes.data.providers);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [
        u.full_name,
        u.display_name,
        u.username ?? '',
        u.email,
        u.linked_provider_name ?? '',
        u.role,
        u.status,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [users, search]);

  const availableProviders = providers.filter((p) => !p.owner_user_id);

  const openCreate = () => {
    setCreateError('');
    setCFullName('');
    setCUsername('');
    setCProviderId('');
    setCPhone('');
    setCEmail('');
    setCPassword('');
    setCConfirm('');
    setCStatus('active');
    setCRequireChange(true);
    setCreateOpen(true);
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    if (cFullName.trim().length < 2) return setCreateError('Enter the provider full name.');
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(cUsername.trim().toLowerCase())) {
      return setCreateError('Username must be 3–32 characters: lowercase letters, numbers, dots, underscores or hyphens.');
    }
    if (!cProviderId) return setCreateError('Select a linked provider profile.');
    if (!cPhone.trim()) return setCreateError('Enter the provider phone number.');
    const policy = passwordPolicyError(cPassword);
    if (policy) return setCreateError(policy);
    if (cPassword !== cConfirm) return setCreateError('Passwords do not match.');
    setCreateBusy(true);
    const res = await createProviderLoginAccount({
      providerFullName: cFullName.trim(),
      username: cUsername.trim().toLowerCase(),
      linkedProviderId: cProviderId,
      phoneNumber: cPhone.trim(),
      email: cEmail.trim() || undefined,
      initialPassword: cPassword,
      accountStatus: cStatus,
      requirePasswordChange: cRequireChange,
    });
    setCreateBusy(false);
    if (!res.ok) {
      setCreateError(res.error.message);
      return;
    }
    setCreateOpen(false);
    pushToast(
      'success',
      'Provider login account created',
      'Complete the phone verification step before this provider can sign in.'
    );
    await refresh();
  };

  const submitVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyUser) return;
    setVerifyError('');
    if (verifyNote.trim().length < 5) {
      return setVerifyError('Record a short note describing how you verified the phone number.');
    }
    setVerifyBusy(true);
    const res = await verifyProviderPhone({
      userId: verifyUser.id,
      method: verifyMethod,
      note: verifyNote.trim(),
    });
    setVerifyBusy(false);
    if (!res.ok) {
      setVerifyError(res.error.message);
      return;
    }
    setVerifyUser(null);
    pushToast('success', 'Phone verified', 'Username/password sign-in is now active for this account.');
    await refresh();
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setResetError('');
    const policy = passwordPolicyError(resetPassword);
    if (policy) return setResetError(policy);
    if (resetPassword !== resetConfirm) return setResetError('Passwords do not match.');
    setResetBusy(true);
    const res = await resetProviderPassword(resetUser.id, resetPassword);
    setResetBusy(false);
    if (!res.ok) {
      setResetError(res.error.message);
      return;
    }
    setResetUser(null);
    setResetPassword('');
    setResetConfirm('');
    pushToast('success', 'Temporary password set', 'Existing sessions were revoked and a password change is required at next sign-in.');
    await refresh();
  };

  const runRowAction = async (userId: string, action: () => Promise<{ ok: boolean; error?: { message: string } }>, successTitle: string) => {
    setBusyId(userId);
    const res = await action();
    setBusyId(null);
    if (!res.ok) {
      pushToast('error', 'Action failed', res.error?.message || 'Please try again.');
      return;
    }
    pushToast('success', successTitle);
    await refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-[#737373]">
            {users.length} account{users.length === 1 ? '' : 's'} · Roles and status come from the protected database.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold ig-gradient text-white"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create Provider Login Account</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-4 py-3">
          {loadError}
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, username, email or linked provider"
          className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-white"
        />
      </div>

      <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
        <table className="w-full text-sm text-left min-w-[980px]">
          <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
            <tr>
              <th className="py-3 px-4">Name</th>
              <th className="py-3 px-4">Username</th>
              <th className="py-3 px-4">Email</th>
              <th className="py-3 px-4">Sign-in method</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Linked provider</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DBDBDB]">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-8 px-4 text-center text-sm text-[#737373]">Loading accounts…</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 px-4 text-center text-sm text-[#737373]">No accounts match your search.</td>
              </tr>
            ) : (
              filtered.map((u) => (
                <tr key={u.id} className="align-top">
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <p className="font-semibold text-[#262626]">{u.full_name || u.display_name || 'Member'}</p>
                    <p className="text-[11px] text-[#737373]">{u.display_name}</p>
                    {u.is_self && <span className="text-[11px] font-semibold text-[#E1306C]">You</span>}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap font-mono-num text-xs text-[#262626]">
                    {u.username || '—'}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap text-[#737373]">{u.email || '—'}</td>
                  <td className="py-3.5 px-4 text-xs text-[#262626] min-w-[190px]">
                    <p>{authMethodText(u)}</p>
                    {u.auth_method === 'username_phone' && (
                      <p className={`mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        u.phone_verified ? 'bg-[#16864A]/10 text-[#16864A]' : 'bg-[#E1306C]/10 text-[#9A3412]'
                      }`}>
                        <Phone className="w-3 h-3" />
                        {u.phone_verified ? 'Phone verified' : 'Phone verification pending'}
                      </p>
                    )}
                    {u.must_change_password && (
                      <p className="mt-1 text-[10px] font-semibold text-[#833AB4]">Must change password at next sign-in</p>
                    )}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <select
                      value={u.role}
                      disabled={u.is_self || busyId === u.id}
                      onChange={(e) => {
                        const role = e.target.value as UserRole;
                        if (!window.confirm(`Change ${u.full_name || u.username || 'this user'}'s role to ${role}?`)) return;
                        void runRowAction(u.id, () => setUserRole(u.id, role), 'User role updated');
                      }}
                      className="px-2 py-1 text-xs rounded border border-[#DBDBDB] bg-[#FAFAFA] disabled:opacity-50"
                    >
                      <option value="customer">customer</option>
                      <option value="provider">provider</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <span className={`text-xs font-semibold ${u.status === 'active' ? 'text-[#16864A]' : 'text-[#E1306C]'}`}>
                      {u.status}
                    </span>
                    {u.deactivation_requested_at && (
                      <p className="text-[10px] text-[#9A3412] mt-0.5">Deactivation requested</p>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#737373] min-w-[140px]">
                    {u.linked_provider_name ? (
                      <>
                        <p className="font-medium text-[#262626]">{u.linked_provider_name}</p>
                        <p>{u.linked_provider_city || ''}</p>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    {u.is_self ? (
                      <span className="text-xs text-[#737373]">Manage in Account settings</span>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-1.5 min-w-[220px]">
                        {u.auth_method === 'username_phone' && u.phone_verified === false && (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => {
                              setVerifyUser(u);
                              setVerifyMethod('in_person');
                              setVerifyNote('');
                              setVerifyError('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[#262626] text-white disabled:opacity-50"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>Verify phone</span>
                          </button>
                        )}
                        {u.role === 'provider' && (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => {
                              setResetUser(u);
                              setResetPassword('');
                              setResetConfirm('');
                              setResetError('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border border-[#DBDBDB] text-[#262626] disabled:opacity-50"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Reset password</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => {
                            if (!window.confirm(`Revoke all active sessions for ${u.full_name || u.username || 'this account'}?`)) return;
                            void runRowAction(u.id, () => revokeUserSessions(u.id), 'Sessions revoked');
                          }}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold border border-[#DBDBDB] text-[#262626] disabled:opacity-50"
                        >
                          Revoke sessions
                        </button>
                        {u.status === 'active' ? (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => {
                              if (!window.confirm(`Disable login for ${u.full_name || u.username || 'this account'}?`)) return;
                              void runRowAction(u.id, () => disableProviderLogin(u.id), 'Account disabled');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border border-[#E1306C]/40 text-[#E1306C] disabled:opacity-50"
                          >
                            <Ban className="w-3 h-3" />
                            <span>Disable</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => void runRowAction(u.id, () => reactivateProviderLogin(u.id), 'Account reactivated')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border border-[#16864A]/40 text-[#16864A] disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Reactivate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Provider Login Account" maxWidthClass="max-w-lg">
        <form onSubmit={submitCreate} className="space-y-3.5">
          <p className="text-xs text-[#737373] leading-relaxed">
            This creates a separate Supabase Auth identity for phone + password sign-in. The username maps to the phone identity on the server only; the phone is never shown publicly. The account cannot sign in until an administrator completes the phone verification step.
          </p>
          {createError && (
            <div className="text-xs text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3 py-2">
              {createError}
            </div>
          )}
          <div>
            <label className={labelClass} htmlFor="cpl-name">Provider full name</label>
            <input id="cpl-name" value={cFullName} onChange={(e) => setCFullName(e.target.value)} className={fieldClass} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="cpl-username">Unique username</label>
              <input
                id="cpl-username"
                value={cUsername}
                onChange={(e) => setCUsername(e.target.value.toLowerCase())}
                placeholder="e.g. amara.nairobi"
                className={fieldClass}
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="cpl-provider">Linked provider profile</label>
              <select id="cpl-provider" value={cProviderId} onChange={(e) => setCProviderId(e.target.value)} className={fieldClass} required>
                <option value="">Select provider profile…</option>
                {availableProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name} — {p.city}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {providers.length > 0 && availableProviders.length === 0 && (
            <p className="text-[11px] text-[#9A3412]">Every provider profile in the database is already linked. Create a provider profile without login first.</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="cpl-phone">Phone number</label>
              <input
                id="cpl-phone"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="0712345678 or +254712345678"
                className={fieldClass}
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="cpl-email">Email (optional)</label>
              <input
                id="cpl-email"
                type="email"
                value={cEmail}
                onChange={(e) => setCEmail(e.target.value)}
                placeholder="Leave blank for username-only login"
                className={fieldClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="cpl-pw">Initial password</label>
              <input
                id="cpl-pw"
                type="password"
                autoComplete="new-password"
                value={cPassword}
                onChange={(e) => setCPassword(e.target.value)}
                className={fieldClass}
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="cpl-confirm">Confirm initial password</label>
              <input
                id="cpl-confirm"
                type="password"
                autoComplete="new-password"
                value={cConfirm}
                onChange={(e) => setCConfirm(e.target.value)}
                className={fieldClass}
                required
              />
            </div>
          </div>
          <p className="text-[11px] text-[#737373]">At least 10 characters with a letter and a number. Never reused or displayed after saving.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className={labelClass} htmlFor="cpl-status">Account status</label>
              <select id="cpl-status" value={cStatus} onChange={(e) => setCStatus(e.target.value as 'active' | 'suspended')} className={fieldClass}>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#262626] pb-2">
              <input
                type="checkbox"
                checked={cRequireChange}
                onChange={(e) => setCRequireChange(e.target.checked)}
                className="accent-[#262626]"
              />
              <span>Require password change at first login</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#DBDBDB] pt-3">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-lg text-sm text-[#737373]">Cancel</button>
            <button type="submit" disabled={createBusy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white disabled:opacity-60">
              {createBusy ? 'Creating…' : 'Create login account'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(verifyUser)} onClose={() => setVerifyUser(null)} title="Verify provider phone" maxWidthClass="max-w-md">
        <form onSubmit={submitVerify} className="space-y-3.5">
          <p className="text-xs text-[#737373] leading-relaxed">
            Confirm that you verified the phone number for <strong>{verifyUser?.full_name || verifyUser?.username}</strong> directly with the provider. This marks the Supabase phone identity as confirmed and activates username/password login.
          </p>
          {verifyError && <p className="text-xs text-[#9A3412]">{verifyError}</p>}
          <div>
            <label className={labelClass} htmlFor="vp-method">Verification method</label>
            <select id="vp-method" value={verifyMethod} onChange={(e) => setVerifyMethod(e.target.value as typeof verifyMethod)} className={fieldClass}>
              <option value="in_person">In person (met the provider)</option>
              <option value="verified_call">Verified phone call</option>
              <option value="official_document">Official document check</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="vp-note">Verification note (recorded in audit log)</label>
            <textarea
              id="vp-note"
              rows={3}
              value={verifyNote}
              onChange={(e) => setVerifyNote(e.target.value)}
              className={fieldClass}
              placeholder="How and when was the phone verified?"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setVerifyUser(null)} className="px-4 py-2 rounded-lg text-sm text-[#737373]">Cancel</button>
            <button type="submit" disabled={verifyBusy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white disabled:opacity-60">
              {verifyBusy ? 'Confirming…' : 'Confirm phone verified'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(resetUser)} onClose={() => setResetUser(null)} title="Reset provider password" maxWidthClass="max-w-md">
        <form onSubmit={submitReset} className="space-y-3.5">
          <p className="text-xs text-[#737373] leading-relaxed">
            Set a new temporary password for <strong>{resetUser?.full_name || resetUser?.username}</strong>. The existing password cannot be viewed. Active sessions will be revoked and the provider must change this temporary password at next sign-in.
          </p>
          {resetError && <p className="text-xs text-[#9A3412]">{resetError}</p>}
          <div>
            <label className={labelClass} htmlFor="rp-temp">New temporary password</label>
            <input
              id="rp-temp"
              type="password"
              autoComplete="new-password"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="rp-temp2">Confirm temporary password</label>
            <input
              id="rp-temp2"
              type="password"
              autoComplete="new-password"
              value={resetConfirm}
              onChange={(e) => setResetConfirm(e.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetUser(null)} className="px-4 py-2 rounded-lg text-sm text-[#737373]">Cancel</button>
            <button type="submit" disabled={resetBusy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white disabled:opacity-60">
              {resetBusy ? 'Resetting…' : 'Reset password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
