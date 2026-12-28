import React from 'react';
import { useApp } from '../../context/AppContext';
import { BrandMark } from '../ui/BrandMark';

export const Footer: React.FC = () => {
  const { navigate, db } = useApp();

  return (
    <footer className="bg-[#262626] text-white/90 mt-16 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand column */}
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-left focus-visible:outline-offset-4"
            >
              <BrandMark inverted />
            </button>
            <p className="text-sm text-white/75 leading-relaxed max-w-xs">
              {db.settings.tagline} A Kenyan marketplace for respectful, non-sexual adult
              companionship across dinners, events, travel, and cultural outings.
            </p>
            <p className="text-xs text-[#FCAF45]">
              Adults 18+ only · Strictly non-sexual social companionship
            </p>
          </div>

          {/* Marketplace */}
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">Marketplace</h3>
            <ul className="space-y-2.5 text-sm text-white/75">
              <li>
                <button type="button" onClick={() => navigate('/marketplace')} className="hover:text-[#FCAF45] transition-colors">
                  Browse companions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/map')} className="hover:text-[#FCAF45] transition-colors">
                  Explore live Kenya map
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/categories')} className="hover:text-[#FCAF45] transition-colors">
                  Experience categories
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/become-a-provider')} className="hover:text-[#FCAF45] transition-colors">
                  Become a provider
                </button>
              </li>
            </ul>
          </div>

          {/* Trust & Legal */}
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">Trust &amp; Safety</h3>
            <ul className="space-y-2.5 text-sm text-white/75">
              <li>
                <button type="button" onClick={() => navigate('/how-it-works')} className="hover:text-[#FCAF45] transition-colors">
                  How it works
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/safety')} className="hover:text-[#FCAF45] transition-colors">
                  Safety guidelines
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/faqs')} className="hover:text-[#FCAF45] transition-colors">
                  Frequently asked questions
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/support')} className="hover:text-[#FCAF45] transition-colors">
                  Support &amp; Compliance Centre
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/support?type=removal')} className="hover:text-[#FCAF45] transition-colors">
                  Request profile removal
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/privacy')} className="hover:text-[#FCAF45] transition-colors">
                  Privacy policy (Draft)
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/terms')} className="hover:text-[#FCAF45] transition-colors">
                  Terms &amp; conditions (Draft)
                </button>
              </li>
            </ul>
          </div>

          {/* Accounts & Administration */}
          <div>
            <h3 className="text-sm font-semibold text-white mb-4">Accounts</h3>
            <ul className="space-y-2.5 text-sm text-white/75">
              <li>
                <button type="button" onClick={() => navigate('/auth/login')} className="hover:text-[#FCAF45] transition-colors">
                  Customer sign in
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/auth/register')} className="hover:text-[#FCAF45] transition-colors">
                  Create account
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/dashboard/provider')} className="hover:text-[#FCAF45] transition-colors">
                  Provider dashboard
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/admin/login')} className="hover:text-[#FCAF45] transition-colors">
                  Admin portal
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-white/65">
          <p>© {new Date().getFullYear()} {db.settings.platformName}. All rights reserved. Nairobi, Kenya.</p>
          <p>
            Contact unlock fee:{' '}
            <strong className="font-mono-num text-[#16864A] bg-white px-1.5 py-0.5 rounded font-bold">
              KES 100
            </strong>{' '}
            · Map data © OpenStreetMap contributors
          </p>
        </div>
      </div>
    </footer>
  );
};
