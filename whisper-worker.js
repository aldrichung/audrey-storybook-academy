// Offline Whisper Speech-to-Text Web Worker for Android (and optional manual mode)
// Uses Transformers.js v3 (ONNX Runtime Web / WASM) + OpenCC (Simplified -> Traditional TW)

const TRANSFORMERS_CDNS = [
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3",
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/+esm",
];
const OPENCC_CDN = "https://cdn.jsdelivr.net/npm/opencc-js@1.4.2/dist/esm/full.js";

const DEFAULT_MODEL = "Xenova/whisper-tiny";

const HALLUCINATION_PATTERNS = [
  /請不吝點讚/,
  /請不吝訂閱/,
  /訂閱.*頻道/,
  /感謝(?:您的)?(?:收看|觀看|聆聽)/,
  /謝謝(?:大家|各位|您的)?(?:收看|觀看|聆聽)/,
  /字幕(?:由|製作|提供)/,
  /中文字幕/,
  /明鏡與點點/,
  /amara\.org/i,
  /thank you for watching/i,
  /thanks for watching/i,
  /mbc\s*뉴스/i,
  /ご視聴ありがとう/,
  /字幕を/,
];

let currentModelId = null;
let transcriberPromise = null;
let openccConverterPromise = null;
let queue = Promise.resolve();

async function loadTransformersModule() {
  let lastErr = null;
  for (const url of TRANSFORMERS_CDNS) {
    try {
      const mod = await import(url);
      if (mod && typeof mod.pipeline === "function") {
        return mod;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("無法載入 Transformers.js CDN");
}

async function getToTraditionalConverter() {
  if (!openccConverterPromise) {
    openccConverterPromise = import(OPENCC_CDN)
      .then((mod) => {
        const OpenCC = mod.default || mod;
        if (OpenCC && typeof OpenCC.Converter === "function") {
          return OpenCC.Converter({ from: "cn", to: "tw" });
        }
        return (s) => s;
      })
      .catch(() => (s) => s);
  }
  return openccConverterPromise;
}

async function getTranscriber(modelId) {
  const targetModel = modelId || DEFAULT_MODEL;
  if (transcriberPromise && currentModelId === targetModel) {
    return transcriberPromise;
  }

  // Dispose previous pipeline if user switched models
  if (transcriberPromise && currentModelId !== targetModel) {
    const oldPromise = transcriberPromise;
    oldPromise
      .then((pipe) => {
        if (pipe && typeof pipe.dispose === "function") {
          return pipe.dispose();
        }
      })
      .catch(() => {});
  }

  currentModelId = targetModel;
  transcriberPromise = (async () => {
    self.postMessage({ type: "status", status: "loading", modelId: targetModel, percent: 1 });

    const { pipeline, env } = await loadTransformersModule();
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    if (!self.crossOriginIsolated && env.backends?.onnx?.wasm) {
      env.backends.onnx.wasm.numThreads = 1;
    }

    const fileProgress = new Map();
    const pipe = await pipeline("automatic-speech-recognition", targetModel, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (info) => {
        if (!info) return;
        const file = info.file || "model";
        if (info.status === "progress" && typeof info.progress === "number") {
          fileProgress.set(file, {
            loaded: info.loaded || 0,
            total: info.total || 0,
            progress: info.progress,
          });
          let totalBytes = 0;
          let loadedBytes = 0;
          for (const entry of fileProgress.values()) {
            if (entry.total > 0) {
              totalBytes += entry.total;
              loadedBytes += entry.loaded;
            }
          }
          const pct =
            totalBytes > 0
              ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
              : Math.min(99, Math.round(info.progress));
          self.postMessage({
            type: "progress",
            modelId: targetModel,
            percent: pct,
            file,
          });
        } else if (info.status === "done") {
          fileProgress.set(file, { loaded: 1, total: 1, progress: 100 });
        }
      },
    });

    // Warm up OpenCC dictionary in parallel (non-blocking if unavailable)
    getToTraditionalConverter().catch(() => {});

    self.postMessage({ type: "status", status: "ready", modelId: targetModel, percent: 100 });
    return pipe;
  })().catch((err) => {
    transcriberPromise = null;
    currentModelId = null;
    throw err;
  });

  return transcriberPromise;
}

function cleanTranscript(raw, toTw) {
  if (!raw || typeof raw !== "string") return "";
  let text = raw.trim();
  // Remove bracketed non-speech tags like [音樂], (笑聲), ♪
  text = text.replace(/[\[\(（【][^\]\)）】]{0,20}[\]\)）】]/g, "").replace(/[♪♫]+/g, "").trim();
  if (!text) return "";

  try {
    text = toTw(text).trim();
  } catch (_) {}

  for (const pat of HALLUCINATION_PATTERNS) {
    if (pat.test(text)) {
      return "";
    }
  }
  return text;
}

async function handleTranscribe({ id, sentenceId, audio, modelId }) {
  try {
    const pipe = await getTranscriber(modelId);
    self.postMessage({ type: "transcribing", id, sentenceId });

    const output = await pipe(audio, {
      language: "chinese",
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: false,
    });

    const toTw = await getToTraditionalConverter();
    const rawText = Array.isArray(output)
      ? output.map((o) => o?.text || "").join("")
      : output?.text || "";
    const text = cleanTranscript(rawText, toTw);

    self.postMessage({
      type: "result",
      id,
      sentenceId,
      text,
    });
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      sentenceId,
      message: err?.message || String(err),
    });
  }
}

self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "warmup") {
    queue = queue.then(() =>
      getTranscriber(msg.modelId).catch((err) => {
        self.postMessage({
          type: "status",
          status: "error",
          message: err?.message || String(err),
        });
      })
    );
    return;
  }

  if (msg.type === "transcribe") {
    queue = queue.then(() => handleTranscribe(msg));
  }
});
