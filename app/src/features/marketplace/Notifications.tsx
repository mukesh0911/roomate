import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getSafeReturnDestination } from '@/lib/roleNavigation';
import { markNotificationReadBackend, markAllNotificationsReadBackend, markNotificationsDeliveredBackend } from '@/lib/nestmateBackend';
import { ActionButton, Status, RecordsPager } from './UI';
import { errorText, time, useRecords } from './data';

export function notificationDestination(n: any): string | null {
  if (n.roomId) return '/messages?chat=' + encodeURIComponent(n.roomId);
  if (n.applicationId) return '/messages?app=' + encodeURIComponent(n.applicationId);
  if (n.connectionId) return '/messages?box=requests';
  if (n.type === 'verification') return '/profile';
  if (n.type === 'listing') return '/listings';
  if (n.listingId) return '/explore?room=' + encodeURIComponent(n.listingId);
  return getSafeReturnDestination(n.actionUrl);
}
export default function Notifications() {
  const { user } = useAuth(), state = useRecords('notifications', 'userId', user?.uid), [deliveryError, setDeliveryError] = useState('');
  const [receiptRetry, setReceiptRetry] = useState(0);
  const receiptIds = JSON.stringify(state.records.filter(n => !n.deliveredAt).map(n => n.id));
  useEffect(() => { const ids = JSON.parse(receiptIds); if (!ids.length) return; let live = true; void markNotificationsDeliveredBackend(ids).then(() => { if (live) setDeliveryError(''); }).catch(e => { if (live) setDeliveryError(errorText(e)); }); return () => { live = false; }; }, [receiptIds, receiptRetry]);
  return <section className="nw"><div className="mp-page-heading"><div><span className="mp-eyebrow">Stay in the loop</span><h1>Notifications</h1></div><ActionButton action={() => markAllNotificationsReadBackend(user!.uid)}>Mark all read</ActionButton></div><Status loading={state.loading} error={state.error} retry={state.retry} empty={!state.records.length ? 'You are all caught up.' : undefined}/><Status error={deliveryError} retry={() => setReceiptRetry(v => v + 1)}/><div className="mp-stack">{[...state.records].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).map(n => { const destination = notificationDestination(n); return <article className={`mp-panel nt ${n.read ? '' : 'mp-notification-new'}`} key={n.id}><span className="ni"><Bell size={19}/></span><div className="nm-notification-body"><span className="mp-eyebrow">{n.read ? 'Read' : 'New'} · Stored {time(n.createdAt)}</span>{n.deliveredAt && <p className="mp-muted">Received {time(n.deliveredAt)}{n.readAt ? ' / Read ' + time(n.readAt) : ''}</p>}<h2>{n.title || 'Update'}</h2><p>{n.description}</p><div className="mp-actions">{destination && <Link to={destination} onClick={() => void markNotificationReadBackend(n.id).catch(e => setDeliveryError(errorText(e)))}>Open update →</Link>}{!n.read && <ActionButton action={() => markNotificationReadBackend(n.id)}>Mark read</ActionButton>}</div></div></article>; })}</div><RecordsPager state={state} label="notifications"/></section>;
}
