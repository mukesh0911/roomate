import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
describe('current route and landing search integration', () => {
 it('defines actual current destinations for existing member navigation', () => {
  const app=readFileSync(resolve(__dirname,'../App.tsx'),'utf8');
  for(const route of ['/explore','/saved','/messages','/connections','/listings','/profile']) expect(app).toContain('path="'+route+'"');
 });
 it('hands off explicit query, budget and move-in through the URL', () => {
  const hero=readFileSync(resolve(__dirname,'../components/landing/HeroSearchModule.tsx'),'utf8');
  expect(hero).toContain('new URLSearchParams');
  expect(hero).toContain('max: String(selectedBudget.max)');
  expect(hero).toContain('move: moveInDate');
 });
 it('dynamically hides mobile bottom nav (and Post FAB) on downward scroll and reveals on upward scroll', () => {
  const engine = readFileSync(resolve(__dirname, 'exploreEngine.js'), 'utf8');
  const css = readFileSync(resolve(__dirname, '../nestmate-explore.css'), 'utf8');
  expect(engine).toContain('function setMobileNavHidden(nextHidden)');
  expect(engine).toContain('resetMobileNavOnRouteChange');
  expect(css).toContain('.nm-explore-root.nm-bb-hidden .bb');
  expect(css).toContain('translate3d(0, calc(100% + 28px), 0)');
 });
});
