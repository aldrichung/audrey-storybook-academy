// Audrey繪本學堂 — 數學練習模式語音與溫柔音效 (F1 / Issue #23)
// 僅使用 Web Speech Synthesis (zh-TW) 與 Web Audio 合成音效。
// 絕對不使用任何麥克風、錄音或語音辨識 API。

let audioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch (_) {
      return null;
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    try {
      audioCtx.resume();
    } catch (_) {}
  }
  return audioCtx;
}

function playTone(freq, durationSec, startDelaySec, gainPeak, type) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + (startDelaySec || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak || 0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch (_) {}
}

export function playPopSfx(step = 0) {
  const scale = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5];
  const freq = scale[Math.abs(step) % scale.length];
  playTone(freq, 0.12, 0, 0.11, "triangle");
}

export function playSuccessSfx() {
  playTone(523.25, 0.14, 0, 0.14, "triangle");
  playTone(659.25, 0.14, 0.09, 0.14, "triangle");
  playTone(783.99, 0.22, 0.18, 0.16, "triangle");
}

export function playTryAgainSfx() {
  playTone(392.0, 0.16, 0, 0.1, "sine");
  playTone(349.23, 0.2, 0.12, 0.09, "sine");
}

export function playCelebrationSfx() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => playTone(n, 0.22, idx * 0.1, 0.15, "triangle"));
}

export function playSealBoxSfx() {
  // Crisp "snap!" box-seal impact followed by bright chime
  playTone(220.0, 0.06, 0, 0.16, "square");
  playTone(659.25, 0.14, 0.05, 0.14, "triangle");
  playTone(1046.5, 0.24, 0.13, 0.15, "sine");
}

export function playMagicShiftSfx() {
  // Gentle rising sparkle for swap / bridge transfer animations
  playTone(587.33, 0.1, 0, 0.11, "sine");
  playTone(783.99, 0.12, 0.07, 0.12, "triangle");
  playTone(987.77, 0.16, 0.14, 0.12, "sine");
}

export function isSpeechSupported() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

export function stopMathSpeech() {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch (_) {}
}

export function speakMathText(text, options = {}) {
  if (!text || !isSpeechSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new window.SpeechSynthesisUtterance(String(text));
    utter.lang = "zh-TW";
    utter.rate = typeof options.rate === "number" ? options.rate : 0.88;
    utter.pitch = 1.05;

    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const zhVoice =
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("zh-tw")) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("zh"));
    if (zhVoice) {
      utter.voice = zhVoice;
    }

    window.speechSynthesis.speak(utter);
    return true;
  } catch (_) {
    return false;
  }
}
