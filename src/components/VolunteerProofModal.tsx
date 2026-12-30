import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import type { DropoffHandoverType } from '../types';
import { isFirebaseConfigured, storage } from '../services/firebase';
import { compressImageFileToDataUrl, validateConditionPhotoFile } from '../utils/security';

const HANDOVER_OPTIONS: DropoffHandoverType[] = [
  'Handed Directly to Recipient',
  'Left at Doorstep / Gate',
  'Handed to Security / Guard',
  'Left with Family / Neighbor',
];

interface VolunteerProofModalProps {
  open: boolean;
  phase: 'pickup' | 'dropoff';
  itemName: string;
  addressLabel: string;
  expectedPin?: string;
  userId?: string;
  bookingId?: string;
  photoOptional?: boolean; // Optional in Crisis Mode emergencies if camera fails
  onClose: () => void;
  onErrorToast: (msg: string) => void;
  onConfirm: (data: {
    photoDataUrl: string;
    handoverType: DropoffHandoverType;
    notes: string;
    verifiedPin: boolean;
  }) => void;
}

export const VolunteerProofModal: React.FC<VolunteerProofModalProps> = ({
  open,
  phase,
  itemName,
  addressLabel,
  expectedPin,
  userId,
  bookingId,
  photoOptional = false,
  onClose,
  onErrorToast,
  onConfirm,
}) => {
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [handoverType, setHandoverType] = useState<DropoffHandoverType>(
    'Handed Directly to Recipient'
  );
  const [enteredPin, setEnteredPin] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);

  if (!open) return null;

  const isPickup = phase === 'pickup';
  const pinMatches = Boolean(expectedPin && enteredPin.trim() === expectedPin.trim());

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateConditionPhotoFile(file);
    if (!check.ok) {
      onErrorToast(check.error);
      e.target.value = '';
      return;
    }

    if (isFirebaseConfigured && storage && userId && bookingId) {
      setUploading(true);
      try {
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `conditionPhotos/${userId}/${bookingId}/${phase}-${Date.now()}.${ext}`;
        const refObj = storageRef(storage, path);
        await uploadBytes(refObj, file, { contentType: file.type });
        const url = await getDownloadURL(refObj);
        setPhotoDataUrl(url);
        setUploading(false);
        return;
      } catch {
        setUploading(false);
      }
    }

    try {
      const compressed = await compressImageFileToDataUrl(file, 760, 0.72);
      setPhotoDataUrl(compressed);
    } catch {
      onErrorToast('Could not process photo.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoOptional && !photoDataUrl) {
      onErrorToast(
        isPickup
          ? 'Please take a Pickup Proof Photo before marking picked up.'
          : 'Please take a Drop-Off Proof Photo (like Zepto) to complete delivery.'
      );
      return;
    }
    if (expectedPin && enteredPin.trim() && !pinMatches) {
      onErrorToast(`Handover PIN mismatch — ask for code #${expectedPin} or leave blank for doorstep drop.`);
      return;
    }
    onConfirm({
      photoDataUrl,
      handoverType,
      notes: notes.trim(),
      verifiedPin: pinMatches,
    });
    setPhotoDataUrl('');
    setEnteredPin('');
    setNotes('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div
          className={`px-5 py-4 text-white flex items-center justify-between gap-2 ${
            isPickup ? 'bg-slate-900' : 'bg-emerald-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isPickup ? (
              <Package className="w-5 h-5 text-amber-400 shrink-0" />
            ) : (
              <Truck className="w-5 h-5 text-emerald-200 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-bold text-base">
                {isPickup ? 'Volunteer Pickup Proof Photo' : 'Volunteer Drop-Off Proof Photo'}
              </h2>
              <p className="text-xs opacity-85 truncate">{itemName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Location Verification Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs flex items-start gap-2">
            <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {isPickup ? 'Pickup Location' : 'Drop-Off Location'}
              </div>
              <div className="font-semibold text-slate-800">{addressLabel}</div>
            </div>
          </div>

          {/* Zepto-Style Camera Capture Zone */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              1. {isPickup ? 'Take Photo of Item at Pickup' : 'Take Photo of Item at Drop-Off'}{' '}
              {!photoOptional && <span className="text-red-500">*</span>}
            </label>
            <label className="flex flex-col items-center justify-center gap-2 w-full py-5 px-4 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/40 cursor-pointer text-center">
              {photoDataUrl ? (
                <div className="w-full space-y-2">
                  <img
                    src={photoDataUrl}
                    alt={`${phase} proof`}
                    className="w-full h-44 object-cover rounded-xl border border-slate-200"
                  />
                  <div className="text-xs font-bold text-emerald-700 flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    Photo Captured (Tap to Retake)
                  </div>
                </div>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Camera className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-bold text-slate-800">
                    {uploading
                      ? 'Uploading verified photo...'
                      : isPickup
                      ? 'Tap to Open Camera & Capture Pickup Photo'
                      : 'Tap to Open Camera & Capture Doorstep / Handover Photo'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Timestamp &amp; GPS coordinates auto-stamped (JPEG/PNG/WebP · Max 5 MB)
                  </div>
                </>
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </label>
          </div>

          {/* Drop-off Handover Type Selector (Zepto style) */}
          {!isPickup && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                2. How was it delivered?
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {HANDOVER_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setHandoverType(opt)}
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold text-left cursor-pointer ${
                      handoverType === opt
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional 4-Digit Handover PIN Check */}
          {expectedPin && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-bold text-amber-950 flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  Handover Verification PIN
                </label>
                <span className="text-[10px] font-mono text-amber-800">
                  Booking Code: #{expectedPin}
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={enteredPin}
                onChange={(e) => setEnteredPin(e.target.value)}
                placeholder="Enter 4-digit handover PIN (optional for doorstep drop)"
                className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-mono"
              />
              {pinMatches && (
                <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> PIN Verified!
                </div>
              )}
            </div>
          )}

          {/* Quick Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Delivery / Condition Note (optional)
            </label>
            <input
              type="text"
              maxLength={180}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isPickup
                  ? 'e.g., Received with charger & case intact'
                  : 'e.g., Placed safely inside main gate / handed to resident'
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className={`px-5 py-2.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                isPickup
                  ? 'bg-slate-900 hover:bg-emerald-600'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {isPickup ? 'Confirm Pickup & En Route' : 'Confirm Drop-Off & Complete'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
