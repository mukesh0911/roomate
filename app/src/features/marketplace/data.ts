import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, doc, documentId, getDocs, limit, onSnapshot, orderBy, query, startAfter, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { subscribeDiscovery } from '@/lib/discoveryGateway';

export type Row = Record<string, any> & { id: string };
export function errorText(error: unknown): string {
  const e = error as { code?: string; message?: string };
  if (e?.code === 'functions/internal') return 'NestMate is temporarily unavailable. Please try again shortly.';
  if (e?.code?.includes('unavailable') || e?.code?.includes('network')) return 'Could not reach NestMate. Check your connection and try again.';
  if (e?.code?.includes('permission-denied')) return 'This action is no longer available for your account. Refresh or contact support.';
  return e?.message || 'Something went wrong. Please try again.';
}
export function useRemote<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const retry = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let live = true; setLoading(true); setData(null); setError('');
    void loader().then(value => { if (live) setData(value); }).catch(e => { if (live) setError(errorText(e)); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [loader, version]);
  return { data, loading, error, retry };
}
export function useLiveRemote<T>(loader: () => Promise<T>, topics:string[] = []) {
  const topicsKey=JSON.stringify(topics);
  const [data, setData] = useState<T | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [version, setVersion] = useState(0);
  useEffect(() => {
    setLoading(true); setData(null); setError('');
    return subscribeDiscovery(loader, value => { setData(value); setLoading(false); setError(''); }, e => { setData(null); setError(errorText(e)); setLoading(false); },JSON.parse(topicsKey));
  }, [loader, version, topicsKey]);
  return { data, loading, error, retry: () => setVersion(v => v + 1) };
}
export function useRecords(name: string, field: string, value: string | undefined, operator: '==' | 'array-contains' = '==') {
  const [records, setRecords] = useState<Row[]>([]), [loading, setLoading] = useState(!!value), [error, setError] = useState(''), [version, setVersion] = useState(0);
  const [older,setOlder]=useState<Row[]>([]),[hasMore,setHasMore]=useState(false),[moreBusy,setMoreBusy]=useState(false);
  const cursor=useRef<string|null>(null),generation=useRef(0),busy=useRef(false),headBoundary=useRef('');
  const makeQuery=(after?:string)=>query(collection(db,name),...(field==='*'?[]:[where(field,operator,value)]),orderBy(documentId()),...(after?[startAfter(after)]:[]),limit(50));
  useEffect(() => {
    generation.current++;cursor.current=null;headBoundary.current='';busy.current=false;setMoreBusy(false);setOlder([]);setHasMore(false);setRecords([]); setError(''); setLoading(!!value);
    if (!value) return;
    return onSnapshot(query(collection(db,name),...(field==='*'?[]:[where(field,operator,value)]),orderBy(documentId()),limit(50)), snapshot => {
      setRecords(snapshot.docs.map(s => ({ ...s.data(), id: s.id }))); setLoading(false); setError('');
      const boundary=snapshot.docs.at(-1)?.id||'';
      if(headBoundary.current!==boundary||!cursor.current){generation.current++;busy.current=false;setMoreBusy(false);setOlder([]);cursor.current=boundary||null;headBoundary.current=boundary;setHasMore(snapshot.size===50);}
    }, e => { if (e.code?.includes('permission-denied') || e.code?.includes('unauthenticated')) {setRecords([]);setOlder([]);setHasMore(false);} setError(errorText(e)); setLoading(false); });
  }, [name, field, value, operator, version]);
  const loadMore=async()=>{if(!value||!cursor.current||busy.current)return;const active=generation.current;busy.current=true;setMoreBusy(true);try{const page=await getDocs(makeQuery(cursor.current));if(active!==generation.current)return;setOlder(previous=>[...previous,...page.docs.map(s=>({...s.data(),id:s.id}))]);cursor.current=page.docs.at(-1)?.id||cursor.current;setHasMore(page.size===50);setError('');}catch(e){if(active===generation.current)setError(errorText(e));}finally{if(active===generation.current){busy.current=false;setMoreBusy(false);}}};
  return { records:[...new Map([...older,...records].map(r=>[r.id,r])).values()], loading, error, hasMore, moreBusy, loadMore, retry: () => setVersion(v => v + 1) };
}
/** Deep links never depend on an entity appearing in a management feed page. */
export function useRecord(name:string,id:string|null|undefined,uid:string|undefined){
 const [record,setRecord]=useState<Row|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{setRecord(null);setError('');setLoading(!!id&&!!uid);if(!id||!uid)return;if(!/^[^/\s]{1,128}$/.test(id)||id==='.'||id==='..'){setLoading(false);setError('This link is invalid. Open the item from your Inbox.');return;}return onSnapshot(doc(db,name,id),s=>{setRecord(s.exists()?{...s.data(),id:s.id}:null);setLoading(false);setError('');},e=>{setRecord(null);setLoading(false);setError(errorText(e));});},[name,id,uid,version]);
 return {record,loading,error,retry:()=>setVersion(v=>v+1)};
}
export const money = (amount: unknown) => typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount) : 'Not provided';
export const time = (value: any) => value?.toDate?.()?.toLocaleString() || '';
