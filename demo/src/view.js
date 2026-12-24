// ---------- drawing ----------
const TABS=[['goal','Goal'],['find','Find'],['learn','Learn'],['what-if','What-if'],['approvals','Approvals'],['decisions','Decisions'],['map','Map'],['product','Product']];
const go=(id,t)=>`<button class="t" data-go="${id}">${esc(t??O[id].name)}</button>`;
const rich=t=>esc(t).replace(/\[\[(\w+)(?:\|([^\]]+))?\]\]/g,(_,id,l)=>O[id]?`<button class="t" data-go="${id}">${l??esc(O[id].name)}</button>`:'');
const chips=c=>c?.length?`<div class="chips">${c.map(x=>`<button class="b" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div>`:'';
const bubble=m=>`<p>${rich(m.t)}</p>${m.list?.length?`<ul class="f">${m.list.map(([a,b])=>`<li><span>${rich(a)}</span><span>${esc(b)}</span></li>`).join('')}</ul>`:''}${chips(m.chips)}`;
const show=(f,v)=>f==='amount'||f==='quota'?money(v):f==='chance'?pct(v):f==='close'?day(v):f==='last'?`${day(v)}, ${ago(v)===0?'today':plural(ago(v),'day')+(ago(v)?' ago':'')}`:f==='use'?`${v>0?'+':''}${v}% in 60 days`.replace('-','−'):String(v);
const NAME={amount:'Amount',stage:'Stage',chance:'Chance',close:'Closes',last:'Last contact',next:'Next step',role:'Role',quota:'Target',country:'Country',status:'Status',use:'Use',state:'State',priority:'Priority'};

function drawTabs(){const n=waiting().length;$('#tabs').innerHTML=TABS.map(([id,t])=>`<a href="#${id}"${S.tab===id?' aria-current="page"':''}>${t}${id==='approvals'&&n?`<i>${n}</i>`:''}</a>`).join('');for(const [id] of TABS)$('#v-'+id).hidden=S.tab!==id;document.body.dataset.v=S.tab;$('#head').hidden=!['goal','map','approvals'].includes(S.tab)}
function drawHead(){const s=sums(),gap=s.all-TARGET,w=s.all-lastWeek(),max=Math.max(TARGET,s.all);
  $('#head').innerHTML=`<div><h1>${gap<0?`This quarter will end ${money(-gap)} short`:`This quarter will beat its target by ${money(gap)}`}</h1><p class="m">${w===0?'The same as last Monday.':`${money(Math.abs(w))} ${w<0?'less':'more'} than last Monday.`} <button class="t" data-say="Why did the forecast fall?">See why</button></p></div>
  <div><div class="meter" role="img" aria-label="${money(s.won)} won, ${money(s.all)} expected, ${money(TARGET)} target"><i class="w1" style="width:${s.won/max*100}%"></i><i class="w2" style="width:${(s.all-s.won)/max*100}%"></i></div><div class="scale"><span>${money(s.won)} won</span><span>${money(s.all)} expected</span><span>${money(TARGET)} target</span></div></div>`}

// the map: accounts on an ellipse, the team in the middle, everything else next to its account
const ORDER=['a1','a4','a9','a13','a2','a5','a7','a11','a12','a3','a6','a8','a10','a14'];
let V={k:1,x:0,y:0},P={},hover=null,box=[0,0];
function place(W,H){const N=W<620,low=innerWidth<1040,cx=W/2,cy=H/2+(low?16:-6),a=N?W/2-66:W/2-Math.min(156,W*.2),b=low?H/2-74:H/2-86,M=720,pts=[],len=[0];P={};
  for(let i=0;i<=M;i++){const t=-Math.PI/2+i/M*2*Math.PI;pts.push([Math.cos(t)*a,Math.sin(t)*b]);if(i)len.push(len[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]))}
  const room=ORDER.map(id=>.7+near(id).length*.1),full=room.reduce((s,r)=>s+r,0);let used=0; // accounts with more around them get more room
  ORDER.forEach((id,i)=>{const at=(used+room[i]/2)/full*len[M],[x,y]=pts[len.findIndex(l=>l>=at)];used+=room[i];P[id]={x:cx+x,y:cy+y,ox:x/a,oy:y/b};
    const sat=near(id).filter(l=>l.kind==='own').map(l=>l.to),n=sat.length,turn=Math.atan2(-y,-x),gap=Math.min(.85,3.7/n),r=(N?25:38)+(n>5?(N?7:10):0);sat.forEach((s,k)=>{const t=turn+(k-(n-1)/2)*gap;P[s]={x:cx+x+Math.cos(t)*r,y:cy+y+Math.sin(t)*r}})});
  P.s0={x:cx,y:cy};const R=N?46:84;[['s1',-34],['s2',72],['s3',168],['s4',236]].forEach(([s,g])=>P[s]={x:cx+Math.cos(g/57.3)*R*(N?1:1.25),y:cy+Math.sin(g/57.3)*R})}
function shape(o){const {x,y}=P[o.id],hot=RISK.has(o.id)&&!(o.type==='deal'&&!isOpen(o.id)),c=hot?'var(--hot)':'var(--ink)';
  if(o.type==='account'){const cust=/^Customer/.test(get(o.id,'status'));return `<rect x="${x-8}" y="${y-8}" width="16" height="16" rx="2.5" fill="${cust?c:'var(--g)'}" stroke="${c}" stroke-width="2"/>`}
  if(o.type==='deal'){const r=4.5+Math.sqrt(get(o.id,'amount'))/75,q=get(o.id,'chance'),lost=get(o.id,'stage')==='Lost';return `<path d="M${x} ${y-r}L${x+r} ${y}L${x} ${y+r}L${x-r} ${y}Z" fill="${lost?'var(--g)':c}" fill-opacity="${lost?1:.18+.82*q}" stroke="${c}" stroke-width="1.4"${lost?' stroke-dasharray="2 2"':''}/>`}
  if(o.type==='person')return `<circle cx="${x}" cy="${y}" r="4.6" fill="var(--g)" stroke="var(--mut)" stroke-width="1.6"/>`;
  if(o.type==='staff')return `<circle cx="${x}" cy="${y}" r="${o.id==='s0'?9:7.5}" fill="var(--ink)"/>`;
  if(o.type==='case'){const open=get(o.id,'state')!=='Closed';return `<path d="M${x} ${y-6}L${x+6} ${y+4.5}L${x-6} ${y+4.5}Z" fill="${open?c:'none'}" stroke="${open?c:'var(--mut)'}" stroke-width="1.4"/>`}
  const late=/late/.test(get(o.id,'state'));return `<rect x="${x-4}" y="${y-5.5}" width="8" height="11" fill="${late?c:'var(--g)'}" stroke="${late?c:'var(--mut)'}" stroke-width="1.4"/>`}
function drawMap(){const el=$('#net'),W=el.clientWidth,H=el.clientHeight;if(!W||!H)return;if(box[0]!==W||box[1]!==H){box=[W,H];place(W,H)}const N=W<620;
  const vis=o=>o.type==='staff'||S.show[o.type],path=S.path?.filter(id=>P[id]&&vis(O[id])),chain=path&&path[0]==='s0';
  let on=null;if(path?.length)on=new Set([...path,...(chain?[]:path.map(id=>O[id].acc).filter(Boolean))]);else if(S.sel&&P[S.sel])on=new Set([S.sel,...near(S.sel).map(l=>l.to)]);
  const lit=l=>chain?path.some((x,i)=>i&&((path[i-1]===l.a&&x===l.b)||(path[i-1]===l.b&&x===l.a))):on&&!path&&(l.a===S.sel||l.b===S.sel);
  const lines=L.filter(l=>vis(O[l.a])&&vis(O[l.b])).map(l=>{const p=P[l.a],q=P[l.b],c=lit(l)?' on':on?' off':'';if(l.kind!=='know')return `<line class="${c}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"${l.kind==='owner'?' stroke-opacity=".55"':''}/>`;const mx=(p.x+q.x)/2,my=(p.y+q.y)/2;return `<path class="k${c}" stroke-dasharray="3 4" d="M${p.x} ${p.y}Q${mx+(W/2-mx)*.55} ${my+(H/2-my)*.55} ${q.x} ${q.y}"/>`});
  if(!on)for(const s of ['s1','s2','s3','s4'])lines.push(`<line x1="${P.s0.x}" y1="${P.s0.y}" x2="${P[s].x}" y2="${P[s].y}"/>`);
  if(chain)lines.push(`<line class="on" x1="${P.s0.x}" y1="${P.s0.y}" x2="${P[path[1]].x}" y2="${P[path[1]].y}"/>`);
  const nodes=Object.values(O).filter(o=>P[o.id]&&vis(o)).map(o=>{const p=P[o.id],dim=on&&!on.has(o.id),sel=S.sel===o.id;let lab='';
    if(o.type==='account'){const side=Math.abs(p.ox)>.42,t=N?first(o.id):o.name,out=p.ox>0?1:-1;lab=`<text class="lab" x="${p.x+(side?N?12:15:-9)*out}" y="${p.y+(side?4.5:p.oy<0?-15:25)}" text-anchor="${out>0?'start':'end'}">${esc(t)}</text>`}
    else if(o.type==='staff')lab=`<text class="lab" x="${p.x}" y="${p.y+(o.id==='s0'?25:22)}" text-anchor="middle">${esc(first(o.id))}</text>`;
    else if(sel||(path?.includes(o.id)&&o.type==='person')||hover===o.id)lab=`<text class="lab" x="${p.x}" y="${p.y-11}" text-anchor="middle">${esc(o.type==='deal'?`${money(get(o.id,'amount'))}, ${get(o.id,'stage')}`:o.name)}</text>`;
    return `<g data-id="${o.id}" class="${dim?'off':''}"><title>${esc(o.name)}</title><circle cx="${p.x}" cy="${p.y}" r="${N?13:14}" fill="transparent"${sel?' stroke="var(--ink)" stroke-width="1.6"':''}/>${shape(o)}${lab}</g>`});
  el.innerHTML=`<g transform="translate(${V.x} ${V.y}) scale(${V.k})">${lines.join('')}${nodes.join('')}</g>`;el.style.touchAction=V.k>1.01?'none':'pan-y';
  $('#key').innerHTML=[['account','Accounts','<rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="var(--ink)" stroke-width="2"/>'],['deal','Deals','<path d="M8 1l7 7-7 7-7-7z" fill="var(--ink)"/>'],['person','People','<circle cx="8" cy="8" r="5" fill="none" stroke="var(--ink)" stroke-width="2"/>'],['case','Cases','<path d="M8 2l7 12H1z" fill="var(--ink)"/>'],['invoice','Invoices','<rect x="4" y="1.500" width="8" height="13" fill="none" stroke="var(--ink)" stroke-width="2"/>']].map(([t,n,g])=>`<button data-show="${t}" aria-pressed="${!!S.show[t]}"><svg width="16" height="16" aria-hidden="true">${g}</svg>${n}</button>`).join('')+`<span class="sum">${Object.keys(O).length} objects from 5 systems</span>`}

function drawPanel(){const el=$('#panel'),o=O[S.sel];el.hidden=!o||S.tab!=='map';$('#main').classList.toggle('sel',!el.hidden);if(el.hidden)return;
  const rows=Object.keys(o.p).map(f=>[NAME[f],show(f,get(o.id,f)),source(o.id,f)]);
  if(o.type==='deal'){rows.splice(3,0,['Expected',money(worth(o.id)),'Worked out here: amount × chance']);rows.push(['Owner',O[o.owner].name,SF])}
  if(o.quota!==undefined||o.p.quota)rows.push(['Expected',money(sums().rep[o.id]),'Worked out here, this quarter']);
  const links=near(o.id),kind={account:'Account',deal:'Deal',person:'Contact',staff:'Your team',case:'Support case',invoice:'Invoice'}[o.type],a=O[o.acc];
  const acts=o.type==='deal'&&isOpen(o.id)?[`What if ${first(o.acc)} slips by a month?`,`What if we lose ${first(o.acc)}?`]:o.type==='person'&&!links.some(l=>l.kind==='talk')?[`Who can introduce us to ${o.name}?`]:o.id==='a3'?['Why is Kestrane at risk?','What if we lose Kestrane?']:o.type==='account'&&dealOf(o.id)&&isOpen(dealOf(o.id))?[`What if ${first(o.id)} slips by a month?`]:[];
  el.innerHTML=`<div class="cap"><div><p class="m s">${kind}${a?`, ${go(a.id)}`:''}</p><h2>${esc(o.name)}</h2></div><button data-close aria-label="Close">×</button></div>
  ${o.know?`<ul class="kn">${o.know.map(([t,s])=>`<li>${esc(t)}<small>${esc(s)}</small></li>`).join('')}</ul>`:''}
  <dl>${rows.map(([n,v,s])=>`<div><dt>${n}</dt><dd>${esc(v)}<small>${esc(s)}</small></dd></div>`).join('')}</dl>
  <div><h3>Linked to</h3><ul class="ln">${links.map(l=>`<li>${go(l.to)}<span>${esc(l.how)}</span></li>`).join('')}</ul></div>${chips(acts)}`}

function drawWhatIf(){const el=$('#v-what-if'),live=sums(),keep=[...el.querySelectorAll('select')].map(x=>x.value);
  const col=(name,c)=>{const s=sums(c),gap=s.all-TARGET,d=s.all-live.all,top=Math.max(...QUARTER.map(q=>live.m[q]),...S.copies.flatMap(x=>Object.values(sums(x).m)),1),old=c&&outdated(c);
    return `<div class="col${c?'':' live'}"><div><h3>${name}</h3><p class="big">${money(s.all)}</p><p class="m">${money(Math.abs(gap))} ${gap<0?'below':'above'} the target${c&&d?`, ${money(Math.abs(d))} ${d<0?'less':'more'} than live`:''}</p></div>
    <div class="mon">${QUARTER.map((q,i)=>`<span>${['Jan','Feb','Mar'][i]}</span><div><i style="width:${s.m[q]/top*100}%"></i></div><span>${money(s.m[q]/1000)}k</span>`).join('')}</div>
    ${c?`<ol>${c.steps.map((x,i)=>`<li><span>${esc(x.t)}</span><button data-drop="${c.name}|${i}" aria-label="Remove: ${esc(x.t)}">×</button></li>`).join('')||'<li class="m">No change yet</li>'}</ol>${effects(c).length?`<div><p class="m s">What follows from it</p><ul>${effects(c).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
    <div class="end chips">${old?`<p>Live data changed since ${c.at}.</p><button class="b" data-renew="${c.name}">Work it out again</button>`:`<button class="b x" data-ask="${c.name}"${c.steps.length?'':' disabled'}>Ask to make it real</button>`}<button class="b" data-del="${c.name}">Delete</button></div>`:`<ul>${['s1','s2','s3'].map(r=>`<li><span>${O[r].name}</span><span>${money(s.rep[r])} of ${money(O[r].p.quota[0])}</span></li>`).join('')}</ul><p class="m end s">Every copy starts from these numbers.</p>`}</div>`};
  el.innerHTML=`<div><h2>Try it in a copy before it is real</h2><p class="m">A copy uses the same rules and links as the live data, and changes nothing there.</p></div>
  <form id="wi"><label for="wi-c">Copy<select id="wi-c">${S.copies.map(c=>`<option>${c.name}</option>`).join('')}<option>New copy</option></select></label><label for="wi-d">Deal<select id="wi-d">${deals.filter(d=>isOpen(d.id)).map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label><label for="wi-k">Change<select id="wi-k">${Object.entries(TRY).map(([k,x])=>`<option value="${k}">${x[0]}</option>`).join('')}</select></label><button class="b x">Try it</button></form>
  <div class="cols">${col('Live')}${S.copies.map(c=>col(c.name,c)).join('')}</div>`;
  [...el.querySelectorAll('select')].forEach((x,i)=>{if(keep[i]&&[...x.options].some(o=>o.value===keep[i]))x.value=keep[i]})}

