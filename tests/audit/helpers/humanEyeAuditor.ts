import type { Page, TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { persistFindingBatch, type AuditCategory, type AuditFinding, type AuditSeverity } from './artifactReporter';

const ARTIFACT_ROOT = path.resolve(process.cwd(), 'e2e-artifacts');

export interface AuditOptions {
  allowHttpFailure?: (url: string, status: number) => boolean;
  allowConsoleError?: (text: string) => boolean;
}

interface AttachedState {
  consoleHandler: (msg: { type: () => string; text: () => string }) => void;
  pageErrorHandler: (err: Error) => void;
  responseHandler: (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => void;
}

function sanitizeSegment(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'step';
}

export class HumanEyeAuditor {
  readonly findings: AuditFinding[] = [];
  private readonly viewportLabel: string;
  private readonly specName: string;
  private readonly testName: string;
  private readonly batchKey: string;
  private readonly attached = new WeakMap<Page, AttachedState>();
  private allowHttpFailure: (url: string, status: number) => boolean;
  private allowConsoleError: (text: string) => boolean;
  private idCounter = 0;

  constructor(private readonly testInfo: TestInfo, options: AuditOptions = {}) {
    this.viewportLabel = testInfo.project.name || 'default';
    this.specName = path.basename(testInfo.file);
    this.testName = testInfo.title;
    this.batchKey = `${this.viewportLabel}__${this.specName}__${sanitizeSegment(this.testName)}`;
    this.allowHttpFailure = options.allowHttpFailure ?? (() => false);
    this.allowConsoleError = options.allowConsoleError ?? (() => false);
  }

  private nextId(): string {
    this.idCounter += 1;
    return `${sanitizeSegment(this.viewportLabel)}-${sanitizeSegment(this.specName)}-${this.idCounter}`;
  }

  private shotDir(journey: string): string {
    const dir = path.join(ARTIFACT_ROOT, sanitizeSegment(this.viewportLabel), sanitizeSegment(journey));
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  private pushFinding(partial: Omit<AuditFinding, 'id' | 'viewport' | 'spec' | 'test' | 'timestamp'>): void {
    this.findings.push({
      id: this.nextId(),
      viewport: this.viewportLabel,
      spec: this.specName,
      test: this.testName,
      timestamp: new Date().toISOString(),
      ...partial,
    });
  }

  attach(page: Page, personaLabel = 'guest'): void {
    if (this.attached.has(page)) return;
    const consoleHandler = (msg: { type: () => string; text: () => string }) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (this.allowConsoleError(text)) return;
      // Ignore benign browser-level favicon 404 console lines only if explicitly allowlisted
      if (/favicon\.ico/i.test(text) && /404/i.test(text)) return;
      this.pushFinding({
        severity: 'high',
        category: 'console_error',
        checkpoint: `runtime:${personaLabel}`,
        url: page.url(),
        message: text,
      });
    };
    const pageErrorHandler = (err: Error) => {
      this.pushFinding({
        severity: 'critical',
        category: 'pageerror',
        checkpoint: `runtime:${personaLabel}`,
        url: page.url(),
        message: err.message || String(err),
      });
    };
    const responseHandler = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
      const status = res.status();
      if (status < 400) return;
      const url = res.url();
      if (this.allowHttpFailure(url, status)) return;
      // Skip external placeholder image failures if offline or rate limited? No — still report as medium for external!
      const isLocal = url.startsWith('http://127.0.0.1') || url.startsWith('http://localhost');
      const severity: AuditSeverity = status >= 500 ? 'critical' : isLocal ? 'high' : 'medium';
      this.pushFinding({
        severity,
        category: 'network_error',
        checkpoint: `network:${personaLabel}`,
        url: page.url(),
        message: `HTTP ${status} ${res.request().method()} ${url}`,
        details: { status, method: res.request().method(), requestUrl: url },
      });
    };

    page.on('console', consoleHandler);
    page.on('pageerror', pageErrorHandler);
    page.on('response', responseHandler);
    this.attached.set(page, { consoleHandler, pageErrorHandler, responseHandler });
  }

  async withAllowedFailures<T>(
    matcher: { http?: (url: string, status: number) => boolean; console?: (text: string) => boolean },
    fn: () => Promise<T>,
  ): Promise<T> {
    const prevHttp = this.allowHttpFailure;
    const prevConsole = this.allowConsoleError;
    if (matcher.http) this.allowHttpFailure = (u, s) => matcher.http!(u, s) || prevHttp(u, s);
    if (matcher.console) this.allowConsoleError = t => matcher.console!(t) || prevConsole(t);
    try {
      return await fn();
    } finally {
      this.allowHttpFailure = prevHttp;
      this.allowConsoleError = prevConsole;
    }
  }

  async capture(page: Page, journey: string, name: string, options: { fullPage?: boolean } = {}): Promise<string> {
    const dir = this.shotDir(journey);
    const filePath = path.join(dir, `${sanitizeSegment(name)}.png`);
    await page.screenshot({ path: filePath, fullPage: Boolean(options.fullPage) }).catch(() => {});
    return filePath;
  }

  private async runLayoutChecks(page: Page, journey: string, checkpoint: string, scopeToModal: boolean): Promise<string> {
    const screenshot = await this.capture(page, journey, checkpoint);
    const result = await page.evaluate(
      ({ scopeModal }) => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
        const overflowDelta = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);

        function selectorFor(el: Element): string {
          if (el.id) return `#${el.id}`;
          const ds = el as HTMLElement;
          if (ds.dataset) {
            for (const [k, v] of Object.entries(ds.dataset)) {
              if (k && v !== undefined && v.length <= 32) {
                return `${el.tagName.toLowerCase()}[data-${k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}="${v}"]`;
              }
            }
          }
          const aria = el.getAttribute('aria-label');
          if (aria) return `${el.tagName.toLowerCase()}[aria-label="${aria.slice(0, 40)}"]`;
          const cls = typeof el.className === 'string'
            ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
            : '';
          const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28);
          return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}${txt ? `("${txt}")` : ''}`;
        }

        function isVisible(el: HTMLElement): boolean {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
          if (style.pointerEvents === 'none') return false;
          if (el.closest('[inert],[aria-hidden="true"]')) return false;
          const rect = el.getBoundingClientRect();
          if (rect.width < 4 || rect.height < 4) return false;
          return true;
        }

        let scope: Element = document.body;
        if (scopeModal) {
          const modalCandidates = Array.from(
            document.querySelectorAll('.pf.o, #cfo.o .cfm, #ov.o .sh, #nm-teamup-ov.o .sh, #nm-breakdown-ov.o .nm-breakdown-card, #nm-tour-scheduler-ov.o .nm-breakdown-card, #gv.o, [role="dialog"]'),
          ).filter(el => {
            const h = el as HTMLElement;
            const st = window.getComputedStyle(h);
            const r = h.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0 && r.width > 10 && r.height > 10;
          });
          if (modalCandidates.length) scope = modalCandidates[modalCandidates.length - 1];
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const interactive = Array.from(
          scope.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]'),
        ) as HTMLElement[];

        const occluded: Array<{ selector: string; occludedBy: string; rect: { x: number; y: number; w: number; h: number } }> = [];
        for (const el of interactive) {
          if ((el as HTMLButtonElement).disabled) continue;
          if (!isVisible(el)) continue;
          const rect = el.getBoundingClientRect();
          // Skip elements outside the visible viewport
          if (rect.bottom <= 4 || rect.top >= vh - 4 || rect.right <= 4 || rect.left >= vw - 4) continue;
          // Skip intentionally scrollable clip regions where element is mostly outside viewport
          const visTop = Math.max(rect.top, 0);
          const visBottom = Math.min(rect.bottom, vh);
          const visLeft = Math.max(rect.left, 0);
          const visRight = Math.min(rect.right, vw);
          if (visBottom - visTop < 8 || visRight - visLeft < 8) continue;

          const cx = Math.min(vw - 2, Math.max(1, visLeft + (visRight - visLeft) / 2));
          const cy = Math.min(vh - 2, Math.max(1, visTop + (visBottom - visTop) / 2));
          const hit = document.elementFromPoint(cx, cy);
          if (!hit) continue;
          if (hit === el || el.contains(hit) || hit.contains(el)) continue;
          // Check associated label covering input/checkbox/radio
          const hitLabel = hit.closest('label');
          if (hitLabel && (hitLabel.contains(el) || (el.id && hitLabel.htmlFor === el.id))) continue;
          // Skip benign same-card stretched links/overlays if inside same interactive parent
          if (hit.tagName === 'HTML' || hit.tagName === 'BODY') continue;
          // Ignore content naturally occluded by fixed mobile bottom nav bar (#bb) or sticky top header
          if (!scopeModal) {
            const bottomBar = hit.closest('#bb, nav.bb, .bb');
            if (bottomBar && !bottomBar.contains(el)) {
              const cs = window.getComputedStyle(bottomBar);
              const cr = bottomBar.getBoundingClientRect();
              if ((cs.position === 'fixed' || cs.position === 'sticky') && cr.bottom >= vh - 4 && cr.height <= 110) {
                continue;
              }
            }
            if (window.scrollY > 0) {
              const chrome = hit.closest('header, .top, .hd.st, #ctl');
              if (chrome && !chrome.contains(el)) {
                const cs = window.getComputedStyle(chrome);
                const parentSticky = chrome.closest('.hd.st, #ctl');
                const ps = parentSticky ? window.getComputedStyle(parentSticky) : null;
                if (cs.position === 'fixed' || cs.position === 'sticky' || ps?.position === 'sticky' || ps?.position === 'fixed') {
                  const cr = chrome.getBoundingClientRect();
                  if (cr.top <= 160 && cr.height <= 160) continue;
                }
              }
            }
          } else {
            // Inside a scrollable sheet/modal, ignore body elements clipped beneath the modal's own sticky header/footer
            const sheetChrome = hit.closest('header, footer');
            if (sheetChrome && scope.contains(sheetChrome) && !sheetChrome.contains(el)) {
              const cr = sheetChrome.getBoundingClientRect();
              const sr = scope.getBoundingClientRect();
              if (cr.top <= sr.top + 8 || cr.bottom >= sr.bottom - 8) continue;
            }
          }

          occluded.push({
            selector: selectorFor(el),
            occludedBy: selectorFor(hit),
            rect: { x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height) },
          });
          if (occluded.length >= 15) break;
        }

        return {
          overflow,
          overflowDelta,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: vw,
          occluded,
        };
      },
      { scopeModal: scopeToModal },
    );

    if (result.overflow) {
      this.pushFinding({
        severity: 'high',
        category: 'horizontal_overflow',
        checkpoint,
        url: page.url(),
        message: `Horizontal overflow: scrollWidth=${result.scrollWidth} > innerWidth=${result.innerWidth} (+${result.overflowDelta}px)`,
        details: { scrollWidth: result.scrollWidth, innerWidth: result.innerWidth, overflowDelta: result.overflowDelta },
        screenshot,
      });
    }

    for (const occ of result.occluded) {
      this.pushFinding({
        severity: 'medium',
        category: 'occlusion',
        checkpoint,
        url: page.url(),
        selector: occ.selector,
        occludedBy: occ.occludedBy,
        message: `Interactive element ${occ.selector} appears covered at its visible center`,
        details: { rect: occ.rect },
        screenshot,
      });
    }

    return screenshot;
  }

  async auditScrollPositions(page: Page, journey: string, label: string, options: { fullPage?: boolean } = {}): Promise<void> {
    await page.waitForTimeout(250);
    // Top
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    await this.runLayoutChecks(page, journey, `${label}-top`, false);

    if (options.fullPage !== false) {
      await this.capture(page, journey, `${label}-full`, { fullPage: true });
    }

    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));

    if (metrics.scrollHeight > metrics.innerHeight + 120) {
      // Mid-scroll
      await page.evaluate(y => window.scrollTo(0, y), Math.round((metrics.scrollHeight - metrics.innerHeight) / 2));
      await page.waitForTimeout(200);
      await this.runLayoutChecks(page, journey, `${label}-mid`, false);

      // Bottom
      await page.evaluate(y => window.scrollTo(0, y), metrics.scrollHeight);
      await page.waitForTimeout(200);
      await this.runLayoutChecks(page, journey, `${label}-bottom`, false);

      // Restore top for subsequent interactions
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(100);
    }
  }

  async auditOpenModal(page: Page, journey: string, label: string): Promise<string> {
    await page.waitForTimeout(250);
    return this.runLayoutChecks(page, journey, `modal-${label}`, true);
  }

  recordAssertionIssue(checkpoint: string, url: string, message: string, severity: AuditSeverity = 'high', selector?: string, screenshot?: string): void {
    this.pushFinding({
      severity,
      category: 'assertion' as AuditCategory,
      checkpoint,
      url,
      selector,
      message,
      screenshot,
    });
  }

  finalize(): void {
    persistFindingBatch(this.batchKey, this.findings);
    if (this.findings.length > 0) {
      const summary = this.findings
        .slice(0, 12)
        .map(f => `[${f.severity.toUpperCase()}/${f.category}] ${f.checkpoint}: ${f.message}${f.selector ? ` (${f.selector})` : ''}`)
        .join('\n');
      const more = this.findings.length > 12 ? `\n... and ${this.findings.length - 12} more in e2e-artifacts/audit-report.json` : '';
      // Soft-fail: throw only at the END of the test so all interactions inside the test complete first
      throw new Error(`Human-Eye Audit recorded ${this.findings.length} finding(s) in "${this.testName}":\n${summary}${more}`);
    }
  }
}
