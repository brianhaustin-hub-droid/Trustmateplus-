import React, { useEffect, useState } from 'react';
import { Upload, Film, CheckCircle2, AlertCircle, Image as ImageIcon, Loader2 } from 'lucide-react';
import {
  MediaModerationStatus,
  MediaUploadStatus,
  VideoAsset,
  VideoHostingProvider,
} from '../../types';
import { useApp } from '../../context/AppContext';
import {
  ACCEPTED_VIDEO_EXTENSIONS,
  ACCEPTED_VIDEO_MIME_LIST,
  formatFileSize,
  readVideoDurationAndPoster,
  uploadImage,
  uploadVideo,
  validateVideoFile,
} from '../../services/mediaStorageService';
import { Modal } from '../ui/Modal';

interface VideoUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultProviderId?: string;
  editingVideo?: VideoAsset | null;
  isReplacingFileOnly?: boolean;
  onOpenVideoCategories?: () => void;
}

export const VideoUploadModal: React.FC<VideoUploadModalProps> = ({
  isOpen,
  onClose,
  defaultProviderId,
  editingVideo = null,
  isReplacingFileOnly = false,
  onOpenVideoCategories,
}) => {
  const { db, currentUser, addVideoAsset, updateVideoAsset } = useApp();
  const isEditing = Boolean(editingVideo) && !isReplacingFileOnly;

  const [providerId, setProviderId] = useState(
    editingVideo?.providerId || defaultProviderId || db.providers[0]?.id || ''
  );
  const [title, setTitle] = useState(editingVideo?.title || '');
  const [description, setDescription] = useState(editingVideo?.description || '');
  const [categoryId, setCategoryId] = useState(editingVideo?.categoryId || '');
  const [thumbnailUrl, setThumbnailUrl] = useState(editingVideo?.thumbnailUrl || '');
  const [hostingProvider, setHostingProvider] = useState<VideoHostingProvider>(
    editingVideo?.hostingProvider || db.storageSettings.primaryVideoHost || 'local_demo'
  );
  const [moderationStatus, setModerationStatus] = useState<MediaModerationStatus>(
    editingVideo?.moderationStatus || 'draft'
  );
  const [displayOrder, setDisplayOrder] = useState<number>(editingVideo?.displayOrder || 1);
  const [tagsText, setTagsText] = useState(editingVideo?.tags.join(', ') || '');
  const [rightsConfirmed, setRightsConfirmed] = useState(editingVideo?.rightsConfirmed ?? false);
  const [consentConfirmed, setConsentConfirmed] = useState(editingVideo?.consentConfirmed ?? false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [posterPreview, setPosterPreview] = useState<string>('');
  const [detectedDuration, setDetectedDuration] = useState<string>(editingVideo?.duration || '0:00');
  const [progress, setProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState<MediaUploadStatus | 'idle'>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setProviderId(editingVideo?.providerId || defaultProviderId || db.providers[0]?.id || '');
    setTitle(editingVideo?.title || '');
    setDescription(editingVideo?.description || '');
    setCategoryId(editingVideo?.categoryId || '');
    setThumbnailUrl(editingVideo?.thumbnailUrl || '');
    setHostingProvider(editingVideo?.hostingProvider || db.storageSettings.primaryVideoHost || 'local_demo');
    setModerationStatus(editingVideo?.moderationStatus || 'draft');
    const provVideosCount = db.videos.filter(
      (v) => v.providerId === (editingVideo?.providerId || defaultProviderId || db.providers[0]?.id || '')
    ).length;
    setDisplayOrder(editingVideo?.displayOrder || provVideosCount + 1);
    setTagsText(editingVideo?.tags.join(', ') || '');
    setRightsConfirmed(editingVideo?.rightsConfirmed ?? false);
    setConsentConfirmed(editingVideo?.consentConfirmed ?? false);
    setSelectedFile(null);
    setPosterPreview('');
    setDetectedDuration(editingVideo?.duration || '0:00');
    setProgress(0);
    setUploadStatus('idle');
    setError('');
    setNotice('');
  }, [isOpen, editingVideo, defaultProviderId, db.providers, db.storageSettings.primaryVideoHost, db.videos]);

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateVideoFile(file, db.storageSettings.maxVideoSizeMb);
    if (!validation.ok) {
      setError(validation.error || 'Unsupported file.');
      setSelectedFile(null);
      return;
    }
    setError('');
    setSelectedFile(file);
    setUploadStatus('queued');
    setProgress(0);
    const meta = await readVideoDurationAndPoster(file);
    setDetectedDuration(meta.duration);
    if (meta.posterDataUrl) {
      setPosterPreview(meta.posterDataUrl);
      if (!thumbnailUrl) setThumbnailUrl(meta.posterDataUrl);
    }
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Thumbnail must be an image file.');
      return;
    }
    const res = await uploadImage({
      file,
      providerId,
      hostingProvider: db.storageSettings.imageStorageHost,
    });
    setThumbnailUrl(res.imageUrl);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!providerId) {
      setError('Please select the provider profile this video belongs to.');
      return;
    }
    if (!isReplacingFileOnly && !title.trim()) {
      setError('Please enter the video title manually.');
      return;
    }
    if (!isReplacingFileOnly && !description.trim()) {
      setError('Please enter a short description manually.');
      return;
    }
    if ((!editingVideo || isReplacingFileOnly) && !selectedFile) {
      setError('Please select a video file (MP4, MOV, WEBM, or M4V).');
      return;
    }
    if (
      moderationStatus === 'published' &&
      (!rightsConfirmed || !consentConfirmed) &&
      db.storageSettings.requireConsentForPublish
    ) {
      setError(
        'Please confirm both publication rights and provider consent before setting a video to Published.'
      );
      return;
    }

    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      // Edit metadata only (no new video file chosen)
      if (editingVideo && !selectedFile) {
        updateVideoAsset(editingVideo.id, {
          providerId,
          title: title.trim(),
          description: description.trim(),
          categoryId,
          thumbnailUrl: thumbnailUrl || editingVideo.thumbnailUrl,
          hostingProvider,
          moderationStatus,
          publicationStatus: moderationStatus === 'published' ? 'published' : 'unpublished',
          displayOrder: Number(displayOrder) || 1,
          tags: parsedTags,
          rightsConfirmed,
          consentConfirmed,
        });
        onClose();
        return;
      }

      if (!selectedFile) return;

      // Simulated upload via reusable mediaStorageService adapter
      setUploadStatus('uploading');
      const result = await uploadVideo({
        file: selectedFile,
        providerId,
        hostingProvider,
        onProgress: (p, st) => {
          setProgress(p);
          setUploadStatus(st);
        },
      });
      setNotice(result.notice);

      const finalThumbnail = thumbnailUrl || posterPreview || '';

      if (editingVideo) {
        updateVideoAsset(editingVideo.id, {
          providerId,
          title: isReplacingFileOnly ? editingVideo.title : title.trim(),
          description: isReplacingFileOnly ? editingVideo.description : description.trim(),
          categoryId: isReplacingFileOnly ? editingVideo.categoryId : categoryId,
          thumbnailUrl: finalThumbnail || editingVideo.thumbnailUrl,
          playbackUrl: result.playbackUrl,
          embedUrl: result.embedUrl,
          hostingProvider: result.hostingProvider,
          remoteAssetId: result.remoteAssetId,
          duration: result.duration || detectedDuration,
          fileSize: result.fileSize,
          fileName: result.fileName,
          mimeType: result.mimeType,
          hasLocalPreview: result.hasLocalPreview,
          uploadStatus: result.uploadStatus,
          moderationStatus: isReplacingFileOnly ? editingVideo.moderationStatus : moderationStatus,
          publicationStatus:
            (isReplacingFileOnly ? editingVideo.moderationStatus : moderationStatus) === 'published'
              ? 'published'
              : 'unpublished',
          displayOrder: Number(displayOrder) || editingVideo.displayOrder,
          tags: isReplacingFileOnly ? editingVideo.tags : parsedTags,
          rightsConfirmed,
          consentConfirmed,
        });
      } else {
        addVideoAsset({
          providerId,
          title: title.trim(),
          description: description.trim(),
          categoryId,
          thumbnailUrl: finalThumbnail,
          playbackUrl: result.playbackUrl,
          embedUrl: result.embedUrl,
          hostingProvider: result.hostingProvider,
          remoteAssetId: result.remoteAssetId,
          duration: result.duration || detectedDuration,
          fileSize: result.fileSize,
          fileName: result.fileName,
          mimeType: result.mimeType,
          hasLocalPreview: result.hasLocalPreview,
          tags: parsedTags,
          rightsConfirmed,
          consentConfirmed,
          submittedByRole: currentUser?.role || 'admin',
          uploadStatus: result.uploadStatus,
          moderationStatus,
          publicationStatus: moderationStatus === 'published' ? 'published' : 'unpublished',
          displayOrder: Number(displayOrder) || 1,
        });
      }

      window.setTimeout(() => {
        onClose();
      }, 450);
    } catch (err) {
      setUploadStatus('failed');
      setError(err instanceof Error ? err.message : 'Simulated upload failed.');
    }
  };

  const isBusy = uploadStatus === 'uploading' || uploadStatus === 'processing';
  const availableCategories = db.videoCategories
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isReplacingFileOnly
          ? `Replace video file: ${editingVideo?.title}`
          : isEditing
          ? 'Edit video details'
          : 'Add new video'
      }
      subtitle="Simulated frontend upload only — no remote upload occurs until FileMoon or Bunny Stream is connected."
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="flex items-start gap-2 text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2 text-xs text-[#262626] bg-[#FCAF45]/45 border border-[#E1306C]/40 rounded-lg px-3.5 py-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* File Picker */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-[#262626]">
            {isEditing ? 'Replace video file (optional)' : 'Select video file *'}
          </label>
          <label className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl border border-dashed border-[#262626]/35 bg-[#FAFAFA] hover:border-[#262626] cursor-pointer transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-11 h-11 rounded-lg bg-[#262626] text-white flex items-center justify-center shrink-0">
                <Film className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#262626] truncate">
                  {selectedFile
                    ? selectedFile.name
                    : editingVideo?.fileName
                    ? `Current: ${editingVideo.fileName}`
                    : 'Choose MP4, MOV, WEBM, or M4V'}
                </p>
                <p className="text-xs text-[#737373] mt-0.5">
                  {selectedFile
                    ? `${formatFileSize(selectedFile.size)} · Duration: ${detectedDuration}`
                    : `Accepted: ${ACCEPTED_VIDEO_EXTENSIONS.map((x) => x.toUpperCase()).join(', ')} · Max ${db.storageSettings.maxVideoSizeMb} MB demo cap`}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-[#DBDBDB] text-[#262626] shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Browse</span>
            </span>
            <input
              type="file"
              accept={ACCEPTED_VIDEO_MIME_LIST}
              onChange={handleVideoFileChange}
              className="hidden"
            />
          </label>
          <p className="text-[11px] text-[#737373]">
            Demo prototype note: metadata saves in localStorage, while temporary video playback
            stays only in your browser (never uploaded remotely or stored as raw binary in localStorage).
          </p>
        </div>

        {/* Upload Progress Bar */}
        {uploadStatus !== 'idle' && uploadStatus !== 'queued' && (
          <div className="bg-[#FAFAFA] rounded-xl border border-[#DBDBDB] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-[#262626]">
              <span className="inline-flex items-center gap-1.5 capitalize">
                {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E1306C]" />}
                {uploadStatus === 'ready' && <CheckCircle2 className="w-3.5 h-3.5 text-[#E1306C]" />}
                <span>Simulated status: {uploadStatus}</span>
              </span>
              <span className="font-mono-num">{progress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#DBDBDB] overflow-hidden">
              <div
                className="h-full bg-[#262626] transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {!isReplacingFileOnly && (
          <>
            {/* Provider & Hosting */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vid-provider" className="block text-xs font-semibold text-[#262626] mb-1">
                  Assign to provider profile *
                </label>
                <select
                  id="vid-provider"
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  {db.providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName} ({p.city}){p.managedByAdmin ? ' — Admin-managed' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="vid-host" className="block text-xs font-semibold text-[#262626] mb-1">
                  Intended hosting adapter
                </label>
                <select
                  id="vid-host"
                  value={hostingProvider}
                  onChange={(e) => setHostingProvider(e.target.value as VideoHostingProvider)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  <option value="local_demo">Local demo mode (active)</option>
                  <option value="filemoon">FileMoon (planned primary — not connected)</option>
                  <option value="bunny_stream">Bunny Stream (planned secondary — not connected)</option>
                </select>
              </div>
            </div>

            {/* Manual Title & Description */}
            <div>
              <label htmlFor="vid-title" className="block text-xs font-semibold text-[#262626] mb-1">
                Video title (enter manually) *
              </label>
              <input
                id="vid-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="Type your video title"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>

            <div>
              <label htmlFor="vid-desc" className="block text-xs font-semibold text-[#262626] mb-1">
                Video description (enter manually) *
              </label>
              <textarea
                id="vid-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                placeholder="Write a brief description for visitors"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>

            {/* Video Category & Display Order */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="vid-cat" className="text-xs font-semibold text-[#262626]">
                    Video category (admin-created)
                  </label>
                  {onOpenVideoCategories && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenVideoCategories();
                      }}
                      className="text-[11px] font-semibold text-[#E1306C] hover:underline"
                    >
                      Manage video categories
                    </button>
                  )}
                </div>
                <select
                  id="vid-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  <option value="">Uncategorized</option>
                  {availableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{!c.isActive ? ' (inactive)' : ''}
                    </option>
                  ))}
                </select>
                {availableCategories.length === 0 && (
                  <p className="text-[11px] text-[#737373] mt-1">
                    No video categories created yet. You can save as uncategorized or create one in Video Categories first.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="vid-order" className="block text-xs font-semibold text-[#262626] mb-1">
                  Display order
                </label>
                <input
                  id="vid-order"
                  type="number"
                  min={1}
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(Number(e.target.value))}
                  className="w-full px-3 py-2.5 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
              </div>
            </div>

            {/* Thumbnail & Publication Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#262626]">Video thumbnail preview</p>
                <div className="flex items-center gap-3">
                  <div className="w-28 aspect-video rounded-lg overflow-hidden border border-[#DBDBDB] bg-[#DBDBDB] flex items-center justify-center shrink-0">
                    {thumbnailUrl ? (
                      <img src={thumbnailUrl} alt="Thumbnail preview" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-[#737373]/60" />
                    )}
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload thumbnail</span>
                    <input type="file" accept="image/*" onChange={handleThumbnailUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="vid-status" className="block text-xs font-semibold text-[#262626] mb-1">
                  Moderation &amp; publication status
                </label>
                <select
                  id="vid-status"
                  value={moderationStatus}
                  onChange={(e) => setModerationStatus(e.target.value as MediaModerationStatus)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  <option value="draft">Draft (private)</option>
                  <option value="pending_review">Pending review (private)</option>
                  <option value="approved">Approved (not yet public)</option>
                  <option value="published">Published (visible publicly)</option>
                  <option value="rejected">Rejected (private)</option>
                  <option value="archived">Archived (private)</option>
                </select>
              </div>
            </div>

            {/* Optional Tags */}
            <div>
              <label htmlFor="vid-tags" className="block text-xs font-semibold text-[#262626] mb-1">
                Optional tags (comma separated)
              </label>
              <input
                id="vid-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="e.g. intro, nairobi, evening"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </>
        )}

        {/* Consent & Rights Confirmation */}
        <div className="space-y-2.5 pt-3 border-t border-[#DBDBDB]">
          <label className="flex items-start gap-2.5 text-xs text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#262626]"
            />
            <span>
              I confirm I hold the necessary rights and permission to publish this non-explicit
              video featuring consenting adults (18+).
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(e) => setConsentConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#262626]"
            />
            <span>
              Provider consent is on record for displaying this video on their TrustMatePlus profile.
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#737373] hover:text-[#262626]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 disabled:opacity-60"
          >
            {isBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing…</span>
              </>
            ) : isReplacingFileOnly ? (
              <span>Replace video file</span>
            ) : isEditing ? (
              <span>Save changes</span>
            ) : (
              <span>Save video (demo)</span>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};
