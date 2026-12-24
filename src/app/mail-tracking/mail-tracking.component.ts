import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { MailSummary, TicketListResponse, UatFollowup } from '../models';
import { TicketsService } from '../tickets.service';
import { TicketDrawerComponent } from '../tickets/ticket-drawer.component';

@Component({
  selector: 'app-mail-tracking',
  standalone: true,
  imports: [CommonModule, FormsModule, TicketDrawerComponent],
  template: `
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="3"></rect><path d="m4 7 8 6 8-6"></path>
          </svg>
          ❄️ เมล UAT / Smoke Test ✦
        </div>
        <h1 class="fx-text">🎄 Track Mail</h1>

      </div>

      <div class="metrics" aria-label="สรุปเมลที่รอคำตอบ">
        <div class="metric metric-waiting fx-lift">
          <span class="metric-label">รอการตอบกลับ</span>
          <span class="metric-value"><b [class.ready-number]="summary?.waiting != null || data?.total != null">{{ summary?.waiting ?? data?.total ?? '—' }}</b><small>ticket</small></span>
        </div>
        <div class="metric metric-overdue fx-lift">
          <span class="metric-label"><span class="dot"></span>เกินกำหนด</span>
          <span class="metric-value"><b [class.ready-number]="summary?.overdue != null">{{ summary?.overdue ?? '—' }}</b><small>ticket</small></span>
        </div>
        <div class="metric metric-longest fx-lift">
          <span class="metric-label">สูงสุด</span>
          <span class="metric-value"><b [class.ready-number]="summary?.longestDays != null || data?.rows?.[0]?.followup?.daysWaiting != null">{{ summary?.longestDays ?? data?.rows?.[0]?.followup?.daysWaiting ?? '—' }}</b><small>วัน</small></span>
        </div>
      </div>
    </section>

    <main class="page">
      <section class="list-panel" aria-label="รายการเมลที่รอคำตอบ">
        <div class="toolbar">
          <label class="searchbox">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>
            </svg>
            <span class="sr-only">ค้นหาด้วยเลข ticket หรือหัวข้อ</span>
            <input type="search" [(ngModel)]="q" (ngModelChange)="search()" placeholder="ค้นหาเลข ticket หรือหัวข้อ…" />
          </label>
          <button class="refresh" type="button" (click)="refresh()" [disabled]="loading">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"></path>
            </svg>
            รีเฟรช
          </button>
          <div class="legend" aria-label="สีของสถานะ">
            <span><i class="swatch overdue"></i>เกินกำหนด</span>
            <span><i class="swatch soon"></i>ใกล้ครบกำหนด</span>
            <span><i class="swatch normal"></i>ยังอยู่ในกำหนด</span>
          </div>
        </div>

        <div class="state" *ngIf="loading">กำลังโหลดเมลที่รอคำตอบ…</div>
        <div class="state error" *ngIf="!loading && error">
          โหลดข้อมูลติดตามเมลไม่ได้
          <button type="button" (click)="refresh()">ลองใหม่</button>
        </div>
        <div class="state" *ngIf="!loading && !error && data?.total === 0">
          {{ q ? 'ไม่พบ ticket ที่ตรงกับคำค้นหา' : 'ไม่มีเมล UAT / Smoke Test ที่รอคำตอบ' }}
        </div>

        <div class="table-scroll" *ngIf="!loading && !error && data && data.rows.length">
          <table>
            <thead>
              <tr>
                <th scope="col">Ticket</th>
                <th scope="col">หัวข้อ · ผู้แจ้ง</th>
                <th scope="col">การ์ด Jira</th>
                <th scope="col">ขั้นตอนเมล</th>
                <th scope="col">ส่งเมล</th>
                <th scope="col">กำหนดตอบ</th>
                <th scope="col">รอมาแล้ว</th>
                <th scope="col"><span class="sr-only">รายละเอียด</span></th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let t of data.rows" (click)="selected = t.ticketNumber"
                  (keyup.enter)="selected = t.ticketNumber" tabindex="0">
                <td><span class="ticket-key mono">{{ t.ticketNumber }}</span></td>
                <td class="summary-cell">
                  <span class="ticket-title" [title]="t.title || ''">{{ t.title || '—' }}</span>
                  <span class="ticket-sub">{{ t.requesterName || 'ไม่ระบุผู้แจ้ง' }}<ng-container *ngIf="t.department"> · {{ t.department }}</ng-container></span>
                </td>
                <td>
                  <span class="jira-key mono">{{ t.jiraKey || '—' }}</span>
                  <span class="jira-status" *ngIf="t.jiraStatus" [class.ready]="isReady(t.jiraStatus)">{{ t.jiraStatus }}</span>
                </td>
                <td><span class="stage-pill" [class.smoke]="t.followup?.stage === 'smoke test'">{{ t.followup?.stage === 'smoke test' ? 'Smoke Test' : 'UAT' }}</span></td>
                <td class="date">{{ formatDate(t.followup?.sentAt) }}</td>
                <td class="deadline">
                  <span [class.late-text]="t.followup?.overdue" [class.soon-text]="isSoon(t.followup)">
                    {{ formatDate(t.followup?.deadlineDate) }}
                  </span>
                  <span class="deadline-note late" *ngIf="t.followup?.overdue"><i class="dot"></i>เกินกำหนด</span>
                  <span class="deadline-note soon" *ngIf="isSoon(t.followup)">{{ deadlineHint(t.followup) }}</span>
                </td>
                <td>
                  <span class="waiting-pill num" [class.late]="t.followup?.overdue" [class.soon]="isSoon(t.followup)">
                    <b>{{ t.followup?.sentAt ? t.followup?.daysWaiting : '—' }}</b><small *ngIf="t.followup?.sentAt">วัน</small>
                  </span>
                </td>
                <td class="action-cell">
                  <button type="button" class="open-detail" [attr.aria-label]="'เปิดรายละเอียด ' + t.ticketNumber"
                          (click)="$event.stopPropagation(); selected = t.ticketNumber">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <nav class="pager" aria-label="เปลี่ยนหน้า" *ngIf="!loading && !error && data && data.total > 0">
          <span>แสดง {{ rangeFrom }}–{{ rangeTo }} จาก {{ data.total }} ticket</span>
          <div class="page-buttons" *ngIf="lastPage > 1">
            <button type="button" class="round" (click)="go(page - 1)" [disabled]="page <= 1" aria-label="หน้าก่อนหน้า">‹</button>
            <button type="button" class="round" *ngFor="let p of pageNumbers" [class.current]="p === page"
                    [attr.aria-current]="p === page ? 'page' : null" (click)="go(p)">{{ p }}</button>
            <button type="button" class="round" (click)="go(page + 1)" [disabled]="page >= lastPage" aria-label="หน้าถัดไป">›</button>
          </div>
        </nav>
      </section>
    </main>

    <app-ticket-drawer [ticketNumber]="selected" (closed)="selected = null"></app-ticket-drawer>
  `,
  styles: [`
    .hero, .page { position: relative; max-width: 1256px; margin: 0 auto; }
    .hero { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 28px; padding: 30px 0 27px; }
    .hero-copy { display: flex; flex-direction: column; gap: 8px; flex: 1 1 440px; min-width: 0; }
    .eyebrow { display: inline-flex; align-items: center; gap: 8px; color: #67e8f9; font-size: 13.5px; font-weight: 700; text-shadow: 0 0 12px rgba(103,232,249,.85); }
    .eyebrow svg { width: 17px; height: 17px; filter: drop-shadow(0 0 8px #67e8f9); }
    h1 { position: relative; isolation: isolate; width: max-content; max-width: 100%; margin: 0; font: 700 clamp(38px, 4vw, 54px)/1.15 var(--font-display); letter-spacing: -.035em; color: #ffffff; background: linear-gradient(90deg, #ffffff, #67e8f9, #f0abfc, #fde68a, #6ee7b7, #ffffff); background-clip: text; -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    h1::before { content: ''; position: absolute; z-index: -1; inset: -22px -40px -16px -30px; border-radius: 50%; background: radial-gradient(ellipse at 21% 54%, rgba(103,232,249,.55), transparent 61%), radial-gradient(ellipse at 65% 42%, rgba(240,171,252,.52), transparent 62%), radial-gradient(ellipse at 96% 66%, rgba(110,231,183,.42), transparent 53%); filter: blur(18px); pointer-events: none; }
    .hero-copy p { margin: 0; color: var(--muted); font-size: 16px; }
    .hero-copy strong { color: #fde68a; }
    .hint { display: inline-flex; align-items: center; gap: 7px; align-self: flex-start; margin-top: 4px; padding: 6px 14px; border: 1px solid rgba(165,243,252,.5); border-radius: 999px; background: rgba(12, 38, 76, .72); color: #e0f2fe; font-size: 13px; }
    .hint svg { width: 15px; height: 15px; flex: 0 0 15px; }
    .metrics { display: flex; flex-wrap: wrap; gap: 14px; }
    .metric {
      --metric-surface: rgba(12, 38, 78, .78);
      --metric-edge: linear-gradient(135deg, #ffffff, #67e8f9 35%, #f0abfc 70%, #fde68a);
      position: relative; overflow: hidden;
      display: flex; flex-direction: column; justify-content: center; gap: 3px;
      min-width: 154px; min-height: 100px; padding: 15px 20px;
      border: 2px solid transparent; border-radius: 26px;
      background:
        radial-gradient(circle at 18% 24%, rgba(255,255,255,.35) 0 1.5px, transparent 2.5px) padding-box,
        radial-gradient(circle at 84% 72%, rgba(165,243,252,.45) 0 1.5px, transparent 2.5px) padding-box,
        linear-gradient(145deg, rgba(14, 45, 88, .85), rgba(28, 34, 94, .82)) padding-box,
        var(--metric-edge) border-box;
      box-shadow: inset 0 3px 0 rgba(255,255,255,.8), 0 0 24px rgba(103,232,249,.35), 0 18px 42px -20px rgba(2,8,24,.9);
      backdrop-filter: blur(16px);
    }
    .metric:hover { box-shadow: inset 0 3px 0 #fff, 0 0 32px rgba(103,232,249,.75), 0 0 50px rgba(240,171,252,.45); }
    .metric::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(105deg, transparent 28%, rgba(103,232,249,.25) 42%, rgba(255,255,255,.78) 50%, rgba(240,171,252,.28) 58%, transparent 72%); opacity: 0; transform: translateX(-120%); pointer-events: none; }
    .metric:hover::after, .metric:focus-within::after { opacity: 1; transform: translateX(120%); transition: transform .7s ease-out, opacity .2s ease-out; }
    .metric-overdue { --metric-edge: linear-gradient(135deg, #ffffff, #fda4af 38%, #f0abfc 75%, #fde68a); }
    .metric-longest { --metric-edge: linear-gradient(135deg, #ffffff, #fde68a 38%, #6ee7b7 75%, #67e8f9); }
    .metric-label { display: inline-flex; align-items: center; gap: 8px; color: #bae6fd; font-size: 13px; font-weight: 700; }
    .metric-overdue .metric-label { color: #fecdd3; }
    .metric-value { display: flex; align-items: baseline; gap: 6px; }
    .metric-value b { position: relative; display: inline-block; font: 700 38px/1.1 var(--font-display); color: #67e8f9; text-shadow: 0 0 16px rgba(103,232,249,.8); }
    .metric-value b.ready-number::after { content: '✦'; position: absolute; top: -7px; right: -12px; color: #ffffff; font: 700 14px/1 var(--font-display); text-shadow: 0 0 7px #fff, 0 0 14px #67e8f9; animation: metric-glint 1.5s ease-in-out infinite alternate; pointer-events: none; }
    .metric-overdue .metric-value b.ready-number::after { color: #fda4af; text-shadow: 0 0 8px #fff, 0 0 14px #fda4af; animation-delay: -.8s; }
    .metric-longest .metric-value b.ready-number::after { color: #fde047; text-shadow: 0 0 8px #fff, 0 0 14px #fde047; animation-delay: -1.3s; }
    .metric-overdue .metric-value b { color: #fda4af; text-shadow: 0 0 16px rgba(253,164,175,.85); }
    .metric-longest .metric-value b { color: #fde68a; text-shadow: 0 0 16px rgba(253,230,138,.85); }
    .metric-value small { color: #e0f2fe; font-size: 14px; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #fda4af; box-shadow: 0 0 10px #fda4af; flex: 0 0 8px; }
    .metric-overdue .dot { animation: holo-ping 1.5s ease-out infinite; }
    .page { padding-bottom: 80px; }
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
    .searchbox { display: flex; align-items: center; gap: 10px; min-height: 50px; flex: 1 1 340px; padding: 0 16px; border: 1.5px solid rgba(165,243,252,.6); border-radius: 18px; background: rgba(7, 24, 52, .76); color: #67e8f9; box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 0 18px rgba(103,232,249,.25); }
    .searchbox:focus-within { border-color: #ffffff; box-shadow: 0 0 0 3px rgba(103,232,249,.45), 0 0 24px rgba(240,171,252,.45); }
    .searchbox svg, .refresh svg { width: 19px; height: 19px; flex: 0 0 19px; }
    .searchbox svg { filter: drop-shadow(0 0 8px #67e8f9); }
    .refresh:hover:not(:disabled) svg, .refresh:focus-visible svg { filter: drop-shadow(0 0 8px #ffffff); }
    .searchbox input { width: 100%; min-width: 0; border: 0; outline: 0; background: transparent; color: #ffffff; font: 15px var(--font-body); }
    .searchbox input::placeholder { color: #93c5fd; }
    button { font-family: var(--font-body); cursor: pointer; }
    .refresh { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 50px; padding: 0 20px; border: 1.5px solid rgba(165,243,252,.68); border-radius: 18px; background: linear-gradient(135deg, rgba(16,52,98,.85), rgba(34,38,102,.82)); color: #ffffff; font-size: 14px; font-weight: 700; box-shadow: inset 0 1px 0 rgba(255,255,255,.55), 0 0 16px rgba(103,232,249,.32); transition: transform .18s ease, box-shadow .18s ease; }
    .refresh::after { content: '✦'; position: absolute; top: 4px; right: 7px; color: #fde047; font-size: 12px; line-height: 1; text-shadow: 0 0 6px #fff, 0 0 12px #fde047; opacity: .85; transform: scale(.9) rotate(-10deg); transition: opacity .2s ease, transform .2s ease; pointer-events: none; }
    .refresh:hover:not(:disabled), .refresh:focus-visible { border-color: #ffffff; transform: translateY(-2px); box-shadow: inset 0 1px 0 #fff, 0 0 24px rgba(103,232,249,.75), 0 0 38px rgba(240,171,252,.45); }
    .refresh:hover:not(:disabled)::after, .refresh:focus-visible::after { opacity: 1; transform: scale(1.3) rotate(22deg); }
    .refresh:active:not(:disabled) { transform: scale(.96); box-shadow: 0 0 0 6px rgba(103,232,249,.35), 0 0 26px rgba(240,171,252,.6); }
    .refresh:active:not(:disabled)::after { opacity: 1; transform: scale(1.75) rotate(65deg); }
    button:disabled { opacity: .45; cursor: not-allowed; }
    button:focus-visible, tbody tr:focus-visible { outline: 3px solid #67e8f9; outline-offset: 2px; }
    .legend { display: flex; flex-wrap: wrap; gap: 12px; margin-left: auto; color: #e0f2fe; font-size: 12.5px; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
    .swatch { width: 12px; height: 12px; border-radius: 4px; box-shadow: 0 0 8px rgba(255,255,255,.55); }
    .swatch.overdue { background: linear-gradient(135deg, #fda4af, #f0abfc); }
    .swatch.soon { background: linear-gradient(135deg, #fde047, #fdba74); }
    .swatch.normal { background: linear-gradient(135deg, #67e8f9, #6ee7b7); }
    .state { display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 12px; min-height: 210px; color: var(--muted); }
    .state.error { color: #fda4af; }
    .state button { padding: 9px 16px; border: 1.5px solid #67e8f9; border-radius: 14px; background: rgba(12,38,78,.85); color: #ffffff; }
    .table-scroll { overflow-x: auto; margin: 0 -6px; padding: 0 6px; }
    table { width: 100%; min-width: 1120px; border-collapse: separate; border-spacing: 0 9px; font-size: 14px; }
    th { padding: 0 14px; text-align: left; color: #bae6fd; font-size: 12.5px; font-weight: 700; white-space: nowrap; text-shadow: 0 0 10px rgba(103,232,249,.45); }
    td { position: relative; overflow: hidden; padding: 13px 14px; background: rgba(15, 44, 86, .74); border-top: 1.5px solid rgba(165,243,252,.28); border-bottom: 1.5px solid rgba(165,243,252,.28); vertical-align: middle; }
    td:first-child { border-left: 1.5px solid rgba(165,243,252,.28); border-radius: 18px 0 0 18px; }
    td:last-child { border-right: 1.5px solid rgba(165,243,252,.28); border-radius: 0 18px 18px 0; }
    tbody tr { cursor: pointer; }
    tbody tr td { transition: background-color .2s ease, border-color .2s ease, box-shadow .2s ease; }
    tbody tr:hover td, tbody tr:focus-visible td { background: rgba(24, 66, 122, .88); border-top-color: #67e8f9; border-bottom-color: #f0abfc; box-shadow: 0 0 18px rgba(103,232,249,.28); }
    tbody tr:hover td:first-child, tbody tr:focus-visible td:first-child { border-left-color: #67e8f9; }
    tbody tr:hover td:last-child, tbody tr:focus-visible td:last-child { border-right-color: #f0abfc; }
    tbody td::after { content: ''; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 22%, rgba(103,232,249,.28) 44%, rgba(255,255,255,.68) 50%, rgba(240,171,252,.28) 56%, transparent 78%); transform: translateX(-130%); pointer-events: none; }
    tbody tr:hover td::after, tbody tr:focus-visible td::after { transform: translateX(130%); transition: transform .62s ease-out; }
    tbody tr:hover td:nth-child(2)::after, tbody tr:focus-visible td:nth-child(2)::after { transition-delay: 35ms; }
    tbody tr:hover td:nth-child(3)::after, tbody tr:focus-visible td:nth-child(3)::after { transition-delay: 70ms; }
    tbody tr:hover td:nth-child(4)::after, tbody tr:focus-visible td:nth-child(4)::after { transition-delay: 105ms; }
    tbody tr:hover td:nth-child(5)::after, tbody tr:focus-visible td:nth-child(5)::after { transition-delay: 140ms; }
    tbody tr:hover td:nth-child(6)::after, tbody tr:focus-visible td:nth-child(6)::after { transition-delay: 175ms; }
    tbody tr:hover td:nth-child(7)::after, tbody tr:focus-visible td:nth-child(7)::after { transition-delay: 210ms; }
    tbody tr:hover td:nth-child(8)::after, tbody tr:focus-visible td:nth-child(8)::after { transition-delay: 245ms; }
    .ticket-key { color: #fde68a; font-size: 12.5px; font-weight: 700; white-space: nowrap; text-shadow: 0 0 10px rgba(253,230,138,.6); }
    .summary-cell { min-width: 250px; max-width: 330px; }
    .ticket-title, .ticket-sub { display: block; overflow: hidden; text-overflow: ellipsis; }
    .ticket-title { color: #ffffff; font-weight: 700; line-height: 1.45; }
    .ticket-sub { color: #bae6fd; font-size: 12.5px; white-space: nowrap; }
    .jira-key { color: #67e8f9; font-size: 12.5px; font-weight: 700; white-space: nowrap; text-shadow: 0 0 10px rgba(103,232,249,.65); }
    .jira-status, .stage-pill { display: inline-block; margin: 3px 0 0 5px; padding: 3px 10px; border-radius: 999px; background: rgba(103,232,249,.2); border: 1px solid rgba(165,243,252,.5); color: #e0f2fe; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
    .jira-status.ready { background: linear-gradient(120deg, #a7f3d0, #67e8f9); color: #022c22; border-color: #fff; box-shadow: 0 0 12px rgba(110,231,183,.6); }
    .stage-pill { margin-left: 0; background: linear-gradient(120deg, rgba(240,171,252,.28), rgba(253,164,175,.28)); border-color: rgba(240,171,252,.65); color: #fdf4ff; }
    .stage-pill.smoke { background: linear-gradient(120deg, rgba(103,232,249,.28), rgba(110,231,183,.28)); border-color: rgba(103,232,249,.65); color: #ecfeff; }
    .date { color: #e0f2fe; white-space: nowrap; font-size: 13px; }
    .deadline { white-space: nowrap; color: #e0f2fe; font-size: 13px; }
    .deadline .late-text { color: #fda4af; font-weight: 700; text-shadow: 0 0 10px rgba(253,164,175,.65); }
    .deadline .soon-text { color: #fde047; font-weight: 700; text-shadow: 0 0 10px rgba(253,224,71,.65); }
    .deadline-note { display: flex; align-items: center; gap: 5px; width: fit-content; margin-top: 3px; padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .deadline-note.late { background: rgba(253,164,175,.22); border: 1px solid rgba(253,164,175,.6); color: #fecdd3; }
    .deadline-note.soon { background: rgba(253,224,71,.2); border: 1px solid rgba(253,224,71,.55); color: #fef08a; }
    .deadline-note .dot { width: 7px; height: 7px; flex-basis: 7px; }
    .waiting-pill { display: inline-flex; align-items: baseline; gap: 4px; padding: 6px 14px; border-radius: 16px; border: 1px solid rgba(165,243,252,.6); background: linear-gradient(135deg, rgba(103,232,249,.28), rgba(240,171,252,.24)); color: #ffffff; white-space: nowrap; box-shadow: 0 0 14px rgba(103,232,249,.3); }
    .waiting-pill.late { border-color: #ffffff; background: linear-gradient(135deg, #fda4af, #f0abfc); color: #4c0519; box-shadow: 0 0 18px rgba(253,164,175,.75); }
    .waiting-pill.soon { border-color: #ffffff; background: linear-gradient(135deg, #fde047, #fed7aa); color: #451a03; box-shadow: 0 0 16px rgba(253,224,71,.7); }
    .waiting-pill b { font: 700 24px/1 var(--font-display); }
    .waiting-pill small { font: 600 12px var(--font-body); }
    .action-cell { text-align: right; }
    .open-detail { position: relative; display: inline-grid; place-items: center; width: 44px; height: 44px; border: 1.5px solid rgba(165,243,252,.68); border-radius: 50%; background: linear-gradient(125deg, rgba(103,232,249,.3), rgba(240,171,252,.3)); color: #ffffff; box-shadow: inset 0 1px 0 rgba(255,255,255,.7), 0 0 14px rgba(103,232,249,.38); transition: border-color .2s ease, background .2s ease, box-shadow .2s ease, transform .2s ease; }
    .open-detail:hover, tr:hover .open-detail { border-color: #ffffff; background: linear-gradient(120deg, #e0f2fe, #67e8f9 45%, #f0abfc); color: #04152d; box-shadow: inset 0 2px 4px #fff, 0 0 22px rgba(103,232,249,.85); }
    .open-detail:active { transform: scale(.95); box-shadow: 0 0 0 6px rgba(103,232,249,.35), 0 0 24px rgba(240,171,252,.7); }
    .open-detail:focus-visible { outline: 3px solid #67e8f9; outline-offset: 3px; }
    .open-detail::after { content: '✦'; position: absolute; top: 2px; right: 3px; color: #fde047; font-size: 11px; line-height: 1; text-shadow: 0 0 6px #fff, 0 0 10px #fde047; opacity: 0; transform: scale(.5) rotate(-20deg); transition: opacity .2s ease, transform .2s ease; pointer-events: none; }
    .open-detail:hover::after, tr:hover .open-detail::after, .open-detail:focus-visible::after { opacity: 1; transform: scale(1.25) rotate(18deg); }
    .open-detail:active::after { opacity: 1; transform: scale(1.7) rotate(65deg); }
    .open-detail svg { width: 18px; height: 18px; }
    .pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; color: var(--muted); font-size: 13px; }
    .page-buttons { display: flex; gap: 8px; }
    .round { display: grid; place-items: center; width: 44px; height: 44px; border: 1.5px solid rgba(165,243,252,.55); border-radius: 50%; background: rgba(12, 38, 78, .75); color: #e0f2fe; font-size: 15px; font-weight: 700; transition: transform .18s ease, box-shadow .18s ease; }
    .round:hover:not(:disabled) { border-color: #ffffff; transform: translateY(-2px); box-shadow: 0 0 16px rgba(103,232,249,.65); }
    .round.current { border-color: #ffffff; background: linear-gradient(120deg, #67e8f9, #f0abfc 55%, #fde68a); color: #04152d; box-shadow: 0 0 22px rgba(103,232,249,.85), 0 0 34px rgba(240,171,252,.55); }
    @keyframes metric-glint { from { opacity: .5; transform: rotate(-20deg) scale(.75); } to { opacity: 1; transform: rotate(18deg) scale(1.18); } }
    @media (prefers-reduced-motion: reduce) { .metric-value b.ready-number::after { animation: none; } .refresh::after, .open-detail::after { transition: none; } .metric::after, tbody td::after { display: none; } }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    @media (max-width: 1320px) { .hero, .page { margin-left: 28px; margin-right: 28px; } }
    @media (max-width: 900px) { .hero { align-items: flex-start; } .metrics { width: 100%; } .metric { flex: 1; } .legend { margin-left: 0; } }
    @media (max-width: 620px) { .hero, .page { margin-left: 16px; margin-right: 16px; } .hero { padding-top: 26px; } .hint { border-radius: 16px; } .metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; gap: 8px; } .metric { min-width: 0; padding: 11px 12px; border-radius: 20px; } .metric-label { font-size: 11.5px; } .metric-value b { font-size: 28px; } .metric-value small { font-size: 11px; } .list-panel { padding: 16px; border-radius: 24px; } .refresh { flex: 1; } .legend { width: 100%; } .pager { justify-content: center; } }
  `],
})
export class MailTrackingComponent implements OnInit, OnDestroy {
  data: TicketListResponse | null = null;
  summary: MailSummary | null = null;
  loading = true;
  error = false;
  selected: string | null = null;
  q = '';
  page = 1;
  private search$ = new Subject<void>();
  private destroy$ = new Subject<void>();
  private requestId = 0;
  private today = this.bangkokDay();

