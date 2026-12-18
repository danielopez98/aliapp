import { REALTIME_SUBSCRIBE_STATES, type RealtimeChannel } from '@supabase/supabase-js';
import { reportError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/**
 * Conexión WebRTC de una llamada. La señalización (oferta, respuesta y
 * candidatos ICE) viaja por el canal privado de Realtime "call:<pareja>".
 *
 * - Quien llama espera el aviso "ready" de la otra persona y entonces envía
 *   la oferta.
 * - Quien contesta repite "ready" hasta recibir la oferta (por si el otro
 *   aún no escuchaba) y responde.
 */
type Signal =
  | { type: 'ready'; callId: string }
  | { type: 'offer'; callId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; callId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; callId: string; candidate: RTCIceCandidateInit }
  | { type: 'hangup'; callId: string };

/** Voz más clara: Opus mono a 48 kHz con más bitrate y corrección de pérdidas. */
const OPUS_PARAMS: Record<string, string> = {
  stereo: '0',
  'sprop-stereo': '0',
  useinbandfec: '1',
  usedtx: '0',
  maxaveragebitrate: '64000',
  maxplaybackrate: '48000',
  cbr: '0',
};

export function tuneOpus(sdp: string): string {
  const match = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp);
  if (!match) return sdp;
  const pt = match[1] ?? '';
  const fmtp = new RegExp(`a=fmtp:${pt} ([^\r\n]*)`);
  const current = fmtp.exec(sdp);
  const params = new Map<string, string>();
  for (const part of (current?.[1] ?? '').split(';')) {
    const [k, v] = part.split('=');
    if (k?.trim()) params.set(k.trim(), (v ?? '').trim());
  }
  for (const [k, v] of Object.entries(OPUS_PARAMS)) params.set(k, v);
  const line = `a=fmtp:${pt} ${[...params].map(([k, v]) => `${k}=${v}`).join(';')}`;
  if (current) return sdp.replace(fmtp, line);
  return sdp.replace(match[0], `${match[0]}\r\n${line}`);
}

function tuned(desc: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
  return { type: desc.type, sdp: desc.sdp ? tuneOpus(desc.sdp) : desc.sdp };
}

export type LinkState = 'connecting' | 'connected' | 'reconnecting' | 'failed';

interface Options {
  coupleId: string;
  callId: string;
  role: 'caller' | 'callee';
  iceServers: RTCIceServer[];
  local: MediaStream;
  onRemoteStream: (stream: MediaStream) => void;
  onLinkState: (state: LinkState) => void;
  onRemoteHangup: () => void;
}

export class CallSession {
  private readonly o: Options;
  private pc: RTCPeerConnection | null = null;
  private channel: RealtimeChannel | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private readyTimer: ReturnType<typeof setInterval> | undefined;
  private failTimer: ReturnType<typeof setTimeout> | undefined;
  private gotOffer = false;
  private closed = false;
  private readonly remote = new MediaStream();

  constructor(options: Options) {
    this.o = options;
  }

