import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UatVerdict, UatVerdictList } from '../models';
import { stageMeta } from '../tickets/status-chip';
import { UatVerdictsService } from '../uat-verdicts.service';

/**
 * แท็บ "UAT อนุมัติ" — ผลทดสอบจากเมล MOTO.OS (jira-be docs/UAT-VERDICT-PLAN.md)
 * ผ่าน → รอคนกดย้ายไป READY TO DEPLOY · ไม่ผ่าน → BE ย้ายเป็น UAT Fail เอง
 * ปุ่มย้ายเปิดเฉพาะการ์ดที่สถานะสดยังเป็น UAT (BE เช็คซ้ำอีกรอบก่อนย้าย)
 */
@Component({
  selector: 'app-uat-verdicts',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <header class="masthead">
      <div>
        <h1 class="fx-text">❄️ UAT ✦</h1>
      </div>
      <div class="head-actions">
        <span class="queued" *ngIf="data?.queued">รอประมวลผล <b class="num">{{ data?.queued }}</b></span>
        <button class="btn ghost" (click)="processNow()" [disabled]="processing || !data?.jiraConfigured">
          {{ processing ? 'กำลังประมวลผล…' : 'ประมวลผลตอนนี้' }}
        </button>
        <button class="btn ghost" (click)="load()" [disabled]="loading">รีเฟรช</button>
      </div>
    </header>

    <main class="page">
      <div class="banner warn" *ngIf="data && !data.jiraConfigured">
        backend ยังไม่ได้ตั้ง JIRA_EMAIL / JIRA_API_TOKEN — ยังไม่ประมวลผลเมลและย้ายการ์ดไม่ได้
      </div>
      <div class="banner" *ngIf="data && !data.autoFail">ปิดการย้ายอัตโนมัติอยู่ (UAT_AUTO_FAIL=false) — เมลไม่ผ่านจะรอให้กดเหมือนเมลผ่าน</div>
      <div class="banner warn" *ngIf="data?.liveError">ดึงสถานะสดจาก Jira ไม่ได้ — {{ data?.liveError }}</div>
      <div class="banner err" *ngIf="actionError">
        {{ actionError }}
        <button class="x" (click)="actionError = null" aria-label="ปิด">✕</button>
      </div>

      <div class="state" *ngIf="loading && !data">กำลังโหลดข้อมูล…</div>
      <div class="state err" *ngIf="error">
        โหลดข้อมูลไม่ได้ — ระบบ API ที่ port 3000 อาจไม่ทำงาน
        <button class="btn" (click)="load()">ลองใหม่</button>
      </div>

      <ng-container *ngIf="data">
        <!-- ── รออนุมัติ ── -->
        <section class="group">
          <div class="g-head">
            <h2>รออนุมัติ</h2>
            <span class="count num">{{ data.pending.length }}</span>
          </div>
          <div class="empty" *ngIf="!data.pending.length">ไม่มีการ์ดรออนุมัติ</div>
          <div class="cards">
            <article class="card fx-lift" *ngFor="let v of data.pending">
              <ng-container *ngTemplateOutlet="cardHead; context: { $implicit: v }"></ng-container>
              <div class="move">
                <span class="st" [style.--c]="color(v.liveStatus ?? v.jiraStatus)">{{ v.liveStatus ?? v.jiraStatus ?? '—' }}</span>
                <span class="arrow">→</span>
                <span class="st" [style.--c]="color(v.targetStatus)">{{ v.targetStatus }}</span>
              </div>
              <div class="reason" *ngIf="v.reason">{{ v.reason }}</div>
              <div class="drift" *ngIf="!canApprove(v)">
                การ์ดไม่ได้อยู่ UAT แล้ว — กด "ย้าย" ไม่ได้ ลอง "ตรวจใหม่"
              </div>
              <div class="actions">
                <button class="btn primary fx-shine" (click)="approve(v)" [disabled]="busyId === v.id || !canApprove(v)">
                  {{ busyId === v.id ? 'กำลังย้าย…' : 'ย้ายไป ' + v.targetStatus }}
                </button>
                <button class="btn ghost" (click)="requeue(v)" [disabled]="busyId === v.id" *ngIf="!canApprove(v)">ตรวจใหม่</button>
                <button class="btn ghost" (click)="dismiss(v)" [disabled]="busyId === v.id">ซ่อน</button>
              </div>
            </article>
          </div>
        </section>

        <!-- ── ต้องตรวจ ── -->
        <section class="group" *ngIf="data.review.length">
          <div class="g-head">
            <h2>ต้องตรวจ</h2>
            <span class="count num review">{{ data.review.length }}</span>
            <span class="g-sub">ระบบตัดสินเองไม่ได้ — ไม่ได้แตะ Jira</span>
          </div>
          <div class="cards">
            <article class="card fx-lift" *ngFor="let v of data.review">
              <ng-container *ngTemplateOutlet="cardHead; context: { $implicit: v }"></ng-container>
              <div class="move" *ngIf="v.jiraKey">
                <span class="lbl">Jira ตอนนี้</span>
                <span class="st" [style.--c]="color(v.liveStatus ?? v.jiraStatus)">{{ v.liveStatus ?? v.jiraStatus ?? '—' }}</span>
              </div>
              <div class="reason strong">{{ v.reason || 'ไม่ทราบเหตุผล' }}</div>
              <div class="link-row" *ngIf="linkingId === v.id">
                <input type="text" class="mono" placeholder="SE-2157" [(ngModel)]="linkKey" (keyup.enter)="requeue(v, linkKey)" />
                <button class="btn primary fx-shine" (click)="requeue(v, linkKey)" [disabled]="!linkKey.trim() || busyId === v.id">ผูก + ตรวจ</button>
                <button class="btn ghost" (click)="linkingId = null">ยกเลิก</button>
              </div>
              <div class="actions" *ngIf="linkingId !== v.id">
                <button class="btn" (click)="requeue(v)" [disabled]="busyId === v.id">
                  {{ busyId === v.id ? 'กำลังตรวจ…' : 'ตรวจใหม่' }}
                </button>
                <button class="btn ghost" (click)="startLink(v)" [disabled]="busyId === v.id">ผูกการ์ดเอง</button>
                <button class="btn ghost" (click)="dismiss(v)" [disabled]="busyId === v.id">ซ่อน</button>
              </div>
            </article>
          </div>
        </section>

        <!-- ── ล่าสุด 7 วัน ── -->
        <section class="group">
          <div class="g-head">
            <h2>ล่าสุด 7 วัน</h2>
            <label class="toggle">
              <input type="checkbox" [(ngModel)]="showSuperseded" /> แสดงเมลที่ถูกแทน
            </label>
          </div>
          <div class="empty" *ngIf="!recentRows().length">ยังไม่มีรายการ</div>
          <div class="log">
            <div class="log-row" *ngFor="let v of recentRows()">
              <span class="t mono">{{ v.updatedAt | date: 'd MMM HH:mm' }}</span>
              <span class="tk mono">{{ v.ticketNo }}</span>
              <a class="c-key mono" *ngIf="v.jiraKey" [href]="v.jiraUrl" target="_blank" rel="noopener">{{ v.jiraKey }} ↗</a>
              <span class="c-key none" *ngIf="!v.jiraKey">—</span>
              <span class="vd" [class.fail]="v.verdict === 'fail'">{{ v.verdict === 'pass' ? 'ผ่าน' : 'ไม่ผ่าน' }}</span>
              <span class="outcome" [ngClass]="v.state" [title]="outcome(v)">{{ outcome(v) }}</span>
            </div>
          </div>
        </section>
      </ng-container>
    </main>

    <ng-template #cardHead let-v>
      <div class="c-top">
        <span class="tk mono">{{ v.ticketNo }}</span>
        <a class="c-key mono" *ngIf="v.jiraKey" [href]="v.jiraUrl" target="_blank" rel="noopener">{{ v.jiraKey }} ↗</a>
        <span class="vd" [class.fail]="v.verdict === 'fail'">{{ v.verdict === 'pass' ? 'UAT ผ่าน' : 'UAT ไม่ผ่าน' }}</span>
      </div>
      <div class="c-summary" [title]="v.jiraSummary || v.subject">{{ v.jiraSummary || v.subject }}</div>
      <div class="meta">
        <span *ngIf="v.actorName">โดย {{ v.actorName }}</span>
        <span class="mono">เมล {{ v.receivedAt | date: 'd MMM HH:mm' }}</span>
      </div>
    </ng-template>
  `,
  styles: [
    `
      .masthead { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 20px; max-width: 1256px; margin: 0 auto; padding: 34px 0 24px; }
      h1 { position: relative; isolation: isolate; width: max-content; max-width: 100%; margin: 0; font: 700 clamp(36px, 4vw, 50px)/1.2 var(--font-display); color: #e0f2fe; background: linear-gradient(90deg, #ffffff, #67e8f9, #f0abfc, #fde68a, #6ee7b7, #ffffff); background-clip: text; -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
      h1::before { content: ''; position: absolute; z-index: -1; inset: -22px -38px -16px -28px; border-radius: 50%; background: radial-gradient(ellipse at 24% 55%, rgba(103,232,249,.55), transparent 62%), radial-gradient(ellipse at 71% 44%, rgba(240,171,252,.52), transparent 62%), radial-gradient(ellipse at 96% 65%, rgba(110,231,183,.42), transparent 54%); filter: blur(18px); pointer-events: none; }
      .sub { margin: 5px 0 0; color: var(--muted); font-size: 15px; }
      .head-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .queued { font-size: 13px; color: var(--muted); text-shadow: 0 0 8px rgba(103,232,249,.5); }
      .queued b { color: #fde047; font-size: 17px; margin-left: 4px; text-shadow: 0 0 12px rgba(253,224,71,.85); }

      .page { max-width: 1256px; margin: 0 auto; padding: 0 0 80px; }
      .state { text-align: center; color: var(--muted); padding: 54px 16px; font-size: 15px; display: flex; flex-direction: column; align-items: center; gap: 12px; }
      .state.err { color: var(--st-rework); }

      .banner { display: flex; align-items: center; gap: 10px; border: 1.5px solid rgba(165,243,252,.5); background: rgba(10, 33, 68, .78); backdrop-filter: blur(14px); border-radius: 18px; padding: 12px 16px; margin-bottom: 14px; font-size: 14px; color: #e0f2fe; box-shadow: 0 0 18px rgba(103,232,249,.25), inset 0 1px 0 rgba(255,255,255,.35); }
      .banner.warn { color: #fde68a; border-color: rgba(253,224,71,.65); box-shadow: 0 0 20px rgba(253,224,71,.22); }
      .banner.err { color: #fecdd3; border-color: rgba(253,164,175,.75); box-shadow: 0 0 22px rgba(253,164,175,.3); }
      .banner .x { margin-left: auto; background: transparent; border: none; color: inherit; cursor: pointer; font-size: 13px; }

      .btn { background: rgba(14, 44, 86, .75); border: 1.5px solid rgba(165,243,252,.58); color: #f0f9ff; border-radius: 16px; padding: 9px 17px; font-size: 13.5px; cursor: pointer; font-family: var(--font-body); font-weight: 700; white-space: nowrap; box-shadow: inset 0 1px 0 rgba(255,255,255,.45), 0 0 14px rgba(103,232,249,.28); backdrop-filter: blur(10px); transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
      .btn:hover:not(:disabled) { border-color: #ffffff; transform: translateY(-2px); box-shadow: inset 0 1px 0 #fff, 0 0 20px rgba(103,232,249,.7), 0 0 32px rgba(240,171,252,.4); }
      .btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .btn.primary { position: relative; padding-right: 34px; border-color: #ffffff; color: #04152d; background: radial-gradient(circle at 10% 25%, #fff 0 2px, transparent 3px), radial-gradient(circle at 82% 78%, #fff 0 1.5px, transparent 2.5px), linear-gradient(120deg, #e0f2fe, #67e8f9 32%, #f0abfc 66%, #fde68a); box-shadow: inset 0 2px 4px #fff, 0 0 22px rgba(103,232,249,.8), 0 0 38px rgba(240,171,252,.5); text-shadow: 0 1px 0 rgba(255,255,255,.75); }
      .btn.primary::before { content: '✦'; position: absolute; top: 50%; right: 11px; color: #ffffff; font-size: 16px; line-height: 1; text-shadow: 0 0 7px #fff, 0 0 14px #0284c7; transform: translateY(-50%); animation: button-sparkle 1.3s ease-in-out infinite alternate; pointer-events: none; }
      .btn.primary.fx-shine::after { width: 46%; background: linear-gradient(90deg, transparent, rgba(255,255,255,.95), rgba(255,255,255,.35), transparent); animation-duration: 2.2s; }
      .btn.primary:hover:not(:disabled) { transform: translateY(-2px) scale(1.02); border-color: #fff; box-shadow: inset 0 2px 6px #fff, 0 0 30px rgba(103,232,249,.95), 0 0 48px rgba(240,171,252,.7); }
      .btn.primary:hover:not(:disabled)::before, .btn.primary:focus-visible::before { color: #fff; text-shadow: 0 0 9px #fff, 0 0 18px #f0abfc; }
      .btn.primary:active:not(:disabled) { transform: translateY(0) scale(.97); box-shadow: inset 0 1px 0 #fff, 0 0 0 6px rgba(103,232,249,.35), 0 0 30px rgba(240,171,252,.7); }
      .btn.primary:active:not(:disabled)::before { animation: none; opacity: 1; scale: 1.65; rotate: 45deg; }
      .btn.primary:focus-visible { outline: 3px solid #67e8f9; outline-offset: 3px; }
      .btn.primary:disabled::before { animation: none; }
      @keyframes button-sparkle { from { opacity: .55; scale: .78; rotate: -20deg; } to { opacity: 1; scale: 1.28; rotate: 20deg; } }
      @media (prefers-reduced-motion: reduce) { .btn.primary::before, .count::after { animation: none; } }
      .btn.ghost { background: rgba(12, 37, 74, .58); }

      .group {
        position: relative;
        border: 2px solid transparent;
        border-radius: 30px;
        background:
          radial-gradient(circle at 12% 18%, rgba(255,255,255,.22) 0 1.5px, transparent 2.5px) padding-box,
          radial-gradient(circle at 86% 24%, rgba(165,243,252,.35) 0 2px, transparent 3px) padding-box,
          radial-gradient(circle at 0% 0%, rgba(103,232,249,.22), transparent 36%) padding-box,
          radial-gradient(circle at 100% 100%, rgba(240,171,252,.22), transparent 38%) padding-box,
          linear-gradient(135deg, rgba(9, 30, 64, .78), rgba(22, 28, 82, .74) 52%, rgba(8, 52, 68, .78)) padding-box,
          linear-gradient(120deg, #ffffff, #67e8f9 25%, #f0abfc 52%, #fde68a 76%, #6ee7b7) border-box;
        box-shadow:
          inset 0 3px 0 rgba(255,255,255,.72),
          inset 0 0 28px rgba(103,232,249,.18),
          0 0 32px rgba(103,232,249,.32),
          0 0 60px rgba(240,171,252,.2),
          0 26px 64px -26px rgba(2, 8, 22, .9);
        backdrop-filter: blur(22px) saturate(180%);
        padding: 24px;
        margin-bottom: 22px;
      }
      .g-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
      .g-head h2 { position: relative; isolation: isolate; margin: 0; font-family: var(--font-display); font-size: 21px; font-weight: 700; color: #ffffff; text-shadow: 0 0 12px rgba(103,232,249,.8); }
      .g-head h2::before { content: ''; position: absolute; z-index: -1; inset: -7px -16px; border-radius: 50%; background: radial-gradient(ellipse, rgba(103,232,249,.42), rgba(240,171,252,.24) 48%, transparent 75%); filter: blur(8px); pointer-events: none; }
      .g-sub { font-size: 12.5px; color: var(--muted); }
      .count { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 700; color: #fde047; background: rgba(253,224,71,.18); border: 1px solid rgba(253,224,71,.55); border-radius: 99px; padding: 1px 10px; box-shadow: 0 0 12px rgba(253,224,71,.35); }
      .count::after { content: '✦'; color: #fff; font-size: 10px; text-shadow: 0 0 6px #fff, 0 0 10px #fde047; animation: button-sparkle 1.8s ease-in-out infinite alternate; animation-delay: -.7s; }
      .count.review { color: #fecdd3; background: rgba(253,164,175,.2); border-color: rgba(253,164,175,.65); box-shadow: 0 0 14px rgba(253,164,175,.4); }
      .count.review::after { color: #fda4af; animation-delay: -1.4s; }
      .empty { font-size: 14px; color: var(--muted); }
      .toggle { margin-left: auto; display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); cursor: pointer; }
      .toggle input { accent-color: #67e8f9; }

      .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
      .card {
        position: relative; overflow: hidden;
        border: 1.5px solid transparent; border-radius: 22px;
        background:
          radial-gradient(circle at 18% 22%, rgba(255,255,255,.35) 0 1.2px, transparent 2.2px) padding-box,
          radial-gradient(circle at 85% 70%, rgba(165,243,252,.45) 0 1.5px, transparent 2.5px) padding-box,
          linear-gradient(145deg, rgba(18, 52, 98, .82), rgba(34, 35, 98, .76) 52%, rgba(12, 68, 86, .82)) padding-box,
          linear-gradient(135deg, #ffffff, #67e8f9 30%, #f0abfc 62%, #fde68a 92%) border-box;
        padding: 17px; display: flex; flex-direction: column; gap: 10px;
        box-shadow: inset 0 2px 0 rgba(255,255,255,.65), 0 0 20px rgba(103,232,249,.26), 0 14px 32px -18px rgba(2,8,24,.85);
      }
      .card:hover { box-shadow: inset 0 2px 0 #fff, 0 0 28px rgba(103,232,249,.65), 0 0 46px rgba(240,171,252,.42); }
      .card::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(105deg, transparent 28%, rgba(103,232,249,.22) 42%, rgba(255,255,255,.72) 50%, rgba(240,171,252,.28) 58%, transparent 72%); opacity: 0; transform: translateX(-120%); pointer-events: none; }
      .card:hover::after, .card:focus-within::after { opacity: 1; transform: translateX(120%); transition: transform .75s ease-out, opacity .2s ease-out; }
      @media (prefers-reduced-motion: reduce) { .card::after { display: none; } }
      .c-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .c-key { font-weight: 700; font-size: 13px; color: #67e8f9; text-decoration: none; text-shadow: 0 0 10px rgba(103,232,249,.75); }
      .c-key:hover { text-decoration: underline; color: #ffffff; }
      .c-key.none { color: var(--muted-2); }
      .tk { font-size: 11.5px; color: #e0f2fe; background: rgba(103,232,249,.16); border: 1px solid rgba(165,243,252,.5); border-radius: var(--radius-xs); padding: 2px 8px; }
      .vd { margin-left: auto; font-size: 11.5px; font-weight: 700; padding: 2px 10px; border-radius: 99px; color: #022c22; background: linear-gradient(120deg, #a7f3d0, #67e8f9); box-shadow: 0 0 14px rgba(110,231,183,.65); }
      .vd.fail { color: #4c0519; background: linear-gradient(120deg, #fda4af, #f0abfc); box-shadow: 0 0 14px rgba(253,164,175,.65); }
      .c-summary { font-size: 14.5px; font-weight: 600; line-height: 1.55; color: #ffffff; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12.5px; color: var(--muted); }

      .move { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; }
      .move .lbl { color: var(--muted); font-size: 12.5px; }
      .arrow { color: #fde68a; text-shadow: 0 0 8px #fde68a; }
      .st { --c: var(--st-neutral); display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: #ffffff; }
      .st::before { content: ''; width: 8px; height: 8px; border-radius: 99px; background: var(--c); box-shadow: 0 0 10px var(--c); }

      .reason { font-size: 12.5px; color: var(--muted); }
      .reason.strong { color: #fda4af; font-size: 13px; font-weight: 600; }
      .drift { font-size: 12.5px; color: #fde047; }
      .actions, .link-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
      .link-row input { flex: 1; min-width: 120px; background: rgba(6, 22, 48, .8); border: 1.5px solid rgba(165,243,252,.6); color: #ffffff; border-radius: var(--radius-sm); padding: 7px 10px; font-size: 13.5px; }
      .link-row input:focus { outline: 2px solid #67e8f9; outline-offset: 1px; border-color: #ffffff; }

      .log { display: flex; flex-direction: column; }
      .log-row { display: grid; grid-template-columns: 110px 90px 100px 64px 1fr; align-items: center; gap: 10px; padding: 9px 8px; border-top: 1px solid rgba(165,243,252,.24); font-size: 13px; border-radius: 10px; transition: background .18s ease; }
      .log-row:hover { background: rgba(103,232,249,.12); }
      .log-row:first-child { border-top: none; }
      .log-row .t { color: var(--muted); font-size: 12px; }
      .log-row .vd { margin-left: 0; justify-self: start; }
      .outcome { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .outcome.transitioned { color: #ffffff; font-weight: 600; }

      @media (max-width: 1320px) {
        .masthead, .page { margin-left: 28px; margin-right: 28px; }
      }
      @media (max-width: 720px) {
        .masthead, .page { margin-left: 16px; margin-right: 16px; }
        .cards { grid-template-columns: 1fr; }
        .log-row { grid-template-columns: 90px 1fr auto; }
        .log-row .tk, .log-row .vd { display: none; }
        .outcome { grid-column: 1 / -1; white-space: normal; }
      }
    `,
  ],
})
export class UatVerdictsComponent implements OnInit {
  data: UatVerdictList | null = null;
  loading = true;
  error = false;
  processing = false;
  busyId: number | null = null;
  actionError: string | null = null;
  linkingId: number | null = null;
  linkKey = '';
  showSuperseded = false;

  constructor(private service: UatVerdictsService) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.service.list().subscribe({
      next: (d) => {
        this.data = d;
        this.loading = false;
      },
      error: () => {
        this.error = true;
        this.loading = false;
      },
    });
  }

  processNow(): void {
    this.processing = true;
    this.service.process().subscribe({
      next: () => {
        this.processing = false;
        this.load();
      },
      error: (e) => {
        this.processing = false;
        this.actionError = this.message(e);
      },
    });
  }

  /** สถานะสดยังเป็น UAT (ถ้าดึงสถานะสดไม่ได้ ให้ BE ตัดสินตอนกด) */
  canApprove(v: UatVerdict): boolean {
    const s = (v.liveStatus ?? v.jiraStatus ?? '').trim().toLowerCase();
    return !!v.jiraKey && (v.liveStatus == null || s === 'uat');
  }

  approve(v: UatVerdict): void {
    if (!confirm(`ย้าย ${v.jiraKey} (${v.ticketNo}) ไป ${v.targetStatus} ใน Jira?`)) return;
    this.run(v, this.service.approve(v.id));
  }

  dismiss(v: UatVerdict): void {
    if (!confirm(`ซ่อน ${v.ticketNo} จากรายการ? (ไม่แตะ Jira)`)) return;
    this.run(v, this.service.dismiss(v.id));
  }

  requeue(v: UatVerdict, jiraKey?: string): void {
    this.run(v, this.service.requeue(v.id, jiraKey?.trim() || undefined));
  }

  startLink(v: UatVerdict): void {
    this.linkingId = v.id;
    this.linkKey = v.jiraKey ?? '';
  }

  recentRows(): UatVerdict[] {
    const rows = this.data?.recent ?? [];
    return this.showSuperseded ? rows : rows.filter((r) => r.state !== 'superseded');
  }

  outcome(v: UatVerdict): string {
    switch (v.state) {
      case 'transitioned':
        return `${v.transitionedBy === 'auto' ? 'ย้ายอัตโนมัติ' : 'ย้ายจากเว็บ'} → ${v.targetStatus}`;
      case 'skipped':
        return `ข้าม — ${v.reason ?? ''}`;
      case 'dismissed':
        return 'ซ่อนแล้ว';
      case 'superseded':
        return `ถูกแทน — ${v.reason ?? ''}`;
      default:
        return v.state;
    }
  }

  color(status: string | null): string {
    return stageMeta(status).color;
  }

  private run(v: UatVerdict, req: ReturnType<UatVerdictsService['approve']>): void {
    this.busyId = v.id;
    this.actionError = null;
    req.subscribe({
      next: () => {
        this.busyId = null;
        this.linkingId = null;
        this.linkKey = '';
        this.load();
      },
      error: (e) => {
        this.busyId = null;
        this.actionError = this.message(e);
        this.load(); // BE อาจอัปเดต state แล้ว (เช่น 409 การ์ดขยับไปแล้ว)
      },
    });
  }

  private message(e: any): string {
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(', ') : m || e?.message || 'เกิดข้อผิดพลาด';
  }
}
