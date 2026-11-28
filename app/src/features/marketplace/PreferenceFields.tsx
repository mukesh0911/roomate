import { useEffect, useState } from 'react';
import { Field } from './UI';
import { preferenceFields, type PreferenceAnswer, type PreferenceDomain } from '@/lib/preferenceSchema';
const labels:Record<string,string>={any:'No preference',veg:'Vegetarian',non_veg:'Non-vegetarian',egg:'Eggetarian',never:'Never',outside:'Outside only',regular:'Regular',none:'No pets',has_pets:'I have pets',accepts:'Accepts pets',not_accepts:'Does not accept pets',allergy:'Pet allergy',early:'Early',late:'Late',flexible:'Flexible',yes:'Yes',no:'No'};
function LocationChoices({value,write,label}:{value:unknown;write:(v:unknown)=>void;label:string}) {
 const [text,setText]=useState(Array.isArray(value)?value.join(', '):'');
 const serialized=JSON.stringify(Array.isArray(value)?value:[]);
 useEffect(()=>{setText(current=>JSON.stringify(current.split(',').map(x=>x.trim()).filter(Boolean))===serialized?current:JSON.parse(serialized).join(', '));},[serialized]);
 return <input aria-label={label} value={text} placeholder="Separate choices with commas" onChange={e=>{setText(e.target.value);write(e.target.value.split(',').map(x=>x.trim()).filter(Boolean));}}/>;
}
export default function PreferenceFields({answers,set,domain,intents}:{answers:Record<string,PreferenceAnswer>;set:(key:string,value:PreferenceAnswer)=>void;domain:PreferenceDomain;intents:string[]}) {
 return <div className="mp-form-grid">{preferenceFields.filter(f=>f.domain===domain).map(f=>{
  const a=answers[f.key]||{state:'unanswered'},value=a.state==='answered'?a.value:undefined,write=(v:unknown)=>set(f.key,v===''||Array.isArray(v)&&!v.length?{state:'unanswered'}:{state:'answered',value:v});
  return <div key={f.key}><Field label={f.label}>
   {f.type==='choice'?<select value={typeof value==='string'?value:''} onChange={e=>write(e.target.value)}><option value="">Not answered</option>{f.any&&<option value="any">No preference</option>}{f.options?.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}</select>
    :f.type==='choices'?<select multiple value={value==='any'?['any']:Array.isArray(value)?value:[]} onChange={e=>{const selected=Array.from(e.target.selectedOptions).map(o=>o.value);write(selected.includes('any')?'any':selected);}}>{f.any&&<option value="any">No preference</option>}{f.options?.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}</select>
    :f.type==='locations'?<LocationChoices label={f.label} value={value} write={write}/>
    :<input type={f.type==='date'?'date':'number'} min={f.type==='months'?1:0} max={f.type==='months'?60:100000000} value={typeof value==='number'||typeof value==='string'?value:''} onChange={e=>write(e.target.value===''?'':f.type==='date'?e.target.value:Number(e.target.value))}/>}
   </Field><div className="nm-answer-actions"><span className="mp-muted">{a.state==='skipped'?'Skipped':a.state==='not_applicable'?'Not applicable':a.state==='answered'?'Answered':'Not answered'}</span><button type="button" onClick={()=>set(f.key,{state:'skipped',skippedAt:Date.now()})}>Skip</button>{f.any&&f.type!=='choice'&&<button type="button" onClick={()=>set(f.key,{state:'answered',value:'any'})}>No preference</button>}<button type="button" onClick={()=>set(f.key,{state:'unanswered'})}>Clear answer</button>{domain==='search'&&!intents.some(i=>['find_room','team_up'].includes(i))&&<button type="button" onClick={()=>set(f.key,{state:'not_applicable'})}>Not applicable</button>}</div></div>;
 })}</div>;
}
