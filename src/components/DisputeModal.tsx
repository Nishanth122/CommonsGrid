import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Handshake,
  QrCode,
  Send,
  X,
} from 'lucide-react';
import type { Booking } from '../types';
import { useCommonsGrid } from '../context/CommonsGridContext';
import { validateConditionPhotoFile } from '../utils/security';
import { buildFallbackUpiQrUrl, buildUpiDeepLink } from '../utils/upi';

interface DisputeModalProps {
  booking: Booking | null;
  onClose: () => void;
}

export const DisputeModal: React.FC<DisputeModalProps> = ({ booking, onClose }) => {
  const {
    openBookingDispute,
    addDisputeMessage,
    agreeDisputePrice,
    settleDisputeExtraPayment,
    showToast,
  } = useCommonsGrid();

  // Open new dispute state
  const [reason, setReason] = useState('');
  const [initialOffer, setInitialOffer] = useState(250);
  const [photo, setPhoto] = useState<string | undefined>(undefined);

  // Ongoing negotiation chat state
  const [chatText, setChatText] = useState('');
  const [counterOffer, setCounterOffer] = useState<string>('');
  const [senderRole, setSenderRole] = useState<'borrower' | 'owner'>('borrower');
  const [extraUtr, setExtraUtr] = useState('');

  if (!booking) return null;

  const dispute = booking.dispute;

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateConditionPhotoFile(file);
    if (!check.ok) {
      showToast(check.error);
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPhoto(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleOpenDispute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    openBookingDispute(booking.id, {
      reason: reason.trim(),
      proposedExtraAmount: initialOffer,
      photoDataUrl: photo,
    });
    setReason('');
    setPhoto(undefined);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    const numericOffer = counterOffer.trim() !== '' ? Number(counterOffer) : undefined;
    addDisputeMessage(booking.id, {
      text: chatText.trim(),
      proposedExtraAmount: numericOffer,
      photoDataUrl: photo,
      senderRole,
    });
    setChatText('');
    setCounterOffer('');
    setPhoto(undefined);
  };

  const extraPayAmount = dispute?.agreedExtraAmount ?? dispute?.proposedExtraAmount ?? 0;
  const ownerUpiId = booking.itemUpiId || 'commonsgrid.escrow@upi';
  const extraUpiLink = buildUpiDeepLink({
    upiId: ownerUpiId,
    payeeName: booking.itemOwnerName || 'Item Owner',
    amount: extraPayAmount,
    note: `Damage settlement ${booking.itemName}`,
  });
  const extraQrSrc = booking.itemUpiQrDataUrl || buildFallbackUpiQrUrl(extraUpiLink);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 bg-red-700 text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <h2 className="font-bold text-base truncate">
                Damage Dispute &amp; Price Settlement
              </h2>
              <p className="text-xs text-red-100 truncate">{booking.itemName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/20 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!dispute ? (
            /* Open a New Dispute */
            <form onSubmit={handleOpenDispute} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                If anything was broken or damaged during use, report it transparently here. You and
                the owner can discuss the issue and agree on a fair extra repair cost to settle via
                UPI.
              </p>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  What was broken or damaged?
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={240}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Describe the damage clearly (e.g., cracked drill bit case or bent hinge)..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Proposed Extra Repair / Replacement Amount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={initialOffer}
                  onChange={(e) => setInitialOffer(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Upload Damage Photo (optional)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhoto}
                  className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-red-50 file:text-red-700 file:font-semibold"
                />
                {photo && (
                  <img
                    src={photo}
                    alt="Damage proof"
                    className="mt-2 w-full h-32 object-cover rounded-xl border border-slate-200"
                  />
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  Open Dispute Chat
                </button>
              </div>
            </form>
          ) : (
            /* Active Dispute Chat, Agreement & Extra UPI Settlement */
            <div className="space-y-4">
              {/* Status Strip */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500">Status: </span>
                  <strong className="uppercase text-red-700">
                    {dispute.status.replace('_', ' ')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Current Offer: </span>
                  <strong className="text-slate-900 text-sm">
                    ₹{dispute.agreedExtraAmount ?? dispute.proposedExtraAmount}
                  </strong>
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {dispute.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                      m.senderRole === 'owner'
                        ? 'bg-indigo-50 border-indigo-200 ml-6'
                        : 'bg-slate-50 border-slate-200 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {m.senderName}{' '}
                        <span className="text-[10px] uppercase text-slate-500">
                          ({m.senderRole})
                        </span>
                      </span>
                      {typeof m.proposedExtraAmount === 'number' && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                          Offer: ₹{m.proposedExtraAmount}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700">{m.text}</p>
                    {m.photoDataUrl && (
                      <img
                        src={m.photoDataUrl}
                        alt="Dispute attachment"
                        className="w-28 h-20 object-cover rounded-lg border border-slate-200"
                      />
                    )}
                    <div className="text-[10px] text-slate-400">
                      {new Date(m.timestamp).toLocaleTimeString()}
                    </div>
                  </div>
                ))}
              </div>

              {/* Negotiation Composer (while dispute is open) */}
              {dispute.status === 'open' && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <form onSubmit={handleSendChat} className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-600">Reply as:</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSenderRole('borrower')}
                          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                            senderRole === 'borrower'
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Borrower
                        </button>
                        <button
                          type="button"
                          onClick={() => setSenderRole('owner')}
                          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                            senderRole === 'owner'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Item Owner
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        maxLength={240}
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder="Discuss repair & propose fair price..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        value={counterOffer}
                        onChange={(e) => setCounterOffer(e.target.value)}
                        placeholder="Counter ₹ (opt)"
                        className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-600 flex items-center gap-1 cursor-pointer hover:text-slate-900">
                        <Camera className="w-3.5 h-3.5" />
                        <span>{photo ? 'Photo attached' : 'Attach photo'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhoto}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send Message
                      </button>
                    </div>
                  </form>

                  {/* Agree on Current Proposed Extra Amount */}
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-emerald-950">
                      Both parties okay with{' '}
                      <strong>₹{dispute.proposedExtraAmount} extra repair cost</strong>?
                    </div>
                    <button
                      type="button"
                      onClick={() => agreeDisputePrice(booking.id, dispute.proposedExtraAmount)}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Handshake className="w-4 h-4" />
                      Agree on ₹{dispute.proposedExtraAmount}
                    </button>
                  </div>
                </div>
              )}

              {/* Step: Agreed -> Pay Extra Amount via Owner UPI QR */}
              {dispute.status === 'agreed' && (
                <div className="bg-slate-50 border border-emerald-300 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                    <QrCode className="w-4 h-4" />
                    Agreed Extra Settlement: ₹{extraPayAmount} via UPI
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={extraQrSrc}
                      alt="Owner UPI QR for dispute settlement"
                      className="w-32 h-32 object-contain bg-white p-2 rounded-xl border border-slate-200 shrink-0"
                    />
                    <div className="flex-1 space-y-2 w-full">
                      <p className="text-xs text-slate-600">
                        Scan owner&apos;s UPI QR (<code>{ownerUpiId}</code>) to pay{' '}
                        <strong>₹{extraPayAmount}</strong>, then enter the UTR reference below.
                      </p>
                      <input
                        type="text"
                        minLength={6}
                        value={extraUtr}
                        onChange={(e) => setExtraUtr(e.target.value)}
                        placeholder="UPI UTR Reference ID"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (extraUtr.trim().length < 6) {
                            showToast('Enter a valid UPI UTR reference (min 6 chars).');
                            return;
                          }
                          settleDisputeExtraPayment(booking.id, extraUtr.trim());
                          onClose();
                        }}
                        className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Confirm Extra UPI Payment &amp; Resolve
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {dispute.status === 'paid_resolved' && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong>Dispute Resolved!</strong> Agreed extra: ₹
                    {dispute.agreedExtraAmount ?? 0}
                    {dispute.extraPaymentUtr ? ` (UPI Ref: ${dispute.extraPaymentUtr})` : ''}.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
