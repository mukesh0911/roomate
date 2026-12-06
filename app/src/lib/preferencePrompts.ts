import { preferenceFields, type PreferenceAnswer } from './preferenceSchema';
export const DISMISS_MS=7*86400000, SKIP_MS=30*86400000;
export function preferencePrompt(input:{answers:Record<string,PreferenceAnswer>;intents:string[];history?:{dismissedAt?:number};now:number;sessionUsed?:boolean;modalOpen?:boolean;profileReady?:boolean}) {
  if(input.profileReady===false)return {question:null,suppressionReason:'profile_loading'};
  if(input.sessionUsed||input.modalOpen)return {question:null,suppressionReason:input.modalOpen?'modal_open':'session_used'};
  if(input.history?.dismissedAt && input.now<input.history.dismissedAt+DISMISS_MS)return {question:null,suppressionReason:'dismissed',nextEligibleAt:input.history.dismissedAt+DISMISS_MS};
  const question=preferenceFields.find(f=>{if(f.domain==='search'&&!input.intents.some(i=>['find_room','team_up'].includes(i)))return false;const a=input.answers[f.key];return !a||a.state==='unanswered'||a.state==='skipped'&&input.now>=(a.skippedAt||input.now)+SKIP_MS;});
  return {question:question||null,suppressionReason:question?null:'complete',mandatory:false,canSkip:true,reason:question?'Add '+question.label.toLowerCase()+' to improve the information used for your fit.':''};
}
