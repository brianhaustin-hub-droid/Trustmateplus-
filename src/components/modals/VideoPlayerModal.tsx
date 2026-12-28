import React, { useEffect, useState } from 'react';
import { Film, AlertCircle } from 'lucide-react';
import { VideoAsset } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatFileSize, getPlaybackUrl } from '../../services/mediaStorageService';
import { formatShortDate } from '../../utils/format';
import { Modal } from '../ui/Modal';

interface VideoPlayerModalProps {
  video: VideoAsset | null;
  onClose: () => void;
  showAdminMeta?: boolean;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  video,
  onClose,
  showAdminMeta = false,
}) => {
  const { getProviderById, getVideoCategoryById } = useApp();
  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!video) {
      setResolvedUrl('');
      return;
    }
    setLoading(true);
    getPlaybackUrl(video.hostingProvider, video.remoteAssetId, video.playbackUrl)
      .then((url) => {
        if (active) {
          setResolvedUrl(url || '');
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setResolvedUrl(video.playbackUrl || '');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [video]);

  if (!video) return null;

  const provider = getProviderById(video.providerId);
  const category = video.categoryId ? getVideoCategoryById(video.categoryId) : undefined;

  return (
    <Modal
      isOpen={Boolean(video)}
      onClose={onClose}
      title={video.title}
      subtitle={`${provider?.displayName || 'Provider'}${category ? ` · ${category.name}` : ''}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#262626] border border-[#DBDBDB] flex items-center justify-center">
          {video.embedUrl ? (
            <iframe
              src={video.embedUrl}
              title={video.title}
              allow="fullscreen; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : loading ? (
            <p className="text-sm text-white/80">Preparing video preview…</p>
          ) : resolvedUrl ? (
            <video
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
            <div className="px-6 text-center text-white/85 space-y-2.5 max-w-md">
              <Film className="w-9 h-9 mx-auto text-[#FCAF45] opacity-85" />
              <p className="text-sm font-semibold">Temporary local video preview unavailable</p>
              <p className="text-xs text-white/70 leading-relaxed">
                This frontend prototype does not upload videos to remote servers or store binary
                video files in localStorage. If browser preview storage was cleared, replace the
                video file in Admin Media Library to preview playback again.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-2">
          {video.description && (
            <p className="text-sm text-[#262626]/85 leading-relaxed whitespace-pre-line">
              {video.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#737373] pt-2 border-t border-[#DBDBDB]">
            <span>Uploaded {formatShortDate(video.createdAt)}</span>
            {video.duration && video.duration !== '0:00' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{video.duration}</span>
              </>
            )}
            {video.fileSize > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{formatFileSize(video.fileSize)}</span>
              </>
            )}
            {showAdminMeta && (
              <>
                <span aria-hidden="true">·</span>
                <span className="capitalize">Status: {video.moderationStatus.replace(/_/g, ' ')}</span>
                <span aria-hidden="true">·</span>
                <span>Host: {video.hostingProvider.replace(/_/g, ' ')}</span>
              </>
            )}
          </div>

          {video.tags.length > 0 && (
            <p className="text-xs text-[#E1306C]">Tags: {video.tags.join(' · ')}</p>
          )}

          {showAdminMeta && (
            <div className="flex items-start gap-2 rounded-lg bg-[#FAFAFA] border border-[#DBDBDB] px-3.5 py-2.5 text-xs text-[#737373]">
              <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
              <span>
                Remote ID: <span className="font-mono-num text-[#262626]">{video.remoteAssetId || '—'}</span> ·
                Playback uses browser-local preview until FileMoon or Bunny Stream is connected on the backend.
              </span>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
