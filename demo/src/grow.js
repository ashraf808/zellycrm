// ---------- growth and care. G is the engine from the agent's folder, and this page runs the same code ----------
const LIMITS={hours:['Sales hours',0,80,1,5],expert:['Expert days',0,12,1,1],legal:['Legal days',0,12,1,2],discount:['Discount budget',0,60000,1000,10000]};
const unit=(k,n)=>k==='discount'?money(n):k==='hours'?plural(n,'hour'):plural(n,k+' day');
const PROOF={tested:'Tested',seen:'Seen in past deals',guess:'Not measured yet'},WHO={agent:'The agent does it alone',yes:'You say yes, the agent does it',team:'Your team does it, the agent prepares it'};
const MOVES=[ // id, deal, what, points it adds to the chance, share of the price, what it needs, proof, who, why
['m1','d1','Walk Ingrid Solheim through the payback time before her board meets',10,1,{hours:4},'seen','yes','The board meets on 21 January, and she asked for this number first.'],
['m2','d1','Build a business case with the numbers of Per Åkesson',13,1,{hours:9,expert:1},'guess','team','A stronger case than the payback time alone. It takes more than twice the hours.'],
['m3','d4','Ask Greta Holm to introduce us to Klaus Ebner',10,1,{hours:3},'seen','yes','Nobody here has spoken to him. Greta has done business with him for ten years.'],
['m4','d4','Start a pilot in one hall, with an expert on site',18,1,{hours:14,expert:3},'guess','team','Shows the product, but takes three expert days.'],
['m5','d9','Agree the test with one line this week',12,1,{hours:5,expert:2},'tested','team','Victor Osei asked for it on 4 January.'],
['m6','d9','Let Owen Blythe tell Victor Osei about his site',6,1,{hours:2},'seen','yes','They are in the same user group.'],
['m7','d2','Offer 8% off for two years',17,.92,{hours:3,discount:24800},'seen','yes','Camille Roux asks for 15%. Two years are worth more than the discount costs.'],
['m8','d2','Keep the price and show the savings',5,1,{hours:6},'tested','team','Orsano Packaging asked for a discount in November, got nothing and still signed.'],
['m9','d5','Start the legal check today, together with the contract',10,1,{hours:2,legal:2},'tested','agent','The security questions are answered, so the contract is the only open point.'],
['m10','d12','Start the legal review this week',13,1,{hours:2,legal:4},'tested','agent','It hasn’t started, and reviews of this size took 9 weeks on average.'],
['m11','d3','Solve both open cases, then meet Howard Pike',16,1,{hours:6,expert:2},'seen','team','He uses the product 31% less since the plans went missing.'],
['m12','d3','Only meet Howard Pike',5,1,{hours:3},'seen','team','Faster, but the cases stay open.'],
['m13','d6','Call Owen Blythe about the opening in April',11,1,{hours:2},'tested','team','No contact for 20 days, and his second site opens in April.'],
['m14','d6','Plan the second site with an expert',19,1,{hours:6,expert:2},'guess','team','More certain, but it takes two expert days.'],
['m15','d8','Send the two-year contract',6,1,{hours:1,legal:1},'tested','agent','Greta Holm wants to renew for two years.'],
['m16','d10','Ask Sylvie Marchand what purchasing still needs',5,1,{hours:1},'seen','yes','The contract is with her department since 8 January.']];
const moveBy=Object.fromEntries(MOVES.map(m=>[m[0],m]));
const oppsNow=()=>deals.filter(({id})=>inQuarter(id)&&get(id,'stage')!=='Lost').map(({id})=>({id,name:O[id].name,value:get(id,'amount'),chance:get(id,'chance')}));
const movesNow=()=>MOVES.filter(([,on,,,share])=>isOpen(on)&&inQuarter(on)&&!S.given[on]&&(share===1||get(on,'amount')===O[on].p.amount[0])).map(([id,on,title,up,share,uses,proof])=>({id,on,title,chance:Math.min(.97,get(on,'chance')+up/100),value:get(on,'amount')*share,uses,proof}));
/** Work under way keeps its hours, and counts with the chance that it should reach. */
const underWay=()=>Object.values(S.given).filter(m=>isOpen(moveBy[m][1])&&inQuarter(moveBy[m][1])),busyWith=k=>underWay().reduce((t,m)=>t+(moveBy[m][5][k]??0),0);
const later_=o=>{const m=moveBy[S.given[o.id]];return m&&isOpen(o.id)?{...o,chance:Math.min(.97,o.chance+m[3]/100),value:get(o.id,'amount')===O[o.id].p.amount[0]?o.value*m[4]:o.value}:o};
const planNow=(lim=S.lim)=>{const free=Object.fromEntries(Object.keys(LIMITS).map(k=>[k,Math.max(0,lim[k]-busyWith(k))])),now=oppsNow();return{...G.planFor(S.goal,now.map(later_),movesNow(),free,{more:Object.fromEntries(Object.keys(LIMITS).map(k=>[k,LIMITS[k][4]]))}),free,today:sums().all,todayReach:G.chanceToReach(S.goal,now)}};
/** The limit where one more step brings the most revenue. */
const holds=p=>Object.keys(LIMITS).map(k=>[k,p.worth[k]*LIMITS[k][4]]).sort((a,b)=>b[1]-a[1])[0];
function askForPlan(){const p=planNow(),id='x'+(S.extra.length+1),ch=p.moves.map(({move:m})=>({id:m.on,f:'next',from:get(m.on,'next'),to:m.title}));if(!ch.length)return;
  S.extra.unshift({id,plan:p.moves.map(x=>x.move.id),title:`Carry out the plan: ${plural(ch.length,'move')}`,risk:'Starts work on many deals',who:'you',about:ch.map(c=>c.id),why:`The quarter would end at ${money(p.after)} instead of ${money(p.today)}, with the hours and days that you have.`,ev:[['Chance to reach the goal',`${pct(p.todayReach)} now, ${pct(p.reach.after)} with the plan`],['The most that these limits allow',money(p.ceiling)],['How sure are the effects?',['tested','seen','guess'].map(k=>[k,p.moves.filter(x=>x.move.proof===k).length]).filter(x=>x[1]).map(([k,n])=>`${n} ${PROOF[k].toLowerCase()}`).join(', ')]],changes:ch});
  S.req[id]={state:'waiting'};S.tab='approvals';S.open=id}

