import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CategoryIcon } from '../components/ui/Icons';
import { SafeImage } from '../components/ui/SafeImage';

export const CategoriesPage: React.FC = () => {
  const { activeCategories, publishedProviders, navigate } = useApp();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-2xl pb-8 border-b border-[#DBDBDB]">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#262626]">
          Experience categories
        </h1>
        <p className="text-sm sm:text-base text-[#737373] mt-2 leading-relaxed">
          Explore non-sexual companionship services offered across Kenya. These categories are
          dynamically managed by TrustMatePlus administrators and update live across the marketplace.
        </p>
      </div>

      {activeCategories.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-12 text-center mt-8">
          <p className="text-sm text-[#737373]">No active categories are currently configured.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
          {activeCategories.map((cat) => {
            const count = publishedProviders.filter((p) => p.categoryIds.includes(cat.id)).length;
            return (
              <article
                key={cat.id}
                className="group bg-white rounded-xl border border-[#DBDBDB] overflow-hidden flex flex-col hover:border-[#262626]/35 transition-colors"
              >
                <div className="relative aspect-[16/10] bg-[#DBDBDB] overflow-hidden">
                  {cat.imageUrl ? (
                    <SafeImage
                      src={cat.imageUrl}
                      alt={cat.name}
                      fallbackTitle={cat.name}
                      className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#262626] flex items-center justify-center text-[#FCAF45]">
                      <CategoryIcon iconKey={cat.iconKey} className="w-10 h-10" />
                    </div>
                  )}
                </div>

                <div className="p-5 flex flex-col flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#E1306C] font-medium mb-1">
                    <span className="inline-flex items-center gap-1.5">
                      <CategoryIcon iconKey={cat.iconKey} className="w-3.5 h-3.5" />
                      <span>Category</span>
                    </span>
                    <span className="font-mono-num text-[#737373]">
                      {count} {count === 1 ? 'listing' : 'listings'}
                    </span>
                  </div>

                  <h2 className="font-display text-xl font-semibold text-[#262626]">{cat.name}</h2>
                  <p className="text-sm text-[#737373] leading-relaxed mt-2 flex-1">
                    {cat.description}
                  </p>

                  <button
                    type="button"
                    onClick={() => navigate(`/marketplace?category=${encodeURIComponent(cat.id)}`)}
                    className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#262626] hover:text-[#E1306C] transition-colors"
                  >
                    <span>Browse companions</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
