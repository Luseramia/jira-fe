import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild } from '@angular/core';
import { MailTrackingComponent } from './mail-tracking/mail-tracking.component';
import { MainMergesComponent } from './main-merges/main-merges.component';
import { UatVerdictsComponent } from './uat/uat-verdicts.component';

const holoColors = [
  { tail: 'rgba(103,232,249,.95)', head: '#ffffff', glow: 'rgba(103,232,249,.85)' },
  { tail: 'rgba(240,171,252,.92)', head: '#fdf4ff', glow: 'rgba(232,121,249,.82)' },
  { tail: 'rgba(110,231,183,.9)', head: '#a5f3fc', glow: 'rgba(52,211,153,.78)' },
  { tail: 'rgba(253,230,138,.92)', head: '#fffbeb', glow: 'rgba(251,191,36,.8)' },
  { tail: 'rgba(196,181,253,.92)', head: '#f9a8d4', glow: 'rgba(167,139,250,.82)' },
];

type Tab = 'uat' | 'mail' | 'merge';

/** แท็บจาก URL hash (#uat / #mail / #merge) — ไม่รู้จัก = UAT */
const tabFromHash = (): Tab =>
  window.location.hash === '#mail' ? 'mail' : window.location.hash === '#merge' ? 'merge' : 'uat';

type MeteorDecoration = {
  id: number;
  top: number;
  left: number;
  width: number;
  delay: string;
  angle: string;
  tail: string;
  head: string;
  glow: string;
};

type SnowflakeDecoration = {
  id: number;
  left: number;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  glyph: string;
  color: string;
  opacity: number;
};

