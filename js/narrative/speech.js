// 看圖說故事離線朗讀與溫柔音效（純原生 Web Speech + Web Audio，零外部網路依賴）

let audioCtx = null;

function getSelectedRate() {
  const rateInput = typeof document !== "undefined" ? document.getElementById("rateRange") : null;
  const parsed = rateInput ? parseFloat(rateInput.value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 1.5 ? parsed : 0.85;
}

function pickTaiwanVoice() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;

  const voiceSelect = typeof document !== "undefined" ? document.getElementById("voiceSelect") : null;
  if (voiceSelect && voiceSelect.value) {
    const chosen = voices.find((v) => v.name === voiceSelect.value || v.voiceURI === voiceSelect.value);
    if (chosen) return chosen;
  }

  return (
    voices.find((v) => /zh[-_]tw/i.test(v.lang || "")) ||
    voices.find((v) => /^zh/i.test(v.lang || "")) ||
    null
  );
}

export function stopSpeaking() {
  try {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  } catch (_) {
    // 忽略無障礙或 headless 環境限制
  }
}

export function speakText(text) {
  const clean = String(text ?? "").trim();
  if (!clean) return false;
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      return false;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "zh-TW";
    utter.rate = getSelectedRate();
    utter.pitch = 1.05;
    const voice = pickTaiwanVoice();
    if (voice) utter.voice = voice;
    window.speechSynthesis.speak(utter);
    return true;
  } catch (_) {
    return false;
  }
}

export function playChime(isSuccess = true) {
  try {
    const AudioContextCtor =
      typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : null;
    if (!AudioContextCtor) return;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    const notes = isSuccess ? [523.25, 659.25, 783.99] : [392.0, 349.23];
    notes.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.2);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.22);
    });
  } catch (_) {
    // 忽略音訊環境限制
  }
}
