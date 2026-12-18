/** Timbre generado con WebAudio (sin archivos) y vibración. */
export function startRingtone(kind: 'incoming' | 'outgoing'): () => void {
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    ctx = new AudioContext();
  } catch {
    ctx = null;
  }
  const beep = (): void => {
    if (ctx) {
      const now = ctx.currentTime;
      const tones = kind === 'incoming' ? [0, 0.25] : [0];
      for (const offset of tones) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = kind === 'incoming' ? 880 : 440;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(
          kind === 'incoming' ? 0.25 : 0.08,
          now + offset + 0.03,
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.25);
      }
    }
    if (kind === 'incoming' && 'vibrate' in navigator) navigator.vibrate([400, 200, 400]);
  };
  void ctx?.resume().catch(() => undefined);
  beep();
  timer = setInterval(beep, kind === 'incoming' ? 2000 : 3000);
  return () => {
    clearInterval(timer);
    timer = undefined;
    if ('vibrate' in navigator) navigator.vibrate(0);
    void ctx?.close().catch(() => undefined);
    ctx = null;
  };
}
