import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Play, Film, MapPin, Eye } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { VideoAsset } from '../types';
import { VideoPlayer } from '../components/video/VideoPlayer';
import { SafeImage } from '../components/ui/SafeImage';
import { formatShortDate } from '../utils/format';

interface VideoWatchPageProps {
  videoId: string;
}

export const VideoWatchPage: React.FC<VideoWatchPageProps> = ({ videoId }) => {
  const {
    db,
    navigate,
    getProviderById,
    getVideoCategoryById,
    getPublishedVideosForProvider,
  } = useApp();

  const video = useMemo(() => db.videos.find((v) => v.id === videoId) || null, [db.videos, videoId]);
  const provider = video ? getProviderById(video.providerId) : undefined;
  const category = video?.categoryId ? getVideoCategoryById(video.categoryId) : undefined;

  const related = useMemo(() => {
    if (!video) return [];
    const sameCategory = db.videos.filter(
      (v) =>
        v.id !== video.id &&
        v.publicationStatus === 'published' &&
        v.moderationStatus === 'published' &&
        v.categoryId === video.categoryId &&
        v.categoryId !== ''
    );
    if (sameCategory.length >= 4) return sameCategory.slice(0, 8);
    const sameProvider = db.videos.filter(
      (v) =>
        v.id !== video.id &&
        v.publicationStatus === 'published' &&
        v.moderationStatus === 'published' &&
        v.providerId === video.providerId
    );
    const merged = [...sameCategory, ...sameProvider];
    const seen = new Set<string>();
    const out: VideoAsset[] = [];
    for (const v of merged) {
      if (seen.has(v.id)) continue;
      seen.add(v.id);
      out.push(v);
      if (out.length >= 8) break;
    }
    return out;
  }, [video, db.videos]);

  useEffect(() => {
    if (video && provider?.listingStatus === 'published') {
      // no-op analytics placeholder
    }
  }, [video, provider]);

  const isPublished =
    !!video &&
    video.publicationStatus === 'published' &&
    video.moderationStatus === 'published' &&
    !!provider &&
    provider.listingStatus === 'published';

  if (!video || !isPublished) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <Film className="w-10 h-10 mx-auto text-[#737373]/60 mb-3" />
        <h1 className="font-display text-2xl font-semibold text-[#262626]">Video not available</h1>
        <p className="text-sm text-[#737373] mt-2">
          This video may be unpublished, archived, or does not exist.
        </p>
        <button
          type="button"
          onClick={() => navigate('/videos')}
          className="mt-6 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Back to videos
        </button>
      </div>
    );
  }

  const publishedProviderVideos = getPublishedVideosForProvider(video.providerId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <button
        type="button"
        onClick={() => navigate('/videos')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#737373] hover:text-[#262626] mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to videos</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Left: Player + details */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-xl overflow-hidden bg-black">
            <VideoPlayer video={video} />
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#262626]">{video.title}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#737373]">
              {category && <span className="font-medium text-[#E1306C]">{category.name}</span>}
              <span>·</span>
              <span>{formatShortDate(video.createdAt)}</span>
              {video.duration && video.duration !== '0:00' && (
                <>
                  <span>·</span>
                  <span className="font-mono-num">{video.duration}</span>
                </>
              )}
              {video.fileSize > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono-num">{video.fileSize}</span>
                </>
              )}
            </div>
            {video.description && (
              <p className="text-sm sm:text-base text-[#262626]/85 leading-relaxed whitespace-pre-line pt-2">
                {video.description}
              </p>
            )}
          </div>

          {/* Provider info */}
          {provider && (
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="w-14 h-14 rounded-full overflow-hidden bg-[#DBDBDB] shrink-0">
                {provider.avatarUrl ? (
                  <SafeImage src={provider.avatarUrl} alt={provider.displayName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#737373]">
                    <Eye className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-display text-base font-semibold text-[#262626]">{provider.displayName}</p>
                <p className="text-xs text-[#737373] mt-0.5">
                  {provider.city}
                  {provider.neighborhood ? ` · ${provider.neighborhood}` : ''}
                </p>
                {provider.tagline && (
                  <p className="text-xs text-[#262626]/75 mt-1 line-clamp-2">{provider.tagline}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => navigate(`/providers/${provider.id}`)}
                className="px-4 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40 shrink-0"
              >
                View provider profile
              </button>
            </div>
          )}

          {/* Provider's other videos */}
          {publishedProviderVideos.filter((v) => v.id !== video.id).length > 0 && (
            <section className="space-y-3 pt-4 border-t border-[#DBDBDB]">
              <h2 className="font-display text-xl font-semibold text-[#262626]">More from this provider</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {publishedProviderVideos
                  .filter((v) => v.id !== video.id)
                  .slice(0, 6)
                  .map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => navigate(`/videos/${v.id}`)}
                      className="text-left bg-white rounded-lg border border-[#DBDBDB] overflow-hidden hover:border-[#262626]/35 transition-colors"
                    >
                      <div className="aspect-video w-full bg-[#262626]">
                        {v.thumbnailUrl ? (
                          <SafeImage src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#FCAF45]/70">
                            <Film className="w-6 h-6" />
                          </div>
                        )}
                      </div>
                      <p className="p-2 text-xs font-medium text-[#262626] line-clamp-2">{v.title}</p>
                    </button>
                  ))}
              </div>
            </section>
          )}
        </div>

        {/* Right: Related videos */}
        <aside className="lg:col-span-4 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#262626]">Related videos</h2>
          {related.length === 0 ? (
            <p className="text-sm text-[#737373]">No related videos yet.</p>
          ) : (
            <div className="space-y-3">
              {related.map((v) => {
                const p = getProviderById(v.providerId);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => navigate(`/videos/${v.id}`)}
                    className="w-full flex gap-3 text-left bg-white rounded-lg border border-[#DBDBDB] p-2 hover:border-[#262626]/35 transition-colors"
                  >
                    <div className="w-28 aspect-video shrink-0 bg-[#262626] rounded overflow-hidden">
                      {v.thumbnailUrl ? (
                        <SafeImage src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#FCAF45]/70">
                          <Film className="w-5 h-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#262626] line-clamp-2">{v.title}</p>
                      <p className="text-[11px] text-[#737373] mt-1 truncate">{p?.displayName}</p>
                      {v.duration && v.duration !== '0:00' && (
                        <p className="text-[10px] text-[#737373] font-mono-num mt-0.5">{v.duration}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};