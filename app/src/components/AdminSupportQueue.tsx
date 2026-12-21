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
    <section className="cd sq-wrap" aria-label="Support tickets queue">
      <div className="sq-head">
        <div>
          <h2>Support tickets</h2>
          <div className="s">Review, triage, and resolve user support requests.</div>
        </div>
        <label className="sq-filter">
          <span>Ticket status</span>
          <select
            ref={filterControl}
            className="in sq-select"
            value={stage}
            onChange={event => { setStage(event.target.value as Stage); changePage([]); }}
          >
            {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      {loading && <div role="status" className="sq-status">Loading support tickets…</div>}
      {notice && <div role="status" className="sq-notice">{notice}</div>}
      {error && (
        <div role="alert" className="sq-alert">
          <span>{error}</span>
          <button type="button" className="btn gho" onClick={() => { setLoading(true); setAttempt(value => value + 1); }}>Retry</button>
        </div>
      )}
      {!loading && !error && !tickets.length && (
        <div className="em">
          <b>No {stages[stage].toLowerCase()} tickets</b>
          There are no {stages[stage].toLowerCase()} support requests on this page.
        </div>
      )}

      <div className="sq-list">
        {tickets.slice(0, pageSize).map(ticket => (
          <SupportTicket
            key={ticket.id}
            ticket={ticket}
            stage={stage}
            onSaved={target => {
              setNotice('Ticket moved to ' + stages[target].toLowerCase() + '.');
              filterControl.current?.focus();
            }}
          />
        ))}
      </div>

      <div className="sq-pager">
        <button className="btn gho" type="button" disabled={loading || history.length === 0} onClick={() => changePage(history.slice(0, -1))}>
          Previous page
        </button>
        <button className="btn gho" type="button" disabled={loading || tickets.length <= pageSize} onClick={() => changePage([...history, tickets[pageSize - 1]])}>
          Next page
        </button>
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
    <article className="sq-ticket">
      <div className="sq-ticket-top">
        <div>
          <h3 className="sq-ticket-title">{record.topic} · {record.userName || 'NestMate member'}</h3>
          <div className="sq-ticket-ref">Reference {ticket.id}</div>
        </div>
        <span className={`sq-badge is-${status}`}>{stages[status] || status}</span>
      </div>
      <p className="sq-ticket-msg">{record.message}</p>
      {record.lastHandlingNote && <div className="sq-prev-note">Previous note — {record.lastHandlingNote}</div>}

      {!draft && (
        <div className="sq-ticket-acts">
          <button
            className="btn gho"
            type="button"
            onClick={() => {
              setMessage('');
              setDraft({ status, target: status === 'open' ? 'in_review' : status === 'in_review' ? 'resolved' : 'open', version: record.revision || 0, note: '' });
            }}
          >
            Update ticket
          </button>
        </div>
      )}

      {draft && (
        <form onSubmit={save} className="sq-form">
          <div className="f">
            <label>New status
              <select className="in" value={draft.target} disabled={working} onChange={event => setDraft({ ...draft, target: event.target.value as Stage })}>
                {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <div className="f">
            <label>Internal handling note
              <textarea
                className="in"
                rows={3}
                maxLength={2000}
                required
                value={draft.note}
                onChange={event => setDraft({ ...draft, note: event.target.value })}
                disabled={working}
              />
            </label>
          </div>
          <div className="sq-form-acts">
            <button className="btn pri" type="submit" disabled={working || !draft.note.trim()}>
              {working ? 'Saving…' : 'Save ticket'}
            </button>
            <button className="btn gho" type="button" disabled={working} onClick={() => { setDraft(undefined); setMessage(''); }}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {message && <p role={failed ? 'alert' : 'status'} className={failed ? 'sq-alert' : 'sq-notice'}>{message}</p>}
    </article>
  );
}
