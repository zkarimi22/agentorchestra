"use client";

export type RecordingStrategy = "display-media" | "app-canvas" | "audio-only";

export interface RecordingCapabilities {
  isIOS: boolean;
  isChromeIOS: boolean;
  isMobile: boolean;
  supportsMediaRecorder: boolean;
  supportsDisplayMedia: boolean;
  supportsCanvasCapture: boolean;
  preferredVideoMimeType: string | null;
  preferredAudioMimeType: string | null;
  recommendedStrategy: RecordingStrategy | null;
}

const VIDEO_MIME_CANDIDATES = [
  // Prefer MP4 (H.264 + AAC) first — native playback & Camera Roll save on iPhone Chrome/Safari
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1.4D401E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  // Fallback to WebM (VP9 / VP8 + Opus) on desktop Chrome/Firefox
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm;codecs=h264,opus",
  "video/webm",
];

const AUDIO_MIME_CANDIDATES = [
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/webm;codecs=opus",
  "audio/webm",
];

export function detectIsIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIPhoneIPadIPod = /iPad|iPhone|iPod/.test(ua);
  const isIPadOSDesktop =
    navigator.platform === "MacIntel" && (navigator.maxTouchPoints ?? 0) > 1;
  return isIPhoneIPadIPod || isIPadOSDesktop;
}

export function detectIsChromeIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /CriOS/i.test(navigator.userAgent || "") && detectIsIOS();
}

export function pickSupportedMimeType(candidates: string[]): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  if (typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported query errors
    }
  }
  return "";
}

export function detectRecordingCapabilities(): RecordingCapabilities {
  if (typeof window === "undefined") {
    return {
      isIOS: false,
      isChromeIOS: false,
      isMobile: false,
      supportsMediaRecorder: false,
      supportsDisplayMedia: false,
      supportsCanvasCapture: false,
      preferredVideoMimeType: null,
      preferredAudioMimeType: null,
      recommendedStrategy: null,
    };
  }

  const isIOS = detectIsIOS();
  const isChromeIOS = detectIsChromeIOS();
  const isMobile =
    isIOS || /Android|Mobile|iPhone|iPad/i.test(navigator.userAgent || "");

  const supportsMediaRecorder = typeof MediaRecorder !== "undefined";

  // Never assume iOS supports getDisplayMedia() — WebKit on iOS does not expose tab/screen capture
  const supportsDisplayMedia =
    !isIOS &&
    typeof navigator.mediaDevices !== "undefined" &&
    typeof navigator.mediaDevices.getDisplayMedia === "function";

  const supportsCanvasCapture =
    typeof HTMLCanvasElement !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function";

  const preferredVideoMimeType = supportsMediaRecorder
    ? pickSupportedMimeType(VIDEO_MIME_CANDIDATES)
    : null;

  const preferredAudioMimeType = supportsMediaRecorder
    ? pickSupportedMimeType(AUDIO_MIME_CANDIDATES)
    : null;

  let recommendedStrategy: RecordingStrategy | null = null;
  if (supportsMediaRecorder) {
    if (supportsDisplayMedia) {
      recommendedStrategy = "display-media";
    } else if (supportsCanvasCapture) {
      recommendedStrategy = "app-canvas";
    } else {
      recommendedStrategy = "audio-only";
    }
  }

  return {
    isIOS,
    isChromeIOS,
    isMobile,
    supportsMediaRecorder,
    supportsDisplayMedia,
    supportsCanvasCapture,
    preferredVideoMimeType,
    preferredAudioMimeType,
    recommendedStrategy,
  };
}

export function getExtensionForMimeType(
  mimeType: string,
  audioOnly: boolean
): string {
  const lower = (mimeType || "").toLowerCase();
  if (lower.includes("mp4")) {
    return audioOnly ? "m4a" : "mp4";
  }
  if (lower.includes("webm")) {
    return "webm";
  }
  if (lower.includes("ogg")) {
    return "ogg";
  }
  return audioOnly ? "m4a" : "mp4";
}

export function canShareRecordingFile(file: File): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare === "function") {
    try {
      return navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  }
  return false;
}
