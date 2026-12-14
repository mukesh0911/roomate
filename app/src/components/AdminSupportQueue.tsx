import { useEffect, useRef, useState, type FormEvent } from 'react';
import { collection, limit, onSnapshot, orderBy, query, startAfter, where, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { updateSupportTicket } from '@/lib/discoveryGateway';
import { toUserFriendlyError } from '@/lib/errorMessage';

const stages = { open: 'Open', in_review: 'In review', resolved: 'Resolved' };
type Stage = keyof typeof stages;
const pageSize = 25;

export default function AdminSupportQueue() {
  const [stage, setStage] = useState<Stage>('open');
  const [history, setHistory] = useState<QueryDocumentSnapshot<DocumentData>[]>([]);
  const [tickets, setTickets] = useState<QueryDocumentSnapshot<DocumentData>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const filterControl = useRef<HTMLSelectElement>(null);
  const cursor = history.at(-1);

  useEffect(() => {
    const filter = [where('status', '==', stage), orderBy('createdAt', 'desc'), limit(pageSize + 1)];
    return onSnapshot(query(collection(db, 'supportTickets'), ...filter, ...(cursor ? [startAfter(cursor)] : [])),
      snapshot => { setTickets(snapshot.docs); setLoading(false); setError(''); },
      () => { setError('Could not load support tickets.'); setLoading(false); });
  }, [stage, cursor, attempt]);

  function changePage(next: QueryDocumentSnapshot<DocumentData>[]) {
    setTickets([]);
    setLoading(true);
    setHistory(next);
  }

  return (
    <section className="card" style={{ padding: '1rem' }}>
      <label className="fld">Ticket status{' '}
        <select ref={filterControl} value={stage} onChange={event => { setStage(event.target.value as Stage); changePage([]); }}>
          {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {loading && <p role="status">Loading support tickets…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error} <button type="button" className="btn gho" onClick={() => { setLoading(true); setAttempt(value => value + 1); }}>Retry</button></p>}
      {!loading && !error && !tickets.length && <p>No {stages[stage].toLowerCase()} tickets on this page.</p>}
      {tickets.slice(0, pageSize).map(ticket => <SupportTicket key={ticket.id} ticket={ticket} stage={stage} onSaved={target => {
        setNotice('Ticket moved to ' + stages[target].toLowerCase() + '.');
        filterControl.current?.focus();
      }} />)}
      <div className="acts" style={{ marginTop: '1rem' }}>
        <button className="btn gho" type="button" disabled={loading || history.length === 0} onClick={() => changePage(history.slice(0, -1))}>Previous page</button>{' '}
        <button className="btn gho" type="button" disabled={loading || tickets.length <= pageSize} onClick={() => changePage([...history, tickets[pageSize - 1]])}>Next page</button>
      </div>
    </section>
  );
}

function SupportTicket({ ticket, stage, onSaved }: { ticket: QueryDocumentSnapshot<DocumentData>; stage: Stage; onSaved: (target: Stage) => void }) {
  const record = ticket.data();
  const [draft, setDraft] = useState<{ status: Stage; target: Stage; version: number; note: string }>();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const status = record.status as Stage;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || working) return;
    setWorking(true);
    setMessage('');
    try {
      await updateSupportTicket({ ticketId: ticket.id, expectedStatus: draft.status, expectedRevision: draft.version, status: draft.target, note: draft.note.trim() });
      setDraft(undefined);
      setFailed(false);
      if (draft.target !== stage) onSaved(draft.target);
      else setMessage('Support ticket updated.');
    } catch (error) {
      setFailed(true);
      setMessage(toUserFriendlyError(error, 'Could not update this ticket.', 'admin:supportTicket'));
    } finally {
      setWorking(false);
    }
  }

  return (
    <article style={{ padding: '1rem 0', borderBottom: '1px solid var(--line)', overflowWrap: 'anywhere' }}>
      <h2>{record.topic} · {record.userName || 'NestMate member'}</h2>
      <p>Reference {ticket.id}</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{record.message}</p>
      {record.lastHandlingNote && <p>Previous note — {record.lastHandlingNote}</p>}
      {!draft && <button className="btn gho" type="button" onClick={() => {
        setMessage('');
        setDraft({ status, target: status === 'open' ? 'in_review' : status === 'in_review' ? 'resolved' : 'open', version: record.revision || 0, note: '' });
      }}>Update ticket</button>}
      {draft && <form onSubmit={save} style={{ display: 'grid', gap: '0.75rem', maxWidth: '36rem' }}>
        <label>New status{' '}
          <select value={draft.target} disabled={working} onChange={event => setDraft({ ...draft, target: event.target.value as Stage })}>
            {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Internal handling note
          <textarea className="inp" style={{ display: 'block', width: '100%' }} rows={3} maxLength={2000} required
            value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} disabled={working} />
        </label>
        <div>
          <button className="btn pri" type="submit" disabled={working || !draft.note.trim()}>Save ticket</button>{' '}
          <button className="btn gho" type="button" disabled={working} onClick={() => { setDraft(undefined); setMessage(''); }}>Cancel</button>
        </div>
      </form>}
      {message && <p role={failed ? 'alert' : 'status'}>{message}</p>}
    </article>
  );
}