// 240 made-up customers, and 900 made-up steps of past deals
const KINDS={paper:['Paper mill',[1,.7,.2,.6,.1]],food:['Food maker',[1,.3,.75,.2,.5]],steel:['Steel works',[1,.6,.6,.1,.15]],energy:['Power firm',[1,.2,.2,.7,.75]]},OFFERS={core:'Planning suite',reports:'Reports',forecast:'Forecast',mobile:'Mobile app',link:'Machine link'},PK=Object.keys(OFFERS);
const BASE=(()=>{const r=G.random('customers'),t=['a support case is three weeks late','an invoice is 40 days late','it uses the product 30% less than in autumn'];return Array.from({length:240},(_,i)=>{const industry=G.pick(r,Object.keys(KINDS)),people=Math.round(Math.exp(5.2+1.1*G.normal(r)))+20,uses={};PK.forEach((p,k)=>{if(r()<KINDS[industry][1][k])uses[p]=Math.round(700*(k+1)*Math.sqrt(people)*(1+.2*G.normal(r)))});const bad=r()<.07;return{id:'b'+i,name:`${KINDS[industry][0]} ${i+1}`,industry,people,uses,...(bad?{trouble:G.pick(r,t)}:{})}})})();
const lazy=f=>{let v;return()=>v??=f()},FINDS=lazy(()=>G.findGrowth(BASE));
/** Hides one purchase in five, lets the finder search, and counts what it finds among its first 60 suggestions. Five rounds, each with other purchases. */
const hunts=n=>Array.from({length:5},(_,i)=>hunt(`hunt ${n} ${i}`)).reduce((t,h)=>({hidden:t.hidden+h.hidden,right:t.right+h.right,luck:t.luck+h.luck}));
function hunt(n){const r=G.random(n),hidden=new Set(),shown=BASE.map(c=>{const uses={...c.uses};for(const p of PK)if(p!=='core'&&p in uses&&r()<.2){delete uses[p];hidden.add(c.id+p)}return{...c,uses}}),open=shown.flatMap(c=>PK.filter(p=>!(p in c.uses)).map(p=>c.id+p)),first=G.findGrowth(shown).sort((a,b)=>b.fits-a.fits).slice(0,60);return{hidden:hidden.size,right:first.filter(f=>hidden.has(f.customer+f.product)).length,luck:Math.round(60*hidden.size/open.length)}}
const WAITS=lazy(()=>{const r=G.random('steps'),names=['Proposal','Legal review','Price approval','Signature'];return G.findBottlenecks(Array.from({length:900},(_,i)=>{const step=G.pick(r,names),region=G.pick(r,['the EU','the US','Asia']),start=Math.floor(r()*400),days=2+r()*6+(step==='Legal review'&&region==='the EU'?14*(.7+.6*r()):0);return{deal:'p'+i,step,start,...(start+days<400?{end:start+days}:{}),value:52000,tags:{region,size:r()<.5?'large':'small'}}}),400)});

