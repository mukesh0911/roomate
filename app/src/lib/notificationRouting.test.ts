import { expect, it } from 'vitest';
import { applicationForNotice, noticeKind } from './notificationRouting';

it('maps worker notifications to known destinations only', () => {
  for (const key of ['listing_approved','listing_rejected','freshness_reminder']) expect(noticeKind(key)).toBe('listing');
  expect(noticeKind('support_reply')).toBe('support');
  expect(noticeKind('welcome')).toBe('welcome');
  for (const key of [null, {}, 'constructor','__proto__','https://example.test']) expect(noticeKind(key)).toBe('info');
});

it('never opens another application on the same home for a stale or ambiguous notice', () => {
  const applications = [{id:'old',listingId:'home'}, {id:'new',listingId:'home'}];
  expect(applicationForNotice({applicationId:'new',listingId:'home'}, applications)).toBe(applications[1]);
  expect(applicationForNotice({applicationId:'deleted',listingId:'home'}, applications)).toBeUndefined();
  expect(applicationForNotice({listingId:'home'}, applications)).toBeUndefined();
  expect(applicationForNotice({listingId:'home'}, applications.slice(0,1))).toBe(applications[0]);
});
