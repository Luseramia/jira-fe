import { CommonModule } from '@angular/common';
import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { MailTrackingComponent } from './mail-tracking/mail-tracking.component';
import { MainMergesComponent } from './main-merges/main-merges.component';
import { UatVerdictsComponent } from './uat/uat-verdicts.component';

type Tab = 'uat' | 'mail' | 'merge';

/** แท็บจาก URL hash (#uat / #mail / #merge) — ไม่รู้จัก = UAT */
const tabFromHash = (): Tab =>
  window.location.hash === '#mail' ? 'mail' : window.location.hash === '#merge' ? 'merge' : 'uat';

const PALETTE = ['#ffffff', '#67e8f9', '#f0abfc', '#fde68a', '#6ee7b7', '#a5f3fc', '#fda4af'] as const;

interface MeteorPalette {
  tail: string;
  head: string;
  colorKey: string;
}

const METEOR_PALETTES: MeteorPalette[] = [
  { tail: 'rgba(103,232,249,.9)', head: '#ffffff', colorKey: '#67e8f9' },
  { tail: 'rgba(240,171,252,.88)', head: '#fdf4ff', colorKey: '#f0abfc' },
  { tail: 'rgba(110,231,183,.86)', head: '#a5f3fc', colorKey: '#6ee7b7' },
  { tail: 'rgba(253,230,138,.88)', head: '#fffbeb', colorKey: '#fde68a' },
  { tail: 'rgba(165,243,252,.88)', head: '#fda4af', colorKey: '#fda4af' },
];

interface CanvasStar {
  xPct: number;
  yPct: number;
  size: number;
  phase: number;
  speed: number;
  color: string;
}

interface CanvasMeteor {
  x: number;
  y: number;
  angleRad: number;
  cos: number;
  sin: number;
  length: number;
  progress: number;
  travelMax: number;
  speed: number;
  cooldown: number;
  palette: MeteorPalette;
  twinklePhase: number;
}

interface CanvasSnowflake {
  x: number;
  y: number;
  size: number;
  vy: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  rot: number;
  vRot: number;
  alpha: number;
  spriteKey: string;
}

