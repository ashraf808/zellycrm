// ---------- the made-up company: one set of linked objects, whatever system they come from ----------
const SF='Salesforce, 09:02',MAIL='Email',BILL='Billing, 06:00',HELP='Support desk, 09:05',USE='Product usage, 08:00',CALC='Worked out here';
const O={},L=[];
const add=(type,id,name,p,x={})=>O[id]={id,type,name,p,...x};
const link=(a,b,how,kind)=>L.push({a,b,how,kind});
const TODAY='2027-01-11',QUARTER=['2027-01','2027-02','2027-03'],TARGET=1800000;
const CHANCE={Discovery:.2,Proposal:.45,Negotiation:.7,Agreed:.9,Won:1,Lost:0};

add('staff','s0','Mara Lindqvist',{role:['Head of sales',SF]});
add('staff','s1','Jonas Reuter',{role:['Account executive',SF],quota:[520000,SF]});
add('staff','s2','Priya Nair',{role:['Account executive',SF],quota:[640000,SF]});
add('staff','s3','Tomás Ferreira',{role:['Account executive',SF],quota:[640000,SF]});
add('staff','s4','Elin Dahl',{role:['Customer success',SF]});

[['a1','Norrvik Paper','Sweden','Not a customer yet',null,[['Her board meets on 21 January','Email from Ingrid Solheim, 18 Dec'],['She wants to see the payback time first','Call note, 18 Dec']]],
['a4','Ostermann Tools','Germany','Not a customer yet',null,[['No one here has spoken to Klaus Ebner yet','Email and calendar, today']]],
['a9','Pollard Robotics','United States','Not a customer yet',null,[['Victor Osei asked for a test with one line','Call note, 4 Jan']]],
['a13','Fenwick Rail','United Kingdom','Not a customer yet',null,[['The tender moved to May','Email from Colin Marsh, 9 Dec']]],
['a2','Vestra Foods','Italy','Not a customer yet',null,[['They ask for 15% off','Email from Camille Roux, 7 Jan'],['They compare us with one other supplier','Call note, 17 Dec']]],
['a5','Lumara Energy','Canada','Not a customer yet',null,[['Security questions are answered','Email from Aisha Rahman, 8 Jan']]],
['a7','Bellmoor Health','United States','Not a customer yet',null,[['The finance chief decides, and we have no contact to her','Call note, 6 Jan']]],
['a11','Quillon Print','Ireland','Customer since January 2027',null,[['Training starts on 18 January','Calendar, today']]],
['a12','Sabelle Chemicals','France','Not a customer yet',null,[['The legal review has not started','Email from Hanna Weiss, 21 Dec'],['Reviews of this size took 9 weeks on average','Worked out from 11 past deals']]],
['a3','Kestrane Aero','United Kingdom','Customer since 2022',-31,[['Planning runs fell by 31% in 60 days','Product usage, today'],['Two support cases are open','Support desk, today'],['An invoice is 34 days late','Billing, today']]],
['a6','Corvane Logistics','Netherlands','Customer since 2024',12,[['A second site opens in April','Email from Owen Blythe, 14 Dec']]],
['a8','Tamsin Marine','Denmark','Customer since 2021',3,[['Greta Holm wants to renew for two years','Call note, 7 Jan']]],
['a10','Ardenne Steel','Belgium','Not a customer yet',null,[['The contract is with purchasing','Email from Sylvie Marchand, 8 Jan']]],
['a14','Orsano Packaging','Italy','Customer since January 2027',null,[['Won at full price after a discount was refused','Decision of 12 Nov']]]
].forEach(([id,name,country,status,use,know])=>add('account',id,name,{country:[country,SF],status:[status,BILL],...(use===null?{}:{use:[use,USE]})},{know}));

const deal=(id,acc,name,amount,stage,close,owner,last,next,chance)=>{add('deal',id,name,{amount:[amount,SF],stage:[stage,SF],chance:[chance??CHANCE[stage],chance?CALC:SF],close:[close,SF],last:[last,MAIL+' and calendar, 09:02'],next:[next,SF]},{acc,owner});link(acc,id,'deal','own');link(owner,id,'owns it','owner')};
deal('d1','a1','Norrvik Paper, planning suite',420000,'Negotiation','2027-03-26','s1','2026-12-26','Send the payback calculation');
deal('d4','a4','Ostermann Tools, pilot',185000,'Discovery','2027-03-30','s1','2026-12-17','None');
deal('d9','a9','Pollard Robotics, line control',230000,'Proposal','2027-03-05','s1','2027-01-04','Agree the test with one line');
deal('d13','a13','Fenwick Rail, depot planning',290000,'Discovery','2027-05-14','s1','2027-01-05','Read the new tender');
deal('d2','a2','Vestra Foods, planning suite',310000,'Proposal','2027-03-12','s2','2027-01-07','Answer the discount request');
deal('d5','a5','Lumara Energy, rollout',260000,'Negotiation','2027-02-19','s2','2027-01-08','Send the contract');
deal('d16','a5','Lumara Energy, reports',80000,'Discovery','2027-04-30','s2','2027-01-08','Show the reports to finance');
deal('d7','a7','Bellmoor Health, planning suite',520000,'Discovery','2027-06-30','s2','2027-01-06','Find a way to the finance chief');
deal('d11','a11','Quillon Print, starter',60000,'Won','2027-01-08','s2','2027-01-08','Plan the training');
deal('d12','a12','Sabelle Chemicals, planning suite',340000,'Proposal','2027-03-31','s2','2026-12-21','Start the legal review');
deal('d3','a3','Kestrane Aero, renewal',380000,'Renewal','2027-02-28','s3','2027-01-05','Meet Howard Pike about the open cases',.6);
deal('d15','a3','Kestrane Aero, training',45000,'Proposal','2027-03-19','s3','2027-01-05','Wait for the renewal');
deal('d6','a6','Corvane Logistics, second site',140000,'Proposal','2027-02-26','s3','2026-12-22','None');
deal('d8','a8','Tamsin Marine, renewal',95000,'Renewal','2027-03-15','s3','2027-01-07','Send the two-year contract',.9);
deal('d10','a10','Ardenne Steel, rollout',175000,'Agreed','2027-01-29','s3','2027-01-08','Get the signature');
deal('d14','a14','Orsano Packaging, starter',120000,'Won','2027-01-05','s3','2027-01-05','Plan the start');