// a made-up company of 1,500 accounts, where five ways of selling work differently well. The engine never sees REAL
const WAYS={'business case':['Business case first',{hours:6}],'expert workshop':['Workshop with an expert',{hours:8,expert:1}],sponsor:['Meeting with the sponsor',{hours:4}],legal:['Legal review early',{hours:2,legal:2}],visit:['Visit on site',{hours:10}]},WK=Object.keys(WAYS),REAL={'business case':.03,'expert workshop':.13,sponsor:.08,legal:.06,visit:-.01};
const others=()=>Array.from({length:7},(_,i)=>{const r=G.random(`other ${i} 3`);return Object.fromEntries(WK.map(w=>[w,{adds:REAL[w]+.03*G.normal(r),sd:.02,tried:200}]))});
let LAB;
function labStart(){const r=G.random('lab 3');LAB={m:0,r,dice:G.random('dice 3'),size:Array.from({length:1500},()=>Math.exp(10+.9*G.normal(r))),closed:[],start:S.lab.shared?G.sharedStart(others(),WK):{},added:0,usual:0,touched:0,now:new Map(),left:{hours:0,expert:0,legal:0}};LAB.earlier=LAB.size.map(s=>s*.05*Math.exp(.4*G.normal(r)));LAB.belief=G.learn([],WK,LAB.start)}
const share=n=>({hours:n*1.6,expert:n*.06,legal:n*.12}),after=(d,w)=>Math.min(.95,Math.max(.01,d.chance+(w?REAL[w]:0)));
function asUsual(list,left){const done=new Map();for(const d of [...list].sort((a,b)=>b.value-a.value)){const w=G.wayFor('habit','a'+d.a,WK),u=WAYS[w][1];if(Object.keys(u).every(k=>u[k]<=left[k])){done.set(d.id,w);for(const k in u)left[k]-=u[k]}}return done}
function labMonth(){const {r,size,belief,dice,now,left}=LAB,list=[];size.forEach((s,a)=>{if(r()<.2){const chance=.1+.25*r();list.push({id:LAB.m+'-'+a,a,value:s*Math.exp(.3*G.normal(r)),chance,forecast:Math.min(.9,Math.max(.02,chance+.04+.06*G.normal(r))),luck:r()})}});
  const out=list.filter(d=>G.staysWithout('a'+d.a)),mine=list.filter(d=>!G.staysWithout('a'+d.a)),moves=mine.flatMap(d=>WK.map(w=>({id:d.id+w,on:d.id,title:w,chance:Math.min(.95,Math.max(0,d.forecast+G.draw(belief[w],dice))),uses:WAYS[w][1],proof:'guess'})));
  const done=new Map(G.planFor(0,mine.map(d=>({id:d.id,name:'',value:d.value,chance:d.forecast})),moves,share(mine.length),{quick:true}).moves.map(x=>[x.move.on,x.move.title]));
  for(const [k,v] of Object.entries(share(out.length)))left[k]+=v;const kept=asUsual(out,left),same=asUsual(mine,share(mine.length));
  for(const d of mine){const w=done.get(d.id),won=d.luck<after(d,w);LAB.closed.push({way:w??null,forecast:d.forecast,won});if(won){now.set(d.a,(now.get(d.a)??0)+d.value);if(w)LAB.touched+=d.value}LAB.added+=d.value*(after(d,w)-after(d,same.get(d.id)));LAB.usual+=d.value*after(d,same.get(d.id))}
  for(const d of out)if(d.luck<after(d,kept.get(d.id)))now.set(d.a,(now.get(d.a)??0)+d.value);
  LAB.belief=G.learn(LAB.closed,WK,LAB.start);LAB.m++}
const labTo=m=>{if(!LAB||LAB.m>m)labStart();while(LAB.m<m)labMonth()};
const labProof=()=>{const rows=LAB.size.map((_,a)=>({id:'a'+a,now:LAB.now.get(a)??0,earlier:LAB.earlier[a]*LAB.m}));return G.proveGrowth(rows.filter(x=>!G.staysWithout(x.id)),rows.filter(x=>G.staysWithout(x.id)))};

