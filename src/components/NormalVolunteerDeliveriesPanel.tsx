import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  HandHeart,
  MapPin,
  MessageSquare,
  Package,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  formatDistance,
  haversineDistanceKm,
} from '../utils/geo';

interface NormalVolunteerDeliveriesPanelProps {
  onOpenAuth: () => void;
}

export const NormalVolunteerDeliveriesPanel: React.FC<NormalVolunteerDeliveriesPanelProps> = ({
  onOpenAuth,
}) => {
  const {
    bookings,
    currentUser,
    userLocation,
    acceptBookingDelivery,
    markBookingDeliveryPickedUp,
    markBookingDeliveryCompleted,
    rescheduleBookingDelivery,
  } = useCommonsGrid();

  const [tab, setTab] = useState<'open' | 'my_deliveries'>('open');
  const [rescheduleBookingId, setRescheduleBookingId] = useState<string | null>(null);
  const [rescheduleSlot, setRescheduleSlot] = useState('In 1 hour');
  const [rescheduleCustomTime, setRescheduleCustomTime] = useState('');
  const [rescheduleNote, setRescheduleNote] = useState('');

  // STRICT RULE: Only bookings where the user explicitly chose "Need Volunteer Delivery"
  // appear here. Self-pickup orders can NEVER be accepted by volunteers.
  const volunteerRequestedBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.fulfillmentMethod === 'volunteer_delivery' &&
          b.deliveryStatus !== 'delivered' &&
          b.deliveryStatus !== 'not_needed'
      ),
    [bookings]
  );

  const openDeliveries = useMemo(
    () => volunteerRequestedBookings.filter((b) => b.deliveryStatus === 'awaiting_volunteer'),
    [volunteerRequestedBookings]
  );

  const myActiveDeliveries = useMemo(
    () =>
      volunteerRequestedBookings.filter(
        (b) =>
          (b.deliveryStatus === 'volunteer_assigned' ||
            b.deliveryStatus === 'picked_up_en_route') &&
          currentUser &&
          (b.assignedVolunteerUid === currentUser.uid ||
            b.assignedVolunteerName === currentUser.displayName)
      ),
    [volunteerRequestedBookings, currentUser]
  );

  const canActAsVolunteer =
    Boolean(currentUser) && (currentUser?.role === 'volunteer' || currentUser?.role === 'admin');

  const displayedList = tab === 'my_deliveries' ? myActiveDeliveries : openDeliveries;

  const handleConfirmPushLater = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleBookingId) return;
    const chosenTime = rescheduleCustomTime.trim()
      ? `Today ${rescheduleCustomTime.trim()}`
      : rescheduleSlot;
    rescheduleBookingDelivery(rescheduleBookingId, chosenTime, rescheduleNote);
    setRescheduleBookingId(null);
    setRescheduleCustomTime('');
    setRescheduleNote('');
    setTab('open');
  };

  return (
    <div className="space-y-4">
      {/* Header & Role Gate Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <HandHeart className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-slate-900">
                Normal Mode — Volunteer Pickup &amp; Delivery Queue
              </h2>
              <p className="text-xs text-slate-500">
                Only Borrow &amp; Buy orders where the resident explicitly requested{' '}
                <strong>Need Volunteer</strong> appear here (Self-Pickup orders are excluded).
              </p>
            </div>
          </div>

          <div className="inline-flex bg-slate-100 border border-slate-200 rounded-xl p-1 text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setTab('open')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                tab === 'open' ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              Open Deliveries ({openDeliveries.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('my_deliveries')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                tab === 'my_deliveries' ? 'bg-emerald-600 text-white' : 'text-slate-600'
              }`}
            >
              My Active ({myActiveDeliveries.length})
            </button>
          </div>
        </div>

        {/* Normal Mode Role Enforcement Notice */}
        {!currentUser ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                In Normal Mode, sign in with a <strong>Volunteer</strong> or <strong>Admin</strong>{' '}
                account to accept neighborhood deliveries.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-bold text-xs cursor-pointer"
            >
              Sign In as Volunteer
            </button>
          </div>
        ) : !canActAsVolunteer ? (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              You are signed in as a <strong>Resident</strong>. Only registered{' '}
              <strong>Volunteers</strong> or <strong>Admins</strong> can accept Normal Mode
              deliveries (register with the Volunteer role to join dispatch).
            </span>
          </div>
        ) : null}
      </div>

      {/* Delivery Task Cards */}
      {displayedList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2 shadow-2xs">
          <Truck className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="font-bold text-sm text-slate-900">
            {tab === 'my_deliveries'
              ? 'Your Active Deliveries list is empty'
              : 'No volunteer delivery requests right now'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {tab === 'my_deliveries'
              ? 'Accept an open delivery to send an "On My Way" alert, or push an unavailable task to a later time.'
              : 'When a neighbor books or buys an item and selects "Need Volunteer", it will appear here immediately.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {displayedList.map((bk) => {
            const distKm =
              typeof bk.pickupLat === 'number' && typeof bk.pickupLng === 'number'
                ? haversineDistanceKm(userLocation.lat, userLocation.lng, bk.pickupLat, bk.pickupLng)
                : null;

            const mapsMultiStopUrl =
              typeof bk.pickupLat === 'number' &&
              typeof bk.pickupLng === 'number' &&
              typeof bk.deliveryLat === 'number' &&
              typeof bk.deliveryLng === 'number'
                ? buildGoogleMapsDirectionsUrl({
                    originLat: userLocation.lat,
                    originLng: userLocation.lng,
                    waypointLat: bk.pickupLat,
                    waypointLng: bk.pickupLng,
                    destLat: bk.deliveryLat,
                    destLng: bk.deliveryLng,
                  })
                : buildGoogleMapsPlaceUrl(bk.pickupAddress || bk.itemName);

            const latestMsgs = (bk.deliveryMessages || []).slice(-2);

            return (
              <div
                key={bk.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          bk.listingMode === 'sell'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {bk.listingMode === 'sell' ? 'Buy Delivery' : 'Borrow Delivery'}
                      </span>
                      {bk.deliveryScheduledFor && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Pushed to: {bk.deliveryScheduledFor}
                        </span>
                      )}
                      {bk.deliveryStatus === 'volunteer_assigned' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          🚚 On My Way
                        </span>
                      )}
                      {bk.deliveryStatus === 'picked_up_en_route' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                          📦 Picked Up · En Route
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-base text-slate-900">{bk.itemName}</h3>
                    <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                      <span>Window: {bk.pickupWindow}</span>
                      <span className="font-mono font-bold text-slate-700">
                        Handover Code: #{bk.handoverCode}
                      </span>
                    </div>
                  </div>
                  {distKm !== null && (
                    <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg shrink-0">
                      {formatDistance(distKm)}
                    </span>
                  )}
                </div>

                {/* Two-Stop Pickup & Delivery Addresses */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <Package className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Leg 1 · Pick Up From ({bk.itemOwnerName || 'Owner'})
                      </div>
                      <div className="font-semibold text-slate-800">
                        {bk.pickupAddress || 'Neighborhood Hub'}
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-slate-200 pt-2 flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Leg 2 · Deliver To ({bk.userName})
                      </div>
                      <div className="font-semibold text-slate-800">
                        {bk.deliveryAddress || 'Recipient Location'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Timeline Updates */}
                {latestMsgs.length > 0 && (
                  <div className="space-y-1">
                    {latestMsgs.map((m) => (
                      <div
                        key={m.id}
                        className="text-[11px] bg-amber-50/70 border border-amber-200/70 rounded-lg px-2.5 py-1.5 text-slate-800 flex items-start gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>{m.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a
                    href={mapsMultiStopUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                    Google Maps Route
                  </a>

                  {canActAsVolunteer && (
                    <div className="flex flex-wrap gap-1.5">
                      {bk.deliveryStatus === 'awaiting_volunteer' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              acceptBookingDelivery(bk.id);
                              setTab('my_deliveries');
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
                          >
                            Accept · On My Way
                          </button>
                          <button
                            type="button"
                            onClick={() => setRescheduleBookingId(bk.id)}
                            className="px-2.5 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                          >
                            Push Later
                          </button>
                        </>
                      )}

                      {bk.deliveryStatus === 'volunteer_assigned' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setRescheduleBookingId(bk.id)}
                            className="px-2.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 font-bold text-xs cursor-pointer"
                          >
                            Not Free · Push Later
                          </button>
                          <button
                            type="button"
                            onClick={() => markBookingDeliveryPickedUp(bk.id)}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                          >
                            Picked Up Item
                          </button>
                        </>
                      )}

                      {bk.deliveryStatus === 'picked_up_en_route' && (
                        <button
                          type="button"
                          onClick={() => markBookingDeliveryCompleted(bk.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Delivered
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Push-to-Later Time & Auto-Relist Modal */}
      {rescheduleBookingId && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-amber-500 text-slate-950 flex items-center justify-between">
              <div>
                <h2 className="font-black text-base">Not Available? Push to Later Time</h2>
                <p className="text-[11px] font-semibold">
                  Clears your Active Deliveries &amp; relists this delivery with the new time
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleBookingId(null)}
                className="p-1.5 rounded-lg hover:bg-black/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmPushLater} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Pick a Comfortable Time
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {['In 30 mins', 'In 1 hour', 'In 2 hours', 'This Evening (6 PM)'].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        setRescheduleSlot(slot);
                        setRescheduleCustomTime('');
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                        rescheduleSlot === slot && !rescheduleCustomTime
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Or pick exact clock time
                </label>
                <input
                  type="time"
                  value={rescheduleCustomTime}
                  onChange={(e) => setRescheduleCustomTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional note for neighbor / next volunteer
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={rescheduleNote}
                  onChange={(e) => setRescheduleNote(e.target.value)}
                  placeholder="e.g., Busy until 5 PM, relisting for open volunteers"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRescheduleBookingId(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
                >
                  Push Time &amp; Relist Delivery
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