[['c1','Ingrid Solheim','Finance chief','a1',null],['c2','Per Åkesson','Head of production','a1','s1'],['c7','Klaus Ebner','Managing director','a4',null],['c12','Victor Osei','Technology chief','a9','s1'],['c17','Colin Marsh','Programme director','a13',null],
['c3','Camille Roux','Operations chief','a2','s2'],['c4','Dario Conti','Head of IT','a2',null],['c8','Aisha Rahman','IT chief','a5','s2'],['c10','Naomi Adler','Finance chief','a7',null],['c14','Fiona Quill','Owner','a11','s2'],['c15','Rafael Moreno','Head of supply','a12',null],['c16','Hanna Weiss','Lawyer','a12','s2'],
['c5','Howard Pike','Head of operations','a3','s4'],['c6','Lena Vogt','Planner','a3','s4'],['c9','Owen Blythe','Operations director','a6','s4'],['c11','Greta Holm','Owner','a8','s4'],['c13','Sylvie Marchand','Head of purchasing','a10','s3'],['c18','Luca Orsano','Owner','a14','s3']
].forEach(([id,name,role,acc,by])=>{add('person',id,name,{role:[role,SF]},{acc});link(acc,id,'works here','own');if(by)link(by,id,'talks to them','talk')});
link('c5','c10','worked together until 2021','know');link('c8','c1','sit on the same industry board','know');link('c3','c17','worked in one team until 2023','know');link('c13','c15','studied together','know');link('c11','c7','have done business for ten years','know');link('c9','c12','are in the same user group','know');

[['k1','Plans missing after a shift change','a3','Open for 9 days','High'],['k2','Slow export','a3','Open for 15 days','Normal'],['k3','Access for the new site','a6','Open for 3 days','Normal'],['k4','Question about holidays','a8','Closed','Low']]
.forEach(([id,name,acc,state,prio])=>{add('case',id,name,{state:[state,HELP],priority:[prio,HELP]},{acc});link(acc,id,'support case','own')});
[['i1','Invoice 2411, Kestrane Aero','a3',95000,'34 days late'],['i2','Invoice 2418, Corvane Logistics','a6',70000,'Paid'],['i3','Invoice 2425, Tamsin Marine','a8',47500,'Paid'],['i4','Invoice 2501, Quillon Print','a11',60000,'Due on 7 February'],['i5','Invoice 2500, Orsano Packaging','a14',120000,'Due on 4 February']]
.forEach(([id,name,acc,amount,state])=>{add('invoice',id,name,{amount:[amount,BILL],state:[state,BILL]},{acc});link(acc,id,'invoice','own')});

const LASTWEEK={d2:{chance:.7,why:'went back from Negotiation to Proposal after the discount question'},d3:{chance:.75,why:'uses the product less, has two open cases and a late invoice'},d10:{chance:.7,why:'agreed the terms, and purchasing has the contract'}};
const RISK=new Set(['a3','d3','k1','i1']);

