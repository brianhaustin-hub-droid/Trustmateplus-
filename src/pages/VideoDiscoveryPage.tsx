import React, { useMemo, useState } from 'react';
import { Search, Film, Play, Filter, ChevronRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { VideoAsset } from '../types';
import { VideoPlayer } from '../components/video/VideoPlayer';
import { SafeImage } from '../components/ui/SafeImage';
import { formatShortDate } from '../utils/format';
import { getActiveCounties, getTownsByCountyId } from '../services/locationService';

export const VideoDiscoveryPage: React.FC = () => {
  const {
    db,
    navigate,
    getProviderById,
    getVideoCategoryById,
    activeVideoCategories,
    activeCategories,
    getCategoryById,
  } = useApp();

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [countyId, setCountyId] = useState('');
  const [townId, setTownId] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [featuredVideo, setFeaturedVideo] = useState<VideoAsset | null>(null);

  const publishedVideos = useMemo(() => {
    return db.videos.filter((v) => {
      if (v.publicationStatus !== 'published' || v.moderationStatus !== 'published') return false;
      const provider = getProviderById(v.providerId);
      if (!provider) return false;
      if (provider.listingStatus !== 'published') return false;
      return true;
    });
  }, [db.videos, getProviderById]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = publishedVideos;
    if (q) {
      list = list.filter((v) => {
        const provider = getProviderById(v.providerId);
        const hay = `${v.title} ${v.description} ${provider?.displayName || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }
    if (categoryId) {
      list = list.filter((v) => v.categoryId === categoryId);
    }
    if (countyId) {
      list = list.filter((v) => {
        const p = getProviderById(v.providerId);
        return p?.countyId === countyId;
      });
    }
    if (townId) {
      list = list.filter((v) => {
        const p = getProviderById(v.providerId);
        return p?.townId === townId;
      });
    }
    list = [...list].sort((a, b) =>
      sort === 'newest'
        ? b.createdAt.localeCompare(a.createdAt)
        : a.createdAt.localeCompare(b.createdAt)
    );
    return list;
  }, [publishedVideos, search, categoryId, countyId, townId, sort, getProviderById]);

  const counties = useMemo(() => getActiveCounties(db.locations, true), [db.locations]);
  const towns = useMemo(() => (countyId ? getTownsByCountyId(db.locations, countyId, { activeOnly: true, publicOnly: true }) : []), [db.locations, countyId]);

  const recentVideos = useMemo(
    () => [...publishedVideos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8),
    [publishedVideos]
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, VideoAsset[]>();
    for (const v of publishedVideos) {
      const key = v.categoryId || '__uncategorized__';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(v);
    }
    return map;
  }, [publishedVideos]);

  const openWatch = (id: string) => navigate(`/videos/${id}`);

  if (publishedVideos.length === 0) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <Film className="w-12 h-12 mx-auto text-[#737373]/60 mb-4" />
        <h1 className="font-display text-2xl font-semibold text-[#262626]">No videos yet</h1>
        <p className="text-sm text-[#737373] mt-2 max-w-md mx-auto">
          Published provider videos will appear here once an administrator adds and publishes them.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      {/* Header + Search */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h1 className="font-display text-3xl font-semibold text-[#262626]">Videos</h1>
          <p className="text-sm text-[#737373]">
            {publishedVideos.length} published video{publishedVideos.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="relative">
          <Search className="w-5 h-5 text-[#737373] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or provider…"
            className="w-full pl-12 pr-4 py-3 text-sm rounded-xl border border-[#DBDBDB] bg-white focus:outline-none focus:border-[#262626]/40"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          aria-label="Filter by video category"
          className="px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
        >
          <option value="">All categories</option>
          {activeVideoCategories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          value={countyId}
          onChange={(e) => { setCountyId(e.target.value); setTownId(''); }}
          aria-label="Filter by county"
          className="px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
        >
          <option value="">All counties</option>
          {counties.map((c) => (
            <option key={c.id} value={c.id}>{c.county}</option>
          ))}
        </select>
        <select
          value={townId}
          onChange={(e) => setTownId(e.target.value)}
          aria-label="Filter by town"
          disabled={!countyId}
          className="px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] disabled:opacity-50"
        >
          <option value="">All towns</option>
          {towns.map((t) => (
            <option key={t.id} value={t.id}>{t.name || t.town}</option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          aria-label="Sort"
          className="px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <button
          type="button"
          onClick={() => { setSearch(''); setCategoryId(''); setCountyId(''); setTownId(''); setSort('newest'); }}
          className="px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40"
        >
          Reset filters
        </button>
      </div>

      {/* Featured video */}
      {recentVideos.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#262626]">Featured</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl overflow-hidden bg-[#262626]">
              <VideoPlayer video={recentVideos[0]} />
            </div>
            <div className="space-y-3">
              <h3 className="font-display text-xl font-semibold text-[#262626]">{recentVideos[0].title}</h3>
              <p className="text-sm text-[#737373]">
                {getProviderById(recentVideos[0].providerId)?.displayName}
                {recentVideos[0].categoryId ? ` · ${getVideoCategoryById(recentVideos[0].categoryId)?.name}` : ''}
              </p>
              <p className="text-sm text-[#262626]/85 leading-relaxed line-clamp-4">{recentVideos[0].description}</p>
              <button
                type="button"
                onClick={() => openWatch(recentVideos[0].id)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
              >
                <Play className="w-4 h-4" />
                <span>Watch now</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Browse by category */}
      {activeVideoCategories.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#262626]">Browse by category</h2>
          <div className="flex flex-wrap gap-2">
            {activeVideoCategories.map((c) => {
              const count = byCategory.get(c.id)?.length || 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(c.id)}
                  className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                    categoryId === c.id
                      ? 'bg-[#262626] text-white border-[#262626]'
                      : 'bg-white text-[#262626] border-[#DBDBDB] hover:border-[#262626]/40'
                  }`}
                >
                  {c.name}
                  <span className="ml-1.5 text-xs opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Results grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-semibold text-[#262626]">
            {search || categoryId || countyId || townId ? 'Search results' : 'Latest videos'}
          </h2>
          <span className="text-xs text-[#737373]">{filtered.length} result{filtered.length === 1 ? '' : 's'}</span>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-12 text-center">
            <Film className="w-8 h-8 mx-auto text-[#737373]/60 mb-3" />
            <p className="text-sm text-[#737373]">No videos match your filters.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filtered.map((v) => {
              const provider = getProviderById(v.providerId);
              const cat = v.categoryId ? getVideoCategoryById(v.categoryId)?.name : '';
              return (
                <article
                  key={v.id}
                  className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden flex flex-col hover:border-[#262626]/35 transition-colors cursor-pointer"
                  onClick={() => openWatch(v.id)}
                >
                  <div className="relative aspect-video w-full bg-[#262626] overflow-hidden">
                    {v.thumbnailUrl ? (
                      <SafeImage src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#FCAF45]/70">
                        <Film className="w-9 h-9" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-[#262626]/25 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                      <span className="w-11 h-11 rounded-full ig-gradient text-white flex items-center justify-center shadow-sm">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </div>
                    {v.duration && v.duration !== '0:00' && (
                      <span className="absolute bottom-2 right-2 font-mono-num text-[10px] font-medium bg-[#262626]/85 text-white px-1.5 py-0.5 rounded">
                        {v.duration}
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1.5 flex-1">
                    <h3 className="font-display text-sm font-semibold text-[#262626] line-clamp-2">{v.title}</h3>
                    {cat && <p className="text-[11px] font-medium text-[#E1306C]">{cat}</p>}
                    <p className="text-xs text-[#737373] truncate">{provider?.displayName}</p>
                    <p className="text-[11px] text-[#737373] font-mono-num">{formatShortDate(v.createdAt)}</p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Popular categories */}
      {byCategory.size > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#262626]">Popular categories</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from(byCategory.entries())
              .filter(([k]) => k !== '__uncategorized__')
              .map(([catId, vids]) => {
                const cat = getVideoCategoryById(catId);
                if (!cat) return null;
                return (
                  <button
                    key={catId}
                    type="button"
                    onClick={() => setCategoryId(catId)}
                    className="bg-white rounded-xl border border-[#DBDBDB] p-4 text-left hover:border-[#262626]/35 transition-colors"
                  >
                    <p className="font-display text-sm font-semibold text-[#262626]">{cat.name}</p>
                    <p className="text-xs text-[#737373] mt-1">{vids.length} video{vids.length === 1 ? '' : 's'}</p>
                  </button>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
};