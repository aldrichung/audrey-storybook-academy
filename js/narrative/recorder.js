// 看圖說故事階梯 5：本機 MediaRecorder 錄音與暫存 Blob URL 管理
// 隱私原則：音檔僅暫存於本機記憶體（Blob URL）供回放，重錄或 unmount 時立即 revokeObjectURL 釋放，絕不上傳至 repo

export function pickSupportedAudioMimeType(MediaRecorderCtor = typeof MediaRecorder !== "undefined" ? MediaRecorder : null) {
  if (!MediaRecorderCtor || typeof MediaRecorderCtor.isTypeSupported !== "function") {
    return "audio/webm";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorderCtor.isTypeSupported(mime)) return mime;
    } catch (_) {}
  }
  return "audio/webm";
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (!blob) {
      reject(new Error("Missing audio blob"));
      return;
    }
    if (typeof FileReader !== "undefined") {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const idx = result.indexOf(",");
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(new Error("Failed to read audio blob"));
      reader.readAsDataURL(blob);
      return;
    }
    if (typeof blob.arrayBuffer === "function") {
      blob
        .arrayBuffer()
        .then((buf) => {
          const bytes = new Uint8Array(buf);
          let binary = "";
          for (let i = 0; i < bytes.length; i += 1) {
            binary += String.fromCharCode(bytes[i]);
          }
          resolve(typeof btoa === "function" ? btoa(binary) : "");
        })
        .catch(reject);
      return;
    }
    reject(new Error("No blob reader available"));
  });
}

export function createNarrativeRecorder({
  maxDurationMs = 20000,
  onAutoStop,
} = {}) {
  let mediaStream = null;
  let mediaRecorder = null;
  let chunks = [];
  let startedAt = 0;
  let autoStopTimer = null;
  let currentObjectUrl = null;
  let isRecording = false;
  let stopResolver = null;

  function clearTimer() {
    if (autoStopTimer !== null) {
      clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
  }

  function releaseStream() {
    if (mediaStream && typeof mediaStream.getTracks === "function") {
      mediaStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (_) {}
      });
    }
    mediaStream = null;
  }

  function revokePlaybackUrl() {
    if (currentObjectUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(currentObjectUrl);
      } catch (_) {}
    }
    currentObjectUrl = null;
  }

  async function start() {
    if (isRecording) {
      return { ok: false, reason: "already-recording", message: "正在錄音中喔！" };
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function" ||
      typeof MediaRecorder === "undefined"
    ) {
      return {
        ok: false,
        reason: "mic-unavailable",
        message: "這台裝置目前無法啟動麥克風錄音，可以直接使用家長幫忙打氣按鈕喔！",
      };
    }

    revokePlaybackUrl();

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (_) {
      return {
        ok: false,
        reason: "mic-denied",
        message: "尚未開啟麥克風權限，請允許麥克風或直接使用家長幫忙打氣按鈕喔！",
      };
    }

    try {
      const mimeType = pickSupportedAudioMimeType(MediaRecorder);
      const options = mimeType ? { mimeType } : undefined;
      mediaRecorder = options ? new MediaRecorder(mediaStream, options) : new MediaRecorder(mediaStream);
      chunks = [];
      startedAt = Date.now();
      isRecording = true;

      mediaRecorder.ondataavailable = (ev) => {
        if (ev && ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      mediaRecorder.onstop = async () => {
        clearTimer();
        isRecording = false;
        const finalMime = (mediaRecorder && mediaRecorder.mimeType) || mimeType || "audio/webm";
        const durationMs = Math.max(0, Date.now() - startedAt);
        releaseStream();

        const blob = new Blob(chunks, { type: finalMime });
        chunks = [];
        let objectUrl = "";
        if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
          objectUrl = URL.createObjectURL(blob);
          currentObjectUrl = objectUrl;
        }

        let base64 = "";
        try {
          base64 = await blobToBase64(blob);
        } catch (_) {
          base64 = "";
        }

        const result = {
          ok: true,
          blob,
          mimeType: finalMime,
          base64,
          objectUrl,
          durationMs,
        };

        if (stopResolver) {
          const resolve = stopResolver;
          stopResolver = null;
          resolve(result);
        } else if (typeof onAutoStop === "function") {
          onAutoStop(result);
        }
      };

      mediaRecorder.start();

      if (maxDurationMs > 0) {
        autoStopTimer = setTimeout(() => {
          if (isRecording && mediaRecorder && mediaRecorder.state !== "inactive") {
            try {
              mediaRecorder.stop();
            } catch (_) {}
          }
        }, maxDurationMs);
      }

      return { ok: true };
    } catch (_) {
      isRecording = false;
      clearTimer();
      releaseStream();
      return {
        ok: false,
        reason: "recorder-error",
        message: "啟動錄音時遇到一點小狀況，可以直接使用家長幫忙打氣按鈕喔！",
      };
    }
  }

  function stop() {
    clearTimer();
    if (!isRecording || !mediaRecorder) {
      return Promise.resolve({ ok: false, reason: "not-recording" });
    }
    return new Promise((resolve) => {
      stopResolver = resolve;
      try {
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
        } else {
          isRecording = false;
          releaseStream();
          stopResolver = null;
          resolve({ ok: false, reason: "inactive" });
        }
      } catch (_) {
        isRecording = false;
        releaseStream();
        stopResolver = null;
        resolve({ ok: false, reason: "stop-error" });
      }
    });
  }

  function dispose() {
    clearTimer();
    stopResolver = null;
    if (mediaRecorder && isRecording) {
      try {
        mediaRecorder.ondataavailable = null;
        mediaRecorder.onstop = null;
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
        }
      } catch (_) {}
    }
    isRecording = false;
    mediaRecorder = null;
    chunks = [];
    releaseStream();
    revokePlaybackUrl();
  }

  return {
    start,
    stop,
    dispose,
    revokePlaybackUrl,
    get isRecording() {
      return isRecording;
    },
    get currentObjectUrl() {
      return currentObjectUrl;
    },
  };
}
