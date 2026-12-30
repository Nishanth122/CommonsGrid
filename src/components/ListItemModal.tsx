import React, { useState } from 'react';
import { LocateFixed, MapPin, QrCode, ShoppingBag, Upload, Wrench, X } from 'lucide-react';
import type { CrisisCategory, LibraryCategory, ListingMode } from '../types';
import { useCommonsGrid } from '../context/CommonsGridContext';
import { compressImageFileToDataUrl, FIELD_LIMITS, validateConditionPhotoFile } from '../utils/security';

interface ListItemModalProps {
  open: boolean;
  onClose: () => void;
}

export const ListItemModal: React.FC<ListItemModalProps> = ({ open, onClose }) => {
  const { currentUser, userLocation, locateUser, addLibraryItem, showToast } = useCommonsGrid();

  const [listingMode, setListingMode] = useState<ListingMode>('borrow');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<LibraryCategory>('Power Tools');
  const [crisisCategory, setCrisisCategory] = useState<CrisisCategory>('Tools');
  const [priceAmount, setPriceAmount] = useState(1000);
  const [neighborhood, setNeighborhood] = useState(currentUser?.neighborhood || 'Indiranagar');
  const [pickupAddress, setPickupAddress] = useState('');
  const [condition, setCondition] = useState<'Excellent' | 'Good' | 'Fair'>('Excellent');
  const [description, setDescription] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string | undefined>(undefined);

  if (!open) return null;

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateConditionPhotoFile(file);
    if (!check.ok) {
      showToast(check.error);
      e.target.value = '';
      return;
    }
    try {
      const compressed = await compressImageFileToDataUrl(file, 640, 0.78);
      setUpiQrDataUrl(compressed);
    } catch {
      showToast('Could not read QR image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (!upiQrDataUrl && !upiId.trim()) {
      showToast('Please upload your UPI QR scanner image or enter your UPI ID.');
      return;
    }

    const amt = Math.max(0, Math.round(Number(priceAmount) || 0));
    addLibraryItem({
      name: name.trim(),
      category,
      crisisCategory,
      listingMode,
      paymentMethod: 'upi',
      upiId: upiId.trim() || undefined,
      upiQrDataUrl,
      salePrice: listingMode === 'sell' ? amt : undefined,
      depositAmount: amt,
      dailyFee: 0,
      description:
        description.trim() ||
        `${listingMode === 'sell' ? 'For sale' : 'Available to borrow'} in ${neighborhood}.`,
      ownerId: currentUser?.uid || 'resident-owner',
      ownerName: currentUser?.displayName || 'Neighbor',
      neighborhood: neighborhood.trim() || 'Neighborhood Hub',
      pickupAddress: pickupAddress.trim() || neighborhood.trim() || 'Neighborhood Hub',
      status: 'available',
      condition,
      lat: Number((userLocation.lat + (Math.random() - 0.5) * 0.015).toFixed(5)),
      lng: Number((userLocation.lng + (Math.random() - 0.5) * 0.015).toFixed(5)),
      imageIcon: listingMode === 'sell' ? 'package' : 'wrench',
      specs: [
        listingMode === 'sell' ? 'For Sale' : 'Borrow (Refundable)',
        'UPI Payment',
        condition,
      ],
    });

    setName('');
    setDescription('');
    setPickupAddress('');
    setUpiId('');
    setUpiQrDataUrl(undefined);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base">List an Item on CommonsGrid</h2>
            <p className="text-xs text-slate-300">
              Choose Borrow or Sell &amp; attach your UPI QR scanner
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Borrow vs Sell Switch */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              1. Listing Option
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setListingMode('borrow')}
                className={`p-3 rounded-xl border-2 text-left cursor-pointer ${
                  listingMode === 'borrow'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <Wrench className="w-4 h-4 text-emerald-600" />
                  Borrow (Library)
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Lend with a refundable UPI deposit
                </p>
              </button>
              <button
                type="button"
                onClick={() => setListingMode('sell')}
                className={`p-3 rounded-xl border-2 text-left cursor-pointer ${
                  listingMode === 'sell'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs">
                  <ShoppingBag className="w-4 h-4 text-indigo-600" />
                  Sell Item
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Sell directly to a neighbor via UPI
                </p>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Item Name</label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.ITEM_NAME}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Bosch Hammer Drill or Folding Study Table"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LibraryCategory)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs"
              >
                <option>Power Tools</option>
                <option>Home &amp; Ladders</option>
                <option>Crafting &amp; Sewing</option>
                <option>Medical &amp; Mobility</option>
                <option>Events &amp; Seating</option>
                <option>Study &amp; Work</option>
                <option>Emergency &amp; Power</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {listingMode === 'sell' ? 'Sale Price (₹)' : 'Refundable Deposit (₹)'}
              </label>
              <input
                type="number"
                required
                min={0}
                max={100000}
                value={priceAmount}
                onChange={(e) => setPriceAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Neighborhood / Pickup Area
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="e.g., Indiranagar 12th Main"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Condition / Crisis Tag
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as 'Excellent' | 'Good' | 'Fair')}
                  className="px-2 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option>Excellent</option>
                  <option>Good</option>
                  <option>Fair</option>
                </select>
                <select
                  value={crisisCategory}
                  onChange={(e) => setCrisisCategory(e.target.value as CrisisCategory)}
                  className="px-2 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option>Tools</option>
                  <option>Power</option>
                  <option>Water</option>
                  <option>Medical</option>
                  <option>Shelter</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                Full Pickup Address <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={locateUser}
                className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <LocateFixed className="w-3 h-3" />
                Tag My GPS
              </button>
            </div>
            <textarea
              rows={2}
              required
              maxLength={220}
              value={pickupAddress}
              onChange={(e) => setPickupAddress(e.target.value)}
              placeholder="House/Flat No., Street, Landmark, Area, Pincode..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              required
              maxLength={FIELD_LIMITS.ITEM_DESC}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include accessories, condition notes, or pickup instructions..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          {/* Payment Setup: UPI Only + Upload UPI QR Scanner */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                <QrCode className="w-4 h-4 text-emerald-600" />
                Preferred Payment: UPI Only
              </div>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                UPI Active
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Upload Your UPI QR Scanner Image <span className="text-red-500">*</span>
              </label>
              <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-slate-300 bg-white hover:border-emerald-500 text-xs font-semibold text-slate-700 cursor-pointer">
                <Upload className="w-4 h-4 text-emerald-600" />
                <span>
                  {upiQrDataUrl ? 'Change Uploaded UPI QR Image' : 'Upload UPI QR Scanner (PNG/JPG)'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleQrUpload}
                  className="hidden"
                />
              </label>
              {upiQrDataUrl && (
                <div className="mt-2 flex items-center gap-3 bg-white p-2 rounded-xl border border-emerald-200">
                  <img
                    src={upiQrDataUrl}
                    alt="Uploaded UPI QR Scanner"
                    className="w-20 h-20 object-contain rounded-lg border border-slate-200"
                  />
                  <div className="text-[11px] text-emerald-700 font-semibold">
                    UPI QR Scanner attached — buyers/borrowers will scan this at checkout.
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Your UPI ID (recommended backup for 1-tap UPI app link)
              </label>
              <input
                type="text"
                maxLength={80}
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g., yourname@okicici or 9876543210@ybl"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
              />
            </div>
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
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              Publish {listingMode === 'sell' ? 'For Sale' : 'To Library'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
