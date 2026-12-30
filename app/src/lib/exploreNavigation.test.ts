import { describe, expect, it } from 'vitest';
import { buildExploreLocation, readExploreLocation } from './exploreNavigation';
const filters = readExploreLocation('/explore', new URLSearchParams()).filters;
describe('canonical discovery navigation', () => {
  it('round trips every supported filter without dropping locality or category', () => {
    const state = { ...filters, nav: 'explore', cat: 1, city: 'Pune', q: 'Baner & Aundh', min: 5000, max: 20000,
      move: 15, types: ['Private room', 'Shared room'], propertyType: 'coliving', furn: 1, ver: 1, gender: 'Female', sort: 'a', view: 'list' };
    const url = new URL(buildExploreLocation(state), 'https://example.test');
    const restored = readExploreLocation(url.pathname, url.searchParams);
    const { nav: _nav, cat: _cat, ...expected } = state;
    expect(restored.filters).toEqual(expected);
    expect(restored.nav).toBe('explore'); expect(restored.cat).toBe(1);
  });
  it('keeps PG options on detail reload and rejects invalid sharing modes', () => {
    const url = new URL(buildExploreLocation({ ...filters, nav:'pg', cat:3, roomId:'hotel', pgSharing:'shared', pgMeals:1 }), 'https://example.test');
    expect(readExploreLocation(url.pathname, url.searchParams).filters).toMatchObject({pgSharing:'shared',pgMeals:1});
    expect(readExploreLocation('/explore', new URLSearchParams('tab=pg&pgSharing=other&pgMeals=0')).filters).toMatchObject({pgSharing:'',pgMeals:0});
  });
  it('uses stable property and person IDs rather than page indices', () => {
    expect(buildExploreLocation({ ...filters, nav: 'room', cat: 1, roomId: 'f-id/?' })).toContain('room=f-id%2F%3F');
    expect(readExploreLocation('/room', new URLSearchParams('room=f-id%2F%3F')).roomId).toBe('f-id/?');
    expect(buildExploreLocation({ ...filters, nav: 'pg', cat: 3, roomId: 'pg-id' })).toContain('room=pg-id');
    expect(buildExploreLocation({ ...filters, nav: 'roommate', cat: 2, personId: 'person-id' })).toContain('person=person-id');
  });
  it('keeps selected conversation, received requests and settings destinations', () => {
    expect(buildExploreLocation({ ...filters, nav: 'messages', cat: 0, chatId: 'room-id' })).toBe('/messages?chat=room-id');
    expect(buildExploreLocation({ ...filters, nav: 'connections', cat: 0, requests: 1 })).toBe('/connections?requests=1');
    expect(buildExploreLocation({ ...filters, nav: 'profile', cat: 0, section: 'settings', settingsTab: 2 })).toBe('/profile?section=settings&settingsTab=2');
    expect(readExploreLocation('/notifications', new URLSearchParams()).nav).toBe('notifications');
  });
  it('accepts the existing hero move-in values and rejects invalid numeric filters', () => {
    expect(readExploreLocation('/explore', new URLSearchParams('move=Immediately')).filters.move).toBe(0);
    expect(readExploreLocation('/explore', new URLSearchParams('move=Within+7+days')).filters.move).toBe(7);
    expect(readExploreLocation('/explore', new URLSearchParams('move=Within+15+days')).filters.move).toBe(15);
    expect(readExploreLocation('/explore', new URLSearchParams('move=Next+month')).filters.move).toBe(30);
    const restored=readExploreLocation('/explore', new URLSearchParams('max=Infinity&min=-2&type=unknown&sort=unknown'));
    expect(restored.filters.max).toBe(100000); expect(restored.filters.min).toBe(0); expect(restored.filters.types).toEqual([]); expect(restored.filters.sort).toBe('m');
  });
  it('round trips inboxBox and appId deep-link params without altering plain chat URLs', () => {
    expect(buildExploreLocation({ ...filters, nav: 'messages', cat: 0, chatId: 'room-id', inboxBox: 'requests', appId: 'app-42' })).toBe('/messages?box=requests&chat=room-id&app=app-42');
    const restored = readExploreLocation('/messages', new URLSearchParams('chat=room-id&box=requests&app=app-42'));
    expect(restored.nav).toBe('messages');
    expect(restored.inboxBox).toBe('requests');
    expect(restored.appId).toBe('app-42');
    expect(readExploreLocation('/messages', new URLSearchParams('box=invalid&app=app-1')).inboxBox).toBe('');
  });
});
