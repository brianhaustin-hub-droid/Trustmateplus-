import React from 'react';
import { useApp } from '../context/AppContext';
import { AccountManagementPanel } from '../components/account/AccountManagementPanel';

export const AccountPage: React.FC = () => {
  const { currentUser, authReady, navigate } = useApp();

  if (!authReady) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center text-sm text-[#737373]">
        Checking your session…
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">Sign in required</h1>
        <p className="text-sm text-[#737373]">Sign in to view and manage your account.</p>
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#262626]">Account settings</h1>
        <p className="text-sm text-[#737373] mt-1">
          Manage your profile details, password, sessions and account status.
        </p>
      </div>
      <AccountManagementPanel />
    </div>
  );
};
