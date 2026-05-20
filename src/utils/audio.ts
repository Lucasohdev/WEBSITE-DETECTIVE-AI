/**
 * Web Audio API Based Synthesizer for Subtle Game Sound Effects
 */

let soundMuted = localStorage.getItem("game_sound_muted") === "true";

export const isSoundMuted = (): boolean => soundMuted;

export const setSoundMuted = (muted: boolean) => {
  soundMuted = muted;
  localStorage.setItem("game_sound_muted", String(muted));
};

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (soundMuted) return null;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  } catch (error) {
    console.warn("Failed to initialize AudioContext:", error);
    return null;
  }
}

interface PlayToneConfig {
  frequency: number;
  duration: number;
  type?: OscillatorType;
  gainStart?: number;
  gainEnd?: number;
  detune?: number;
  delay?: number;
  frequencyEnd?: number; // For frequency slides/sweeps
}

function playTone({
  frequency,
  duration,
  type = "sine",
  gainStart = 0.05,
  gainEnd = 0.001,
  detune = 0,
  delay = 0,
  frequencyEnd,
}: PlayToneConfig) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime + delay);
    osc.detune.setValueAtTime(detune, ctx.currentTime + delay);

    if (frequencyEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(frequencyEnd, ctx.currentTime + delay + duration);
    }

    gainNode.gain.setValueAtTime(0, ctx.currentTime + delay);
    gainNode.gain.linearRampToValueAtTime(gainStart, ctx.currentTime + delay + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(gainEnd, ctx.currentTime + delay + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  } catch (err) {
    console.warn("Error playing tone:", err);
  }
}

// ----------------- EXPORTED SOUND FUNCTIONS -----------------

/**
 * 1. Start Game: Warm, positive upward arpeggio
 */
export function playSoundStartGame() {
  if (soundMuted) return;
  // C4, E4, G4, C5
  playTone({ frequency: 261.63, duration: 0.15, type: "sine", gainStart: 0.06, delay: 0 });
  playTone({ frequency: 329.63, duration: 0.15, type: "sine", gainStart: 0.06, delay: 0.05 });
  playTone({ frequency: 392.00, duration: 0.15, type: "sine", gainStart: 0.06, delay: 0.10 });
  playTone({ frequency: 523.25, duration: 0.35, type: "sine", gainStart: 0.08, delay: 0.15 });
}

/**
 * 2. Ask Question: Soft double check-in blip
 */
export function playSoundAskQuestion() {
  if (soundMuted) return;
  playTone({ frequency: 659.25, duration: 0.08, type: "sine", gainStart: 0.05, delay: 0 });
  playTone({ frequency: 880.00, duration: 0.12, type: "sine", gainStart: 0.05, delay: 0.04 });
}

/**
 * 3. Submit Guess: Clean frequency slide / sweep (laser woosh)
 */
export function playSoundSubmitGuess() {
  if (soundMuted) return;
  playTone({
    frequency: 330.00,
    frequencyEnd: 660.00,
    duration: 0.18,
    type: "triangle",
    gainStart: 0.04,
    gainEnd: 0.001,
  });
}

/**
 * 4. Win Game: Highly triumphant, rapid chord arpeggiator with sparkles
 */
export function playSoundWin() {
  if (soundMuted) return;
  const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98]; // C5, E5, G5, C6, E6, G6
  notes.forEach((freq, idx) => {
    // Staggered trigger for rapid sparkling stream
    playTone({
      frequency: freq,
      duration: 0.4,
      type: "sine",
      gainStart: 0.07,
      gainEnd: 0.001,
      delay: idx * 0.07,
    });
  });
  // Add a warm depth base note
  playTone({
    frequency: 261.63,
    duration: 0.8,
    type: "triangle",
    gainStart: 0.08,
    gainEnd: 0.001,
    delay: 0.03,
  });
}

/**
 * 5. Lose Game: Desolate descending detuned minor chords
 */
export function playSoundLose() {
  if (soundMuted) return;
  const notes = [392.00, 349.23, 311.13, 261.63]; // G4, F4, D#4, C4
  notes.forEach((freq, idx) => {
    playTone({
      frequency: freq,
      duration: 0.5,
      type: "triangle",
      gainStart: 0.06,
      gainEnd: 0.001,
      delay: idx * 0.12,
      detune: -5,
    });
  });
}

/**
 * 6. Toast Notification: Very short, crisp high-pitch windchime
 */
export function playSoundToast() {
  if (soundMuted) return;
  playTone({ frequency: 880.00, duration: 0.05, type: "sine", gainStart: 0.04 });
  playTone({ frequency: 1318.51, duration: 0.10, type: "sine", gainStart: 0.03, delay: 0.03 });
}
