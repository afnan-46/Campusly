import { Component, useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { readJson, saveJson } from '../lib/storage';
import { bluetoothAvailable, createBluetoothTransport } from './bluetooth';
import NearbyService from './NearbyService';
import ServerTransport from './ServerTransport';

const FLAG = 'campusly-nearby-on'; // off until the person turns it on

export const nearby = new NearbyService({
  storage: { read: readJson, save: saveJson },
  server: new ServerTransport({ api }),
});
export { bluetoothAvailable };
export const useNearby = () => useSyncExternalStore(nearby.subscribe, nearby.getState);

// The on/off switch for Bluetooth. It stays off where the phone part is missing.
export function useNearbySwitch() {
  const { bluetoothOn } = useNearby();
  const [busy, setBusy] = useState(false);
  const change = useCallback(async (on) => {
    if (!bluetoothAvailable()) return;
    setBusy(true);
    await nearby.useBluetooth(on ? createBluetoothTransport(nearby.user) : null);
    await saveJson(FLAG, on && nearby.getState().bluetoothOn);
    setBusy(false);
  }, []);
  return { on: bluetoothOn, busy, change };
}

// Runs in the background of the app and shows nothing.
function Runner() {
  const { user, phase, liveTick, online } = useApp();
  const { pending, bluetoothOn, pageOpen } = useNearby();
  const me = phase === 'app' ? user : null;
  const id = me ? me.id : null;
  const paused = !!me && !!me.access && me.access.state !== 'active';

  useEffect(() => {
    if (!id) { nearby.close(); return; }
    (async () => {
      await nearby.open({ id, name: me.name, institutionId: me.institution ? me.institution.id : null });
      if (bluetoothAvailable() && (await readJson(FLAG)) && nearby.user && nearby.user.id === id) {
        await nearby.useBluetooth(createBluetoothTransport(nearby.user));
      }
    })().catch(() => {});
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server is asked only while there is a reason to.
  const needed = !!id && (pageOpen || bluetoothOn || (pending > 0 && !paused));
  useEffect(() => {
    if (!needed) return undefined;
    nearby.server.start().catch(() => {});
    return () => { nearby.server.stop(); };
  }, [needed]);

  useEffect(() => { nearby.paused = paused; if (id && !paused) nearby.forward().catch(() => {}); }, [id, paused, online, liveTick]);
  return null;
}

// A fault in this module is kept here. The rest of the app goes on.
export class NearbyRunner extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() { return this.state.failed ? null : <Runner />; }
}