interface PointerSpark {
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  rotDir: number;
  life: number;
  kind: 'star' | 'flake' | 'dot';
  spriteKey: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, MailTrackingComponent, MainMergesComponent, UatVerdictsComponent],
  template: `
    <div class="app-shell">
      <!-- ── GPU-COMPOSITED AURORA SKY (NO filter:blur(), NO mix-blend-mode) ── -->
      <div class="holo-ambience" aria-hidden="true">
        <div class="aurora-ribbon ribbon-1"></div>
        <div class="aurora-ribbon ribbon-2"></div>
        <div class="aurora-ribbon ribbon-3"></div>

        <span class="ambient-blob blob-cyan"></span>
        <span class="ambient-blob blob-pink"></span>
        <span class="ambient-blob blob-mint"></span>
        <span class="ambient-blob blob-gold"></span>

        <!-- Background GPU Canvas: 30 Diamond Stars + 15 Shooting Crystal Meteors -->
        <canvas #bgCanvas class="bg-fx-canvas"></canvas>

        <!-- Flying Holographic Santa Sleigh (pure transform3d + opacity) -->
        <div class="santa-sleigh">
          <span class="sleigh-trail">✦ ❄️ ✨ 💎 ✦</span>
          <span class="sleigh-icons">🦌🦌🛷🎅🎁</span>
        </div>
      </div>

      <!-- ── FROZEN PALACE TOPBAR WITH FAIRY LIGHTS & ICICLES ── -->
      <div class="topbar-wrap">
        <div class="fairy-wire" aria-hidden="true">
          <span *ngFor="let b of fairyBulbs; let idx = index"
                class="fairy-bulb"
                [class.odd]="idx % 2 === 1"
                [style.--bulb]="b"></span>
        </div>

        <header class="topbar">
          <span class="snow-cap" aria-hidden="true"></span>

          <div class="brand">
            <span class="brand-mark fx-holo" aria-hidden="true">
              <span class="orbit-spark">✦</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="2" x2="12" y2="22"/>
                <line x1="3.3" y1="7" x2="20.7" y2="17"/>
                <line x1="20.7" y1="7" x2="3.3" y2="17"/>
                <polygon points="12,6.5 14.2,9.8 17.5,12 14.2,14.2 12,17.5 9.8,14.2 6.5,12 9.8,9.8" fill="currentColor" stroke="none"/>
              </svg>
            </span>
            <span class="brand-copy">
              <strong class="fx-text">❄️ Jira Due ✦</strong>
              <small>🎄 UAT &amp; Mail Crystal Palace ✨</small>
            </span>
          </div>

          <nav class="tabs" aria-label="เมนูหลัก">
            <button class="tab" [class.active]="tab === 'uat'" [class.fx-shine]="tab === 'uat'" [attr.aria-current]="tab === 'uat' ? 'page' : null"
                    (click)="open('uat')">❄️ UAT อนุมัติ</button>
            <button class="tab" [class.active]="tab === 'mail'" [class.fx-shine]="tab === 'mail'" [attr.aria-current]="tab === 'mail' ? 'page' : null"
                    (click)="open('mail')">🎄 Track Mail</button>
            <button class="tab" [class.active]="tab === 'merge'" [class.fx-shine]="tab === 'merge'" [attr.aria-current]="tab === 'merge' ? 'page' : null"
                    (click)="open('merge')">🎁 Merge เข้า main</button>
          </nav>

          <span class="workspace-label fx-shine">💎 Jira &amp; Mail ❄️</span>
        </header>

        <div class="icicle-fringe" aria-hidden="true">
          <span *ngFor="let h of icicleHeights; let idx = index"
                class="icicle"
                [style.height.px]="h"
                [style.animation-delay]="(idx * -0.35) + 's'"></span>
        </div>
      </div>

      <app-uat-verdicts *ngIf="tab === 'uat'"></app-uat-verdicts>
      <app-mail-tracking *ngIf="tab === 'mail'"></app-mail-tracking>
      <app-main-merges *ngIf="tab === 'merge'"></app-main-merges>

      <!-- Foreground GPU Canvas: 44 Crystal Snowflakes + Cursor Aura + Pointer Burst Trail -->
      <canvas #fgCanvas class="fg-fx-canvas" aria-hidden="true"></canvas>
    </div>
  `,
  styles: [
    `
      .app-shell { position: relative; min-height: 100vh; padding: 26px 0 48px; overflow: hidden; isolation: isolate; }

      /* ── GPU-COMPOSITED AURORA CURTAINS (feathered gradients, zero CSS blur filter!) ── */
      .holo-ambience { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; contain: strict; }
      .bg-fx-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
      .fg-fx-canvas { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 80; pointer-events: none; }

      .aurora-ribbon {
        position: absolute;
        left: -18%;
        right: -18%;
        height: 440px;
        pointer-events: none;
        will-change: transform;
      }
      .ribbon-1 {
        top: -130px;
        background:
          radial-gradient(45% 48% at 26% 50%, rgba(103,232,249,.36) 0%, rgba(103,232,249,.12) 52%, transparent 78%),
          radial-gradient(45% 48% at 54% 48%, rgba(110,231,183,.3) 0%, rgba(110,231,183,.1) 52%, transparent 78%),
          radial-gradient(45% 48% at 78% 52%, rgba(240,171,252,.36) 0%, rgba(240,171,252,.12) 52%, transparent 78%);
        animation: aurora-sway-1 13s ease-in-out infinite alternate;
      }
      .ribbon-2 {
        top: 90px;
        background:
          radial-gradient(46% 48% at 28% 50%, rgba(240,171,252,.3) 0%, rgba(240,171,252,.09) 54%, transparent 78%),
          radial-gradient(48% 50% at 58% 50%, rgba(103,232,249,.34) 0%, rgba(103,232,249,.1) 54%, transparent 78%),
          radial-gradient(42% 46% at 82% 48%, rgba(253,230,138,.24) 0%, rgba(253,230,138,.07) 52%, transparent 78%);
        animation: aurora-sway-2 16s ease-in-out infinite alternate;
      }
      .ribbon-3 {
        bottom: -150px;
        background:
          radial-gradient(46% 48% at 28% 50%, rgba(110,231,183,.26) 0%, transparent 76%),
          radial-gradient(48% 50% at 62% 50%, rgba(165,243,252,.3) 0%, transparent 76%),
          radial-gradient(44% 48% at 84% 50%, rgba(232,121,249,.26) 0%, transparent 76%);
        animation: aurora-sway-1 18s ease-in-out infinite alternate-reverse;
      }
      @keyframes aurora-sway-1 {
        0% { transform: translate3d(-5%, 0, 0) scaleY(.94) rotate(-2.5deg); }
        100% { transform: translate3d(5%, 20px, 0) scaleY(1.16) rotate(2.5deg); }
      }
      @keyframes aurora-sway-2 {
        0% { transform: translate3d(6%, -12px, 0) scaleY(1.12) rotate(2deg); }
        100% { transform: translate3d(-6%, 16px, 0) scaleY(.9) rotate(-3deg); }
      }

      .ambient-blob { position: absolute; width: 640px; height: 640px; border-radius: 50%; will-change: transform; animation: ambient-blob-drift 20s ease-in-out infinite; }
      .blob-cyan { top: -210px; right: -120px; background: radial-gradient(circle, rgba(103,232,249,.34), transparent 68%); }
      .blob-pink { top: -150px; left: -170px; background: radial-gradient(circle, rgba(240,171,252,.3), transparent 68%); animation-delay: -6s; }
      .blob-mint { top: 38%; right: -220px; background: radial-gradient(circle, rgba(110,231,183,.26), transparent 68%); animation-delay: -11s; }
      .blob-gold { bottom: -240px; left: -110px; background: radial-gradient(circle, rgba(253,230,138,.22), transparent 68%); animation-delay: -4s; }
      @keyframes ambient-blob-drift {
        0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
        33% { transform: translate3d(44px, -32px, 0) scale(1.06); }
        66% { transform: translate3d(-32px, 24px, 0) scale(.95); }
      }

      /* Flying Santa Sleigh — pure compositor transform3d + opacity */
      .santa-sleigh {
        position: absolute;
        top: 118px;
        left: -260px;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        font-size: 20px;
        white-space: nowrap;
        text-shadow: 0 0 12px rgba(103,232,249,.95), 0 0 22px rgba(240,171,252,.8);
        will-change: transform, opacity;
        animation: santa-fly-across 20s linear infinite;
      }
      .sleigh-trail {
        font-size: 14px;
        color: #fde68a;
        letter-spacing: 3px;
        animation: sleigh-twinkle .65s ease-in-out infinite alternate;
      }
      @keyframes sleigh-twinkle {
        from { opacity: .45; transform: scale(.85); }
        to { opacity: 1; transform: scale(1.15); }
      }
      @keyframes santa-fly-across {
        0% { transform: translate3d(0, 16px, 0) rotate(-3deg); opacity: 0; }
        6% { opacity: .95; }
        45% { transform: translate3d(62vw, -22px, 0) rotate(2deg); opacity: .95; }
        92% { opacity: .95; }
        100% { transform: translate3d(130vw, 10px, 0) rotate(-2deg); opacity: 0; }
      }

      /* ── TOPBAR WRAP + FAIRY LIGHTS + ICICLES (pure opacity + scale, zero filter animation) ── */
      .topbar-wrap {
        position: relative;
        z-index: 2;
        max-width: 1256px;
        margin: 0 auto;
      }
      .fairy-wire {
        display: flex;
        justify-content: space-around;
        align-items: flex-start;
        padding: 0 26px;
        margin-bottom: -5px;
        position: relative;
        z-index: 3;
        pointer-events: none;
      }
      .fairy-bulb {
        position: relative;
        width: 11px;
        height: 15px;
        border-radius: 50% 50% 55% 55%;
        background: radial-gradient(circle at 35% 35%, #fff 0%, var(--bulb) 55%);
        box-shadow: 0 0 10px var(--bulb), 0 0 22px var(--bulb);
        will-change: transform, opacity;
        animation: bulb-twinkle-a 1.15s ease-in-out infinite;
      }
      .fairy-bulb::before {
        content: '';
        position: absolute;
        top: -5px;
        left: 3px;
        width: 5px;
        height: 5px;
        border-radius: 2px 2px 0 0;
        background: #cbd5e1;
      }
      .fairy-bulb.odd { animation-name: bulb-twinkle-b; }
      @keyframes bulb-twinkle-a {
        0%, 100% { opacity: 1; transform: scale3d(1.16, 1.16, 1); }
        50% { opacity: .42; transform: scale3d(.86, .86, 1); }
      }
      @keyframes bulb-twinkle-b {
        0%, 100% { opacity: .42; transform: scale3d(.86, .86, 1); }
        50% { opacity: 1; transform: scale3d(1.16, 1.16, 1); }
      }

      .topbar {
        position: relative;
        display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 20px;
        min-height: 86px; padding: 14px 20px;
        border: 2px solid transparent; border-radius: 28px;
        background:
          radial-gradient(circle at 12% 20%, rgba(255,255,255,.32) 0 1.5px, transparent 2.5px) padding-box,
          radial-gradient(circle at 48% 82%, rgba(165,243,252,.45) 0 1.5px, transparent 2.5px) padding-box,
          radial-gradient(circle at 84% 28%, rgba(240,171,252,.45) 0 2px, transparent 3px) padding-box,
          linear-gradient(125deg, rgba(12, 39, 78, .86), rgba(28, 32, 92, .84) 48%, rgba(10, 62, 78, .88)) padding-box,
          linear-gradient(110deg, #ffffff, #67e8f9 22%, #f0abfc 48%, #fde68a 72%, #6ee7b7 90%, #ffffff) border-box;
        box-shadow:
          inset 0 2px 12px rgba(255,255,255,.45),
          inset 0 -2px 16px rgba(103,232,249,.28),
          0 0 28px rgba(103,232,249,.45),
          0 0 56px rgba(240,171,252,.28),
          0 18px 46px -16px rgba(2, 8, 24, .85);
        backdrop-filter: blur(16px);
      }
      .snow-cap {
        position: absolute;
        top: -5px;
        left: 26px;
        right: 26px;
        height: 9px;
        border-radius: 999px;
        background: linear-gradient(180deg, #ffffff 0%, #e0f2fe 65%, rgba(165,243,252,0) 100%);
        box-shadow: 0 0 10px rgba(255,255,255,.85);
        pointer-events: none;
      }

      /* Hanging Crystal Icicles — static translucent shard, opacity-only shimmer */
      .icicle-fringe {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        padding: 0 28px;
        margin-top: -2px;
        pointer-events: none;
      }
      .icicle {
        width: 7px;
        background: linear-gradient(180deg, #ffffff 0%, rgba(165,243,252,.85) 54%, rgba(240,171,252,.42) 86%, transparent 100%);
        clip-path: polygon(0 0, 100% 0, 50% 100%);
        will-change: opacity;
        animation: icicle-shimmer 2.4s ease-in-out infinite alternate;
      }
      @keyframes icicle-shimmer {
        from { opacity: .55; }
        to { opacity: 1; }
      }

      .brand { display: flex; align-items: center; gap: 13px; min-width: 0; }
      .brand-mark {
        position: relative;
        display: grid; place-items: center;
        width: 50px; height: 50px; flex: 0 0 50px;
        color: #041830;
        border-radius: 17px;
        background: linear-gradient(125deg, #ffffff, #67e8f9, #f0abfc, #fde68a, #6ee7b7, #67e8f9);
        box-shadow:
          0 0 0 3px rgba(255,255,255,.65),
          0 0 24px rgba(103,232,249,.9),
          0 0 42px rgba(240,171,252,.65),
          inset 0 0 10px #fff;
      }
      .brand-mark svg { width: 27px; height: 27px; will-change: transform; animation: spin-slow 14s linear infinite; }
      .orbit-spark {
        position: absolute;
        top: -8px;
        right: -7px;
        font-size: 15px;
        color: #fde047;
        text-shadow: 0 0 8px #fff, 0 0 14px #fde047;
        will-change: transform, opacity;
        animation: tab-glint 1.2s ease-in-out infinite alternate;
      }
      @keyframes spin-slow { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

      .brand-copy { display: flex; flex-direction: column; line-height: 1.2; white-space: nowrap; }
      .brand-copy strong {
        font: 700 23px var(--font-display);
        background: linear-gradient(90deg, #ffffff, #67e8f9, #f0abfc, #fde68a, #6ee7b7, #ffffff);
        -webkit-background-clip: text;
        background-clip: text;
        -webkit-text-fill-color: transparent;
      }
      .brand-copy small { font-size: 12.5px; color: #bae6fd; text-shadow: 0 0 10px rgba(103,232,249,.65); font-weight: 600; }

      .tabs {
        display: flex;
        gap: 7px; padding: 6px; border-radius: 999px;
        background: rgba(6, 22, 48, .72);
        border: 1.5px solid rgba(165, 243, 252, .55);
        box-shadow: inset 0 0 16px rgba(103,232,249,.22), 0 0 18px rgba(103,232,249,.25);
      }
      .tab {
        position: relative;
        min-height: 44px; padding: 0 20px; border: 1.5px solid transparent; border-radius: 999px;
        background: transparent; color: #e0f2fe; font: 700 14px var(--font-body);
        white-space: nowrap; cursor: pointer;
        transition: transform .18s ease, box-shadow .18s ease, background .18s ease;
      }
      .tab:hover:not(.active) {
        background: rgba(103, 232, 249, .18);
        border-color: rgba(165, 243, 252, .45);
        box-shadow: 0 0 16px rgba(103,232,249,.35);
      }
      .tab.active {
        color: #04152d;
        border-color: #ffffff;
        background:
          radial-gradient(circle at 14% 26%, #fff 0 2px, transparent 3px),
          radial-gradient(circle at 88% 72%, #fff 0 1.5px, transparent 2.5px),
          linear-gradient(120deg, #e0f2fe 0%, #67e8f9 30%, #f0abfc 64%, #fde68a 96%);
        box-shadow:
          inset 0 2px 4px #fff,
          0 0 20px rgba(103,232,249,.85),
          0 0 36px rgba(240,171,252,.6);
        text-shadow: 0 1px 0 rgba(255,255,255,.75);
      }
      .tab.active::before {
        content: '✦';
        position: absolute; top: 4px; right: 9px;
        color: #ffffff; font-size: 11px; line-height: 1;
        text-shadow: 0 0 6px #fff, 0 0 12px #0284c7;
        animation: tab-glint 1.3s ease-in-out infinite alternate;
        pointer-events: none;
      }
      .tab:focus-visible { outline: 2px solid #67e8f9; outline-offset: 3px; }

      .workspace-label {
        justify-self: end;
        padding: 9px 16px;
        border: 1.5px solid rgba(255,255,255,.8);
        border-radius: 999px;
        background: linear-gradient(120deg, rgba(103,232,249,.28), rgba(240,171,252,.28), rgba(253,230,138,.25));
        color: #ffffff;
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
        box-shadow: 0 0 18px rgba(103,232,249,.5), inset 0 1px 0 rgba(255,255,255,.75);
        text-shadow: 0 0 10px rgba(103,232,249,.9);
      }

      @keyframes tab-glint { from { opacity: .5; transform: rotate(-22deg) scale(.75); } to { opacity: 1; transform: rotate(22deg) scale(1.3); } }
      app-uat-verdicts, app-mail-tracking, app-main-merges { display: block; position: relative; z-index: 1; }

      @media (prefers-reduced-motion: reduce) {
        .holo-ambience, .fg-fx-canvas { display: none; }
        .tab.active::before, .fairy-bulb, .icicle, .brand-mark svg { animation: none; }
      }
      @media (max-width: 1320px) {
        .topbar-wrap { margin: 0 16px; }
      }
      @media (max-width: 900px) {
        .topbar { grid-template-columns: 1fr auto; }
        .tabs { grid-column: 1 / -1; grid-row: 2; justify-self: stretch; }
        .tab { flex: 1; }
      }
      @media (max-width: 520px) {
        .app-shell { padding-top: 14px; }
        .topbar-wrap { margin: 0 12px; }
        .topbar { display: flex; flex-direction: column; align-items: stretch; padding: 12px; }
        .brand-copy strong { font-size: 19px; }
        .workspace-label { display: none; }
        .tabs { width: 100%; overflow-x: auto; }
        .tab { min-width: 0; padding: 0 10px; font-size: 13px; }
      }
    `,
  ],
})
export class AppComponent implements AfterViewInit, OnDestroy {
  @ViewChild('bgCanvas') private bgCanvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('fgCanvas') private fgCanvasRef!: ElementRef<HTMLCanvasElement>;
  tab: Tab = tabFromHash();

