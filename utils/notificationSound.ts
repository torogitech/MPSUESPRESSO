export type ChimeId =
  | 'service_bell'
  | 'kitchen_ding'
  | 'soft_marimba'
  | 'triple_alert'
  | 'ascending_chime'
  | 'gentle_doorbell';

export interface ChimeNote {
  freq: number;
  start: number;
  duration: number;
  type?: OscillatorType;
  overtoneMult?: number;
  overtoneLevel?: number;
  gain?: number;
}

export interface ChimeOption {
  id: ChimeId;
  label: string;
  description: string;
  notes: ChimeNote[];
}

export const CHIME_STORAGE_KEY = 'mpsu_order_chime_id';
export const DEFAULT_CHIME_ID: ChimeId = 'service_bell';

export const CHIME_OPTIONS: ChimeOption[] = [
  {
    id: 'service_bell',
    label: 'Classic Service Bell',
    description: 'Bright two-phrase restaurant chime',
    notes: [
      { freq: 659.25, start: 0.0, duration: 0.24, type: 'sine', overtoneMult: 2, overtoneLevel: 0.22, gain: 0.42 },
      { freq: 830.61, start: 0.14, duration: 0.24, type: 'sine', overtoneMult: 2, overtoneLevel: 0.22, gain: 0.42 },
      { freq: 987.77, start: 0.28, duration: 0.38, type: 'sine', overtoneMult: 2, overtoneLevel: 0.25, gain: 0.46 },
      { freq: 987.77, start: 0.62, duration: 0.22, type: 'sine', overtoneMult: 2, overtoneLevel: 0.22, gain: 0.44 },
      { freq: 1318.51, start: 0.78, duration: 0.58, type: 'sine', overtoneMult: 2, overtoneLevel: 0.28, gain: 0.5 },
    ],
  },
  {
    id: 'kitchen_ding',
    label: 'Kitchen Counter Ding',
    description: 'Sharp metallic pass bell double-ring',
    notes: [
      { freq: 1046.5, start: 0.0, duration: 0.45, type: 'sine', overtoneMult: 2.76, overtoneLevel: 0.32, gain: 0.5 },
      { freq: 1567.98, start: 0.16, duration: 0.65, type: 'sine', overtoneMult: 2.76, overtoneLevel: 0.3, gain: 0.52 },
    ],
  },
  {
    id: 'soft_marimba',
    label: 'Warm Marimba',
    description: 'Smooth woody 4-note chord',
    notes: [
      { freq: 349.23, start: 0.0, duration: 0.26, type: 'triangle', overtoneMult: 4, overtoneLevel: 0.14, gain: 0.48 },
      { freq: 440.0, start: 0.12, duration: 0.26, type: 'triangle', overtoneMult: 4, overtoneLevel: 0.14, gain: 0.48 },
      { freq: 523.25, start: 0.24, duration: 0.28, type: 'triangle', overtoneMult: 4, overtoneLevel: 0.14, gain: 0.48 },
      { freq: 698.46, start: 0.36, duration: 0.52, type: 'triangle', overtoneMult: 3, overtoneLevel: 0.16, gain: 0.52 },
    ],
  },
  {
    id: 'triple_alert',
    label: 'Triple POS Alert',
    description: 'High-clarity 3-pulse kitchen alert',
    notes: [
      { freq: 880.0, start: 0.0, duration: 0.16, type: 'triangle', overtoneMult: 2, overtoneLevel: 0.25, gain: 0.46 },
      { freq: 880.0, start: 0.2, duration: 0.16, type: 'triangle', overtoneMult: 2, overtoneLevel: 0.25, gain: 0.46 },
      { freq: 1174.66, start: 0.4, duration: 0.48, type: 'sine', overtoneMult: 2, overtoneLevel: 0.3, gain: 0.54 },
    ],
  },
  {
    id: 'ascending_chime',
    label: 'Bright Ascending',
    description: 'Upbeat 4-tone celebration chime',
    notes: [
      { freq: 523.25, start: 0.0, duration: 0.2, type: 'sine', overtoneMult: 2, overtoneLevel: 0.2, gain: 0.42 },
      { freq: 659.25, start: 0.11, duration: 0.2, type: 'sine', overtoneMult: 2, overtoneLevel: 0.2, gain: 0.44 },
      { freq: 783.99, start: 0.22, duration: 0.22, type: 'sine', overtoneMult: 2, overtoneLevel: 0.22, gain: 0.46 },
      { freq: 1046.5, start: 0.34, duration: 0.52, type: 'sine', overtoneMult: 2, overtoneLevel: 0.26, gain: 0.52 },
    ],
  },
  {
    id: 'gentle_doorbell',
    label: 'Classic Two-Tone',
    description: 'Warm hospitality ding-dong chime',
    notes: [
      { freq: 783.99, start: 0.0, duration: 0.36, type: 'sine', overtoneMult: 1.5, overtoneLevel: 0.2, gain: 0.48 },
      { freq: 659.25, start: 0.32, duration: 0.62, type: 'sine', overtoneMult: 1.5, overtoneLevel: 0.18, gain: 0.48 },
    ],
  },
];

