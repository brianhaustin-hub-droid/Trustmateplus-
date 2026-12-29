import React, { useState } from 'react';
import { Eye, EyeOff, LogOut, ShieldCheck, UserCog, KeyRound } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { KENYAN_CITIES } from '../../services/storage';
import {
  changePassword,
  passwordPolicyError,
  requestAccountDeactivation,
  signOut,
} from '../../services/authService';

function authMethodLabel(method?: string): string {
  if (method === 'username_phone') return 'Username/password with phone-backed Supabase identity';
  if (method === 'google') return 'Google OAuth (future)';
  return 'Email/password';
}

function statusLabel(status: string): string {
  return status === 'active' ? 'Active' : 'Disabled / suspended';
}

export const AccountManagementPanel: React.FC = () => {
  const { currentUser, navigate, updateUserProfile, refreshAuth, logout, pushToast } = useApp();
  const [fullName, setFullName] = useState(currentUser?.fullName ?? '');
  const [displayName, setDisplayName] = useState(currentUser?.displayName ?? '');
  const [city, setCity] = useState(currentUser?.city ?? 'Nairobi');
  const [phonePrivate, setPhonePrivate] = useState(currentUser?.phonePrivate ?? '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwMessage, setPwMessage] = useState('');

  const [deactivationBusy, setDeactivationBusy] = useState(false);
  const [deactivationError, setDeactivationError] = useState('');

  if (!currentUser) {
    return (
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-3">
        <p className="text-sm text-[#737373]">Sign in to manage your account.</p>
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Sign in
        </button>
      </div>
    );
  }

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileMessage('');
    if (fullName.trim().length < 2) {
      setProfileError('Enter your full name.');
      return;
    }
    setProfileBusy(true);
    const res = await updateUserProfile({
      fullName: fullName.trim(),
      displayName: displayName.trim() || fullName.trim().split(/\s+/)[0],
      city,
      phonePrivate: phonePrivate.trim(),
    });
    setProfileBusy(false);
    if (!res.ok) setProfileError(res.error || 'Could not update profile.');
    else setProfileMessage('Profile details saved.');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwMessage('');
    const policy = passwordPolicyError(newPassword);
    if (policy) {
      setPwError(policy);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }
    if (currentPassword === newPassword) {
      setPwError('Choose a password that is different from your current password.');
      return;
    }
    setPwBusy(true);
    const res = await changePassword(currentPassword, newPassword);
    setPwBusy(false);
    if (!res.ok) {
      setPwError(res.error.message);
      return;
    }
    await refreshAuth();
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwMessage('Password updated.');
    pushToast('success', 'Password updated');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#262626]" />
          <h2 className="font-display text-lg font-semibold text-[#262626]">Account status</h2>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs text-[#737373]">Account role</dt>
            <dd className="font-semibold text-[#262626] capitalize mt-0.5">{currentUser.role}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#737373]">Account status</dt>
            <dd className={`font-semibold mt-0.5 ${currentUser.status === 'active' ? 'text-[#16864A]' : 'text-[#E1306C]'}`}>
              {statusLabel(currentUser.status)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#737373]">Sign-in method</dt>
            <dd className="font-medium text-[#262626] mt-0.5">{authMethodLabel(currentUser.authMethod)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#737373]">Email</dt>
            <dd className="font-medium text-[#262626] mt-0.5 break-all">{currentUser.email || 'No email on this account'}</dd>
          </div>
          {currentUser.username && (
            <div>
              <dt className="text-xs text-[#737373]">Username</dt>
              <dd className="font-medium text-[#262626] mt-0.5">{currentUser.username}</dd>
            </div>
          )}
          {currentUser.linkedProviderId && (
            <div>
              <dt className="text-xs text-[#737373]">Linked provider profile</dt>
              <dd className="font-mono-num text-xs text-[#262626] mt-0.5 break-all">{currentUser.linkedProviderId}</dd>
            </div>
          )}
        </dl>
        {currentUser.deactivationRequestedAt && (
          <div className="text-xs text-[#9A3412] bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-lg p-3">
            Deactivation requested on {new Date(currentUser.deactivationRequestedAt).toLocaleString()}. An administrator will review it.
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#DBDBDB]">
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log out</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut('global');
              await refreshAuth();
              pushToast('info', 'Sessions revoked', 'All devices have been signed out.');
              navigate('/auth/login');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
          >
            <span>Sign out of all devices</span>
          </button>
          <button
            type="button"
            disabled={deactivationBusy || Boolean(currentUser.deactivationRequestedAt)}
            onClick={async () => {
              setDeactivationError('');
              setDeactivationBusy(true);
              const res = await requestAccountDeactivation();
              setDeactivationBusy(false);
              if (!res.ok) {
                setDeactivationError(res.error.message);
                return;
              }
              await refreshAuth();
              pushToast('info', 'Deactivation requested', 'An administrator will review your request.');
            }}
            className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#E1306C]/40 bg-white text-[#E1306C] disabled:opacity-50"
          >
            {currentUser.deactivationRequestedAt ? 'Deactivation requested' : 'Request account deactivation'}
          </button>
        </div>
        {deactivationError && <p className="text-xs text-[#9A3412]">{deactivationError}</p>}
      </section>

      <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <UserCog className="w-5 h-5 text-[#262626]" />
          <h2 className="font-display text-lg font-semibold text-[#262626]">Profile details</h2>
        </div>
        <form onSubmit={handleProfileSave} className="space-y-3.5">
          {profileError && <p className="text-xs text-[#9A3412]">{profileError}</p>}
          {profileMessage && <p className="text-xs text-[#16864A]">{profileMessage}</p>}
          <div>
            <label htmlFor="acc-full" className="block text-xs font-semibold text-[#262626] mb-1">Full name</label>
            <input
              id="acc-full"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="acc-disp" className="block text-xs font-semibold text-[#262626] mb-1">Display name</label>
            <input
              id="acc-disp"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="acc-city" className="block text-xs font-semibold text-[#262626] mb-1">City</label>
              <select
                id="acc-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              >
                {[...new Set([city, ...KENYAN_CITIES])].filter(Boolean).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="acc-phone" className="block text-xs font-semibold text-[#262626] mb-1">Private phone (optional)</label>
              <input
                id="acc-phone"
                value={phonePrivate}
                onChange={(e) => setPhonePrivate(e.target.value)}
                placeholder="+2547…"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={profileBusy}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white disabled:opacity-60"
          >
            {profileBusy ? 'Saving…' : 'Save profile details'}
          </button>
        </form>
      </section>

      <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-[#262626]" />
          <h2 className="font-display text-lg font-semibold text-[#262626]">Change password</h2>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="ml-auto inline-flex items-center gap-1.5 text-xs text-[#737373] hover:text-[#262626]"
          >
            {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPasswords ? 'Hide' : 'Show'} passwords</span>
          </button>
        </div>
        <form onSubmit={handlePasswordChange} className="space-y-3.5">
          {pwError && <p className="text-xs text-[#9A3412]">{pwError}</p>}
          {pwMessage && <p className="text-xs text-[#16864A]">{pwMessage}</p>}
          <div>
            <label htmlFor="acc-cur-pw" className="block text-xs font-semibold text-[#262626] mb-1">Current password</label>
            <input
              id="acc-cur-pw"
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="acc-new-pw" className="block text-xs font-semibold text-[#262626] mb-1">New password</label>
              <input
                id="acc-new-pw"
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="acc-confirm-pw" className="block text-xs font-semibold text-[#262626] mb-1">Confirm new password</label>
              <input
                id="acc-confirm-pw"
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#737373]">Use at least 10 characters with a letter and a number.</p>
          <button
            type="submit"
            disabled={pwBusy}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white disabled:opacity-60"
          >
            {pwBusy ? 'Updating…' : 'Update password'}
          </button>
        </form>
      </section>
    </div>
  );
};
