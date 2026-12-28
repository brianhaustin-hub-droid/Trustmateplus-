import React, { useState } from 'react';
import {
  Upload,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Star,
  Eye,
  EyeOff,
  RefreshCw,
  Play,
  Edit3,
  Film,
} from 'lucide-react';
import { ImageAsset, ProviderProfile, VideoAsset } from '../../types';
import { useApp } from '../../context/AppContext';
import { uploadImage, formatFileSize } from '../../services/mediaStorageService';
import { SafeImage } from '../ui/SafeImage';
import { Modal } from '../ui/Modal';
import { VideoUploadModal } from './VideoUploadModal';
import { VideoPlayerModal } from '../modals/VideoPlayerModal';

interface AdminProviderMediaTabProps {
  provider: ProviderProfile;
  onOpenVideoCategories: () => void;
}

export const AdminProviderMediaTab: React.FC<AdminProviderMediaTabProps> = ({
  provider,
  onOpenVideoCategories,
}) => {
  const {
    db,
    getVideoCategoryById,
    addImageAsset,
    updateImageAsset,
    deleteImageAsset,
    setPrimaryImageAsset,
    moveImageOrder,
    setVideoModerationStatus,
    moveVideoOrder,
    deleteVideoAsset,
  } = useApp();

  const [newPhotoDesc, setNewPhotoDesc] = useState('');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [editingVideo, setEditingVideo] = useState<VideoAsset | null>(null);
  const [replaceVideoMode, setReplaceVideoMode] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<VideoAsset | null>(null);
  const [editingImage, setEditingImage] = useState<ImageAsset | null>(null);
  const [editImageDesc, setEditImageDesc] = useState('');

  const providerImages = db.images
    .filter((i) => i.providerId === provider.id)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const providerVideos = db.videos
    .filter((v) => v.providerId === provider.id)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>, makePrimary = false) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    for (let i = 0; i < files.length; i++) {
      const res = await uploadImage({
        file: files[i],
        providerId: provider.id,
        hostingProvider: db.storageSettings.imageStorageHost,
      });
      addImageAsset({
        providerId: provider.id,
        imageUrl: res.imageUrl,
        description: newPhotoDesc.trim() || files[i].name.replace(/\.[^/.]+$/, ''),
        isPrimary: makePrimary && i === 0 ? true : providerImages.length === 0 && i === 0,
        displayOrder: providerImages.length + i + 1,
        publicationStatus: 'published',
        hostingProvider: res.hostingProvider,
        remoteAssetId: res.remoteAssetId,
        fileName: res.fileName,
        fileSize: res.fileSize,
      });
    }
    setNewPhotoDesc('');
    e.target.value = '';
  };

  const handleReplacePhoto = async (img: ImageAsset, file: File) => {
    const res = await uploadImage({
      file,
      providerId: provider.id,
      hostingProvider: db.storageSettings.imageStorageHost,
    });
    updateImageAsset(img.id, {
      imageUrl: res.imageUrl,
      remoteAssetId: res.remoteAssetId,
      fileName: res.fileName,
      fileSize: res.fileSize,
      hostingProvider: res.hostingProvider,
    });
  };

  return (
    <div className="space-y-8">
      {/* PHOTOS SECTION */}
      <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#DBDBDB]">
          <div>
            <h3 className="font-display text-xl font-semibold text-[#262626]">Photos</h3>
            <p className="text-xs text-[#737373] mt-0.5">
              Manage profile and gallery photographs for {provider.displayName}. Setting a main photo
              immediately updates the public card and profile.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload main photo</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadPhotos(e, true)}
              />
            </label>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white">
              <Plus className="w-3.5 h-3.5" />
              <span>Add gallery photos</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => handleUploadPhotos(e, false)}
              />
            </label>
          </div>
        </div>

        <div className="max-w-md">
          <input
            type="text"
            value={newPhotoDesc}
            onChange={(e) => setNewPhotoDesc(e.target.value)}
            placeholder="Optional description for the next uploaded photo"
            className="w-full px-3 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        {providerImages.length === 0 ? (
          <p className="text-sm text-[#737373] py-6 text-center">No photographs attached yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {providerImages.map((img) => (
              <div
                key={img.id}
                className={`rounded-xl border overflow-hidden flex flex-col ${
                  img.isPrimary ? 'border-[#262626]' : 'border-[#DBDBDB]'
                }`}
              >
                <div className="aspect-[4/3] bg-[#DBDBDB] overflow-hidden">
                  <SafeImage
                    src={img.imageUrl}
                    alt={img.description || provider.displayName}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#262626]">
                      #{img.displayOrder} {img.isPrimary ? '· Main photo' : '· Gallery'}
                    </span>
                    <span className={`capitalize font-medium ${img.publicationStatus === 'published' ? 'text-[#E1306C]' : 'text-[#737373]'}`}>
                      {img.publicationStatus}
                    </span>
                  </div>
                  <p className="text-xs text-[#737373] line-clamp-2 flex-1">
                    {img.description || 'No description'}
                  </p>
                  <div className="flex flex-wrap items-center gap-1 pt-2 border-t border-[#DBDBDB]">
                    <button
                      type="button"
                      onClick={() => moveImageOrder(provider.id, img.id, 'up')}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveImageOrder(provider.id, img.id, 'down')}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {!img.isPrimary && (
                      <button
                        type="button"
                        onClick={() => setPrimaryImageAsset(provider.id, img.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-[#DBDBDB] text-[#262626]"
                        title="Set as main profile photo"
                      >
                        <Star className="w-3 h-3" />
                        <span>Main</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingImage(img);
                        setEditImageDesc(img.description);
                      }}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Edit description"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateImageAsset(img.id, {
                          publicationStatus:
                            img.publicationStatus === 'published' ? 'unpublished' : 'published',
                        })
                      }
                      className="p-1.5 rounded text-[#262626]"
                      title={img.publicationStatus === 'published' ? 'Hide photo' : 'Publish photo'}
                    >
                      {img.publicationStatus === 'published' ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <label
                      className="cursor-pointer p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Replace photo"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleReplacePhoto(img, f);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => deleteImageAsset(img.id)}
                      className="p-1.5 rounded text-[#E1306C] ml-auto"
                      title="Delete photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* VIDEOS SECTION */}
      <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#DBDBDB]">
          <div>
            <h3 className="font-display text-xl font-semibold text-[#262626]">Videos</h3>
            <p className="text-xs text-[#737373] mt-0.5">
              Upload multiple videos for {provider.displayName}. Only videos set to Published appear
              on the public provider profile.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingVideo(null);
              setReplaceVideoMode(false);
              setUploadModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add new video</span>
          </button>
        </div>

        {providerVideos.length === 0 ? (
          <div className="py-8 text-center space-y-2.5">
            <Film className="w-8 h-8 mx-auto text-[#737373]/50" />
            <p className="text-sm text-[#737373]">
              No videos assigned to {provider.displayName} yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {providerVideos.map((v) => {
              const cat = v.categoryId ? getVideoCategoryById(v.categoryId)?.name : 'Uncategorized';
              return (
                <div
                  key={v.id}
                  className="rounded-xl border border-[#DBDBDB] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewVideo(v)}
                    className="relative aspect-video bg-[#262626] group overflow-hidden"
                  >
                    {v.thumbnailUrl ? (
                      <SafeImage src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#FCAF45]/70">
                        <Film className="w-8 h-8" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-[#262626]/25 group-hover:bg-[#262626]/40 flex items-center justify-center transition-colors">
                      <span className="w-10 h-10 rounded-full ig-gradient text-white flex items-center justify-center">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </div>
                  </button>
                  <div className="p-4 space-y-2 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#737373]">
                        #{v.displayOrder} · {cat}
                      </span>
                      <span
                        className={`font-semibold capitalize ${
                          v.publicationStatus === 'published' ? 'text-[#E1306C]' : 'text-[#737373]'
                        }`}
                      >
                        {v.moderationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h4 className="font-display text-base font-semibold text-[#262626] line-clamp-1">
                      {v.title}
                    </h4>
                    <p className="text-xs text-[#737373] line-clamp-2 flex-1">{v.description}</p>
                    <p className="text-[11px] font-mono-num text-[#737373]">
                      {v.duration || '0:00'} · {formatFileSize(v.fileSize)} · {v.hostingProvider.replace(/_/g, ' ')}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#DBDBDB]">
                      <button
                        type="button"
                        onClick={() => moveVideoOrder(provider.id, v.id, 'up')}
                        className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                        title="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveVideoOrder(provider.id, v.id, 'down')}
                        className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                        title="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVideo(v);
                          setReplaceVideoMode(false);
                          setUploadModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold border border-[#DBDBDB] text-[#262626]"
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
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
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
                          setReplaceVideoMode(true);
                          setUploadModalOpen(true);
                        }}
                        className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                        title="Replace video file"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteVideoAsset(v.id)}
                        className="p-1.5 rounded text-[#E1306C] ml-auto"
                        title="Delete video"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <VideoUploadModal
        isOpen={uploadModalOpen}
        onClose={() => {
          setUploadModalOpen(false);
          setEditingVideo(null);
          setReplaceVideoMode(false);
        }}
        defaultProviderId={provider.id}
        editingVideo={editingVideo}
        isReplacingFileOnly={replaceVideoMode}
        onOpenVideoCategories={onOpenVideoCategories}
      />

      <VideoPlayerModal
        video={previewVideo}
        onClose={() => setPreviewVideo(null)}
        showAdminMeta
      />

      <Modal
        isOpen={Boolean(editingImage)}
        onClose={() => setEditingImage(null)}
        title="Edit photograph description"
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
          <input
            value={editImageDesc}
            onChange={(e) => setEditImageDesc(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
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
    </div>
  );
};
