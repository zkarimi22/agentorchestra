"use client";

import { MusicianAgent, ScheduledEvent, VIBE_CHIPS } from "@/lib/orchestra";
import {
  getCachedBrandLogoImage,
  loadBrandLogoImage,
} from "@/components/BrandLogo";

export interface StageRenderSnapshot {
  musicians: MusicianAgent[];
  isPlaying: boolean;
  seconds: number;
  bpm: number;
  activeBeat: number;
  micLockedOn: boolean;
  micExplicitlyMuted: boolean;
  isActivelySpeaking: boolean;
  isProcessingCue: boolean;
  isDucked: boolean;
  interimTranscript: string;
  conductorMessage: string;
  upcomingSchedule: ScheduledEvent[];
  camState: "prompting" | "live" | "denied";
  videoElement: HTMLVideoElement | null;
  inspectedAgent: MusicianAgent | null;
  draftCode: string;
  appLevel: number;
  micLevel: number;
}

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
): void {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let clipped = text;
  while (clipped.length > 1 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  ctx.fillText(`${clipped}…`, x, y);
}

/**
 * Dedicated Strategy B (iPhone / mobile-compatible) real-time canvas renderer.
 *
 * Reproduces the visible Agent Orchestra stage directly from React state at up
 * to 30 FPS (with adaptive throttling on slower mobile devices), completely
 * excluding the recording controls and avoiding expensive DOM screenshot loops
 * or cross-origin canvas tainting.
 */
export class StageCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private getSnapshot: () => StageRenderSnapshot;
  private rafId: number | null = null;
  private running = false;
  private targetFps = 30;
  private lastDrawMs = 0;
  private slowFrameStreak = 0;
  private stream: MediaStream | null = null;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private boundResize: (() => void) | null = null;

  constructor(getSnapshot: () => StageRenderSnapshot) {
    this.getSnapshot = getSnapshot;
    this.canvas = document.createElement("canvas");
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      throw new Error("Could not acquire 2D canvas context for recording.");
    }
    this.ctx = ctx;
    this.sizeToViewport(true);
  }

  /**
   * Matches current viewport aspect ratio and orientation while ensuring even
   * H.264-compatible pixel dimensions (capped at 1280px long edge for mobile RAM/FPS).
   */
  private sizeToViewport(allowResizeCanvas: boolean): void {
    const vw = Math.max(320, window.innerWidth || 390);
    const vh = Math.max(480, window.innerHeight || 844);
    this.lastViewportW = vw;
    this.lastViewportH = vh;

    if (!allowResizeCanvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxLongEdge = 1280;
    const rawW = vw * dpr;
    const rawH = vh * dpr;
    const scale = Math.min(1, maxLongEdge / Math.max(rawW, rawH));

    // H.264 encoders on iOS require even pixel dimensions
    this.canvas.width = makeEven(rawW * scale);
    this.canvas.height = makeEven(rawH * scale);
  }

  start(): MediaStream {
    if (this.running && this.stream) return this.stream;

    // Preload CORS-safe same-origin brand logos for every musician on stage
    const snap = this.getSnapshot();
    for (const m of snap.musicians) {
      void loadBrandLogoImage(m.domain);
    }

    // Lock canvas dimensions at recording start so MediaRecorder encoder stays stable
    this.sizeToViewport(true);

    // Draw an immediate first frame BEFORE captureStream() so frame 0 is never blank
    this.renderFrame(performance.now());

    this.boundResize = () => {
      // Track orientation/viewport updates without mutating MediaRecorder's encoded frame size
      this.sizeToViewport(false);
    };
    window.addEventListener("resize", this.boundResize);
    window.addEventListener("orientationchange", this.boundResize);

    // Capture canvas stream (WebKit-safe fallback if FPS argument throws)
    try {
      this.stream = this.canvas.captureStream(this.targetFps);
    } catch {
      this.stream = this.canvas.captureStream();
    }

    this.running = true;
    this.lastDrawMs = performance.now();

    const loop = (now: number) => {
      if (!this.running) return;
      const minInterval = 1000 / this.targetFps;
      if (now - this.lastDrawMs >= minInterval - 1) {
        const startDraw = performance.now();
        this.renderFrame(now);
        const drawCost = performance.now() - startDraw;

        // Adaptive performance for mobile devices: smoothly drop from 30 -> 24 -> 20 FPS if needed
        if (drawCost > 22) {
          this.slowFrameStreak++;
          if (this.slowFrameStreak >= 10 && this.targetFps > 20) {
            this.targetFps = this.targetFps === 30 ? 24 : 20;
            this.slowFrameStreak = 0;
          }
        } else {
          this.slowFrameStreak = Math.max(0, this.slowFrameStreak - 1);
        }
        this.lastDrawMs = now;
      }
      this.rafId = window.requestAnimationFrame(loop);
    };

    this.rafId = window.requestAnimationFrame(loop);
    return this.stream;
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.boundResize) {
      window.removeEventListener("resize", this.boundResize);
      window.removeEventListener("orientationchange", this.boundResize);
      this.boundResize = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  getDimensions(): { width: number; height: number; fps: number } {
    return {
      width: this.canvas.width,
      height: this.canvas.height,
      fps: this.targetFps,
    };
  }

  private renderFrame(nowMs: number): void {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const snap = this.getSnapshot();

    // Ensure any newly added musicians' logos are fetched same-origin
    for (const m of snap.musicians) {
      if (!getCachedBrandLogoImage(m.domain)) {
        void loadBrandLogoImage(m.domain);
      }
    }

    const isPortrait = H >= W;
    const unit = Math.min(W, H);
    const padX = Math.round(W * 0.045);
    const padTop = Math.round(H * 0.025);

    // 1. Concert-hall obsidian background (#09090b)
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, W, H);

    // Warm overhead gold stage spotlight (reactive subtly to music level)
    const glowAlpha = 0.14 + snap.appLevel * 0.1;
    const spotGrad = ctx.createRadialGradient(
      W * 0.5,
      H * 0.06,
      unit * 0.04,
      W * 0.5,
      H * 0.18,
      unit * 0.68
    );
    spotGrad.addColorStop(0, `rgba(229, 192, 123, ${glowAlpha.toFixed(3)})`);
    spotGrad.addColorStop(1, "rgba(9, 9, 11, 0)");
    ctx.fillStyle = spotGrad;
    ctx.fillRect(0, 0, W, H * 0.65);

    // 2. TOP BAR (deliberately excluding recording controls!)
    const headerH = Math.round(unit * 0.095);
    const headerY = padTop;
    const fontScale = Math.max(0.75, Math.min(1.35, unit / 420));

    // Left status pill: Live / Paused
    const livePillW = Math.round(74 * fontScale);
    const pillH = Math.round(30 * fontScale);
    drawRoundedRectPath(ctx, padX, headerY, livePillW, pillH, pillH / 2);
    ctx.fillStyle = snap.isPlaying
      ? "rgba(52, 211, 153, 0.12)"
      : "rgba(255, 255, 255, 0.08)";
    ctx.fill();
    ctx.strokeStyle = snap.isPlaying
      ? "rgba(52, 211, 153, 0.35)"
      : "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = Math.max(1, fontScale);
    ctx.stroke();

    ctx.fillStyle = snap.isPlaying ? "#a7f3d0" : "#f4f4f5";
    ctx.font = `600 ${Math.round(12 * fontScale)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      snap.isPlaying ? "● LIVE" : "❚❚ PAUSED",
      padX + livePillW / 2,
      headerY + pillH / 2
    );

    // Top-right Time Clock (XX sec)
    const clockW = Math.round(86 * fontScale);
    const clockX = W - padX - clockW;
    drawRoundedRectPath(ctx, clockX, headerY, clockW, pillH, Math.round(12 * fontScale));
    ctx.fillStyle = "rgba(24, 24, 27, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = `600 ${Math.round(15 * fontScale)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.fillText(
      `${snap.seconds} sec`,
      clockX + clockW / 2,
      headerY + pillH / 2
    );

    // Top-right Silent Master BPM Pill + 4-dot visual beat pulse
    const bpmW = Math.round(82 * fontScale);
    const bpmX = clockX - bpmW - Math.round(8 * fontScale);
    drawRoundedRectPath(ctx, bpmX, headerY, bpmW, pillH, Math.round(12 * fontScale));
    ctx.fillStyle = "rgba(24, 24, 27, 0.9)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.stroke();

    ctx.fillStyle = "#f4f4f5";
    ctx.font = `600 ${Math.round(11 * fontScale)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillText(
      `${snap.bpm} BPM`,
      bpmX + bpmW / 2,
      headerY + pillH * 0.36
    );

    // 4-dot silent beat pulse
    const dotSpacing = Math.round(9 * fontScale);
    const dotsStartX = bpmX + bpmW / 2 - (dotSpacing * 3) / 2;
    const dotsY = headerY + pillH * 0.74;
    for (let b = 0; b < 4; b++) {
      const isActive = snap.activeBeat === b;
      ctx.beginPath();
      ctx.arc(
        dotsStartX + b * dotSpacing,
        dotsY,
        isActive ? 2.6 * fontScale : 1.9 * fontScale,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = isActive
        ? b === 0
          ? "#fcd34d"
          : "#e4e4e7"
        : "#3f3f46";
      ctx.fill();
    }

    // 3. WAVE CONDUCT BUTTON ABOVE WEBCAM
    const centerX = W / 2;
    const waveY = headerY + headerH + Math.round(H * 0.015);
    const waveW = Math.round(118 * fontScale);
    const waveH = Math.round(34 * fontScale);
    const waveX = centerX - waveW / 2;

    drawRoundedRectPath(ctx, waveX, waveY, waveW, waveH, waveH / 2);
    if (snap.micLockedOn) {
      ctx.fillStyle = "rgba(52, 211, 153, 0.16)";
      ctx.strokeStyle = "rgba(52, 211, 153, 0.7)";
    } else if (snap.micExplicitlyMuted) {
      ctx.fillStyle = "rgba(244, 63, 94, 0.2)";
      ctx.strokeStyle = "rgba(244, 63, 94, 0.75)";
    } else {
      ctx.fillStyle = "rgba(24, 24, 27, 0.92)";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    }
    ctx.lineWidth = Math.max(1.2, 1.2 * fontScale);
    ctx.fill();
    ctx.stroke();

    // Animated soundwave bars inside Conduct button
    const barHeights = [0.45, 0.9, 0.65, 1, 0.6, 0.85, 0.4];
    const barStartX = waveX + Math.round(14 * fontScale);
    const barGap = Math.round(4.5 * fontScale);
    for (let i = 0; i < barHeights.length; i++) {
      const phase = nowMs * 0.009 + i * 0.7;
      const anim = snap.micLockedOn
        ? 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(phase)) + snap.micLevel * 0.35
        : 0.75;
      const bh = Math.min(waveH * 0.55, barHeights[i] * 14 * fontScale * anim);
      ctx.fillStyle = snap.micLockedOn
        ? snap.isActivelySpeaking
          ? "#fcd34d"
          : "#6ee7b7"
        : snap.micExplicitlyMuted
          ? "#fb7185"
          : "#d4d4d8";
      drawRoundedRectPath(
        ctx,
        barStartX + i * barGap,
        waveY + (waveH - bh) / 2,
        Math.max(2, 2.2 * fontScale),
        bh,
        2
      );
      ctx.fill();
    }

    const waveLabel = snap.micLockedOn
      ? snap.isProcessingCue
        ? "SYNCING"
        : snap.isActivelySpeaking
          ? "HEARING"
          : "MIC ON"
      : snap.micExplicitlyMuted
        ? "MIC OFF"
        : "CONDUCT";
    ctx.fillStyle = snap.micLockedOn
      ? "#a7f3d0"
      : snap.micExplicitlyMuted
        ? "#fda4af"
        : "#e4e4e7";
    ctx.font = `600 ${Math.round(10.5 * fontScale)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillText(waveLabel, barStartX + barHeights.length * barGap + Math.round(7 * fontScale), waveY + waveH / 2);

    // 4. SQUARE WEBCAM WITH SMOOTHENED BORDER RADIUS
    const camSize = Math.round(
      isPortrait ? Math.min(W * 0.32, H * 0.185) : Math.min(W * 0.19, H * 0.25)
    );
    const camX = centerX - camSize / 2;
    const camY = waveY + waveH + Math.round(12 * fontScale);
    const camRadius = Math.round(camSize * 0.22);

    ctx.save();
    drawRoundedRectPath(ctx, camX, camY, camSize, camSize, camRadius);
    ctx.clip();

    const videoEl = snap.videoElement;
    if (
      snap.camState === "live" &&
      videoEl &&
      videoEl.readyState >= 2 &&
      videoEl.videoWidth > 0 &&
      videoEl.videoHeight > 0
    ) {
      // Draw center-cropped mirrored webcam frame (matching `-scale-x-100 object-cover`)
      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      const side = Math.min(vw, vh);
      const sx = (vw - side) / 2;
      const sy = (vh - side) / 2;

      ctx.translate(camX + camSize, camY);
      ctx.scale(-1, 1);
      ctx.drawImage(videoEl, sx, sy, side, side, 0, 0, camSize, camSize);
    } else {
      const fallbackGrad = ctx.createLinearGradient(
        camX,
        camY,
        camX,
        camY + camSize
      );
      fallbackGrad.addColorStop(0, "#18181b");
      fallbackGrad.addColorStop(1, "#09090b");
      ctx.fillStyle = fallbackGrad;
      ctx.fillRect(camX, camY, camSize, camSize);

      ctx.fillStyle = "#71717a";
      ctx.font = `500 ${Math.round(11 * fontScale)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(
        snap.camState === "prompting" ? "ALLOW CAM" : "CAM OFF",
        camX + camSize / 2,
        camY + camSize / 2
      );
    }
    ctx.restore();

    // Webcam glowing border
    drawRoundedRectPath(ctx, camX, camY, camSize, camSize, camRadius);
    ctx.lineWidth = Math.max(2, 2 * fontScale);
    ctx.strokeStyle = snap.micLockedOn
      ? snap.isActivelySpeaking
        ? "#fcd34d"
        : "rgba(52, 211, 153, 0.75)"
      : snap.micExplicitlyMuted
        ? "rgba(244, 63, 94, 0.55)"
        : "rgba(255, 255, 255, 0.22)";
    ctx.stroke();

    // "CONDUCTOR" pill badge at bottom of webcam
    const badgeW = Math.round(camSize * 0.62);
    const badgeH = Math.round(18 * fontScale);
    const badgeX = centerX - badgeW / 2;
    const badgeY = camY + camSize - badgeH - Math.round(6 * fontScale);
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.62)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#e4e4e7";
    ctx.font = `600 ${Math.round(8.5 * fontScale)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("CONDUCTOR", centerX, badgeY + badgeH / 2);

    // 5. LIVE TRANSCRIPT OR CONDUCTOR MESSAGE
    const msgY = camY + camSize + Math.round(18 * fontScale);
    const displayMsg = snap.interimTranscript
      ? `“${snap.interimTranscript}”`
      : snap.conductorMessage;
    ctx.fillStyle = snap.interimTranscript ? "#fde68a" : "#a1a1aa";
    ctx.font = `${snap.interimTranscript ? 600 : 400} ${Math.round(11.5 * fontScale)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    drawTruncatedText(ctx, displayMsg, centerX, msgY, W - padX * 2);

    // 6. VIBE CHIPS STRIP (compact row mirroring stage)
    const chipsY = msgY + Math.round(14 * fontScale);
    const chipH = Math.round(22 * fontScale);
    ctx.font = `500 ${Math.round(10 * fontScale)}px Inter, system-ui, sans-serif`;
    const visibleChips = VIBE_CHIPS.slice(0, isPortrait ? 4 : 6);
    const chipWidths = visibleChips.map(
      (c) => Math.round(ctx.measureText(c.label).width + 18 * fontScale)
    );
    const chipGap = Math.round(6 * fontScale);
    const totalChipW =
      chipWidths.reduce((a, b) => a + b, 0) +
      chipGap * (visibleChips.length - 1);
    let chipCurX = centerX - totalChipW / 2;

    for (let i = 0; i < visibleChips.length; i++) {
      const cw = chipWidths[i];
      drawRoundedRectPath(ctx, chipCurX, chipsY, cw, chipH, chipH / 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#d4d4d8";
      ctx.textAlign = "center";
      ctx.fillText(visibleChips[i].label, chipCurX + cw / 2, chipsY + chipH / 2);
      chipCurX += cw + chipGap;
    }

    // 7. UPCOMING SCHEDULED CUE BADGES (if any)
    let stageStartY = chipsY + chipH + Math.round(16 * fontScale);
    if (snap.upcomingSchedule.length > 0) {
      const ev = snap.upcomingSchedule[0];
      const cueText = `@${ev.triggerSecond}s ${ev.description}`;
      const cueW = Math.min(
        W - padX * 2,
        Math.round(ctx.measureText(cueText).width + 24 * fontScale)
      );
      const cueH = Math.round(20 * fontScale);
      drawRoundedRectPath(ctx, centerX - cueW / 2, stageStartY, cueW, cueH, cueH / 2);
      ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
      ctx.fill();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
      ctx.stroke();
      ctx.fillStyle = "#fde68a";
      ctx.font = `500 ${Math.round(10 * fontScale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      drawTruncatedText(ctx, cueText, centerX, stageStartY + cueH / 2, cueW - 12);
      stageStartY += cueH + Math.round(12 * fontScale);
    }

    // 8. ORCHESTRA SEATING FORMATION: U-SHAPE AROUND WEBCAM
    const anySolo = snap.musicians.some((m) => m.solo && m.active);
    const isAudible = (m: MusicianAgent) => {
      if (!m.active || !snap.isPlaying) return false;
      if (anySolo) return m.solo;
      return !m.muted;
    };

    const outerArc = snap.musicians.slice(0, 5);
    const innerArc = snap.musicians.slice(5, 9);

    const stageW = Math.min(W - padX * 2, isPortrait ? W * 0.94 : W * 0.78);
    const cardSize = Math.round(
      Math.min(
        (stageW / 5) * 0.82,
        isPortrait ? unit * 0.145 : unit * 0.155
      )
    );

    // Subtle decorative orchestral arc guide line
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(
      centerX,
      stageStartY + cardSize * 0.15,
      stageW * 0.46,
      cardSize * 1.45,
      0,
      0.08 * Math.PI,
      0.92 * Math.PI
    );
    ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    ctx.lineWidth = Math.max(1, fontScale);
    ctx.stroke();
    ctx.restore();

    // Row 1: 5-seat U-arc
    const outerLift = isPortrait ? cardSize * 0.62 : cardSize * 0.88;
    const outerYCurve = [
      -outerLift, // 0: Top-left (GPT-6 Luna)
      -outerLift * 0.28, // 1: Mid-left (Sonnet 5.5)
      outerLift * 0.18, // 2: Bottom-center (Gemini 3 Pro)
      -outerLift * 0.28, // 3: Mid-right (Grok 4)
      -outerLift, // 4: Top-right (Llama 4)
    ];

    const row1BaseY = stageStartY + outerLift + Math.round(6 * fontScale);
    const colStep = stageW / Math.max(1, outerArc.length);
    const row1Left = centerX - stageW / 2;

    outerArc.forEach((m, idx) => {
      const cx = row1Left + colStep * (idx + 0.5);
      const cy = row1BaseY + (outerYCurve[idx] ?? 0);
      this.drawMusicianCard(
        ctx,
        m,
        cx,
        cy,
        cardSize,
        fontScale,
        isAudible(m),
        snap.isDucked,
        snap.appLevel,
        nowMs
      );
    });

    // Row 2: up to 4 seats closer together in a tighter concentric arc
    if (innerArc.length > 0) {
      const row2BaseY =
        row1BaseY +
        outerLift * 0.18 +
        cardSize +
        Math.round(52 * fontScale);
      const innerSpacing = cardSize * (isPortrait ? 1.32 : 1.48);
      const innerTotalW = innerSpacing * (innerArc.length - 1);

      innerArc.forEach((m, idx) => {
        const cx = centerX - innerTotalW / 2 + idx * innerSpacing;
        let curveOffset = 0;
        if (innerArc.length === 3) {
          curveOffset = idx === 1 ? cardSize * 0.18 : -cardSize * 0.08;
        } else if (innerArc.length >= 4) {
          curveOffset =
            idx === 0 || idx === innerArc.length - 1
              ? -cardSize * 0.16
              : cardSize * 0.14;
        }
        this.drawMusicianCard(
          ctx,
          m,
          cx,
          row2BaseY + curveOffset,
          cardSize,
          fontScale,
          isAudible(m),
          snap.isDucked,
          snap.appLevel,
          nowMs
        );
      });
    }

    // 9. OPTIONAL STRUDEL CODE INSPECTOR MODAL (if open during demo)
    if (snap.inspectedAgent) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
      ctx.fillRect(0, 0, W, H);

      const modalW = Math.min(W - padX * 2, Math.round(440 * fontScale));
      const modalH = Math.round(240 * fontScale);
      const mx = centerX - modalW / 2;
      const my = H / 2 - modalH / 2;

      drawRoundedRectPath(ctx, mx, my, modalW, modalH, Math.round(22 * fontScale));
      ctx.fillStyle = "#09090b";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = Math.max(1.2, fontScale);
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#a1a1aa";
      ctx.font = `500 ${Math.round(11 * fontScale)}px Inter, sans-serif`;
      ctx.fillText(
        `${snap.inspectedAgent.modelName} (${snap.inspectedAgent.openRouterModel})`,
        mx + Math.round(18 * fontScale),
        my + Math.round(26 * fontScale)
      );

      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${Math.round(18 * fontScale)}px Oswald, sans-serif`;
      ctx.fillText(
        `${snap.inspectedAgent.instrument} — STRUDEL PATTERN`,
        mx + Math.round(18 * fontScale),
        my + Math.round(50 * fontScale)
      );

      const codeBoxX = mx + Math.round(16 * fontScale);
      const codeBoxY = my + Math.round(66 * fontScale);
      const codeBoxW = modalW - Math.round(32 * fontScale);
      const codeBoxH = modalH - Math.round(86 * fontScale);
      drawRoundedRectPath(ctx, codeBoxX, codeBoxY, codeBoxW, codeBoxH, Math.round(12 * fontScale));
      ctx.fillStyle = "#18181b";
      ctx.fill();

      ctx.fillStyle = "#fef3c7";
      ctx.font = `400 ${Math.round(10.5 * fontScale)}px "JetBrains Mono", monospace`;
      const lines = (snap.draftCode || snap.inspectedAgent.strudelCode).split("\n").slice(0, 7);
      lines.forEach((line, li) => {
        drawTruncatedText(
          ctx,
          line,
          codeBoxX + Math.round(10 * fontScale),
          codeBoxY + Math.round((18 + li * 16) * fontScale),
          codeBoxW - Math.round(20 * fontScale)
        );
      });
    }
  }

  private drawMusicianCard(
    ctx: CanvasRenderingContext2D,
    musician: MusicianAgent,
    cx: number,
    topY: number,
    size: number,
    fontScale: number,
    audible: boolean,
    isDucked: boolean,
    appLevel: number,
    nowMs: number
  ): void {
    const x = cx - size / 2;
    const y = topY;
    const radius = Math.round(size * 0.28);

    ctx.save();
    if (!audible && !musician.solo) {
      ctx.globalAlpha = 0.48;
    }

    // Card background
    drawRoundedRectPath(ctx, x, y, size, size, radius);
    ctx.fillStyle = audible ? "rgba(24, 24, 27, 0.94)" : "rgba(9, 9, 11, 0.88)";
    ctx.fill();

    // Active ambient accent glow synced subtly to music + pulse
    if (audible) {
      ctx.save();
      drawRoundedRectPath(ctx, x, y, size, size, radius);
      ctx.clip();
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.003);
      const alpha = isDucked ? 0.14 : 0.2 + pulse * 0.1 + appLevel * 0.18;
      const g = ctx.createRadialGradient(
        cx,
        y + size * 0.45,
        size * 0.05,
        cx,
        y + size * 0.45,
        size * 0.72
      );
      g.addColorStop(0, `${musician.accentColor}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, size, size);
      ctx.restore();
    }

    // Border
    drawRoundedRectPath(ctx, x, y, size, size, radius);
    ctx.lineWidth = musician.solo ? Math.max(2, 2 * fontScale) : Math.max(1, fontScale);
    ctx.strokeStyle = musician.solo
      ? "rgba(252, 211, 77, 0.85)"
      : audible
        ? "rgba(255, 255, 255, 0.28)"
        : "rgba(255, 255, 255, 0.12)";
    ctx.stroke();

    // Active dot or SOLO pill
    if (musician.solo) {
      const sw = Math.round(26 * fontScale);
      const sh = Math.round(11 * fontScale);
      drawRoundedRectPath(ctx, x + 5 * fontScale, y + 5 * fontScale, sw, sh, sh / 2);
      ctx.fillStyle = "#fcd34d";
      ctx.fill();
      ctx.fillStyle = "#09090b";
      ctx.font = `700 ${Math.round(7.5 * fontScale)}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SOLO", x + 5 * fontScale + sw / 2, y + 5 * fontScale + sh / 2);
    } else {
      ctx.beginPath();
      ctx.arc(
        x + 8 * fontScale,
        y + 8 * fontScale,
        Math.max(2.5, 2.8 * fontScale),
        0,
        Math.PI * 2
      );
      ctx.fillStyle = audible ? "#34d399" : "#3f3f46";
      ctx.fill();
    }

    // Same-origin Brandfetch logo (or clean monogram fallback)
    const logoSize = Math.round(size * 0.48);
    const logoImg = getCachedBrandLogoImage(musician.domain);
    if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
      const aspect = logoImg.naturalWidth / logoImg.naturalHeight;
      let drawW = logoSize;
      let drawH = logoSize;
      if (aspect > 1) {
        drawH = logoSize / aspect;
      } else {
        drawW = logoSize * aspect;
      }
      ctx.drawImage(
        logoImg,
        cx - drawW / 2,
        y + (size - drawH) / 2,
        drawW,
        drawH
      );
    } else {
      ctx.fillStyle = "#f4f4f5";
      ctx.font = `700 ${Math.round(size * 0.28)}px Oswald, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(musician.provider.slice(0, 2).toUpperCase(), cx, y + size / 2);
    }

    ctx.restore();

    // Model name (smaller) + INSTRUMENT (larger uppercase Oswald) below card
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#a1a1aa";
    ctx.font = `500 ${Math.round(9.5 * fontScale)}px Inter, system-ui, sans-serif`;
    drawTruncatedText(
      ctx,
      musician.modelName,
      cx,
      y + size + Math.round(6 * fontScale),
      size * 1.35
    );

    ctx.fillStyle = audible ? "#ffffff" : "#71717a";
    ctx.font = `600 ${Math.round(12.5 * fontScale)}px Oswald, sans-serif`;
    drawTruncatedText(
      ctx,
      musician.instrument.toUpperCase(),
      cx,
      y + size + Math.round(19 * fontScale),
      size * 1.4
    );
  }
}