  readonly fairyBulbs: string[] = Array.from({ length: 22 }, (_, i) =>
    ['#67e8f9', '#f0abfc', '#fde047', '#6ee7b7', '#ffffff', '#fda4af'][i % 6]
  );

  readonly icicleHeights: number[] = [
    18, 10, 26, 13, 21, 9, 29, 14, 19, 11, 27, 15, 22, 10, 31, 13, 20, 12, 25, 11, 28, 14, 18, 10, 24, 12
  ];

  // Offscreen pre-rendered sprites (zero runtime shadowBlur, zero DOM thrashing, zero Angular CD!)
  private starSprites = new Map<string, HTMLCanvasElement>();
  private dotSprites = new Map<string, HTMLCanvasElement>();
  private flakeSprites = new Map<string, HTMLCanvasElement>();
  private auraSprite: HTMLCanvasElement | null = null;

  private stars: CanvasStar[] = [];
  private meteors: CanvasMeteor[] = [];
  private snowflakes: CanvasSnowflake[] = [];
  private sparks: PointerSpark[] = [];

  private viewW = window.innerWidth || 1280;
  private viewH = window.innerHeight || 800;
  private rafId = 0;
  private lastTs = 0;
  private sparkCounter = 0;
  private lastSpark = { x: -999, y: -999, time: 0 };
  private cursor = { x: -999, y: -999, visible: false, phase: 0 };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  private readonly onResize = (): void => {
    this.resizeCanvases();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.reducedMotion.matches && !this.rafId) {
      this.lastTs = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || this.reducedMotion.matches) {
      this.cursor.visible = false;
      return;
    }
    this.cursor.x = event.clientX;
    this.cursor.y = event.clientY;
    this.cursor.visible = true;