// the product itself, with faults that you can cause
const GOOD={field:'StageName',blocked:0,cost:'even',search:'fast',version:'good',login:'valid',left:0};
const set=(k,v,name,fits=()=>true)=>{let old;return{name,fits,do:async()=>{old=S.pro[k];S.pro[k]=v},undo:async()=>{S.pro[k]=old}}};
const CARE={ // name: [title, all is well, break it, what is wrong, repairs]
  field:['Fields from Salesforce','Every field fits','Rename a field in Salesforce',()=>S.pro.field==='renamed'?214:0,n=>`${n} deals can’t be read, because a field has a new name`,[set('field','StageName','Find the field by its fixed number, and use the new name')]],
  queue:['Sync queue','Nothing waits','Send a broken record',()=>S.pro.blocked,n=>`One broken record holds up ${n-1} others`,[set('blocked',0,'Set the broken record aside, and send the rest')]],
  version:['Current version','Errors in 0.1% of requests','Ship a bad update',()=>S.pro.version==='bad'?4:0,n=>`Errors in ${n}% of requests since the last update`,[set('version','good','Go back to the version before')]],
  search:['Speed of the search','Answers in 0.2 seconds','Slow the search down',()=>S.pro.search==='fast'?0:S.pro.search==='worse'?41:29,n=>`The search takes ${n/10} seconds`,[set('search','worse','Give it more memory'),set('search','fast','Build the search index again')]],
  cost:['Cost of the AI models','Inside the budget','Let the AI cost jump',()=>S.pro.cost==='high'?38:0,n=>`${n}% above the budget of today`,[set('cost','even','Use the small model for the simple steps')]],
  access:['Who has access','Only people who work here','Let an employee leave',()=>S.pro.left,()=>'Someone who left still has access',[{name:'Close the account, and give the open work to the manager',fits:()=>true,do:async()=>{S.pro.left=0}}]],
  login:['Sign-in to the mailbox','Valid','Let a sign-in expire',()=>S.pro.login==='valid'?0:1,()=>'The mailbox asks for a new sign-in',[]]};
const BREAK={field:()=>S.pro.field='renamed',queue:()=>S.pro.blocked=89,version:()=>S.pro.version='bad',search:()=>S.pro.search='slow',cost:()=>S.pro.cost='high',access:()=>S.pro.left=1,login:()=>S.pro.login='expired'};
const pause=ms=>new Promise(r=>setTimeout(r,matchMedia('(prefers-reduced-motion:reduce)').matches?0:ms));
let busy=null;
async function breakIt(k){if(busy)return;BREAK[k]();busy=k;const steps=S.runs[k]=[];draw();const line=t=>{steps.push(t);draw()};await pause(700);
  const look=async()=>({wrong:CARE[k][3](),found:{}}),repairs=CARE[k][5].map(r=>({...r,do:async l=>{line(`Tries: ${r.name.toLowerCase()}`);await r.do(l);await pause(600)},...(r.undo?{undo:async l=>{await r.undo(l);line('It didn’t help, so it is put back');await pause(600)}}:{})}));
  const out=S.off?null:await G.care({name:k,title:CARE[k][0],look,repairs},{level:S.low.care??4,past:S.care,now:Date.now(),looks:1});busy=null;
  if(!out){line('The agent is switched off, so nobody repairs it');return}
  S.care.push({...out,clock:clock()});line({repaired:'Looks again: all is well',asked:`Asks you first: ${out.why}`,'called a person':k==='login'?'Calls you. Only a person can sign in again':`Calls you: ${out.why}`,'put back':'Calls you, because no repair helped',nothing:'All is well'}[out.did]);
  if(out.did==='repaired')write(`Repair: ${CARE[k][0].toLowerCase()}`,'The agent','Done alone, at level 4','All is well again',`${CARE[k][5].length>1?'Two repairs were tried, and the first one was put back. ':''}Repair: ${out.why}.`,'agent');draw()}
async function agreeTo(k){if(k==='login'){S.pro.login='valid';write('Sign in to the mailbox again','Mara Lindqvist','Done','The sync runs again','A sign-in belongs to a person. The agent never asks for a password.')}else{await CARE[k][5][0]?.do();if(CARE[k][3]())S.pro[k]=GOOD[k];write(`Repair: ${CARE[k][0].toLowerCase()}`,'Mara Lindqvist','Yes','All is well again',`Repair: ${CARE[k][5][0]?.name}.`)}S.runs[k]=['You agreed, and all is well again'];draw()}

// 260 made-up decisions, with one habit in them that nobody ever wrote down
const LEARNED=lazy(()=>{const r=G.random('habit'),at=['public','health','retail','energy'];return G.learnRules(Array.from({length:260},(_,at_)=>{const about={sector:G.pick(r,at),size:G.pick(r,['small','large']),discount:Math.round(r()*30),renewal:r()<.3},rule=about.sector==='public'&&about.discount>=12;return{at:at_,about,proposed:'send the offer',chosen:r()<.05?'call first':rule?'ask legal first':'send the offer'}}))});

