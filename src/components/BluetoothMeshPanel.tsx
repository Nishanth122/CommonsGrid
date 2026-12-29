import React, { useEffect, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  CloudUpload,
  Radio,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';
import {
  bluetoothMeshEngine,
  getLocalMeshDeviceId,
  isBluetoothMeshSupported,
  type DiscoveredMeshPeer,
} from '../services/bluetoothMesh';
import type { BluetoothMeshMessage, CrisisCategory, CrisisUrgency } from '../types';
import { useCommonsGrid } from '../context/CommonsGridContext';

export const BluetoothMeshPanel: React.FC = () => {
  const { userLocation, currentUser, networkQuality, showToast } = useCommonsGrid();
  const isNative = isBluetoothMeshSupported();

  const [peers, setPeers] = useState<DiscoveredMeshPeer[]>([]);
  const [messages, setMessages] = useState<BluetoothMeshMessage[]>([]);
  const [scanning, setScanning] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [kind, setKind] = useState<BluetoothMeshMessage['kind']>('chat');
  const [category, setCategory] = useState<CrisisCategory>('Power');
  const [urgency, setUrgency] = useState<CrisisUrgency>('high');
  const [bleStatus, setBleStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isNative) return;
    const unsubPeers = bluetoothMeshEngine.subscribePeers(setPeers);
    const unsubMsgs = bluetoothMeshEngine.subscribeMessages(setMessages);
    return () => {
      unsubPeers();
      unsubMsgs();
    };
  }, [isNative]);

  // Requirement 6: NEVER run Bluetooth Mesh on desktop/web browsers.
  // Show a subtle badge stating it is available in the CommonsGrid Mobile App.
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

  // Native Capacitor Mobile App BLE Mesh Chat & Store-and-Forward Relay Panel
  const handleScan = async () => {
    setScanning(true);
    setBleStatus('Scanning nearby CommonsGrid BLE peers...');
    const res = await bluetoothMeshEngine.startScanning();
    if (!res.ok) {
      setBleStatus(res.error || 'Enable Bluetooth & Location permissions in Permissions Manager');
      setScanning(false);
    } else {
      setTimeout(() => {
        setScanning(false);
        setBleStatus(null);
      }, 20000);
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
    if (!msgText.trim()) return;
    const res = await bluetoothMeshEngine.createAndQueueMessage({
      kind,
      senderName: currentUser?.displayName || `Peer ${getLocalMeshDeviceId()}`,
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

  return (
    <div className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-4 space-y-4 text-zinc-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bluetooth className="w-5 h-5 text-amber-400" />
          <div>
            <h3 className="font-bold text-sm text-amber-400">
              Bluetooth Mesh Chat &amp; Store-and-Forward Relay
            </h3>
            <p className="text-[11px] text-zinc-400">
              Device ID: <code>{getLocalMeshDeviceId()}</code> · Max 5 Hops · Auto-syncs to
              Firestore when signal returns
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Radio className="w-3.5 h-3.5" />
            {scanning ? 'Scanning BLE...' : 'Scan Peers'}
          </button>
          <button
            type="button"
            onClick={handleRelayNow}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 border border-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Relay Queue
          </button>
        </div>
      </div>

      {bleStatus && (
        <div className="text-xs bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-amber-300">
          {bleStatus}
        </div>
      )}

      {/* Nearby Discovered BLE Peers */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
        <div className="text-[11px] font-bold uppercase text-zinc-400 mb-2">
          Nearby Mesh Peers ({peers.length})
        </div>
        {peers.length === 0 ? (
          <div className="text-xs text-zinc-500">
            No nearby BLE peers detected yet. Tap &ldquo;Scan Peers&rdquo; — messages remain stored
            in IndexedDB and relay automatically upon peer contact.
          </div>
        ) : (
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
        )}
      </div>

      {/* Compose Packet */}
      <form onSubmit={handleSend} className="space-y-2.5">
        <div className="flex flex-wrap gap-2 text-xs">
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
              className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                kind === val
                  ? 'bg-amber-500 text-zinc-950 border-amber-500'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(kind === 'pin_have' || kind === 'pin_need') && (
          <div className="grid grid-cols-2 gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CrisisCategory)}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs"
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
                className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs"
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
            placeholder="Short emergency message (max 180 chars for BLE packet)..."
            className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Queue
          </button>
        </div>
      </form>

      {/* Store-and-Forward IndexedDB Mesh Queue */}
      <div className="space-y-2 max-h-64 overflow-y-auto">
        <div className="flex items-center justify-between text-[11px] font-bold text-zinc-400 uppercase">
          <span>Mesh Store-and-Forward Queue ({messages.length})</span>
          <span className="flex items-center gap-1 text-emerald-400">
            <CloudUpload className="w-3.5 h-3.5" />
            {networkQuality === 'online' ? 'Auto-Sync Online' : 'Offline — Local IndexedDB'}
          </span>
        </div>

        {messages.map((m) => (
          <div
            key={m.msgId}
            className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-amber-300 flex items-center gap-1.5">
                <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200">
                  {m.kind.replace('_', ' ')}
                </span>
                <span>{m.senderName}</span>
              </div>
              <div className="flex items-center gap-2 text-[10px]">
                <span className="text-zinc-400">
                  Hop {m.hopCount}/{m.maxHops}
                </span>
                {m.syncedToCloud ? (
                  <span className="text-emerald-400 flex items-center gap-0.5 font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> Synced
                  </span>
                ) : (
                  <span className="text-amber-400 font-semibold">Queued</span>
                )}
              </div>
            </div>
            <p className="text-zinc-200">{m.body}</p>
            <div className="text-[10px] text-zinc-500">
              ID: {m.msgId} · {new Date(m.createdAt).toLocaleTimeString()}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
