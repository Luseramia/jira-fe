import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { MainMergesService } from '../main-merges.service';
import {
  CardMergeState,
  MainMergesPage,
  MergeCard,
  MergeGroup,
  MergePrState,
  MergeTotals,
  RepoMerge,
  UnmatchedPr,
  UnmatchedReason,
} from '../models';
import { stageMeta } from '../tickets/status-chip';

interface RepoSlot {
  label: string;
  merge: RepoMerge | null;
  tip: string;
}

interface CardView {
  card: MergeCard;
  slots: RepoSlot[]; // ลำดับเดียวกับหัวคอลัมน์ repo ทุกแถว
  via: string | null; // ผูกมาจาก CR / ticket / หัวข้อ PR (ไม่โชว์ถ้ามาจากชื่อ branch ตรง ๆ)
}

interface GroupMeta {
  id: MergeGroup;
  tile: string; // ป้ายบนกล่องตัวเลข
  title: string;
  sub: string;
  empty: string;
  unit: string;
}

const PAGE_SIZE = 10;
const GROUP_META: Record<MergeGroup, GroupMeta> = {
  attn: { id: 'attn', tile: 'ต้องดู', title: 'ต้องดู', sub: 'สถานะ Jira ไม่ตรงกับของที่อยู่บน main', empty: 'ไม่มีการ์ดที่ต้องดู', unit: 'การ์ด' },
  waiting: { id: 'waiting', tile: 'รอ merge', title: 'รอ merge', sub: 'มี PR เข้า main ที่ยังเปิดอยู่', empty: 'ไม่มี PR ค้าง', unit: 'การ์ด' },
  merged: { id: 'merged', tile: 'merge แล้ว', title: 'merge แล้ว', sub: 'เข้า main ในช่วงที่เลือก เรียงจาก merge ล่าสุด', empty: 'ยังไม่มีการ์ดที่ merge ในช่วงนี้', unit: 'การ์ด' },
  unmatched: { id: 'unmatched', tile: 'ผูกการ์ดไม่ได้', title: 'PR ที่ไม่รู้ว่าเป็นงานไหน', sub: 'merge เข้า main ในช่วงที่เลือก แต่ผูกการ์ดไม่ได้', empty: 'ไม่มี PR ที่ผูกการ์ดไม่ได้', unit: 'PR' },
};

// วันที่แบบเดียวกับ Track Mail (ไทย ปี ค.ศ. เวลาไทย)
const DAY_FMT = new Intl.DateTimeFormat('th-TH-u-ca-gregory', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
const DAY_TIME_FMT = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok',
});
const fmt = (f: Intl.DateTimeFormat, d: string | null | undefined) => {
  if (!d) return '—';
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? '—' : f.format(t);
};

/**
 * แท็บ "Merge เข้า main" — PR ของ erp-backend / erp-frontend ที่ผูกกับการ์ด SE (jira-be docs/MAIN-MERGE-PLAN.md)
 * BE แบ่งหน้าให้ทีละกลุ่ม (กล่องตัวเลขด้านบน = ตัวเลือกกลุ่ม) · ค้นหาฝั่ง server
 */