// ---------- what the agent says about it ----------
function sayPlan(){const p=planNow(),[k,v]=holds(p);S.tab='goal';if(!p.moves.length)return say(underWay().length?`Every move that fits is already under way. If they work as expected, the quarter ends at ${money(p.after)}.`:'No move fits the limits that you set.');
  say(`I found ${plural(p.moves.length,'move')} that fit your team. The quarter would end at ${money(p.after)}, and the chance to reach ${money(S.goal)} goes from ${pct(p.todayReach)} to ${pct(p.reach.after)}.`,{list:p.moves.slice(0,3).map(({move:m,adds})=>[`[[${m.on}|${O[O[m.on].acc].name}]]: ${m.title}`,'+'+money(adds)]),chips:['What holds us back?',v>0?`What if we had ${LIMITS[k][4]===10000?'$10,000':LIMITS[k][4]} more ${LIMITS[k][0].toLowerCase()}?`:'Where can we grow?']})}
function sayHolds(){const p=planNow(),[k,v]=holds(p),w=WAITS()[0];S.tab='goal';say(v>0?`${LIMITS[k][0]} hold you back the most. ${k==='discount'?'$10,000 more':unit(k,LIMITS[k][4])+' more'} would bring ${money(v)} this quarter.`:'More people or more budget would bring nothing this quarter. Every good move is already in the plan.',{list:[[`Over the year, deals wait longest in the ${w.step.toLowerCase()}, most of all in ${w.hangsOn.value}`,`${money(w.costAYear)}`]],chips:['Where do deals wait?','Where can we grow?']})}
function sayMore(n,k){const before=planNow();S.lim[k]=Math.min(LIMITS[k][2],S.lim[k]+n);const p=planNow(),d=p.after-before.after;S.tab='goal';say(Math.round(d)>0?`With ${k==='discount'?money(n):unit(k,n)} more, the plan brings ${money(d)} more. The chance to reach the goal is then ${pct(p.reach.after)}.`:`That changes nothing. ${LIMITS[k][0]} are not what holds you back.`,{chips:['What holds us back?']})}
function sayGrow(){S.tab='find';const f=FINDS().filter(x=>!x.first);say(`I compared all ${BASE.length} customers with their most similar ones. ${plural(f.length,'offer')} fit. Together they are worth about ${mil(f.reduce((t,x)=>t+x.expected,0))} a year, when each one counts only as much as it fits.`,{list:f.slice(0,3).map(x=>[`${BASE.find(b=>b.id===x.customer).name}: ${OFFERS[x.product].toLowerCase()}`,money(x.worth)]),chips:['Where do deals wait?','How do we reach the goal?']})}
function sayCare(){S.tab='product';const wrong=Object.keys(CARE).filter(k=>CARE[k][3]());say(wrong.length?`${plural(wrong.length,'thing')} ${wrong.length===1?'needs':'need'} you: ${wrong.map(k=>CARE[k][0].toLowerCase()).join(', ')}.`:`Everything runs. ${S.care.filter(c=>c.did==='repaired').length?`I repaired ${plural(S.care.filter(c=>c.did==='repaired').length,'fault')} today.`:'Break something on the right, and watch what I do.'}`)}
function growTalk(t,has){const more=t.match(/ (\d[\d ]*?)(k| 000)? more (sales hours|hours|expert days|expert|legal days|legal|discount budget|discount|budget)/);
  if(more){const k=/hour/.test(more[3])?'hours':/expert/.test(more[3])?'expert':/legal/.test(more[3])?'legal':'discount';sayMore(+more[1].replace(/ /g,'')*(more[2]?1000:1),k);return true}
  if(has(' holds',' hold us',' bottleneck',' holding',' slows')||(has(' wait')&&has(' where'))){if(has(' where')){S.tab='find';const w=WAITS()[0];say(`Deals wait longest in the ${w.step.toLowerCase()}: ${Math.round(w.usual)} days, and ${Math.round(w.hangsOn.usual)} days in ${w.hangsOn.value}. That delays ${money(w.costAYear)} a year.`);return true}sayHolds();return true}
  if(has(' goal',' the plan',' close the gap',' reach the target',' make the number')){sayPlan();return true}
  if(has(' grow',' sell more',' upsell',' cross sell',' hidden')){sayGrow();return true}
  if(has(' learn',' works best',' which way')){S.tab='learn';say('Here is what I believe about each way of selling. Let some months pass, and see how it changes.');return true}
  if(has(' product run',' running',' broken',' everything ok',' healthy',' product well')){sayCare();return true}return false}
