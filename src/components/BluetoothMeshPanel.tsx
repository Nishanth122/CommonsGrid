import React, { useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Clock,
  CloudUpload,
  HandHeart,
  MapPin,
  Package,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Truck,
} from 'lucide-react';
import {
  bluetoothMeshEngine,
  getLocalMeshDeviceId,
  isBluetoothMeshSupported,
  type DiscoveredMeshPeer,
  type MeshRadioStatus,
} from '../services/bluetoothMesh';
import type { BluetoothMeshMessage, CrisisCategory, CrisisUrgency } from '../types';
import { useCommonsGrid } from '../context/CommonsGridContext';

type ClaimActionType =
  | 'accept_on_way'
  | 'picked_up_supply'
  | 'delivered'
  | 'push_later'
  | 'need_backup';

const CLAIM_ACTIONS: Array<{
  id: ClaimActionType;
  label: string;
  shortTag: string;
  colorCls: string;
}> = [
  {
    id: 'accept_on_way',
    label: 'Accept · On My Way',
    shortTag: 'ON MY WAY',
    colorCls: 'bg-amber-500 text-zinc-950 border-amber-400',
  },
  {
    id: 'picked_up_supply',
    label: 'Picked Up Supply',
    shortTag: 'EN ROUTE',
    colorCls: 'bg-sky-500 text-zinc-950 border-sky-400',
  },
  {
    id: 'delivered',
    label: 'Delivered / Done',
    shortTag: 'DELIVERED',
    colorCls: 'bg-emerald-500 text-zinc-950 border-emerald-400',
  },
  {
    id: 'push_later',
    label: 'Not Free · Push Later',
    shortTag: 'PUSHED LATER',
    colorCls: 'bg-zinc-700 text-amber-300 border-amber-500/50',
  },
  {
    id: 'need_backup',
    label: 'Need Backup Vol.',
    shortTag: 'BACKUP NEEDED',
    colorCls: 'bg-red-600 text-white border-red-500',
  },
];

const QUICK_SOS_CHIPS = [
  'Road flooded ahead — use alternate lane',
  'Drinking water available at community hall',
  'Power restored on main road',
  'Medical assistance needed urgently',
];

interface BluetoothMeshPanelProps {
  onRouteReset?: () => void;
}

