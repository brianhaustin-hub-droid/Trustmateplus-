import React, { useState } from 'react';
import { Menu, X, ArrowLeft, LogOut } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BrandMark, DEFAULT_BRAND_LOGO_URL } from '../ui/BrandMark';

export interface DashboardNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface DashboardShellProps {
  areaLabel: string;
  title: string;
  subtitle?: string;
  navItems: DashboardNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  areaLabel,
  title,
  subtitle,
  navItems,
  activeId,
  onSelect,
  headerAction,
  children,
}) => {
  const { db, navigate, currentUser, logout } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-[#FAFAFA] text-[#262626]">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#262626]/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-screen w-64 shrink-0 bg-[#262626] text-white flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="focus-visible:outline-offset-4"
            aria-label="Back to TrustMatePlus site"
          >
            <BrandMark inverted compact />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-white/80 hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 border-b border-white/10">
          <p className="text-xs text-[#FCAF45] font-medium">{areaLabel}</p>
          <p className="text-sm font-semibold text-white truncate mt-0.5">
            {currentUser?.fullName || 'Demo Account'}
          </p>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label={areaLabel}>
          {navItems.map((item) => {
            const active = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                  active
                    ? 'ig-gradient text-white font-semibold'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono-num text-xs font-semibold px-1.5 py-0.5 rounded ${
                      active ? 'bg-[#262626] text-white' : 'bg-white/15 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/marketplace')}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-white/80 hover:bg-white/10 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Public marketplace</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-[#E1306C] hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-10 h-16 bg-white border-b border-[#DBDBDB] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#262626] hover:bg-[#FAFAFA]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="lg:hidden shrink-0 inline-flex items-center"
              aria-label="TrustMatePlus home"
            >
              <img
                src={db.brandingSettings?.logoDataUrl || DEFAULT_BRAND_LOGO_URL}
                alt={db.brandingSettings?.logoAltText || 'TrustMatePlus'}
                className="h-7 w-7 object-contain"
              />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-[#737373] truncate">
                {areaLabel} <span aria-hidden="true">/</span> {title}
              </p>
              <h1 className="font-display text-lg sm:text-xl font-semibold text-[#262626] truncate leading-tight">
                {title}
              </h1>
            </div>
          </div>

          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {subtitle && <p className="text-sm text-[#737373] mb-6 max-w-3xl">{subtitle}</p>}
          {children}
        </main>
      </div>
    </div>
  );
};
