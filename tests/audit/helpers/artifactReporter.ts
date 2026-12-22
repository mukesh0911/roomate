import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export type AuditSeverity = 'critical' | 'high' | 'medium' | 'low';
export type AuditCategory =
  | 'console_error'
  | 'pageerror'
  | 'network_error'
  | 'horizontal_overflow'
  | 'occlusion'
  | 'assertion';

export interface AuditFinding {
  id: string;
  severity: AuditSeverity;
  category: AuditCategory;
  viewport: string;
  spec: string;
  test: string;
  checkpoint: string;
  url: string;
  message: string;
  selector?: string;
  occludedBy?: string;
  details?: Record<string, unknown>;
  screenshot?: string;
  timestamp: string;
}

const ARTIFACT_ROOT = path.resolve(process.cwd(), 'e2e-artifacts');
const FINDINGS_DIR = path.join(ARTIFACT_ROOT, 'findings');
const REPORT_JSON = path.join(ARTIFACT_ROOT, 'audit-report.json');
const SUMMARY_MD = path.join(ARTIFACT_ROOT, 'audit-summary.md');

export function persistFindingBatch(batchKey: string, findings: AuditFinding[]): void {
  if (!findings.length) return;
  mkdirSync(FINDINGS_DIR, { recursive: true });
  const safeKey = batchKey.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const filePath = path.join(FINDINGS_DIR, `${safeKey}.json`);
  let existing: AuditFinding[] = [];
  if (existsSync(filePath)) {
    try {
      existing = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
      existing = [];
    }
  }
  writeFileSync(filePath, JSON.stringify([...existing, ...findings], null, 2));
}

function loadAllFindings(): AuditFinding[] {
  if (!existsSync(FINDINGS_DIR)) return [];
  const files = readdirSync(FINDINGS_DIR).filter(f => f.endsWith('.json')).sort();
  const out: AuditFinding[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    try {
      const items = JSON.parse(readFileSync(path.join(FINDINGS_DIR, file), 'utf8')) as AuditFinding[];
      for (const item of items) {
        const dedupeKey = [
          item.viewport,
          item.category,
          item.checkpoint,
          item.selector || '',
          item.message.slice(0, 140),
        ].join('|');
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        out.push(item);
      }
    } catch {
      // skip corrupt chunk
    }
  }
  return out;
}

const SEVERITY_ORDER: AuditSeverity[] = ['critical', 'high', 'medium', 'low'];

export default class ArtifactReporter implements Reporter {
  private testCounts = { total: 0, passed: 0, failed: 0, skipped: 0 };
  private failedTests: Array<{ title: string; file: string; project: string; error: string }> = [];

  onBegin(_config: FullConfig, _suite: Suite): void {
    mkdirSync(ARTIFACT_ROOT, { recursive: true });
    mkdirSync(FINDINGS_DIR, { recursive: true });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    this.testCounts.total += 1;
    if (result.status === 'passed') this.testCounts.passed += 1;
    else if (result.status === 'skipped') this.testCounts.skipped += 1;
    else {
      this.testCounts.failed += 1;
      this.failedTests.push({
        title: test.title,
        file: path.relative(process.cwd(), test.location.file).replace(/\\/g, '/'),
        project: test.parent?.project()?.name || 'unknown',
        error: String(result.error?.message || result.status).split('\n').slice(0, 4).join(' '),
      });
    }
  }

  onEnd(result: FullResult): void {
    const findings = loadAllFindings();
    const bySeverity: Record<AuditSeverity, AuditFinding[]> = {
      critical: [],
      high: [],
      medium: [],
      low: [],
    };
    for (const f of findings) {
      bySeverity[f.severity].push(f);
    }

    const report = {
      generatedAt: new Date().toISOString(),
      playwrightStatus: result.status,
      tests: this.testCounts,
      failedTests: this.failedTests,
      totals: {
        all: findings.length,
        critical: bySeverity.critical.length,
        high: bySeverity.high.length,
        medium: bySeverity.medium.length,
        low: bySeverity.low.length,
      },
      findings,
    };

    writeFileSync(REPORT_JSON, JSON.stringify(report, null, 2));

    const lines: string[] = [
      '# NestMate Multi-Persona Playwright + UI/UX Audit Summary',
      '',
      `- **Generated:** ${report.generatedAt}`,
      `- **Playwright Status:** \`${result.status}\``,
      `- **Tests:** ${this.testCounts.passed} passed / ${this.testCounts.failed} failed / ${this.testCounts.skipped} skipped (${this.testCounts.total} total)`,
      `- **Soft-Collected Findings:** ${findings.length} total (**${bySeverity.critical.length} critical**, **${bySeverity.high.length} high**, **${bySeverity.medium.length} medium**, **${bySeverity.low.length} low**)`,
      '',
    ];

    if (this.failedTests.length > 0) {
      lines.push('## Failed Test Cases', '');
      lines.push('| Project | Spec | Test | Error |');
      lines.push('|---|---|---|---|');
      for (const ft of this.failedTests) {
        lines.push(`| \`${ft.project}\` | \`${ft.file}\` | ${ft.title.replace(/\|/g, '/')} | ${ft.error.replace(/\|/g, '/').replace(/\r?\n/g, ' ')} |`);
      }
      lines.push('');
    }

    if (findings.length === 0) {
      lines.push('## Findings', '', 'No console errors, page errors, failed network responses, horizontal overflow, or occluded interactive elements were recorded.', '');
    } else {
      for (const sev of SEVERITY_ORDER) {
        const list = bySeverity[sev];
        if (!list.length) continue;
        lines.push(`## ${sev.toUpperCase()} (${list.length})`, '');
        lines.push('| Viewport | Category | Spec / Checkpoint | Selector | Message | Screenshot |');
        lines.push('|---|---|---|---|---|---|');
        for (const item of list) {
          const shot = item.screenshot
            ? `\`${path.relative(ARTIFACT_ROOT, item.screenshot).replace(/\\/g, '/')}\``
            : '—';
          const sel = item.selector ? `\`${item.selector.slice(0, 80).replace(/\|/g, '/')}\`` : '—';
          const msg = item.message.replace(/\|/g, '/').replace(/\r?\n/g, ' ').slice(0, 180);
          lines.push(`| \`${item.viewport}\` | \`${item.category}\` | \`${item.spec}\` / ${item.checkpoint} | ${sel} | ${msg}${item.occludedBy ? ` (covered by \`${item.occludedBy}\`)` : ''} | ${shot} |`);
        }
        lines.push('');
      }
    }

    writeFileSync(SUMMARY_MD, lines.join('\n'));
  }
}
