import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Modal';

export const ReportModal: React.FC = () => {
  const { reportModal, closeReportModal, submitReport, toggleBlockProvider, navigate } = useApp();
  const [reason, setReason] = useState('Inappropriate or explicit request');
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);

  if (!reportModal.isOpen || !reportModal.targetId) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitReport({
      targetType: reportModal.targetType,
      targetId: reportModal.targetId!,
      targetName: reportModal.targetName,
      reason,
      details,
    });
    if (alsoBlock && reportModal.targetType === 'provider') {
      toggleBlockProvider(reportModal.targetId!);
    }
    setDetails('');
    setAlsoBlock(false);
    closeReportModal();
  };

  return (
    <Modal
      isOpen={reportModal.isOpen}
      onClose={closeReportModal}
      title={`Report ${reportModal.targetName}`}
      subtitle="Help keep TrustMatePlus safe, respectful, and strictly adult non-sexual."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="rep-reason" className="block text-xs font-semibold text-[#262626] mb-1">
            Reason for report or request
          </label>
          <select
            id="rep-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            <option>Inappropriate or explicit request</option>
            <option>Suspected impersonation or fake details</option>
            <option>Privacy violation or exposed contact info</option>
            <option>Harassment or unsafe behaviour</option>
            <option>Suspected underage participant</option>
            <option>Provider requesting profile removal / delisting</option>
            <option>Profile information correction request</option>
            <option>Other safety concern</option>
          </select>
          {(reason.includes('removal') || reason.includes('correction')) && (
            <p className="text-[11px] text-[#737373] mt-1.5 leading-relaxed">
              Listing owner? You can also file a ticket at the{' '}
              <button
                type="button"
                onClick={() => {
                  closeReportModal();
                  navigate('/support?type=removal');
                }}
                className="text-[#E1306C] underline font-semibold"
              >
                Support Centre
              </button>{' '}
              for prioritized 24-hour review.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="rep-details" className="block text-xs font-semibold text-[#262626] mb-1">
            Additional details
          </label>
          <textarea
            id="rep-details"
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Describe what happened so administrators can review."
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
        </div>

        {reportModal.targetType === 'provider' && (
          <label className="flex items-start gap-2.5 text-sm text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={alsoBlock}
              onChange={(e) => setAlsoBlock(e.target.checked)}
              className="mt-1 accent-[#262626]"
            />
            <span>Also block this listing from my marketplace view</span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={closeReportModal}
            className="px-4 py-2 text-sm font-medium text-[#737373] hover:text-[#262626]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E1306C] text-white hover:opacity-90 transition-opacity"
          >
            Submit report
          </button>
        </div>
      </form>
    </Modal>
  );
};
