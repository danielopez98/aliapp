import type {
  BackgroundGeolocationPlugin,
  Location as NativeLocation,
} from '@capacitor-community/background-geolocation';
import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { create } from 'zustand';
import { envResult } from '@/lib/env';
import { reportError } from '@/lib/errors';
import { isNative } from '@/lib/platform';
import { supabase } from '@/lib/supabase';
import { distanceMeters } from './geo';

/**
 * GPS de la persona actual → servidor.
 *
 * - Android: servicio en primer plano (notificación fija) que sigue enviando
 *   la posición con la app cerrada o el teléfono bloqueado. Las peticiones
 *   van por HTTP nativo porque Android frena las del WebView en segundo plano.
 * - Web: watchPosition; solo mientras la pestaña está abierta y con https.
 */

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

export type TrackerState = 'off' | 'starting' | 'on' | 'denied' | 'unavailable' | 'error';

interface TrackerStore {
  state: TrackerState;
  set: (state: TrackerState) => void;
}

/** Estado del GPS para mostrarlo en pantalla. */
export const useTrackerState = create<TrackerStore>((set) => ({
  state: 'off',
  set: (state) => {
    set({ state });
  },
}));

interface Fix {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  time: number;
}

/** Envía si se movió ≥ 20 m (como mucho cada 10 s) o, quieto, cada 2 min. */
const MIN_MOVE_M = 20;
const MIN_INTERVAL_MS = 10_000;
const HEARTBEAT_MS = 2 * 60_000;

let session = 0;
let nativeWatcher: string | null = null;
let webWatcher: number | null = null;
let lastSent: Fix | null = null;
let sending = false;
let pending: Fix | null = null;

function shouldSend(fix: Fix): boolean {
  if (!lastSent) return true;
  const elapsed = fix.time - lastSent.time;
  if (elapsed >= HEARTBEAT_MS) return true;
  if (elapsed < MIN_INTERVAL_MS) return false;
  return distanceMeters(lastSent, fix) >= MIN_MOVE_M;
}

async function upload(fix: Fix): Promise<void> {
  const body = {
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy: fix.accuracy,
    p_speed: fix.speed,
    p_heading: fix.heading,
    p_recorded_at: new Date(fix.time).toISOString(),
  };
  if (!isNative || !envResult.ok) {
    const { error } = await supabase.rpc('update_my_location', body);
    if (error) throw error;
    return;
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return;
  const res = await CapacitorHttp.post({
    url: `${envResult.env.VITE_SUPABASE_URL}/rest/v1/rpc/update_my_location`,
    headers: {
      apikey: envResult.env.VITE_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    data: body,
  });
  if (res.status >= 400) throw new Error(`update_my_location ${String(res.status)}`);
}

/** Envía una posición (una a la vez; si llega otra mientras tanto, se manda después). */
function handleFix(fix: Fix, mySession: number): void {
  if (mySession !== session) return;
  if (sending) {
    pending = fix;
    return;
  }
  if (!shouldSend(fix)) return;
  sending = true;
  void upload(fix)
    .then(() => {
      lastSent = fix;
      useTrackerState.getState().set('on');
    })
    .catch((e: unknown) => {
      reportError(e, 'update location');
    })
    .finally(() => {
      sending = false;
      const next = pending;
      pending = null;
      if (next) handleFix(next, mySession);
    });
}

async function startNative(mySession: number): Promise<void> {
  const id = await BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: 'Compartiendo tu ubicación',
      backgroundMessage: 'Tu pareja puede ver dónde estás. Puedes pausarlo en Aliapp.',
      requestPermissions: true,
      stale: false,
      distanceFilter: 10,
    },
    (loc?: NativeLocation, error?: { code?: string; message?: string }) => {
      if (error) {
        if (error.code === 'NOT_AUTHORIZED') useTrackerState.getState().set('denied');
        else reportError(error, 'background geolocation');
        return;
      }
      if (!loc) return;
      handleFix(
        {
          lat: loc.latitude,
          lng: loc.longitude,
          accuracy: loc.accuracy,
          speed: loc.speed,
          heading: loc.bearing,
          time: loc.time ?? Date.now(),
        },
        mySession,
      );
    },
  );
  if (mySession !== session) {
    await BackgroundGeolocation.removeWatcher({ id });
    return;
  }
  nativeWatcher = id;
}

function startWeb(mySession: number): void {
  if (!('geolocation' in navigator) || !window.isSecureContext) {
    useTrackerState.getState().set('unavailable');
    return;
  }
  webWatcher = navigator.geolocation.watchPosition(
    (p) => {
      handleFix(
        {
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: p.coords.accuracy,
          speed: p.coords.speed,
          heading: p.coords.heading,
          time: p.timestamp,
        },
        mySession,
      );
    },
    (e) => {
      if (e.code === e.PERMISSION_DENIED) useTrackerState.getState().set('denied');
      else reportError(e, 'web geolocation');
    },
    { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
  );
}

export async function startTracking(): Promise<void> {
  await stopTracking();
  const mySession = session;
  useTrackerState.getState().set('starting');
  try {
    if (isNative) await startNative(mySession);
    else startWeb(mySession);
  } catch (e) {
    reportError(e, 'start tracking');
    if (mySession === session) useTrackerState.getState().set('error');
  }
}

export async function stopTracking(): Promise<void> {
  session += 1;
  lastSent = null;
  pending = null;
  if (webWatcher !== null) {
    navigator.geolocation.clearWatch(webWatcher);
    webWatcher = null;
  }
  const id = nativeWatcher;
  nativeWatcher = null;
  useTrackerState.getState().set('off');
  if (id) await BackgroundGeolocation.removeWatcher({ id }).catch(() => undefined);
}

/** Abre los ajustes de la app (para conceder el permiso de ubicación). */
export function openLocationSettings(): void {
  if (isNative) void BackgroundGeolocation.openSettings();
}