@Component({
  selector: 'app-main-merges',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="6" cy="5" r="2.4"></circle><circle cx="6" cy="19" r="2.4"></circle><circle cx="18" cy="12" r="2.4"></circle>
            <path d="M6 7.4v9.2M6 8.5c0 2.6 2.4 3.5 5 3.5h4.6"></path>
          </svg>
          ❄️ PR erp-backend / erp-frontend ✦
        </div>
        <h1 class="fx-text">🎁 Merge เข้า main</h1>
      </div>

      <div class="metrics" role="group" aria-label="เลือกกลุ่มที่จะดู">
        <button type="button" *ngFor="let m of tiles" class="metric fx-lift" [ngClass]="'metric-' + m.id"
                [class.active]="group === m.id" [attr.aria-pressed]="group === m.id" (click)="setGroup(m.id)">
          <span class="metric-label">
            <span class="dot" *ngIf="m.id === 'attn'" [class.fx-ping]="!!data?.totals?.attn"></span>
            {{ m.tile }}<ng-container *ngIf="m.id === 'merged'"> · {{ days }} วัน</ng-container>
          </span>
          <span class="metric-value">
            <b [class.ready-number]="!!data">{{ data ? tileCount(data.totals, m.id) : '—' }}</b><small>{{ m.unit }}</small>
          </span>
          <span class="found" *ngIf="data?.found as f">พบ {{ tileCount(f, m.id) }}</span>
        </button>
      </div>
    </section>

    <main class="page">
      <div class="banner warn" *ngIf="data?.notReady">{{ data?.notReady }}</div>
      <ng-container *ngIf="data?.sync as s">
        <div class="banner warn" *ngIf="!s.prSyncedAt">
          ยังไม่มีข้อมูล PR — import workflow n8n <span class="mono">n8n/main-merge-sync.json</span> แล้วกด Execute
        </div>
        <div class="banner warn" *ngIf="s.prSyncedAt && minutesAgo(s.prSyncedAt) > 60">
          PR sync ล่าสุด {{ ago(s.prSyncedAt) }} — workflow n8n อาจหยุดทำงาน
        </div>
        <div class="banner warn" *ngIf="!s.sheetSyncedAt">ยังไม่มีข้อมูล sheet CR — branch release/CR-… จะผูกการ์ดไม่ได้</div>
        <div class="banner warn" *ngIf="s.sheetSyncedAt && minutesAgo(s.sheetSyncedAt) > 180">
          sheet CR sync ล่าสุด {{ ago(s.sheetSyncedAt) }}
        </div>
      </ng-container>


      <section class="list-panel" [attr.aria-label]="meta[group].title" [attr.aria-busy]="loading">
        <div class="toolbar">
          <div class="seg" role="group" aria-label="ช่วงเวลา">
            <button *ngFor="let d of dayOptions" type="button" class="seg-btn" [class.active]="days === d"
                    [class.fx-shine]="days === d" [attr.aria-pressed]="days === d" (click)="setDays(d)">{{ d }} วัน</button>
          </div>
          <label class="searchbox">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>
            </svg>
            <span class="sr-only">ค้นหา SE, CR, branch หรือชื่องาน</span>
            <input type="search" [(ngModel)]="q" (ngModelChange)="search()" placeholder="ค้นหา SE, CR, branch หรือชื่องาน…" />
          </label>
          <button class="refresh" type="button" (click)="load(true)" [disabled]="loading">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"></path>
            </svg>
            รีเฟรช
          </button>
        </div>

        <div class="g-head">
          <h2>{{ meta[group].title }}</h2>
          <span class="count num" [ngClass]="'c-' + group">{{ data?.total ?? '—' }}</span>
          <span class="g-sub">{{ meta[group].sub }}</span>
          <label class="toggle" *ngIf="group === 'unmatched'">
            <input type="checkbox" [(ngModel)]="noRef" (ngModelChange)="setNoRef()" />
            รวมที่ไม่มีเลขงาน <span class="num">({{ data?.totals?.unmatchedNoRef ?? 0 }})</span>
          </label>
        </div>

        <div class="state" *ngIf="loading && !data">กำลังโหลดข้อมูล merge…</div>
        <div class="state error" *ngIf="!loading && error">
          โหลดข้อมูลไม่ได้ — ระบบ API อาจไม่ทำงาน
          <button type="button" (click)="load(true)">ลองใหม่</button>
        </div>

        <ng-container *ngIf="data && !data.notReady && !error">
          <div class="empty" *ngIf="!data.total">
            {{ q.trim() ? 'ไม่พบในกลุ่มนี้' : meta[group].empty }}
            <ng-container *ngIf="elsewhere.length">
              — พบใน
              <button type="button" class="jump" *ngFor="let e of elsewhere" (click)="setGroup(e.id)">{{ e.title }} ({{ e.n }})</button>
            </ng-container>
          </div>

          <div class="grid" role="table" *ngIf="group !== 'unmatched' && views.length"
               [class.busy]="loading" [style.--repos]="repoLabels.length" [attr.aria-label]="meta[group].title">
            <div class="grid-head" role="row">
              <span role="columnheader">การ์ด Jira</span>
              <span role="columnheader">งาน · ผู้รับผิดชอบ</span>
              <span role="columnheader">สถานะ Jira</span>
              <span role="columnheader" *ngFor="let l of repoLabels">{{ l }}</span>
            </div>
            <div class="grid-row" role="row" *ngFor="let v of views; trackBy: trackRow">
              <div class="key-cell" role="cell">
                <a class="jira-key mono" [href]="v.card.url" target="_blank" rel="noopener">{{ v.card.key }} ↗</a>
                <span class="merge-pill" [ngClass]="v.card.state">{{ stateLabel[v.card.state] }}</span>
              </div>
              <div class="summary-cell" role="cell">
                <span class="title" [title]="v.card.summary || ''">{{ v.card.summary || '— ไม่พบชื่องาน —' }}</span>
                <span class="sub">
                  {{ v.card.assignee || 'ไม่ระบุผู้รับผิดชอบ' }}<ng-container *ngIf="v.via"> · ผูกจาก <span class="mono">{{ v.via }}</span></ng-container>
                </span>
                <span class="flag-note" *ngIf="v.card.flagText"><i class="dot"></i>{{ v.card.flagText }}</span>
              </div>
              <div role="cell">
                <span class="jira-status" [style.--c]="color(v.card.status)">
                  {{ v.card.status || 'ไม่ทราบสถานะ' }}<small *ngIf="v.card.statusSource === 'db'">DB</small>
                </span>
              </div>
              <div class="repo-cell" role="cell" *ngFor="let s of v.slots; trackBy: trackSlot">
                <span class="repo-label" aria-hidden="true">{{ s.label }}</span>
                <a class="repo-chip" *ngIf="s.merge as m; else noPr" [ngClass]="m.state"
                   [attr.href]="m.latest.url" target="_blank" rel="noopener" [title]="s.tip"
                   [attr.aria-label]="s.label + ' PR #' + m.latest.number + ' ' + prStateLabel[m.state]">
                  <span class="ic" aria-hidden="true">{{ icon[m.state] }}</span>
                  <b>#{{ m.latest.number }}</b>
                  <small>{{ m.state === 'merged' ? day(m.latest.mergedAt) : prStateLabel[m.state] }}</small>
                  <em *ngIf="m.prs.length > 1">+{{ m.prs.length - 1 }}</em>
                </a>
                <ng-template #noPr><span class="repo-chip none">ไม่มี PR</span></ng-template>
              </div>
            </div>
          </div>

          <div class="log" *ngIf="group === 'unmatched' && data.unmatched.length" [class.busy]="loading">
            <div class="log-row" *ngFor="let u of data.unmatched; trackBy: trackPr">
              <span class="t">{{ dayTime(u.mergedAt) }}</span>
              <span class="repo-tag">{{ u.repoLabel }}</span>
              <a class="pr mono" [attr.href]="u.url" target="_blank" rel="noopener">#{{ u.number }}</a>
              <span class="br mono" [title]="u.title || u.branch">{{ u.branch }}</span>
              <span class="why" [ngClass]="u.reason">
                {{ reasonLabel[u.reason] }}<ng-container *ngIf="u.via"> · <span class="mono">{{ u.via }}</span></ng-container>
              </span>
            </div>
          </div>

          <nav class="pager" aria-label="เปลี่ยนหน้า" *ngIf="data.total > 0">
            <span>แสดง {{ rangeFrom }}–{{ rangeTo }} จาก {{ data.total }} {{ meta[group].unit }}</span>
            <div class="page-buttons" *ngIf="lastPage > 1">
              <button type="button" class="round" (click)="go(page - 1)" [disabled]="loading || page <= 1" aria-label="หน้าก่อนหน้า">‹</button>
              <button type="button" class="round" *ngFor="let p of pageNumbers" [class.current]="p === page"
                      [attr.aria-current]="p === page ? 'page' : null" [disabled]="loading" (click)="go(p)">{{ p }}</button>
              <button type="button" class="round" (click)="go(page + 1)" [disabled]="loading || page >= lastPage" aria-label="หน้าถัดไป">›</button>
            </div>
          </nav>
        </ng-container>
      </section>

      <p class="sync" *ngIf="data?.sync?.prSyncedAt">
        PR <b class="num">{{ data?.sync?.prCount | number }}</b> ใบ · sync {{ ago(data?.sync?.prSyncedAt) }}
        <span aria-hidden="true">✦</span>
        sheet CR <b class="num">{{ data?.sync?.sheetRows | number }}</b> เลข · sync {{ ago(data?.sync?.sheetSyncedAt) }}
      </p>
    </main>
  `,
  styles: [`
    .hero, .page { position: relative; max-width: 1256px; margin: 0 auto; }
    .hero { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 28px; padding: 30px 0 27px; }
    .hero-copy { display: flex; flex-direction: column; gap: 8px; flex: 1 1 360px; min-width: 0; }
    .eyebrow { display: inline-flex; align-items: center; gap: 8px; color: #f0abfc; font-size: 13.5px; font-weight: 700; text-shadow: 0 0 12px rgba(240,171,252,.85); }
    .eyebrow svg { width: 17px; height: 17px; filter: drop-shadow(0 0 8px #f0abfc); }
    h1 { position: relative; isolation: isolate; width: max-content; max-width: 100%; margin: 0; font: 700 clamp(38px, 4vw, 54px)/1.15 var(--font-display); letter-spacing: -.035em; color: #ffffff; background: linear-gradient(90deg, #ffffff, #67e8f9, #f0abfc, #fde68a, #6ee7b7, #ffffff); background-clip: text; -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    h1::before { content: ''; position: absolute; z-index: -1; inset: -22px -40px -16px -30px; border-radius: 50%; background: radial-gradient(ellipse at 21% 54%, rgba(103,232,249,.55), transparent 61%), radial-gradient(ellipse at 65% 42%, rgba(240,171,252,.52), transparent 62%), radial-gradient(ellipse at 96% 66%, rgba(110,231,183,.42), transparent 53%); filter: blur(18px); pointer-events: none; }

    /* กล่องตัวเลข = ปุ่มเลือกกลุ่ม (Holographic Ice Gems) */
    .metrics { display: flex; flex-wrap: wrap; gap: 12px; }
    .metric {
      --metric-edge: linear-gradient(135deg, rgba(255,255,255,.8), #67e8f9 45%, #f0abfc);
      --metric-edge-on: linear-gradient(135deg, #ffffff, #67e8f9 30%, #f0abfc 65%, #fde68a);
      position: relative; overflow: hidden;
      display: flex; flex-direction: column; justify-content: center; gap: 3px;
      min-width: 142px; min-height: 100px; padding: 14px 18px;
      border: 2px solid transparent; border-radius: 26px;
      background:
        radial-gradient(circle at 18% 24%, rgba(255,255,255,.32) 0 1.5px, transparent 2.5px) padding-box,
        radial-gradient(circle at 84% 72%, rgba(165,243,252,.42) 0 1.5px, transparent 2.5px) padding-box,
        linear-gradient(145deg, rgba(13, 42, 84, .82), rgba(26, 32, 90, .78)) padding-box,
        var(--metric-edge) border-box;
      box-shadow: inset 0 3px 0 rgba(255,255,255,.72), 0 0 20px rgba(103,232,249,.28), 0 18px 40px -22px rgba(2,8,24,.88);
      backdrop-filter: blur(16px);
      font: inherit; color: inherit; text-align: left;
    }
    .metric:hover { box-shadow: inset 0 3px 0 #fff, 0 0 28px rgba(103,232,249,.68), 0 0 44px rgba(240,171,252,.4); }
    .metric.active {
      background:
        radial-gradient(circle at 18% 24%, rgba(255,255,255,.55) 0 1.8px, transparent 2.8px) padding-box,
        linear-gradient(145deg, rgba(20, 62, 118, .92), rgba(44, 42, 118, .88)) padding-box,
        var(--metric-edge-on) border-box;
      box-shadow: inset 0 3px 2px #fff, 0 0 0 3px rgba(103,232,249,.4), 0 0 32px rgba(103,232,249,.85), 0 0 56px rgba(240,171,252,.55);
    }
    .metric::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(105deg, transparent 28%, rgba(103,232,249,.25) 42%, rgba(255,255,255,.78) 50%, rgba(240,171,252,.28) 58%, transparent 72%); opacity: 0; transform: translateX(-120%); pointer-events: none; }
    .metric:hover::after, .metric:focus-visible::after { opacity: 1; transform: translateX(120%); transition: transform .7s ease-out, opacity .2s ease-out; }
    .metric:focus-visible { outline: 3px solid #67e8f9; outline-offset: 3px; }
    .metric-attn { --metric-edge: linear-gradient(135deg, #ffffff, #fda4af 50%, #f0abfc); --metric-edge-on: linear-gradient(135deg, #ffffff, #fda4af 35%, #f0abfc 70%, #fde68a); }
    .metric-waiting { --metric-edge: linear-gradient(135deg, #ffffff, #fde047 50%, #f0abfc); --metric-edge-on: linear-gradient(135deg, #ffffff, #fde047 35%, #fdba74 70%, #f0abfc); }
    .metric-merged { --metric-edge: linear-gradient(135deg, #ffffff, #6ee7b7 50%, #67e8f9); --metric-edge-on: linear-gradient(135deg, #ffffff, #6ee7b7 35%, #67e8f9 70%, #fde68a); }
    .metric-label { display: inline-flex; align-items: center; gap: 8px; color: #bae6fd; font-size: 13px; font-weight: 700; white-space: nowrap; }
    .metric-attn .metric-label { color: #fecdd3; }
    .metric-waiting .metric-label { color: #fef08a; }
    .metric-value { display: flex; align-items: baseline; gap: 6px; }
    .metric-value b { position: relative; display: inline-block; font: 700 38px/1.1 var(--font-display); color: #67e8f9; text-shadow: 0 0 16px rgba(103,232,249,.8); }
    .metric-value b.ready-number::after { content: '✦'; position: absolute; top: -7px; right: -12px; color: #ffffff; font: 700 14px/1 var(--font-display); text-shadow: 0 0 7px #fff, 0 0 14px #67e8f9; animation: metric-glint 1.5s ease-in-out infinite alternate; pointer-events: none; }
    .metric-attn .metric-value b { color: #fda4af; text-shadow: 0 0 16px rgba(253,164,175,.85); }
    .metric-attn .metric-value b.ready-number::after { color: #fda4af; animation-delay: -.8s; }
    .metric-waiting .metric-value b { color: #fde047; text-shadow: 0 0 16px rgba(253,224,71,.85); }
    .metric-waiting .metric-value b.ready-number::after { color: #fde047; animation-delay: -1.1s; }
    .metric-merged .metric-value b { color: #6ee7b7; text-shadow: 0 0 16px rgba(110,231,183,.85); }
    .metric-merged .metric-value b.ready-number::after { color: #6ee7b7; animation-delay: -1.5s; }
    .metric-unmatched .metric-value b { color: #e0f2fe; }
    .metric-value small { color: #e0f2fe; font-size: 14px; }
    .found { position: absolute; top: 10px; right: 12px; padding: 1px 8px; border-radius: 999px; background: rgba(6,22,48,.85); border: 1px solid #67e8f9; color: #67e8f9; font-size: 11px; font-weight: 700; box-shadow: 0 0 10px rgba(103,232,249,.5); }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #fda4af; box-shadow: 0 0 10px #fda4af; flex: 0 0 8px; }

    .page { padding-bottom: 80px; }
    .banner { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; border: 1.5px solid rgba(165,243,252,.5); background: rgba(10, 33, 68, .78); backdrop-filter: blur(14px); border-radius: 18px; padding: 12px 16px; margin-bottom: 14px; font-size: 14px; color: #e0f2fe; }
    .banner.warn { color: #fde68a; border-color: rgba(253,224,71,.65); background: rgba(28, 36, 68, .82); box-shadow: 0 0 20px rgba(253,224,71,.22); }

    .list-panel {
      display: flex; flex-direction: column; gap: 16px; padding: 24px;
      border: 2px solid transparent; border-radius: 30px;
      background:
        radial-gradient(circle at 14% 16%, rgba(255,255,255,.22) 0 1.5px, transparent 2.5px) padding-box,
        radial-gradient(circle at 86% 24%, rgba(165,243,252,.35) 0 2px, transparent 3px) padding-box,
        radial-gradient(circle at 0% 0%, rgba(103,232,249,.22), transparent 34%) padding-box,
        radial-gradient(circle at 100% 100%, rgba(240,171,252,.22), transparent 36%) padding-box,
        linear-gradient(135deg, rgba(9, 30, 64, .8), rgba(22, 28, 82, .76) 52%, rgba(8, 52, 68, .8)) padding-box,
        linear-gradient(120deg, #ffffff, #67e8f9 25%, #f0abfc 52%, #fde68a 76%, #6ee7b7) border-box;
      box-shadow:
        inset 0 3px 0 rgba(255,255,255,.75),
        inset 0 0 28px rgba(103,232,249,.18),
        0 0 34px rgba(103,232,249,.34),
        0 0 64px rgba(240,171,252,.22),
        0 26px 64px -26px rgba(2, 8, 22, .92);
      backdrop-filter: blur(22px) saturate(180%);
    }
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
    .seg { display: flex; gap: 5px; padding: 5px; border-radius: 999px; background: rgba(6, 22, 48, .72); border: 1.5px solid rgba(165,243,252,.55); box-shadow: inset 0 0 14px rgba(103,232,249,.2); }
    .seg-btn { min-height: 40px; padding: 0 16px; border: 1px solid transparent; border-radius: 999px; background: transparent; color: #e0f2fe; font: 700 14px var(--font-body); white-space: nowrap; transition: background .18s ease, box-shadow .18s ease; }
    .seg-btn:hover:not(.active) { background: rgba(103,232,249,.18); }
    .seg-btn.active { border-color: #ffffff; color: #04152d; background: linear-gradient(120deg, #e0f2fe, #67e8f9 36%, #f0abfc 72%, #fde68a); box-shadow: inset 0 2px 4px #fff, 0 0 18px rgba(103,232,249,.8); text-shadow: 0 1px 0 rgba(255,255,255,.75); }
    .searchbox { display: flex; align-items: center; gap: 10px; min-height: 50px; flex: 1 1 320px; padding: 0 16px; border: 1.5px solid rgba(165,243,252,.6); border-radius: 18px; background: rgba(7, 24, 52, .76); color: #67e8f9; box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 0 18px rgba(103,232,249,.25); }
    .searchbox:focus-within { border-color: #ffffff; box-shadow: 0 0 0 3px rgba(103,232,249,.45), 0 0 24px rgba(240,171,252,.45); }
    .searchbox svg, .refresh svg { width: 19px; height: 19px; flex: 0 0 19px; }
    .searchbox svg { filter: drop-shadow(0 0 8px #67e8f9); }
    .searchbox input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: #ffffff; font: 15px var(--font-body); }
    .searchbox input::placeholder { color: #93c5fd; }
    button { font-family: var(--font-body); cursor: pointer; }
    .refresh { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 50px; padding: 0 20px; border: 1.5px solid rgba(165,243,252,.68); border-radius: 18px; background: linear-gradient(135deg, rgba(16,52,98,.85), rgba(34,38,102,.82)); color: #ffffff; font-size: 14px; font-weight: 700; box-shadow: inset 0 1px 0 rgba(255,255,255,.55), 0 0 16px rgba(103,232,249,.32); transition: transform .18s ease, box-shadow .18s ease; }
    .refresh::after { content: '✦'; position: absolute; top: 4px; right: 7px; color: #fde047; font-size: 12px; line-height: 1; text-shadow: 0 0 6px #fff, 0 0 12px #fde047; opacity: .85; transform: scale(.9) rotate(-10deg); transition: opacity .2s ease, transform .2s ease; pointer-events: none; }
    .refresh:hover:not(:disabled), .refresh:focus-visible { border-color: #ffffff; transform: translateY(-2px); box-shadow: inset 0 1px 0 #fff, 0 0 24px rgba(103,232,249,.75), 0 0 38px rgba(240,171,252,.45); }
    .refresh:hover:not(:disabled)::after, .refresh:focus-visible::after { opacity: 1; transform: scale(1.3) rotate(22deg); }
    .refresh:active:not(:disabled) { transform: scale(.96); }
    button:disabled { opacity: .45; cursor: not-allowed; }
    button:focus-visible, a:focus-visible, .toggle:focus-within { outline: 3px solid #67e8f9; outline-offset: 2px; }

    .g-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .g-head h2 { position: relative; isolation: isolate; margin: 0; font: 700 21px var(--font-display); color: #ffffff; text-shadow: 0 0 12px rgba(103,232,249,.8); }
    .g-head h2::before { content: ''; position: absolute; z-index: -1; inset: -7px -16px; border-radius: 50%; background: radial-gradient(ellipse, rgba(103,232,249,.42), rgba(240,171,252,.24) 48%, transparent 75%); filter: blur(8px); pointer-events: none; }
    .g-sub { font-size: 12.5px; color: var(--muted); }
    .count { --k: #67e8f9; display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 700; color: var(--k); background: color-mix(in srgb, var(--k) 18%, transparent); border: 1px solid color-mix(in srgb, var(--k) 55%, transparent); border-radius: 99px; padding: 1px 10px; box-shadow: 0 0 12px color-mix(in srgb, var(--k) 35%, transparent); }
    .count::after { content: '✦'; color: #fff; font-size: 10px; text-shadow: 0 0 6px #fff, 0 0 10px var(--k); animation: metric-glint 1.8s ease-in-out infinite alternate; }
    .count.c-attn { --k: #fda4af; }
    .count.c-waiting { --k: #fde047; }
    .count.c-merged { --k: #6ee7b7; }
    .count.c-unmatched { --k: #bae6fd; }
    .toggle { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border: 1px solid rgba(165,243,252,.55); border-radius: 999px; background: rgba(12, 38, 78, .75); color: #e0f2fe; font-size: 13px; cursor: pointer; }
    .toggle input { accent-color: #67e8f9; }

    .state { display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 12px; min-height: 210px; color: var(--muted); }
    .state.error { color: #fda4af; }
    .state button { padding: 9px 16px; border: 1.5px solid #67e8f9; border-radius: 14px; background: rgba(12,38,78,.85); color: #ffffff; }
    .empty { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 120px; justify-content: center; color: var(--muted); font-size: 14px; }
    .jump { padding: 5px 13px; border: 1.5px solid #67e8f9; border-radius: 999px; background: rgba(14,45,88,.85); color: #ffffff; font-size: 13px; font-weight: 700; box-shadow: 0 0 12px rgba(103,232,249,.4); }
    .jump:hover { border-color: #ffffff; box-shadow: 0 0 20px rgba(103,232,249,.8); }
    .busy { opacity: .5; transition: opacity .15s ease; }

    /* แถวแบบเดียวกับตาราง Track Mail — div grid */
    .grid { display: flex; flex-direction: column; gap: 9px; }
    .grid-head, .grid-row { display: grid; grid-template-columns: minmax(128px, .7fr) minmax(240px, 2.3fr) minmax(130px, .85fr) repeat(var(--repos, 2), minmax(150px, 1fr)); align-items: center; gap: 14px; }
    .grid-head { padding: 0 16px; color: #bae6fd; font-size: 12.5px; font-weight: 700; white-space: nowrap; text-shadow: 0 0 10px rgba(103,232,249,.45); }
    .grid-row { position: relative; overflow: hidden; padding: 13px 16px; border: 1.5px solid rgba(165,243,252,.28); border-radius: 18px; background: rgba(15, 44, 86, .74); transition: background-color .2s ease, border-color .2s ease, box-shadow .2s ease; }
    .grid-row:hover, .grid-row:focus-within { background: rgba(24, 66, 122, .88); border-color: #67e8f9; box-shadow: 0 0 22px rgba(103,232,249,.35), 0 0 36px rgba(240,171,252,.2); }
    .grid-row::after { content: ''; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 24%, rgba(103,232,249,.28) 44%, rgba(255,255,255,.68) 50%, rgba(240,171,252,.28) 56%, transparent 76%); transform: translateX(-130%); pointer-events: none; }
    .grid-row:hover::after { transform: translateX(130%); transition: transform .62s ease-out; }

    .key-cell { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
    .jira-key { color: #67e8f9; font-size: 12.5px; font-weight: 700; text-decoration: none; white-space: nowrap; text-shadow: 0 0 10px rgba(103,232,249,.7); }
    .jira-key:hover { color: #ffffff; text-decoration: underline; }
    .merge-pill { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
    .merge-pill.merged { background: linear-gradient(120deg, #a7f3d0, #67e8f9); color: #022c22; box-shadow: 0 0 12px rgba(110,231,183,.55); }
    .merge-pill.partial, .merge-pill.open { background: linear-gradient(135deg, #fde047, #fed7aa); color: #451a03; box-shadow: 0 0 12px rgba(253,224,71,.5); }
    .merge-pill.none { background: linear-gradient(135deg, #fda4af, #f0abfc); color: #4c0519; box-shadow: 0 0 12px rgba(253,164,175,.5); }

    .summary-cell { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .title { color: #ffffff; font-weight: 700; line-height: 1.45; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .sub { color: #bae6fd; font-size: 12.5px; }
    .sub .mono { color: #fde68a; font-size: 12px; }
    .flag-note { display: inline-flex; align-items: center; gap: 6px; width: fit-content; margin-top: 5px; padding: 3px 11px; border-radius: 999px; background: rgba(253,164,175,.22); border: 1px solid rgba(253,164,175,.65); color: #fecdd3; font-size: 12px; font-weight: 700; }
    .flag-note .dot { width: 7px; height: 7px; flex-basis: 7px; animation: holo-ping 1.5s ease-out infinite; }

    .jira-status { --c: var(--st-neutral); display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: rgba(8, 28, 60, .78); border: 1px solid color-mix(in srgb, var(--c) 65%, rgba(255,255,255,.35)); color: #ffffff; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .jira-status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--c); box-shadow: 0 0 8px var(--c); }
    .jira-status small { padding: 0 5px; border-radius: 6px; background: rgba(103,232,249,.22); color: #bae6fd; font-size: 10.5px; font-weight: 600; }

    .repo-cell { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .repo-label { display: none; }
    .repo-chip { display: inline-flex; align-items: baseline; gap: 6px; padding: 6px 12px; border: 1.5px solid transparent; border-radius: 14px; color: inherit; font-size: 13px; text-decoration: none; white-space: nowrap; transition: border-color .2s ease, box-shadow .2s ease, transform .2s ease; }
    .repo-chip.merged { background: linear-gradient(135deg, rgba(110,231,183,.28), rgba(103,232,249,.28)); border-color: rgba(110,231,183,.75); color: #d1fae5; box-shadow: 0 0 12px rgba(110,231,183,.3); }
    .repo-chip.open { background: linear-gradient(135deg, rgba(253,224,71,.26), rgba(251,146,60,.24)); border-color: rgba(253,224,71,.75); color: #fef08a; box-shadow: 0 0 12px rgba(253,224,71,.3); }
    .repo-chip.closed { background: rgba(148,163,184,.18); border-color: rgba(148,163,184,.45); color: #cbd5e1; }
    .repo-chip.none { background: transparent; border: 1.5px dashed rgba(165,243,252,.35); color: #7dd3fc; font-size: 12.5px; }
    a.repo-chip:hover { border-color: #ffffff; box-shadow: 0 0 18px rgba(103,232,249,.7); transform: translateY(-2px); }
    .repo-chip .ic { font-size: 11px; }
    .repo-chip b { font: 700 13px var(--font-mono); }
    .repo-chip small { font-size: 12px; font-weight: 600; }
    .repo-chip em { font-style: normal; font-size: 11.5px; opacity: .85; }

    .log { display: flex; flex-direction: column; gap: 7px; }
    .log-row { display: grid; grid-template-columns: 112px 40px 64px minmax(0, 1.5fr) minmax(0, 1fr); align-items: center; gap: 12px; padding: 10px 16px; border: 1.5px solid rgba(165,243,252,.26); border-radius: 16px; background: rgba(15, 44, 86, .74); font-size: 13px; transition: background-color .2s ease, border-color .2s ease, box-shadow .2s ease; }
    .log-row:hover { background: rgba(24, 66, 122, .88); border-color: #67e8f9; box-shadow: 0 0 18px rgba(103,232,249,.3); }
    .log-row .t { color: #bae6fd; font-size: 12.5px; white-space: nowrap; }
    .repo-tag { justify-self: start; padding: 1px 8px; border-radius: 8px; background: rgba(240,171,252,.22); border: 1px solid rgba(240,171,252,.55); color: #fdf4ff; font: 700 11.5px var(--font-mono); }
    .pr { color: #67e8f9; font-weight: 700; text-decoration: none; text-shadow: 0 0 8px rgba(103,232,249,.6); }
    .pr:hover { color: #ffffff; text-decoration: underline; }
    .br { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #ffffff; font-size: 12.5px; }
    .why { justify-self: start; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 10px; border-radius: 999px; background: rgba(253,224,71,.2); border: 1px solid rgba(253,224,71,.55); color: #fef08a; font-size: 12px; font-weight: 700; }
    .why.no_ref { background: rgba(148,163,184,.2); border-color: rgba(148,163,184,.45); color: #e2e8f0; }

    .pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; color: var(--muted); font-size: 13px; }
    .page-buttons { display: flex; gap: 8px; }
    .round { display: grid; place-items: center; width: 44px; height: 44px; border: 1.5px solid rgba(165,243,252,.55); border-radius: 50%; background: rgba(12, 38, 78, .75); color: #e0f2fe; font-size: 15px; font-weight: 700; transition: transform .18s ease, box-shadow .18s ease; }
    .round:hover:not(:disabled) { border-color: #ffffff; transform: translateY(-2px); box-shadow: 0 0 16px rgba(103,232,249,.65); }
    .round.current { border-color: #ffffff; background: linear-gradient(120deg, #67e8f9, #f0abfc 55%, #fde68a); color: #04152d; box-shadow: 0 0 22px rgba(103,232,249,.85), 0 0 34px rgba(240,171,252,.55); }
    .round.current:disabled { opacity: 1; }
    .sync { margin: 14px 6px 0; color: #bae6fd; font-size: 12.5px; }
    .sync b { color: #fde68a; }
    .sync span { margin: 0 6px; color: #67e8f9; text-shadow: 0 0 8px #67e8f9; }

    @keyframes metric-glint { from { opacity: .5; transform: rotate(-20deg) scale(.75); } to { opacity: 1; transform: rotate(18deg) scale(1.18); } }
    @media (prefers-reduced-motion: reduce) { .metric-value b.ready-number::after, .count::after, .flag-note .dot { animation: none; } .metric::after, .grid-row::after { display: none; } }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    @media (max-width: 1320px) { .hero, .page { margin-left: 28px; margin-right: 28px; } }
    @media (max-width: 900px) {
      .hero { align-items: flex-start; }
      .metrics { width: 100%; }
      .metric { flex: 1; }
      .grid-head { display: none; }
      .grid-row { grid-template-columns: 1fr; gap: 8px; }
      .key-cell { flex-direction: row; align-items: center; }
      .repo-label { display: inline; min-width: 22px; color: #6e5c88; font: 700 12px var(--font-display); }
      .log-row { grid-template-columns: 96px 36px 1fr; }
      .log-row .br, .log-row .why { grid-column: 1 / -1; }
      .toggle { margin-left: 0; }
    }
    @media (max-width: 620px) {
      .hero, .page { margin-left: 16px; margin-right: 16px; }
      .hero { padding-top: 26px; }
      .metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .metric { min-width: 0; min-height: 84px; padding: 11px 12px; border-radius: 20px; }
      .metric-label { font-size: 11.5px; }
      .metric-value b { font-size: 28px; }
      .metric-value small { font-size: 11px; }
      .seg { width: 100%; }
      .seg-btn { flex: 1; }
      .refresh { flex: 1; }
      .list-panel { padding: 16px; border-radius: 24px; }
      .pager { justify-content: center; }
    }
  `],
})
export class MainMergesComponent implements OnInit, OnDestroy {
  readonly dayOptions = [7, 30, 90];
  readonly meta = GROUP_META;
  readonly tiles = [GROUP_META.attn, GROUP_META.waiting, GROUP_META.merged, GROUP_META.unmatched];
  readonly stateLabel: Record<CardMergeState, string> = {
    merged: 'เข้า main แล้ว',
    partial: 'เข้าบางส่วน',
    open: 'รอ merge',
    none: 'ไม่มี PR',
  };
  readonly prStateLabel: Record<MergePrState, string> = { merged: 'merged', open: 'รอ merge', closed: 'ปิดไม่ merge' };
  readonly icon: Record<MergePrState, string> = { merged: '✓', open: '●', closed: '✕' };
  readonly reasonLabel: Record<UnmatchedReason, string> = {
    cr_not_in_sheet: 'CR ยังไม่อยู่ใน sheet',
    cr_no_se: 'CR ใน sheet ยังไม่ผูก SE',
    ticket_no_se: 'ticket ยังไม่ผูก SE',
    no_ref: 'ไม่มีเลขงานในชื่อ branch',
  };

  days = 30;
  group: MergeGroup = 'attn';
  page = 1;
  q = '';
  noRef = false;
  data: MainMergesPage | null = null;
  loading = true;
  error = false;

  // view model — ประกอบตอนได้ข้อมูลหน้าใหม่ (template ไม่ต้องคำนวณทุกรอบ change detection)
  views: CardView[] = [];
  repoLabels: string[] = [];
  elsewhere: { id: MergeGroup; title: string; n: number }[] = [];

  private autoGroup = true; // ครั้งแรกให้ BE เลือกกลุ่มแรกที่มีรายการ
  private requestId = 0;
  private search$ = new Subject<void>();
  private destroy$ = new Subject<void>();

  constructor(private service: MainMergesService) {}

  ngOnInit(): void {
    this.search$.pipe(debounceTime(350), takeUntil(this.destroy$)).subscribe(() => {
      this.page = 1;
      this.load();
    });
    this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** fresh = ปุ่มรีเฟรช (BE รอเช็คข้อมูลใหม่) · อย่างอื่นตอบจาก snapshot ของ BE ทันที */
  load(fresh = false): void {
    const requestId = ++this.requestId;
    this.loading = true;
    this.error = false;
    this.service
      .list({
        days: this.days,
        group: this.autoGroup ? undefined : this.group,
        page: this.page,
        limit: PAGE_SIZE,
        q: this.q.trim() || undefined,
        noRef: this.noRef,
        fresh,
      })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (d) => {
          if (requestId !== this.requestId) return; // คำตอบของคำขอเก่า (กดเร็ว ๆ)
          this.apply(d);
          this.loading = false;
        },
        error: () => {
          if (requestId !== this.requestId) return;
          this.error = true;
          this.loading = false;
        },
      });
  }

  search(): void {
    this.search$.next();
  }

  setGroup(g: MergeGroup): void {
    this.autoGroup = false;
    if (g === this.group && !this.loading && this.data) return;
    this.group = g;
    this.page = 1;
    this.load();
  }

  setDays(d: number): void {
    if (d === this.days) return;
    this.days = d;
    this.page = 1;
    this.load();
  }

  setNoRef(): void {
    this.page = 1;
    this.load();
  }

  go(p: number): void {
    if (p < 1 || p > this.lastPage || p === this.page) return;
    this.page = p;
    this.load();
  }

  /** ตัวเลขบนกล่อง — กลุ่ม PR ผูกไม่ได้ นับตาม toggle "รวมที่ไม่มีเลขงาน" */
  tileCount(t: MergeTotals, g: MergeGroup): number {
    if (g === 'unmatched') return this.noRef ? t.unmatched : t.unmatched - t.unmatchedNoRef;
    return t[g];
  }

  get lastPage(): number {
    return this.data ? Math.max(1, Math.ceil(this.data.total / this.data.limit)) : 1;
  }

  get rangeFrom(): number {
    return this.data?.total ? (this.page - 1) * this.data.limit + 1 : 0;
  }

  get rangeTo(): number {
    return this.data ? Math.min(this.data.total, this.page * this.data.limit) : 0;
  }

  get pageNumbers(): number[] {
    const start = Math.max(1, Math.min(this.page - 2, this.lastPage - 4));
    return Array.from({ length: Math.min(5, this.lastPage - start + 1) }, (_, i) => start + i);
  }

  minutesAgo(iso: string | null | undefined): number {
    return iso ? (Date.now() - new Date(iso).getTime()) / 60000 : Infinity;
  }

  ago(iso: string | null | undefined): string {
    const m = this.minutesAgo(iso);
    if (!Number.isFinite(m)) return '—';
    if (m < 1) return 'เมื่อสักครู่';
    if (m < 60) return `${Math.floor(m)} นาทีก่อน`;
    if (m < 60 * 24) return `${Math.floor(m / 60)} ชม. ก่อน`;
    return `${Math.floor(m / 60 / 24)} วันก่อน`;
  }

  day(iso: string | null | undefined): string {
    return fmt(DAY_FMT, iso);
  }

  dayTime(iso: string | null | undefined): string {
    return fmt(DAY_TIME_FMT, iso);
  }

  color(status: string | null): string {
    return stageMeta(status).color;
  }

  trackRow = (_: number, v: CardView) => v.card.key;
  trackSlot = (_: number, s: RepoSlot) => s.label;
  trackPr = (_: number, u: UnmatchedPr) => `${u.repo}#${u.number}`;

  private apply(d: MainMergesPage): void {
    this.data = d;
    this.group = d.group; // BE อาจเลือกกลุ่มให้ (ครั้งแรก) หรือ
    this.page = d.page; //   ปรับหน้าที่เกินหน้าสุดท้าย
    this.autoGroup = false;

    // คอลัมน์ repo ชุดเดียวกันทุกแถว: repo ที่ sync มา + repo ที่โผล่ในหน้านี้
    const repos = [...new Set([...(d.sync?.repos ?? []), ...d.cards.flatMap((c) => c.repos.map((r) => r.repo))])].sort();
    this.repoLabels = repos.map((r) => this.labelOf(r));
    this.views = d.cards.map((c) => this.toView(c, repos));

    // ค้นหาแล้วกลุ่มนี้ว่าง แต่เจอในกลุ่มอื่น → ปุ่มพาไป
    const f = d.found;
    this.elsewhere =
      f && !d.total
        ? this.tiles
            .filter((m) => m.id !== d.group)
            .map((m) => ({ id: m.id, title: m.title, n: this.tileCount(f, m.id) }))
            .filter((x) => x.n > 0)
        : [];
  }

  private toView(c: MergeCard, repos: string[]): CardView {
    const byRepo = new Map(c.repos.map((r) => [r.repo, r]));
    const slots: RepoSlot[] = repos.map((repo) => {
      const m = byRepo.get(repo) ?? null;
      const tip = m
        ? m.prs
            .map((p) => `#${p.number} ${p.state === 'merged' ? 'merged ' + this.day(p.mergedAt) : this.prStateLabel[p.state]} · ${p.branch}`)
            .join('\n')
        : '';
      return { label: m?.label ?? this.labelOf(repo), merge: m, tip };
    });

    const via = new Set<string>();
    for (const p of c.repos.flatMap((r) => r.prs)) {
      if (p.matchedBy === 'title') via.add('หัวข้อ PR');
      else if (p.matchedBy !== 'branch' && p.via) via.add(p.via);
    }
    return { card: c, slots, via: via.size ? [...via].join(', ') : null };
  }

  /** ป้ายสั้นของ repo (ให้ตรงกับ BE repoLabel) */
  private labelOf(repo: string): string {
    const name = repo.split('/').pop() ?? repo;
    if (/backend|api$/i.test(name)) return 'BE';
    if (/frontend$/i.test(name)) return 'FE';
    return name;
  }
}
