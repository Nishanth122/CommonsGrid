package org.commonsgrid.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattServer;
import android.bluetooth.BluetoothGattServerCallback;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.util.Log;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Native Android BLE Mesh Plugin for CommonsGrid.
 * Runs BOTH BLE Peripheral (Advertiser + GATT Server with Long-Write reassembly)
 * AND BLE Central (Scanner + GATT Client with 512-byte MTU negotiation) simultaneously
 * so two Android phones can discover each other and exchange JSON packets with zero internet.
 */
@CapacitorPlugin(
    name = "BleMesh",
    permissions = {
        @Permission(alias = "bleScan", strings = { Manifest.permission.BLUETOOTH_SCAN }),
        @Permission(alias = "bleConnect", strings = { Manifest.permission.BLUETOOTH_CONNECT }),
        @Permission(alias = "bleAdvertise", strings = { Manifest.permission.BLUETOOTH_ADVERTISE }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
    }
)
public class BleMeshPlugin extends Plugin {
    private static final String TAG = "CommonsGridBleMesh";
    private static final UUID SERVICE_UUID = UUID.fromString("0000c901-0000-1000-8000-00805f9b34fb");
    private static final UUID CHAR_UUID = UUID.fromString("0000c902-0000-1000-8000-00805f9b34fb");

    private BluetoothManager bluetoothManager;
    private BluetoothAdapter bluetoothAdapter;
    private BluetoothGattServer gattServer;
    private BluetoothLeAdvertiser advertiser;
    private BluetoothLeScanner scanner;

    private boolean isAdvertising = false;
    private boolean isScanning = false;
    private boolean triedCompactAdvertiseFallback = false;
    private volatile byte[] latestOutboundBytes = new byte[0];
    private final Map<String, ByteArrayOutputStream> preparedWriteBuffers = new ConcurrentHashMap<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private void ensureBluetoothHandles() {
        if (bluetoothManager == null) {
            bluetoothManager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        }
        if (bluetoothManager != null) {
            bluetoothAdapter = bluetoothManager.getAdapter();
        }
    }

    private boolean hasRequiredBlePermissions() {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                && ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                && ContextCompat.checkSelfPermission(ctx, Manifest.permission.BLUETOOTH_ADVERTISE) == PackageManager.PERMISSION_GRANTED;
        }
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void requestMeshPermissions(PluginCall call) {
        if (hasRequiredBlePermissions()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            requestPermissionForAliases(
                new String[] { "bleScan", "bleConnect", "bleAdvertise", "location" },
                call,
                "meshPermissionsCallback"
            );
        } else {
            requestPermissionForAlias("location", call, "meshPermissionsCallback");
        }
    }

    @PermissionCallback
    private void meshPermissionsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        boolean granted = hasRequiredBlePermissions();
        if (!granted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            granted = getPermissionState("bleScan") == PermissionState.GRANTED
                && getPermissionState("bleConnect") == PermissionState.GRANTED
                && getPermissionState("bleAdvertise") == PermissionState.GRANTED;
        }
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void getMeshStatus(PluginCall call) {
        ensureBluetoothHandles();
        JSObject ret = new JSObject();
        ret.put("supported", bluetoothAdapter != null);
        ret.put("enabled", bluetoothAdapter != null && bluetoothAdapter.isEnabled());
        ret.put("permissionsGranted", hasRequiredBlePermissions());
        ret.put("gattServer", gattServer != null);
        ret.put("advertising", isAdvertising);
        ret.put("scanning", isScanning);
        call.resolve(ret);
    }

    @PluginMethod
    public void setLatestPacket(PluginCall call) {
        String payload = call.getString("payload", "");
        latestOutboundBytes = payload != null ? payload.getBytes(StandardCharsets.UTF_8) : new byte[0];
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void startMeshNode(PluginCall call) {
        ensureBluetoothHandles();
        if (bluetoothAdapter == null) {
            call.reject("Bluetooth hardware not available on this device.");
            return;
        }
        if (!bluetoothAdapter.isEnabled()) {
            call.reject("Bluetooth is turned OFF. Please turn on Bluetooth and try again.");
            return;
        }
        if (!hasRequiredBlePermissions()) {
            call.reject("Nearby Devices / Bluetooth permissions are required. Please grant them first.");
            return;
        }

        // Cleanly restart scanning so tapping Rescan always refreshes BluetoothLeScanner
        stopScanningInternal();

        boolean gattOk = startGattServerInternal();
        boolean advOk = startAdvertisingInternal(true);
        boolean scanOk = startScanningInternal();

        JSObject ret = new JSObject();
        ret.put("ok", gattOk || scanOk);
        ret.put("gattServer", gattOk);
        ret.put("advertising", advOk);
        ret.put("scanning", scanOk);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void stopMeshNode(PluginCall call) {
        stopScanningInternal();
        stopAdvertisingInternal();
        stopGattServerInternal();
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    private boolean startGattServerInternal() {
        try {
            if (gattServer != null) return true;
            gattServer = bluetoothManager.openGattServer(getContext(), gattServerCallback);
            if (gattServer == null) {
                Log.w(TAG, "Failed to open BluetoothGattServer");
                return false;
            }
            BluetoothGattService service = new BluetoothGattService(
                SERVICE_UUID,
                BluetoothGattService.SERVICE_TYPE_PRIMARY
            );
            BluetoothGattCharacteristic meshChar = new BluetoothGattCharacteristic(
                CHAR_UUID,
                BluetoothGattCharacteristic.PROPERTY_READ
                    | BluetoothGattCharacteristic.PROPERTY_WRITE
                    | BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE,
                BluetoothGattCharacteristic.PERMISSION_READ
                    | BluetoothGattCharacteristic.PERMISSION_WRITE
            );
            service.addCharacteristic(meshChar);
            gattServer.addService(service);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "startGattServerInternal error", e);
            return false;
        }
    }

    @SuppressLint("MissingPermission")
    private void stopGattServerInternal() {
        preparedWriteBuffers.clear();
        if (gattServer != null) {
            try {
                gattServer.close();
            } catch (Exception ignored) {
            }
            gattServer = null;
        }
    }

    @SuppressLint("MissingPermission")
    private boolean startAdvertisingInternal(boolean includeScanResponseName) {
        try {
            if (isAdvertising) return true;
            advertiser = bluetoothAdapter.getBluetoothLeAdvertiser();
            if (advertiser == null) {
                Log.w(TAG, "Device does not support BLE Peripheral Advertising");
                return false;
            }

            AdvertiseSettings settings = new AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
                .setConnectable(true)
                .setTimeout(0)
                .build();

            // Main advertisement carries ONLY the 128-bit Service UUID (18 bytes — always < 31-byte BLE cap)
            AdvertiseData advData = new AdvertiseData.Builder()
                .setIncludeDeviceName(false)
                .setIncludeTxPowerLevel(false)
                .addServiceUuid(new ParcelUuid(SERVICE_UUID))
                .build();

            if (includeScanResponseName) {
                triedCompactAdvertiseFallback = false;
                AdvertiseData scanResponse = new AdvertiseData.Builder()
                    .setIncludeDeviceName(true)
                    .build();
                advertiser.startAdvertising(settings, advData, scanResponse, advertiseCallback);
            } else {
                triedCompactAdvertiseFallback = true;
                advertiser.startAdvertising(settings, advData, advertiseCallback);
            }
            return true;
        } catch (Exception e) {
            Log.e(TAG, "startAdvertisingInternal error", e);
            isAdvertising = false;
            return false;
        }
    }

    @SuppressLint("MissingPermission")
    private void stopAdvertisingInternal() {
        if (advertiser != null && isAdvertising) {
            try {
                advertiser.stopAdvertising(advertiseCallback);
            } catch (Exception ignored) {
            }
        }
        isAdvertising = false;
    }

    @SuppressLint("MissingPermission")
    private boolean startScanningInternal() {
        try {
            scanner = bluetoothAdapter.getBluetoothLeScanner();
            if (scanner == null) return false;

            ScanFilter filter = new ScanFilter.Builder()
                .setServiceUuid(new ParcelUuid(SERVICE_UUID))
                .build();
            List<ScanFilter> filters = Collections.singletonList(filter);

            ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();

            scanner.startScan(filters, settings, scanCallback);
            isScanning = true;
            return true;
        } catch (Exception e) {
            Log.e(TAG, "startScanningInternal error", e);
            isScanning = false;
            return false;
        }
    }

    @SuppressLint("MissingPermission")
    private void stopScanningInternal() {
        if (scanner != null && isScanning) {
            try {
                scanner.stopScan(scanCallback);
            } catch (Exception ignored) {
            }
        }
        isScanning = false;
    }

    private final AdvertiseCallback advertiseCallback = new AdvertiseCallback() {
        @Override
        public void onStartSuccess(AdvertiseSettings settingsInEffect) {
            isAdvertising = true;
            JSObject ev = new JSObject();
            ev.put("advertising", true);
            ev.put("scanning", isScanning);
            ev.put("gattServer", gattServer != null);
            notifyListeners("meshStatusChanged", ev);
        }

        @Override
        public void onStartFailure(int errorCode) {
            isAdvertising = false;
            Log.w(TAG, "BLE Advertising failed with code: " + errorCode);
            // If phone has a long Bluetooth name causing DATA_TOO_LARGE (code 1), retry without scan response name!
            if (errorCode == AdvertiseCallback.ADVERTISE_FAILED_DATA_TOO_LARGE && !triedCompactAdvertiseFallback) {
                mainHandler.post(() -> startAdvertisingInternal(false));
                return;
            }
            JSObject ev = new JSObject();
            ev.put("advertising", false);
            ev.put("scanning", isScanning);
            ev.put("gattServer", gattServer != null);
            ev.put("errorCode", errorCode);
            notifyListeners("meshStatusChanged", ev);
        }
    };

    private final ScanCallback scanCallback = new ScanCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            if (result == null || result.getDevice() == null) return;
            BluetoothDevice dev = result.getDevice();
            String name = null;
            if (result.getScanRecord() != null) {
                name = result.getScanRecord().getDeviceName();
            }
            if (name == null || name.isEmpty()) {
                try {
                    name = dev.getName();
                } catch (Exception ignored) {
                }
            }
            if (name == null || name.isEmpty()) {
                String addr = dev.getAddress();
                String tail = addr != null && addr.length() >= 5 ? addr.substring(addr.length() - 5) : "Peer";
                name = "CommonsGrid " + tail;
            }

            JSObject ev = new JSObject();
            ev.put("deviceId", dev.getAddress());
            ev.put("name", name);
            ev.put("rssi", result.getRssi());
            notifyListeners("peerDiscovered", ev);
        }

        @Override
        public void onScanFailed(int errorCode) {
            isScanning = false;
            Log.w(TAG, "BLE Scan failed with code: " + errorCode);
            JSObject ev = new JSObject();
            ev.put("advertising", isAdvertising);
            ev.put("scanning", false);
            ev.put("gattServer", gattServer != null);
            ev.put("scanErrorCode", errorCode);
            notifyListeners("meshStatusChanged", ev);
        }
    };

    private void emitReceivedPacket(BluetoothDevice device, byte[] bytes) {
        if (bytes == null || bytes.length == 0) return;
        String payload = new String(bytes, StandardCharsets.UTF_8);
        JSObject ev = new JSObject();
        ev.put("payload", payload);
        ev.put("deviceId", device != null ? device.getAddress() : "unknown");
        notifyListeners("packetReceived", ev);
    }

    private final BluetoothGattServerCallback gattServerCallback = new BluetoothGattServerCallback() {
        @SuppressLint("MissingPermission")
        @Override
        public void onCharacteristicWriteRequest(
            BluetoothDevice device,
            int requestId,
            BluetoothGattCharacteristic characteristic,
            boolean preparedWrite,
            boolean responseNeeded,
            int offset,
            byte[] value
        ) {
            if (CHAR_UUID.equals(characteristic.getUuid()) && value != null && value.length > 0) {
                String devKey = device != null ? device.getAddress() : "unknown";
                if (preparedWrite) {
                    // Long BLE write split across multiple MTU chunks — buffer until onExecuteWrite
                    ByteArrayOutputStream buf = preparedWriteBuffers.get(devKey);
                    if (buf == null || offset == 0) {
                        buf = new ByteArrayOutputStream();
                        preparedWriteBuffers.put(devKey, buf);
                    }
                    if (buf.size() + value.length <= 2048) {
                        buf.write(value, 0, value.length);
                    }
                } else {
                    emitReceivedPacket(device, value);
                }
            }
            if (responseNeeded && gattServer != null) {
                try {
                    gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, value);
                } catch (Exception ignored) {
                }
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onExecuteWrite(BluetoothDevice device, int requestId, boolean execute) {
            String devKey = device != null ? device.getAddress() : "unknown";
            ByteArrayOutputStream buf = preparedWriteBuffers.remove(devKey);
            if (execute && buf != null && buf.size() > 0) {
                emitReceivedPacket(device, buf.toByteArray());
            }
            if (gattServer != null) {
                try {
                    gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, 0, null);
                } catch (Exception ignored) {
                }
            }
        }

        @SuppressLint("MissingPermission")
        @Override
        public void onCharacteristicReadRequest(
            BluetoothDevice device,
            int requestId,
            int offset,
            BluetoothGattCharacteristic characteristic
        ) {
            if (gattServer == null) return;
            byte[] data = latestOutboundBytes != null ? latestOutboundBytes : new byte[0];
            byte[] slice = offset >= data.length
                ? new byte[0]
                : java.util.Arrays.copyOfRange(data, offset, data.length);
            try {
                gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, slice);
            } catch (Exception ignored) {
            }
        }
    };

    /**
     * Connects to a discovered peer's GATT Server, negotiates 512-byte MTU so full JSON packets
     * fit in one BLE write (or clean prepared long write if smaller), writes the packet,
     * reads any waiting packet back, and disconnects cleanly.
     */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void sendPacketToPeer(PluginCall call) {
        ensureBluetoothHandles();
        String deviceId = call.getString("deviceId");
        String payload = call.getString("payload");
        if (deviceId == null || payload == null || bluetoothAdapter == null || !bluetoothAdapter.isEnabled()) {
            call.reject("Invalid BLE send arguments or Bluetooth disabled");
            return;
        }
        if (!hasRequiredBlePermissions()) {
            call.reject("Missing Bluetooth permissions");
            return;
        }

        BluetoothDevice device;
        try {
            device = bluetoothAdapter.getRemoteDevice(deviceId);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid BLE peer address");
            return;
        }

        final byte[] payloadBytes = payload.getBytes(StandardCharsets.UTF_8);
        final AtomicBoolean finished = new AtomicBoolean(false);
        final BluetoothGatt[] gattRef = new BluetoothGatt[1];

        Runnable timeoutTask = () -> {
            if (finished.compareAndSet(false, true)) {
                if (gattRef[0] != null) {
                    try {
                        gattRef[0].disconnect();
                        gattRef[0].close();
                    } catch (Exception ignored) {
                    }
                }
                call.reject("BLE peer connection timed out");
            }
        };
        mainHandler.postDelayed(timeoutTask, 12000);

        BluetoothGattCallback clientCallback = new BluetoothGattCallback() {
            @Override
            public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    if (!gatt.requestMtu(512)) {
                        gatt.discoverServices();
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    try {
                        gatt.close();
                    } catch (Exception ignored) {
                    }
                    if (finished.compareAndSet(false, true)) {
                        mainHandler.removeCallbacks(timeoutTask);
                        call.reject("Disconnected from BLE peer before write finished");
                    }
                }
            }

            @Override
            public void onMtuChanged(BluetoothGatt gatt, int mtu, int status) {
                gatt.discoverServices();
            }

            @Override
            public void onServicesDiscovered(BluetoothGatt gatt, int status) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    failAndClose(gatt, "Service discovery failed");
                    return;
                }
                BluetoothGattService svc = gatt.getService(SERVICE_UUID);
                if (svc == null) {
                    failAndClose(gatt, "Peer does not expose CommonsGrid Mesh service");
                    return;
                }
                BluetoothGattCharacteristic ch = svc.getCharacteristic(CHAR_UUID);
                if (ch == null) {
                    failAndClose(gatt, "Mesh characteristic missing");
                    return;
                }

                boolean initiated;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    int code = gatt.writeCharacteristic(
                        ch,
                        payloadBytes,
                        BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                    );
                    initiated = code == android.bluetooth.BluetoothStatusCodes.SUCCESS;
                } else {
                    ch.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                    ch.setValue(payloadBytes);
                    initiated = gatt.writeCharacteristic(ch);
                }

                if (!initiated) {
                    failAndClose(gatt, "Failed to initiate BLE characteristic write");
                }
            }

            @Override
            public void onCharacteristicWrite(
                BluetoothGatt gatt,
                BluetoothGattCharacteristic characteristic,
                int status
            ) {
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    if (!gatt.readCharacteristic(characteristic)) {
                        succeedAndClose(gatt, null);
                    }
                } else {
                    failAndClose(gatt, "BLE write failed with status " + status);
                }
            }

            @Override
            public void onCharacteristicRead(
                BluetoothGatt gatt,
                BluetoothGattCharacteristic characteristic,
                byte[] value,
                int status
            ) {
                String incoming = (status == BluetoothGatt.GATT_SUCCESS && value != null && value.length > 0)
                    ? new String(value, StandardCharsets.UTF_8)
                    : null;
                succeedAndClose(gatt, incoming);
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onCharacteristicRead(
                BluetoothGatt gatt,
                BluetoothGattCharacteristic characteristic,
                int status
            ) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                    byte[] val = characteristic.getValue();
                    String incoming = (status == BluetoothGatt.GATT_SUCCESS && val != null && val.length > 0)
                        ? new String(val, StandardCharsets.UTF_8)
                        : null;
                    succeedAndClose(gatt, incoming);
                }
            }

            private void succeedAndClose(BluetoothGatt gatt, String incomingPayload) {
                if (finished.compareAndSet(false, true)) {
                    mainHandler.removeCallbacks(timeoutTask);
                    try {
                        gatt.disconnect();
                        gatt.close();
                    } catch (Exception ignored) {
                    }
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    if (incomingPayload != null) {
                        ret.put("incomingPayload", incomingPayload);
                    }
                    call.resolve(ret);
                }
            }

            private void failAndClose(BluetoothGatt gatt, String reason) {
                if (finished.compareAndSet(false, true)) {
                    mainHandler.removeCallbacks(timeoutTask);
                    try {
                        gatt.disconnect();
                        gatt.close();
                    } catch (Exception ignored) {
                    }
                    call.reject(reason);
                }
            }
        };

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            gattRef[0] = device.connectGatt(getContext(), false, clientCallback, BluetoothDevice.TRANSPORT_LE);
        } else {
            gattRef[0] = device.connectGatt(getContext(), false, clientCallback);
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopScanningInternal();
        stopAdvertisingInternal();
        stopGattServerInternal();
        super.handleOnDestroy();
    }
}