const LEARN=['Wrong fact','Wrong time','Wrong words','Not needed'];
const phone=i=>{const a=['0151','0221','0861','045'][i%4],c=['+44 151','+49 221','+32 861','+45 45'][i%4],n=`555 01${String(10+i).padStart(2,'0')}`;return[`${['A.','M.','T.','L.','S.','J.'][i%6]} ${['Berg','Costa','Dahlin','Evers','Falk','Greco','Hahn','Iversen'][i%8]}`,`${a} ${n}`,`${c} ${n}`]};
function drawApprovals(){const el=$('#v-approvals'),w=waiting(),just=S.now&&reqBy(S.now)&&S.req[S.now].state!=='waiting'?reqBy(S.now):null,rest=all().filter(r=>S.req[r.id].state!=='waiting'&&r!==just);
  const card=r=>{const s=S.req[r.id],open=S.open===r.id,ch=s.state==='done'?s.changes:changesOf(r);
    const label={waiting:r.who==='admin'?'Needs an admin, and you are one':r.risk,done:`Done at ${s.at}`,refused:s.caught?'Refused. It was a test':'Refused',missed:'This was a test'}[s.state];
    let body='';if(open){
      const parts=[];if(r.draft&&s.state==='waiting')parts.push(`<label for="draft"><h3>The email. Change what you like</h3></label><textarea id="draft">${esc(s.draft??r.draft)}</textarea>`);
      if(r.options&&s.state==='waiting')parts.push(`<div role="radiogroup" aria-label="Options">${r.options.map((o,i)=>`<label class="opt"><input type="radio" name="opt" value="${i}"${i===(s.pick??r.pick)?' checked':''}><b>${o[0]}</b><span>${o[1]}</span><small>${o[2]}</small></label>`).join('')}</div>`);
      if(r.batch)parts.push(`<h3>All ${r.batch} changes. From 300 on, you see a random sample</h3><div class="smp" tabindex="0"><table>${Array.from({length:r.batch},(_,i)=>`<tr>${phone(i).map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>`);
      if(ch.length)parts.push(`<div><h3>${s.state==='done'?'What changed':'What will change'}</h3><dl class="ba">${ch.map(c=>`<dt>${esc(O[c.id].type==='deal'?O[O[c.id].acc].name:O[c.id].name)}, ${NAME[c.f].toLowerCase()}</dt><dd><s>${esc(show(c.f,c.from))}</s> → ${esc(show(c.f,c.to))}</dd>`).join('')}</dl></div>`);
      const left=parts.join('<div style="height:16px"></div>');
      const foot=s.state==='waiting'?`${s.problem?`<p class="hot">${s.problem}</p>`:''}<div class="act"><button class="b x" data-yes="${r.id}">${r.draft||r.test?'Send it':r.options?'Decide':'Approve'}</button><button class="b" data-no="${r.id}">Refuse</button></div>`
        :s.state==='done'?`<ul class="done"><li>Tried first</li><li>${r.draft?'Sent and saved':'Saved'}</li><li>Read back</li><li>Same as asked</li></ul>${s.delta?`<p>The forecast is now ${money(sums().all)}${r.want?r.want===Math.round(sums().all)?', exactly as in the copy':'':`, ${money(Math.abs(s.delta))} ${s.delta<0?'less':'more'}`}.</p>`:''}${s.edited?'<p>Your edit becomes a proposed rule. It counts only after you agree.</p>':''}${r.draft?'<p class="m">An email can’t be taken back. The changes to the deal can.</p>':`<div class="act"><button class="b" data-back="${r.id}">Undo</button></div>`}`
        :s.state==='missed'?'<p class="hot">You approved a planted test. The new address says “sabele” instead of “sabelle”. Nothing was sent.</p>'
        :s.caught?'<p>Well spotted. The new address says “sabele” instead of “sabelle”. The agent plants a wrong request now and then, to see whether people still look.</p>'
        :s.reason?`<p>Noted: ${s.reason.toLowerCase()}. The agent proposes a new test and a new rule from this, and you decide on them.</p>`:`<p>What was wrong? Your answer becomes a proposed rule.</p><div class="act">${LEARN.map(x=>`<button class="b" data-learn="${r.id}|${x}">${x}</button>`).join('')}</div>`;
      body=`<div class="in"><div>${left||`<p>${esc(r.why)}</p>`}${left?foot:''}</div><div>${left?`<h3>Why</h3><p>${esc(r.why)}</p><div style="height:14px"></div>`:''}<h3>Evidence</h3><ul class="ev">${r.ev.map(([t,s])=>`<li>${esc(t)}<small>${esc(s)}</small></li>`).join('')}</ul>${r.about.length?`<p class="s m" style="margin-top:10px">On the map: ${r.about.map(id=>go(id)).join(', ')}</p>`:''}${left?'':foot}</div></div>`}
    return `<article class="req"><button data-open="${r.id}" aria-expanded="${open}"><b>${esc(r.title)}</b><span class="s ${s.state==='waiting'&&r.risk==='Sends something out'?'':'m'}">${label}</span></button>${body}</article>`};
  el.innerHTML=`<div><h2>${w.length?`${plural(w.length,'request')} ${w.length===1?'waits':'wait'} for you`:'Nothing waits for you'}</h2><p class="m">The agent has prepared everything. You see what will change, why, and what it is based on.</p></div>${just?`<div>${card(just)}</div>`:''}<div>${w.map(card).join('')}</div>${rest.length?`<div><h3 style="margin-bottom:8px">Finished today</h3>${rest.map(card).join('')}</div>`:''}`}

function drawDecisions(){const list=S.log.map((e,i)=>({...e,i})).filter(e=>S.lf==='all'||e.kind===S.lf).reverse();
  $('#v-decisions').innerHTML=`<div><h2>Every decision, with its reason and its result</h2><p class="m">Each entry carries a seal that depends on the one before it. A secret change breaks the row of seals.</p></div>
  <div class="rowx">${[['all','All'],['person','By people'],['agent','By the agent'],['blocked','Blocked']].map(([k,t])=>`<button class="b${S.lf===k?' x':''}" data-lf="${k}" aria-pressed="${S.lf===k}">${t}</button>`).join('')}</div>
  <ul id="log">${list.map(e=>`<li class="${S.bad===e.i?'bad':''}"><button class="row" data-log="${e.i}" aria-expanded="${S.lopen===e.i}"><span class="m">${day(e.d)}</span><b>${esc(e.q)}</b><span>${esc(e.ans)}<span class="m">, ${esc(e.by)}</span></span><span class="m">${esc(e.res)}</span></button>${S.lopen===e.i?`<div class="more"><p>${esc(e.more)}</p><p class="s">Seal ${e.h}</p></div>`:''}</li>`).join('')}</ul>
  <div class="rowx"><button class="b x" data-check>Check the seals</button><button class="b" data-tamper>${S.secret?'Put the old entry back':'Change an old entry in secret'}</button><span role="status">${S.check??''}</span></div>`}

function drawRules(){$('#v-rules').innerHTML=`<div><h2>The agent earns its freedom, one kind of work at a time</h2><p class="m">Level 1 only suggests. Level 5 works alone. One serious mistake puts a kind of work back to level 1.</p></div>
  <div>${RULES.map(([n,l,max,why],i)=>{const lv=S.low[i]??l;return `<div class="rule"><b>${n}</b><div class="lad" role="img" aria-label="Level ${lv} of ${max}">${[1,2,3,4,5].map(x=>`<i class="${x<=lv?'on':x>max?'no':''}"></i>`).join('')}</div><p class="m">${S.low[i]?`Lowered by you to level ${lv}. It has to earn level ${l} again.`:why}</p>${lv>1?`<button class="b" data-low="${i}">Lower</button>`:'<span></span>'}</div>`}).join('')}</div>
  <div class="duo"><div><h3>Off switch</h3><p class="m">${S.off?'The agent is off. Nothing new starts, and waiting requests stay as they are.':'Stops the agent at once, everywhere.'}</p><button class="b${S.off?' x':''}" data-off>${S.off?'Switch it on again':'Switch the agent off'}</button></div>
  <div><h3>Limits that code enforces</h3><p class="m">At most 50 records in one run without asking. Outside text never gives orders. Every address that data goes to is checked.</p></div>
  <div><h3>Planted tests</h3><p class="m">${S.tests[1]?`You caught ${S.tests[0]} of ${S.tests[1]}.`:'Now and then a wrong request is planted, to see whether people still look. The results appear here.'}</p></div></div>`}

function drawMsgs(){const el=$('#msgs'),n=S.msgs.length;el.innerHTML=S.msgs.map((m,i)=>m.r==='you'?`<p class="you">${esc(m.t)}</p>`:`<div class="ai">${bubble(i===n-1?m:{...m,chips:null})}</div>`).join('')}
function draw(say){if(say){const p=$('#pop'),m=S.msgs.at(-1);p.hidden=m?.r!=='ai';p.innerHTML=p.hidden?'':`<div style="display:flex;gap:12px;justify-content:space-between"><p>${rich(m.t)}</p><button data-pop aria-label="Close" style="min-width:36px;font-size:22px;line-height:1">×</button></div>${m.list?.length?bubble({t:'',list:m.list}).replace('<p></p>',''):''}${chips(m.chips?.slice(0,2))}`}
  drawTabs();drawHead();if(S.tab==='map'){drawMap();drawPanel()}else drawPanel();if(S.tab==='what-if')drawWhatIf();if(S.tab==='approvals')drawApprovals();if(S.tab==='decisions')drawDecisions();if(S.tab==='goal')drawGoal();if(S.tab==='find')drawFind();if(S.tab==='learn')drawLearn();if(S.tab==='product')drawProduct();drawMsgs();
  if(say){const el=$('#msgs');el.scrollTop=el.scrollHeight;if(innerWidth<1040)S.tab==='map'?$('#v-map').scrollIntoView():scrollTo(0,0)}
  const h='#'+S.tab;if(location.hash!==h)history.replaceState(null,'',h)}

// ---------- hands ----------
const talk=t=>{agent(t);draw(true)};
document.addEventListener('click',e=>{const b=e.target.closest('button,a,[data-id]');if(!b||b.closest('#net'))return;const d=b.dataset;
  if(b.matches('#tabs a')){e.preventDefault();S.now=null;S.tab=b.hash.slice(1);$('#pop').hidden=true;$('#stage').scrollTop=0;draw();if(innerWidth<1040)scrollTo(0,0);return}
  if(d.say)return talk(d.say);if(d.go){S.sel=d.go;S.path=null;S.tab='map';$('#pop').hidden=true;draw();if(innerWidth<1040)scrollTo(0,0);return}
  if('close' in d){S.sel=null;draw();return}if('pop' in d){$('#pop').hidden=true;return}
  if(d.z){const z=+d.z;if(!z)V={k:1,x:0,y:0};else zoom(z,box[0]/2,box[1]/2);if(!z){S.path=null;S.sel=null;drawPanel()}drawMap();return}
  if(d.show){S.show[d.show]=S.show[d.show]?0:1;drawMap();return}
  if(d.open){S.open=S.open===d.open?null:d.open;draw();return}
  if(d.yes||d.no){const id=d.yes??d.no;d.yes?approve(id):refuse(id);S.now=S.open=id;draw();$('#stage').scrollTop=0;if(innerWidth<1040)$('#v-approvals').scrollIntoView();return}if(d.back){takeBack(d.back);draw(true);return}
  if(d.learn){const [id,x]=d.learn.split('|');S.req[id].reason=x;draw();return}
  if(d.drop){const [n,i]=d.drop.split('|'),c=S.copies.find(x=>x.name===n),keep=c.steps.filter((_,j)=>j!==+i);c.steps=[];for(const s of keep)c.steps.push(step(c,s.kind,s.d,s.n));draw();return}
  if(d.renew){const c=S.copies.find(x=>x.name===d.renew),old=c.steps;c.steps=[];c.at=clock();for(const s of old)if(isOpen(s.d))c.steps.push(step(c,s.kind,s.d,s.n));draw();return}
  if(d.del){S.copies=S.copies.filter(x=>x.name!==d.del);draw();return}if(d.ask){askFor(S.copies.find(x=>x.name===d.ask));draw();$('#stage').scrollTop=0;return}
  if(d.lf){S.lf=d.lf;draw();return}if(d.log){S.lopen=S.lopen===+d.log?null:+d.log;draw();return}
  if('check' in d){let h='start';S.bad=S.log.findIndex(x=>{const ok=x.h===seal(x,h);h=x.h;return!ok});S.check=S.bad<0?`All ${S.log.length} seals are right.`:`The seal of ${day(S.log[S.bad].d)} doesn’t fit. This entry was changed.`;if(S.bad<0)S.bad=null;draw();return}
  if('tamper' in d){const x=S.log[0];if(S.secret){x.ans=S.secret;S.secret=null}else{S.secret=x.ans;x.ans='10% off'}S.bad=null;S.check=S.secret?'The entry of 12 Nov now says “10% off”. Check the seals.':'The old entry is back.';draw();return}
  if(d.low){const i=+d.low;S.low[i]=(S.low[i]??RULES[i][1])-1;write(`Lower “${RULES[i][0]}” to level ${S.low[i]}`,'Mara Lindqvist','Yes','Works from now on','An admin can lower a level at any time. Raising it needs the numbers again.');draw();return}
  if('off' in d){S.off=!S.off;write(S.off?'Switch the agent off':'Switch the agent on','Mara Lindqvist','Yes',S.off?'Everything stopped':'Running again','The off switch works for one agent, one customer or everything.');draw();return}});
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='ask'){const q=$('#q'),t=q.value.trim();if(t){q.value='';talk(t);q.focus()}}
  if(e.target.id==='wi'){const n=$('#wi-c').value,c=S.copies.find(x=>x.name===n)??newCopy();c.steps.push(step(c,$('#wi-k').value,$('#wi-d').value));draw();$('#wi-c').value=c.name}});
document.addEventListener('input',e=>{if(e.target.id==='draft')S.req[S.open].draft=e.target.value;if(e.target.name==='opt'){S.req.r2.pick=+e.target.value;drawApprovals();document.querySelector(`[name=opt][value="${S.req.r2.pick}"]`).focus()}
  if(e.target.id==='find'){const o=Object.values(O).find(x=>x.name.toLowerCase()===e.target.value.trim().toLowerCase());if(o){S.sel=o.id;S.path=null;S.show[o.type]=1;e.target.value='';draw()}}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.sel){S.sel=null;draw()}});
addEventListener('hashchange',()=>{const t=location.hash.slice(1);if(TABS.some(x=>x[0]===t)&&t!==S.tab){S.tab=t;draw()}});

const zoom=(z,x,y)=>{const k=Math.min(5,Math.max(1,V.k*z));V.x=x-(x-V.x)*k/V.k;V.y=y-(y-V.y)*k/V.k;V.k=k;if(k===1)V={k:1,x:0,y:0}};
{const el=$('#net');let from=null,moved=false;
  el.addEventListener('pointerdown',e=>{from=[e.clientX,e.clientY,V.x,V.y];moved=false});
  addEventListener('pointermove',e=>{if(from){const dx=e.clientX-from[0],dy=e.clientY-from[1];if(Math.hypot(dx,dy)>5)moved=true;if(moved&&(V.k>1||e.pointerType==='mouse')){V.x=from[2]+dx;V.y=from[3]+dy;drawMap()}return}
    const id=e.target.closest?.('#net [data-id]')?.dataset.id??null;if(id!==hover&&e.pointerType==='mouse'){hover=id;drawMap()}});
  addEventListener('pointerup',e=>{if(from&&!moved){const n=e.target.closest?.('#net [data-id]');if(n){S.sel=n.dataset.id;S.path=null;draw()}else if(e.target.closest?.('#net')&&(S.sel||S.path)){S.sel=S.path=null;draw()}}from=null});
  addEventListener('pointercancel',()=>from=null);
  el.addEventListener('wheel',e=>{if(innerWidth<1040)return;e.preventDefault();const r=el.getBoundingClientRect();zoom(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top);drawMap()},{passive:false})}

const start=old=>{if(old?.log)S=old;else{const t=location.hash.slice(1);if(TABS.some(x=>x[0]===t))S.tab=t;
    const a=newCopy();a.steps.push(step(a,'slip','d1'));a.steps.push(step(a,'off','d2',8));const b=newCopy();b.steps.push(step(b,'lose','d3'));
    const s=sums(),p=planNow();say(`Good morning, Mara. The quarter will end ${money(TARGET-s.all)} below its goal. I found ${plural(p.moves.length,'move')} that fit the time of your team and bring ${money(p.after-p.before)}. ${plural(waiting().length,'request')} wait for you.`,{chips:START.slice(0,5)})}
  $('#names').innerHTML=Object.values(O).map(o=>`<option value="${esc(o.name)}">`).join('');draw();$('#msgs').scrollTop=0};
const sizer=new ResizeObserver(()=>{if(S.tab==='map')drawMap()});sizer.observe($('#net'));
const hot=window.claude?.hot;hot?.snapshot?.(()=>S);hot?.ready?hot.ready(start):start(hot?.data);
