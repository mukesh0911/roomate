import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getInteractionContext, subscribeDiscovery } from '@/lib/discoveryGateway';
import { subscribeActiveChatMessages, updateConnectionStatusBackend, withdrawConnectionRequestBackend, getOrCreateChatRoomBackend, sendMessageBackend, uploadChatImageBackend, markConversationReadBackend, loadOlderMessagesBackend, blockUserBackend, updateApplicationStatusBackend, disconnectConnectionBackend } from '@/lib/nestmateBackend';
import { ActionButton, Field, Status, RecordsPager } from './UI';
import ApplicationFit from './ApplicationFit';
import { errorText, time, useRecords, useRecord } from './data';
import Reporting from './Reporting';
import { applicationLabels } from '@/lib/applicationState';
import { ArrowLeft, MessageCircle, Search } from 'lucide-react';
import type { ApplicationStatus } from '@/lib/applicationState';

export default function Inbox() {
  const { user } = useAuth(), [params, setParams] = useSearchParams();
  const sent = useRecords('connections', 'fromUserId', user?.uid), received = useRecords('connections', 'toUserId', user?.uid), chats = useRecords('chatRooms', 'participants', user?.uid, 'array-contains');
  const applied = useRecords('applications', 'applicantId', user?.uid), hosted = useRecords('applications', 'ownerId', user?.uid);
  const activeChat = params.get('chat'), appId = params.get('app'), box = params.get('box') || 'chats';
  const deepChat=useRecord('chatRooms',activeChat,user?.uid),deepApp=useRecord('applications',appId,user?.uid),deepRequest=useRecord('connections',params.get('request'),user?.uid);
  const requests = [...new Map([...received.records,...sent.records,...(deepRequest.record?[deepRequest.record]:[])].map(r=>[r.id,r])).values()], applications = [...new Map([...applied.records, ...hosted.records,...(deepApp.record?[deepApp.record]:[])].map(a => [a.id, a])).values()];
  const conversations = chats.records.filter(c => c.unlocked !== false);
  const [search, setSearch] = useState('');
  const visibleRequests = requests.filter(r => box === 'closed' ? !['pending', 'accepted'].includes(r.status) : r.status === 'pending');
  const selectedRequest = params.get('request') ? visibleRequests.find(r => r.id === params.get('request')) : visibleRequests[0];
  const selectBox = (box: string) => setParams({ box });
  return <section className={`mg nm-inbox${activeChat || params.get('request') || appId || box === 'applications' ? ' is-open' : ''}`}>
    <aside className="cl nm-inbox-list"><div className="ch1"><Link className="nm-inbox-exit" to="/explore" aria-label="Back to Explore"><ArrowLeft size={18}/></Link><h1 className="ch1-title">Inbox</h1><MessageCircle size={20}/></div><div className="cs"><Search size={17}/><input aria-label="Search Inbox" placeholder="Search Inbox" value={search} onChange={e => setSearch(e.target.value)}/></div>
      <div className="cf mp-tabs">{['chats', 'requests', 'applications', 'closed'].map(b => <button key={b} aria-pressed={box === b || b === 'applications' && !!appId} onClick={() => selectBox(b)}>{b[0].toUpperCase() + b.slice(1)}</button>)}</div>
      <Status loading={chats.loading || sent.loading || received.loading} error={chats.error || sent.error || received.error} retry={() => { chats.retry(); sent.retry(); received.retry(); }}/>
      <div className="cli nm-inbox-rows">{box === 'requests' || box === 'closed' ? <>{visibleRequests.filter(r => !search || `${r.senderSummary?.name || ''} ${r.note || ''}`.toLowerCase().includes(search.toLowerCase())).map(r => <button className={`nm-request-row${selectedRequest?.id === r.id ? ' selected' : ''}`} key={r.id} onClick={() => setParams({ box, request: r.id })}><span className="nm-thread-avatar">{r.senderSummary?.name?.slice(0,1) || 'N'}</span><span><strong>{r.fromUserId === user?.uid ? 'Your introduction' : r.senderSummary?.name || 'Member'}</strong><small>{r.listingId ? 'Room enquiry' : 'Roommate connection'} · {r.status}</small></span></button>)}{!visibleRequests.length && <Status empty={box === 'closed' ? 'No closed requests.' : 'No pending requests. Introduce yourself to a room host or roommate to begin.'}/>}</> : box === 'applications' || appId ? <div className="nm-inbox-hint"><p>Applications stay separate from chat permission.</p><Link to="/listings">Manage my applicants →</Link></div> : <>{[...conversations].sort((a, b) => (b.lastMessageAt?.seconds || 0) - (a.lastMessageAt?.seconds || 0)).map(c => <ConversationRow key={c.id} row={c} uid={user!.uid} search={search}/>)}{!chats.loading && !conversations.length && <Status empty="Your accepted conversations will appear here."/>}</>}</div>
    <RecordsPager state={chats} label="conversations"/><RecordsPager state={received} label="received requests"/><RecordsPager state={sent} label="sent requests"/></aside><div className="th2 nm-inbox-detail"><Status loading={deepChat.loading||deepApp.loading||deepRequest.loading} error={deepChat.error||deepApp.error||deepRequest.error} retry={()=>{deepChat.retry();deepApp.retry();deepRequest.retry();}}/>
    {activeChat ? deepChat.record ? <ChatPanel key={activeChat} roomId={activeChat} room={deepChat.record} connections={requests}/> : <Status loading={deepChat.loading} empty={!deepChat.loading&&!deepChat.error?'This conversation is unavailable or belongs to another account.':undefined}/> : appId || box === 'applications' ? <div className="mp-stack"><Link className="nm-inbox-back" to="/messages">Back to Inbox</Link><Status loading={applied.loading || hosted.loading} error={applied.error || hosted.error} retry={() => { applied.retry(); hosted.retry(); }} empty={!applications.length && !deepApp.loading ? 'Your applications and applications to your rooms appear here.' : undefined}/>{applications.filter(a => !appId || a.id === appId).map(a => <article className="mp-panel" key={a.id}><h2>{a.listingTitle || a.listingSnapshot?.title || 'Room application'}</h2><p>{applicationLabels[a.status as ApplicationStatus] || a.status}</p><ApplicationFit application={a}/><p className="mp-preserve">{a.note || 'No introduction provided.'}</p><dl>{Object.entries(a.answers || a.screeningAnswers || {}).map(([q, answer]) => <div key={q}><dt>{q}</dt><dd>{String(answer)}</dd></div>)}</dl><Link to={'/explore?room=' + encodeURIComponent(a.listingId)}>View room →</Link>{a.applicantId === user?.uid && ['pending', 'shortlisted', 'selected'].includes(a.status) && <div className="mp-actions"><ActionButton action={() => updateApplicationStatusBackend(a.id, 'withdrawn')}>Withdraw application</ActionButton>{a.status === 'selected' && <ActionButton action={() => updateApplicationStatusBackend(a.id, 'declined_by_applicant')}>Decline selection</ActionButton>}</div>}{a.ownerId === user?.uid && <Link to="/listings">Review in My listings</Link>}<p className="mp-muted">Application status is independent of chat permission and room availability.</p></article>)}<RecordsPager state={applied} label="my applications"/><RecordsPager state={hosted} label="received applications"/>{appId && !deepApp.loading && !deepApp.error && !applied.loading && !hosted.loading && !applications.some(a => a.id === appId) && <Status empty="This application is unavailable or belongs to another account."/>}</div>
    : box === 'requests' || box === 'closed' ? selectedRequest ? <><Link className="nm-inbox-back" to="/messages?box=requests">← All requests</Link><RequestCard key={selectedRequest.id} row={selectedRequest} uid={user!.uid}/></> : <div className="plc"><div><MessageCircle size={40}/><b>Your next conversation starts here</b><p>Introduce yourself to a host or a roommate when you find a good fit.</p></div></div>
    : <div className="plc"><div><MessageCircle size={44}/><b>Your messages, all in one place</b><p>Select a conversation to continue.</p><Link className="mp-text-link" to="/explore">Explore rooms →</Link></div></div>}
    </div></section>;

}
function RequestCard({ row, uid }: { row: any; uid: string }) {
  const navigate = useNavigate(), peer = row.fromUserId === uid ? row.toUserId : row.fromUserId, incoming = row.toUserId === uid;
  const [identity, setIdentity] = useState<any>(null);
  useEffect(() => { let live = true; void getInteractionContext(peer, row.listingId).then(c => { if (live) setIdentity(c.identity); }).catch(() => {}); return () => { live = false; }; }, [peer, row.listingId]);
  return <article className="mp-panel"><span className="mp-state">{incoming ? 'Received' : 'Sent'} · {row.status}</span><h2>{identity?.name || row.senderSummary?.name || 'Member'}</h2>{row.senderSummary && <p>{row.senderSummary.city} · {row.senderSummary.localities?.join(', ')}</p>}<p className="mp-preserve">{row.note || 'No introduction provided.'}</p>{row.listingId && <Link to={'/explore?room=' + encodeURIComponent(row.listingId)}>Room context →</Link>}<div className="mp-actions">{row.status === 'pending' && (incoming ? <><ActionButton className="mp-button" action={async () => { const result = await updateConnectionStatusBackend(row.id, 'accepted'); const roomId = result.roomId || await getOrCreateChatRoomBackend(peer, row.listingId); navigate('/messages?chat=' + encodeURIComponent(roomId)); }}>Accept & open chat</ActionButton><ActionButton action={() => updateConnectionStatusBackend(row.id, 'rejected')}>Decline request</ActionButton></> : <ActionButton action={() => withdrawConnectionRequestBackend(row.id)}>Withdraw request</ActionButton>)}<Reporting targetId={peer} type="user"/><ActionButton action={() => blockUserBackend(peer)}>Block member</ActionButton></div></article>;
}
function ConversationRow({ row, uid, search = '' }: { row: any; uid: string; search?: string }) {
  const peer = row.participants.find((p: string) => p !== uid), [identity, setIdentity] = useState<any>(null);
  useEffect(() => { let live = true; void getInteractionContext(peer, undefined, row.id).then(c => { if (live) setIdentity(c.identity); }).catch(() => {}); return () => { live = false; }; }, [peer, row.id]);
  if (search && !`${identity?.name || ''} ${row.lastMessage || ''}`.toLowerCase().includes(search.toLowerCase())) return null;
  return <Link className="mp-conversation nm-thread-row" to={'/messages?chat=' + encodeURIComponent(row.id)}><span className="nm-thread-avatar">{identity?.name?.slice(0,1) || 'N'}</span><div><h2>{identity?.name || 'Conversation'}</h2><p>{row.lastMessage || 'Start your conversation'}</p><small>{time(row.lastMessageAt)}</small></div>{row.unreadBy?.[uid] > 0 && <span className="mp-unread"><span className="sr-only">Unread messages: </span>{row.unreadBy[uid]}</span>}</Link>;
}
type SendAttempt = { id: string; text: string; file: File | null; path: string };
const chatDrafts = new Map<string, { text: string; file: File | null; attempt: SendAttempt | null }>();
let chatDraftOwner = '';
function currentDraft(uid: string, roomId: string) {
  if (chatDraftOwner !== uid) { chatDrafts.clear(); chatDraftOwner = uid; }
  if (!chatDrafts.has(roomId)) chatDrafts.set(roomId, { text: '', file: null, attempt: null });
  return chatDrafts.get(roomId)!;
}
function ChatPanel({ roomId, room, connections }: { roomId: string; room: any; connections: any[] }) {
  const { user } = useAuth(), [messages, setMessages] = useState<any[]>([]), [older, setOlder] = useState<any[]>([]), [cursor, setCursor] = useState<any>(null), [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true), [version, setVersion] = useState(0), [context, setContext] = useState<any>(null), [contextError, setContextError] = useState('');
  const draft = currentDraft(user!.uid, roomId);
  const [text, setTextState] = useState(draft.text), [file, setFileState] = useState<File | null>(draft.file), [busy, setBusy] = useState(false);
  const setText = (value: string) => { draft.text = value; setTextState(value); };
  const setFile = (value: File | null) => { draft.file = value; setFileState(value); };
  const attempt = useRef<SendAttempt | null>(draft.attempt), olderUrls = useRef<string[]>([]), historyStarted = useRef(false);
  const peer = room?.participants?.find((p: string) => p !== user?.uid);
  const consentKey = JSON.stringify(connections.map(c => [c.id, c.status]));
  useEffect(() => {
    if (!peer) return;
    setContext(null); setContextError('');
    return subscribeDiscovery(() => getInteractionContext(peer, undefined, roomId), c => { setContext(c); setContextError(''); }, e => { setContext(null); setContextError(errorText(e)); });
  }, [peer, roomId, consentKey]);
  useEffect(() => {
    setLoading(true); setError('');
    return subscribeActiveChatMessages(roomId, user!.uid, data => { setMessages(data.messages); if (!historyStarted.current) { setCursor(data.historyCursor); setHasOlder(data.hasOlder); } setLoading(false); }, e => { setError(errorText(e)); setLoading(false); });
  }, [roomId, user, version]);
  useEffect(() => () => { olderUrls.current.forEach(url => URL.revokeObjectURL(url)); }, []);
  const lastId = messages.at(-1)?.[5];
  useEffect(() => {
    if (!lastId || error) return;
    const read = () => { if (document.visibilityState === 'visible') void markConversationReadBackend(roomId, lastId).catch(() => {}); };
    read(); document.addEventListener('visibilitychange', read); window.addEventListener('focus', read);
    return () => { document.removeEventListener('visibilitychange', read); window.removeEventListener('focus', read); };
  }, [lastId, roomId, error]);
  const canSend = context?.accepted === true && context.active && !context.blocked;
  const all = [...new Map([...older, ...messages].map(m => [m[5], m])).values()].sort((a, b) => a[6] - b[6]);
  return <div className="mp-chat mp-panel"><Link to="/messages">← All conversations</Link><div className="mp-page-heading"><h2>{context?.identity?.name || 'Conversation'}</h2>{peer && <div className="mp-actions"><Link to={'/explore?tab=roommates&person=' + encodeURIComponent(peer)}>View profile</Link><Reporting targetId={peer} type="user"/><ActionButton action={() => blockUserBackend(peer)}>Block member</ActionButton>{connections.filter(c => c.status === 'accepted' && !c.listingId && [c.fromUserId, c.toUserId].includes(peer)).map(c => <ActionButton key={c.id} action={() => disconnectConnectionBackend(c.id)}>Disconnect</ActionButton>)}</div>}</div>
    <Status loading={loading} error={error} retry={() => setVersion(v => v + 1)}/><Status error={contextError}/>
    {hasOlder && cursor && <ActionButton action={async () => { historyStarted.current = true; const result = await loadOlderMessagesBackend(roomId, cursor); olderUrls.current.push(...result.objectUrls); setOlder(previous => [...result.messages, ...previous]); setCursor(result.cursor); setHasOlder(result.hasOlder); }}>Load older messages</ActionButton>}
    <ol className="mp-message-list" aria-label="Conversation messages">{all.map(m => <li key={m[5]} className={m[0] === 'me' ? 'mp-message-me' : m[0] === 'sys' ? 'mp-message-system' : ''}><p className="mp-preserve">{m[1] || (m[7] === 'application_card' ? 'Application submitted. Review it in Applications.' : '')}</p>{m[2] && <img src={m[2]} alt="Shared conversation attachment"/>}<small>{m[3]} · {m[4]}</small></li>)}</ol>
    {!canSend && !contextError && <p role="status" className="mp-callout">{context ? 'Messaging permission is no longer active. Existing history is retained.' : 'Checking current messaging permission…'}</p>}
    <form onSubmit={async e => { e.preventDefault(); if (busy || !canSend || !text.trim() && !file) return; setBusy(true); setError(''); try { if (!attempt.current || attempt.current.text !== text || attempt.current.file !== file) attempt.current = { id: crypto.randomUUID(), text, file, path: '' }; draft.attempt = attempt.current; const current = attempt.current; if (file && !current.path) current.path = await uploadChatImageBackend(roomId, file); await sendMessageBackend(roomId, current.text, current.path, current.id); setText(''); setFile(null); attempt.current = null; draft.attempt = null; } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }}>
      <Field label="Message"><textarea required={!file} maxLength={10000} value={text} onChange={e => setText(e.target.value)} disabled={!canSend || busy} placeholder="Write your message…"/></Field><div className="mp-actions"><label className="mp-attachment">Attach a photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!canSend || busy} onChange={e => setFile(e.target.files?.[0] || null)}/></label>{file && <span>{file.name}<button type="button" onClick={() => setFile(null)}>Remove</button></span>}<button className="mp-button" disabled={!canSend || busy}>{busy ? 'Sending…' : attempt.current ? 'Retry send' : 'Send message'}</button></div>
    </form>
  </div>;
}
