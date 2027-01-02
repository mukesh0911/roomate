import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearPostDraft,
  isPostDraftDirty,
  loadPostDraft,
  postDraftKey,
  savePostDraft,
  serializePostDraft,
} from './postDraftStore';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear() { store.clear(); },
    getItem(key: string) { return store.get(key) ?? null; },
    key(index: number) { return Array.from(store.keys())[index] ?? null; },
    removeItem(key: string) { store.delete(key); },
    setItem(key: string, value: string) { store.set(key, String(value)); },
  };
}

describe('postDraftStore', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('scopes draft keys per user and isolates saved drafts between accounts', () => {
    expect(postDraftKey('user-a')).not.toBe(postDraftKey('user-b'));

    const saved = savePostDraft('user-a', {
      s: 2,
      city: 'Chennai',
      loc: 'Anna Nagar',
      title: 'Sunny room in Anna Nagar',
      desc: 'Quiet street near metro station.',
      rent: '14000',
      dep: '28000',
      av: 'Now',
      furn: 'Fully furnished',
      type: 'Private room',
      bhk: '2 BHK',
      inc: ['Wi-Fi'],
      lf: ['Non-smoker'],
      qs: ['When do you move in?'],
      isLiveInRoom: true,
      showHostCard: true,
      householdLifestyle: { answers: { diet: 'veg', sleep: 'early' } },
      draftId: 'draft-123',
      ph: ['https://example.com/a.jpg', 'data:image/jpeg;base64,AAAA'],
    }, { includePhotos: false, now: 1000 });

    expect(saved).toBe(true);
    expect(loadPostDraft('user-b', 1500)).toBeNull();

    const restored = loadPostDraft('user-a', 1500);
    expect(restored).not.toBeNull();
    expect(restored?.s).toBe(2);
    expect(restored?.title).toBe('Sunny room in Anna Nagar');
    expect(restored?.rent).toBe('14000');
    expect(restored?.draftId).toBe('draft-123');
    expect(restored?.householdLifestyle.answers).toEqual({ diet: 'veg', sleep: 'early' });
    // Remote URLs stay in localStorage; data URLs are kept out to avoid quota issues.
    expect(restored?.ph).toEqual(['https://example.com/a.jpg']);

    clearPostDraft('user-a');
    expect(loadPostDraft('user-a', 1500)).toBeNull();
  });

  it('skips empty, published, or edit-mode listing forms', () => {
    expect(isPostDraftDirty({ s: 0, title: '  ', ph: [] })).toBe(false);
    expect(savePostDraft('user-a', { s: 0, title: '', ph: [] }, { includePhotos: false })).toBe(false);
    expect(savePostDraft('user-a', { s: 4, title: 'Published', pub: 1 }, { includePhotos: false })).toBe(false);
    expect(savePostDraft('user-a', { s: 2, title: 'Editing', edit: 0 }, { includePhotos: false })).toBe(false);
    expect(savePostDraft('user-a', { s: 2, title: 'Editing', editListingId: 'abc' }, { includePhotos: false })).toBe(false);
  });

  it('clamps step bounds, rejects corrupt payloads, and expires stale drafts', () => {
    expect(serializePostDraft({ s: 99, title: 'Nice room' }, 500).s).toBe(4);
    expect(serializePostDraft({ s: -3, title: 'Nice room' }, 500).s).toBe(0);

    localStorage.setItem(postDraftKey('user-a'), '{not-json');
    expect(loadPostDraft('user-a', 1000)).toBeNull();

    savePostDraft('user-a', { s: 1, title: 'Old draft' }, { includePhotos: false, now: 1000 });
    const thirtyOneDaysLater = 1000 + 31 * 24 * 60 * 60 * 1000;
    expect(loadPostDraft('user-a', thirtyOneDaysLater)).toBeNull();
    expect(localStorage.getItem(postDraftKey('user-a'))).toBeNull();
  });
});

describe('Post wizard UX regressions', () => {
  const engine = fs.readFileSync(path.resolve(__dirname, 'exploreEngine.js'), 'utf8');
  const workspaceCss = fs.readFileSync(path.resolve(__dirname, '../styles/workspace.css'), 'utf8');

  it('closes preview and ensures submit errors are visible when submission fails', () => {
    expect(engine).toContain('previewPanel.classList.remove("show");');
    expect(engine).toContain('getComputedStyle(alert).visibility !== "hidden"');
    expect(engine).toContain('toast(message, undefined, undefined, 5000);');
    expect(engine).toContain('const liveButton = document.querySelector(\'[data-p="pub"]\') || button;');
  });

  it('aligns pnext title and description hints with pval(1)', () => {
    expect(engine).toContain('(p.title || "").trim().length < 5 ? "Write a clear title"');
    expect(engine).toContain('(p.desc || "").trim().length < 10 ? "Add a short description"');
  });

  it('suppresses inner :focus-visible orange outline inside .pin inputs with ID specificity', () => {
    expect(workspaceCss).toContain('#nm-explore-root .pin input:not([type=file]):is(:focus, :focus-visible)');
    expect(workspaceCss).toContain('outline: none;');
  });
});
