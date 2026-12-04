import type { MusicCue } from '../types/studio';

const MOOD_CHORDS: Record<MusicCue, number[]> = {
  calm: [130.81, 196.0, 246.94, 329.63], // Cmaj7
  dramatic: [110.0, 164.81, 220.0, 261.63], // Am
  mysterious: [116.54, 174.61, 233.08, 277.18], // Bbm
  uplifting: [146.83, 220.0, 293.66, 369.99], // Dmaj
  melancholic: [123.47, 185.0, 246.94, 293.66], // Bm
};

export async function decodeBase64Wav(
  ctx: AudioContext,
  base64: string
): Promise<AudioBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return ctx.decodeAudioData(bytes.buffer.slice(0));
}

export class AmbientSynth {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private oscs: OscillatorNode[] = [];
  private filter: BiquadFilterNode;
  private currentMood: MusicCue = 'calm';
  private started = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 620;
    this.filter.Q.value = 0.8;

    this.filter.connect(this.masterGain);
    this.masterGain.connect(destination);
  }

  start(mood: MusicCue, volume = 0.14) {
    if (this.started) {
      this.setMood(mood);
      this.masterGain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.35);
      return;
    }

    this.currentMood = mood;
    const freqs = MOOD_CHORDS[mood];
    freqs.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (idx - 1.5) * 4;

      const oscGain = this.ctx.createGain();
      oscGain.gain.value = idx === 0 ? 0.38 : 0.2;

      osc.connect(oscGain);
      oscGain.connect(this.filter);
      osc.start();
      this.oscs.push(osc);
    });

    this.started = true;
    this.masterGain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.45);
  }

  setMood(mood: MusicCue) {
    if (!this.started || this.currentMood === mood) return;
    this.currentMood = mood;
    const freqs = MOOD_CHORDS[mood];
    const now = this.ctx.currentTime;
    this.oscs.forEach((osc, idx) => {
      if (freqs[idx]) {
        osc.frequency.setTargetAtTime(freqs[idx], now, 0.8);
      }
    });
  }

  setVolume(volume: number) {
    this.masterGain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.25);
  }

  stop() {
    if (!this.started) return;
    this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
    const toStop = this.oscs;
    this.oscs = [];
    this.started = false;
    setTimeout(() => {
      toStop.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore already stopped
        }
      });
    }, 350);
  }
}