  /** Se une al canal de señalización. */
  async open(): Promise<void> {
    await supabase.realtime.setAuth();
    const channel = supabase.channel(`call:${this.o.coupleId}`, {
      config: { private: true, broadcast: { self: false, ack: false } },
    });
    channel.on('broadcast', { event: 'signal' }, ({ payload }) => {
      void this.handle(payload as Signal).catch((e: unknown) => {
        reportError(e, 'call signal');
      });
    });
    this.channel = channel;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Tiempo de espera del canal de llamada'));
      }, 10_000);
      channel.subscribe((status) => {
        if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
          clearTimeout(timer);
          resolve();
        } else if (
          status === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
          status === REALTIME_SUBSCRIBE_STATES.TIMED_OUT
        ) {
          clearTimeout(timer);
          reject(new Error(`Canal de llamada: ${status}`));
        }
      });
    });
  }

  /** Quien contesta avisa que está listo hasta recibir la oferta. */
  announceReady(): void {
    let tries = 0;
    const send = (): void => {
      tries += 1;
      if (this.gotOffer || this.closed || tries > 25) {
        clearInterval(this.readyTimer);
        return;
      }
      this.send({ type: 'ready', callId: this.o.callId });
    };
    send();
    this.readyTimer = setInterval(send, 1500);
  }

  /** Cambia la pista de video (p. ej. al voltear la cámara). */
  async replaceVideoTrack(track: MediaStreamTrack): Promise<void> {
    const sender = this.pc?.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) await sender.replaceTrack(track);
  }

  hangup(): void {
    this.send({ type: 'hangup', callId: this.o.callId });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.readyTimer);
    clearTimeout(this.failTimer);
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
    }
    this.pc = null;
    if (this.channel) void supabase.removeChannel(this.channel);
    this.channel = null;
  }

  private send(signal: Signal): void {
    if (!this.channel || this.closed) return;
    void this.channel.send({ type: 'broadcast', event: 'signal', payload: signal });
  }

  private ensurePc(): RTCPeerConnection {
    if (this.pc) return this.pc;
    const pc = new RTCPeerConnection({ iceServers: this.o.iceServers });
    for (const track of this.o.local.getTracks()) {
      if (track.kind === 'audio') track.contentHint = 'speech';
      const sender = pc.addTrack(track, this.o.local);
      if (track.kind === 'audio') this.prioritizeAudio(sender);
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.send({ type: 'ice', callId: this.o.callId, candidate: ev.candidate.toJSON() });
      }
    };
    pc.ontrack = (ev) => {
      if (!this.remote.getTracks().includes(ev.track)) this.remote.addTrack(ev.track);
      this.o.onRemoteStream(this.remote);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      clearTimeout(this.failTimer);
      if (s === 'connected') this.o.onLinkState('connected');
      else if (s === 'disconnected') {
        this.o.onLinkState('reconnecting');
        // Si no se recupera en 15 s, se da por perdida.
        this.failTimer = setTimeout(() => {
          this.o.onLinkState('failed');
        }, 15_000);
      } else if (s === 'failed') this.o.onLinkState('failed');
    };
    this.pc = pc;
    this.o.onLinkState('connecting');
    return pc;
  }

  /** El audio va primero: si la red se pone lenta, baja la calidad del video, no la voz. */
  private prioritizeAudio(sender: RTCRtpSender): void {
    setTimeout(() => {
      const params = sender.getParameters();
      if (!params.encodings.length) return;
      for (const enc of params.encodings) {
        enc.maxBitrate = 64_000;
        enc.priority = 'high';
        enc.networkPriority = 'high';
      }
      void sender.setParameters(params).catch(() => undefined);
    }, 0);
  }

  private async flushIce(): Promise<void> {
    const pc = this.pc;
    if (!pc?.remoteDescription) return;
    const queued = this.pendingIce;
    this.pendingIce = [];
    for (const c of queued) {
      await pc.addIceCandidate(c).catch((e: unknown) => {
        reportError(e, 'add ice');
      });
    }
  }

  private async handle(signal: Signal): Promise<void> {
    if (this.closed || signal.callId !== this.o.callId) return;
    switch (signal.type) {
      case 'ready': {
        if (this.o.role !== 'caller') return;
        const pc = this.ensurePc();
        if (pc.localDescription && pc.signalingState === 'have-local-offer') {
          // Repite la oferta si el otro no la recibió.
          this.send({ type: 'offer', callId: this.o.callId, sdp: pc.localDescription.toJSON() });
          return;
        }
        if (pc.signalingState !== 'stable' || pc.remoteDescription) return;
        const offer = tuned(await pc.createOffer());
        await pc.setLocalDescription(offer);
        this.send({ type: 'offer', callId: this.o.callId, sdp: offer });
        return;
      }
      case 'offer': {
        if (this.o.role !== 'callee' || this.gotOffer) return;
        this.gotOffer = true;
        clearInterval(this.readyTimer);
        const pc = this.ensurePc();
        await pc.setRemoteDescription(signal.sdp);
        await this.flushIce();
        const answer = tuned(await pc.createAnswer());
        await pc.setLocalDescription(answer);
        this.send({ type: 'answer', callId: this.o.callId, sdp: answer });
        return;
      }
      case 'answer': {
        const pc = this.pc;
        if (this.o.role !== 'caller' || !pc || pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription(signal.sdp);
        await this.flushIce();
        return;
      }
      case 'ice': {
        if (this.pc?.remoteDescription) {
          await this.pc.addIceCandidate(signal.candidate).catch((e: unknown) => {
            reportError(e, 'add ice');
          });
        } else {
          this.pendingIce.push(signal.candidate);
        }
        return;
      }
      case 'hangup':
        this.o.onRemoteHangup();
        return;
    }
  }
}