  constructor(private service: TicketsService) {}

  ngOnInit(): void {
    this.search$.pipe(debounceTime(350), takeUntil(this.destroy$)).subscribe(() => {
      this.page = 1;
      this.reload();
    });
    this.loadSummary();
    this.reload();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  search(): void {
    this.search$.next();
  }

  refresh(): void {
    this.today = this.bangkokDay();
    this.loadSummary();
    this.reload();
  }

  reload(): void {
    const requestId = ++this.requestId;
    this.loading = true;
    this.error = false;
    this.service.list({ mailWaiting: true, sort: 'mailAge', q: this.q.trim(), page: this.page, limit: 8 })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          if (requestId !== this.requestId) return;
          this.data = data;
          this.loading = false;
        },
        error: () => {
          if (requestId !== this.requestId) return;
          this.error = true;
          this.loading = false;
        },
      });
  }

  private loadSummary(): void {
    this.service.mailSummary().pipe(takeUntil(this.destroy$)).subscribe({
      next: (summary) => { this.summary = summary; },
      error: () => { this.summary = null; },
    });
  }

  formatDate(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value.length === 10 ? value + 'T12:00:00Z' : value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok',
    }).format(date);
  }

  isReady(status: string | null): boolean {
    return (status ?? '').trim().toLowerCase() === 'ready to deploy';
  }

  isSoon(followup: UatFollowup | null | undefined): boolean {
    return this.daysUntilDeadline(followup) !== null;
  }

  deadlineHint(followup: UatFollowup | null | undefined): string {
    const days = this.daysUntilDeadline(followup);
    return days === 0 ? 'ครบกำหนดวันนี้' : days === null ? '' : 'อีก ' + days + ' วัน';
  }

  private daysUntilDeadline(followup: UatFollowup | null | undefined): number | null {
    if (!followup?.deadlineDate || followup.overdue) return null;
    const due = Date.parse(followup.deadlineDate.slice(0, 10) + 'T00:00:00Z');
    const today = Date.parse(this.today + 'T00:00:00Z');
    if (Number.isNaN(due) || Number.isNaN(today)) return null;
    const days = Math.round((due - today) / 86_400_000);
    return days >= 0 && days <= 2 ? days : null;
  }

  private bangkokDay(): string {
    return new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Bangkok',
    }).format(new Date());
  }

  go(page: number): void {
    this.page = page;
    this.reload();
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
}
