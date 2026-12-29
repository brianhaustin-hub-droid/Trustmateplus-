import React, { useState, useRef, useEffect } from 'react';
import { Menu, X, ChevronDown, LogOut, LayoutDashboard, ShieldCheck, Settings } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BrandMark } from '../ui/BrandMark';

export const Navbar: React.FC = () => {
  const { navigate, route, currentUser, logout } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navItems = [
    { label: 'Marketplace', path: '/marketplace' },
    { label: 'Explore Map', path: '/map' },
    { label: 'Categories', path: '/categories' },
    { label: 'Videos', path: '/videos' },
    { label: 'Safety', path: '/safety' },
    { label: 'Support', path: '/support' },
    { label: 'For providers', path: '/become-a-provider' },
  ];

  const isActive = (path: string) => route === path || route.startsWith(`${path}/`);

  const handleDashboardJump = () => {
    setMenuOpen(false);
    setMobileOpen(false);
    if (!currentUser) return navigate('/creator/login');
    if (currentUser.role === 'admin') return navigate('/admin');
    if (currentUser.role === 'provider') return navigate('/dashboard/provider');
    return navigate('/creator/login');
  };

  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-sm border-b border-[#DBDBDB]">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
        {/* Zone 1: Replaceable Brand Logo / Text Placeholder */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            navigate('/');
          }}
          className="focus-visible:outline-offset-4 whitespace-nowrap shrink-0"
          aria-label="TrustMatePlus home"
        >
          <BrandMark compact={false} />
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Primary navigation">
          {navItems.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                isActive(item.path)
                  ? 'text-[#262626] border-[#E1306C] font-semibold'
                  : 'text-[#737373] border-transparent hover:text-[#262626] hover:border-[#DBDBDB]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single primary action / signed-in account menu */}
        <div className="hidden lg:flex items-center shrink-0" ref={menuRef}>
          {currentUser ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-all whitespace-nowrap shrink-0"
              >
                <span className="max-w-[130px] truncate">{currentUser.displayName}</span>
                <ChevronDown className="w-4 h-4 text-white shrink-0" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl border border-[#DBDBDB] shadow-lg py-1.5 z-50">
                  <div className="px-4 py-2.5 border-b border-[#DBDBDB]">
                    <p className="text-sm font-semibold text-[#262626] truncate">{currentUser.fullName}</p>
                    <p className="text-xs text-[#737373] capitalize">{currentUser.role} account</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDashboardJump}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-[#262626] hover:bg-[#FAFAFA] transition-colors text-left"
                  >
                    {currentUser.role === 'admin' ? (
                      <ShieldCheck className="w-4 h-4 text-[#E1306C]" />
                    ) : (
                      <LayoutDashboard className="w-4 h-4 text-[#833AB4]" />
                    )}
                    <span>
                      {currentUser.role === 'admin'
                        ? 'Admin dashboard'
                        : currentUser.role === 'provider'
                        ? 'Provider dashboard'
                        : 'Customer dashboard'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate('/account');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-[#262626] hover:bg-[#FAFAFA] transition-colors text-left"
                  >
                    <Settings className="w-4 h-4 text-[#737373]" />
                    <span>Account settings</span>
                  </button>
                  <div className="border-t border-[#DBDBDB] mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-[#E1306C] hover:bg-[#FAFAFA] transition-colors text-left font-medium"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/creator/login')}
                className="px-4 py-2 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-all whitespace-nowrap shrink-0"
              >
                Creator login
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/login')}
                className="px-4 py-2 rounded-lg text-sm font-semibold border border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40 transition-all whitespace-nowrap shrink-0"
              >
                Admin
              </button>
            </div>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="lg:hidden p-2 -mr-2 rounded-lg text-[#262626] hover:bg-[#FAFAFA] transition-colors shrink-0"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-b border-[#DBDBDB] shadow-md px-4 py-4 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => {
                setMobileOpen(false);
                navigate(item.path);
              }}
              className={`block w-full text-left px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                isActive(item.path)
                  ? 'ig-gradient text-white font-semibold'
                  : 'text-[#262626] hover:bg-[#FAFAFA]'
              }`}
            >
              {item.label}
            </button>
          ))}

          <div className="pt-3 mt-3 border-t border-[#DBDBDB] space-y-2">
            {currentUser ? (
              <>
                <button
                  type="button"
                  onClick={handleDashboardJump}
                  className="block w-full text-left px-3 py-3 rounded-lg text-sm font-semibold bg-[#262626] text-white"
                >
                  Open {currentUser.role} dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('/account');
                  }}
                  className="block w-full text-left px-3 py-3 rounded-lg text-sm font-medium text-[#262626] hover:bg-[#FAFAFA]"
                >
                  Account settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void logout();
                  }}
                  className="block w-full text-left px-3 py-3 rounded-lg text-sm font-medium text-[#E1306C] hover:bg-[#FAFAFA]"
                >
                  Sign out ({currentUser.displayName})
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('/creator/login');
                  }}
                  className="px-4 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white text-center"
                >
                  Creator login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('/admin/login');
                  }}
                  className="px-4 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] text-[#262626] text-center"
                >
                  Admin login
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                navigate('/admin/login');
              }}
              className="block w-full text-left px-3 py-2 text-xs text-[#737373] hover:text-[#262626]"
            >
              Admin Portal Login
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
