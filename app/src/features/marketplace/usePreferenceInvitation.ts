import {useEffect,useRef,useState} from 'react';
import {doc,onSnapshot,setDoc,serverTimestamp} from 'firebase/firestore';
import {db} from '@/lib/firebase';
import {preferenceAnswers} from '@/lib/preferenceSchema';
import {preferencePrompt} from '@/lib/preferencePrompts';
export function usePreferenceInvitation(uid:string|undefined,profile:any,modalOpen:boolean) {
 const [history,setHistory]=useState<any>(null),[ready,setReady]=useState(false),[hidden,setHidden]=useState(false),[error,setError]=useState('');
 const shown=useRef('');
 useEffect(()=>{setReady(false);setHistory(null);setHidden(false);setError('');shown.current='';if(!uid)return;return onSnapshot(doc(db,'users',uid,'preferencePromptState','browse'),s=>{setHistory(s.data());setReady(true);},()=>{setHistory(null);setReady(false);});},[uid]);
 const key='nm_preference_invitation_v2_'+uid;let sessionUsed=false;try{sessionUsed=sessionStorage.getItem(key)==='1';}catch{/* session persistence may be unavailable */}
 const decision=preferencePrompt({answers:preferenceAnswers(profile),intents:profile?.housingPreferences?.activeIntents||[],history:{dismissedAt:history?.dismissedAt?.toMillis?.()},now:Date.now(),sessionUsed:sessionUsed&&!shown.current,modalOpen,profileReady:!!uid&&profile?.uid===uid&&ready});
 const question=uid&&ready&&!hidden?decision.question:null;
 useEffect(()=>{if(question){shown.current=question.key;try{sessionStorage.setItem(key,'1');}catch{/* current mounted invitation remains visible */}}},[question,key]);
 const dismiss=async()=>{setHidden(true);try{if(uid)await setDoc(doc(db,'users',uid,'preferencePromptState','browse'),{schemaVersion:2,dismissedAt:serverTimestamp()});setError('');}catch{setError('Dismissal could not sync to your account. You can keep browsing; try again to save it.');}};
 return {question,error,dismiss};
}
