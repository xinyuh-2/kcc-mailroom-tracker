'use client';

import type { MediaModalState } from '../types';

interface MediaModalProps {
  mediaModal: MediaModalState | null;

  setMediaModal: (
    modal: MediaModalState | null
  ) => void;
}

export default function MediaModal({
  mediaModal,
  setMediaModal,
}: MediaModalProps) {

  // Hide modal when no package media is selected
  if (!mediaModal) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">

      <div className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b pb-3">

          <div>
            <h2 className="text-lg font-extrabold text-gray-900">
              {mediaModal.title}
            </h2>

            <p className="text-xs font-semibold text-gray-600">
              {mediaModal.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setMediaModal(null)}
            className="px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-bold"
          >
            Close
          </button>

        </div>

        {/* Arrival Photos */}
        <div>
          <h3 className="text-sm font-extrabold text-gray-800 mb-2">
            Arrival Photos ({mediaModal.arrivalImageUrls.length})
          </h3>

          {mediaModal.arrivalImageUrls.length === 0 ? (
            <p className="text-xs text-gray-500">
              No arrival photos.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">

              {mediaModal.arrivalImageUrls.map((url, idx) => (
                <img
                  key={url + idx}
                  src={url}
                  alt={`Arrival ${idx + 1}`}
                  className="w-full h-36 object-cover rounded-lg border"
                />
              ))}

            </div>
          )}
        </div>

        {/* Delivery Photos */}
        <div>
          <h3 className="text-sm font-extrabold text-gray-800 mb-2">
            Delivery Photos ({mediaModal.deliveryImageUrls.length})
          </h3>

          {mediaModal.deliveryImageUrls.length === 0 ? (
            <p className="text-xs text-gray-500">
              No delivery photos.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">

              {mediaModal.deliveryImageUrls.map((url, idx) => (
                <img
                  key={url + idx}
                  src={url}
                  alt={`Delivery ${idx + 1}`}
                  className="w-full h-36 object-cover rounded-lg border"
                />
              ))}

            </div>
          )}
        </div>

        {/* Recipient Signature */}
        <div>
          <h3 className="text-sm font-extrabold text-gray-800 mb-2">
            Signature
          </h3>

          {mediaModal.signatureUrl ? (
            <img
              src={mediaModal.signatureUrl}
              alt="Signature"
              className="max-h-36 object-contain border rounded-lg p-2 bg-gray-50"
            />
          ) : (
            <p className="text-xs text-gray-500">
              No signature recorded.
            </p>
          )}
        </div>

        <div className="border-t pt-4 space-y-3">
          <h3 className="text-sm font-extrabold">Additional submitted information</h3>
          {mediaModal.customError && <p role="alert" className="text-red-700">{mediaModal.customError}</p>}
          {!mediaModal.customError && !mediaModal.customFields?.length && <p className="text-xs text-gray-500">No custom information recorded.</p>}
          {mediaModal.customFields?.map(field => <div key={field.id} className="rounded-lg border p-3 space-y-2">
            <p className="text-xs text-gray-500">{field.form_key.replaceAll('_',' ')} · {field.section_name}</p>
            <p className="font-bold text-sm">{field.field_label}</p>
            {field.text && <p className="whitespace-pre-wrap break-words">{field.text}</p>}
            {field.media.map((item,i) => field.field_type === 'file' ? <a key={i} href={item.url} target="_blank" rel="noopener noreferrer" className="block text-blue-700 underline">{item.name}</a> : <img key={i} src={item.url} alt={field.field_label} className="max-h-48 max-w-full object-contain border rounded" />)}
          </div>)}
        </div>
      </div>

    </div>
  );
}
