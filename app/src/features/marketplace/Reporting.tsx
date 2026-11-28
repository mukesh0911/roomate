import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { submitReportBackend } from '@/lib/nestmateBackend';
import { ActionButton, Dialog, Field } from './UI';
export default function Reporting({ targetId, type }: { targetId: string; type: 'user' | 'listing' }) {
  const { user } = useAuth(), { openAuthModal } = useStore(), [open, setOpen] = useState(false), [reason, setReason] = useState('spam_or_scam'), [details, setDetails] = useState(''), [receipt, setReceipt] = useState('');
  return <><button onClick={() => { if (!user) { openAuthModal({ redirect: window.location.pathname + window.location.search }); return; } setOpen(true); }}>Report {type === 'listing' ? 'listing' : 'member'}</button>{open && <Dialog title="Report a concern" close={() => setOpen(false)}>{receipt ? <p role="status">Your report was stored for staff review. Reference: {receipt}</p> : <><p>This sends a private report to staff. For urgent danger, contact local emergency services.</p><Field label="Reason"><select value={reason} onChange={e => setReason(e.target.value)}><option value="spam_or_scam">Spam or scam</option><option value="harassment">Harassment</option><option value="fake">Misleading content</option><option value="inappropriate">Inappropriate content</option><option value="other">Other concern</option></select></Field><Field label="Report details"><textarea maxLength={2000} value={details} onChange={e => setDetails(e.target.value)}/></Field><ActionButton className="mp-button" action={async () => setReceipt(await submitReportBackend(type, targetId, reason, details))}>Submit report</ActionButton></>}</Dialog>}</>;
}
