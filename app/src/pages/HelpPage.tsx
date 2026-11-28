import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { submitSupportTicket, supportTopics } from '@/lib/support';

export default function HelpPage() {
  const { user, isLoading } = useAuth();
  const uid=user?.uid;
  const { openAuthModal } = useStore();
  const [topic, setTopic] = useState('account'),[message,setMessage]=useState(''),[draftOwner,setDraftOwner]=useState<string|null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const attempt=useRef({key:'',id:''});
  useEffect(()=>{
    if(isLoading)return;const owner=uid||'guest';let saved:any=null;
    try{sessionStorage.removeItem('nm_support_topic');sessionStorage.removeItem('nm_support_message');const own=sessionStorage.getItem('nm_support_v2_'+owner),guest=sessionStorage.getItem('nm_support_v2_guest');saved=JSON.parse(own||guest||'null');if(uid&&guest)sessionStorage.removeItem('nm_support_v2_guest');}catch{}
    setDraftOwner(owner);setTopic(supportTopics.includes(saved?.topic)?saved.topic:'account');setMessage(typeof saved?.message==='string'?saved.message:'');setReceipt('');setError('');attempt.current=saved?.attempt?.key&&saved?.attempt?.id?saved.attempt:{key:'',id:''};
  },[uid,isLoading]);
  useEffect(()=>{if(!isLoading&&draftOwner===(uid||'guest'))try{sessionStorage.setItem('nm_support_v2_'+draftOwner,JSON.stringify({topic,message,attempt:attempt.current}));}catch{}},[topic,message,draftOwner,uid,isLoading]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!user) {
      try {
        window.sessionStorage.setItem('nm_support_v2_guest', JSON.stringify({topic,message}));
      } catch {}
      openAuthModal({
        title: 'Sign in to contact support',
        subtitle: 'Your support request will be saved while you sign in.',
        redirect: '/help',
      });
      return;
    }
    setPending(true); setError('');
    try {
      const key=JSON.stringify([user.uid,topic,message.trim()]);
      if(attempt.current.key!==key)attempt.current={key,id:crypto.randomUUID()};
      try{sessionStorage.setItem('nm_support_v2_'+user.uid,JSON.stringify({topic,message,attempt:attempt.current}));}catch{}
      setReceipt(await submitSupportTicket(topic, message,attempt.current.id));
      try {
        window.sessionStorage.removeItem('nm_support_v2_'+user.uid);
      } catch {}
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send your request. Try again.'); }
    finally { setPending(false); }
  }
  const inputClass = 'mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 focus:outline-none focus:ring-2 focus:ring-orange-500';
  return <div className="min-h-screen bg-[#F7F5F1] text-slate-900">
    <header className="border-b bg-white px-6 py-5"><nav aria-label="Main" className="mx-auto flex max-w-4xl justify-between gap-4">
      <Link to="/" className="text-xl font-bold text-orange-600">NestMate</Link><Link to="/explore" className="font-medium">Explore places and people</Link>
    </nav></header>
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-6 py-10">
      <h1 className="text-3xl font-bold">Help and support</h1>
      <p className="mt-3 text-slate-600">Get help with your account, conversations, listings or verification.</p>
      <section aria-labelledby="workflow-help" className="mt-8 rounded-2xl border bg-white p-6">
        <h2 id="workflow-help" className="text-xl font-semibold">Using NestMate</h2>
        <dl className="mt-4 space-y-4">
          <div><dt className="font-semibold">Starting a conversation</dt><dd className="mt-1 text-slate-600">Message on a room requests permission from its poster. Chat opens after acceptance. Review received requests in <Link className="underline" to="/messages?box=requests">Inbox requests</Link>.</dd></div>
          <div><dt className="font-semibold">Applying for a place</dt><dd className="mt-1 text-slate-600">Applications and conversations are separate. Shortlisting or selecting an applicant does not reserve or fill a place.</dd></div>
          <div><dt className="font-semibold">Privacy and your data</dt><dd className="mt-1 text-slate-600">Use <Link className="underline" to="/profile?section=visibility">Profile visibility</Link> to manage roommate discovery. <Link className="underline" to="/profile?section=settings">Settings</Link> contains blocked members and data-request options. Contact support below for a private export when self-service export is unavailable. Account deletion is currently unavailable.</dd></div>
          <div><dt className="font-semibold">Reporting a concern</dt><dd className="mt-1 text-slate-600">Use the report or block action on the relevant profile or conversation. For an account access concern, send a support request below.</dd></div>
        </dl>
      </section>
      <section aria-labelledby="support-heading" className="mt-6 rounded-2xl border bg-white p-6">
        <h2 id="support-heading" className="text-xl font-semibold">Contact support</h2>
        {receipt ? <div role="status" className="mt-4">
          <p>Your support request was stored.</p><p className="mt-2 break-all">Reference: <strong>{receipt}</strong></p>
          <button className="mt-4 rounded-xl border px-4 py-3" onClick={() => { setReceipt(''); setMessage(''); }}>Send another request</button>
        </div> : <form onSubmit={send} className="mt-4 space-y-5" aria-busy={pending}>
          <p className="text-sm text-slate-600">Include the relevant listing or conversation reference. Do not include passwords, identity-document numbers or payment credentials.</p>
          <div><label htmlFor="support-topic" className="font-medium">Topic</label><select id="support-topic" value={topic} onChange={e => setTopic(e.target.value)} disabled={pending} className={inputClass}>
            {supportTopics.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
          </select></div>
          <div><label htmlFor="support-message" className="font-medium">Message</label><textarea id="support-message" required maxLength={4000} rows={6} value={message} onChange={e => setMessage(e.target.value)} disabled={pending} aria-describedby={error ? 'support-error' : undefined} className={inputClass} /></div>
          {error && <p id="support-error" role="alert" className="text-red-700">{error}</p>}
          <button type="submit" disabled={pending || isLoading} className="rounded-xl bg-orange-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{pending ? 'Sending...' : user ? 'Send request' : 'Sign in to send'}</button>
        </form>}
      </section>
    </main>
  </div>;
}