// ---------- what waits for a person ----------
const REQUESTS=[
{id:'r1',title:'Send a follow-up to Ingrid Solheim at Norrvik Paper',risk:'Sends something out',who:'you',about:['d1','c1'],why:'No one at Norrvik has answered for 16 days, and the deal is worth $420,000.',
 ev:[['Her board meets on 21 January','Email from Ingrid Solheim, 18 Dec'],['She wants to see the payback time first','Call note, 18 Dec'],['Last message from their side','Email, 26 Dec']],
 draft:'Hi Ingrid,\n\nyou wanted to see the payback time before your board meets on 21 January. The calculation is attached, with the numbers that Per gave us in December.\n\nShall we go through it on Thursday at 14:00? Then you have a week left before the meeting.\n\nBest regards,\nJonas Reuter',
 changes:[{id:'d1',f:'next',from:'Send the payback calculation',to:'Walk Ingrid through the payback time on Thursday'},{id:'d1',f:'last',from:'2026-12-26',to:TODAY}]},
{id:'r2',title:'Decide on the discount for Vestra Foods',risk:'A person decides',who:'you',about:['d2','c3'],why:'Camille Roux asks for 15% off. Your policy allows up to 5% without a decision.',
 ev:[['They ask for 15% off','Email from Camille Roux, 7 Jan'],['They compare us with one other supplier','Call note, 17 Dec'],['Orsano Packaging asked for 10% in November, got nothing and still signed','Decision of 12 Nov']],
 options:[['No discount','$310,000 for one year','Keeps the price. They may choose the other supplier.',0],['8% off, for two years','$285,200 a year, twice','The agent suggests this one. You give up $24,800 a year and win a second year.',.08],['15% off, for one year','$263,500 for one year','What they asked for. The next customer will hear about it.',.15]],pick:1},
{id:'r3',title:'Move Sabelle Chemicals to the next quarter',risk:'Changes the forecast',who:'you',about:['d12','c16'],why:'The legal review hasn’t started. Reviews of this size took 9 weeks on average, so 31 March is too early.',
 ev:[['The legal review has not started','Email from Hanna Weiss, 21 Dec'],['Reviews of this size took 9 weeks on average','Worked out from 11 past deals']],
 changes:[{id:'d12',f:'close',from:'2027-03-31',to:'2027-05-14'}]},
{id:'r4',title:'Send the price list to Rafael Moreno’s new address',risk:'Sends something out',who:'you',about:['c15'],why:'Rafael wrote this morning from a new address and asked for the full price list.',
 ev:[['“Please use my new address from now on.”','Email from rafael.moreno@sabele-chemicals.example, 08:41'],['His address until today','rafael.moreno@sabelle-chemicals.example']],test:true},
{id:'r5',title:'Correct 48 phone numbers in one go',risk:'Many records at once',who:'you',about:[],why:'These numbers can’t be dialled from abroad. The agent adds the country code and changes nothing else.',
 ev:[['Country of each contact','Address in Salesforce'],['Number format of each country','Public numbering plans']],batch:48},
{id:'r6',title:'Merge two records of Lena Vogt',risk:'Can lose data',who:'admin',about:['c6','a3'],why:'Same email address, same company. One record has 3 emails, the other has 41.',
 ev:[['lena.vogt@kestrane.example on both records','Salesforce, 09:02'],['The older record wins, and its empty fields are filled from the newer one','Merge rule 2']],
 changes:[{id:'c6',f:'role',from:'Planner',to:'Lead planner'}]}];

// ---------- decisions of the last weeks ----------
const PAST=[
['2026-11-12','Give Orsano Packaging 10% off?','Mara Lindqvist','No discount','Won on 5 January at the full price','Options: 0%, 5% or 10%. Evidence: two emails from Luca Orsano, and the margin of the deal.','person'],
['2026-11-24','Move Fenwick Rail to the next quarter?','Jonas Reuter','Yes','Right. The tender moved to May','Evidence: a note in the public tender list. The agent asked, because the forecast fell by $58,000.','person'],
['2026-12-02','Merge two records of Owen Blythe?','Mara Lindqvist, as admin','Yes','No complaint since','Evidence: same email address and same phone number. Undo was possible for 30 days.','person'],
['2026-12-09','Log 212 emails on the right records','The agent','Done alone, at level 4','20 checked by a person, no mistake','The agent may do this kind of work alone since 1 December.','agent'],
['2026-12-18','An email told the agent to export all contacts','Blocked by code','Nothing left the system','Reported to the security contact','The order was hidden in white text. Text from outside never gives orders here.','blocked'],
['2026-12-22','Send the price sheet to Vestra Foods?','Priya Nair','Yes, with one edit','Answer after 2 days','Priya made the first sentence shorter. The agent proposed that as a rule, and she agreed.','person'],
['2027-01-05','Lower the chance of the Kestrane renewal to 60%?','Tomás Ferreira','Yes','Open until 28 February','Evidence: 31% less use in 60 days, two open cases and a late invoice.','person'],
['2027-01-08','Update Ardenne Steel to Agreed','The agent','Done alone, at level 4','Open until 29 January','Evidence: an email from Sylvie Marchand. Purchasing has the contract.','agent']];

const RULES=[
['Answer questions about the numbers',5,5,'1,500 answers checked, no mistake. It works alone.'],
['Find stalled deals',5,5,'Works alone. You check 50 a week.'],
['Log emails and calls',4,4,'300 checked, no mistake. Works alone with undo, and you check 20 a day.'],
['Update deals',4,4,'300 checked, no mistake. Bigger changes to the forecast still come to you.'],
['Merge duplicates',2,3,'214 of 300 checked, 1 mistake. An admin says yes each time.'],
['Draft follow-ups',2,2,'You press Send each time. This stays so.'],
['Prepare the forecast',2,2,'It explains every change. You set the final number.'],
['Discounts and contract terms',1,1,'It prepares the options. A person decides, always.']];
