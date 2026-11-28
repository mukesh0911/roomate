import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { X, ArrowRight, MapPin, Heart, ShieldCheck, BedDouble, CalendarDays, Sofa } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { FitResult } from '@/lib/compatibilityV3';
import { errorText, money } from './data';

export function Status({ loading, error, empty, retry }: { loading?: boolean; error?: string; empty?: string; retry?: () => void }) {
  if (error) return <div className="mp-status mp-error" role="alert"><p>{error}</p>{retry && <button onClick={retry}>Try again</button>}</div>;
  if (loading) return <div className="mp-status" role="status">Loading…</div>;
  return empty ? <div className="mp-status"><p>{empty}</p></div> : null;
}
export function Dialog({ title, children, close, className = '' }: { title: string; children: ReactNode; close: () => void; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const dialog = ref.current; const previous = document.activeElement as HTMLElement | null; dialog?.showModal(); return () => { dialog?.close(); previous?.focus(); }; }, []);
  return <dialog ref={ref} className={`mp-dialog ${className}`} aria-labelledby={id} onCancel={close}><div className="mp-dialog-head"><h2 id={id}>{title}</h2><button className="mp-icon" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>{children}</dialog>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return <div className="mp-field"><label htmlFor={id}>{label}</label>{Children.map(children, child => isValidElement(child) && ['input', 'textarea', 'select'].includes(String(child.type)) ? cloneElement(child as React.ReactElement<any>, { id, ...(hint ? { 'aria-describedby': id + '-hint' } : {}) }) : child)}{hint && <small id={id + '-hint'}>{hint}</small>}</div>;
}
export function ActionButton({ action, children, className = '' }: { action: () => Promise<unknown>; children: ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <><button type="button" className={className} disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await action(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } }}>{busy ? 'Please wait…' : children}</button>{error && <p role="alert" className="mp-error">{error}</p>}</>;
}
export function RecordsPager({state,label}:{state:{hasMore:boolean;moreBusy:boolean;loadMore:()=>Promise<void>};label:string}){
 return state.hasMore?<div className="mp-status"><button disabled={state.moreBusy} onClick={()=>void state.loadMore()}>{state.moreBusy?'Loading…':'Load more '+label}</button><p className="mp-muted">Counts describe loaded records. Older pages are snapshots; refresh to see their latest changes.</p></div>:null;
}
export function FitBadge({ fit, showConflicts = true }: { fit?: FitResult | null; showConflicts?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!fit) return null;
  return <><button className="mp-fit" onClick={() => setOpen(true)}>{fit.score === null ? 'Not enough match information' : `${fit.score}% ${fit.kind === 'room' ? 'room fit' : 'team-up fit'}`}</button>{showConflicts && fit.conflicts.map(c => <p className="mp-error" key={c}>{c}</p>)}{open && <Dialog title="Why this fit?" close={() => setOpen(false)}><p>Based on declared information. This score is an indicator, not a probability or a safety guarantee.</p><p>{fit.coverage}% of weighted factors have enough information.</p>{fit.missingFactors.length>0&&<p>Still missing: {fit.missingFactors.join(', ')}.</p>}<ul className="mp-factors">{fit.factors.map(f => <li key={f.key}><strong>{f.label}</strong><span>{f.known ? `${Math.round(f.points)} / ${f.weight}` : 'Unknown'}</span><small>{f.known ? f.explanation : 'More information is needed from one or both sides.'}</small></li>)}</ul>{fit.conflicts.map(c => <p className="mp-error" key={c}>{c}</p>)}<small>Scoring version: {fit.engineVersion}</small></Dialog>}</>;
}
export function RoomCard({ row, saved, toggle }: { row: any; saved?: boolean; toggle: () => void }) {
  const url = `/explore?room=${encodeURIComponent(row.id)}`;
  return <article className="card mp-card"><div className="ph"><Link to={url} className="mp-card-image">{row.images?.[0] ? <img src={row.images[0]} alt={row.title} loading="lazy"/> : <span className="mp-photo-empty">Photos not provided</span>}</Link><span className="tag">{row.category === 'pg' ? 'PG / Coliving' : row.roomType || 'Room'}</span>{row.ownerVerified && <span className="vb" role="img" title="Publisher identity reviewed" aria-label="Publisher identity reviewed"><ShieldCheck size={14}/></span>}<div className="nm-card-fit"><FitBadge fit={row.fit} showConflicts={false}/></div></div>
    <div className="bd mp-card-content"><div className="tr"><Link to={url}><h2 className="t">{row.title}</h2></Link><button className={`ib sv mp-save ${saved ? 'is-saved' : ''}`} aria-label={saved ? 'Remove saved room' : 'Save room'} aria-pressed={!!saved} onClick={toggle}><Heart size={19} fill={saved ? 'currentColor' : 'none'}/></button></div>
      <p className="loc"><MapPin size={14}/>{[row.locality, row.city].filter(Boolean).join(', ')}</p><div className="fx"><div><BedDouble size={15}/><span>{row.roomType || 'Room type not provided'}</span></div>{row.furnishing && <div><Sofa size={15}/><span>{row.furnishing}</span></div>}<div className="nm-availability"><CalendarDays size={15}/><span>{row.availability === 'needs_confirmation' ? 'Confirm availability' : row.availableFrom || 'Ask the host'}</span></div></div>
      <div className="ft"><div className="pr"><b>{money(row.rentAmount)}</b><span>/mo</span><small>{row.priceUnit && row.priceUnit !== 'unknown' ? `per ${row.priceUnit}` : 'unit not confirmed'}</small></div><Link className="msgb" to={url}>View room <ArrowRight size={15}/></Link></div>{row.fit?.conflicts?.map((conflict: string) => <p className="nm-fit-conflict" key={conflict}>{conflict}</p>)}
    </div></article>;
}
export function PersonCard({ row, saved, toggle }: { row: any; saved?: boolean; toggle: () => void }) {
  const url = `/explore?tab=roommates&person=${encodeURIComponent(row.uid)}`;
  return <article className="card rm mp-card mp-person"><Link to={url} className="av2 mp-person-avatar" aria-label={`View ${row.name || 'member'} profile`}>{row.avatar ? <img src={row.avatar} alt=""/> : row.name?.slice(0, 1)}{row.isVerified && <span className="vb" role="img" aria-label="Identity reviewed"><ShieldCheck size={14}/></span>}</Link><div className="bd mp-card-content"><div className="tr"><Link to={url}><h2 className="t">{row.name}</h2></Link><button className={`ib sv mp-save ${saved ? 'is-saved' : ''}`} aria-label={saved ? 'Remove saved person' : 'Save person'} aria-pressed={!!saved} onClick={toggle}><Heart size={19} fill={saved ? 'currentColor' : 'none'}/></button></div>
    <div className="rm-badge-row"><span className="rm-intent-badge">{row.residentListingId ? 'Resident offering a room' : 'Looking to team up'}</span></div><p className="loc"><MapPin size={14}/>{row.city} · {row.localities?.join(', ')}</p><p className="nm-person-intro">{row.bio || 'This member has not added an introduction yet.'}</p><div className="tg">{row.profession && <span>{row.profession}</span>}</div><div className="ft"><div className="pr"><b>{money(row.budget)}</b><small>monthly budget</small></div><Link className="msgb" to={url}>View profile <ArrowRight size={15}/></Link></div><FitBadge fit={row.fit}/></div></article>;
}
