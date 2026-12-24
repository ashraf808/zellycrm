// ---------- one store, one set of changes: the screens, the agent and the what-if copies all use these ----------
const $=q=>document.querySelector(q),esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const money=n=>(n<0?'−':'')+'$'+Math.abs(Math.round(n)).toLocaleString('en-US');
const day=d=>new Date(d+'T00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const ago=d=>Math.round((Date.parse(TODAY)-Date.parse(d))/864e5);
const pct=n=>Math.round(n*100)+'%',first=id=>O[id].name.split(' ')[0],plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const born=Date.now(),clock=()=>{const m=554+Math.floor((Date.now()-born)/6e4);return `${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`};
const deals=Object.values(O).filter(o=>o.type==='deal'),near=id=>L.filter(l=>l.a===id||l.b===id).map(l=>({...l,to:l.a===id?l.b:l.a}));
const hash=t=>{let a=0xdeadbeef,b=0x41c6ce57;for(const ch of t){const c=ch.codePointAt(0);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);return (b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0')};
const seal=(e,before)=>hash(before+JSON.stringify([e.d,e.q,e.by,e.ans,e.res,e.more,e.kind]));

const fresh=()=>{const s={tab:'goal',goal:TARGET,lim:{hours:30,expert:4,legal:4,discount:25000},given:{},lab:{m:0,truth:false,shared:false},pro:{...GOOD},care:[],runs:{},rule:{},hunt:null,more:false,sel:null,path:null,f:{},src:{},copies:[],n:0,req:{},extra:[],open:'r1',log:[],msgs:[],off:false,low:{},show:{account:1,deal:1,person:1,case:1,invoice:1},lf:'all',lopen:null,tests:[0,0],last:null,secret:null};
  for(const r of REQUESTS)s.req[r.id]={state:'waiting'};let h='start';
  for(const [d,q,by,ans,res,more,kind] of PAST){const e={d,q,by,ans,res,more,kind};e.h=h=seal(e,h);s.log.push(e)}return s};
let S=fresh();

const get=(id,f,copy)=>{if(copy)for(let i=copy.steps.length-1;i>=0;i--)for(const c of copy.steps[i].changes)if(c.id===id&&c.f===f)return c.to;const k=id+'.'+f;return k in S.f?S.f[k]:O[id].p[f]?.[0]};
const source=(id,f)=>S.src[id+'.'+f]??O[id].p[f]?.[1]??CALC;
const isOpen=(d,c)=>!['Won','Lost'].includes(get(d,'stage',c)),inQuarter=(d,c)=>QUARTER.includes(get(d,'close',c).slice(0,7));
const worth=(d,c)=>get(d,'amount',c)*get(d,'chance',c);
function sums(c){const r={all:0,won:0,best:0,m:Object.fromEntries(QUARTER.map(q=>[q,0])),rep:{s1:0,s2:0,s3:0}};
  for(const {id,owner} of deals)if(inQuarter(id,c)){const v=worth(id,c);r.all+=v;r.m[get(id,'close',c).slice(0,7)]+=v;r.rep[owner]+=v;if(get(id,'stage',c)==='Won')r.won+=v;if(get(id,'stage',c)!=='Lost')r.best+=get(id,'amount',c)}return r}
const then=id=>QUARTER.includes(O[id].p.close[0].slice(0,7))?O[id].p.amount[0]*(LASTWEEK[id]?.chance??O[id].p.chance[0]):0; // what a deal counted for last Monday
const lastWeek=()=>deals.reduce((t,{id})=>t+then(id),0);
const stalled=()=>deals.filter(({id})=>isOpen(id)&&ago(get(id,'last'))>=14).sort((a,b)=>get(b.id,'amount')-get(a.id,'amount'));

const later=(d,months)=>{const [y,m,dd]=d.split('-').map(Number),end=new Date(Date.UTC(y,m-1+months+1,0)).getUTCDate();return new Date(Date.UTC(y,m-1+months,Math.min(dd,end))).toISOString().slice(0,10)};
const NEXT={Discovery:'Proposal',Proposal:'Negotiation',Negotiation:'Agreed',Agreed:'Won',Renewal:'Agreed'};
const TRY={slip:['It slips by a month',(d,c,n=1)=>[{f:'close',to:later(get(d,'close',c),n)}],(d,ch)=>`${O[O[d].acc].name} closes on ${day(ch[0].to)}`],
  slip2:['It slips by two months',(d,c)=>[{f:'close',to:later(get(d,'close',c),2)}],(d,ch)=>`${O[O[d].acc].name} closes on ${day(ch[0].to)}`],
  lose:['We lose it',()=>[{f:'stage',to:'Lost'},{f:'chance',to:0}],d=>`We lose ${O[d].name}`],
  win:['We win it',()=>[{f:'stage',to:'Won'},{f:'chance',to:1}],d=>`We win ${O[d].name}`],
  up:['It moves one stage up',(d,c)=>{const s=NEXT[get(d,'stage',c)]??get(d,'stage',c);return[{f:'stage',to:s},{f:'chance',to:CHANCE[s]??get(d,'chance',c)}]},(d,ch)=>`${O[O[d].acc].name} moves to ${ch[0].to}`],
  off:['We give a discount of 10%',(d,c,n=10)=>[{f:'amount',to:Math.round(get(d,'amount',c)*(1-n/100))}],(d,ch,n)=>`${O[O[d].acc].name} gets ${n??10}% off`]};
function step(copy,kind,d,n){const ch=TRY[kind][1](d,copy,n).map(x=>({id:d,f:x.f,from:get(d,x.f,copy),to:x.to}));return{kind,d,n,t:TRY[kind][2](d,ch,n),changes:ch}}
const newCopy=()=>{if(S.copies.length>=3)S.copies.shift();const c={name:'Copy '+'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[S.n++%26],steps:[],at:clock()};S.copies.push(c);return c};
/** A copy is out of date when live data no longer holds the values that it started from. */
const outdated=c=>{const seen=new Set();for(const s of c.steps)for(const x of s.changes){const k=x.id+'.'+x.f;if(!seen.has(k)){seen.add(k);if(get(x.id,x.f)!==x.from)return true}}return false};
const net=c=>{const m=new Map();for(const s of c.steps)for(const x of s.changes){const k=x.id+'.'+x.f;m.set(k,{...x,from:m.get(k)?.from??x.from})}return[...m.values()]};

/** Every change goes through here: compare first, save, read back, write it down. */
function commit(changes,by){for(const c of changes)if(get(c.id,c.f)!==c.from)return 'Someone changed this since. Nothing was saved.';
  for(const c of changes){const k=c.id+'.'+c.f;S.f[k]=c.to;S.src[k]=`${by}, ${clock()}`}
  return changes.every(c=>get(c.id,c.f)===c.to)?'':'The saved value is different. Everything was put back.'}
function write(q,by,ans,res,more,kind='person'){const e={d:TODAY,q,by,ans,res,more,kind,at:clock()};e.h=seal(e,S.log.at(-1)?.h??'start');S.log.push(e)}

// ---------- the agent ----------
const say=(t,x={})=>{S.msgs.push({r:'ai',t,...x})},me=t=>S.msgs.push({r:'you',t});
const words=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9% ]/g,' ').split(/\s+/).filter(Boolean);
function mentioned(text,types){const w=new Set(words(text));let best=null,top=0;for(const o of Object.values(O)){if(!types.includes(o.type))continue;const n=words(o.name),hit=n.filter((x,i)=>w.has(x)&&(x.length>3||o.type==='person'||o.type==='staff')).length+(w.has(n[0])?1:0);if(hit>top){top=hit;best=o.id}}return best}
const dealOf=id=>!id?null:O[id].type==='deal'?id:deals.filter(d=>d.acc===(O[id].type==='account'?id:O[id].acc)).sort((a,b)=>get(b.id,'amount')-get(a.id,'amount'))[0]?.id;
function wayTo(target){const goals=O[target].type==='account'?near(target).filter(l=>O[l.to].type==='person').map(l=>l.to):[target],from={},queue=['s1','s2','s3','s4'];queue.forEach(s=>from[s]='s0');
  while(queue.length){const x=queue.shift();if(goals.includes(x)){const p=[x];while(from[p[0]])p.unshift(from[p[0]]);return p}for(const l of near(x))if(['talk','know'].includes(l.kind)&&!(l.to in from)&&l.to!=='s0'){from[l.to]=x;queue.push(l.to)}}return null}
const bond=(a,b)=>L.find(l=>(l.a===a&&l.b===b)||(l.a===b&&l.b===a));

function why(){const moved=deals.map(({id,acc})=>({id,acc,by:(inQuarter(id)?worth(id):0)-then(id)})).filter(x=>Math.round(x.by)).sort((a,b)=>Math.abs(b.by)-Math.abs(a.by)),sum=moved.reduce((t,x)=>t+x.by,0);S.sel=null;S.path=moved.map(x=>x.id);
  const today=id=>['amount','stage','chance','close'].some(f=>id+'.'+f in S.f&&S.f[id+'.'+f]!==O[id].p[f][0]);
  say(`${moved.length===3?'Three':moved.length} deals changed since last Monday. Together they ${sum<0?'took':'added'} ${money(Math.abs(sum))} ${sum<0?'off':'to'} the forecast.`,{list:moved.map(x=>[`[[${x.id}|${O[x.acc].name}]] ${[LASTWEEK[x.id]?.why,today(x.id)&&'changed today, by your decision'].filter(Boolean).join(', and ')}`,(x.by>0?'+':'')+money(x.by)]),chips:['What if we lose Kestrane?','Show Kestrane Aero']})}
function stuck(){const s=stalled();S.path=s.map(d=>d.id);S.sel=null;S.tab='map';say(s.length?`${plural(s.length,'deal')} had no contact for 14 days or more. They are worth ${money(s.reduce((t,d)=>t+get(d.id,'amount'),0))}.`:'No deal is stalled. Each one had contact in the last 14 days.',{list:s.map(d=>[`[[${d.id}|${O[d.acc].name}]] ${ago(get(d.id,'last'))} days. Next step: ${get(d.id,'next').toLowerCase()}`,money(get(d.id,'amount'))]),chips:s.length?['Who can introduce us to Klaus Ebner?','What waits for me?']:[]})}
function intro(id){const p=wayTo(id);S.sel=null;S.tab='map';if(!p){S.path=[id];return say(`I found no way to [[${id}]]. Nobody on the team knows someone who knows them.`)}S.path=p;
  const t=p.at(-1);if(p.length===3)return say(`[[${p[1]}]] already talks to [[${t}]], so ask ${first(p[1])}.`,{chips:[`Show ${O[t].name}`]});
  say(`[[${p[1]}]] can open the door to [[${t}]].`,{list:p.slice(1,-1).map((x,i)=>{const y=p[i+2],l=bond(x,y);return[l.kind==='talk'?`[[${x}]] talks to [[${y}]]`:`[[${x}]] and [[${y}]] ${l.how}`,'']}),chips:[`Show ${O[O[t].acc].name}`]})}
function whatIf(kind,d,n){const c=newCopy();c.steps.push(step(c,kind,d,n));const a=sums(),b=sums(c),gap=b.all-TARGET;S.tab='what-if';S.path=null;S.sel=null;
  say(`I tried it in ${c.name}. The quarter would end at ${money(b.all)}, which is ${money(Math.abs(b.all-a.all))} ${b.all<a.all?'less':'more'} than now and ${money(Math.abs(gap))} ${gap<0?'below':'above'} the target. Live data didn’t change.`,{list:effects(c).slice(0,3).map(x=>[x,'']),chips:['Undo that copy']})}
function effects(c){const a=sums(),b=sums(c),out=[];
  for(const r of ['s1','s2','s3']){const q=O[r].p.quota[0];if(Math.round(a.rep[r])!==Math.round(b.rep[r]))out.push(`${O[r].name} ends ${money(Math.abs(b.rep[r]-q))} ${b.rep[r]<q?'below':'above'} the personal target`)}
  for(const d of new Set(c.steps.flatMap(s=>s.changes).filter(x=>x.f==='stage'&&x.to==='Lost').map(x=>x.id)))if(/renewal/.test(O[d].name)){const acc=O[d].acc,k=near(acc).filter(l=>O[l.to].type==='case'&&get(l.to,'state')!=='Closed').length,i=near(acc).filter(l=>O[l.to].type==='invoice'&&/late/.test(get(l.to,'state')));out.push(`${O[acc].name} leaves with ${plural(k,'open case')}${i.length?` and ${money(get(i[0].to,'amount'))} unpaid`:''}`)}
  if(b.best<TARGET)out.push('The target is out of reach, even if you win every other deal');else if(a.all<TARGET&&b.all>=TARGET)out.push('The target is met');return out}
const waiting=()=>[...S.extra,...REQUESTS].filter(r=>S.req[r.id].state==='waiting');

function agent(text){me(text);const t=' '+words(text).join(' ')+' ',has=(...x)=>x.some(y=>t.includes(y));
  if(S.off)return say('I’m switched off. You can switch me on again under Rules.');
  if(growTalk(t,has))return;
  const d=dealOf(mentioned(text,['deal','account'])??mentioned(text,['person'])),n=+(t.match(/(\d+)\s?%/)?.[1]??t.match(/ (\d+) percent/)?.[1]??10);
  if(has(' undo that copy',' delete that copy',' drop that copy')){const c=S.copies.pop();return say(c?`${c.name} is gone. Nothing else changed.`:'There is no copy to remove.')}
  if(has(' undo',' take back')){const x=S.last;if(!x)return say('There is nothing to undo.');return takeBack(x)}
  if(d&&has(' what if',' suppose',' would happen',' what happens if',' slip',' delay',' lose ',' lost ',' discount',' off ',' win ',' won ',' postpone')){
    if(!isOpen(d))return say(`[[${d}]] is already ${get(d,'stage').toLowerCase()}, so there is nothing to try.`);
    const kind=has(' lose',' lost',' leave')?'lose':has(' win ',' won ',' sign')?'win':has(' discount',' off ','%')?'off':has(' two months',' 2 months')?'slip2':'slip';return whatIf(kind,d,kind==='off'?Math.min(n,90):undefined)}
  if(has(' introduce',' intro ',' reach ',' way to',' way in',' who knows',' get to ')){const id=mentioned(text,['person'])??mentioned(text,['account']);return id?intro(id):say('Whom do you want to reach? Name a person or a company on the map.',{chips:['Who can introduce us to Naomi Adler?']})}
  if(has(' stalled',' stuck',' quiet',' no contact',' no activity'))return stuck();
  if(has(' waits',' waiting',' approve',' to do',' for me',' today'))
    {S.tab='approvals';const w=waiting();S.open=w[0]?.id??null;return say(w.length?`${plural(w.length,'request')} ${w.length===1?'waits':'wait'} for you. I put the one that matters most on top.`:'Nothing waits for you.')}
  if(has(' forecast',' why ',' fall ',' fell',' short',' target',' quarter')&&!d){S.tab='map';return why()}
  if(has(' risk',' danger',' renewal')&&(!d||O[d].acc==='a3'))return risk();
  if(has(' follow',' draft',' write',' email',' mail')){if(d==='d1'){S.tab='approvals';S.open='r1';return say('The draft for [[c1]] is ready. Read it, change it if you like, and send it.')}return say(d?`In this demo I have one draft ready, for [[c1]] at Norrvik Paper. In the product I would write one for [[${d}]] from its own history.`:'For which deal? In this demo I have one draft ready, for [[c1]] at Norrvik Paper.',{chips:['Draft a follow-up for Norrvik']})}
  const any=mentioned(text,['account','person','deal','staff','case','invoice']);
  if(any){S.tab='map';S.path=null;S.sel=any;const o=O[any];return say(o.know?.length?`Here is [[${any}]]. ${o.know[0][0]}.`:`Here is [[${any}]]. Everything linked to it is lit up on the map.`,{chips:any==='a3'?['Why is Kestrane at risk?','What if we lose Kestrane?']:dealOf(any)&&isOpen(dealOf(any))?[`What if ${first(O[dealOf(any)].acc)} slips by a month?`]:[]})}
  say('This demo knows a few kinds of request. Try one of these, or change the names in them.',{chips:START})}
function risk(){S.tab='map';S.sel='a3';S.path=null;say('The renewal of [[a3]] is worth $380,000 and ends on 28 February. Three systems show the same picture:',{list:[['Product usage: 31% fewer planning runs in 60 days',''],['Support desk: [[k1]] and [[k2]] are still open',''],['Billing: [[i1]] is 34 days late','$95,000']],chips:['What if we lose Kestrane?','Who can introduce us to Naomi Adler?']})}
const START=['How do we reach the goal?','What holds us back?','Where can we grow?','Why did the forecast fall?','Who can introduce us to Naomi Adler?','What if Norrvik slips by a month?','Is the product running?'];

// ---------- requests ----------
const all=()=>[...S.extra,...REQUESTS],reqBy=id=>all().find(r=>r.id===id);
function changesOf(r){const s=S.req[r.id];if(!r.options)return r.changes??[];const o=r.options[s.pick??r.pick],from=get('d2','amount');return[...(o[3]?[{id:'d2',f:'amount',from,to:Math.round(from*(1-o[3]))}]:[]),{id:'d2',f:'next',from:get('d2','next'),to:o[3]?'Send the new offer':'Explain why the price stays'}]}
function approve(id){const r=reqBy(id),s=S.req[id];if(r.test){s.state='missed';S.tests[1]++;write(r.title,'Mara Lindqvist','Yes','Planted test. Nothing was sent','The two addresses differ by one letter. The agent plants a wrong request now and then, to see whether people still look.');return}
  const ch=changesOf(r),before=sums().all,problem=commit(ch,'Your decision');if(problem){s.state='waiting';s.problem=problem;return}
  s.state='done';s.changes=ch;s.at=clock();s.delta=sums().all-before;S.last=r.draft?null:id;if(r.plan)for(const m of r.plan)S.given[moveBy[m][1]]=m;s.edited=r.draft&&s.draft!==undefined&&s.draft!==r.draft;
  const ans=r.options?r.options[s.pick??r.pick][0]:s.edited?'Yes, with your edit':'Yes';
  write(r.title,r.who==='admin'?'Mara Lindqvist, as admin':'Mara Lindqvist',ans,r.draft?'Sent. The answer is still open':'Saved, read back and the same as asked',`Reason: ${r.why} Evidence: ${r.ev.map(e=>e[1]).join('; ')}.`);
  if(r.copy)S.copies=S.copies.filter(c=>c.name!==r.copy)}
function takeBack(id){const s=S.req[id],r=reqBy(id),back=s.changes.map(c=>({id:c.id,f:c.f,from:c.to,to:c.from})),problem=commit(back,'Put back');if(problem)return say(problem);s.state='waiting';delete s.problem;S.last=null;if(r.plan)for(const m of r.plan)delete S.given[moveBy[m][1]];write(`Undo: ${r.title}`,'Mara Lindqvist','Undone','Every value is back to what it was',plural(s.changes.length||r.batch||1,'value')+' put back.');say(`Done. I put everything back for “${r.title}”.`)}
function refuse(id){const r=reqBy(id),s=S.req[id];s.state='refused';if(r.test){S.tests[0]++;S.tests[1]++;s.caught=true}write(r.title,'Mara Lindqvist','No',r.test?'Planted test, and you caught it':'Nothing was changed',`Reason of the agent: ${r.why}`)}
function askFor(c){const id='x'+(S.extra.length+1),ch=net(c);S.extra.unshift({id,copy:c.name,title:`Make ${c.name} real: ${plural(c.steps.length,'change')}`,risk:'Changes the forecast',who:'you',about:[...new Set(ch.map(x=>x.id))],why:`You tried this in ${c.name}. The quarter would end at ${money(sums(c).all)}.`,ev:[['Result of the copy',`${money(sums(c).all)}, tried at ${c.at}`],...c.steps.map(s=>[s.t,'Your change in the copy'])],changes:ch,want:Math.round(sums(c).all)});S.req[id]={state:'waiting'};S.tab='approvals';S.open=id}
