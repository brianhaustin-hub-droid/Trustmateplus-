import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Film,
  Image as ImageIcon,
  Play,
  Edit3,
  Trash2,
  RefreshCw,
  Eye,
  EyeOff,
  Check,
  X,
  Archive,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { ImageAsset, MediaModerationStatus, VideoAsset } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatFileSize, uploadImage } from '../../services/mediaStorageService';
import { formatShortDate } from '../../utils/format';
import { SafeImage } from '../ui/SafeImage';
import { Modal } from '../ui/Modal';
import { VideoUploadModal } from './VideoUploadModal';
import { VideoPlayerModal } from '../modals/VideoPlayerModal';
import { MEDIA_BACKEND_CONFIGURED, MEDIA_UNAVAILABLE_MESSAGE } from '../../config/runtime';

type MediaTab =
  | 'all'
  | 'videos'
  | 'images'
  | 'published'
  | 'draft'
  | 'pending_review'
  | 'rejected'
  | 'archived';

interface AdminMediaLibraryProps {
  onOpenVideoCategories: () => void;
}

export const AdminMediaLibrary: React.FC<AdminMediaLibraryProps> = ({ onOpenVideoCategories }) => {
  const {
    db,
    getProviderById,
    getVideoCategoryById,
    setVideoModerationStatus,
    updateVideoAsset,
    moveVideoOrder,
    deleteVideoAsset,
    updateImageAsset,
    deleteImageAsset,
  } = useApp();

  const [activeTab, setActiveTab] = useState<MediaTab>('all');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'video' | 'image'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MediaModerationStatus>('all');
  const [hostFilter, setHostFilter] = useState<'all' | 'local_demo' | 'r2_public'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoAsset | null>(null);
  const [replaceMode, setReplaceMode] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<VideoAsset | null>(null);
  const [previewImage, setPreviewImage] = useState<ImageAsset | null>(null);
  const [assignModalVideo, setAssignModalVideo] = useState<VideoAsset | null>(null);
  const [assignTargetProviderId, setAssignTargetProviderId] = useState('');
  const [editingImage, setEditingImage] = useState<ImageAsset | null>(null);
  const [editImageDesc, setEditImageDesc] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'video' | 'image'; id: string; label: string } | null>(null);

  const combinedItems = useMemo(() => {
    const q = search.trim().toLowerCase();

    const videoEntries = db.videos.map((v) => ({
      kind: 'video' as const,
      id: v.id,
      title: v.title,
      providerId: v.providerId,
      providerName: getProviderById(v.providerId)?.displayName || 'Unknown',
      categoryName: v.categoryId ? getVideoCategoryById(v.categoryId)?.name || 'Uncategorized' : 'Uncategorized',
      moderationStatus: v.moderationStatus,
      publicationStatus: v.publicationStatus,
      hostingProvider: v.hostingProvider,
      createdAt: v.createdAt,
      data: v,
    }));

    const imageEntries = db.images.map((img) => ({
      kind: 'image' as const,
      id: img.id,
      title: img.description || 'Provider photograph',
      providerId: img.providerId,
      providerName: getProviderById(img.providerId)?.displayName || 'Unknown',
      categoryName: img.isPrimary ? 'Primary photo' : 'Gallery photo',
      moderationStatus: (img.publicationStatus === 'published' ? 'published' : 'draft') as MediaModerationStatus,
      publicationStatus: img.publicationStatus,
      hostingProvider: img.hostingProvider,
      createdAt: img.createdAt,
      data: img,
    }));

    return [...videoEntries, ...imageEntries]
      .filter((item) => {
        if (activeTab === 'videos' && item.kind !== 'video') return false;
        if (activeTab === 'images' && item.kind !== 'image') return false;
        if (activeTab === 'published' && item.publicationStatus !== 'published') return false;
        if (activeTab === 'draft' && item.moderationStatus !== 'draft') return false;
        if (activeTab === 'pending_review' && item.moderationStatus !== 'pending_review') return false;
        if (activeTab === 'rejected' && item.moderationStatus !== 'rejected') return false;
        if (activeTab === 'archived' && item.moderationStatus !== 'archived') return false;

        if (typeFilter !== 'all' && item.kind !== typeFilter) return false;
        if (statusFilter !== 'all' && item.moderationStatus !== statusFilter) return false;
        if (hostFilter !== 'all' && item.hostingProvider !== hostFilter) return false;

        if (q) {
          const hay = `${item.title} ${item.providerName} ${item.categoryName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        sortOrder === 'newest'
          ? b.createdAt.localeCompare(a.createdAt)
          : a.createdAt.localeCompare(b.createdAt)
      );
  }, [db.videos, db.images, getProviderById, getVideoCategoryById, activeTab, search, typeFilter, statusFilter, hostFilter, sortOrder]);

  const handleReplaceImage = async (img: ImageAsset, file: File) => {
    const res = await uploadImage({
      file,
      providerId: img.providerId,
      hostingProvider: db.storageSettings.imageStorageHost,
    });
    updateImageAsset(img.id, {
      imageUrl: res.imageUrl,
      hostingProvider: res.hostingProvider,
      remoteAssetId: res.remoteAssetId,
      fileName: res.fileName,
      fileSize: res.fileSize,
    });
  };

  const tabs: Array<{ id: MediaTab; label: string; count?: number }> = [
    { id: 'all', label: 'All media', count: db.videos.length + db.images.length },
    { id: 'videos', label: 'Videos', count: db.videos.length },
    { id: 'images', label: 'Images', count: db.images.length },
    {
      id: 'published',
      label: 'Published',
      count:
        db.videos.filter((v) => v.publicationStatus === 'published').length +
        db.images.filter((i) => i.publicationStatus === 'published').length,
    },
    { id: 'draft', label: 'Drafts', count: db.videos.filter((v) => v.moderationStatus === 'draft').length + db.images.filter((i) => i.publicationStatus === 'unpublished').length },
    { id: 'pending_review', label: 'Pending review', count: db.videos.filter((v) => v.moderationStatus === 'pending_review').length },
    { id: 'rejected', label: 'Rejected', count: db.videos.filter((v) => v.moderationStatus === 'rejected').length },
    { id: 'archived', label: 'Archived', count: db.videos.filter((v) => v.moderationStatus === 'archived').length },
  ];

  const statusTextColor = (s: MediaModerationStatus) => {
    if (s === 'published') return 'text-[#E1306C]';
    if (s === 'rejected') return 'text-[#E1306C]';
    if (s === 'approved') return 'text-[#262626]';
    return 'text-[#737373]';
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-sm text-[#737373]">
            Manage every provider video and photograph from one place. Unpublished, draft, rejected,
            and archived media remain private.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenVideoCategories}
            className="px-3.5 py-2.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:border-[#262626]/40 whitespace-nowrap"
          >
            Video categories ({db.videoCategories.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingVideo(null);
              setReplaceMode(false);
              setUploadModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold ig-gradient text-white hover:brightness-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add new video</span>
          </button>
        </div>
      </div>

      {!MEDIA_BACKEND_CONFIGURED && (
        <div className="bg-[#FFF4E5] border border-[#FFE2B2] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#873800]">
          <span>
            <strong className="font-semibold text-[#612500]">Media Storage Notice:</strong>{' '}
            {MEDIA_UNAVAILABLE_MESSAGE}
          </span>
          <span className="shrink-0 font-medium text-[#612500]">
            Planned: Cloudflare R2
          </span>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#262626] text-white'
                  : 'bg-white border border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
              }`}
            >
              {t.label}
              {typeof t.count === 'number' && (
                <span className={`ml-1.5 font-mono-num ${active ? 'text-white/80' : 'text-[#737373]'}`}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, provider name, or category…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
          aria-label="Filter by media type"
          className="px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
        >
          <option value="all">All types</option>
          <option value="video">Videos only</option>
          <option value="image">Images only</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label="Filter by moderation status"
          className="px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
        >
          <option value="all">All statuses</option>
          <option value="published">Published</option>
          <option value="approved">Approved</option>
          <option value="draft">Draft</option>
          <option value="pending_review">Pending review</option>
          <option value="rejected">Rejected</option>
          <option value="archived">Archived</option>
        </select>
        <div className="flex gap-2">
          <select
            value={hostFilter}
            onChange={(e) => setHostFilter(e.target.value as typeof hostFilter)}
            aria-label="Filter by hosting provider"
            className="flex-1 min-w-0 px-2.5 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            <option value="all">All hosts</option>
            <option value="local_demo">Local demo</option>
            <option value="r2_public">Cloudflare R2 (public)</option>
          </select>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as typeof sortOrder)}
            aria-label="Sort by upload date"
            className="px-2.5 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </select>
        </div>
      </div>

      {/* Media Cards Grid */}
      {combinedItems.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-12 text-center space-y-3">
          <Film className="w-8 h-8 mx-auto text-[#737373]/60" />
          <h3 className="font-display text-xl font-semibold text-[#262626]">
            {activeTab === 'videos' || db.videos.length === 0
              ? 'No matching media items'
              : 'No results found'}
          </h3>
          <p className="text-sm text-[#737373] max-w-md mx-auto">
            {activeTab === 'videos' && db.videos.length === 0
              ? 'No videos have been added yet. Use Add New Video to manually upload a video, assign a provider profile, and enter its title and description.'
              : 'Try adjusting your search or filter selections.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingVideo(null);
              setReplaceMode(false);
              setUploadModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Add new video</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {combinedItems.map((item) => {
            if (item.kind === 'video') {
              const v = item.data;
              return (
                <article
                  key={`vid-${v.id}`}
                  className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden flex flex-col hover:border-[#262626]/35 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewVideo(v)}
                    className="relative aspect-video w-full bg-[#262626] overflow-hidden text-left group"
                  >
                    {v.thumbnailUrl ? (
                      <SafeImage
                        src={v.thumbnailUrl}
                        alt={v.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#FCAF45]/70">
                        <Film className="w-9 h-9" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-[#262626]/25 group-hover:bg-[#262626]/40 transition-colors flex items-center justify-center">
                      <span className="w-11 h-11 rounded-full ig-gradient text-white flex items-center justify-center shadow-sm">
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </span>
                    </div>
                  </button>

                  <div className="p-4 flex flex-col flex-1 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#737373] truncate">
                        Video · {item.providerName}
                      </span>
                      <span className={`font-semibold capitalize whitespace-nowrap ${statusTextColor(v.moderationStatus)}`}>
                        {v.moderationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-semibold text-[#262626] line-clamp-1">
                      {v.title}
                    </h3>

                    <p className="text-xs text-[#737373] line-clamp-2 leading-relaxed">
                      {v.description || 'No description'}
                    </p>

                    <div className="text-[11px] text-[#737373] pt-2 border-t border-[#DBDBDB] space-y-0.5 mt-auto">
                      <p>Category: <strong className="text-[#262626]">{item.categoryName}</strong></p>
                      <p className="font-mono-num">
                        {formatShortDate(v.createdAt)} · {v.duration || '0:00'} · {formatFileSize(v.fileSize)}
                      </p>
                      <p>Host: {v.hostingProvider.replace(/_/g, ' ')}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setPreviewVideo(v)}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#FAFAFA] border border-[#DBDBDB] text-[#262626]"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVideo(v);
                          setReplaceMode(false);
                          setUploadModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#DBDBDB] text-[#262626]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setVideoModerationStatus(
                            v.id,
                            v.publicationStatus === 'published' ? 'draft' : 'published'
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                          v.publicationStatus === 'published'
                            ? 'border border-[#DBDBDB] text-[#737373]'
                            : 'bg-[#262626] text-white'
                        }`}
                      >
                        {v.publicationStatus === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVideo(v);
                          setReplaceMode(true);
                          setUploadModalOpen(true);
                        }}
                        title="Replace video file"
                        className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#737373] hover:text-[#262626]"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAssignModalVideo(v);
                          setAssignTargetProviderId(v.providerId);
                        }}
                        className="px-2 py-1.5 rounded-lg text-[11px] font-medium border border-[#DBDBDB] text-[#737373] hover:text-[#262626]"
                      >
                        Assign
                      </button>
                      {v.moderationStatus !== 'approved' && v.moderationStatus !== 'published' && (
                        <button
                          type="button"
                          onClick={() => setVideoModerationStatus(v.id, 'approved')}
                          title="Approve"
                          className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#E1306C]"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {v.moderationStatus !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => setVideoModerationStatus(v.id, 'rejected')}
                          title="Reject"
                          className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#E1306C]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => moveVideoOrder(v.providerId, v.id, 'up')}
                        title="Move up"
                        className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#737373] hover:text-[#262626]"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveVideoOrder(v.providerId, v.id, 'down')}
                        title="Move down"
                        className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#737373] hover:text-[#262626]"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setVideoModerationStatus(v.id, 'archived')}
                        title="Archive"
                        className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#737373]"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'video', id: v.id, label: v.title })}
                        title="Delete"
                        className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#E1306C] ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            }

            const img = item.data;
            return (
              <article
                key={`img-${img.id}`}
                className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden flex flex-col hover:border-[#262626]/35 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setPreviewImage(img)}
                  className="relative aspect-video w-full bg-[#DBDBDB] overflow-hidden"
                >
                  <SafeImage
                    src={img.imageUrl}
                    alt={img.description || item.providerName}
                    className="w-full h-full object-cover object-top"
                  />
                </button>
                <div className="p-4 flex flex-col flex-1 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-[#737373] truncate">
                      <ImageIcon className="w-3 h-3 shrink-0" />
                      <span>{item.providerName}</span>
                    </span>
                    <span className={`font-semibold capitalize ${img.publicationStatus === 'published' ? 'text-[#E1306C]' : 'text-[#737373]'}`}>
                      {img.publicationStatus}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#262626] line-clamp-1">
                    {img.description || 'Profile photograph'}
                  </p>
                  <p className="text-[11px] text-[#737373] font-mono-num mt-auto pt-2 border-t border-[#DBDBDB]">
                    {item.categoryName} · {formatShortDate(img.createdAt)} · {img.hostingProvider.replace(/_/g, ' ')}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPreviewImage(img)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#FAFAFA] border border-[#DBDBDB] text-[#262626]"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingImage(img);
                        setEditImageDesc(img.description);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      <Edit3 className="w-3 h-3 inline mr-1" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateImageAsset(img.id, {
                          publicationStatus: img.publicationStatus === 'published' ? 'unpublished' : 'published',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      {img.publicationStatus === 'published' ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{img.publicationStatus === 'published' ? 'Hide' : 'Publish'}</span>
                    </button>
                    <label className="cursor-pointer p-1.5 rounded-lg border border-[#DBDBDB] text-[#737373] hover:text-[#262626]" title="Replace image">
                      <RefreshCw className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleReplaceImage(img, f);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete({ kind: 'image', id: img.id, label: img.description || 'photograph' })}
                      className="p-1.5 rounded-lg border border-[#DBDBDB] text-[#E1306C] ml-auto"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Upload / Edit / Replace Video Modal */}
      <VideoUploadModal
        isOpen={uploadModalOpen}
        onClose={() => {
          setUploadModalOpen(false);
          setEditingVideo(null);
          setReplaceMode(false);
        }}
        editingVideo={editingVideo}
        isReplacingFileOnly={replaceMode}
        onOpenVideoCategories={onOpenVideoCategories}
      />

      {/* Video Player Preview Modal */}
      <VideoPlayerModal
        video={previewVideo}
        onClose={() => setPreviewVideo(null)}
        showAdminMeta
      />

      {/* Image Preview Modal */}
      <Modal
        isOpen={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.description || 'Image preview'}
        subtitle={previewImage ? getProviderById(previewImage.providerId)?.displayName : ''}
        maxWidthClass="max-w-2xl"
      >
        {previewImage && (
          <SafeImage
            src={previewImage.imageUrl}
            alt={previewImage.description}
            className="w-full max-h-[65vh] object-contain rounded-xl bg-[#FAFAFA]"
          />
        )}
      </Modal>

      {/* Edit Image Description Modal */}
      <Modal
        isOpen={Boolean(editingImage)}
        onClose={() => setEditingImage(null)}
        title="Edit photograph details"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (editingImage) {
              updateImageAsset(editingImage.id, { description: editImageDesc.trim() });
              setEditingImage(null);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Description / caption</label>
            <input
              value={editImageDesc}
              onChange={(e) => setEditImageDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditingImage(null)} className="px-4 py-2 text-sm text-[#737373]">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white">
              Save
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Video to Provider Modal */}
      <Modal
        isOpen={Boolean(assignModalVideo)}
        onClose={() => setAssignModalVideo(null)}
        title="Assign video to provider"
        subtitle={assignModalVideo?.title}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <select
            value={assignTargetProviderId}
            onChange={(e) => setAssignTargetProviderId(e.target.value)}
            className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            {db.providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName} ({p.city})
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignModalVideo(null)} className="px-4 py-2 text-sm text-[#737373]">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (assignModalVideo && assignTargetProviderId) {
                  updateVideoAsset(assignModalVideo.id, { providerId: assignTargetProviderId });
                  setAssignModalVideo(null);
                }
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white"
            >
              Reassign video
            </button>
          </div>
        </div>
      </Modal>

      {/* Confirm Delete Modal */}
      <Modal
        isOpen={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title={`Delete ${confirmDelete?.kind}?`}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-5">
          <p className="text-sm text-[#737373]">
            Remove <strong>{confirmDelete?.label}</strong>? This action deletes it from the demo media library.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmDelete(null)} className="px-4 py-2 text-sm text-[#737373]">
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!confirmDelete) return;
                if (confirmDelete.kind === 'video') await deleteVideoAsset(confirmDelete.id);
                else await deleteImageAsset(confirmDelete.id);
                setConfirmDelete(null);
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E1306C] text-white"
            >
              Delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