type StarDecoration = {
  id: number;
  top: number;
  left: number;
  size: number;
  delay: string;
  duration: string;
  color: string;
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, MailTrackingComponent, MainMergesComponent, UatVerdictsComponent],
  template: `
    <div class="app-shell">
      <!-- ── FROZEN HOLOGRAPHIC AURORA & CHRISTMAS SKY ── -->
      <div #ambience class="holo-ambience" aria-hidden="true">
        <div class="aurora-ribbon ribbon-1"></div>
        <div class="aurora-ribbon ribbon-2"></div>
        <div class="aurora-ribbon ribbon-3"></div>

        <span class="ambient-blob blob-cyan"></span>
        <span class="ambient-blob blob-pink"></span>
        <span class="ambient-blob blob-mint"></span>
        <span class="ambient-blob blob-gold"></span>

        <!-- Twinkling Diamond Dust Field -->
        <span *ngFor="let st of stars; trackBy: trackDecoration" class="diamond-star"
              [style.top.%]="st.top" [style.left.%]="st.left"
              [style.width.px]="st.size" [style.height.px]="st.size"
              [style.color]="st.color"
              [style.animation-delay]="st.delay"
              [style.animation-duration]="st.duration"></span>

        <!-- Shooting Aurora Crystal Meteors -->
        <span *ngFor="let meteor of meteors; trackBy: trackDecoration" class="ambient-meteor"
              [attr.data-meteor-id]="meteor.id"
              [style.top.%]="meteor.top" [style.left.%]="meteor.left"
              [style.width.px]="meteor.width" [style.animation-delay]="meteor.delay"
              [style.--meteor-angle]="meteor.angle" [style.--meteor-tail]="meteor.tail"
              [style.--meteor-head]="meteor.head" [style.--meteor-glow]="meteor.glow"><i></i><b></b><em></em></span>

        <!-- Flying Holographic Santa Sleigh -->
        <div class="santa-sleigh">
          <span class="sleigh-trail">✦ ❄️ ✨ 💎 ✦</span>
          <span class="sleigh-icons">🦌🦌🛷🎅🎁</span>
        </div>
      </div>

      <!-- ── FULL-VIEWPORT CRYSTAL SNOWSTORM ── -->
      <div class="snowstorm" aria-hidden="true">
        <span *ngFor="let sf of snowflakes; trackBy: trackDecoration" class="snowflake"
              [style.left.%]="sf.left"
              [style.font-size.px]="sf.size"
              [style.color]="sf.color"
              [style.opacity]="sf.opacity"
              [style.animation-duration]="sf.duration"
              [style.animation-delay]="sf.delay"
              [style.--snow-drift]="sf.drift">{{ sf.glyph }}</span>
      </div>

      <!-- ── FROZEN PALACE TOPBAR WITH FAIRY LIGHTS & ICICLES ── -->
      <div class="topbar-wrap">
        <!-- Dangling Glowing Christmas Fairy Lights -->
        <div class="fairy-wire" aria-hidden="true">
          <span *ngFor="let b of fairyBulbs; let idx = index"
                class="fairy-bulb"
                [class.odd]="idx % 2 === 1"
                [style.--bulb]="b"></span>
        </div>

        <header class="topbar">
          <!-- Frosted Snow Drift on Top Rim -->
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

        <!-- Glistening Crystal Icicles Hanging Under Topbar -->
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

      <!-- ── INTERACTIVE HOLOGRAPHIC DIAMOND & SNOWFLAKE POINTER TRAIL ── -->
      <div class="sparkle-trail" aria-hidden="true">
        <span #cursorGlow class="cursor-glow"></span>
        <span *ngFor="let spark of sparks; trackBy: trackSpark" class="pointer-spark"
              [class.spark-a]="spark.alternate === 0" [class.spark-b]="spark.alternate === 1"
              [class.spark-dot]="spark.dot" [class.spark-large]="spark.large"
              [class.spark-flake]="spark.flake"
              [style.left.px]="spark.x" [style.top.px]="spark.y"
              [style.width.px]="spark.size" [style.height.px]="spark.size"
              [style.font-size.px]="spark.size"
              [style.color]="spark.color" [style.--spark-x.px]="spark.dx" [style.--spark-y.px]="spark.dy">
          <ng-container *ngIf="spark.flake; else starSvg">❄</ng-container>
          <ng-template #starSvg>
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C12.7 6.6 17.4 11.3 24 12c-6.6.7-11.3 5.4-12 12C11.3 17.4 6.6 12.7 0 12 6.6 11.3 11.3 6.6 12 0Z"/><circle cx="12" cy="12" r="2.6" fill="white"/></svg>
          </ng-template>
        </span>
      </div>
    </div>
  `,
  styles: [
    `
      .app-shell { position: relative; min-height: 100vh; padding: 26px 0 48px; overflow: hidden; isolation: isolate; }

      /* ── AURORA BOREALIS CURTAINS & DIAMOND SKY ── */
      .holo-ambience { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
      .aurora-ribbon {
        position: absolute;
        left: -20%;
        right: -20%;
        height: 360px;
        border-radius: 50%;
        filter: blur(46px);
        mix-blend-mode: screen;
        opacity: .72;
      }
      .ribbon-1 {
        top: -90px;
        background: linear-gradient(90deg, transparent 5%, rgba(103,232,249,.65) 24%, rgba(110,231,183,.55) 48%, rgba(240,171,252,.68) 74%, transparent 95%);
        animation: aurora-sway-1 11s ease-in-out infinite alternate;
      }
      .ribbon-2 {
        top: 120px;
        background: linear-gradient(90deg, transparent 8%, rgba(240,171,252,.55) 28%, rgba(103,232,249,.62) 55%, rgba(253,230,138,.45) 80%, transparent 96%);
        animation: aurora-sway-2 14s ease-in-out infinite alternate;
      }
      .ribbon-3 {
        bottom: -110px;
        background: linear-gradient(90deg, transparent 10%, rgba(110,231,183,.45) 30%, rgba(165,243,252,.52) 58%, rgba(232,121,249,.48) 82%, transparent 95%);
        animation: aurora-sway-1 16s ease-in-out infinite alternate-reverse;
      }
      @keyframes aurora-sway-1 {
        0% { transform: translateX(-6%) translateY(0) scaleY(.92) rotate(-3deg); }
        100% { transform: translateX(6%) translateY(24px) scaleY(1.22) rotate(3deg); }
      }
      @keyframes aurora-sway-2 {
        0% { transform: translateX(7%) translateY(-14px) scaleY(1.15) rotate(2deg); }
        100% { transform: translateX(-7%) translateY(18px) scaleY(.88) rotate(-4deg); }
      }

      .ambient-blob { position: absolute; width: 640px; height: 640px; border-radius: 50%; animation: ambient-blob-drift 18s ease-in-out infinite; mix-blend-mode: screen; }
      .blob-cyan { top: -210px; right: -120px; background: radial-gradient(circle, rgba(103,232,249,.48), transparent 68%); }
      .blob-pink { top: -150px; left: -170px; background: radial-gradient(circle, rgba(240,171,252,.44), transparent 68%); animation-delay: -6s; }
      .blob-mint { top: 38%; right: -220px; background: radial-gradient(circle, rgba(110,231,183,.38), transparent 68%); animation-delay: -11s; }
      .blob-gold { bottom: -240px; left: -110px; background: radial-gradient(circle, rgba(253,230,138,.32), transparent 68%); animation-delay: -4s; }

      /* Stationary Twinkling 4-Point Diamond Stars */
      .diamond-star {
        position: absolute;
        display: block;
        background: currentColor;
        clip-path: polygon(50% 0%, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0% 50%, 39% 39%);
        filter: drop-shadow(0 0 8px currentColor) drop-shadow(0 0 16px #fff);
        animation: diamond-twinkle 2.2s ease-in-out infinite alternate;
      }
      @keyframes diamond-twinkle {
        0% { opacity: .18; transform: scale(.45) rotate(0deg); }
        100% { opacity: 1; transform: scale(1.35) rotate(45deg); }
      }

      /* Shooting Crystal Meteors */
      .ambient-meteor { position: absolute; height: 3px; border-radius: 3px; background: linear-gradient(90deg, transparent, var(--meteor-tail) 38%, #fff 78%, var(--meteor-head)); box-shadow: 0 0 12px var(--meteor-glow), 0 0 28px var(--meteor-glow); opacity: 0; animation: ambient-meteor 5.2s linear infinite; }
      .ambient-meteor::before { content: ''; position: absolute; top: -28px; right: -27px; width: 60px; height: 60px; border-radius: 50%; background: radial-gradient(circle, #fff, var(--meteor-glow) 32%, transparent 74%); filter: blur(3px); }
      .ambient-meteor::after { content: ''; position: absolute; top: -5px; right: 30px; width: 4px; height: 4px; border-radius: 50%; background: #fff; box-shadow: -20px 8px 0 var(--meteor-head), -46px -8px 0 #fff, -72px 7px 0 var(--meteor-tail), -105px -6px 0 #fff, -135px 5px 0 var(--meteor-head); animation: meteor-glitter .45s ease-in-out infinite alternate; }
      .ambient-meteor i, .ambient-meteor b, .ambient-meteor em { position: absolute; display: block; background: #fff; clip-path: polygon(50% 0, 60% 39%, 100% 50%, 60% 61%, 50% 100%, 40% 61%, 0 50%, 40% 39%); filter: drop-shadow(0 0 8px var(--meteor-head)) drop-shadow(0 0 14px #fff); animation: meteor-head-twinkle .7s ease-in-out infinite alternate; }
      .ambient-meteor i { top: -12px; right: -10px; width: 26px; height: 26px; }
      .ambient-meteor b { top: -6px; right: 50px; width: 13px; height: 13px; animation-delay: -.35s; }
      .ambient-meteor em { top: -4px; right: 112px; width: 9px; height: 9px; animation-delay: -.65s; }

      /* Flying Santa Sleigh */
      .santa-sleigh {
        position: absolute;
        top: 118px;
        left: -260px;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        font-size: 20px;
        white-space: nowrap;
        filter: drop-shadow(0 0 12px rgba(103,232,249,.95)) drop-shadow(0 0 24px rgba(240,171,252,.85));
        animation: santa-fly-across 19s linear infinite;
      }
      .sleigh-trail {
        font-size: 14px;
        color: #fde68a;
        letter-spacing: 3px;
        animation: meteor-glitter .6s ease-in-out infinite alternate;
      }
      @keyframes santa-fly-across {
        0% { transform: translateX(0) translateY(16px) rotate(-3deg); opacity: 0; }
        6% { opacity: .95; }
        45% { transform: translateX(62vw) translateY(-22px) rotate(2deg); opacity: .95; }
        92% { opacity: .95; }
        100% { transform: translateX(130vw) translateY(10px) rotate(-2deg); opacity: 0; }
      }

      /* ── CRYSTAL SNOWSTORM OVERLAY ── */
      .snowstorm { position: fixed; inset: 0; z-index: 45; overflow: hidden; pointer-events: none; }
      .snowflake {
        position: absolute;
        top: -40px;
        line-height: 1;
        text-shadow: 0 0 8px currentColor, 0 0 16px rgba(255,255,255,.85);
        animation: snowfall linear infinite;
        will-change: transform;
      }
      @keyframes snowfall {
        0% { transform: translate3d(0, -5vh, 0) rotate(0deg); }
        50% { transform: translate3d(var(--snow-drift), 50vh, 0) rotate(180deg); }
        100% { transform: translate3d(calc(var(--snow-drift) * -0.6), 108vh, 0) rotate(360deg); }
      }

      /* ── POINTER SPARKLE & SNOWFLAKE TRAIL ── */
      .sparkle-trail { position: fixed; inset: 0; z-index: 80; pointer-events: none; }
      .cursor-glow { position: fixed; top: 0; left: 0; width: 68px; height: 68px; opacity: 0; pointer-events: none; will-change: transform; transition: opacity .16s ease-out; }
      .cursor-glow::before { content: ''; position: absolute; inset: 2px; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.96) 0%, rgba(103,232,249,.72) 22%, rgba(240,171,252,.48) 46%, rgba(110,231,183,.22) 64%, transparent 78%); filter: blur(3px); animation: cursor-aura 1.1s ease-in-out infinite alternate; }
      .cursor-glow::after { content: ''; position: absolute; inset: 0; background: radial-gradient(circle at 16% 31%, #fff 0 2px, transparent 3px), radial-gradient(circle at 81% 20%, #67e8f9 0 2.2px, transparent 3.2px), radial-gradient(circle at 85% 73%, #f0abfc 0 2px, transparent 3px), radial-gradient(circle at 26% 82%, #fde68a 0 2px, transparent 3px); filter: drop-shadow(0 0 6px #67e8f9); animation: cursor-glints 1.6s linear infinite; }
      .pointer-spark { position: absolute; display: grid; place-items: center; line-height: 1; filter: drop-shadow(0 0 10px currentColor) drop-shadow(0 0 18px #fff); animation: pointer-spark-fade .95s cubic-bezier(.2,.7,.3,1) both; }
      .pointer-spark svg { display: block; width: 100%; height: 100%; }
      .pointer-spark.spark-b { animation-name: pointer-spark-fade-b; }
      .pointer-spark.spark-large { filter: drop-shadow(0 0 12px currentColor) drop-shadow(0 0 22px currentColor); }
      .pointer-spark.spark-dot { border-radius: 50%; background: currentColor; box-shadow: 0 0 10px currentColor, 0 0 18px #fff; }
      .pointer-spark.spark-dot svg { display: none; }
      .pointer-spark.spark-flake { font-weight: 700; text-shadow: 0 0 10px currentColor, 0 0 18px #fff; }

      @keyframes ambient-blob-drift { 0%,100% { transform: translate(0,0) scale(1); } 33% { transform: translate(48px,-36px) scale(1.08); } 66% { transform: translate(-36px,28px) scale(.94); } }
      @keyframes ambient-meteor { 0% { transform: rotate(var(--meteor-angle)) translateX(-240px); opacity: 0; } 6% { opacity: 1; } 36% { opacity: 1; } 51%,100% { transform: rotate(var(--meteor-angle)) translateX(1100px); opacity: 0; } }
      @keyframes meteor-glitter { from { opacity: .4; transform: scale(.75); } to { opacity: 1; transform: scale(1.25); } }
      @keyframes meteor-head-twinkle { from { scale: .85; rotate: 0deg; } to { scale: 1.25; rotate: 90deg; } }
      @keyframes cursor-aura { from { opacity: .75; scale: .84; } to { opacity: 1; scale: 1.18; } }
      @keyframes cursor-glints { 0% { opacity: .6; rotate: 0deg; scale: .85; } 50% { opacity: 1; scale: 1.16; } 100% { opacity: .6; rotate: 180deg; scale: .85; } }
      @keyframes pointer-spark-fade { 0% { opacity: 1; transform: translate(-50%,-50%) scale(1.15) rotate(0); } 100% { opacity: 0; transform: translate(calc(-50% + var(--spark-x)),calc(-50% + var(--spark-y))) scale(.15) rotate(200deg); } }
      @keyframes pointer-spark-fade-b { 0% { opacity: 1; transform: translate(-50%,-50%) scale(1.15) rotate(0); } 100% { opacity: 0; transform: translate(calc(-50% + var(--spark-x)),calc(-50% + var(--spark-y))) scale(.15) rotate(-180deg); } }

      /* ── TOPBAR WRAP + FAIRY LIGHTS + ICICLES ── */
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
        box-shadow: 0 0 10px var(--bulb), 0 0 22px var(--bulb), 0 0 34px var(--bulb);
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
        0%, 100% { opacity: 1; transform: scale(1.14); filter: brightness(1.35); }
        50% { opacity: .48; transform: scale(.88); filter: brightness(.8); }
      }
      @keyframes bulb-twinkle-b {
        0%, 100% { opacity: .48; transform: scale(.88); filter: brightness(.8); }
        50% { opacity: 1; transform: scale(1.14); filter: brightness(1.35); }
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
          linear-gradient(125deg, rgba(12, 39, 78, .82), rgba(28, 32, 92, .78) 48%, rgba(10, 62, 78, .84)) padding-box,
          linear-gradient(110deg, #ffffff, #67e8f9 22%, #f0abfc 48%, #fde68a 72%, #6ee7b7 90%, #ffffff) border-box;
        box-shadow:
          inset 0 2px 12px rgba(255,255,255,.45),
          inset 0 -2px 16px rgba(103,232,249,.28),
          0 0 28px rgba(103,232,249,.45),
          0 0 56px rgba(240,171,252,.28),
          0 18px 46px -16px rgba(2, 8, 24, .85);
        backdrop-filter: blur(22px) saturate(190%);
      }
      .snow-cap {
        position: absolute;
        top: -5px;
        left: 26px;
        right: 26px;
        height: 9px;
        border-radius: 999px;
        background: linear-gradient(180deg, #ffffff 0%, #e0f2fe 65%, rgba(165,243,252,0) 100%);
        filter: drop-shadow(0 0 8px rgba(255,255,255,.9));
        pointer-events: none;
      }

      /* Hanging Crystal Icicles */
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
        background: linear-gradient(180deg, rgba(255,255,255,.95) 0%, rgba(165,243,252,.78) 52%, rgba(240,171,252,.35) 85%, transparent 100%);
        clip-path: polygon(0 0, 100% 0, 50% 100%);
        filter: drop-shadow(0 0 6px rgba(165,243,252,.85));
        animation: icicle-shimmer 2.6s ease-in-out infinite alternate;
      }
      @keyframes icicle-shimmer {
        from { opacity: .68; filter: drop-shadow(0 0 4px rgba(165,243,252,.6)); }
        to { opacity: 1; filter: drop-shadow(0 0 10px rgba(255,255,255,.95)) drop-shadow(0 0 14px rgba(240,171,252,.75)); }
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
      .brand-mark svg { width: 27px; height: 27px; filter: drop-shadow(0 0 6px #fff); animation: spin-slow 12s linear infinite; }
      .orbit-spark {
        position: absolute;
        top: -8px;
        right: -7px;
        font-size: 15px;
        color: #fde047;
        text-shadow: 0 0 8px #fff, 0 0 14px #fde047;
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
        background: rgba(6, 22, 48, .66);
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
        .holo-ambience, .sparkle-trail, .snowstorm { display: none; }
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
  @ViewChild('ambience') private ambience!: ElementRef<HTMLElement>;
  @ViewChild('cursorGlow') private cursorGlow!: ElementRef<HTMLElement>;
  tab: Tab = tabFromHash();

  readonly fairyBulbs: string[] = Array.from({ length: 22 }, (_, i) =>
    ['#67e8f9', '#f0abfc', '#fde047', '#6ee7b7', '#ffffff', '#fda4af'][i % 6]
  );

  readonly icicleHeights: number[] = [
    18, 10, 26, 13, 21, 9, 29, 14, 19, 11, 27, 15, 22, 10, 31, 13, 20, 12, 25, 11, 28, 14, 18, 10, 24, 12
  ];

  readonly snowflakes: SnowflakeDecoration[] = Array.from({ length: 44 }, (_, id) => {
    const glyphs = ['❄', '❅', '❆', '✦'];
    const colors = ['#ffffff', '#a5f3fc', '#f0abfc', '#fde68a', '#bae6fd', '#6ee7b7'];
    return {
      id,
      left: Math.round((id / 44) * 100 + (Math.random() * 3 - 1.5)),
      size: 11 + (id % 5) * 4,
      duration: `${(7.5 + (id % 7) * 1.4).toFixed(1)}s`,
      delay: `${(-(id * 0.43)).toFixed(2)}s`,
      drift: `${(id % 2 === 0 ? 1 : -1) * (22 + (id % 4) * 14)}px`,
      glyph: glyphs[id % glyphs.length],
      color: colors[id % colors.length],
      opacity: 0.55 + (id % 4) * 0.14,
    };
  });

  readonly stars: StarDecoration[] = Array.from({ length: 30 }, (_, id) => {
    const colors = ['#ffffff', '#67e8f9', '#f0abfc', '#fde68a', '#6ee7b7'];
    return {
      id,
      top: (id * 17 + 7) % 94,
      left: (id * 29 + 5) % 96,
      size: 7 + (id % 4) * 5,
      delay: `${(-(id * 0.27)).toFixed(2)}s`,
      duration: `${(1.3 + (id % 5) * 0.35).toFixed(2)}s`,
      color: colors[id % colors.length],
    };
  });

  readonly meteors: MeteorDecoration[] = Array.from({ length: 15 }, (_, id) =>
    this.createMeteor(id, `${-(id * .42).toFixed(2)}s`));

  sparks: Array<{ id: number; x: number; y: number; size: number; color: string; dx: number; dy: number; alternate: number; dot: boolean; large: boolean; flake: boolean }> = [];
  private sparkId = 0;
  private lastSpark = { x: -999, y: -999, time: 0 };
  private cursorFrame = 0;
  private cursorPosition = { x: 0, y: 0 };
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly sparkColors = ['#ffffff', '#67e8f9', '#f0abfc', '#fde68a', '#6ee7b7', '#a5f3fc', '#fda4af'];

  private readonly onPointerMoveOutsideAngular = (event: PointerEvent): void => {
    this.moveCursorGlow(event);
    this.onPointerMove(event);
  };
  private readonly hideCursorGlow = (): void => {
    if (this.cursorFrame) window.cancelAnimationFrame(this.cursorFrame);
    this.cursorFrame = 0;
    this.cursorGlow.nativeElement.style.opacity = '0';
  };
  private readonly onMeteorIterationOutsideAngular = (event: AnimationEvent): void => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('ambient-meteor') ||
        !event.animationName.endsWith('ambient-meteor')) return;
    const meteor = this.meteors[Number(target.dataset['meteorId'])];
    if (!meteor) return;
    this.zone.run(() => Object.assign(meteor, this.createMeteor(meteor.id, meteor.delay)));
  };

  constructor(private readonly zone: NgZone) {}

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      window.addEventListener('pointermove', this.onPointerMoveOutsideAngular, { passive: true });
      window.addEventListener('blur', this.hideCursorGlow);
      document.documentElement.addEventListener('pointerleave', this.hideCursorGlow);
      this.ambience.nativeElement.addEventListener('animationiteration', this.onMeteorIterationOutsideAngular);
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('pointermove', this.onPointerMoveOutsideAngular);
    window.removeEventListener('blur', this.hideCursorGlow);
    document.documentElement.removeEventListener('pointerleave', this.hideCursorGlow);
    this.ambience.nativeElement.removeEventListener('animationiteration', this.onMeteorIterationOutsideAngular);
    if (this.cursorFrame) window.cancelAnimationFrame(this.cursorFrame);
  }

  trackSpark(_index: number, spark: { id: number }): number { return spark.id; }
  trackDecoration(_index: number, item: { id: number }): number { return item.id; }

  private createMeteor(id: number, delay: string): MeteorDecoration {
    const color = holoColors[Math.floor(Math.random() * holoColors.length)];
    const edge = Math.floor(Math.random() * 3);
    const across = 10 + Math.random() * 80;
    const along = 6 + Math.random() * 62;
    const angle = edge === 0 ? 18 + Math.random() * 24 :
      edge === 1 ? 138 + Math.random() * 24 :
      55 + Math.random() * 70;
    return {
      id,
      top: edge === 2 ? -9 : along,
      left: edge === 0 ? -8 : edge === 1 ? 106 : across,
      width: 175 + Math.round(Math.random() * 85),
      delay,
      angle: `${angle.toFixed(1)}deg`,
      tail: color.tail,
      head: color.head,
      glow: color.glow,
    };
  }

  private moveCursorGlow(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.reducedMotion.matches) {
      this.hideCursorGlow();
      return;
    }
    this.cursorPosition.x = event.clientX;
    this.cursorPosition.y = event.clientY;
    if (this.cursorFrame) return;
    this.cursorFrame = window.requestAnimationFrame(() => {
      this.cursorFrame = 0;
      const glow = this.cursorGlow.nativeElement;
      glow.style.transform = `translate3d(${this.cursorPosition.x - 34}px, ${this.cursorPosition.y - 34}px, 0)`;
      glow.style.opacity = '1';
    });
  }

  private onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.reducedMotion.matches) return;
    const now = performance.now();
    if (now - this.lastSpark.time < 65 ||
        (now - this.lastSpark.time < 105 && Math.hypot(event.clientX - this.lastSpark.x, event.clientY - this.lastSpark.y) < 15)) return;
    this.lastSpark = { x: event.clientX, y: event.clientY, time: now };
    const burst = Array.from({ length: 7 }, (_, index) => {
      const id = ++this.sparkId;
      const dot = index === 2 || index === 6;
      const flake = !dot && (index === 1 || index === 4);
      const large = index === 0 || index === 3;
      return {
        id,
        x: event.clientX + Math.random() * 46 - 23,
        y: event.clientY + Math.random() * 46 - 23,
        size: dot ? 6 + Math.round(Math.random() * 5) : flake ? 16 + Math.round(Math.random() * 10) : large ? 26 + Math.round(Math.random() * 14) : 15 + Math.round(Math.random() * 11),
        color: this.sparkColors[id % this.sparkColors.length],
        dx: Math.round(Math.random() * 96 - 48),
        dy: Math.round(Math.random() * 86 - 24),
        alternate: id % 2,
        dot,
        large,
        flake,
      };
    });
    this.zone.run(() => { this.sparks = [...this.sparks.slice(-70), ...burst]; });
    const ids = new Set(burst.map(spark => spark.id));
    window.setTimeout(() => {
      this.zone.run(() => { this.sparks = this.sparks.filter(spark => !ids.has(spark.id)); });
    }, 950);
  }

  open(tab: Tab): void {
    this.tab = tab;
    window.location.hash = tab;
  }

  @HostListener('window:hashchange')
  onHashChange(): void {
    this.tab = tabFromHash();
  }
}
