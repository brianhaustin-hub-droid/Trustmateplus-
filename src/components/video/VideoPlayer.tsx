import React, { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import { VideoAsset } from '../../types';
import { useApp } from '../../context/AppContext';
import { getPlaybackUrl } from '../../services/mediaStorageService';

interface VideoPlayerProps {
  video: VideoAsset | null;
  className?: string;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ video, className = '' }) => {
  const { getProviderById, getVideoCategoryById } = useApp();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!video) {
      setResolvedUrl('');
      setError('');
      return;
    }
    if (video.embedUrl) {
      setResolvedUrl('');
      setLoading(false);
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    getPlaybackUrl(video.hostingProvider, video.remoteAssetId, video.playbackUrl)
      .then((url) => {
        if (active) {
          setResolvedUrl(url || '');
          setLoading(false);
          if (!url) setError('No playable video source is available.');
        }
      })
      .catch(() => {
        if (active) {
          setResolvedUrl(video.playbackUrl || '');
          setLoading(false);
          if (!video.playbackUrl) setError('No playable video source is available.');
        }
      });
    return () => {
      active = false;
    };
  }, [video]);

  if (!video) {
    return (
      <div className={`aspect-video w-full rounded-xl bg-[#262626] flex items-center justify-center ${className}`}>
        <p className="text-sm text-white/70">No video selected.</p>
      </div>
    );
  }

  const provider = getProviderById(video.providerId);
  const category = video.categoryId ? getVideoCategoryById(video.categoryId) : undefined;

  if (video.embedUrl) {
    return (
      <div className={`aspect-video w-full rounded-xl overflow-hidden bg-[#262626] ${className}`}>
        <iframe
          src={video.embedUrl}
          title={video.title}
          allow="fullscreen; picture-in-picture"
          allowFullScreen
          className="w-full h-full border-0"
        />
      </div>
    );
  }

  return (
    <div className={`aspect-video w-full rounded-xl overflow-hidden bg-black ${className}`}>
      {loading ? (
        <div className="w-full h-full flex items-center justify-center">
          <p className="text-sm text-white/70">Preparing video…</p>
        </div>
      ) : resolvedUrl ? (
        <video
          ref={videoRef}
          src={resolvedUrl}
          poster={video.thumbnailUrl || undefined}
          controls
          playsInline
          preload="metadata"
          className="w-full h-full object-contain bg-black"
        >
          Your browser does not support video playback.
        </video>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
          <Film className="w-10 h-10 text-[#FCAF45]/80" />
          <p className="text-sm font-semibold text-white">Video source unavailable</p>
          <p className="text-xs text-white/70 max-w-md">
            {error || 'No valid browser-supported video source is available for this video. Cloudflare R2 is not connected yet.'}
          </p>
        </div>
      )}
    </div>
  );
};