import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  HandHeart,
  MapPin,
  QrCode,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { FulfillmentMethod, LibraryItem } from '../types';
import { FIELD_LIMITS } from '../utils/security';
import { buildFallbackUpiQrUrl, buildUpiDeepLink } from '../utils/upi';

interface BookingCheckoutModalProps {
  item: LibraryItem | null;
  onClose: () => void;
  onComplete: (data: {
    startDate: string;
    endDate: string;
    pickupWindow: string;
    purpose: string;
    paymentUtr: string;
    fulfillmentMethod: FulfillmentMethod;
    deliveryAddress?: string;
  }) => Promise<void>;
  onCopyFeedback: (msg: string) => void;
}

export const BookingCheckoutModal: React.FC<BookingCheckoutModalProps> = ({
  item,
  onClose,
  onComplete,
  onCopyFeedback,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const [step, setStep] = useState<'details' | 'confirm' | 'upi_pay'>('details');
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(tomorrowStr);
  const [pickupWindow, setPickupWindow] = useState('10:00 AM - 12:00 PM');
  const [fulfillmentMethod, setFulfillmentMethod] = useState<FulfillmentMethod>('self_pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [purpose, setPurpose] = useState('');
  const [paymentUtr, setPaymentUtr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const next14Days = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.now() + i * 86400000);
      arr.push(d.toISOString().slice(0, 10));
    }
    return arr;
  }, []);

  if (!item) return null;

  const isSell = item.listingMode === 'sell';
  const amount = isSell ? item.salePrice ?? item.depositAmount : item.depositAmount;
  const effectiveUpiId = item.upiId || 'commonsgrid.escrow@upi';
  const upiLink = buildUpiDeepLink({
    upiId: effectiveUpiId,
    payeeName: item.ownerName,
    amount,
    note: `${isSell ? 'Buy' : 'Deposit'} ${item.name}`,
  });
  const qrImageSrc = item.upiQrDataUrl || buildFallbackUpiQrUrl(upiLink);

  const handleFinishPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentUtr.trim().length < 6) {
      onCopyFeedback('Enter your UPI UTR / Transaction Reference ID (at least 6 characters).');
      return;
    }
    setSubmitting(true);
    try {
      await onComplete({
        startDate,
        endDate: isSell ? startDate : endDate,
        pickupWindow,
        purpose: purpose.trim() || (isSell ? 'Neighborhood purchase' : 'Neighborhood household use'),
        paymentUtr: paymentUtr.trim(),
        fulfillmentMethod,
        deliveryAddress:
          fulfillmentMethod === 'volunteer_delivery' ? deliveryAddress.trim() : undefined,
      });
      setStep('details');
      setPaymentUtr('');
      setPurpose('');
      setFulfillmentMethod('self_pickup');
      setDeliveryAddress('');
      onClose();
    } catch (err) {
      onCopyFeedback(
        err instanceof Error ? err.message : 'Could not complete booking — please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-bold text-base truncate">
              {isSell ? `Buy ${item.name}` : `Book ${item.name}`}
            </h2>
            <p className="text-xs text-slate-300">
              {item.neighborhood} · {isSell ? `Sale Price ₹${amount}` : `Refundable Deposit ₹${amount}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper Indicator */}
        <div className="px-5 pt-4 pb-2 border-b border-slate-100 grid grid-cols-3 gap-2 text-[11px] font-bold">
          <div
            className={`text-center py-1.5 rounded-lg ${
              step === 'details'
                ? 'bg-slate-900 text-white'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            1. Schedule
          </div>
          <div
            className={`text-center py-1.5 rounded-lg ${
              step === 'confirm'
                ? 'bg-slate-900 text-white'
                : step === 'upi_pay'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-400'
            }`}
          >
            2. Confirm
          </div>
          <div
            className={`text-center py-1.5 rounded-lg ${
              step === 'upi_pay'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-400'
            }`}
          >
            3. UPI QR Pay
          </div>
        </div>

        <div className="p-5">
          {/* STEP 1: Dates & Details */}
          {step === 'details' && (
            <div className="space-y-4">
              {!isSell && (
                <div>
                  <div className="text-xs font-bold text-slate-700 mb-2">
                    14-Day Availability Calendar
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {next14Days.map((d) => {
                      const isBooked = item.bookedDates.includes(d);
                      const isSelected = d >= startDate && d <= endDate;
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={isBooked}
                          onClick={() => {
                            if (d < startDate) setStartDate(d);
                            else setEndDate(d);
                          }}
                          className={`p-1.5 rounded-lg text-[11px] font-semibold border text-center cursor-pointer disabled:cursor-not-allowed ${
                            isBooked
                              ? 'bg-red-50 border-red-200 text-red-400 line-through'
                              : isSelected
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-400'
                          }`}
                        >
                          <div>{d.slice(8, 10)}</div>
                          <div className="text-[9px] opacity-75">{d.slice(5, 7)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className={`grid gap-3 ${isSell ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pickup Date
                  </label>
                  <input
                    type="date"
                    required
                    min={todayStr}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                {!isSell && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Return Date
                    </label>
                    <input
                      type="date"
                      required
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pickup Time Window
                </label>
                <select
                  value={pickupWindow}
                  onChange={(e) => setPickupWindow(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option>09:00 AM - 11:00 AM</option>
                  <option>10:00 AM - 12:00 PM</option>
                  <option>02:00 PM - 04:00 PM</option>
                  <option>05:30 PM - 07:30 PM</option>
                </select>
              </div>

              {/* Pickup Method Choice: Self-Pickup vs Need Volunteer Delivery */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  How will you receive this item?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFulfillmentMethod('self_pickup')}
                    className={`p-3 rounded-xl border-2 text-left cursor-pointer ${
                      fulfillmentMethod === 'self_pickup'
                        ? 'border-slate-900 bg-slate-50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>I&apos;ll Pick It Up</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Self-pickup from owner (no volunteer needed)
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillmentMethod('volunteer_delivery')}
                    className={`p-3 rounded-xl border-2 text-left cursor-pointer ${
                      fulfillmentMethod === 'volunteer_delivery'
                        ? 'border-amber-500 bg-amber-50 text-amber-950'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <HandHeart className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Need Volunteer</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Volunteer picks up &amp; delivers to you
                    </p>
                  </button>
                </div>
              </div>

              {fulfillmentMethod === 'volunteer_delivery' && (
                <div>
                  <label className="text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-600" />
                    Your Delivery Address <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={220}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="House/Flat No., Street, Landmark, Area, Pincode for volunteer delivery..."
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/40 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Note for {item.ownerName}
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.BOOKING_PURPOSE}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder={
                    isSell
                      ? 'e.g., Will inspect & pick up on time.'
                      : 'e.g., Quick home project, will upload check-in/out photos.'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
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
                  type="button"
                  onClick={() => {
                    if (!isSell && endDate < startDate) {
                      onCopyFeedback('Return date must be on or after pickup date.');
                      return;
                    }
                    if (
                      fulfillmentMethod === 'volunteer_delivery' &&
                      deliveryAddress.trim().length < 5
                    ) {
                      onCopyFeedback(
                        'Please enter your full Delivery Address so a volunteer can deliver the item.'
                      );
                      return;
                    }
                    setStep('confirm');
                  }}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Continue to Confirmation →
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Explicit Confirmation Prompt (Requirement 1) */}
          {step === 'confirm' && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-sm text-amber-950">
                  <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>
                    Confirm that you want to {isSell ? 'buy' : 'book'} this item?
                  </span>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Next, you will scan the owner&apos;s <strong>UPI QR Code</strong> to pay the{' '}
                  <strong>
                    ₹{amount} {isSell ? 'sale price' : 'refundable deposit'}
                  </strong>
                  . At pickup &amp; return, take condition photos to verify handover and protect
                  against disputes.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Item</span>
                  <span className="font-bold text-slate-900">{item.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Type</span>
                  <span className="font-bold uppercase text-emerald-700">
                    {isSell ? 'Buy (Sale)' : 'Borrow (Refundable Deposit)'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Owner / Hub</span>
                  <span className="font-semibold text-slate-800 text-right">{item.ownerName}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Pickup Address</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {item.pickupAddress || item.neighborhood}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Fulfillment</span>
                  <span className="font-bold text-right text-slate-900">
                    {fulfillmentMethod === 'volunteer_delivery'
                      ? '🚚 Volunteer Pickup & Delivery'
                      : '🚶 Self-Pickup (No Volunteer)'}
                  </span>
                </div>
                {fulfillmentMethod === 'volunteer_delivery' && deliveryAddress && (
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">Deliver To</span>
                    <span className="font-semibold text-amber-800 text-right">
                      {deliveryAddress}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Schedule</span>
                  <span className="font-semibold text-slate-800">
                    {isSell ? startDate : `${startDate} → ${endDate}`} ({pickupWindow})
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
                  <span className="font-bold text-slate-900">
                    {isSell ? 'Total Sale Price (UPI)' : 'Refundable Deposit (UPI)'}
                  </span>
                  <span className="font-black text-emerald-700">₹{amount}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep('details')}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep('upi_pay')}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  Yes, Confirm &amp; Pay via UPI
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: UPI QR Payment Gateway (Requirements 2 & 2.2) */}
          {step === 'upi_pay' && (
            <form onSubmit={handleFinishPayment} className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col items-center text-center space-y-3">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  <QrCode className="w-3.5 h-3.5" />
                  UPI QR Payment Gateway · ₹{amount}
                </div>

                <div className="bg-white p-3 rounded-2xl border-2 border-slate-200 shadow-xs">
                  <img
                    src={qrImageSrc}
                    alt={`UPI QR code for ${item.ownerName}`}
                    className="w-48 h-48 object-contain"
                  />
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <div className="font-bold text-slate-900">
                    Scan with GPay, PhonePe, Paytm or BHIM UPI
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    <span className="text-slate-500">UPI ID:</span>
                    <code className="px-2 py-0.5 rounded bg-slate-200 text-slate-900 font-semibold">
                      {effectiveUpiId}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(effectiveUpiId);
                        onCopyFeedback(`Copied UPI ID: ${effectiveUpiId}`);
                      }}
                      className="p-1 rounded hover:bg-slate-200 cursor-pointer"
                      title="Copy UPI ID"
                    >
                      <Copy className="w-3.5 h-3.5 text-slate-700" />
                    </button>
                  </div>
                </div>

                <a
                  href={upiLink}
                  className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Installed UPI App (₹{amount})
                </a>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Enter UPI UTR / Transaction Reference ID <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  maxLength={40}
                  value={paymentUtr}
                  onChange={(e) => setPaymentUtr(e.target.value)}
                  placeholder="e.g., 436512894512 (12-digit UPI Ref)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStep('confirm')}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Confirming...' : `I Paid ₹${amount} — Complete Booking`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
