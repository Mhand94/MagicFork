/**
 * Court signal sonore généré avec la Web Audio API (aucun fichier audio à charger).
 * Les navigateurs n'autorisent le son qu'après une interaction de l'utilisateur sur la page.
 */
let audioContext: AudioContext | null = null;

export function unlockAudio() {
  audioContext ??= new AudioContext();
  if (audioContext.state === "suspended") void audioContext.resume();
}

export function playChime() {
  try {
    unlockAudio();
    const ctx = audioContext!;
    const start = ctx.currentTime;

    [880, 1320].forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = start + index * 0.12;
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(t);
      oscillator.stop(t + 0.3);
    });
  } catch {
    // Son indisponible (navigateur, autoplay) : la notification visuelle suffit.
  }
}
