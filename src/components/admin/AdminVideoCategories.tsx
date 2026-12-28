import React, { useState } from 'react';
import { ArrowUp, ArrowDown, Edit3, Trash2, Upload, FolderPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadImage } from '../../services/mediaStorageService';
import { VideoCategory } from '../../types';
import { SafeImage } from '../ui/SafeImage';
import { Modal } from '../ui/Modal';

export const AdminVideoCategories: React.FC = () => {
  const {
    db,
    addVideoCategory,
    updateVideoCategory,
    deleteVideoCategory,
    moveVideoCategoryOrder,
  } = useApp();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VideoCategory | null>(null);
  const [reassignId, setReassignId] = useState('');

  const sorted = [...db.videoCategories].sort((a, b) => a.displayOrder - b.displayOrder);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadImage({
      file,
      providerId: 'video-category',
      hostingProvider: db.storageSettings.imageStorageHost,
    });
    setImageUrl(res.imageUrl);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editingId) {
      updateVideoCategory(editingId, {
        name: name.trim(),
        description: description.trim(),
        imageUrl: imageUrl || undefined,
      });
      setEditingId(null);
    } else {
      addVideoCategory({
        name: name.trim(),
        description: description.trim(),
        imageUrl: imageUrl || undefined,
        isActive: true,
        displayOrder: db.videoCategories.length + 1,
      });
    }
    setName('');
    setDescription('');
    setImageUrl('');
  };

  const affectedVideosCount = deleteTarget
    ? db.videos.filter((v) => v.categoryId === deleteTarget.id).length
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Create / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-5 bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4 self-start"
      >
        <div>
          <h2 className="font-display text-xl font-semibold text-[#262626]">
            {editingId ? 'Edit video category' : 'Create video category'}
          </h2>
          <p className="text-xs text-[#737373] mt-1 leading-relaxed">
            Video categories are managed separately from provider service categories. Nothing is
            hardcoded — create the exact categories you want to use.
          </p>
        </div>

        <div>
          <label htmlFor="vcat-name" className="block text-xs font-semibold text-[#262626] mb-1">
            Category name *
          </label>
          <input
            id="vcat-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter category name"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        <div>
          <label htmlFor="vcat-desc" className="block text-xs font-semibold text-[#262626] mb-1">
            Description
          </label>
          <textarea
            id="vcat-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#262626]">Category image (optional)</p>
          <div className="flex items-center gap-3">
            {imageUrl && (
              <SafeImage
                src={imageUrl}
                alt="Category preview"
                className="w-16 h-12 rounded-lg object-cover border border-[#DBDBDB]"
              />
            )}
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]">
              <Upload className="w-3.5 h-3.5" />
              <span>{imageUrl ? 'Replace image' : 'Upload image'}</span>
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-2">
          <button
            type="submit"
            className="px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
          >
            {editingId ? 'Save changes' : 'Create category'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName('');
                setDescription('');
                setImageUrl('');
              }}
              className="px-3 py-2 text-sm text-[#737373]"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {/* Categories List / Empty State */}
      <div className="lg:col-span-7">
        {sorted.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-12 text-center space-y-3">
            <FolderPlus className="w-9 h-9 mx-auto text-[#E1306C]" />
            <h3 className="font-display text-xl font-semibold text-[#262626]">
              No video categories yet
            </h3>
            <p className="text-sm text-[#737373] max-w-md mx-auto leading-relaxed">
              Video categories start empty so you have complete control over how videos are
              organized. Create your first category using the form to make it appear immediately in
              all video upload dropdowns.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-[#DBDBDB] divide-y divide-[#DBDBDB]">
            {sorted.map((cat) => {
              const videoCount = db.videos.filter((v) => v.categoryId === cat.id).length;
              return (
                <div key={cat.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {cat.imageUrl && (
                      <SafeImage
                        src={cat.imageUrl}
                        alt={cat.name}
                        className="w-14 h-10 rounded-lg object-cover border border-[#DBDBDB] shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#262626] truncate">
                        <span className="font-mono-num text-xs text-[#737373] mr-2">
                          #{cat.displayOrder}
                        </span>
                        {cat.name}
                        {!cat.isActive && (
                          <span className="ml-2 text-xs text-[#E1306C] font-normal">(inactive)</span>
                        )}
                      </p>
                      <p className="text-xs text-[#737373] truncate">
                        {cat.description || 'No description'} ·{' '}
                        <span className="font-mono-num">
                          {videoCount} {videoCount === 1 ? 'video' : 'videos'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveVideoCategoryOrder(cat.id, 'up')}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Move up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveVideoCategoryOrder(cat.id, 'down')}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Move down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateVideoCategory(cat.id, { isActive: !cat.isActive })}
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      {cat.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(cat.id);
                        setName(cat.name);
                        setDescription(cat.description);
                        setImageUrl(cat.imageUrl || '');
                      }}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Edit"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget(cat);
                        setReassignId('');
                      }}
                      className="p-1.5 rounded text-[#E1306C]"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Safe Deletion & Reassignment Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name}"?`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          {affectedVideosCount > 0 ? (
            <>
              <p className="text-sm text-[#737373] leading-relaxed">
                <strong>{affectedVideosCount}</strong>{' '}
                {affectedVideosCount === 1 ? 'video currently uses' : 'videos currently use'} this
                category. Choose a replacement category below to prevent losing classification, or
                leave them uncategorized.
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#262626] mb-1">
                  Reassign existing videos to
                </label>
                <select
                  value={reassignId}
                  onChange={(e) => setReassignId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  <option value="">Keep as uncategorized</option>
                  {sorted
                    .filter((c) => c.id !== deleteTarget?.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#737373]">
              No videos are currently linked to this category. Safe to delete.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-sm text-[#737373]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (deleteTarget) {
                  deleteVideoCategory(deleteTarget.id, reassignId || undefined);
                  setDeleteTarget(null);
                }
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E1306C] text-white"
            >
              Confirm delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