    const now = performance.now();
    if (now - this.lastSpark.time < 60 ||
        (now - this.lastSpark.time < 100 && Math.hypot(event.clientX - this.lastSpark.x, event.clientY - this.lastSpark.y) < 15)) {
      return;
    }
    this.lastSpark = { x: event.clientX, y: event.clientY, time: now };

    const glyphs = ['❄', '❅', '❆'];
    for (let i = 0; i < 7; i++) {
      const id = ++this.sparkCounter;
      const color = PALETTE[id % PALETTE.length];
      const isDot = i === 2 || i === 6;
      const isFlake = !isDot && (i === 1 || i === 4);
      const isLarge = i === 0 || i === 3;
      const kind: PointerSpark['kind'] = isDot ? 'dot' : isFlake ? 'flake' : 'star';
      const spriteKey = isFlake ? `${glyphs[id % glyphs.length]}|${color}` : color;

      this.sparks.push({
        x: event.clientX + (Math.random() * 44 - 22),
        y: event.clientY + (Math.random() * 44 - 22),
        dx: Math.random() * 94 - 47,
        dy: Math.random() * 84 - 24,
        size: isDot ? 9 + Math.random() * 5 : isFlake ? 20 + Math.random() * 10 : isLarge ? 30 + Math.random() * 14 : 18 + Math.random() * 10,
        rotDir: id % 2 === 0 ? 1 : -1,
        life: 0,
        kind,
        spriteKey,
      });
    }
    if (this.sparks.length > 84) {
      this.sparks.splice(0, this.sparks.length - 84);
    }
  };

  private readonly hideCursor = (): void => {
    this.cursor.visible = false;
  };

  constructor(private readonly zone: NgZone) {}

  ngAfterViewInit(): void {
    if (this.reducedMotion.matches) return;
    this.zone.runOutsideAngular(() => {
      this.buildSprites();
      this.resizeCanvases();
      this.initScene();

      window.addEventListener('resize', this.onResize, { passive: true });
      window.addEventListener('pointermove', this.onPointerMove, { passive: true });
      window.addEventListener('blur', this.hideCursor);
      document.documentElement.addEventListener('pointerleave', this.hideCursor);
      document.addEventListener('visibilitychange', this.onVisibilityChange);

      this.lastTs = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('blur', this.hideCursor);
    document.documentElement.removeEventListener('pointerleave', this.hideCursor);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
  }

  open(tab: Tab): void {
    this.tab = tab;
    window.location.hash = tab;
  }

  @HostListener('window:hashchange')
  onHashChange(): void {
    this.tab = tabFromHash();
  }

  // ── PRE-RENDERED SPRITE FACTORY (runs ONCE at startup) ──
  private buildSprites(): void {
    for (const color of PALETTE) {
      this.starSprites.set(color, this.makeStarSprite(color));
      this.dotSprites.set(color, this.makeDotSprite(color));
      for (const glyph of ['❄', '❅', '❆', '✦']) {
        this.flakeSprites.set(`${glyph}|${color}`, this.makeFlakeSprite(glyph, color));
      }
    }
    this.auraSprite = this.makeAuraSprite();
  }

  private makeStarSprite(color: string): HTMLCanvasElement {
    const s = 64;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const g = c.getContext('2d')!;
    const cx = s / 2;

    // Soft outer radial glow
    const halo = g.createRadialGradient(cx, cx, 1, cx, cx, cx * 0.92);
    halo.addColorStop(0, '#ffffff');
    halo.addColorStop(0.22, color);
    halo.addColorStop(0.55, this.withAlpha(color, 0.28));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cx, cx * 0.92, 0, Math.PI * 2);
    g.fill();

    // Crisp 4-point diamond star
    g.save();
    g.translate(cx, cx);
    g.fillStyle = color;
    g.shadowColor = '#ffffff';
    g.shadowBlur = 6;
    const outer = cx * 0.72;
    const inner = outer * 0.22;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a0 = (i * Math.PI) / 2;
      const a1 = a0 + Math.PI / 4;
      if (i === 0) g.moveTo(Math.cos(a0) * outer, Math.sin(a0) * outer);
      else g.lineTo(Math.cos(a0) * outer, Math.sin(a0) * outer);
      g.lineTo(Math.cos(a1) * inner, Math.sin(a1) * inner);
    }
    g.closePath();
    g.fill();

    // Brilliant white center core
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, 3.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
    return c;
  }

  private makeDotSprite(color: string): HTMLCanvasElement {
    const s = 32;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const g = c.getContext('2d')!;
    const cx = s / 2;
    const grad = g.createRadialGradient(cx, cx, 1, cx, cx, cx * 0.9);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.32, color);
    grad.addColorStop(0.68, this.withAlpha(color, 0.32));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cx, cx * 0.9, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  private makeFlakeSprite(glyph: string, color: string): HTMLCanvasElement {
    const s = 56;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const g = c.getContext('2d')!;
    const cx = s / 2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '28px "Segoe UI Symbol", "Apple Color Emoji", sans-serif';
    g.shadowColor = color;
    g.shadowBlur = 10;
    g.fillStyle = color;
    g.fillText(glyph, cx, cx);
    g.shadowColor = '#ffffff';
    g.shadowBlur = 4;
    g.fillText(glyph, cx, cx);
    return c;
  }

  private makeAuraSprite(): HTMLCanvasElement {
    const s = 128;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const g = c.getContext('2d')!;
    const cx = s / 2;
    const grad = g.createRadialGradient(cx, cx, 2, cx, cx, cx * 0.95);
    grad.addColorStop(0, 'rgba(255,255,255,.95)');
    grad.addColorStop(0.22, 'rgba(103,232,249,.68)');
    grad.addColorStop(0.46, 'rgba(240,171,252,.42)');
    grad.addColorStop(0.68, 'rgba(110,231,183,.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cx, cx * 0.95, 0, Math.PI * 2);
    g.fill();
    return c;
  }

  private withAlpha(hex: string, alpha: number): string {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  private resizeCanvases(): void {
    this.viewW = window.innerWidth || 1280;
    this.viewH = window.innerHeight || 800;
    // Cap DPR at 1.5 so 4K/HiDPI screens stay crisp without quadrupling pixel fill-rate
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    for (const ref of [this.bgCanvasRef, this.fgCanvasRef]) {
      const el = ref?.nativeElement;
      if (!el) continue;
      el.width = Math.round(this.viewW * dpr);
      el.height = Math.round(this.viewH * dpr);
      const ctx = el.getContext('2d');
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  private initScene(): void {
    const starColors = ['#ffffff', '#67e8f9', '#f0abfc', '#fde68a', '#6ee7b7'];
    this.stars = Array.from({ length: 30 }, (_, id) => ({
      xPct: ((id * 29 + 5) % 96) / 100,
      yPct: ((id * 17 + 7) % 94) / 100,
      size: 16 + (id % 4) * 8,
      phase: id * 0.75,
      speed: 1.4 + (id % 5) * 0.35,
      color: starColors[id % starColors.length],
    }));

    this.meteors = Array.from({ length: 15 }, (_, id) => this.spawnMeteor(true, id));

    const glyphs = ['❄', '❅', '❆', '✦'];
    const snowColors = ['#ffffff', '#a5f3fc', '#f0abfc', '#fde68a', '#67e8f9', '#6ee7b7'];
    this.snowflakes = Array.from({ length: 44 }, (_, id) => {
      const glyph = glyphs[id % glyphs.length];
      const color = snowColors[id % snowColors.length];
      return {
        x: (id / 44) * this.viewW + (Math.random() * 24 - 12),
        y: Math.random() * this.viewH,
        size: 18 + (id % 5) * 6,
        vy: 38 + (id % 6) * 14,
        driftAmp: 18 + (id % 4) * 10,
        driftFreq: 0.7 + (id % 5) * 0.22,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        vRot: (id % 2 === 0 ? 1 : -1) * (0.45 + (id % 4) * 0.2),
        alpha: 0.55 + (id % 4) * 0.14,
        spriteKey: `${glyph}|${color}`,
      };
    });
  }

  private spawnMeteor(initial = false, idx = 0): CanvasMeteor {
    const palette = METEOR_PALETTES[Math.floor(Math.random() * METEOR_PALETTES.length)];
    const edge = Math.floor(Math.random() * 3);
    const angleDeg =
      edge === 0 ? 18 + Math.random() * 24 :
      edge === 1 ? 138 + Math.random() * 24 :
      55 + Math.random() * 70;
    const angleRad = (angleDeg * Math.PI) / 180;
    const x = edge === 0 ? -80 : edge === 1 ? this.viewW + 80 : (0.1 + Math.random() * 0.8) * this.viewW;
    const y = edge === 2 ? -80 : (0.06 + Math.random() * 0.62) * this.viewH;
    const travelMax = 980 + Math.random() * 320;
    return {
      x,
      y,
      angleRad,
      cos: Math.cos(angleRad),
      sin: Math.sin(angleRad),
      length: 175 + Math.random() * 85,
      progress: initial ? (idx / 15) * travelMax : 0,
      travelMax,
      speed: 420 + Math.random() * 140,
      cooldown: initial ? 0 : Math.random() * 1.4,
      palette,
      twinklePhase: Math.random() * Math.PI * 2,
    };
  }

  // ── SINGLE 60/120FPS ANIMATION LOOP OUTSIDE ANGULAR ZONE ──
  private readonly tick = (ts: number): void => {
    const dt = Math.min((ts - this.lastTs) / 1000, 0.05);
    this.lastTs = ts;

    this.drawBackground(dt);
    this.drawForeground(dt);

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private drawBackground(dt: number): void {
    const ctx = this.bgCanvasRef?.nativeElement.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // 1. Stationary Twinkling 4-Point Diamond Stars (30)
    for (let i = 0; i < this.stars.length; i++) {
      const st = this.stars[i];
      st.phase += st.speed * dt;
      const t = (Math.sin(st.phase) + 1) * 0.5;
      const alpha = 0.18 + t * 0.82;
      const scale = 0.5 + t * 0.85;
      const sprite = this.starSprites.get(st.color);
      if (!sprite) continue;

      const x = st.xPct * this.viewW;
      const y = st.yPct * this.viewH;
      const drawSize = st.size * scale;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(t * (Math.PI / 4));
      ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
      ctx.restore();
    }

    // 2. Shooting Aurora Crystal Meteors (15)
    for (let i = 0; i < this.meteors.length; i++) {
      const m = this.meteors[i];
      if (m.cooldown > 0) {
        m.cooldown -= dt;
        continue;
      }
      m.progress += m.speed * dt;
      m.twinklePhase += dt * 7;

      if (m.progress >= m.travelMax) {
        this.meteors[i] = this.spawnMeteor(false);
        continue;
      }

      const ratio = m.progress / m.travelMax;
      const alpha = ratio < 0.12 ? ratio / 0.12 : ratio > 0.72 ? Math.max(0, (1 - ratio) / 0.28) : 1;
      if (alpha <= 0.02) continue;

      const headX = m.x + m.cos * m.progress;
      const headY = m.y + m.sin * m.progress;
      const tailX = headX - m.cos * m.length;
      const tailY = headY - m.sin * m.length;

      ctx.save();
      ctx.globalAlpha = alpha * 0.95;

      // Glowing comet streak
      const grad = ctx.createLinearGradient(tailX, tailY, headX, headY);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.42, m.palette.tail);
      grad.addColorStop(0.82, '#ffffff');
      grad.addColorStop(1, m.palette.head);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();

      // Pre-rendered diamond stars on head + 2 trailing glints
      const starSprite = this.starSprites.get(m.palette.colorKey) ?? this.starSprites.get('#ffffff')!;
      const dotSprite = this.dotSprites.get(m.palette.colorKey)!;
      const pulse = 0.85 + Math.sin(m.twinklePhase) * 0.22;

      const hSize = 36 * pulse;
      ctx.drawImage(starSprite, headX - hSize * 0.5, headY - hSize * 0.5, hSize, hSize);

      const m1X = headX - m.cos * 52;
      const m1Y = headY - m.sin * 52;
      ctx.drawImage(starSprite, m1X - 10, m1Y - 10, 20, 20);

      const m2X = headX - m.cos * 110;
      const m2Y = headY - m.sin * 110;
      ctx.drawImage(dotSprite, m2X - 7, m2Y - 7, 14, 14);

      ctx.restore();
    }
  }

  private drawForeground(dt: number): void {
    const ctx = this.fgCanvasRef?.nativeElement.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // 1. Falling Crystal Snowflakes (44)
    for (let i = 0; i < this.snowflakes.length; i++) {
      const sf = this.snowflakes[i];
      sf.y += sf.vy * dt;
      sf.phase += sf.driftFreq * dt;
      sf.rot += sf.vRot * dt;

      if (sf.y > this.viewH + 36) {
        sf.y = -32;
        sf.x = Math.random() * this.viewW;
      }

      const sprite = this.flakeSprites.get(sf.spriteKey);
      if (!sprite) continue;

      const drawX = sf.x + Math.sin(sf.phase) * sf.driftAmp;
      ctx.save();
      ctx.globalAlpha = sf.alpha;
      ctx.translate(drawX, sf.y);
      ctx.rotate(sf.rot);
      ctx.drawImage(sprite, -sf.size * 0.5, -sf.size * 0.5, sf.size, sf.size);
      ctx.restore();
    }

    // 2. Glowing Cursor Aura + Orbiting Glints
    if (this.cursor.visible && this.auraSprite) {
      this.cursor.phase += dt * 3.2;
      const auraPulse = 0.88 + Math.sin(this.cursor.phase * 1.4) * 0.14;
      const auraSize = 68 * auraPulse;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.drawImage(this.auraSprite, this.cursor.x - auraSize * 0.5, this.cursor.y - auraSize * 0.5, auraSize, auraSize);

      const glintColors = ['#ffffff', '#67e8f9', '#f0abfc', '#fde68a'];
      for (let k = 0; k < 4; k++) {
        const ang = this.cursor.phase + (k * Math.PI) / 2;
        const gx = this.cursor.x + Math.cos(ang) * 20;
        const gy = this.cursor.y + Math.sin(ang) * 20;
        const dot = this.dotSprites.get(glintColors[k]);
        if (dot) ctx.drawImage(dot, gx - 5, gy - 5, 10, 10);
      }
      ctx.restore();
    }

    // 3. Pointer Burst Sparks (4-point diamond stars + spinning snowflakes + dots)
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt / 0.92;
      if (sp.life >= 1) {
        this.sparks.splice(i, 1);
        continue;
      }

      const ease = 1 - Math.pow(1 - sp.life, 2.2);
      const x = sp.x + sp.dx * ease;
      const y = sp.y + sp.dy * ease;
      const alpha = 1 - sp.life;
      const scale = 1.15 - sp.life * 0.95;
      const drawSize = sp.size * scale;

      const sprite =
        sp.kind === 'flake' ? this.flakeSprites.get(sp.spriteKey) :
        sp.kind === 'dot' ? this.dotSprites.get(sp.spriteKey) :
        this.starSprites.get(sp.spriteKey);
      if (!sprite) continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      if (sp.kind !== 'dot') {
        ctx.rotate(sp.rotDir * sp.life * 3.3);
      }
      ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
      ctx.restore();
    }
  }
}