export const isValidChimeId = (val: unknown): val is ChimeId =>
  typeof val === 'string' && CHIME_OPTIONS.some((opt) => opt.id === val);

export const getSavedChimeId = (): ChimeId => {
  if (typeof window === 'undefined') return DEFAULT_CHIME_ID;
  try {
    const saved = localStorage.getItem(CHIME_STORAGE_KEY);
    return isValidChimeId(saved) ? saved : DEFAULT_CHIME_ID;
  } catch {
    return DEFAULT_CHIME_ID;
  }
};

export const saveChimeId = (chimeId: ChimeId): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CHIME_STORAGE_KEY, chimeId);
  } catch {
    // Ignore storage errors
  }
};

export const getChimeOption = (chimeId?: ChimeId): ChimeOption => {
  const targetId = chimeId && isValidChimeId(chimeId) ? chimeId : getSavedChimeId();
  return CHIME_OPTIONS.find((opt) => opt.id === targetId) || CHIME_OPTIONS[0];
};

let sharedAudioCtx: AudioContext | null = null;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
};

export const unlockOrderNotificationAudio = async (): Promise<void> => {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Ignore autoplay restriction errors before user gesture
    }
  }
};

const playViaWavFallback = async (chime: ChimeOption): Promise<boolean> => {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  try {
    const sampleRate = 22050;
    const totalSeconds =
      Math.max(...chime.notes.map((n) => n.start + n.duration), 0.6) + 0.08;
    const totalSamples = Math.ceil(sampleRate * totalSeconds);
    const buffer = new ArrayBuffer(44 + totalSamples * 2);
    const view = new DataView(buffer);

    const writeStr = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + totalSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, totalSamples * 2, true);

    const pcm = new Float32Array(totalSamples);
    for (const note of chime.notes) {
      const startSample = Math.floor(note.start * sampleRate);
      const lenSamples = Math.floor(note.duration * sampleRate);
      const noteGain = note.gain ?? 0.45;
      const overtoneMult = note.overtoneMult ?? 2;
      const overtoneLevel = note.overtoneLevel ?? 0.2;
      for (let i = 0; i < lenSamples; i++) {
        const idx = startSample + i;
        if (idx >= totalSamples) break;
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.015);
        const decay = Math.exp((-4.5 * t) / Math.max(0.08, note.duration));
        const env = attack * decay * noteGain;
        const fundamental = Math.sin(2 * Math.PI * note.freq * t);
        const harmonic = Math.sin(2 * Math.PI * note.freq * overtoneMult * t) * overtoneLevel;
        pcm[idx] += (fundamental + harmonic) * env;
      }
    }

    for (let i = 0; i < totalSamples; i++) {
      const clamped = Math.max(-0.95, Math.min(0.95, pcm[i]));
      view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = 0.85;
    const cleanup = () => URL.revokeObjectURL(url);
    audio.addEventListener('ended', cleanup, { once: true });
    audio.addEventListener('error', cleanup, { once: true });
    await audio.play();
    return true;
  } catch {
    return false;
  }
};

export const playNewOrderChime = async (chimeId?: ChimeId): Promise<boolean> => {
  const chime = getChimeOption(chimeId);
  const ctx = getAudioContext();

  if (!ctx) {
    return playViaWavFallback(chime);
  }

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return playViaWavFallback(chime);
    }
  }

  if (ctx.state !== 'running') {
    return playViaWavFallback(chime);
  }

  try {
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.85, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    const now = ctx.currentTime + 0.02;

    chime.notes.forEach(({ freq, start, duration, type = 'sine', overtoneMult = 2, overtoneLevel = 0.22, gain: noteGain = 0.45 }) => {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const oscEnv = ctx.createGain();
      const overtoneEnv = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);

      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * overtoneMult, now + start);

      oscEnv.gain.setValueAtTime(0.0001, now + start);
      oscEnv.gain.linearRampToValueAtTime(noteGain, now + start + 0.015);
      oscEnv.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      overtoneEnv.gain.setValueAtTime(0.0001, now + start);
      overtoneEnv.gain.linearRampToValueAtTime(noteGain * overtoneLevel, now + start + 0.012);
      overtoneEnv.gain.exponentialRampToValueAtTime(0.0001, now + start + duration * 0.72);

      osc.connect(oscEnv);
      overtone.connect(overtoneEnv);
      oscEnv.connect(masterGain);
      overtoneEnv.connect(masterGain);

      osc.start(now + start);
      overtone.start(now + start);
      osc.stop(now + start + duration + 0.03);
      overtone.stop(now + start + duration + 0.03);
    });

    return true;
  } catch {
    return playViaWavFallback(chime);
  }
};