export const BluetoothMeshPanel: React.FC<BluetoothMeshPanelProps> = ({ onRouteReset }) => {
  const {
    userLocation,
    currentUser,
    networkQuality,
    effectiveCrisisPins,
    claimCrisisPin,
    fulfillCrisisPin,
    rescheduleAndRelistCrisisPin,
    addCrisisPin,
    showToast,
  } = useCommonsGrid();
  const isNative = isBluetoothMeshSupported();

  const [peers, setPeers] = useState<DiscoveredMeshPeer[]>([]);
  const [messages, setMessages] = useState<BluetoothMeshMessage[]>([]);
  const [radioStatus, setRadioStatus] = useState<MeshRadioStatus>({
    gattServer: false,
    advertising: false,
    scanning: false,
  });
  const [scanning, setScanning] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [kind, setKind] = useState<BluetoothMeshMessage['kind']>('chat');
  const [category, setCategory] = useState<CrisisCategory>('Power');
  const [urgency, setUrgency] = useState<CrisisUrgency>('high');
  const [bleStatus, setBleStatus] = useState<string | null>(null);

  // Interactive Claim Update Menu state
  const activeNeeds = useMemo(
    () => effectiveCrisisPins.filter((p) => p.type === 'need' && p.status !== 'fulfilled'),
    [effectiveCrisisPins]
  );
  const [selectedPinId, setSelectedPinId] = useState<string>('');
  const [claimAction, setClaimAction] = useState<ClaimActionType>('accept_on_way');
  const [etaOption, setEtaOption] = useState('15 mins');
  const [pushTimeOption, setPushTimeOption] = useState('In 1 hour');

  useEffect(() => {
    if (!selectedPinId && activeNeeds.length > 0) {
      setSelectedPinId(activeNeeds[0].id);
    }
  }, [activeNeeds, selectedPinId]);

  useEffect(() => {
    if (!isNative) return;
    const unsubPeers = bluetoothMeshEngine.subscribePeers(setPeers);
    const unsubMsgs = bluetoothMeshEngine.subscribeMessages(setMessages);
    const unsubStatus = bluetoothMeshEngine.subscribeRadioStatus(setRadioStatus);
    return () => {
      unsubPeers();
      unsubMsgs();
      unsubStatus();
    };
  }, [isNative]);

  // Requirement 6: NEVER run Bluetooth Mesh on desktop/web browsers.
  if (!isNative) {
    return (
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-amber-400 shrink-0">
            <Smartphone className="w-4 h-4" />
          </span>
          <div>
            <span className="font-semibold text-zinc-100">
              Offline Bluetooth Mesh available in the CommonsGrid Mobile App
            </span>
            <span className="text-zinc-400 hidden sm:inline">
              {' '}
              — Standalone Android APK enables zero-internet BLE peer-to-peer relays &amp; auto-sync.
            </span>
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-[10px] font-bold text-amber-300 uppercase">
          Android APK Only
        </span>
      </div>
    );
  }

  const senderLabel = currentUser?.displayName || `Volunteer ${getLocalMeshDeviceId()}`;
  const unsyncedCount = messages.filter((m) => !m.syncedToCloud).length;

  const handleScan = async () => {
    setScanning(true);
    setBleStatus('Starting BLE Mesh Advertiser + GATT Server & scanning nearby phones...');
    const res = await bluetoothMeshEngine.startScanning();
    if (!res.ok) {
      setBleStatus(res.error || 'Enable Bluetooth & Nearby Devices permissions in Permissions Manager');
      setScanning(false);
    } else {
      setBleStatus(
        res.advertising
          ? 'Mesh Radio LIVE: Advertising this phone & scanning for nearby CommonsGrid phones!'
          : 'Mesh Scanning active (open Mesh tab on second phone to connect)'
      );
    }
  };

  const handleRelayNow = async () => {
    const count = await bluetoothMeshEngine.relayQueueToConnectedPeers();
    showToast(
      count > 0
        ? `Relayed ${count} BLE mesh packet(s) to nearby peers`
        : 'Packets safely stored in IndexedDB queue — will relay as soon as a peer is in range'
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();

    // Structured Volunteer Claim Update Menu flow
    if (kind === 'volunteer_claim') {
      const targetPin = activeNeeds.find((p) => p.id === selectedPinId);
      const taskName = targetPin ? targetPin.title.slice(0, 50) : 'Emergency Task';
      const noteSuffix = msgText.trim() ? ` | ${msgText.trim().slice(0, 55)}` : '';

      let structuredBody = '';
      if (claimAction === 'accept_on_way') {
        structuredBody = `[ON MY WAY · ETA ${etaOption}] Accepted "${taskName}"${noteSuffix}`;
        if (targetPin) claimCrisisPin(targetPin.id, senderLabel);
      } else if (claimAction === 'picked_up_supply') {
        structuredBody = `[EN ROUTE · SUPPLY PICKED UP] Heading to "${taskName}" (${etaOption})${noteSuffix}`;
      } else if (claimAction === 'delivered') {
        structuredBody = `[DELIVERED] Completed "${taskName}" — no further volunteers needed${noteSuffix}`;
        if (targetPin) fulfillCrisisPin(targetPin.id);
        onRouteReset?.();
      } else if (claimAction === 'push_later') {
        structuredBody = `[PUSHED LATER: ${pushTimeOption}] Relisted "${taskName}" for open volunteers${noteSuffix}`;
        if (targetPin) rescheduleAndRelistCrisisPin(targetPin.id, pushTimeOption, msgText.trim());
        onRouteReset?.();
      } else {
        structuredBody = `[BACKUP NEEDED] Need extra volunteer for "${taskName}"${noteSuffix}`;
      }

      const res = await bluetoothMeshEngine.createAndQueueMessage({
        kind: 'volunteer_claim',
        senderName: senderLabel,
        body: structuredBody,
        targetPinId: targetPin?.id,
        lat: targetPin?.lat ?? userLocation.lat,
        lng: targetPin?.lng ?? userLocation.lng,
      });
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      setMsgText('');
      showToast('Claim Update queued to Bluetooth Mesh & updated local Dispatch');
      return;
    }

    if (!msgText.trim()) return;
    const res = await bluetoothMeshEngine.createAndQueueMessage({
      kind,
      senderName: senderLabel,
      body: msgText.trim(),
      category: kind === 'pin_have' || kind === 'pin_need' ? category : undefined,
      urgency: kind === 'pin_need' ? urgency : undefined,
      lat: userLocation.lat,
      lng: userLocation.lng,
    });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    setMsgText('');
    showToast('Queued into Bluetooth Mesh store-and-forward log');
  };

  // 1-Tap Accept directly on any incoming "I NEED Relay" mesh card
  const handleQuickAcceptMeshNeed = async (m: BluetoothMeshMessage) => {
    const res = await bluetoothMeshEngine.createAndQueueMessage({
      kind: 'volunteer_claim',
      senderName: senderLabel,
      body: `[ON MY WAY · ETA 15 mins] Accepted mesh need from ${m.senderName}: "${m.body.slice(0, 48)}"`,
      targetPinId: m.msgId,
      lat: m.lat ?? userLocation.lat,
      lng: m.lng ?? userLocation.lng,
    });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    showToast(`Sent "ON MY WAY" Claim Update over Bluetooth Mesh for ${m.senderName}!`);
  };

  // Promote an incoming mesh need/supply onto the local Crisis Grid map
  const handleImportMeshPinToMap = async (m: BluetoothMeshMessage) => {
    try {
      await addCrisisPin({
        type: m.kind === 'pin_have' ? 'have' : 'need',
        category: m.category || 'Tools',
        title: m.body.slice(0, 95),
        description: `Imported from Bluetooth Mesh (${m.hopCount} hops)`,
        urgency: m.urgency || 'high',
        lat: m.lat ?? userLocation.lat,
        lng: m.lng ?? userLocation.lng,
        authorName: m.senderName,
        source: 'bluetooth_mesh',
      });
    } catch {
      // Cooldown toast handled by context
    }
  };

  return (
    <div className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-4 space-y-4 text-zinc-100">
      {/* Header + Scan/Relay Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bluetooth className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <h3 className="font-bold text-sm text-amber-400">
              Bluetooth Mesh Chat &amp; Claim Relay
            </h3>
            <p className="text-[11px] text-zinc-400">
              ID: <code>{getLocalMeshDeviceId()}</code> · Max 5 Hops · Zero-Internet Relay
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleScan}
            className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Radio className={`w-3.5 h-3.5 ${scanning ? 'animate-pulse' : ''}`} />
            {scanning ? 'Mesh Live · Rescan' : 'Start Mesh & Scan'}
          </button>
          <button
            type="button"
            onClick={handleRelayNow}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Relay
          </button>
        </div>
      </div>

      {/* Mesh Status Summary Strip */}
      <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-2">
          <div className="text-amber-400 font-black text-sm">{peers.length}</div>
          <div className="text-zinc-400">BLE Peers</div>
        </div>
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-2">
          <div className="text-white font-black text-sm">{messages.length}</div>
          <div className="text-zinc-400">Mesh Packets</div>
        </div>
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl py-2 px-2">
          <div className="text-emerald-400 font-black text-sm">{unsyncedCount}</div>
          <div className="text-zinc-400">Pending Sync</div>
        </div>
      </div>

      {/* Live Native BLE Radio Diagnostics */}
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
        <span
          className={`px-2 py-0.5 rounded-full border ${
            radioStatus.gattServer
              ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
              : 'bg-zinc-950 text-zinc-500 border-zinc-800'
          }`}
        >
          GATT Server: {radioStatus.gattServer ? 'ON' : 'OFF'}
        </span>
        <span
          className={`px-2 py-0.5 rounded-full border ${
            radioStatus.advertising
              ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
              : 'bg-zinc-950 text-zinc-500 border-zinc-800'
          }`}
        >
          Advertising: {radioStatus.advertising ? 'ON' : 'OFF'}
        </span>
        <span
          className={`px-2 py-0.5 rounded-full border ${
            radioStatus.scanning
              ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
              : 'bg-zinc-950 text-zinc-500 border-zinc-800'
          }`}
        >
          Scanning: {radioStatus.scanning ? 'ON' : 'OFF'}
        </span>
        {radioStatus.errorCode !== undefined && (
          <span className="px-2 py-0.5 rounded-full bg-red-950 text-red-300 border border-red-700">
            BLE Err #{radioStatus.errorCode}
          </span>
        )}
      </div>

      {bleStatus && (
        <div className="text-xs bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-amber-300">
          {bleStatus}
        </div>
      )}

      {/* Nearby Discovered BLE Peers */}
      {peers.length > 0 && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-zinc-400 mb-2">
            Nearby Mesh Peers ({peers.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {peers.map((p) => (
              <div
                key={p.deviceId}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-emerald-500/40 text-xs flex items-center gap-2"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="font-semibold">{p.name}</span>
                <span className="text-[10px] text-zinc-400">{p.rssi} dBm</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Packet Type Tabs */}
      <form onSubmit={handleSend} className="space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
          {(
            [
              ['chat', 'Short Chat'],
              ['pin_need', 'I NEED Relay'],
              ['pin_have', 'I HAVE Relay'],
              ['volunteer_claim', 'Claim Update'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setKind(val)}
              className={`px-2.5 py-2 rounded-xl font-bold border cursor-pointer text-center ${
                kind === val
                  ? 'bg-amber-500 text-zinc-950 border-amber-500'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* INTERACTIVE CLAIM UPDATE ACTION MENU */}
        {kind === 'volunteer_claim' ? (
          <div className="bg-zinc-950 border border-amber-500/30 rounded-xl p-3 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <HandHeart className="w-4 h-4 shrink-0" />
              <span>Volunteer Claim &amp; Status Action Menu</span>
            </div>

            {/* 1. Select Task */}
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                1. Choose Emergency Task
              </label>
              <select
                value={selectedPinId}
                onChange={(e) => setSelectedPinId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              >
                {activeNeeds.length === 0 ? (
                  <option value="">General Neighborhood Dispatch</option>
                ) : (
                  activeNeeds.map((pin) => (
                    <option key={pin.id} value={pin.id}>
                      [{pin.urgency.toUpperCase()}] {pin.title}
                      {pin.address ? ` — ${pin.address}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* 2. Choose Claim Status Action */}
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1.5">
                2. Tap Action to Broadcast over Bluetooth
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {CLAIM_ACTIONS.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => setClaimAction(act.id)}
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold text-left cursor-pointer ${
                      claimAction === act.id
                        ? act.colorCls
                        : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                    }`}
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Contextual ETA or Push-Later Time Picker */}
            {(claimAction === 'accept_on_way' || claimAction === 'picked_up_supply') && (
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                  3. Estimated Arrival (ETA)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {['5 mins', '15 mins', '30 mins', '45 mins'].map((eta) => (
                    <button
                      key={eta}
                      type="button"
                      onClick={() => setEtaOption(eta)}
                      className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        etaOption === eta
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                      }`}
                    >
                      {eta}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {claimAction === 'push_later' && (
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                  3. Push to Later Comfortable Time (Relists in Open Tasks)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {['In 30 mins', 'In 1 hour', 'In 2 hours'].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setPushTimeOption(slot)}
                      className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        pushTimeOption === slot
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Optional Extra Note + Broadcast Button */}
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={60}
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Optional note (e.g., carrying 20L water can)..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Broadcast
              </button>
            </div>
          </div>
        ) : (
          /* Short Chat / I NEED Relay / I HAVE Relay Composer */
          <div className="space-y-2.5">
            {kind === 'chat' && (
              <div className="flex flex-wrap gap-1.5">
                {QUICK_SOS_CHIPS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMsgText(preset)}
                    className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-700 text-[10px] font-semibold text-zinc-300 hover:border-amber-500 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}

            {(kind === 'pin_have' || kind === 'pin_need') && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CrisisCategory)}
                  className="px-2.5 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs"
                >
                  <option>Power</option>
                  <option>Water</option>
                  <option>Medical</option>
                  <option>Shelter</option>
                  <option>Tools</option>
                </select>
                {kind === 'pin_need' && (
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as CrisisUrgency)}
                    className="px-2.5 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs"
                  >
                    <option value="critical">Critical Urgency</option>
                    <option value="high">High Urgency</option>
                    <option value="standard">Standard</option>
                  </select>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={180}
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder={
                  kind === 'pin_need'
                    ? 'Need + Address (max 180 chars for BLE)...'
                    : kind === 'pin_have'
                    ? 'Supply + Address (max 180 chars for BLE)...'
                    : 'Short emergency message (max 180 chars)...'
                }
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Queue
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Store-and-Forward IndexedDB Mesh Queue with 1-Tap Accept & Add-to-Map Actions */}
      <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-zinc-400 uppercase">
          <span>Mesh Feed ({messages.length})</span>
          <span className="flex items-center gap-1 text-emerald-400">
            <CloudUpload className="w-3.5 h-3.5" />
            {networkQuality === 'online' ? 'Auto-Sync Online' : 'Offline · Local Queue'}
          </span>
        </div>

        {messages.length === 0 && (
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 text-center text-xs text-zinc-500">
            No mesh packets yet. Send a Chat, Relay, or Volunteer Claim Update above — packets stay
            stored offline and hop via nearby phones.
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.msgId}
            className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-amber-300 flex flex-wrap items-center gap-1.5">
                <span
                  className={`uppercase text-[10px] px-1.5 py-0.5 rounded font-black inline-flex items-center gap-1 ${
                    m.kind === 'volunteer_claim'
                      ? 'bg-amber-500 text-zinc-950'
                      : m.kind === 'pin_need'
                      ? 'bg-red-600 text-white'
                      : m.kind === 'pin_have'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-zinc-800 text-zinc-200'
                  }`}
                >
                  {m.kind === 'volunteer_claim' && <Truck className="w-3 h-3" />}
                  {m.kind === 'pin_need' && <ShieldAlert className="w-3 h-3" />}
                  {m.kind === 'pin_have' && <Package className="w-3 h-3" />}
                  {m.kind.replace('_', ' ')}
                </span>
                <span>{m.senderName}</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] shrink-0">
                <span className="text-zinc-400">
                  Hop {m.hopCount}/{m.maxHops}
                </span>
                {m.syncedToCloud ? (
                  <span className="text-emerald-400 flex items-center gap-0.5 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Synced
                  </span>
                ) : (
                  <span className="text-amber-400 flex items-center gap-0.5 font-semibold">
                    <Clock className="w-3 h-3" /> Queued
                  </span>
                )}
              </div>
            </div>

            <p className="text-zinc-200 leading-relaxed">{m.body}</p>

            {/* 1-Tap Quick Actions on Incoming Mesh Pins */}
            {(m.kind === 'pin_need' || m.kind === 'pin_have') && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {m.kind === 'pin_need' && (
                  <button
                    type="button"
                    onClick={() => handleQuickAcceptMeshNeed(m)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 text-zinc-950 font-black text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <HandHeart className="w-3 h-3" />
                    Accept · Send On My Way
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleImportMeshPinToMap(m)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3 text-amber-400" />
                  Add to Map
                </button>
              </div>
            )}

            <div className="text-[10px] text-zinc-500">
              {new Date(m.createdAt).toLocaleTimeString()} · {m.msgId}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
