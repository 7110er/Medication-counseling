/* 疾病全人照護平台 v5.16.1 新版記錄頁 — 由 tools/build_care.sh 合併產生，請勿直接修改 */
(function(){'use strict';
/* 教具共用的小零件：全部是純函式，不碰畫面，可以用 node 測 */
const X=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const B=(a,v,label,inner,cls='')=>`<g class="t ${cls}" data-a="${a}" data-v="${v}" role="button" tabindex="0" aria-label="${X(label)}">${inner}</g>`;
const tx=(x,y,s,z=15,o={})=>`<text x="${x}" y="${y}" font-size="${z}" text-anchor="${o.a||'middle'}" font-weight="${o.w||500}" fill="${o.f||'var(--ink)'}">${X(s)}</text>`;
const R=(x,y,w,h,f,o='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${o}/>`;
const C=(x,y,r,f,o='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${o}/>`;
const PA=(d,f='none',o='')=>`<path d="${d}" fill="${f}" ${o}/>`;
const SV=(h,s,t)=>`<svg viewBox="0 0 360 ${h}" role="group" aria-label="${X(t||'教具')}">${s}</svg>`;
const BT=(a,v,t,on,cls='')=>`<button type="button" class="b ${cls}${on?' on':''}" data-a="${a}" data-v="${v}" aria-pressed="${on?'true':'false'}">${X(t)}</button>`;
const ROW=(...b)=>`<div class="bs">${b.join('')}</div>`;
const RG=(a,min,max,step,val,label,unit)=>`<label class="rg"><span>${X(label)}<b>${X(val)}${X(unit||'')}</b></span><input type="range" id="rg-${a}" data-r="${a}" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${X(label)}"></label>`;
const W='var(--w)',I='var(--ink)',A='var(--ac)',A2='var(--ac2)',A3='var(--ac3)',RED='var(--red)',SH='var(--sh)';
const ln=(w=3,c=I)=>`stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
/* 一個人形：x 為腳底中心，y 為地面 */
const man=(x,y,c=A,k=1)=>`<g transform="translate(${x},${y}) scale(${k})">${C(0,-58,10,c)}${PA('M-9,-45 Q0,-50 9,-45 L7,-22 L-7,-22Z',c)}${PA('M-4,-22 L-7,0 M4,-22 L8,0',"none",ln(6,c))}${PA('M-8,-42 L-14,-27 M8,-42 L15,-30','none',ln(5,c))}</g>`;
/* 第一次就對、提醒後對、還不會：同一題第一次按錯，之後按對算提醒後對 */
const ANS=(s,k,ok)=>{if(s[k]===undefined)s[k]=ok?'first':'no';else if(s[k]!=='first'&&ok)s[k]='help'};
const FB=(s,k,good,bad)=>s[k]===undefined?'':(s[k]==='no'?`<p class="fb no">${X(bad)}</p>`:`<p class="fb ok">${X(good)}</p>`);
const OKT={first:'第一次就對',help:'提醒後對',no:'還不會'};
const T={};

const md=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?`${+d.slice(5,7)} 月 ${+d.slice(8)} 日`:'';
const ms=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?`${+d.slice(5,7)}/${+d.slice(8)}`:'';
const dn=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
const da=(d,n)=>new Date(Date.parse(d)+n*864e5).toISOString().slice(0,10);
const cl=(s,n)=>{s=String(s||'');return s.length>n?s.slice(0,n-1)+'…':s};
const okA=v=>!!v&&v!=='no';
/* 固定順序的洗牌：同一天同一題順序固定，答案不會永遠在第一個 */
const mix=(a,k)=>a.map((x,i)=>[((i+1)*7919+k*104729)%997,x]).sort((x,y)=>x[0]-y[0]).map(x=>x[1]);
/* 心血管、腦與神經 */
const CADC=[['坐著看電視，胸口突然很悶',1],['爬樓梯跟以前一樣悶，停下來就好',0],['胸口悶，還冒冷汗、喘',1],['停下來 5 分鐘了，還在悶',1]];
T.CAD={prev:{lv:3,n:9,a:0,x:{0:1,1:1,2:1,3:1},k:'first'},
 cfg:[['text','act','固定看哪段活動','例如：走到市場（選填）']],
 init:()=>({x:{}}),
 ask:s=>s.lv===undefined?'走到哪一階，胸口會悶？點那一階。':s.lv===0?'休息也悶，先處理，不練習。':s.lv<8&&s.n===undefined?'這 28 天，有幾天因為悶停下來？':s.lv<8&&s.a===undefined?'坐著也會悶，或這幾週變多變重嗎？':s.a===1?'今天就去急診，不練習。':Object.keys(s.x).length<4?'「'+CADC[Object.keys(s.x).length][0]+'」該怎麼做？':'做完了。',
 view(s,p){const st=[['慢走',70,232],['提菜',145,190],['爬一樓',220,148],['快走',295,106]];
  let g=R(0,0,360,290,A3)+C(312,40,20,W);
  st.forEach(([t,x,y],i)=>{const on=s.lv===i+1;g+=B('lv',i+1,t+'會悶',R(x-37,y,76,290-y,on?A:i%2?A2:W)+tx(x,y+26,t,16,{w:700,f:on?W:I})+(p&&p.lv===i+1?tx(x,y+46,'上次',13,{f:on?W:A,w:700}):''))});
  const f=s.lv>0&&s.lv<5?st[s.lv-1]:[0,24,290];g+=man(f[1],f[2],s.lv?I:A);
  let c=ROW(BT('lv',0,'休息也悶',s.lv===0,'r'),BT('lv',9,'都不會悶',s.lv===9),BT('lv',8,'沒在走這段路',s.lv===8));
  if(s.lv>0&&s.lv<8)c+=RG('n',0,28,1,s.n??(s._n??(p?p.n??0:0)),'28 天裡停下來',' 天')+(s.n===undefined?ROW(BT('n',s._n??(p?p.n??0:0),'就是這個天數',false,'m')):'');
  if(s.n!==undefined&&s.lv<8)c+=ROW(BT('a',1,'會，或變多變重',s.a===1,'r'),BT('a',0,'都沒有',s.a===0));
  const i=Object.keys(s.x).length;
  if(s.lv>=8||s.a===0){if(i)c+=s.x[i-1]===CADC[i-1][1]?'<p class="fb ok">對。</p>':`<p class="fb no">再記一次：${CADC[i-1][1]?'坐著痛、冒冷汗，或停 5 分鐘沒好，馬上打 119。':'跟以前一樣，停下來就好，照平常。下次回診告訴醫師。'}</p>`;if(i<4)c+=ROW(BT('c',1,'打 119',false,'r'),BT('c',0,'照平常，停下來休息',false))}
  return SV(290,g,'活動階梯')+c},
 act(s,a,v){if(a==='c'){const i=Object.keys(s.x).length;if(i<4)s.x[i]=v;if(i===3){const r=CADC.filter((q,j)=>s.x[j]===q[1]).length;s.k=r===4?'first':'help'}}else{s[a]=v;if(a==='lv'){delete s.n;delete s.a;s.x={};delete s.k}}},
 read(s,p,c){const al=s.lv===0?['119','現在還悶就打 119；已經不悶，今天去急診']:s.a===1?['急診','坐著也悶，或變多變重：今天去急診']:(p&&s.lv<8&&p.lv<8&&s.lv<p.lv?['當天聯絡','比上次更低一階就悶：當天聯絡心臟科']:null);
  const n4=Object.keys(s.x).length===4;return{done:n4||!!al&&al[0]!=='當天聯絡',ok:n4?s.k:undefined,val:s.lv===9?0:s.lv===8?null:s.n,unit:'天',t:'28 天停下來',low:true,al,same:c&&c.act||undefined,rec:[['會悶的那一階',s.lv===undefined?'':s.lv===0?'休息也悶':s.lv===9?'都不會':s.lv===8?'沒在走，未評估':['慢走','提菜','爬一樓','快走'][s.lv-1]],['情境卡',n4?`分對 ${CADC.filter((q,j)=>s.x[j]===q[1]).length}／4`:'']]}}};

T.AMI={cfg:[['date','nx','下一次確認日','沒有醫囑就留空'],['text','who','誰決定','例如：心臟內科 王醫師']],
 slip:(s,c)=>['抗血小板藥：到了確認日先問，不自己停。下一次確認日：'+(md(c.nx)||'還沒定，回診問心臟科')+(c.who?'，'+c.who:'')],
 prev:{m:[5,12],who:'forget',k:'help'},
 init:()=>({m:[]}),
 ask:s=>!s.d?'這 30 天，哪幾天一整天沒吃到？點那幾天。':s.m.length&&!s.who?'是誰決定的？':s.k===undefined?'牙醫說拔牙前先停這顆藥。您先找誰問？':'做完了。',
 view(s,p,c0){let g=R(0,0,360,250,A3);
  const pt=i=>{const L=150,r=74,per=2*L+2*Math.PI*r;let d=i/30*per;if(d<L)return[105+d,199];d-=L;if(d<Math.PI*r){const t=Math.PI/2-d/r;return[255+r*Math.cos(t),125+r*Math.sin(t)]}d-=Math.PI*r;if(d<L)return[255-d,51];d-=L;const t=-Math.PI/2-d/r;return[105+r*Math.cos(t),125+r*Math.sin(t)]};
  g+=R(17,37,326,176,A,'rx="88"')+R(47,67,266,116,W,'rx="58"');
  for(let i=0;i<30;i++){const[x,y]=pt(i),off=s.m.includes(i+1);g+=B('m',i+1,`第 ${i+1} 天沒吃`,C(x,y,12.5,off?RED:W)+tx(x,y+4.5,off?'×':i+1,12,{f:off?W:I,w:700}))}
  g+=tx(180,104,'最近 30 天',15,{w:700})+tx(180,134,s.m.length?`漏了 ${s.m.length} 天`:'每天都有吃到',22,{w:800,f:s.m.length?RED:A})+tx(180,160,p&&p.m?`上次漏 ${p.m.length} 天`:c0&&c0.nx?'下一次確認日：'+md(c0.nx):'還沒定的話，回診問心臟科',13);
  let c='';
  if(!s.d)c=ROW(BT('d',1,s.m.length?'就這幾天':'每天都有吃',false,'m'));
  else if(s.m.length&&!s.who)c=ROW(BT('who','forget','忘記'),BT('who','self','自己停'),BT('who','out','沒藥了'),BT('who','doc','醫師叫停'));
  else c=ROW(BT('k',0,'照牙醫說的先停',s.k==='no'),BT('k',1,'先不停，問心臟科',s.k&&s.k!=='no'),BT('k',2,'自己減半吃'))+FB(s,'k','對。不管誰叫停，都先問心臟科。','再說一次：先不停，請牙醫聯絡心臟科。');
  return SV(250,g,'抗栓接力棒')+c},
 act(s,a,v){if(a==='m'){s.m=s.m.includes(v)?s.m.filter(x=>x!==v):[...s.m,v].sort((x,y)=>x-y)}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s){const al=s.d&&['self','out'].includes(s.who)?['當天聯絡','抗血小板藥斷了：今天聯絡心臟科，補上藥']:null;return{done:!!s.k&&s.k!=='no',ok:s.k,val:s.d?s.m.filter(()=>s.who!=='doc').length:undefined,unit:'天',t:'30 天裡斷藥',low:true,al,rec:[['沒吃的日子',s.d?(s.m.length?'第 '+s.m.join('、')+' 天':'沒有'):''],['誰決定',({forget:'忘記',self:'自己停',out:'沒藥了',doc:'醫師叫停'})[s.who]||'']]}}};

T.HF={cfg:[['text','kg','今天體重','公斤，沒有體重計就寫沒有（選填）']],
 prev:{n:[0,2,3,5,6],pl:2,w:1,k:'help'},
 init:()=>({n:[],pl:0}),
 ask:s=>!s.d?'這 7 晚，哪幾晚喘醒？點亮那幾扇窗。':!s.p?'枕頭要墊到多高才好睡？':s.k===undefined?'今晚又喘醒了，您會怎麼做？':'做完了。',
 view(s,p){let g=R(0,0,360,300,'var(--night)');
  for(let i=0;i<7;i++){const x=14+i*48,on=s.n.includes(i);g+=B('n',i,`第 ${i+1} 晚喘醒`,R(x,22,44,74,on?'var(--sun)':'var(--night2)','rx="3"')+R(x+20.5,22,3,74,'var(--night)')+R(x,57,44,3,'var(--night)')+tx(x+22,114,'一二三四五六日'[i],14,{f:'#fff'})+(p&&p.n.includes(i)?C(x+22,124,3,'var(--sun)'):''))}
  g+=R(0,262,360,38,'var(--night2)')+R(56,214,262,26,'#fff','rx="6"')+R(56,236,262,26,A)+R(46,170,12,92,A2);
  const n=s.pl;for(let i=0;i<n;i++)g+=R(64,196-i*17,74,19,i%2?'#DDE7F0':'#fff','rx="9"');
  const y=n?205-n*17:212;g+=C(100,y-13,14,'#F0C9A4')+PA(`M112,${y-4} Q170,${Math.min(208,y+8)} 214,212 L316,212 L316,224 L140,224 Z`,A2);
  if(p)g+=PA(`M62,${213-p.pl*17} L226,${213-p.pl*17}`,'none','stroke="#fff" stroke-width="2" stroke-dasharray="5 5"')+tx(231,217-p.pl*17,`上次 ${p.pl} 個`,13,{a:'start',f:'#fff'});
  if(s.d)g+=B('pl',1,'多墊一個',C(326,158,20,'#fff')+tx(326,165,'＋',22,{w:700}))+B('pl',-1,'少墊一個',C(326,196,16,'var(--night2)','stroke="#fff"')+tx(326,202,'－',18,{f:'#fff',w:700}));
  let c='';
  if(!s.d)c=ROW(BT('d',1,s.n.length?`就這 ${s.n.length} 晚`:'每晚都沒有喘醒',false,'m'),BT('sit',1,'整晚只能坐著睡',s.sit,'r'));
  else if(!s.p)c=ROW(BT('p',1,s.pl?`${s.pl} 個枕頭`:'平躺就好',false,'m'));
  else c=ROW(BT('k',1,'當天就打電話',s.k&&s.k!=='no'),BT('k',0,'過幾天再看',s.k==='no'),BT('k',2,'自己多吃利尿劑'))+FB(s,'k','對。喘醒，當天就打電話。','再說一次：喘醒或要多墊枕頭，當天就打電話。');
  return SV(300,g,'七個夜晚')+c},
 act(s,a,v){if(a==='n')s.n=s.n.includes(v)?s.n.filter(x=>x!==v):[...s.n,v];else if(a==='pl')s.pl=Math.max(0,Math.min(5,s.pl+v));else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){const more=p&&s.p&&s.pl>p.pl;const al=s.sit?['急診','整晚只能坐著睡：今天去急診']:more?['當天聯絡','枕頭比上次多，就算喘醒變少也不算進步：當天聯絡']:s.d&&s.n.length?['當天聯絡','還有喘醒：今天聯絡心衰竭團隊']:null;
  return{done:!!s.sit||(!!s.k&&s.k!=='no'),ok:s.k,val:s.d?s.n.length:undefined,unit:'晚',t:'7 晚喘醒',low:true,bad:more,al,rec:[['枕頭',s.p?s.pl+' 個':''],['體重',c&&c.kg?c.kg:'']]}}};

T.STROKE={prev:{f:'first',h:10,n:3,k:'first'},
 init:()=>({n:0}),
 ask:s=>!s.f||s.f==='no'?'早上醒來，他嘴角歪了。您先做什麼？':s.h===undefined?'昨晚 10 點睡前還正常，早上 6 點醒來歪了。撥到最後正常的時間。':s.k==='no'?'醒來才發現，要算哪個時間？再撥一次。':!s.d?'這 7 天，有幾天藥沒順利吃進去？':'做完了。',
 view(s,p){let g=R(0,0,360,270,A3);const lock=!s.f||s.f==='no';
  g+=C(92,132,68,'#F0C9A4')+PA('M26,118 Q30,50 92,56 Q156,50 158,118 Q140,84 92,84 Q44,84 26,118Z',I)+C(68,126,6,I)+PA('M106,128 Q114,133 122,128','none',ln(5))+PA('M62,168 Q88,176 120,160 Q128,170 122,182','none',ln(5,RED))+tx(92,224,'嘴角歪一邊',15,{w:700});
  g+=`<g opacity="${lock?.32:1}">`+C(252,130,84,W,ln(6,A));
  for(let i=1;i<=12;i++){const t=i*Math.PI/6,x=252+66*Math.sin(t),y=130-66*Math.cos(t),on=s.h===i;g+=lock?tx(x,y+5,i,16,{w:700}):B('h',i,`${i} 點`,C(x,y,16,on?A:'transparent')+tx(x,y+5.5,i,16,{w:700,f:on?W:I}))}
  if(s.h){const t=s.h*Math.PI/6;g+=PA(`M252,130 L${252+44*Math.sin(t)},${130-44*Math.cos(t)}`,'none',ln(7,A))}g+=C(252,130,7,A)+'</g>';
  if(lock)g+=R(228,112,48,40,I,'rx="5"')+PA('M238,112 v-12 a14,14 0 0 1 28,0 v12','none',ln(6))+tx(252,137,'119',14,{f:W,w:800});
  else g+=tx(252,240,s.h?`最後正常：${s.h} 點`:'時鐘打開了',15,{w:700});
  let c='';
  if(lock)c=ROW(BT('f',1,'打 119',false,'r'),BT('f',0,'餵水餵藥',false),BT('f',2,'等他再睡一下',false))+FB(s,'f','','再想一次：第一步是打 119，不餵東西。');
  else if(s.k&&s.k!=='no')c=(s.k==='help'?FB(s,'k','對，是睡前最後看到他正常的 10 點。',''):'<p class="fb ok">對，10 點。告訴救護人員這個時間。</p>')+ROW(...[0,1,2,3,4,5,6,7].map(i=>BT('n',i,i+' 天',s.d&&s.n===i)));
  else if(s.k==='no')c='<p class="fb no">6 點是發現的時間。要撥到睡前最後看到他正常的時間。</p>';
  return SV(270,g,'最後正常鐘')+c},
 act(s,a,v){if(a==='f')ANS(s,'f',v===1);else if(a==='h'){s.h=v;ANS(s,'k',v===10)}else{s.n=v;s.d=1}},
 read(s){const o=s.f==='first'&&s.k==='first'?'first':s.k&&s.k!=='no'?'help':s.k||(s.f==='no'?'no':undefined);const al=s.d&&s.n?['當天聯絡','藥沒順利吃進去：當天請語言治療或醫師看，不自己磨粉']:null;return{done:!!s.d,ok:o,val:s.d?s.n:undefined,unit:'天',t:'7 天吃藥受阻',low:true,al,rec:[['先打 119',OKT[s.f]||''],['最後正常時間',OKT[s.k]||'']]}}};

T.TBI={prev:{a:'first',b:'first',p:1},pc:{ty:'預防',rd:'2027-01-02',who:'神經外科'},
 cfg:[['opt','ty','這顆抗癲癇藥是',['預防','治療','還不確定','沒吃']],['date','rd','哪天要決定停或續'],['opt','who','誰決定停或續',['神經外科','神經內科','急診','復健科']]],
 need:c=>c.ty?'':'先選這顆抗癲癇藥是做什麼用的',
 slip:(s,c)=>c.ty==='沒吃'?[]:c.rd&&c.who?[`抗癲癇藥：${md(c.rd)} 要拿到 ${c.who} 醫師的決定。沒拿到前照吃，不自己停。`]:['抗癲癇藥：還沒定日期，藥師會聯絡。沒拿到決定前照吃，不自己停。'],
 init:()=>({}),
 noT:c=>c.ty==='還不確定'||(c.ty!=='沒吃'&&(!c.rd||!c.who)),
 ask(s,p,c){if(c.ty==='沒吃')return okA(s.e)?'做完了。':'他一直睡、越來越難叫醒。您會？';if(this.noT(c))return'票上沒有日期，今天就要問到答案。';if(this.ret(p,c)&&s.dec===undefined)return'約好的日子到了。醫師決定了嗎？現在怎麼吃？';return!okA(s.a)?'請指出來：哪一天要有答案？':!okA(s.b)?'誰決定停或續？指給我看。':!s.p?'還沒接到決定前，您會怎麼做？':'做完了。'},
 ret:(p,c)=>!!p&&!!c.rd&&c.rd<=(c._t||'9999'),
 view(s,p,c){let g=R(0,0,360,250,A3);const no=this.noT(c),n=c.ty==='沒吃'?'傷後注意':{'預防':'預防票','治療':'治療票','還不確定':'還沒確定'}[c.ty]||'覆核車票',ret=this.ret(p,c)&&s.dec===undefined;
  g+=PA('M22,34 H338 V104 A14,14 0 0 0 338,132 V206 H22 V132 A14,14 0 0 0 22,104Z',W)+R(22,34,316,42,A)+tx(40,62,n,20,{a:'start',f:W,w:800})+tx(322,61,'抗癲癇藥',15,{a:'end',f:W})+PA('M44,118 H316','none','stroke="var(--sh)" stroke-width="2" stroke-dasharray="4 6"');
  if(c.ty==='沒吃')g+=tx(180,108,'受傷後 24 小時要有大人陪',18,{w:800})+tx(180,154,'難叫醒、抽搐、一直吐都要就醫',16,{w:700});
  else{const F=[['今天',md(c._t),40,84],['決定日',c.rd?md(c.rd):'空白',182,84],['這顆藥','照原來的吃',40,128],['誰決定',c.who?c.who+'醫師':'空白',182,128]];
  F.forEach(([t,v,x,y],i)=>{const hit=(i===1&&okA(s.a))||(i===3&&okA(s.b));const q=R(x-8,y,i%2?158:136,i<2?32:42,hit?A2:'transparent','rx="4"')+tx(x,y+13,t,12,{a:'start',f:hit?I:'var(--mut)'})+tx(x,y+30,v,15.5,{a:'start',w:700});g+=!no&&!s.p&&!ret?B('f',i,t+v,q):q})}
  g+=tx(180,194,'難叫醒、抽搐、手腳沒力，打 119',15,{w:700,f:RED});
  if(s.p===1)g+=C(180,34,13,A3)+tx(180,232,'剪好票了，等醫師的決定',15,{w:700,f:A});
  let h='';if(c.ty==='沒吃')h=ROW(BT('e',1,'打 119',okA(s.e)),BT('e',0,'讓他多睡一下',s.e==='no'))+FB(s,'e','對。越來越難叫醒，馬上打 119。','再說一次：越來越難叫醒或抽搐，馬上打 119。');
  else if(no)h='<p class="fb no">先照原來的吃。藥師今天聯絡，拿到日期和決定的人。</p>';
  else if(ret)h=ROW(BT('dec',1,'醫師說停，已經停了'),BT('dec',2,'醫師說續，還在吃'))+ROW(BT('dec',3,'決定了，但吃法不一樣'),BT('dec',0,'還沒有人決定'));
  else if(okA(s.a)&&okA(s.b))h=ROW(...mix([BT('p',1,'照吃，等決定',s.p===1),BT('p',0,'到那天自己停',s.p===0),BT('p',2,'一直吃舊藥',s.p===2)],3))+(s.p===0||s.p===2?'<p class="fb no">那天是拿答案的日子，停或續由醫師說。再選一次。</p>':'');
  else h=(s.a==='no'&&!s.b)||s.b==='no'?'<p class="fb no">再找一次。看票上右邊那一欄。</p>':'<p class="hint">直接點票上的字</p>';
  return SV(250,g,'覆核車票')+h},
 act(s,a,v){if(a==='f'){if(!okA(s.a))ANS(s,'a',v===1);else ANS(s,'b',v===3)}else if(a==='e')ANS(s,'e',v===1);else if(a==='p'){if(v!==1)s.pe=1;s.p=v}else s[a]=v},
 read(s,p,c){const no=this.noT(c),x=c.ty==='沒吃',fin=x?okA(s.e):no||s.p===1,o=x?s.e:no?undefined:s.a==='first'&&s.b==='first'&&s.p===1&&!s.pe?'first':s.p===1?'help':s.a?'no':undefined;
  const v=x?null:s.dec!==undefined?(s.dec===1||s.dec===2?1:0):undefined;
  return{done:fin,ok:o,val:v===undefined?(fin?null:undefined):v,unit:'',t:'覆核日有答案且照做',yn:['還沒有，或沒照做','有答案，也照做'],same:c.ty,goal:c.ty==='預防'&&!no?1:undefined,
  al:no?['當天聯絡','不知道誰決定停藥或哪一天：藥師今天聯絡神經外科']:s.dec===0?['當天聯絡','約定日到了還沒有人決定：今天聯絡醫師']:s.dec===3?['當天聯絡','實際吃法和醫師決定不同：今天聯絡醫師']:null,rec:[['票種',c.ty||''],['覆核日',c.ty!=='沒吃'&&c.rd?c.rd+'｜'+(c.who||''):''],['醫師的決定',s.dec===undefined?'':['還沒有','停，已停','續，照吃','決定了，吃法不同'][s.dec]]]}}};

T.DEMENTIA={cfg:[['opt','pt','有用失智貼片嗎',['有','沒有']],['text','nm','今天給藥的人','例如：女兒、看護（選填）']],
 prev:{k:'help',fl:1,n:2,u:1},
 init:()=>({n:0,u:0}),
 ask:(s,p,c)=>c&&c.pt==='有'&&s.pp===undefined?'最近有沒有停貼超過 3 天？':s.pp===1?'先停在這裡，今天聯絡醫師。':s.k===undefined||s.k==='no'?'現在換您接手，是晚餐時間。這一餐給過了嗎？':!s.fl?'看著他吞下去了。現在翻哪一塊？':!s.d?'這 7 天，重複給或不確定，各幾次？':'做完了。',
 view(s,p,cc){let g=R(0,0,360,290,A3)+R(34,12,292,278,W,'rx="10"')+R(34,12,292,60,A2,'rx="10"')+R(304,86,8,90,SH,'rx="4"')+tx(56,50,'今天的藥，看著吞下去才翻',16,{a:'start',w:700});
  const M=[['早餐','小美 7:40',1],['午餐','阿明 12:10',1],['晚餐',s.fl?'您 18:05':'還沒',s.fl?1:0],['睡前','還沒',0]];
  M.forEach(([t,w,on],i)=>{const x=i%2?176:56,y=i<2?88:186;const q=R(x+3,y+4,112,86,SH,'rx="8"')+R(x,y,112,86,on?A:'#F4F1EA',`rx="8" ${on?'':'stroke="var(--sh)" stroke-width="2"'}`)+tx(x+56,y+34,t,18,{w:800,f:on?W:I})+tx(x+56,y+62,w,14,{f:on?W:'var(--mut)'});g+=s.k&&s.k!=='no'&&!s.fl?B('fl',i,t+w,q):q});
  let c='';
  if(cc&&cc.pt==='有'&&s.pp!==0)c=ROW(BT('pp',0,'沒有停',false,'m'),BT('pp',1,'停超過 3 天',s.pp===1,'r'))+(s.pp===1?'<p class="fb no">先不要貼回原來的劑量。今天聯絡醫師，從低劑量重新開始。</p>':'');
  else if(s.k===undefined||s.k==='no')c=ROW(BT('k',1,'還沒給'),BT('k',0,'給過了'),BT('k',2,'看不出來，先補一次'))+FB(s,'k','','先看冰箱上那一塊，再回答。看不出來時不要補，先打電話問。');
  else if(!s.fl)c=s.fe?'<p class="fb no">翻現在這一餐的那一塊。</p>':'<p class="hint">直接點磁鐵</p>';
  else c=RG('n',0,7,1,s.n,'重複給',' 次')+RG('u',0,7,1,s.u,'不確定給過沒',' 次')+ROW(BT('d',1,s.n+s.u?`合計 ${s.n+s.u} 次`:'都沒有',s.d,'m'));
  return SV(290,g,'交班磁鐵')+c},
 act(s,a,v){if(a==='k')ANS(s,'k',v===1);else if(a==='fl'){if(v===2)s.fl=1;else s.fe=1}else s[a]=v},
 read(s){const n=s.n+s.u;return{done:!!s.d||s.pp===1,ok:s.k==='first'&&s.fe?'help':s.k,val:s.d?n:undefined,unit:'次',t:'7 天重複或不確定',low:true,al:s.pp===1?['當天聯絡','失智貼片停貼超過 3 天：不貼回原劑量，今天聯絡醫師']:s.d&&n?['當天聯絡','有重複或不確定：先不補藥，今天問清楚哪一顆']:null,rec:[['重複／不確定',s.d?`${s.n}／${s.u}`:'']]}}};
/* 呼吸、腎與代謝 */
const ST28=Array.from({length:28},(_,i)=>[24+(i%7)*52+((i*37)%17)-8,26+Math.floor(i/7)*36+((i*53)%13)-6]);
const ASD={'定量噴霧':['搖一搖','先吐氣','含緊','按下同時慢慢吸','憋氣約 10 秒','漱口（含類固醇的藥）'],'噴霧加儲霧艙':['搖一搖','接緊儲霧艙','面罩貼緊或含緊','按一下，慢慢吸','再吸幾口或憋氣','漱口或擦臉（含類固醇的藥）'],'乾粉':['裝好這一劑','先吐氣，不對著它吹','含緊','用力快快吸','憋氣約 10 秒','漱口（含類固醇的藥）'],'軟霧':['轉半圈','打開蓋子','先吐氣','含緊','按下同時慢慢吸','憋氣約 10 秒']};
T.ASTHMA={prev:{d:1,n:9,st:4,k:'help'},pc:{dv:'定量噴霧'},
 cfg:[['opt','dv','今天帶哪一種吸入器',Object.keys(ASD)],['opt','pl','緩解藥方案',['SABA','AIR','MART','不確定']]],
 c0:x=>{const t=x.dev||'';return/SPACER/i.test(t)?{dv:'噴霧加儲霧艙'}:/MDI/i.test(t)?{dv:'定量噴霧'}:/DPI|TURBU|ELLIPTA|DISKUS|ACCU|BREEZ|HANDI/i.test(t)?{dv:'乾粉'}:/SMI|RESPIMAT/i.test(t)?{dv:'軟霧'}:{}},
 init:()=>({n:undefined}),
 ask:s=>!s.d?'過去 4 週，有幾晚喘醒或咳醒？拉到那個數字。':s.st===undefined?'拿出您的吸入器，做一次給我看。':s.k===undefined?'吸了，還是喘到說不出話。您會？':'做完了。',
 view(s,p,c){const n=s.n??0,S=ASD[c.dv]||ASD['定量噴霧'];let g=R(0,0,360,260,'var(--night)');
  ST28.forEach(([x,y],i)=>{g+=i<n?C(x,y,11,'var(--sun)')+C(x+5,y-3,9,'var(--night)'):C(x,y,2,'#8FA3C4')});
  g+=PA('M0,214 Q90,176 180,206 T360,190 V260 H0Z','var(--night2)')+R(140,178,80,60,A)+PA('M128,180 L180,146 L232,180Z',A2)+R(166,196,28,24,n?'var(--sun)':'var(--night)');
  g+=tx(56,238,`${n} 晚`,24,{f:'#fff',w:800})+(p&&p.n!==undefined?tx(300,238,`上次 ${p.n} 晚`,15,{f:'#fff'}):'');
  let h='';
  if(!s.d)h=RG('n',0,28,1,n,'喘醒的晚數',' 晚')+ROW(BT('d',1,`就是 ${n} 晚`,false,'m'))+(p&&n<p.n?'<p class="hint">固定用的藥繼續吸，要減藥先問醫師。</p>':'');
  else if(s.st===undefined)h=(p&&p.stx?`<p class="hint">上次卡在「${X(p.stx)}」，這次先看這一步</p>`:'<p class="hint">藥師看他做，點出卡住的那一步。各廠牌步驟照該藥仿單。</p>')+`<div class="film">${S.map((t,i)=>BT('st',i,t,false)).join('')}</div>`+ROW(BT('st',9,'每一步都做到',false,'m'),BT('st',8,'今天沒帶'));
  else h=(s.st===8?'<p class="fb no">沒帶吸入器，步驟記「未評估」。下次請帶來。</p>':`<p class="fb ${s.st===9?'ok':'no'}">${s.st===9?'每一步都做到。':'記下：卡在「'+X(s.stx)+'」。改這一步，再做一次。'}</p>`)+ROW(BT('k',1,'打 119',okA(s.k)),BT('k',0,'吸到一天的上限再說',s.k==='no'),BT('k',2,'坐著等它好'))+FB(s,'k','對。說不出話就打 119，不用等。','再說一次：說不出話或越來越喘，馬上打 119，不必吸到上限。');
  return SV(260,g,'夜醒月亮')+h},
 act(s,a,v,p,c){if(a==='k')ANS(s,'k',v===1);else{s[a]=v;if(a==='st')s.stx=v<8?(ASD[c.dv]||ASD['定量噴霧'])[v]:''}},
 fill:s=>{s.n=s.n??0},
 read(s,p,c){const o=s.st===undefined?undefined:s.st>=8&&s.k==='first'?'first':okA(s.k)?'help':s.k;return{done:okA(s.k),ok:o,val:s.d?(s.n??0):undefined,unit:'晚',t:'4 週喘醒',low:true,same:c.pl||undefined,stuck:s.stx||'',al:s.d&&s.n?['轉介','夜裡還會喘醒：請醫師看控制藥夠不夠']:null,rec:[['吸入器',s.st===undefined?'':(c.dv?c.dv+'：':'')+(s.st===9?'每一步都做到':s.st===8?'沒帶，未評估':'卡在「'+s.stx+'」')]]}}};

const RT=[[40,226],[72,200],[112,196],[150,180],[160,146],[132,118],[146,86],[190,78],[232,92],[268,74],[312,52]];
T.COPD={cfg:[['opt','rt','走哪一段路（每次同一段）',['家到市場','家到公園','家到樓下','病房到走廊底']],['opt','st','現在狀況',['穩定','剛惡化或剛出院']]],
 prev:{m:[2,4,6,8],k:'first'},
 init:()=>({m:[]}),
 ask:(s,p,c)=>!s.d?`平常走「${c&&c.rt||'家到市場'}」，在哪裡要停下來喘？點那幾個地方。`:s.sl===undefined&&p&&s.d===1?'走得比上次慢嗎？':s.k===undefined?'今天只有痰變黃，其他還好。您會？':'做完了。',
 view(s,p,c0){const rt=(c0&&c0.rt||'家到市場').split('到');let g=R(0,0,360,260,A3)+PA('M0,150 Q80,120 60,60 T120,0 H0Z',A2)+PA('M220,260 Q240,180 360,170 V260Z',A2);
  g+=PA('M'+RT.map(r=>r.join(',')).join(' L'),'none',ln(26,W))+PA('M'+RT.map(r=>r.join(',')).join(' L'),'none','stroke="var(--sh)" stroke-width="2" stroke-dasharray="7 8"');
  g+=PA('M14,226 L40,204 L66,226 V252 H14Z',I)+R(32,234,14,18,'var(--sun)')+PA('M286,20 H344 L350,38 H280Z',RED)+R(286,38,58,26,W)+tx(315,57,rt[1],14,{w:700})+tx(40,222,rt[0],13,{w:700,f:W});
  for(let i=1;i<10;i++){const[x,y]=RT[i],on=s.m.includes(i),was=p&&p.m.includes(i);g+=B('m',i,'在第 '+i+' 個路口停',C(x,y,17,on?A:W,`stroke="${was?A:'var(--sh)'}" stroke-width="${was?3:1.5}" ${was&&!on?'stroke-dasharray="4 4"':''}`)+(on?tx(x,y+6,s.m.indexOf(i)+1,17,{f:W,w:800}):''))}
  g+=tx(40,30,`停 ${s.m.length} 次`,22,{a:'start',w:800})+(p?tx(40,50,`上次 ${p.m.length} 次（虛線）`,13,{a:'start'}):'');
  let c=!s.d?ROW(BT('d',1,s.m.length?`停 ${s.m.length} 次`:'一路沒停',false,'m'),BT('d',2,'這陣子沒走這段路')):s.sl===undefined&&p&&s.d===1?ROW(BT('sl',0,'差不多，或更快'),BT('sl',1,'比上次慢')):ROW(BT('k',1,'今天就打電話',s.k&&s.k!=='no'),BT('k',0,'再看幾天',s.k==='no'),BT('k',2,'等三樣都有再打'))+FB(s,'k','對。更喘、痰變多、痰變色，有一樣就打。','再說一次：三樣裡有一樣，當天就打電話。');
  return SV(260,g,'停步地圖')+c},
 act(s,a,v){if(a==='m')s.m=s.m.includes(v)?s.m.filter(x=>x!==v):[...s.m,v].sort((x,y)=>x-y);else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){return{done:okA(s.k),ok:s.k,val:s.d===1?(c.st==='剛惡化或剛出院'?null:s.m.length):s.d===2?null:undefined,unit:'次',t:'同一段路停',low:true,same:c.rt||'家到市場',bad:s.sl===1,al:null,rec:[['路線',c.rt||'家到市場'],['比上次慢',s.sl===1?'是':''],['停幾次',s.d===1?s.m.length+' 次'+(c.st==='剛惡化或剛出院'?'（剛惡化，不當起點）':''):''],['第一次停的位置',s.d&&s.m.length?'第 '+s.m[0]+' 個路口':'']]}}};

const AKZ=['等決定','可以吃回來','以後不要吃'];
T.AKD={prev:{z:{0:0,1:2,2:0},dg:0,e:1,k:'help'},pc:{d:[{n:'血壓藥',z:'等決定'},{n:'止痛藥',z:'以後不要吃'},{n:'利尿劑',z:'等決定'}],rd:'2027-01-09',who:'腎臟科'},
 cfg:[['rows','d','停掉的藥（最多 3 顆，照醫師的決定選）',3,[['text','n','藥名'],['opt','z','',AKZ]]],['date','rd','哪天要決定吃不吃回來'],['text','who','誰決定','例如：腎臟科 王醫師']],
 rs:c=>(c.d||[]).filter(x=>x&&x.n&&x.z).slice(0,3),
 need(c){return this.rs(c).length?'':'先填停掉的藥，選好現在是哪一格'},
 slip(s,c){return this.rs(c).map(x=>`${x.n}：${x.z}${x.z==='等決定'?`，${md(c.rd)||'日期由藥師再通知'}${c.who?'，'+c.who:''}`:''}`)},
 init:()=>({z:{},sel:0}),
 ask(s,p,c){const n=this.rs(c).length;return s.dg===undefined?'先看：叫不醒、喘不過氣，或尿變很少？':s.dg?'先處理，不練習。':Object.keys(s.z).length<n?'停掉的藥，各停進哪一格？先點藥，再點格子。':s.k===undefined?`過了${md(c.rd)||'約定的日子'}，還沒有人通知您。您會？`:'做完了。'},
 view(s,p,c){const D=this.rs(c),n=D.length;let g=R(0,0,360,300,'#59636E');const Z=[['等決定',md(c.rd)||'日期再通知',A2],['可以吃回來','醫師說好了',W],['以後不要吃','醫師決定的',W]];
  Z.forEach(([t,u,f],i)=>{const x=8+i*117;g+=B('to',i,'停進'+t,R(x,10,110,170,'transparent','stroke="#fff" stroke-width="3"')+R(x,10,110,46,i===2?RED:i===1?'#fff':'var(--sun)')+tx(x+55,30,t,16,{w:800,f:i===2?'#fff':'#14263A'})+tx(x+55,48,u,12.5,{f:i===2?'#fff':'#14263A'}))});
  const cnt=[0,0,0];
  D.forEach((d,i)=>{const z=s.z[i];let x,y;if(z===undefined){x=16+i*117;y=222}else{x=14+z*117;y=62+cnt[z]++*38}const on=s.sel===i&&z===undefined;
   g+=B('sel',i,d.n,R(x,y,98,34,on?A:'#fff',`rx="10" stroke="${on?'#fff':A}" stroke-width="2"`)+tx(x+49,y+23,cl(d.n,7),d.n.length>5?12.5:15,{w:700,f:on?'#fff':'#14263A'}))});
  if(Object.keys(s.z).length<n)g+=tx(180,288,'先停掉的藥',14,{f:'#fff'});else g+=tx(180,240,s.e?'有放錯過，已改對':'都停對了',20,{f:'#fff',w:800})+tx(180,266,c.who?cl(c.who,14)+' 決定':'卡片上寫著日期和電話',14,{f:'#fff'});
  let h='';if(s.dg===undefined)h=ROW(BT('dg',0,'都沒有',false,'m'),BT('dg',1,'叫不醒或喘',false,'r'),BT('dg',2,'尿變很少',false,'r'));
  else if(!s.dg){h=s.bad?`<p class="fb no">這一顆現在是「${X(D[s.bad-1].z)}」，再放一次。</p>`:'';
  if(Object.keys(s.z).length===n)h=ROW(...mix([BT('k',1,'打卡片上的電話',okA(s.k)),BT('k',0,'自己先吃回來',s.k==='no'),BT('k',2,'繼續等')],5))+FB(s,'k','對。過了約定日，沒人通知就打。','再說一次：不自己吃回來，也不乾等，打卡片上的電話。')}
  return SV(300,g,'停藥停車格')+h},
 act(s,a,v,p,c){const D=this.rs(c);if(a==='sel'){if(s.z[v]===undefined)s.sel=v}else if(a==='to'){if(s.dg!==0||s.sel===undefined||s.z[s.sel]!==undefined||!D[s.sel])return;if(AKZ[v]===D[s.sel].z){s.z[s.sel]=v;s.bad=0;s.sel=D.findIndex((x,i)=>s.z[i]===undefined);if(s.sel<0)s.sel=undefined}else{s.e=1;s.bad=s.sel+1}}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){const D=this.rs(c),n=D.length,f=n>0&&Object.keys(s.z).length===n,w=D.filter(x=>x.z==='等決定').length;return{done:!!s.dg||f&&okA(s.k),ok:f&&s.k?(s.e&&s.k==='first'?'help':s.k):undefined,val:f?n-w:undefined,unit:'顆',t:'已有答案的停藥',den:n,
  al:s.dg===1?['119','叫不醒或喘不過氣：現在打 119']:s.dg===2?['急診','尿變很少：今天去急診']:f&&w?['當天聯絡',`${w} 顆還在等醫師決定${c.rd?'，約定 '+md(c.rd):''}：過期隔天要追`]:null,rec:[['停車格',D.map(x=>x.n+' '+x.z).join('、')],['約定',c.rd?c.rd+'｜'+(c.who||''):'']]}}};

const BOX=[['頭痛藥','乙醯胺酚',1],['消炎止痛','布洛芬',0],['感冒藥','綜合成分',0],['痠痛貼布','消炎成分',0],['草藥粉','說不清楚',0],['胃藥','制酸',1]];
T.CKD={prev:{b:1,k:'no',dd:4},
 init:()=>({}),
 ask:s=>s.b===undefined?'身體痛的時候，您會拿哪一盒？':s.k===undefined||s.k==='no'?'走到櫃台了。您第一句會說什麼？':s.dd===undefined?'過去 7 天，這種藥吃了幾天？':'做完了。',
 view(s,p){let g=R(0,0,360,260,A3)+R(0,118,360,8,I)+R(0,196,360,64,A);
  BOX.forEach(([t,u,ok],i)=>{const x=10+i%6*57.5,on=s.b===i,op=on&&s.k&&s.k!=='no';g+=B('b',i,t,R(x,on?28:42,52,on?90:76,[W,'#F6C9BE','#CFE3EE','#DDE8C8','#E6D7BC','#E4DAF0'][i],`stroke="${on?A:I}" stroke-width="${on?4:1.5}"`)+tx(x+26,on?62:72,t.slice(0,2),15,{w:800,f:'#14263A'})+tx(x+26,on?82:92,t.slice(2),15,{w:800,f:'#14263A'})+(p&&p.b===i?tx(x+26,140,'上次',13,{w:700}):''))});
  g+=man(90,214,I,1)+man(300,214,A2,1)+R(200,182,160,34,W,ln(2));
  if(s.k&&s.k!=='no')g+=R(112,146,176,38,W,'rx="8" '+ln(2))+tx(200,170,'我有腎臟病，可以吃嗎？',14.5,{w:700});
  if(s.b!==undefined&&s.k&&s.k!=='no'){const o=BOX[s.b][2];g+=tx(180,242,o?`${BOX[s.b][1]}：照藥師說的天數`:`${BOX[s.b][1]}：先不要吃`,18,{w:800,f:W})}
  let c='';if(s.b!==undefined&&(s.k===undefined||s.k==='no'))c=ROW(BT('k',0,'我要買這盒'),BT('k',1,'我有腎臟病，這個可以吃嗎？'),BT('k',2,'哪個最有效？'))+FB(s,'k','','先說「我有腎臟病」，再問能不能吃。');
  else if(s.b!==undefined)c=ROW(...[0,1,2,3,4,5,6,7].map(i=>BT('dd',i,i+' 天',s.dd===i)));else c=ROW(BT('b',9,'都不吃，或只吃問過的'));
  return SV(260,g,'買藥關卡')+c},
 act(s,a,v){if(a==='k')ANS(s,'k',v===1);else if(a==='b'){s.b=v===9?0:v;delete s.k;delete s.dd}else s[a]=v},
 read(s){const nsaid=s.b!==undefined&&!BOX[s.b][2];return{done:s.dd!==undefined,ok:s.k,val:s.dd===undefined?undefined:nsaid?s.dd:0,unit:'天',t:'7 天吃傷腎止痛藥',low:true,al:nsaid&&s.dd?['當天聯絡','查成分；處方來的先聯絡開藥醫師，不叫病人自己停']:null,rec:[['拿的是',s.b===undefined?'':BOX[s.b][0]]]}}};

T.DM={c0:x=>x.drugs.some(d=>/^A10BF|^A10BD17/.test(d.atc))?{ac:1}:{},
 prev:{r:['help','first'],n:2,who:0},
 init:()=>({i:0,r:[],w:undefined}),
 ask:s=>s.who===undefined?'今天誰來練？':s.i===0?'他滿頭大汗，搖他、叫他，都沒反應。開哪一扇門？':s.i===1?'他發抖、冒冷汗，但會回答，也吞得下。開哪一扇門？':s.n===undefined?'過去 30 天，低血糖要別人幫忙有幾次？':s.lo===undefined?'血糖有沒有低於 54？幾次？':'做完了。',
 view(s,p,cc){const ac=s.ac||(cc&&cc.ac&&s.ac!==0);let g=R(0,0,360,280,A3)+R(0,232,360,48,A2);const awake=s.i>=1;
  g+=C(60,150,34,'#F0C9A4')+PA('M30,142 Q34,108 62,110 Q92,110 92,142 Q76,126 60,128 Q40,126 30,142Z',I)+(awake?C(49,150,4,I)+C(71,150,4,I)+PA('M50,167 Q60,173 70,167','none',ln(3)):PA('M43,151 h11 M66,151 h11 M52,168 h16','none',ln(3)))+PA('M22,232 Q24,186 60,186 Q96,186 98,232Z',A)+[[24,122],[98,128],[18,146]].map(([x,y])=>PA(`M${x},${y} q-5,9 0,12 q5,-3 0,-12`,'#4C9BD6')).join('');
  const D=[[126,'給糖',W,1],[240,'打 119',RED,0]];
  D.forEach(([x,t,f,v])=>{const op=s.open===v;g+=B('door',v,t+'的門',R(x,54,104,178,I)+R(x+5,59,94,173,op?'var(--sun)':f)+(op?PA(`M${x+5},59 L${x+34},74 V226 L${x+5},232Z`,f===W?'#D5DEE6':RED):C(x+86,152,5,f===W?I:W))+tx(x+52,108,t,22,{w:800,f:op||f===W?'#14263A':W})+(v?tx(x+52,136,ac?'只用葡萄糖':'糖 15 公克',14,{f:'#14263A'}):tx(x+52,136,'嘴巴不放東西',13.5,{f:op?'#14263A':W})))});
  g+=tx(60,258,awake?'叫得醒、吞得下':'叫不醒',16,{w:700});
  let c='';if(s.who===undefined)c=ROW(BT('who',0,'家人'),BT('who',1,'本人'),BT('who',2,'家人沒來，只有本人'))+ROW(BT('ac',ac?0:1,'有吃 acarbose（只用葡萄糖）',!!ac));
  else if(s.i<2)c=(s.err?`<p class="fb no">${s.i===0?'叫不醒，就先打 119。蜂蜜、果汁都不要放進嘴巴。':'叫得醒又吞得下，先給糖，約 15 分鐘再量。'}</p>`:s.i===1?'<p class="fb ok">對，先打 119。再練另一種情況。</p>':'<p class="hint">直接點門</p>');
  else if(s.n===undefined)c=ROW(...[0,1,2,3,4].map(i=>BT('n',i,i===4?'4 次以上':i+' 次',s.n===i)));
  else c=ROW(...[0,1,2,3,4].map(i=>BT('lo',i,i===4?'4 次以上':i+' 次',s.lo===i)),BT('lo',9,'沒有量',s.lo===9))+(s.lo!==undefined?'<p class="hint">嘴巴不放東西、側躺、等救護車。</p>':'');
  return SV(280,g,'兩扇門')+c},
 act(s,a,v){if(a==='door'){if(s.i>1||s.who===undefined)return;const ok=v===(s.i===0?0:1);if(ok){s.r[s.i]=s.err?'help':'first';s.err=0;s.open=v;s.i++;}else s.err=1}else{s[a]=v;if(a==='n')s.open=undefined}},
 read(s){return{done:s.lo!==undefined,ok:s.i<2?(s.err?'no':undefined):s.r[0]==='first'&&s.r[1]==='first'?'first':'help',val:s.n,unit:'次',t:'30 天要別人幫忙的低血糖',low:true,al:s.n?['當天聯絡','有要別人幫忙的低血糖：當天請醫師檢討降血糖藥']:s.lo>0&&s.lo<9?['當天聯絡','血糖低於 54：請醫師檢討降血糖藥']:null,rec:[['誰練的',['家人','本人','本人（家人未教）'][s.who]||''],['119 門',OKT[s.r[0]]||''],['低於 54',s.lo===undefined?'':s.lo===9?'沒有量':s.lo+' 次']]}}};
/* 癌症 */
T.HNC={cfg:[['opt','r','醫囑可以走的路',['嘴巴','管子','兩條都有']]],
 need:c=>c.r?'':'先選醫囑可以走的路',
 prev:{r:0,q:3,n:4,k:'first'},
 init:(p,c)=>({q:4,r:c&&c.r==='管子'?1:0}),
 ask:s=>!s.qd?(s.r===1?'醫師說的量，今天灌得進幾格？點掉灌不進的。':'跟治療前的平常比，現在一盤吃得下幾格？點掉吃不下的。'):s.n===undefined?'這 7 天，有幾包藥沒進去？':s.k===undefined?'這包藥太大顆，吞不下。您會先？':'做完了。',
 view(s,p){let g=R(0,0,360,270,A3)+PA('M60,262 V214 Q24,196 26,140 Q24,58 96,40 Q160,30 176,84 L190,122 L176,132 L178,160 Q178,176 160,178 H138 V262Z','#F0C9A4')+PA('M26,140 Q14,52 92,34 Q150,24 172,70 Q120,62 96,96 Q92,130 70,150 Q44,160 26,140Z',I);
  g+=PA('M190,150 H150 Q112,150 112,190 V262','none',`stroke="${s.r===0?A:'#fff'}" stroke-width="12" stroke-linecap="round" ${s.r===0?'':'opacity=".55"'}`)+PA('M196,116 Q150,104 124,130 Q98,160 98,262','none',`stroke="${s.r===1?A:'#fff'}" stroke-width="5" stroke-linecap="round" ${s.r===1?'':'opacity=".55"'}`);
  g+=C(272,132,72,W,ln(2,'var(--sh)'));
  for(let i=0;i<4;i++){const a0=i*Math.PI/2-Math.PI/2,a1=a0+Math.PI/2,P=a=>`${272+58*Math.cos(a)},${132+58*Math.sin(a)}`,on=i<s.q;g+=B('q',i,`第 ${i+1} 格`,PA(`M272,132 L${P(a0)} A58,58 0 0 1 ${P(a1)}Z`,on?A2:'#fff','stroke="var(--sh)" stroke-width="2"')+(on?[[.35,24],[.6,40],[.42,46]].map(([t,r])=>C(272+r*Math.cos(a0+t*1.57+.2),132+r*Math.sin(a0+t*1.57+.2),5,A)).join(''):''))}
  g+=tx(272,226,s.r===1?`灌進醫囑量的 ${s.q*25}%`:`剩平常的 ${['沒有','四分之一','一半','四分之三','全部'][s.q]}`,16,{w:800,f:s.q<=2?RED:I})+(p?tx(272,248,`上次 ${p.q} 格`,13):'');
  let c='';if(!s.qd)c=ROW(BT('qd',1,'就這樣',false,'m'));
  else if(s.n===undefined)c=ROW(...[0,1,2,3,4,5].map(i=>BT('n',i,i===5?'5 包以上':i+' 包',false)));
  else c=ROW(BT('k',1,'不磨，先打電話問',s.k&&s.k!=='no'),BT('k',0,'自己磨粉',s.k==='no'),BT('k',2,'硬吞'))+FB(s,'k','對。有些藥磨了會出事，先問。','再說一次：不自己磨、不硬吞，先打電話問。');
  return SV(270,g,'這一口怎麼走')+c},
 act(s,a,v){if(a==='q')s.q=v<s.q?v:v+1;else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){return{done:okA(s.k),ok:s.k,same:c&&c.r,val:s.n,unit:'包',t:'7 天沒進去的藥',low:true,al:s.qd&&s.q<=2?['當天聯絡','吃的量剩平常一半以下：今天聯絡營養師與治療團隊']:null,rec:[['走哪條路',c&&c.r||''],['吃的量',s.qd?`${s.r===1?'醫囑量':'平常'}的 ${s.q}/4`:'']]}}};

T.LUNGCA={cfg:[['opt','io','3 年內打過免疫治療',['有','沒有','不清楚']],['text','dn','正在用的藥','例如：osimertinib（選填）']],
 c0:x=>{const d=x.drugs.find(d=>/^L01/.test(d.atc));return d?{dn:d.brand}:{}},
 slip:(s,c)=>[...(c.io==='有'?['打過免疫治療，看病或打電話時先說']:[]),'我在用的藥：'+(c.dn||'＿＿＿＿＿＿'),'最後一次用藥：＿＿月＿＿日　哪天開始不舒服：＿＿月＿＿日'],
 prev:{b:0,x:{0:1,1:0,2:1},ph:1,d:2},
 init:()=>({x:{}}),
 ask:(s,p)=>s.b===undefined?'先問一題：現在講話會喘嗎？':s.b===0&&p&&s.on===undefined?'上次之後，有新的喘、咳或發燒嗎？哪一天打電話？':s.b===1?'這通電話不用打，直接打 119。':Object.keys(s.x).length<3?'我是接電話的人。請把三句話說給我聽。':s.q===undefined?'最後還要問哪一句？':s.ph===undefined?'電話存進手機了嗎？':'做完了。',
 view(s,p,cc){let g=R(0,0,360,300,A3)+PA('M88,300 V246 Q80,196 104,190 V300Z','#F0C9A4')+R(98,10,190,290,I,'rx="22"')+R(108,24,170,276,s.b===1?RED:W,'rx="10"');
  if(s.b===1)g+=tx(193,150,'119',60,{w:800,f:W})+tx(193,184,'講話會喘就按這裡',16,{f:W});
  else{g+=R(108,24,170,38,A,'rx="10"')+tx(193,49,'治療團隊',17,{w:800,f:W});
   ['我在用什麼藥','最後一次哪一天','哪天開始不舒服'].forEach((t,i)=>{const o=s.x[i],y=74+i*50;g+=R(118,y,150,42,o===undefined?A3:o?A2:'#F6D5D0','rx="10"')+tx(193,y+26,o===undefined?t:o?t+' ✓':t+' 再練',14.5,{w:700,f:o===undefined?'var(--mut)':'#14263A'})});
   if(s.q!==undefined)g+=R(118,226,150,48,A,'rx="10"')+tx(193,247,'下一次藥',14.5,{w:700,f:W})+tx(193,265,'要不要吃？',14.5,{w:700,f:W})}
  const i=Object.keys(s.x).length;let c='';
  if(s.b===undefined)c=ROW(BT('b',0,'不會'),BT('b',1,'會喘，或話說不完',false,'r'));
  else if(s.b===0&&p&&s.on===undefined)c=ROW(BT('on',3,'都沒有'),BT('on',1,'有，當天就聯絡'))+ROW(BT('on',2,'有，隔天才聯絡'),BT('on',0,'有，更晚或沒打'),BT('on',4,'日期記不得'));
  else if(s.b===0&&i<3)c=`<p class="hint">第 ${i+1} 句：${['我在用什麼藥','最後一次是哪一天','哪一天開始不舒服'][i]}${i===0&&cc&&cc.io==='有'?'（打過免疫治療也要說）':''}</p>`+ROW(BT('x'+i,1,'說出來了',false,'m'),BT('x'+i,0,'說不完整'));
  else if(s.b===0&&s.q===undefined)c=ROW(BT('q',1,'下一次的藥要不要吃？'),BT('q',0,'那我先自己停'))+(s.qe?'<p class="fb no">不自己停。問接電話的人：下一次的藥要不要吃？</p>':'');
  else if(s.b===0)c=ROW(BT('ph',1,'存好了，給我看',s.ph===1),BT('ph',0,'還沒',s.ph===0));
  return SV(300,g,'三句求助卡')+c},
 act(s,a,v){if(/^x\d/.test(a))s.x[a[1]]=v;else if(a==='q'){if(v)s.q=1;else s.qe=1}else s[a]=v},
 read(s){const n=Object.values(s.x).filter(Boolean).length,f=Object.keys(s.x).length===3;return{done:s.b===1||s.ph!==undefined,ok:s.b===1?undefined:f&&s.q?(n===3&&!s.qe?'first':'help'):undefined,val:s.b===1?null:f?(s.on===1?1:s.on===2||s.on===0?0:null):undefined,unit:'',t:'不舒服當天就聯絡',yn:['沒有當天聯絡','當天就聯絡'],al:s.b===1?['119','講話會喘：現在打 119']:s.ph===0?['轉介','電話還沒存：離開前幫他存好']:null,rec:[['三句話',f?`說對 ${n}／3`:''],['上次之後',s.on===undefined?'':['有，更晚或沒打','有，當天聯絡','有，隔天聯絡','沒有新的不舒服','有，日期不明'][s.on]],['電話',s.ph===undefined?'':s.ph?'已存手機':'還沒存']]}}};

const TB=['熱潮紅','關節痛','睡不好','很累','心情低落','私密處乾澀'];
T.BREASTCA={tile:{red:0,o:[1,2],od:1,lv:2},prev:{o:[1,2,3],lv:3,k:'help'},
 init:()=>({o:[]}),
 ask:s=>s.red===undefined?'先看紅牌：有沒有胸痛、喘、一隻腳腫、發燒，或不正常的陰道出血？':s.red?'紅牌先處理。':!s.od?'哪些不舒服困擾您？從最困擾的開始點。':s.lv===undefined?`「${TB[s.o[0]]}」過去 7 天到哪裡？`:s.k===undefined?'受不了、想停藥的時候，先做什麼？':'做完了。',
 view(s,p){let g=R(0,0,360,290,A3);
  if(!s.od)TB.forEach((t,i)=>{const r=s.o.indexOf(i),x=14+i%2*170,y=16+Math.floor(i/2)*60;g+=B('o',i,t,R(x+3,y+4,158,48,SH)+R(x,y,158,48,r===0?A:r>0?A2:W)+tx(x+(r<0?79:92),y+31,t,17,{w:700,f:r===0?W:I})+(r<0?'':C(x+26,y+24,15,W)+tx(x+26,y+30,r+1,17,{w:800,f:A})))});
  else{const L=['沒有','有一點','很困擾','受不了'];L.forEach((t,i)=>{const y=208-i*56,on=s.lv===i;g+=B('lv',i,t,R(150,y,190,50,on?A:i%2?A2:W)+tx(166,y+32,t,18,{a:'start',w:700,f:on?W:I})+tx(326,y+32,i,20,{a:'end',w:800,f:on?W:I})+(p&&p.lv===i&&p.o[0]===s.o[0]?tx(262,y+32,'上次',14,{w:700,f:on?W:A}):''))});
   g+=R(20,206,110,54,A2)+R(20,154,110,52,W)+tx(75,190,TB[s.o[0]],18,{w:800})+tx(75,240,'第一名',17,{w:800})}
  if(!s.od)g+=R(14,202,328,3,I)+tx(180,234,s.o.length?`最困擾：${TB[s.o[0]]}`:'點的順序就是名次',18,{w:800})+(p?tx(180,262,`上次第一名：${TB[p.o[0]]}，到「受不了」`,14):'');
  let c=s.red===3?'<p class="fb no">這一項今天就聯絡醫師，不排名。</p>':'';if(s.red===undefined)c=ROW(BT('red',0,'都沒有',false,'m'),BT('red',1,'有胸痛或喘',false,'r'),BT('red',2,'一隻腳腫，或發燒',false,'r'),BT('red',3,'不正常的陰道出血',false,'r'));
  else if(!s.red&&!s.od)c=ROW(s.o.length?BT('od',1,'排好了',false,'m'):BT('none',1,'沒有困擾'));
  else if(!s.red&&s.lv!==undefined)c=ROW(BT('k',1,'先打電話給團隊',s.k&&s.k!=='no'),BT('k',0,'先停幾天看看',s.k==='no'))+FB(s,'k','對。有辦法可以調整，先打電話。','再說一次：先打電話，不自己停。');
  return SV(290,g,'困擾排行榜')+c},
 act(s,a,v){if(a==='o')s.o=s.o.includes(v)?s.o.filter(x=>x!==v):[...s.o,v];else if(a==='none'){s.o=[0];s.od=1;s.lv=0}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s){return{done:!!s.red||(!!s.k&&s.k!=='no'),ok:s.k,val:s.lv,unit:'級',t:s.o.length&&s.od?`「${TB[s.o[0]]}」困擾`:'最困擾的事',low:true,same:s.o[0],al:s.red===1?['119','胸痛或喘：現在打 119']:s.red===2?['急診','一隻腳腫或發燒：今天去急診']:s.red===3?['當天聯絡','不正常的陰道出血：今天聯絡乳房外科與婦產科，不排進困擾']:s.lv>=2?['當天聯絡','很困擾：今天請團隊討論怎麼調']:null,rec:[['第一名',s.od&&s.o.length?TB[s.o[0]]:'']]}}};

T.CRC={prev:{a:'help',x:5,k:'first',al:0},pc:{rx:'14 天吃、7 天休',dy:16},
 cfg:[['opt','rx','口服化療的吃法（照醫囑）',['14 天吃、7 天休','其他吃法','沒有口服化療']],['num','dy','今天是這個療程第幾天','1 到 21'],['opt','io','用過免疫治療',['有','沒有']],['opt','ir','這個療程有 irinotecan',['有','沒有']],['opt','st','有造口',['有','沒有']]],
 need:c=>c.rx==='14 天吃、7 天休'&&!(+c.dy>=1&&+c.dy<=21)?'先填今天是第幾天（1 到 21）':'',
 dial:c=>c.rx==='14 天吃、7 天休'&&+c.dy>=1&&+c.dy<=21,
 init:()=>({x:0}),
 ask(s,p,c){return s.off?'醫師說延後：轉盤整個不能照用。':s.al===undefined?'先看：發燒、頭暈，或喝不下？':s.al?'先去急診，不看次數。':this.dial(c)&&!okA(s.a)?'指針在今天。今天要吃藥，還是休息？':!s.d?(c.st==='有'?'昨天整天，造口袋倒出來多少毫升？':'這 7 天最多的那一天，比平常多幾次？'):s.k===undefined?'只多兩次，但是發燒又頭暈。您會？':'做完了。'},
 red:c=>c.io==='有'?4:7,
 view(s,p,c){let g=R(0,0,360,290,A3);const cx=128,cy=140,al=s.off,dl=this.dial(c),rd=this.red(c),sto=c.st==='有';
  if(dl){for(let i=0;i<21;i++){const a0=(i/21)*2*Math.PI-Math.PI/2+.02,a1=((i+1)/21)*2*Math.PI-Math.PI/2-.02,q=(r,a)=>`${cx+r*Math.cos(a)},${cy+r*Math.sin(a)}`;const m=(a0+a1)/2;g+=PA(`M${q(108,a0)} A108,108 0 0 1 ${q(108,a1)} L${q(66,a1)} A66,66 0 0 0 ${q(66,a0)}Z`,al?SH:i<14?A:W,i<14||al?'':'stroke="var(--sh)"')+tx(cx+88*Math.cos(m),cy+88*Math.sin(m)+4.5,i+1,12.5,{w:700,f:i<14&&!al?W:I})}
  const t=((+c.dy-.5)/21)*2*Math.PI-Math.PI/2;g+=PA(`M${cx},${cy} L${cx+64*Math.cos(t)},${cy+64*Math.sin(t)}`,'none',ln(8,al?SH:I))+C(cx,cy,12,al?SH:I)+tx(cx,cy+34,al?'停用':`第 ${+c.dy} 天`,15,{w:800})}
  else g+=R(24,40,200,190,W,'rx="8" stroke="var(--sh)"')+tx(124,84,'發燒、頭暈、喝不下',19,{w:800,f:RED})+tx(124,116,'有一樣就去急診',19,{w:800})+tx(124,150,'不用等次數湊滿',16)+tx(124,196,c.rx==='其他吃法'?'吃藥日照最新的醫囑單':'',14);
  const y0=250,st=22;for(let i=0;i<=8;i++){const y=y0-i*st,on=sto?s.ml!==undefined&&i<=Math.round(s.ml/250):i<=s.x&&i>0,rr=sto?i>=6:i>=rd;g+=R(272,y-9,60,18,i===0?I:on?(rr?RED:i>=(sto?5:1)?'#C46A12':A2):rr?'#F9E3E1':W,'stroke="var(--sh)"')+tx(262,y+5,sto?i*250:i===8?'8+':i,sto?12:14,{a:'end',w:i===0?800:500})}
  g+=tx(302,y0+28,sto?'毫升':'平常',13)+(p&&!sto&&p.x!==undefined?PA(`M336,${y0-p.x*st} l12,-7 v14z`,A)+tx(322,36,`上次多 ${p.x}`,13):'');
  let h='';if(s.off)h='<p class="fb no">先不要照這張，等團隊通知新的第一天。</p>'+ROW(BT('off',0,'取消延後'));
  else if(s.al===undefined)h=ROW(BT('al',0,'都沒有',false,'m'),BT('al',1,'有',false,'r'))+(dl?ROW(BT('off',1,'醫師說這次延後了')):'');
  else if(!s.al&&dl&&!okA(s.a))h=ROW(BT('a',0,'吃藥'),BT('a',1,'休息'))+FB(s,'a','','看指針指到的顏色：有顏色是吃藥日，白色是休息日。');
  else if(!s.al&&!s.d)h=(sto?RG('ml',0,2000,50,s.ml??(p&&p.ml)??600,'昨天整天倒出',' 毫升')+ROW(BT('d',1,`${s.ml??(p&&p.ml)??600} 毫升`,false,'m')):RG('x',0,8,1,s.x,'比平常多',' 次')+ROW(BT('d',1,s.x?`多 ${s.x} 次`:'跟平常一樣',false,'m')))+(c.ir==='有'?'<p class="hint">止瀉藥照療程卡，不自己買。</p>':'');
  else if(!s.al)h=ROW(...mix([BT('k',1,'今天去急診',okA(s.k)),BT('k',0,'才兩次，再看看',s.k==='no')],4))+FB(s,'k','對。發燒、頭暈、喝不下，不用等次數。','再說一次：拉肚子又發燒或頭暈，就去急診，不看次數。');
  return SV(290,g,'療程轉盤')+h},
 fill:s=>{},
 act(s,a,v,p,c){if(a==='a')ANS(s,'a',(v===1)===(+c.dy>14));else if(a==='k')ANS(s,'k',v===1);else if(a==='d'){s.d=1;if(c.st==='有')s.ml=s.ml??(p&&p.ml)??600}else s[a]=v},
 read(s,p,c){const sto=c.st==='有',rd=this.red(c),ok=this.dial(c)?(s.a==='first'&&s.k==='first'?'first':okA(s.k)?'help':s.k):s.k;
  const al=s.off?['當天聯絡','療程延後：舊轉盤停用，等新的第一天']:s.al?['急診','發燒、頭暈或喝不下：今天去急診']:!s.d?null:sto?(s.ml>1500?['急診','造口一天超過 1500 毫升：當天到院']:s.ml>1200?['當天聯絡','造口一天超過 1200 毫升：今天聯絡團隊']:null):s.x>=rd?['急診',`比平常多 ${rd} 次以上${rd===4?'（用過免疫治療）':''}：今天去急診`]:s.x?['當天聯絡','有變多：今天聯絡團隊，問下一次藥要不要吃']:null;
  return{done:!!s.off||!!s.al||okA(s.k),ok:s.off||s.al?undefined:ok,val:s.d?(sto?s.ml:s.x):undefined,unit:sto?'毫升':'次',t:sto?'造口一天的量':'比平常多拉',low:true,same:(sto?'造口':'次數')+(c.io==='有'?'｜免疫治療':''),al,rec:[['今天是',this.dial(c)?`第 ${+c.dy} 天，${+c.dy>14?'休息日':'吃藥日'}${s.a?'，'+OKT[s.a]:''}`:''],['免疫治療',c.io||''],['irinotecan',c.ir||'']]}}};
/* 手術與疼痛、兒科、每個人 */
const PLC=['床邊','廁所','門口','巷口'];
T.TJR={prev:{a:1,g:2,k:'first',j:'help'},pc:{vt:'短期，有最後一天',ld:'2027-01-21'},
 cfg:[['opt','vt','血栓藥',['短期，有最後一天','長期吃，不可停','沒開']],['date','ld','短期藥最後一天'],['opt','aid','輔具',['助行器','拐杖','不用']],['opt','un','復健師同意走到巷口',['同意','還沒']],['date','gd','約好哪天走到']],
 need:c=>!c.vt?'先選血栓藥是哪一種':c.vt==='短期，有最後一天'&&!c.ld?'先填血栓藥最後一天':'',
 slip:(s,c)=>[s.g===undefined?'':`下次走到：${PLC[s.g]}${c.gd?'（'+md(c.gd)+'前）':''}`,c.vt==='短期，有最後一天'?`血栓藥吃到 ${md(c.ld)}。忘了吃不要一次吃兩份，打電話問藥師。`:c.vt==='長期吃，不可停'?'原本就在吃的血栓藥繼續吃，不自己停。':''].filter(Boolean),
 init:()=>({}),
 ask:(s,p,c)=>s.a===undefined?'今天走到哪一站？點那一站。':s.g===undefined?'下次想走到哪一站？':!okA(s.k)?(c.vt==='短期，有最後一天'?'血栓藥最後一天是哪一天？指給我看。':c.vt==='沒開'?'一隻腳痛，自己買止痛藥來吃好嗎？':'開完刀，原本的血栓藥還要吃嗎？'):s.j===undefined?'一隻腳突然腫起來又很痛。您會？':'做完了。',
 view(s,p,c){let g=R(0,0,360,250,A3)+R(0,170,360,80,A2)+R(0,176,360,26,W)+PA('M10,189 H350','none','stroke="var(--sh)" stroke-width="2" stroke-dasharray="10 9"');const un=c.un==='同意';
  const D=[[46,x=>R(x-32,130,64,18,W)+R(x-32,148,64,20,A)+R(x-34,106,8,62,I)],[136,x=>PA(`M${x-20},168 V122 h14 v24 h28 q0,22 -14,22Z`,W,ln(2))],[226,x=>R(x-26,88,52,80,A)+C(x+14,130,4,W)],[316,x=>PA(`M${x-32},168 V110 l20,-20 20,20 V168 M${x+8},168 V126 h24 V168`,W,ln(3))]];
  D.forEach(([x,d],i)=>{const on=s.a===i,go=s.g===i,lock=i===3&&!un;g+=B('p',i,PLC[i],R(x-42,70,84,140,'transparent')+d(x)+C(x,189,on||go?15:8,on?I:go?W:A,go?`stroke="${A}" stroke-width="5"`:'')+tx(x,230,PLC[i],17,{w:700})+(lock?tx(x,84,'先問復健師',12.5):''))+(p&&p.a===i?tx(x,60,'上次',14,{w:700,f:A}):'')+(p&&p.g===i&&p.a!==i?tx(x,60,'上次約好',14,{w:700,f:A}):'')});
  if(s.a!==undefined)g+=man([46,136,226,316][s.a]+20,189,I,.8);
  let h='';if(s.a!==undefined&&s.g!==undefined&&!okA(s.k)){if(c.vt==='短期，有最後一天')h=`<div class="cal">${mix([['今天',c._t,0],['最後一天',c.ld,2],['再多吃一週',da(c.ld,7),1],['約好走到的日子',c.gd||da(c.ld,-5),3]],6).map(([t,d,i])=>BT('k',i,(i===2?'':'')+t.replace('最後一天','藥袋寫的日子')+' '+ms(d),false)).join('')}</div>`+FB(s,'k','','再找一次：看藥袋上寫的最後一天。');
   else if(c.vt==='沒開')h=ROW(BT('k',2,'先問藥師'),BT('k',0,'自己買來吃'))+FB(s,'k','','再說一次：先問藥師，避免止痛藥重複。');
   else h=ROW(BT('k',0,'開完刀就停'),BT('k',2,'照原來的吃，不自己停'))+FB(s,'k','','再說一次：這顆是長期藥，不自己停。')}
  else if(okA(s.k))h=ROW(...mix([BT('j',1,'去急診',okA(s.j)),BT('j',0,'多走走消腫',s.j==='no'),BT('j',2,'等回診再說')],2))+FB(s,'j','對。胸痛或喘就打 119。','再說一次：一隻腳突然腫痛去急診，胸痛或喘打 119。');
  else h=s.lk?'<p class="fb no">巷口要復健師同意才能選，先選門口。</p>':'<p class="hint">直接點地圖</p>';
  return SV(250,g,'走到哪一站')+h},
 act(s,a,v,p,c){if(a==='p'){if(s.a===undefined)s.a=v;else if(s.g===undefined){if(v===3&&c.un!=='同意'){s.lk=1;return}s.g=v;s.lk=0}}else if(a==='k')ANS(s,'k',v===2);else if(a==='j')ANS(s,'j',v===1);else s[a]=v},
 read(s,p,c){const ok=s.k==='first'&&s.j==='first'?'first':okA(s.j)?'help':s.j;return{done:okA(s.j),ok,val:s.a,unit:'',t:'走到',yn:PLC,low:false,goal:s.g,same:c.aid||undefined,al:p&&s.a<p.a?['當天聯絡','比上次走得近：今天聯絡骨科或復健師']:null,rec:[['下次目標',s.g===undefined?'':PLC[s.g]+(c.gd?'，'+c.gd:'')],['血栓藥',(c.vt||'')+(c.vt==='短期，有最後一天'?' '+c.ld:'')+(s.k?'，'+OKT[s.k]:'')],['輔具',c.aid||'']]}}};

const ERT=['要停','不可停','等通知'],ERS=['沒人通知','吃回來了','醫師說不用恢復','還在等條件'];
T.ERAS={prev:{mv:0,ch:{0:1,1:1,2:0},k:'help',i:9},pc:{sg:'手術前',od:'2027-01-08',d:[{n:'血栓藥',t:'要停',l:'2027-01-05'},{n:'排糖藥',t:'要停',l:'2027-01-04'},{n:'巴金森藥',t:'不可停'}]},
 cfg:[['opt','sg','現在是',['手術前','手術後，或手術取消']],['date','od','開刀日'],['rows','d','手術前後有交代的藥（最多 3 顆，照醫囑）',3,[['text','n','藥名'],['opt','t','',ERT],['date','l','最後一次']]],['text','who','誰會通知可以吃回來','例如：個管師、麻醉科']],
 rs:c=>(c.d||[]).filter(x=>x&&x.n&&x.t).slice(0,3),
 need(c){return!c.sg?'先選手術前或手術後':!this.rs(c).length?'先填藥名，選「要停、不可停、等通知」':this.rs(c).some(x=>x.t==='要停'&&!x.l)?'要停的藥，填最後一次是哪天':''},
 post:c=>c.sg==='手術後，或手術取消',
 w(c){return this.rs(c).map((x,i)=>[x,i]).filter(([x])=>x.t!=='不可停')},
 slip(s,c){return this.rs(c).map(x=>x.t==='不可停'?`${x.n}：不可停，照吃`:x.t==='等通知'?`${x.n}：等通知`:`${x.n}：${md(x.l)} 吃最後一次`).concat([`開刀日 ${md(c.od)||'＿月＿日'}。日子一改，這張就作廢，當天打電話問。`,c.who?`誰會通知恢復：${c.who}`:''].filter(Boolean))},
 init:()=>({ch:{},mv:0,i:0}),
 ask(s,p,c){if(this.post(c)){const l=this.w(c).filter(([x,i])=>s.ch[i]===undefined);return l.length?`停掉的「${l[0][0].n}」，現在呢？`:s.k===undefined?'過了約定日還沒人通知您恢復。您會？':'做完了。'}
  const D=this.rs(c);return s.i<D.length?`「${D[s.i].n}」這張單怎麼寫？指給我看。`:!okA(s.k)?(s.mv?'開刀日改了，這張單還能照吃嗎？':'點箭頭，看改期會怎樣。'):'做完了。'},
 view(s,p,c){const D=this.rs(c),post=this.post(c),od=c.od||'';let g=R(0,0,360,290,A3);const old=!post&&s.mv&&!okA(s.k);
  if(od){const b=da(od,-4);for(let i=0;i<7;i++){const x=10+i*49,d=da(b,i),on=d===da(od,s.mv||0);g+=R(x,10,45,62,on?A:W,'stroke="var(--sh)"')+tx(x+22,32,'日一二三四五六'[new Date(Date.parse(d)).getUTCDay()],13,{f:on?W:'var(--mut)'})+tx(x+22,58,ms(d),15,{w:800,f:on?W:I});if(on)g+=tx(Math.min(330,x+22),90,'開刀日',14,{w:800,f:A})}}else g+=tx(180,46,'開刀日還沒填',18,{w:800});
  g+=R(14,102,332,150,W,'stroke="var(--sh)"');
  D.forEach((d,i)=>{const y=134+i*48,v=s.ch[i],bad=d.t==='不可停';const ink=old?RED:I;g+=tx(26,y+4,cl(d.n,7),17,{a:'start',w:800})+tx(150,y+4,old?'待確認':!post&&i>=s.i&&!s.sh?'？':d.t==='要停'?ms(d.l)+' 吃最後一次':d.t==='不可停'?'不可停，照吃':'等通知',15,{a:'start',w:old||bad?800:600,f:bad&&!old?A:ink})+(v===undefined?'':tx(338,y+4,ERS[v].slice(0,5),13.5,{a:'end',w:700,f:v===0?RED:A}))+(i<D.length-1?R(14,y+20,332,1,SH):'')});
  if(old)g+=`<g transform="rotate(-14 180 176)">${R(92,142,176,62,'rgba(255,255,255,.75)',`stroke="${RED}" stroke-width="5" rx="6"`)}${tx(180,184,'舊單作廢',34,{w:800,f:RED})}</g>`;
  g+=tx(180,276,old?'已經停掉的血栓藥，最先問':'日期由手術團隊決定，不自己算',14,{w:600});
  let h='';const K=FB(s,'k','對。當天就打電話問。','不自己算日子，也不照舊單吃，當天就打電話。');
  if(post){const l=this.w(c).filter(([x,i])=>s.ch[i]===undefined);h=l.length?ROW(...ERS.map((t,v)=>BT('c'+l[0][1],v,t,false,v?'':'r'))):ROW(BT('k',1,'打電話問',okA(s.k)),BT('k',0,'自己先吃回來',s.k==='no'),BT('k',2,'繼續等'))+K}
  else if(s.i<D.length)h=ROW(...ERT.map((t,v)=>BT('q',v,t+(t==='要停'&&D[s.i].l?'，'+ms(D[s.i].l)+' 最後一次':''),false)))+(s.bad?`<p class="fb no">單子上寫「${X(D[s.i].t)}」，再指一次。</p>`:'');
  else if(!s.mv)h=ROW(BT('mv',2,'開刀日往後 2 天',false,'m'));
  else h=ROW(...mix([BT('k',1,'今天打電話問',okA(s.k)),BT('k',0,'自己順延 2 天',s.k==='no'),BT('k',2,'照舊單吃')],7))+K;
  return SV(290,g,'跟著走的藥單')+h},
 act(s,a,v,p,c){const D=this.rs(c);if(/^c\d/.test(a))s.ch[a[1]]=v;else if(a==='q'){if(ERT[v]===D[s.i].t){s.i++;s.bad=0}else{s.bad=1;s.ee=1}}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){const post=this.post(c),w=this.w(c),f=post&&w.every(([x,i])=>s.ch[i]!==undefined),den=w.filter(([x,i])=>s.ch[i]!==3).length,n=w.filter(([x,i])=>s.ch[i]===0).length;
  return{done:okA(s.k)&&(!post||f),ok:s.k==='first'&&s.ee?'help':s.k,val:post?(f?n:undefined):null,unit:'顆',t:'沒接回來的藥',low:true,den,goal:post?undefined:w.length?1:undefined,al:f&&n?['當天聯絡','有停掉的藥沒人通知：今天問手術團隊']:null,rec:[['開刀日',c.od||''],['藥單',this.rs(c).map((x,i)=>x.n+' '+x.t+(x.l?' '+x.l:'')+(s.ch[i]===undefined?'':'→'+ERS[s.ch[i]])).join('、')]]}}};

const WT=['煮一頓飯','抱孫子','睡整晚','走去買菜','爬樓梯','種花'];
T.PAIN={cfg:[['opt','op','有用嗎啡類止痛藥',['有','沒有']],['opt','lx','有開瀉劑',['有','沒有']],['opt','ty','哪一種痛',['急性或手術後','慢性','癌症']]],
 c0:x=>x.drugs.length?{op:x.drugs.some(d=>/^N02A|^N07BC/.test(d.atc))?'有':'沒有'}:{},
 need:c=>c.op?'':'先選有沒有用嗎啡類',
 tile:{},prev:{w:3,lv:0,sl:0,k:'help'},
 init:p=>p?{w:p.w}:{},
 ask:(s,p,c)=>s.w===undefined?'痛讓您最做不到哪一件事？選一件。':s.lv===undefined?`「${WT[s.w]}」現在做到哪裡？`:s.sl===undefined?'吃藥後會太想睡嗎？':s.k===undefined?(c&&c.op==='沒有'?'感冒了，想買感冒藥。先做什麼？':'家人看您叫不醒，第一步做什麼？'):'做完了。',
 view(s,p,c0){let g=R(0,0,360,270,A3);const IC=[x=>PA(`M${x-22},-6 h44 v14 q0,14 -14,14 h-16 q-14,0 -14,-14Z`,A)+PA(`M${x-8},-14 q-6,-8 0,-16 M${x+6},-14 q-6,-8 0,-16`,'none',ln(3)),x=>C(x-6,-16,9,A)+PA(`M${x-18},20 q2,-28 14,-28 q14,0 14,28Z`,A)+C(x+12,-2,6,I),x=>PA(`M${x+6},-24 a22,22 0 1 0 16,34 a18,18 0 0 1 -16,-34Z`,A),x=>PA(`M${x-20},-8 h40 l-5,28 h-30Z`,A)+PA(`M${x-10},-8 q10,-24 20,0`,'none',ln(3)),x=>PA(`M${x-24},20 v-12 h16 v-12 h16 v-12 h16 v36Z`,A),x=>PA(`M${x},22 V-4 M${x},8 q-16,-2 -16,-14 q14,0 16,14 M${x},2 q16,-4 16,-16 q-14,0 -16,16`,'none',ln(4,A))+C(x,-12,8,'var(--sun)')];
  if(s.w===undefined||s.lv===undefined&&!s.keep&&false)WT.forEach((t,i)=>{const x=64+i%3*116,y=62+Math.floor(i/3)*124;g+=B('w',i,t,R(x-52,y-50,104,112,W)+`<g transform="translate(0,${y-8})">${IC[i](x)}</g>`+tx(x,y+48,t,16,{w:700}))});
  else{g+=`<g transform="translate(-90,70) scale(1.5)">${IC[s.w](180)}</g>`+tx(180,140,WT[s.w],24,{w:800});['做不到','做一點','做得到'].forEach((t,i)=>{const x=14+i*112,on=s.lv===i;g+=B('lv',i,t,R(x,166,108,64,on?A:i===2?A2:W)+tx(x+54,204,t,18,{w:800,f:on?W:I})+(p&&p.lv===i&&p.w===s.w?tx(x+54,250,'上次',14,{w:700}):''))})}
  let c='';if(s.w!==undefined&&s.lv!==undefined&&s.k===undefined&&s.sl===undefined)c=ROW(BT('sl',0,'不會'),BT('sl',1,'會，太想睡'),BT('sl',2,'便秘'));
  else if(s.sl!==undefined&&c0&&c0.op==='沒有')c=ROW(BT('k',0,'直接買綜合感冒藥',s.k==='no'),BT('k',1,'先問有沒有同一種止痛藥',okA(s.k)))+FB(s,'k','對。同一種止痛藥不要吃兩份。','再說一次：買感冒藥前，先問藥師有沒有同一種止痛藥。');
  else if(s.sl!==undefined)c=ROW(BT('k',1,'打 119',s.k&&s.k!=='no'),BT('k',0,'讓他繼續睡',s.k==='no'),BT('k',2,'倒水給他喝'))+FB(s,'k','對。側躺、陪著、不餵東西。','再說一次：叫不醒或呼吸很慢，先打 119，不餵東西。');
  else if(s.w!==undefined)c=ROW(BT('chg',1,'換一件事'));
  return SV(270,g,'想做的那件事')+c},
 act(s,a,v){if(a==='chg'){delete s.w;delete s.lv;delete s.sl;delete s.k}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){return{done:okA(s.k),ok:s.k,val:s.lv,unit:'',t:s.w===undefined?'那件事':`「${WT[s.w]}」`,yn:['做不到','做一點','做得到'],low:false,same:s.w,bad:s.sl===1,al:s.sl===1?['當天聯絡','太想睡：不算達成，今天聯絡開藥團隊']:s.sl===2?['當天聯絡','便秘：先問有沒有劇痛、嘔吐、沒排氣，再請醫師調瀉劑']:c&&c.op==='有'&&c.lx==='沒有'?['當天聯絡','規律用嗎啡類但沒有瀉劑：今天請開藥醫師評估']:null,rec:[['嗎啡類',c&&c.op||''],['太想睡或便秘',['都沒有','太想睡','便秘'][s.sl]||'']]}}};

T.DDH={cfg:[['text','tel','骨科給的聯絡電話','院內分機或門診電話']],
 slip:(s,c)=>c.tel?['骨科電話：'+c.tel]:[],
 prev:{l:0,r:0,hd:0,ph:1,k:'help'},
 init:()=>({}),
 ask:s=>s.l===undefined||s.r===undefined?'寶寶醒著的時候看：兩隻腳會踢直嗎？一腳一腳點。':s.hd===undefined?'兩隻手都會動嗎？':s.ph===undefined?'打開手機，找出骨科的電話給我看。':s.k===undefined?'晚上一隻腳突然不踢，電話打不通。您會？':'做完了。',
 view(s){let g=R(0,0,360,290,A3)+PA('M40,20 H320 V270 H40Z',W)+PA('M40,60 H320 M40,100 H320 M40,140 H320 M40,180 H320 M40,220 H320','none','stroke="var(--ac2)" stroke-width="10" opacity=".45"');
  g+=C(180,62,34,'#F0C9A4')+PA('M160,40 q20,-20 40,0','none',ln(4))+C(169,62,3.5,I)+C(191,62,3.5,I)+PA('M172,76 q8,6 16,0','none',ln(3))+PA('M146,104 Q180,88 214,104 L222,168 Q180,186 138,168Z',A)+PA('M150,112 L112,132 M210,112 L248,132','none',ln(16,'#F0C9A4'));
  const leg=(k,sx)=>{const v=s[k],a=v===0?`M${180+sx*28},172 L${180+sx*74},196 L${180+sx*104},236`:v===1?`M${180+sx*28},172 L${180+sx*72},190 L${180+sx*66},228`:`M${180+sx*28},172 L${180+sx*62},204 L${180+sx*34},232`;const m=a.split(' L');return B('leg',k==='l'?0:1,k==='l'?'左腳':'右腳',R(sx<0?56:190,150,116,112,'transparent')+PA(a,'none',ln(22,v===2?'#C9B7A6':'#F0C9A4'))+PA(a.replace(/ L[^L]*$/,''),'none',ln(9,A))+(v===0?PA(`M${180+sx*118},218 q${sx*10},10 ${sx*4},24`,'none',ln(3,A)):'')+tx(180+sx*92,284,(k==='l'?'左腳 ':'右腳 ')+(v===undefined?'？':['會踢直','變少','不踢'][v]),16,{w:800,f:v>0?RED:I}))};
  g+=leg('l',-1)+leg('r',1);let c='';
  if(s.l===undefined||s.r===undefined||s.hd===undefined&&(s.l||s.r))c=[['l','左腳'],['r','右腳']].map(([k,t])=>ROW(`<span class="lb">${t}</span>`,...['會踢直','變少','不踢'].map((x,i)=>BT(k,i,x,s[k]===i,i?'r':'')))).join('');
  if(s.l!==undefined&&s.r!==undefined&&s.hd===undefined)c+=ROW(BT('hd',0,'兩隻手都會動',false,'m'),BT('hd',1,'有一隻變少',false,'r'),BT('hd',2,'有一隻不動',false,'r'));
  else if(s.l!==undefined&&s.r!==undefined&&s.ph===undefined)c=ROW(BT('ph',1,'存好了'),BT('ph',0,'還沒，現在存'));
  else if(s.ph!==undefined)c=ROW(BT('k',1,'去急診',s.k&&s.k!=='no'),BT('k',0,'明天再打',s.k==='no'),BT('k',2,'自己拆掉吊帶'))+FB(s,'k','對。打不通就去急診，不自己拆。','再說一次：打不通就去急診，沒教過不自己拆。');
  return SV(290,g,'踢踢看')+c},
 act(s,a,v){if(a==='leg'){const k=v?'r':'l';s[k]=s[k]===undefined?0:(s[k]+1)%3}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s){const f=s.l!==undefined&&s.r!==undefined&&s.hd!==undefined;return{done:!!s.k&&s.k!=='no',ok:s.k,val:s.ph!==undefined&&s.k?(s.ph&&s.k==='first'?2:1):undefined,unit:'項',t:'找得到人、知道怎麼做',den:2,al:f&&(s.l||s.r||s.hd)?['當天聯絡',(s.l||s.r?'有一腳變少或不踢':'有一隻手不動或變少')+'：今天就打給骨科，打不通去急診']:null,rec:[['左右腳',f?['會踢直','變少','不踢'][s.l]+'／'+['會踢直','變少','不踢'][s.r]:''],['手',s.hd===undefined?'':['都會動','變少','不動'][s.hd]],['電話',s.ph===undefined?'':s.ph?'已存':'還沒存']]}}};

T.NRDS={tile:{b:1.6,v:1.2},prev:{b:1.6,a:1.2,wh:0,v:1.2},pc:{dn:'示範藥水',ds:'1.2',rc:'10',bc:'10',ck:'有'},
 cfg:[['text','dn','藥名','例如：某某口服液'],['num','ds','處方每次幾毫升','例如 1.2'],['num','rc','藥單濃度（毫克／毫升）','例如 10'],['num','bc','瓶身濃度（毫克／毫升）','看著瓶子填'],['opt','ck','第二人核對過線',['有','沒有']]],
 bad:c=>c.rc&&c.bc&&+c.rc!==+c.bc,
 need(c){const d=+c.ds;return!c.dn?'先填藥名':!(d>0&&d<=10)?'先填處方每次幾毫升（10 以內）':!(+c.rc>0&&+c.bc>0)?'先填藥單和瓶身的濃度':c.ck!=='有'?'線要第二人核對過，才給家長看':''},
 sc:c=>{const d=+c.ds;return d<=1?[1,.02,.1]:d<=3?[3,.1,.5]:d<=5?[5,.2,1]:[10,.5,1]},
 tol(c){return this.sc(c)[1]/2+1e-9},
 slip:(s,c)=>[`${c.dn}：每次抽到 ${c.ds} 毫升（瓶身 ${c.bc} 毫克／毫升）。只用口服針筒。`,'換瓶、換濃度，線就不同，先問再給。'],
 init:()=>({v:0}),
 ask(s,p,c){return this.bad(c)?'藥單和瓶身的濃度不同，先停下來。':s.b===undefined?`處方是 ${c.ds} 毫升。用真的針筒抽一次，不看答案。`:s.a===undefined?(s.er?'還差一點。把活塞邊緣對到紅線。':'現在線出現了。再抽一次，對到這條線。'):s.wh===undefined?'回家是誰餵藥？':s.k===undefined?'換了新的一瓶，濃度不一樣。您會？':'做完了。'},
 view(s,p,c){const ds=+c.ds||1.2,[mx,sp,bg]=this.sc(c),Y=v=>62+v*168/mx,v=s.v||0,dc=sp<.1?2:1,bad=this.bad(c);let g=R(0,0,360,290,A3);
  g+=R(218,86,96,164,'#B8743A','rx="12"')+R(238,58,56,32,W,'rx="4" stroke="var(--sh)"')+R(224,126,84,86,W)+tx(266,150,cl(c.dn||'藥水',5),14,{w:800})+tx(266,174,'每毫升',13)+tx(266,196,(c.bc||'？')+' 毫克',16,{w:800,f:bad?RED:I});
  g+=PA('M118,22 h14 v26 h-14Z',W,ln(2))+R(92,48,66,192,W,'rx="6" stroke="var(--ink)" stroke-width="3"')+R(95,51,60,Math.max(0,Y(v)-51),'#E8A25B')+R(94,Y(v),62,12,I)+R(118,Y(v)+12,14,Math.max(8,268-Y(v)-12),'#5E6C79')+R(98,266,54,9,'#5E6C79','rx="3"');
  const N=Math.round(mx/sp),M=Math.round(bg/sp);for(let i=0;i<=N;i++){const y=Y(i*sp),big=i%M===0;g+=R(big?128:140,y-(big?1:.6),big?29:17,big?2:1.2,I);if(big)g+=tx(172,y+5,(i*sp).toFixed(bg<1?1:0),14,{a:'start',w:700})}
  if(s.b!==undefined)g+=PA(`M44,${Y(ds)} H164`,'none',ln(5,RED))+tx(6,Y(ds)-10,'抽到這條線',15,{a:'start',w:800,f:RED})+tx(20,Y(ds)+24,ds+' 毫升',15,{a:'start',w:700});
  if(p&&p.a!==undefined)g+=tx(6,284,`上次抽到 ${p.b}`,13,{a:'start'});
  let h='';if(bad)h='<p class="fb no">兩個濃度不同，毫升數不能照用。請藥師重新核對處方，再教。</p>';
  else if(s.a===undefined)h=RG('v',0,mx,sp,v,'真針筒上的刻度',' 毫升')+ROW(BT(s.b===undefined?'b':'a',1,`就是 ${(+v).toFixed(dc)} 毫升`,false,'m'))+(s.b!==undefined?`<p class="hint">第一次抽到 ${s.b} 毫升。過關只看真的針筒。</p>`:'<p class="hint">他用真針筒抽，藥師照刻度拉到同一格。</p>');
  else if(s.wh===undefined)h=ROW(BT('wh',0,'媽媽'),BT('wh',1,'爸爸'),BT('wh',2,'阿公阿嬤'),BT('wh',3,'保母'));
  else h=ROW(...mix([BT('k',1,'先不給，打電話問',okA(s.k)),BT('k',0,`一樣抽 ${ds}`,s.k==='no')],8))+FB(s,'k','對。換瓶先問，線要重畫。','再說一次：換瓶先問再給，濃度不同，線就不同。');
  return SV(290,g,'抽到這條線')+h},
 act(s,a,v,p,c){if(this.bad(c))return;const ds=+c.ds;if(a==='v')s.v=+(+v).toFixed(2);else if(a==='b'){s.b=s.v||0;s.v=0}else if(a==='a'){if(Math.abs(s.v-ds)<=this.tol(c)){s.a=s.v;s.er=0}else{s.er=1;s.ee=1}}else if(a==='k')ANS(s,'k',v===1);else s[a]=v},
 read(s,p,c){const ds=+c.ds,h=s.b!==undefined&&Math.abs(s.b-ds)<=this.tol(c);return{done:okA(s.k),ok:s.a===undefined?undefined:s.k==='no'?'no':h&&s.k==='first'?'first':'help',val:s.a===undefined?undefined:h?0:+Math.abs(s.b-ds).toFixed(2),unit:'毫升',t:'第一次抽差了',low:true,same:c.dn+'｜'+c.ds+'｜'+c.bc,al:this.bad(c)?['當場處理','藥單和瓶身濃度不同：先不發，藥師重新核對處方']:null,rec:[['藥',c.dn?`${c.dn}，每次 ${c.ds} 毫升，瓶身 ${c.bc} 毫克／毫升`:''],['教前／教後',s.a===undefined?'':`${s.b}／${s.a} 毫升`],['誰餵藥',['媽媽','爸爸','阿公阿嬤','保母'][s.wh]||'']]}}};

T.INFECT={prev:{e:'first',sc:8,k:'first',sd:1},pc:{ty:'有結束日',sd:'2026-12-26',ed:'2027-01-01'},
 cfg:[['opt','ty','這次的藥',['有結束日','結束日還沒定','預防用']],['date','sd','哪天開始吃'],['date','ed','最新醫囑的最後一天'],['date','rv','複診日'],['text','sx','最困擾的不舒服','例如：發燒、咳嗽、解尿痛（選填）']],
 need:c=>!c.ty?'先選有沒有結束日':c.ty==='有結束日'&&!c.ed?'先填最新醫囑的最後一天':c.ty==='有結束日'&&c.ed<(c._t||'')?'最後一天已經過了，請看最新醫囑':'',
 c0:x=>({sd:x.today}),
 slip:(s,c)=>[c.ty==='有結束日'?`吃到 ${md(c.ed)}。提早好也先問再停。`:c.ty==='預防用'?'這是預防用的藥，醫師說停才停。':'哪天停還沒定，回診時醫師會說。',c.rv?`複診：${md(c.rv)}`:'',c.sd&&c.ty!=='預防用'?`${md(da(c.sd,2))} 還沒好轉，就打電話。`:'起疹、喘、喉嚨緊：馬上就醫，喘就打 119。'].filter(Boolean),
 init:()=>({sc:undefined}),
 ask:(s,p,c)=>!okA(s.e)?(c.ty==='有結束日'?'藥要吃到哪一天？點那一天。':'這個藥什麼時候可以停？'):c.ty!=='預防用'&&!s.sd?`${c.sx?'「'+c.sx+'」':'最困擾的那個不舒服'}，現在幾分？`:c.ty!=='預防用'&&p&&p.sc!==undefined&&s.bt===undefined?'比開始吃藥時好些了嗎？':s.k===undefined?'覺得全好了，藥還有。您會？':'做完了。',
 view(s,p,c){let g=R(0,0,360,250,A3);const t=c._t||'2026-12-26',ed=c.ed||t,has=c.ty==='有結束日',L=Math.max(0,dn(t,ed)),wk=Math.min(6,L),a0=L<=6?t:da(ed,-5),cells=[];
  for(let i=0;i<7;i++)cells.push(L<=6?da(t,i):i===0?t:da(ed,i-5));
  if(has){g+=R(16,72,328,44,W,'stroke="var(--sh)"');cells.forEach((d,i)=>{const x=16+i*46.8,e=okA(s.e)&&d<=ed;g+=B('e',i,md(d),R(x,72,46.8,44,e?A:i===0?A2:W,'stroke="var(--sh)"')+tx(x+23,100,ms(d),15,{w:800,f:e?W:I}))});
   g+=PA('M39,66 l-8,-12 h16z',A)+tx(16,48,'今天',15,{a:'start',w:800})+(L>6?tx(63,134,'…',18,{w:800}):'')+(okA(s.e)?tx(344,60,md(ed)+' 是最後一天',15,{a:'end',w:800,f:A}):'')}
  else g+=R(16,60,328,62,W,'stroke="var(--sh)"')+tx(180,98,c.ty==='預防用'?'預防用，醫師說停才停':c.rv?'複診日 '+md(c.rv):'結束日還沒定，回診再問',18,{w:800});
  g+=tx(180,154,c.ty==='預防用'?'起疹、拉水便，當天打電話':'第 3 天沒好轉就打電話',14.5,{w:700});
  if(c.ty!=='預防用'){for(let i=0;i<=10;i++){const x=24+i*31.2,on=s.sc!==undefined&&i<=s.sc;g+=R(x-12,222-i*4,24,8+i*4,on?A:W,'stroke="var(--sh)"')}
  g+=tx(24,246,'0',13)+tx(336,246,'10',13)+(p&&p.sc!==undefined?tx(24+p.sc*31.2,222-p.sc*4-8,'上次',13,{w:700}):'')}
  g+=R(0,0,360,26,RED)+tx(180,18,'喘、喉嚨緊、嘴舌腫：打 119',14.5,{w:700,f:'#fff'});
  let h='';if(!okA(s.e))h=has?(s.e==='no'?`<p class="fb no">看藥袋上圈起來的日期，再點一次。</p>`:'<p class="hint">直接點日子</p>'):ROW(BT('st',0,'好了就停'),BT('st',1,'醫師說停才停'),BT('st',2,'吃完這包就停'))+FB(s,'e','','再說一次：醫師說停才停，回診時問。');
  else if(c.ty!=='預防用'&&!s.sd)h=RG('sc',0,10,1,s.sc??5,'不舒服',' 分')+ROW(BT('sd',1,`${s.sc??5} 分`,false,'m'));
  else if(c.ty!=='預防用'&&p&&p.sc!==undefined&&s.bt===undefined)h=ROW(BT('bt',0,'好一些'),BT('bt',1,'一樣'),BT('bt',2,'更糟',false,'r'));
  else h=ROW(...mix([BT('k',1,'先問，再決定停不停',okA(s.k)),BT('k',0,'好了就停',s.k==='no'),BT('k',2,'留著下次吃')],9))+FB(s,'k','對。提早好，也先問再停。','再說一次：照最新藥單吃，提早好也先問再停。');
  s._c=cells;return SV(250,g,'療程進度條')+h},
 act(s,a,v,p,c){if(a==='e'){if(okA(s.e)||c.ty!=='有結束日')return;const t=c._t||'2026-12-26',L=Math.max(0,dn(t,c.ed)),d=L<=6?da(t,v):v===0?t:da(c.ed,v-5);ANS(s,'e',d===c.ed)}else if(a==='st')ANS(s,'e',v===1);else if(a==='k')ANS(s,'k',v===1);else{s[a]=v}},
 fill:s=>{s.sc=s.sc??5},
 read(s,p,c){const pv=c.ty==='預防用',o=s.k?(s.e!=='first'&&s.k==='first'?'help':s.k):s.e==='no'?'no':undefined,d3=c.sd?dn(c.sd,c._t||c.sd)>=2:false,nb=s.bt>0;
  return{done:okA(s.k),ok:o,val:pv?(okA(s.k)?null:undefined):s.sd?(s.sc??5):undefined,unit:'分',t:c.sx||'最困擾的不舒服',low:true,same:c.sx||undefined,bad:nb,al:nb?['當天聯絡',(d3?'滿 3 天沒有好轉':'沒有好轉')+'：今天聯絡開藥醫師，不自己停藥換藥']:null,rec:[['最後一天',c.ty==='有結束日'?c.ed+(s.e?'，'+OKT[s.e]:''):c.ty||''],['比開始時',s.bt===undefined?'':['好一些','一樣','更糟'][s.bt]]]}}};

const MQ=['怕忘記吃','怕拿錯包','擔心副作用','沒有'];
const MT=['早餐後','中餐後','晚餐後','早晚餐後','三餐後','睡前','需要時'],MC=['半顆','1 顆','2 顆','3 顆'];
T.MED={prev:{b:'help',t:'first',o:1,q:1},pc:{kd:'改量',n:'血壓藥',tm:'早餐後',ct:'2 顆',oc:'1 顆'},
 cfg:[['opt','kd','今天這顆藥',['新開','改量','改時間','停掉','沒有改']],['text','n','藥名'],['opt','tm','什麼時候吃',MT],['opt','ct','每次幾顆',MC],['opt','oc','以前每次幾顆',MC],['opt','ot','以前什麼時候吃',MT],['num','nn','今天一共改了幾處','1 處就不用填']],
 show:{oc:c=>c.kd==='改量',ot:c=>c.kd==='改時間',tm:c=>c.kd!=='停掉',ct:c=>c.kd!=='停掉'},
 c0:x=>x.drugs[0]?{n:x.drugs[0].brand}:{},
 need:c=>!c.kd?'先選這顆藥今天怎麼了':!c.n?'先填藥名':c.kd==='停掉'?'':!c.tm||!c.ct?'先選什麼時候吃、每次幾顆':c.kd==='改量'&&(!c.oc||c.oc===c.ct)?'先選以前每次幾顆':c.kd==='改時間'&&(!c.ot||c.ot===c.tm)?'先選以前什麼時候吃':'',
 slip:(s,c)=>[c.kd==='停掉'?`${c.n}：停掉了，不要再吃。剩的帶回藥局。`:`${c.n}：${c.tm}，每次 ${c.ct}${c.kd==='改量'?`（以前 ${c.oc}）`:c.kd==='改時間'?`（以前${c.ot}）`:c.kd==='新開'?'（今天新開）':''}`,+c.nn>1?`今天共改 ${+c.nn} 處，每一包都看圈起來的地方。`:''].filter(Boolean),
 two:c=>c.kd==='改量'||c.kd==='改時間',
 op(c){const o=[[c.tm,c.ct,1]],a=MC.find(x=>x===c.oc&&x!==c.ct)||(c.ct==='1 顆'?'2 顆':'1 顆'),b=MT.find(x=>x===c.ot&&x!==c.tm)||(c.tm==='睡前'?'早餐後':'睡前');o.push([c.tm,a,0],[b,c.ct,0]);return mix(o,(c.n||'').length)},
 init:()=>({}),
 ask(s,p,c){return p&&p.q!==undefined&&p.q!==3&&s.pv===undefined?`上次說「${MQ[p.q]}」，現在做得到了嗎？`:c.kd==='停掉'?(!okA(s.x1)?`「${c.n}」停掉了。家裡剩的這包怎麼辦？`:s.q===undefined?'回家後，哪一件事最沒把握？':'做完了。'):!s.o?(this.two(c)?'這是今天改的藥。下一次，要吃哪一包？':'今天的藥。請指出是哪一包。'):!okA(s.t)?'什麼時候吃？吃幾顆？':this.two(c)&&!s.x?'舊的那一包，要放哪裡？':s.q===undefined?'回家後，哪一件事最沒把握？':'做完了。'},
 view(s,p,c){let g=R(0,0,360,290,A3);const two=this.two(c),nm=cl(c.n||'藥名',9);
  const bag=(x,y,old,tm,ct)=>R(x+4,y+5,142,196,SH)+PA(`M${x},${y} h142 v196 h-142Z`,'#fff')+R(x,y,142,30,old?'#5E6C79':A)+tx(x+71,y+21,old?'舊藥袋':'新藥袋 '+ms(c._t),14.5,{w:700,f:'#fff'})+tx(x+12,y+58,nm,nm.length>7?13:15,{a:'start',w:800})+tx(x+12,y+90,'每次',14,{a:'start'})+tx(x+62,y+94,ct||'',22,{a:'start',w:800})+tx(x+12,y+124,tm||'',17,{a:'start',w:700})+PA(`M${x+12},${y+142} h118 M${x+12},${y+160} h118 M${x+12},${y+178} h80`,'none','stroke="#C9D4DE" stroke-width="3"');
  const ring=(cx,cy)=>PA(`M${cx-40},${cy-4} Q${cx-6},${cy-20} ${cx+34},${cy-6} Q${cx+42},${cy+18} ${cx},${cy+20} Q${cx-46},${cy+18} ${cx-42},${cy-2} Q${cx-36},${cy-16} ${cx+8},${cy-18}`,'none',`stroke="${RED}" stroke-width="4.5" stroke-linecap="round"`);
  if(c.kd==='停掉'){g+=bag(109,20,1,'','')+(okA(s.x1)?R(116,90,128,60,I)+tx(180,118,'不要再吃',20,{w:800,f:'#fff'})+tx(180,140,'帶回藥局回收',13.5,{f:'#fff'}):'')+tx(180,250,'今天停掉這一顆',15.5,{w:700,f:RED})}
  else{g+=B('b',1,'新藥袋',bag(18,20,0,c.tm,c.ct)+(c.kd==='改時間'?ring(62,138):c.kd==='改量'?ring(104,107):c.kd==='新開'?ring(66,72):''));
  if(two)g+=s.x?R(200,170,142,84,I)+tx(271,204,'不要再吃',20,{w:800,f:'#fff'})+tx(271,232,'帶回藥局回收',14,{f:'#fff'}):B('b',0,'舊藥袋',bag(198,20,1,c.ot||c.tm,c.oc||c.ct));
  g+=tx(18,250,s.o?(c.kd==='改量'?`${c.oc} 改成 ${c.ct}`:c.kd==='改時間'?`${c.ot} 改成 ${c.tm}`:c.kd==='新開'?'今天新開的藥':'和以前一樣'):two?'紅圈是今天改的地方':'先看藥袋',15.5,{a:'start',w:700,f:RED})}
  if(+c.nn>1)g+=tx(342,276,`今天共改 ${+c.nn} 處`,14,{a:'end',w:800});
  if(p&&p.q!==undefined&&p.q!==3)g+=tx(18,276,'上次沒把握：'+MQ[p.q],13.5,{a:'start'});
  let h='';if(p&&p.q!==undefined&&p.q!==3&&s.pv===undefined)h=ROW(BT('pv',0,'做得到了'),BT('pv',1,'還是沒把握'));
  else if(c.kd==='停掉'&&!okA(s.x1))h=ROW(BT('x1',1,'不要再吃，帶回藥局'),BT('x1',0,'吃完再停'))+FB(s,'x1','','醫師停掉了，剩的不要再吃，帶回藥局。');
  else if(c.kd!=='停掉'&&!s.o)h=s.b==='no'?'<p class="fb no">看上面的日期，吃新的、有紅圈的那一包。</p>':'<p class="hint">直接點藥袋</p>';
  else if(c.kd!=='停掉'&&!okA(s.t))h=ROW(...this.op(c).map((x,i)=>BT('t',i,x[0]+' '+x[1])))+FB(s,'t','','看藥袋上的字，再說一次。');
  else if(two&&!s.x)h=ROW(BT('x',1,'拿開，不要再吃',false,'m'),BT('xx',1,'吃完再換新的'))+(s.xx?'<p class="fb no">兩包一起吃會過量。舊的拿開，帶回藥局。</p>':'');
  else h=ROW(...MQ.map((t,i)=>BT('q',i,t,s.q===i)))+'<p class="hint">再拿真的那一包，做一次下一次怎麼吃。</p>';
  return SV(290,g,'圈藥袋')+h},
 act(s,a,v,p,c){if(a==='b'){if(s.o)return;ANS(s,'b',v===1);if(v===1)s.o=1}else if(a==='t'){const o=this.op(c)[v];ANS(s,'t',!!o&&o[2]===1)}else if(a==='x1')ANS(s,'x1',v===1);else s[a]=v},
 read(s,p,c){const st=c.kd==='停掉',rdy=st?okA(s.x1):s.o&&okA(s.t)&&(!this.two(c)||s.x),had=p&&p.q!==undefined&&p.q!==3,o=st?s.x1:rdy?(s.b==='first'&&s.t==='first'&&!s.xx?'first':'help'):s.b==='no'||s.t==='no'?'no':undefined;
  return{done:!!rdy&&s.q!==undefined,ok:o,val:s.q===undefined?undefined:had?(s.pv===0&&o!=='no'?0:1):s.q===3?0:1,unit:'件',t:had?'上次沒把握的事':'沒把握的事',low:true,goal:s.q===undefined?undefined:s.q===3?0:1,al:null,rec:[['今天改的',(c.kd||'')+(c.n?'：'+c.n:'')+(c.kd==='改量'?`，${c.oc} 改 ${c.ct}`:c.kd==='改時間'?`，${c.ot} 改 ${c.tm}`:'')+(+c.nn>1?`；共改 ${+c.nn} 處`:'')],['最沒把握',s.q===undefined?'':MQ[s.q]],['上次那件',s.pv===undefined?'':s.pv?'還是沒把握':'做得到了']]}}};
/* ===== 新版記錄頁的畫面 =====
 * 病人資料只放在這個分頁的記憶體；內容（句子、徵兆、來源）登入後由後端給，不放在公開檔案。 */
const H=()=>window.HCP,cp=o=>o==null?o:JSON.parse(JSON.stringify(o));
let L=null,root=null,U=null,LAST=null,SC=null,libP=null;
const GRP={'心血管':['CAD','AMI','HF'],'腦與神經':['STROKE','TBI','DEMENTIA'],'呼吸':['ASTHMA','COPD'],'腎與代謝':['AKD','CKD','DM'],'癌症':['HNC','LUNGCA','BREASTCA','CRC'],'手術與疼痛':['TJR','ERAS','PAIN'],'兒科':['DDH','NRDS'],'每個人':['INFECT','MED']};
const GP={};Object.entries(GRP).forEach(([g,a])=>a.forEach(p=>GP[p]=g));
const LVO=['119','急診','當場處理','當天聯絡','轉介'],URG=['119','急診'];
const OPS={SELF:'本人',FAM:'家人或照顧者',PICK:'代領的人',PHA:'藥師代點'};
const WHY=['沒做','不適用','答不出來','代領','住院中','醫囑改變'];
/* 每個病都問一次：[代碼, 名稱, 問句, 沒事的答案, 有事的答案, 下次可以沿用] */
const CM=[['list','藥單','藥袋上的藥，跟您現在吃的一樣嗎？','一樣','不一樣',1,'先知道他真的在吃什麼，再教別的。','寫下哪一顆；要停要改，由藥師聯絡開藥醫師。'],['otc','自己買的藥','有沒有吃成藥、中藥、保健品？','沒有吃','有吃',1,'最容易重複成分，病人常常不會主動講。','請他拿來或拍照，看成分有沒有重複。'],['miss','7 天漏藥','過去 7 天有沒有漏吃，或自己停掉？','都有吃','有漏吃或停掉',0,'效果不好時，先分清楚是藥沒效，還是沒吃到。','問原因：忘記、不舒服，還是不想吃。'],['er','急診或住院','上次見面後，有沒有去過急診或住院？','沒有去','有去',0,'去過的人，藥常常改過。','重新對一次藥單。'],['care','最在意的事','今天最想先弄清楚哪一件事？','沒有特別想問','有想問的',1,'先回答他最想知道的，他才聽得進別的。','先回答這一件。'],['alg','過敏','以前吃藥過敏過嗎？','沒有過敏','有過敏',1,'領新藥前一定要知道。','對一下今天的藥，也看病歷有沒有登記。']];
/* 第一次來沒有「上次見面」；MED 的教具本來就會問最在意的事，不重複問 */
const cmQ=r=>r[0]==='er'&&!(U.open&&U.open.n)?'最近 3 個月，有沒有去過急診或住院？':r[2];
const cmRows=()=>CM.filter(r=>!(r[0]==='care'&&U.ps.includes('MED')));
const same=(r,l)=>r[5]&&l&&l!==r[3];
const D=p=>L.pack[p];
let LSUP={sup:'',supT:''};
const newKey=()=>{let s='';const a=new Uint8Array(12);(window.crypto||{getRandomValues:x=>x.forEach((_,i)=>x[i]=Math.random()*256)}).getRandomValues(a);a.forEach(b=>s+=('0'+b.toString(16)).slice(-2));return'c59-'+s};
const fresh=o=>Object.assign({st:'start',mrn:'',src:H().lastSource()||'OPD',ward:'',ps:[],i:0,full:false,drugs:[],op:'SELF',ss:{},cm:{},cmt:{},disp:{},fix:'',other:null,rx:{},rxd:{},rxe:'',ed:'',fuo:{mode:'',date:'',role:''},nofuWhy:'',carry:{},pl:{},x:{beh:{ev:'',codes:[],stop:'',note:'',iv:[],acc:''},ref:{},dev:{},dvx:{},scr:{},iss:[],plan:{},giver:'',pri:{cat:'',text:''},con:[],dst:{},man:[],print:0,q:[],qt:'',qk:'',age:'',poly:'',sup:LSUP.sup,supT:LSUP.supT},xo:{},open:null,oe:'',t0:0,ph:0,pt:0,sos:null,fs:false,note:'',nofu:false,key:newKey(),kw:'',dq:'',grp:'',ask:null,err:''},o||{});
const off=p=>((H().S.boot.care||{}).off||[]).includes(p);
const live=p=>!!(L&&L.pack[p]&&T[p]&&H().packLive(p));
const e0=p=>U.ss[p];
/* 有沒有答錯過：重做或退一步都不能把「提醒後對」洗成「第一次就對」 */
const dirty=s=>/"(no|help)"/.test(JSON.stringify(s))||['fe','er','err','qe','xx','pe','ee','lk','e'].some(k=>s[k]&&s[k]!=='first');
const ctx=()=>({drugs:U.drugs.map(d=>H().drug(d)).filter(Boolean),today:H().today(),src:U.src,dev:(U.drugs.map(d=>H().drug(d)).filter(d=>d&&d.device)[0]||{}).device||''});
const prevOf=p=>U.open&&U.open.tools&&U.open.tools[p]||null;
const ps=p=>{const l=prevOf(p);return l&&l.s&&l.ver===p+'@'+L.ver?l.s:null};
const cfg=p=>Object.assign({_t:H().today()},e0(p).c);
const rd=p=>{const e=e0(p),r=T[p].read(e.s,ps(p),cfg(p));if(T[p].need&&T[p].need(cfg(p)))return{done:false,ok:undefined,val:undefined,unit:r.unit,t:r.t,low:r.low,yn:r.yn,al:null,rec:[]};/* 藥師還沒填的教具不算做過 */if(e.tn&&r.ok==='first')r.ok='help';return r};
const toolOn=p=>!off(p)&&!e0(p).man;
/* 逐句教回：一句還不會就是還不會；有一句要提醒就算提醒後；「這樣才算說對」全部答對才算第一次就對 */
const teach=p=>D(p).pas.map(t=>[t,1]).concat((D(p).tbx||[]).map(x=>[x[0],0]));
const tbOf=p=>{const a=e0(p).tb||{},v=Object.values(a);return v.includes('N')?'no':v.includes('P')?'help':D(p).pas.every(t=>a[t]==='Y')?'first':''};
const OKR={first:1,help:2,no:3};
const okTool=p=>toolOn(p)&&rd(p).done&&rd(p).ok||e0(p).mok||'';
const okOf=p=>{const a=okTool(p),b=tbOf(p);return a&&b?(OKR[a]>=OKR[b]?a:b):a||(b==='help'&&!D(p).pas.every(t=>e0(p).tb[t])?'':b)};
function addPack(p){if(U.ps.includes(p)||U.ps.length>=3)return;U.ps.push(p);const l=prevOf(p),t=T[p],c={};if(t.c0)Object.assign(c,t.c0(ctx())||{});if(l&&l.c)Object.assign(c,cp(l.c));
 (t.cfg||[]).forEach(f=>{if(f[0]==='rows'&&!c[f[1]])c[f[1]]=U.drugs.slice(0,f[3]).map(d=>({n:(H().drug(d)||{}).brand||''}))});
 U.ss[p]={c,s:t.init(ps(p),c),h:[],o:undefined,alt:0,fu:D(p).fu0||0,be:[],bn:0,lk:{},tb:{},hm:{off:0,a:[]},hr:'',tk:[],man:false,mok:'',tn:0};if(U.st==='care')U.ps.forEach(q=>{if(q===p)e0(q).o=undefined})}
function rmPack(p){U.ps=U.ps.filter(q=>q!==p);delete U.ss[p];U.i=Math.min(U.i,Math.max(0,U.ps.length-1))}
function reinit(){U.ps.forEach(p=>{const e=e0(p);if(!e.h.length){const l=prevOf(p);if(l&&l.c)e.c=Object.assign({},cp(l.c),e.c);e.s=T[p].init(ps(p),e.c)}})}

/* ---------- 接上次 ---------- */
let opT=0,opN=0;
function openPt(){const m=U.mrn;U.open=null;U.oe='';if(!H().MRN_RE.test(m))return;const n=++opN;U.oe='…';paintOpen();H().api('care.open',{mrn:m}).then(d=>{if(n!==opN||!U||U.mrn!==m)return;U.open=d;U.oe='';if(d.common)Object.keys(d.common.a||{}).forEach(k=>{if(U.cm[k]===undefined)U.cmt[k]=U.cmt[k]||''});carry();reinit();draw()},er=>{if(n!==opN||!U||U.mrn!==m)return;U.oe=er.message||'讀不到';paintOpen()})}
function paintOpen(){if(root)root.querySelectorAll('.c-opn').forEach(z=>z.innerHTML=openHtml());const b=root&&root.querySelector('#c-open');if(b){b.innerHTML=openHtml();const g=root.querySelector('#c-go');if(g)g.disabled=!canGo()}else if(root&&U&&U.st!=='start')draw()}
/* 上次問過、這次不用重問的：年齡照日期推算、科別病房、長期吃幾種；標「上次」，可以改 */
const inpS=s=>s==='IPD'||s==='DC';
function carry(){const h=U.open&&U.open.hand,t=H().today();if(!h)return;if(h.age&&!U.x.age){U.x.age=String(h.age.v);U.carry.age=h.age.d}if(h.poly&&!U.x.poly&&dn(h.poly.d,t)<=180){U.x.poly=h.poly.v;U.carry.poly=h.poly.d}
 if(h.ward&&!U.ward&&inpS(h.ward.src)===inpS(U.src)&&(!inpS(U.src)||dn(h.ward.d,t)<=7)){U.ward=h.ward.v;U.carry.ward=h.ward.d}}
function uncarry(){if(U.carry.age)U.x.age='';if(U.carry.poly)U.x.poly='';if(U.carry.ward)U.ward='';U.carry={}}
const was=k=>U.carry[k]?`<small class="was2">上次 ${X(U.carry[k].slice(5).replace('-','/'))} 的資料，不對就改</small>`:'';
/* 接手摘要：有資料才出現，照要先知道的順序 */
function handHtml(p){const o=U.open,h=o&&o.hand;if(!h)return'';const l=prevOf(p),e=e0(p),a=[],dd=x=>x?`<small>　${X(x.d.slice(5).replace('-','/'))}</small>`:'';
 if(h.sum)a.push(['上一位留的話',X(h.sum.t)+`<small>　${X([h.sum.who,h.sum.d.slice(5).replace('-','/')].filter(Boolean).join('，'))}</small>`]);
 if(h.pri&&h.pri.t)a.push(['他最在意',X(h.pri.t)+dd(h.pri)]);if(h.con&&h.con.t)a.push(['吃藥的顧慮',X(h.con.t)+dd(h.con)]);if(h.alg&&h.alg.t&&h.alg.t!=='沒有過敏')a.push(['過敏',X(h.alg.t)+dd(h.alg)]);
 const w=l&&l.tb?Object.keys(l.tb).filter(t=>l.tb[t]!=='Y'):[];if(w.length)a.push(['上次還說不好',X(w.join('；'))]);
 const due=l&&(o.fus||[]).some(f=>f.pack===p),hm=l&&l.hm&&l.hm.length?l.hm:l?[D(p).home]:[];
 return(a.length?`<dl class="hand">${a.map(x=>`<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join('')}</dl>`:'')+(due?`<div class="qrow hr"><p>上次約好回家做，有做到嗎？<small>${X(hm.join('；'))}</small></p><div class="bs">${[['ACH','有做到'],['PART','做到一部分'],['NOT','沒做到']].map(([k,t])=>`<button type="button" class="chip${k==='NOT'?' w':''}${e.hr===k?' on':''}" data-hr="${k}" aria-pressed="${e.hr===k}">${t}</button>`).join('')}</div>${e.hr==='NOT'?acts(['先問卡在哪裡：忘記、不會做，還是不想做。下面「回家要做」可以換一件比較容易的。']):''}</div>`:'')}
function openHtml(){const o=U.open;if(U.oe==='…')return'<p class="hint">正在找上次的紀錄，可以先往下選。</p>';if(U.oe)return`<p class="fb no">${X(U.oe)}。可以先記錄，存檔時會自動接上。</p>`;if(!o)return'';
 let h='';if(!o.n)h=o.alt?`<p class="fb no">這個號碼沒有紀錄。前面${o.alt.zero>0?'多 '+o.alt.zero+' 個 0':'少 '+(-o.alt.zero)+' 個 0'}的號碼有：${X(o.alt.date)} ${X(o.alt.dept)} ${X(o.alt.name)}。請對藥袋再輸入一次。</p>`:'<p class="hint">第一次來，今天是起點。</p>';
 else{const v=o.last[0];h=`<p class="c-same"><b>上次 ${X(v.date)}</b>　${X([v.dept,v.name,v.age?v.age+' 歲':'',v.who?v.who+' 藥師':''].filter(Boolean).join('，'))}${U.st==='start'?'<br><small>和眼前的人對得上，再往下。</small>':''}</p>`;
  const todo=Object.keys(o.tools).filter(p=>live(p)&&!U.ps.includes(p));if(todo.length&&U.st==='start')h+=`<div class="bs">${todo.slice(0,4).map(p=>`<button type="button" class="chip k" data-add="${p}">接著上次：${X(D(p).n)}${o.tools[p].todo?'（教具沒做完）':''}</button>`).join('')}</div>`}
 return h}
/* 上次交代要處理的事，和舊紀錄裡還沒解決的問題：放在危險徵兆後面，危險徵兆一進來就看得到 */
const DSP=[['KEEP','還在'],['DECLINED','病人不要'],['REFERRED','已經轉給別人'],['NOTPROB','其實不是問題'],['SKIP','這次沒處理']],SKW=[['TIME','時間不夠'],['ABSENT','病人不在或不能說話'],['NOTREL','和今天無關'],['OTHER','別人在處理']];
/* 摘要已經寫的（上次說不好的句子、用藥顧慮）不再列一次；這次問到、答對了，後端會自動結案 */
const openL=()=>{const o=U.open||{},h=o.hand||{};return(o.open||[]).filter(g=>!(g.k==='CON'&&h.con&&h.con.t)&&!(g.k==='TB'&&U.ps.includes(g.p)&&(prevOf(g.p)||{}).tb))};
function gapsHtml(){const o=U.open;if(!o)return'';const a=(o.gaps||[]).map(g=>({id:g.id,d:g.date,t:g.t,s:g.who?'交代給'+g.who:''})).concat(openL().map(g=>({id:g.id,d:g.date,t:g.t,s:g.next||'',long:g.long})));
 const li=g=>{const v=(U.disp[g.id]||{}).st,oth=v&&v!=='RESOLVED',op=oth||U.xo['d'+g.id];return`<li><span>${X(g.d.slice(5).replace('-','/'))}　${X(g.t)}${g.long?'<b class="long">拖很久了</b>':''}${g.s?`<small>　${X(g.s)}</small>`:''}</span><span class="two"><button type="button" data-ds="${X(g.id)}" data-v="RESOLVED" class="${v==='RESOLVED'?'on':''}" aria-pressed="${v==='RESOLVED'}">${v==='RESOLVED'?'✓ ':''}已經處理好</button><button type="button" data-dx="${X(g.id)}" aria-expanded="${!!op}">其他</button></span>${op?`<div class="bs ds">${DSP.map(([k,t])=>`<button type="button" class="chip${v===k?' on':''}" data-ds="${X(g.id)}" data-v="${k}" aria-pressed="${v===k}">${t}</button>`).join('')}</div>${v==='SKIP'?`<div class="bs ds"><span class="lb2">為什麼</span>${SKW.map(([k,t])=>`<button type="button" class="chip${U.disp[g.id].why===k?' on':''}" data-dw="${X(g.id)}" data-v="${k}">${t}</button>`).join('')}</div>`:''}`:''}</li>`};
 return a.length?`<section class="sec" id="s-old"><h2>以前留下、還沒解決的<em>解決了就點；沒點的下次還會出現</em></h2><ul class="fold">${a.slice(0,4).map(li).join('')}</ul>${a.length>4?`<details data-xo="gp" ${U.xo.gp?'open':''}><summary>還有 ${a.length-4} 件</summary><ul class="fold">${a.slice(4).map(li).join('')}</ul></details>`:''}</section>`:''}

/* ---------- 第一步：誰、哪個病 ---------- */
/* 用藥指導：重點卡逐項勾「講了」。rx 這次勾的、rxd 今天已經單獨存過的 */
const rxN=c=>((U.rx[c]||{}).t||[]).length,rxC=()=>U.drugs.filter(c=>rxN(c)),rxT=a=>H().rxItem.filter(z=>a.includes(z[0])).map(z=>z[1]).join('、'),brn=c=>(H().drug(c)||{}).brand||c;
const rxOn=()=>Object.fromEntries(rxC().map(c=>[c,{t:U.rx[c].t.slice(),say:U.rx[c].say||''}]));
const rxL=c=>{const o={},l=((U.open||{}).rx||{})[c];if(l)Object.assign(o,l.t);(U.rxd[c]||[]).forEach(k=>o[k]='NOW');return o};
const rxWas=c=>{const l=rxL(c),k=Object.keys(l);if(!k.length)return'';if(k.some(z=>l[z]==='NOW'))return`<small class="was2">今天存過：${X(rxT(k.filter(z=>l[z]==='NOW')))}</small>`;const d=k.map(z=>l[z]).sort().pop();return`<small class="was2">上次 ${X(d.slice(5).replace('-','/'))} 講過：${X(rxT(k.filter(z=>l[z]===d)))}</small>`};
function rxCard(c){if(!U.t0)U.t0=Date.now();const w=U,m=H().modal('<p class="hint">讀取中</p>',()=>{if(U===w&&!w.rxm)draw(`[data-card="${CSS.escape(c)}"]`)}),bar=m.box.querySelector('.actions-bar');w.rxm=0;m.box.classList.add('rxbox');
 const R=()=>U.rx[c]=U.rx[c]||{t:[],say:''},foot=e=>{const n=rxC(),o=U.drugs.filter(z=>z!==c&&!rxN(z)&&!(U.rxd[z]||[]).length)[0];bar.innerHTML=`<p>${e?`<b class="no">${e}</b>`:n.length?`已勾：${n.map(z=>X(brn(z))+' '+rxN(z)+' 項').join('，')}`:'講過的點一下，再按已完成指導'}</p><button type="button" class="btn ghost" data-close>關閉</button>${o&&rxN(c)?`<button type="button" class="btn ghost" data-rxn="${X(o)}">下一顆 ${X(cl(brn(o),8))}</button>`:''}<button type="button" class="btn rxgo" data-rxk>已完成指導</button>`};
 const paint=k=>{m.body.innerHTML=H().cardHtml(k,{on:Object.fromEntries(R().t.map(z=>[z,1])),last:rxL(c),say:R().say,sayLast:(z=>z?({Y:'第一次就對',P:'提醒後對',N:'還不會'}[z.v]):'')((((U.open||{}).rx||{})[c]||{}).say)})};
 foot();H().loadCard(c).then(k=>{paint(k);H().s1Watch(c,k,n=>{if(U!==w||!m.box.isConnected||w.rxm)return;const y=m.body.scrollTop;paint(n);m.body.scrollTop=y;H().toast('工作表1 剛更新，已換成最新內容')})},()=>paint({code:c,brand:brn(c),ing:(H().drug(c)||{}).ing||'',atc:'',active:true,fields:{},packs:[],staff:[]}));
 m.box.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b||U!==w)return;const d=b.dataset;if(d.rx){U.ph++;const r=R();r.t=r.t.includes(d.rx)?r.t.filter(z=>z!==d.rx):r.t.concat(d.rx);const on=r.t.includes(d.rx);m.box.querySelectorAll(`[data-rx="${d.rx}"]`).forEach(z=>{z.classList.toggle('on',on);z.setAttribute('aria-pressed',on)});return foot()}
  if(d.rxs){U.ph++;const r=R();r.say=r.say===d.rxs?'':d.rxs;m.box.querySelectorAll('[data-rxs]').forEach(z=>{const on=r.say===z.dataset.rxs;z.classList.toggle('on',on);z.setAttribute('aria-pressed',on)});return foot()}
  if(d.rxn){U.ph++;w.rxm=1;m.close();return rxCard(d.rxn)}if(d.rxk!==undefined){U.ph++;if(!rxN(c)&&(R().say||!rxC().length))return foot('至少點一項講過的');w.rxm=1;m.close();w.rxm=0;return rxAsk()}})}
function rxAsk(){U.ask='rx';U.rxe='';draw()}
const rxMiss=()=>!H().MRN_RE.test(U.mrn)?'病歷號':!U.src?'病人來源':'';
/* 按「已完成指導」：沒選疾病先建議，不選也能存 */
function rxHtml(){const a=rxC(),no=U.drugs.filter(c=>!rxN(c)&&!(U.rxd[c]||[]).length),nm=U.ps.map(p=>D(p).n).join('、'),sg=sugP(),m=U.xo.rxm||(U.xo.rxm=rxMiss());
 return`<h2 tabindex="-1">${U.ps.length?'用藥指導勾好了':'要不要接著講疾病？'}</h2>${a.map(c=>`<p class="rxr"><b>${X(brn(c))}</b>　${X(rxT(U.rx[c].t))}${U.rx[c].say?'；請他說：'+OKT[{Y:'first',P:'help',N:'no'}[U.rx[c].say]]:''}</p>`).join('')}${no.length?`<p class="hint">沒勾的這次不會記：${X(no.map(brn).join('、'))}</p>`:''}
 ${m?`<div class="c-id"><label>病歷號<input id="c-mrn2" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" value="${X(U.mrn)}" placeholder="照藥袋輸入，前面的 0 也要"></label></div><div class="bs">${cod('病人來源').map(x=>`<button type="button" class="chip${U.src===x.code?' on':''}" data-src="${X(x.code)}">${X(x.text)}</button>`).join('')}</div><div class="c-opn" aria-live="polite">${openHtml()}</div>`:''}
 ${U.ps.length?`<div class="bs"><button type="button" class="go" data-do="rxwith">${U.st==='care'?'回去教完'+X(nm)+'，一起存':'接著教'+X(nm)+'，一起存'}</button></div>`:`<p class="st5">建議選疾病繼續，會一起存，下次接得更完整</p><div class="bs">${sg.map(p=>`<button type="button" class="chip k" data-rxadd="${p}">＋ ${X(D(p).n)}</button>`).join('')}<button type="button" class="chip" data-do="rxpick">${sg.length?'其他疾病':'去選疾病'}</button></div>`}
 <p class="st5">今天教的是誰</p><div class="bs">${Object.entries(OPS).map(([k,v])=>`<button type="button" class="chip${U.op===k?' on':''}" data-op="${k}">${v}</button>`).join('')}</div>${supHtml()}
 ${U.rxe?`<p class="fb no">${X(U.rxe)}</p>`:''}<div class="bs rxe"><button type="button" class="go${U.ps.length?' alt':''}" data-do="rxsave">${U.ps.length?'先只存用藥指導':'不選，只存用藥指導'}</button></div>`}
function goCare(){U.ask=null;U.xo.rxm='';if(U.st!=='care'){U.st='care';U.i=0;if(!U.t0)U.t0=Date.now();if(!U.open&&!U.oe)openPt();draw();return scrollTo(0,0)}draw()}
function rxSave(){const m=rxMiss()||(ugy()&&(!U.x.sup||!U.x.supT)?'督導方式和老師':'');if(m){U.rxe='還差：'+m;return draw()}const R=rxOn(),cs=Object.keys(R);if(!cs.length){U.ask=null;return draw()}LSUP={sup:U.x.sup,supT:U.x.supT};U.ask=null;U.xo.rxm='';
 const stay=U.ps.length>0,x=U.x,key=stay?newKey():U.key,pl={key,mrn:U.mrn.toUpperCase(),source:U.src,ward:U.ward.trim(),drugs:cs,op:U.op,sec:Math.max(1,Math.round((Date.now()-(U.t0||Date.now()))/1000)),fix:stay?'':U.fix,ed:U.ed,rx:R,x:{sup:lrn()?x.sup:'',supT:lrn()?x.supT:'',age:+x.age<=120?x.age:'',poly:x.poly,dst:Object.fromEntries(cs.filter(c=>(x.dst[c]||{}).st).map(c=>[c,{st:x.dst[c].st}]))}};
 const snap=stay?Object.assign(cp(U),{key,st:'start',ps:[],ss:{},i:0}):U,rows=`<table class="tb"><caption>用藥指導</caption>${cs.map(c=>`<tr><th scope="row">${X(brn(c))}</th><td>${X(rxT(R[c].t))}${R[c].say?'；請他說：'+OKT[{Y:'first',P:'help',N:'no'}[R[c].say]]:''}</td></tr>`).join('')}</table>`,sv=()=>{const o=Object.assign({},U.rxd);cs.forEach(c=>o[c]=[...new Set([...(o[c]||[]),...R[c].t])]);return o};
 H().lastSource(U.src);if(stay){const d=sv();H().obCare(pl,snap);U.rxd=d;U.rx={};cs.forEach(c=>delete U.x.dst[c]);H().toast('用藥指導收下了，接著教'+U.ps.map(p=>D(p).n).join('、'));return goCare()}
 const sl=cs.some(c=>fldOk(okCard(c),'how').length);LAST={it:null,rows,slip:sl?slipHtml():'',later:[],ph:U.ph,pt:U.pt,sec:pl.sec,g:GP.MED,ok:0,same:{t:'接著教疾病',to:'#s-ps',o:{mrn:U.mrn,ward:U.ward,drugs:U.drugs.slice(),op:U.op,ed:U.ed,rxd:sv()},age:x.age,poly:x.poly}};
 U=fresh({st:'done',src:snap.src});LAST.it=H().obCare(pl,snap);draw();scrollTo(0,0)}
/* 同一位接著做另一件：病人資料和藥帶過去，不重填 */
function sameP(){const s=LAST&&LAST.same;if(!s)return;U=fresh(Object.assign({src:LAST.same.src||U.src},s.o));U.x.age=s.age;U.x.poly=s.poly;openPt();draw();const n=root.querySelector(s.to);if(n)n.scrollIntoView({block:'start'})}
const canGo=()=>H().MRN_RE.test(U.mrn)&&!!U.src&&U.ps.length>0;
const fixBar=()=>U.fix?`<p class="act draft"><span>這一筆會取代 ${X(U.fix)}。原本那筆留著，成效只算新的這筆。</span><button type="button" class="chip" data-do="nofix">改成新增一筆</button></p>`:'';
/* 選了藥就建議疾病：照藥品卡的對照，還沒確認的排後面 */
const sugP=()=>{const a=[],b=[];U.drugs.forEach(c=>((H().drug(c)||{}).packs||[]).forEach(p=>{const q=/\?$/.test(p),k=p.replace(/\?$/,'');if(live(k)&&!U.ps.includes(k)&&!a.includes(k)&&!b.includes(k))(q?b:a).push(k)}));return a.concat(b).filter(p=>p!=='MED').slice(0,4)};
function start(){const k=U.kw.trim().toLowerCase(),list=L.order.filter(p=>live(p)&&(!U.grp||GP[p]===U.grp)&&(!k||(D(p).n+D(p).tool+p).toLowerCase().includes(k)));
 const S=(H().S.boot.codes||{})['病人來源']||[],u=H().S.boot.units||{wards:[],depts:[]},inp=U.src==='IPD'||U.src==='DC';
 return`<div class="c-wrap"><div class="c-top"><h1>${U.fix?'更正紀錄':'先看危險，再讓病人動手'}</h1><button type="button" class="lk" data-do="score">成效</button></div>${H().oldDraft&&H().oldDraft()?'<p class="act draft"><span>舊畫面還有一筆沒送出的紀錄。</span><span class="bs"><button type="button" class="chip k" data-do="dopen">打開送完</button><button type="button" class="chip" data-do="ddrop">不要了</button></span></p>':''}
 ${fixBar()}<section class="sec"><h2>1　病人</h2><div class="c-id"><label>病歷號<input id="c-mrn" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" maxlength="20" value="${X(U.mrn)}" placeholder="照藥袋輸入，前面的 0 也要"></label>
 <label>${inp?'病房':'科別'}（選填）<input id="c-ward" autocomplete="off" list="c-wl" value="${X(U.ward)}" placeholder="${inp?'8B-29/心臟內科':'心臟血管內科'}">${was('ward')}</label><label>年齡（選填）<input id="c-age" inputmode="numeric" maxlength="3" autocomplete="off" value="${X(U.x.age)}" placeholder="例如 78">${was('age')}</label><datalist id="c-wl">${(inp?u.wards:u.depts).map(x=>`<option value="${X(x)}">`).join('')}</datalist></div>
 <div class="bs">${S.map(x=>`<button type="button" class="chip${U.src===x.code?' on':''}" data-src="${X(x.code)}">${X(x.text)}</button>`).join('')}</div><div id="c-open" aria-live="polite">${openHtml()}</div></section>
 <section class="sec"><h2>2　今天的藥<em>勾重點卡就能單獨存</em></h2>${drugBox()}</section>
 <section class="sec" id="s-ps"><h2>3　今天講哪個病<em>最多 3 個，先點的先做</em></h2>${(a=>a.length?`<div class="bs sg"><span class="lb2">這些藥常用在</span>${a.map(p=>`<button type="button" class="chip k" data-add="${p}">＋ ${X(D(p).n)}</button>`).join('')}</div>`:'')(sugP())}${U.ps.length?`<div class="bs" style="margin-bottom:8px">${U.ps.map((p,i)=>`<button type="button" class="chip on" data-rm="${p}" aria-label="拿掉${X(D(p).n)}">${i+1}　${X(D(p).n)}　×</button>`).join('')}</div>`:''}
 <div class="find"><input id="c-kw" type="search" placeholder="找疾病，例如：心衰竭" value="${X(U.kw)}" aria-label="找疾病"><button type="button" class="chip${U.grp?'':' on'}" data-grp="">全部</button>${Object.keys(GRP).map(g=>`<button type="button" class="chip${U.grp===g?' on':''}" data-grp="${g}">${g}</button>`).join('')}</div>
 <div class="shelf">${list.map(p=>`<button type="button" class="tile${U.ps.includes(p)?' on':''}" data-g="${GP[p]}" data-add="${p}"><span class="pic">${pic(p)}</span><span class="tt"><b>${X(D(p).n)}</b><i>${X(D(p).tool)}</i></span></button>`).join('')||'<p>找不到。換個字試試。</p>'}</div></section>
 <section class="sec"><details data-xo="ed" ${U.ed||U.xo.ed?'open':''}><summary>不是今天教的，要補登</summary><label class="cf"><span>哪一天教的（30 天內）</span><input id="c-ed" type="date" min="${da(H().today(),-30)}" max="${H().today()}" value="${X(U.ed)}"></label></details><button type="button" class="lk" data-do="other">不是用藥的問題，記在這裡</button></section></div>
 <div class="bar"><div class="c-wrap"><p>${U.err?`<b class="no">${X(U.err)}</b>`:U.ps.length?U.ps.map(p=>D(p).n).join('、'):'只講藥，勾重點卡就能存。講疾病，選好按開始'}</p><button type="button" class="go" id="c-go" data-do="go" ${canGo()?'':'disabled'}>開始</button></div></div>`}
/* 每顆藥：是不是新的、六項講了沒、重點卡（只給藥師看） */
const DST=[['NEW','新藥'],['ADJ','有調整'],['CONT','續用']];
const drugRow=(c,full)=>{const d=H().drug(c)||{brand:c},v=U.x.dst[c]||{};return`<li class="dr"><p><b>${X(d.brand)}${d.ha?'（高警訊）':''}</b><small>${X(cl(d.ing||'',34))}</small>${rxWas(c)}</p><div class="bs">${DST.filter(x=>full||x[0]!=='CONT').map(([k,t])=>`<button type="button" class="chip${v.st===k?' on':''}" data-dn="${X(c)}" data-v="${k}" aria-pressed="${v.st===k}">${t}</button>`).join('')}${full?`<button type="button" class="chip${v.six?' on':''}" data-six="${X(c)}" aria-pressed="${!!v.six}" title="名稱、劑型、用法、時間、作用、副作用">${v.six?'✓ ':''}六項都講了</button>`:''}<button type="button" class="chip k${rxN(c)?' on':''}" data-card="${X(c)}" aria-label="看${X(d.brand)}的用藥重點卡${rxN(c)?'，已勾 '+rxN(c)+' 項':''}">${rxN(c)?'✓ 已勾 '+rxN(c)+' 項':'看重點卡'}</button><button type="button" class="lk" data-dd="${X(c)}" aria-label="拿掉${X(d.brand)}">拿掉</button></div></li>`};
const lastDrugs=()=>{const a=(U.open&&U.open.last||[]).find(z=>z.drugs&&z.drugs.length);return a?a.drugs.filter(c=>H().drug(c)&&!U.drugs.includes(c)):[]};
const drugBox=()=>{const ld=lastDrugs();return`<div class="c-drug"><input id="c-dq" type="search" autocomplete="off" placeholder="藥名、成分或代碼，至少 2 個字" value="${X(U.dq)}" aria-label="找藥"><div id="c-dr">${drugRes()}</div>${ld.length?`<div class="bs sg"><span class="lb2">上次教過的藥</span>${ld.map(c=>`<button type="button" class="chip k" data-da="${X(c)}">＋ ${X(H().drug(c).brand)}</button>`).join('')}${ld.length>1?'<button type="button" class="lk" data-do="ldall">全部加入</button>':''}</div>`:''}${U.drugs.length?`<ul class="fold">${U.drugs.map(c=>drugRow(c,U.full)).join('')}</ul>${U.st==='start'?`<div class="rxd"><p>${rxC().length?'已勾 '+rxC().length+' 顆藥':'點「看重點卡」，講過的就勾'}</p><button type="button" class="go" data-do="rxdone" ${rxC().length?'':'disabled'}>已完成指導</button></div>`:rxC().length?'<p class="hint">勾好的會和疾病衛教一起存。</p>':''}`:''}</div>`};
const drugRes=()=>U.dq.trim().length<2?'':`<div class="bs">${H().searchDrugs(U.dq,6).map(d=>`<button type="button" class="chip" data-da="${X(d.code)}">${X(d.brand)}<small>　${X(cl(d.ing,28))}</small></button>`).join('')||'<span class="hint">找不到這個藥</span>'}</div>`;
const picM={};const pic=p=>picM[p]||(picM[p]=T[p].view(cp(T[p].tile||T[p].prev),null,Object.assign({_t:'2026-12-26'},T[p].pc||{})).match(/<svg[\s\S]*?<\/svg>/)[0].replace(/role="button" tabindex="0" |data-a="[^"]*" data-v="[^"]*" /g,'').replace('role="group"','aria-hidden="true"'));

/* ---------- 照護頁 ---------- */
const fmt=(r,v)=>v===undefined?'還沒做':v===null?'未評估':r.yn?r.yn[v]:v+(r.den?'/'+r.den:'')+' '+r.unit;
function cmp(r,l){if(!l||l.val==null||r.val===undefined)return'';if(r.val===null)return'這次沒評估，不能比';if(r.same!==undefined&&l.same!=null&&String(r.same)!==String(l.same))return'換了一件，重新起算';if(r.bad)return'數字變好也不算進步';if(r.val===l.val)return r.val===0&&r.low?'維持 0':'和上次一樣';return(r.val<l.val)===!!r.low?'比上次好':'比上次差'}
const lv=l=>`<span class="lv" data-l="${l}">${l}</span>`;
/* 所有選到的病，危險徵兆一起看；119 排最上面 */
const risk=()=>U.ps.flatMap(q=>D(q).opt.map((o,i)=>({q,i,o}))).filter(x=>x.o[1]!=='照常').sort((a,b)=>LVO.indexOf(a.o[1])-LVO.indexOf(b.o[1]));
const okI=q=>{const a=D(q).opt.map((o,i)=>o[1]==='照常'?i:-1).filter(i=>i>=0);return a[a.length-1]};
const oOf=q=>D(q).opt[e0(q).o];
const none=()=>U.ps.length>0&&U.ps.every(q=>oOf(q)&&oOf(q)[1]==='照常');
const urgent=q=>!!oOf(q)&&URG.includes(oOf(q)[1])||(toolOn(q)&&!!rd(q).al&&URG.includes(rd(q).al[0]));
const asked=()=>U.ps.length>0&&U.ps.every(q=>e0(q).o!==undefined);
const split=h=>{const i=h.indexOf('</svg>')+6;return h.slice(0,i)+`<div class="ctl">${h.slice(i)}</div>`};
const dead=h=>h.replace(/role="button" tabindex="0" |data-a="[^"]*" data-v="[^"]*" /g,'');
function stage(p){const e=e0(p),t=T[p],d=D(p),c=cfg(p),l=ps(p),lock=e.o===undefined,nd=t.need?t.need(c):'',need=lock?'':nd;
 if(off(p)||e.man){const w=e.mok;return`<div class="q"><small>${w?'今天記住這一句':'直接問一句'}</small><p>${X(w?(e.alt?d.alt[e.alt-1][1]:d.say):lock?'先看危險，再問病人':d.teach)}</p></div><div class="ctl" style="border-top:2px solid var(--ac)">${lock?'<p class="hint">先點上面的危險徵兆。</p>':`<ul class="pl">${d.pas.map(x=>`<li>${X(x)}</li>`).join('')}</ul><div class="bs" style="margin-top:10px">${Object.keys(OKT).map(k=>`<button type="button" class="b${w===k?' on':''}" data-mok="${k}">${OKT[k]}</button>`).join('')}</div>`}</div>${off(p)?'':'<div class="stbar"><button type="button" class="lk" data-do="man">改用教具</button></div>'}`}
 const r=rd(p),dn=!lock&&r.done;let v;
 if(lock||need){let h;try{h=t.view(nd?cp(t.tile||t.prev):e.s,nd?null:l,nd?Object.assign({_t:c._t},t.pc||{}):c)}catch(x){h='<svg viewBox="0 0 360 60"></svg>'}v=dead(h.match(/<svg[\s\S]*?<\/svg>/)[0])+`<div class="ctl"><p class="${need?'fb no':'hint'}">${need?X(need)+'。':'點「都沒有」就打開。'}</p></div>`}
 else v=split(t.view(e.s,l,c));
 return`<div class="q"><small>${dn?'做完了，今天記住這一句':X(d.tool)+'　轉給病人看'}</small><p>${lock?'先看危險，再轉給病人':need?'藥師先填一格':dn?X(e.alt?d.alt[e.alt-1][1]:d.say):X(t.ask(e.s,l,c))}</p></div><div id="c-tool" class="${lock||need?'lock':''}">${v}</div><div class="stbar"><button type="button" class="lk" data-do="undo" ${e.h.length?'':'disabled'}>退一步</button><button type="button" class="lk" data-do="reset" ${e.h.length?'':'disabled'}>重做</button>${U.fs?`<button type="button" class="go" data-do="back">${dn?'做完了，交回藥師':'交回藥師'}</button>`:`<button type="button" class="lk" data-do="fs" ${lock||need?'disabled':''}>放大給病人</button><button type="button" class="lk" data-do="man">不用教具，直接問一句</button>`}</div>`}
function cfgHtml(p){const t=T[p],c=e0(p).c;if(!t.cfg||off(p)||e0(p).man)return'';const fld=(f,path,val)=>{const[ty,k,lb,o]=f,pt=path+k,v=val[k];if(ty==='opt')return`<div class="cf"><span>${X(lb)}</span><div class="bs">${o.map(x=>`<button type="button" class="chip${v===x?' on':''}" data-c="${pt}" data-cv="${X(x)}">${X(x)}</button>`).join('')}</div></div>`;return`<label class="cf"><span>${X(lb)}</span><input data-ci="${pt}" type="${ty==='date'?'date':'text'}" ${ty==='num'?'inputmode="decimal"':''} maxlength="30" autocomplete="off" value="${X(v||'')}" placeholder="${X(o||'')}"></label>`};
 const h=t.cfg.filter(f=>!(t.show&&t.show[f[1]]&&!t.show[f[1]](c))).map(f=>{if(f[0]!=='rows')return fld(f,'',c);const a=c[f[1]]||[],n=Math.min(f[3],Math.max(1,a.filter(x=>x&&x.n).length+1));let s='';for(let i=0;i<n;i++)s+=`<div class="crow">${f[4].map(g=>(g[1]==='l'&&(a[i]||{}).t!=='要停')?'':fld(g,f[1]+'.'+i+'.',a[i]||{})).join('')}</div>`;return`<div class="cf"><span>${X(f[2])}</span>${s}</div>`}).join('');
 const nd=t.need?t.need(cfg(p)):'';return`<section class="sec cfg"><h2>藥師先填<em>${nd?X(nd):'填好了，要改再點'}</em></h2><p class="hint">填了會直接出現在病人動手做的畫面上。</p><details ${nd||e0(p).co?'open':''} data-co><summary>${X(D(p).tool)}要用的資料</summary>${h}</details></section>`}
const atc=re=>ctx().drugs.some(d=>re.test(d.atc||''));
function remind(){const a=[];if(atc(/^(J01|N02|M01)/))a.push('新的抗生素或止痛藥：過敏再問一次。');if(U.ps.includes('DM')||atc(/^A10/))a.push('生病吃不下，當天打電話。用胰島素的人不可自己停基礎胰島素；吐到喝不下、意識不清或很喘，直接去急診或打 119。');return a}
/* ---------- 這個病要先確認的事：一題一問，答案直接點；每題寫明為什麼問，點到要留意的就寫接著做什麼 ---------- */
const cl0=t=>t.replace(/^!/,'');
const lkPrev=p=>{const v=U.open&&U.open.lk&&U.open.lk[p]&&U.open.lk[p].a||{},o={};(D(p).lk||[]).forEach(r=>{const a=(v[r[0]]||[]).filter(x=>r[4].some(y=>cl0(y)===x));if(a.length)o[r[0]]=a});return o};
const lkWarn=(p,a)=>(D(p).lk||[]).map(r=>{const w=(a[r[0]]||[]).filter(x=>r[4].includes('!'+x));return w.length?r[0]+' '+w.join('、'):''}).filter(Boolean);
const lkAct=(r,t)=>(r[6]||{})[t]||(r[4].includes('!'+t)?(r[6]||{})['*']||'':'');
const lkNote=(p,a)=>(D(p).lk||[]).map(r=>{const w=(a[r[0]]||[]).filter(x=>r[4].includes('!'+x));return w.length?r[0]+' '+w.join('、')+'。'+[...new Set(w.map(x=>lkAct(r,x)).filter(Boolean))].join(''):''}).filter(Boolean);
const acts=a=>{const b=[...new Set(a.filter(Boolean))];return b.length?`<p class="nxt"><b>接著</b>${b.map(x=>`<span>${X(x)}</span>`).join('')}</p>`:''};
function lkHtml(p){const e=e0(p),v=lkPrev(p),n=Object.keys(v).length,left=Object.keys(v).some(k=>!e.lk[k]);
 return`<section class="sec" id="s-lk"><h2>這個病要先確認的事<em>${n?'粗框是上次的答案，有變才改':'知道的點一下，不知道就空著'}</em></h2>${n&&left?'<button type="button" class="chip k" data-do="lksame">都和上次一樣</button>':''}<ul class="fold">${D(p).lk.map((r,i)=>`<li class="qrow"><p>${X(r[1])}<small>${X(r[5]||'')}${r[5]?'　':''}（${X(r[2])}${r[3]?'，可以點好幾個':''}）</small></p><div class="bs">${r[4].map((o,j)=>{const t=cl0(o);return`<button type="button" class="chip${o[0]==='!'?' w':''}${(e.lk[r[0]]||[]).includes(t)?' on':''}${(v[r[0]]||[]).includes(t)?' was':''}" data-lk="${i}" data-j="${j}" aria-pressed="${(e.lk[r[0]]||[]).includes(t)}">${X(t)}</button>`}).join('')}</div>${acts((e.lk[r[0]]||[]).map(t=>lkAct(r,t)))}</li>`).join('')}</ul></section>`}
/* ---------- 還有發現什麼：完整模式才出現，全部選填；代碼沿用原本的，指標接得起來 ---------- */
const cod=t=>((H().S.boot.codes||{})[t]||[]);
const V8=()=>H().S.boot.v38||{};
const chp=(k,v,t,on,w)=>`<button type="button" class="chip${w?' w':''}${on?' on':''}" data-${k}="${X(v)}" aria-pressed="${!!on}">${X(t)}</button>`;
const xd=(k,t,sub,body,n)=>`<details data-xo="${k}" ${U.xo[k]?'open':''}><summary>${t}${n?`<b class="n">${X(n)}</b>`:''}</summary><p class="hint">${sub}</p>${body}</details>`;
const devs=()=>U.drugs.map(c=>({c,b:(H().drug(c)||{}).brand||c,s:H().devSteps?H().devSteps(c):[]})).filter(x=>x.s.length);
function xHtml(){const x=U.x,b=x.beh,v=V8(),bc=cod('不當用藥行為').filter(c=>c.code!=='M12'),dv=devs(),last=(U.open&&U.open.last||[]).find(z=>z.age),dn=dv.filter(d=>Object.keys(x.dev[d.c]||{}).length);
 return`<section class="sec" id="c-x"><h2>還有發現什麼嗎<em>都是選填，有才點</em></h2>
 ${xd('beh','吃藥的方式有沒有問題','漏吃、自己停、重複吃都算。記下來，下一位才知道要追哪一件。',`<div class="bs">${chp('xe','NONE','問過了，沒有問題',b.ev==='NONE')}${chp('xe','FOUND','有問題',b.ev==='FOUND',1)}</div>${misHtml()}${b.ev==='FOUND'?`<p class="st5">是哪一種（可以點好幾個）</p><div class="bs">${bc.map(c=>chp('xb',c.code,c.text,b.codes.includes(c.code),1)).join('')}</div>${b.codes.includes('M01')?`<p class="st5">為什麼停掉</p><div class="bs">${Object.entries(v.stopR||{}).map(([k,t])=>chp('xs',k,t,b.stop===k)).join('')}</div>`:''}${b.codes.includes('M11')?`<input id="c-xn" maxlength="60" value="${X(b.note)}" placeholder="是什麼情形，不寫姓名、電話" aria-label="是什麼情形">`:''}<p class="st5">您怎麼處理（可以點好幾個）</p><div class="bs">${Object.entries(v.ivm||{}).filter(([k])=>k!=='REFER').map(([k,t])=>chp('xi',k,t,b.iv.includes(k))).join('')}</div><p class="st5">病人接受嗎</p><div class="bs">${Object.entries(v.acc||{}).map(([k,t])=>chp('xa',k,t,b.acc===k)).join('')}</div>`:''}`,b.ev==='FOUND'?b.codes.length+' 項':b.ev==='NONE'?'沒有':'')}
 ${dv.length?xd('dev','吸入器、針筒會不會用','請他做一次給您看，照步驟點。上次沒做到的排最前面，沒看到的空著。',dv.map(devHtml).join(''),dn.length?dn.length+' 支':''):''}
 ${xd('ref','要請誰一起處理','選了職類，再點是請他處理，還是當場已經一起處理了。',refHtml(),Object.keys(x.ref).length?Object.keys(x.ref).length+' 位':'')}</section>`}
/* 常見錯誤用法：疾病的和今天這幾顆藥的，每一條附修正說法 */
let MIS={k:'',a:null};
function misHtml(){const k=U.ps[U.i]+'|'+U.drugs.join();if(MIS.k!==k){MIS={k,a:null};H().misuse(U.ps[U.i],U.drugs).then(a=>{if(MIS.k===k){MIS.a=a;const b=root&&root.querySelector('#c-mis');if(b)b.innerHTML=misIn()}},()=>{if(MIS.k===k)MIS.a=[]})}
 return`<div id="c-mis">${misIn()}</div>`}
function misIn(){return!MIS.a||!MIS.a.length?'':`<details class="qa" data-xo="mis" ${U.xo.mis?'open':''}><summary>常見的錯誤用法（${MIS.a.length}）</summary><ul class="pl">${MIS.a.map(z=>`<li><b>${X(z[0])}</b>：${X(z[1])}${z[2]?`<br>可以這樣說：${X(z[2])}`:''}${z[3]?'<small>（還沒審定，只給藥師參考）</small>':''}</li>`).join('')}</ul></details>`}
const VDT={PASS:['通過','g'],PARTIAL:['部分通過','y'],FAIL:['還不會','no'],NA:['還沒看完','']};
function devHtml(d){const x=U.x,r=x.dev[d.c]||{},m=x.dvx[d.c]||{},pv=(U.open&&U.open.dev||{})[d.c],no=pv?pv.no:[],st=d.s.slice().sort((a,b)=>no.includes(b.id)-no.includes(a.id)),v=Object.keys(r).length?H().devVerdict(d.c,r):'NA',er=H().devErrors(d.c),bad=Object.values(r).includes('N');
 return`<p class="st5">${X(d.b)}　<span class="st ${VDT[v][1]}">${VDT[v][0]}</span>${pv?`<small>　上次 ${X(pv.d.slice(5).replace('-','/'))} ${X((VDT[pv.v]||['看過'])[0])}</small>`:''}</p><ul class="fold">${st.map(k=>`<li><span>${X(k.text)}${k.critical?'<small>　關鍵步驟</small>':''}${no.includes(k.id)?'<b class="long">上次沒做到</b>':''}</span><span class="two">${[['Y','做對'],['N','做錯']].map(([z,t])=>`<button type="button" data-xd="${X(d.c)}|${X(k.id)}" data-v="${z}" class="${r[k.id]===z?'on':''}">${t}</button>`).join('')}</span></li>`).join('')}</ul>${bad?acts(['做錯的那一步，您示範一次，再請他從頭做一遍。'])+(er.length?`<p class="st5">他是怎麼做錯的（有才點）</p><div class="bs">${er.map(z=>`<button type="button" class="chip w${(m.er||[]).includes(z.code)?' on':''}" data-de="${X(d.c)}|${X(z.code)}">${X(z.text)}</button>`).join('')}</div>`:'')+`<p class="st5">要不要加輔具</p><div class="bs">${cod('輔具').map(z=>`<button type="button" class="chip${m.aid===z.code?' on':''}" data-dai="${X(d.c)}|${X(z.code)}">${X(z.text)}</button>`).join('')}</div>`:''}<div class="bs"><span class="lb2">誰在操作</span>${cod('操作者').map(z=>`<button type="button" class="chip${(m.op||(U.op==='FAM'?'CARER':'SELF'))===z.code?' on':''}" data-dop="${X(d.c)}|${X(z.code)}">${X(z.text)}</button>`).join('')}</div>`}
/* 跨職類：從生活難處建議職類；請他處理，或當場已經一起處理 */
const IRO={P11:'PHY',P12:'OT',P13:'PHY',P21:'PSY',P24:'PSY',P22:'NUR',P31:'SW',P32:'SW',P33:'DIET',P51:'CM',P52:'CM'};
const rolT=c=>(cod('職類').find(z=>z.code===c)||{}).text||c;
function refHtml(){const x=U.x,sg=[...new Set(x.iss.map(c=>IRO[c]).filter(Boolean))].filter(c=>!x.ref[c]);
 return`${sg.length?`<div class="bs sg"><span class="lb2">建議</span>${sg.map(c=>`<button type="button" class="chip k" data-xr="${c}">＋ ${X(rolT(c))}</button>`).join('')}</div>`:''}<div class="bs">${cod('職類').filter(c=>c.code!=='EXT'&&c.code!=='PHA').map(c=>chp('xr',c.code,c.text,!!x.ref[c.code])).join('')}</div>${Object.keys(x.ref).length?`<ul class="fold">${Object.keys(x.ref).map(c=>`<li><span>${X(rolT(c))}</span><span class="two"><button type="button" data-xg="${c}" data-v="REF" class="${x.ref[c]==='REF'?'on':''}">請他處理</button><button type="button" data-xg="${c}" data-v="DONE" class="${x.ref[c]==='DONE'?'on':''}">當場一起處理了</button></span></li>`).join('')}</ul>`:''}`}
/* ---------- 生活上有沒有難處：全人快篩，題目代碼沿用；沒有就一下帶過，心情那題要另外問 ---------- */
const SCQ=[['PHY','身體','病情一直不穩，或吞藥、看字、開藥瓶有困難嗎？','身體做不到，教再多也吃不對。'],['LIT','看懂藥袋','看不懂藥袋、聽不懂說明，或觀念有錯嗎？','看不懂的人，要換成圖或請家人一起聽。'],['SUP','幫手、費用、生活','沒人幫忙、藥費或領藥有困難，或飲食菸酒要改嗎？','沒人幫、領不到藥，回家就斷藥。'],['EMO','心情','最近很悶、很焦慮，或不想治療了嗎？','心情不好的人，最容易自己停藥。'],['COORD','藥師判斷','看很多家醫院，或藥單和實際吃的對不起來？','不用問病人，看藥單和雲端藥歷。']];
/* 代碼的意思不變，只把字寫白 */
const PT={P11:'病情還不穩（血壓、血糖、症狀）',P12:'吞藥、看字、手或器材有困難',P13:'藥有問題（重複、對不起來）',P22:'看不懂或聽不懂',P23:'沒學過，或觀念不對',P31:'沒有人幫忙',P32:'付不起，或領不到藥',P33:'生活習慣要改（飲食、菸酒、作息）',P51:'病很多，或很複雜',P52:'跨院資訊接不上'};
const SPL=[['DONE','當場處理好'],['HOME','放進回家要做'],['FU','下次再看'],['REF','轉給別人'],['NONE','這次不處理']],SPW=[['REFUSE','病人不要'],['NEXT','說好下次處理'],['OTHER','別人在處理'],['TIME','時間不夠']];
const scrWhy=()=>{const a=[];if(+U.x.age>=65)a.push(U.x.age+' 歲');if(U.src==='IPD')a.push('住院');if(U.src==='DC')a.push('出院前');if(U.drugs.some(c=>(H().drug(c)||{}).ha))a.push('有高警訊藥');return a};
function scrHtml(){const x=U.x,w=scrWhy(),V=V8().screen||{},IT=c=>PT[c]||(cod('發現問題').find(z=>z.code===c)||{}).text||c,n=Object.keys(x.scr).length,op=U.xo.scr!==undefined?U.xo.scr:w.length||n,sr=V8().siRoles||[];
 return`<section class="sec" id="s-scr"><h2>生活上有沒有難處<em>${w.length?X(w.join('、'))+'，建議問完':'選填'}</em></h2><details data-xo="scr" ${op?'open':''}><summary>五件事${n?`<b class="n">${n}/5</b>`:''}</summary>
 <button type="button" class="chip k" data-do="scrno">身體、看懂、幫手、藥單都沒有困難</button><ul class="fold">${SCQ.map(([k,t,q,y])=>`<li class="qrow"><p>${q}<small>${t}　${y}</small></p><div class="bs"><button type="button" class="chip${x.scr[k]==='N'?' on':''}" data-sc="${k}" data-v="N">沒有</button><button type="button" class="chip w${x.scr[k]==='Y'?' on':''}" data-sc="${k}" data-v="Y">有</button></div>${x.scr[k]==='Y'?`<p class="st5">是哪一種（可以點好幾個）</p><div class="bs">${((V[k]||[])[1]||[]).map(c=>`<button type="button" class="chip w${x.iss.includes(c)?' on':''}" data-si="${c}" aria-pressed="${x.iss.includes(c)}">${X(IT(c))}</button>`).join('')}</div>${((V[k]||[])[1]||[]).filter(c=>x.iss.includes(c)).map(c=>c==='P24'?`<div class="nxt r"><b>現在就處理</b><span>陪著他，不讓他一個人離開。有立即危險打 119。給他安心專線 1925（24 小時）。今天一定要轉給下面其中一位。</span></div><div class="bs">${sr.map(z=>`<button type="button" class="chip${x.siR===z?' on':''}" data-sr="${z}" aria-pressed="${x.siR===z}">轉給${X(rolT(z))}</button>`).join('')}</div>`:`<div class="bs pl2"><span class="lb2">${X(cl(IT(c).replace(/（.*/,''),14))}，怎麼處理</span>${SPL.map(([z,t2])=>`<button type="button" class="chip${(x.plan[c]||{}).a===z?' on':''}" data-sp="${c}|${z}">${t2}${z==='REF'&&IRO[c]?'（'+X(rolT(IRO[c]))+'）':''}</button>`).join('')}</div>${(x.plan[c]||{}).a==='NONE'?`<div class="bs pl2"><span class="lb2">為什麼</span>${SPW.map(([z,t2])=>`<button type="button" class="chip${x.plan[c].why===z?' on':''}" data-sw2="${c}|${z}">${t2}</button>`).join('')}</div>`:''}`).join('')}`:''}</li>`).join('')}</ul>${U.op==='FAM'||x.scr.SUP==='Y'?`<div class="bs"><span class="lb2">回家誰給藥</span>${Object.entries((H().S.boot.v481||{}).giver||{}).map(([k,t])=>`<button type="button" class="chip${x.giver===k?' on':''}" data-gv="${k}">${X(t)}</button>`).join('')}</div>`:''}</details></section>`}
let XR={k:'',a:null,e:''},xrT=0;
/* 每一題點開才看回答；data-xo 記住開著的題，畫面重畫也不會收起來 */
const qCard=q=>`<details class="qa" data-xo="q:${X(q.id)}" ${U.xo['q:'+q.id]?'open':''}><summary>${X(q.q)}${U.x.q.some(z=>z.id===q.id)?'<b class="n">記下了</b>':''}</summary><p class="hint">${X(q.packName||'')}${q.pub&&q.pub!=='OK'?'　還沒核定，只給藥師參考，不要照著念':''}</p>${H().qCheck(q).map(([t,a])=>`<div class="nxt"><b>回答前先確認：${X(t)}</b><ul class="pl">${a.map(z=>`<li>${X(z)}</li>`).join('')}</ul></div>`).join('')}${String(q.a||'').split('\n').filter(Boolean).map(l=>`<p>${X(l)}</p>`).join('')}<button type="button" class="chip k" data-xq="${X(q.id)}">${U.x.q.some(z=>z.id===q.id)?'拿掉這一題':'記下這一題'}</button>${q.att?` <button type="button" class="chip" data-att="${X(q.id)}">看附件</button>`:''}</details>`;
/* 每個病各存一份：換病、重畫都不會停在「讀取中」 */
const QB={},QK=()=>H().NEED.concat([['ETC','其他常問']]),qIn=(q,n)=>{const o=H().needOf(q);return n==='ETC'?!Object.keys(o).length:!!o[n]};
const qBox=()=>QB[U.ps[U.i]]||{};
const cRes=()=>{const n=U.x.qn;if(!n)return'';const b=qBox();if(b.e)return`<p class="fb no">題庫沒有讀到（${X(b.e)}）</p><button type="button" class="chip k" data-do="qre">再讀一次</button>`;if(!b.a)return'<p class="hint">題目讀取中，等幾秒就會出現</p>';const a=b.a.filter(q=>qIn(q,n)).sort((x,y)=>(x.pub==='OK'?0:1)-(y.pub==='OK'?0:1));return a.length?`<p class="hint">點題目，看怎麼回答。</p>`+a.slice(0,U.x.qa?99:5).map(qCard).join('')+(a.length>5&&!U.x.qa?`<button type="button" class="chip" data-do="qall">顯示全部 ${a.length} 題</button>`:''):'<p class="hint">這一類還沒有題目，打關鍵字找，或寫在下面。</p>'};
const xRes=()=>{const k=U.x.qk.trim();if(k.length<2)return'';if(XR.k!==k)return'<p class="hint">找一下</p>';if(XR.e)return`<p class="fb no">${X(XR.e)}</p>`;if(!XR.a)return'<p class="hint">找一下</p>';return XR.a.length?XR.a.slice(0,6).map(qCard).join(''):'<p class="hint">沒有這一題，寫在下面。</p>'};
/* 類別：讀到題目後寫出題數，沒有題目的類別不出現 */
const qCats=()=>{const b=qBox(),x=U.x;if(b.a&&!b.a.length)return'<p class="hint">這個主題沒有自己的題目。打關鍵字，會找所有疾病的題目。</p>';return`<div class="bs">${QK().map(([k,t])=>{const c=b.a?b.a.filter(q=>qIn(q,k)).length:null;return c===0&&x.qn!==k?'':`<button type="button" class="chip${x.qn===k?' on':''}" data-qn="${k}" aria-pressed="${x.qn===k}" aria-expanded="${x.qn===k}">${t}${c===null?'':`　${c}`}</button>`}).join('')}</div>`};
const qPaint=()=>{if(!root||!U||U.st!=='care')return;const c=root.querySelector('#c-qc'),b=root.querySelector('#c-xc');if(c){const f=c.contains(document.activeElement)&&document.activeElement.dataset.qn;c.innerHTML=qCats();if(f){const n=c.querySelector(`[data-qn="${f}"]`);if(n)n.focus({preventScroll:true})}}if(b)b.innerHTML=cRes()};
function qPack(again){const p=U.ps[U.i],b=QB[p];if(!p||b&&(b.a||!b.e||!again))return;const m=QB[p]={},ok=a=>{m.a=a||[]},no=e=>{m.e=e&&e.code==='NET'?'網路不通':'伺服器忙'};H().loadQuestions(p).then(ok,()=>new Promise(r=>setTimeout(r,1200)).then(()=>H().loadQuestions(p)).then(ok,no)).then(qPaint)}
/* 病人還問了什麼：快速、完整都有，類別直接看得到，點了就展開 */
function qSec(){const x=U.x,n=x.q.length+(x.qt.trim()?1:0);return`<section class="sec qs" id="s-q"><h2>病人還問了什麼<em>選填，有問才點</em>${n?`<b class="n">${n} 題</b>`:''}</h2>${x.q.length?`<div class="bs"><span class="lb2">記下的</span>${x.q.map(q=>`<button type="button" class="chip on" data-xq="${X(q.id)}" aria-label="拿掉這一題">${X(cl(q.q,30))}　×</button>`).join('')}</div>`:''}<p class="st5">${X(D(U.ps[U.i]).n)}的題庫，用類別找</p><div id="c-qc">${qCats()}</div><div id="c-xc" aria-live="polite">${cRes()}</div><div class="c-drug"><input id="c-xk" type="search" autocomplete="off" value="${X(x.qk)}" placeholder="或打關鍵字，例如：葡萄柚" aria-label="找核定過的回答"><div id="c-xr" aria-live="polite">${xRes()}</div></div><input id="c-xt" maxlength="60" value="${X(x.qt)}" placeholder="找不到的問題寫這裡，不寫姓名、電話" aria-label="找不到的問題"></section>`}
function xFind(){clearTimeout(xrT);const k=U.x.qk.trim();const pt=()=>{const b=root&&U&&U.st==='care'&&root.querySelector('#c-xr');if(b)b.innerHTML=xRes()};if(k.length<2||XR.k===k&&XR.a)return pt();XR={k,a:null,e:''};pt();xrT=setTimeout(()=>H().api('qsearch',{q:k}).then(a=>{if(XR.k===k){XR.a=a||[];pt()}},e=>{if(XR.k===k){XR.e=e.message;pt()}}),350)}
const ugy=()=>((H().S.boot.user||{}).learner)==='UGY',lrn=()=>ugy()||((H().S.boot.user||{}).learner)==='PGY';
function supHtml(){if(!lrn())return'';const x=U.x,t=H().S.boot.supervisors||[];return`<section class="sec" id="c-sup"><h2>學員紀錄<em>${ugy()?'學生要填，才存得進去':'選填'}</em></h2><div class="bs">${cod('督導方式').filter(c=>!ugy()||c.code!=='IND').map(c=>chp('xu',c.code,c.text,x.sup===c.code)).join('')}</div><label class="cf"><span>督導教師</span><select id="c-xst"><option value="">請選</option>${t.map(z=>`<option value="${X(z.pid)}"${x.supT===z.pid?' selected':''}>${X(z.name)}${z.teacher?'（臨床教師）':''}</option>`).join('')}</select></label>${t.length?'':'<p class="hint">還沒有可以選的老師。請老師先登入這個平台一次，再重新整理。</p>'}</section>`}
/* 選了一半的，完成前說清楚缺哪一格 */
function xMiss(){const x=U.x,b=x.beh;if(b.ev==='FOUND'){if(!b.codes.length)return['beh','吃藥的方式：是哪一種'];if(b.codes.includes('M01')&&!b.stop)return['beh','吃藥的方式：為什麼停掉'];if(b.codes.includes('M11')&&b.note.trim().length<2)return['beh','吃藥的方式：是什麼情形'];if(!b.iv.length&&!Object.keys(x.ref).length)return['beh','吃藥的方式：您怎麼處理'];if(!b.acc)return['beh','吃藥的方式：病人接受嗎']}
 if(x.iss.includes('P24')&&!(x.siR&&x.ref[x.siR]==='REF'))return['scr','有自傷想法：要轉給誰'];for(const k of Object.keys(x.scr))if(x.scr[k]==='Y'){const its=((V8().screen||{})[k]||[])[1]||[];if(!its.some(c=>x.iss.includes(c)))return['scr','生活上的難處：是哪一種'];for(const c of its)if(x.iss.includes(c)&&(x.plan[c]||{}).a==='NONE'&&!x.plan[c].why)return['scr','生活上的難處：為什麼這次不處理']}
 if(U.nofu&&!U.nofuWhy)return['fu','這次不追蹤的原因'];if(!U.nofu&&U.fuo.date&&(U.fuo.date<=H().today()||U.fuo.date>da(H().today(),365)))return['fu','下次的日期（明天到一年內）'];for(const m of x.man)if((m.n||'').trim()&&!(m.t||'').trim())return['man','交代下一位：是什麼事'];if(ugy()&&!x.sup)return['sup','督導方式'];if((ugy()||x.sup==='REV')&&!x.supT)return['sup','督導教師'];return null}
/* 每位病人都問一次；完整時「最在意的事」改成點選，再多問一題用藥顧慮 */
const CNA={ADE:'先說最常見的那一種，和哪一種要打電話。',COST:'問醫師有沒有便宜的選擇，或轉社工。',ACC:'一起排好下次領藥的日子和地點。',MEM:'用藥盒、手機鬧鐘，或請家人提醒。',BEL:'先聽他怎麼想，再說這顆藥是防什麼。'};
function cmAll(last){const v=H().S.boot.v51||{},x=U.x;return`<section class="sec" id="s-cm"><h2>每位病人都問一次<em>${U.ps.length>1?U.ps.length+' 個病共用，不用重問':'換一個病來也接得上'}</em></h2><ul class="fold">${cmRows().map(r=>{const k=r[0];if(k==='care')return`<li class="qrow"><p>${r[2]}<small>${r[6]}</small></p><div class="bs">${(v.pri||[]).slice().sort((a,b)=>(b[0]==='NONE')-(a[0]==='NONE')).map(([c,t])=>`<button type="button" class="chip${x.pri.cat===c?' on':''}" data-pr="${c}" aria-pressed="${x.pri.cat===c}">${X(t)}</button>`).join('')}</div>${x.pri.cat&&x.pri.cat!=='NONE'?`${acts([r[7]])}<input id="c-pt" maxlength="20" value="${X(x.pri.text)}" placeholder="他想問什麼（選填，20 字內）" aria-label="他想問什麼">`:''}</li>`;const l=last&&last.a[k],o=[...(same(r,l)?[[2,'和上次一樣']]:[]),[0,r[3]],[1,r[4]]];return`<li class="qrow"><p>${cmQ(r)}<small>${r[6]}${l?`　上次：${X(l)}`:''}</small></p><div class="bs">${o.map(([j,t])=>`<button type="button" class="chip${j===1?' w':''}${U.cm[k]===j?' on':''}" data-cm="${k}" data-j="${j}">${t}</button>`).join('')}</div>${U.cm[k]===1?`${acts([r[7]])}<input data-cmt="${k}" maxlength="40" value="${X(U.cmt[k]||'')}" placeholder="${{list:'哪一顆不一樣',otc:'吃什麼',miss:'哪一顆、幾天',er:'哪一天、為什麼',alg:'哪一種藥、什麼反應'}[k]}（選填）" aria-label="${r[1]}">`:''}</li>`}).join('')}
 <li class="qrow"><p>吃這些藥，有沒有什麼顧慮？<small>有顧慮的人，回家最容易自己停藥。（可以點好幾個）</small></p><div class="bs">${(v.con||[]).slice().sort((a,b)=>(b[0]==='NONE')-(a[0]==='NONE')).map(([c,t])=>`<button type="button" class="chip${c==='NONE'?'':' w'}${x.con.includes(c)?' on':''}" data-cn="${c}" aria-pressed="${x.con.includes(c)}">${X(c==='NONE'?'沒有顧慮':t)}</button>`).join('')}</div>${acts(x.con.map(c=>CNA[c]))}</li>
 <li class="qrow"><p>長期吃的藥有幾種？<small>別家醫院的也算。5 種以上，一起整理用藥清單。</small></p><div class="bs">${cod('用藥品項數').map(c=>chp('xp',c.code,c.text,x.poly===c.code)).join('')}</div>${was('poly')}</li></ul></section>`}
/* 快速：選了藥就能看重點卡；沒選也能在這裡加，不加不影響完成 */
const cardSec=()=>`<section class="sec" id="s-card"><h2>用藥重點卡<em>選填，${U.drugs.length?'講過的就勾，會一起存':'加一顆藥就能看'}</em></h2>${drugBox()}</section>`;
const drugSec=()=>`<section class="sec" id="s-drug"><h2>今天的藥<em>${U.drugs.length?'每一顆點一下是不是新的':'選填，加了才能看重點、印清單'}</em></h2>${drugBox()}</section>`;
/* 完整：照流程列出還差哪裡，點了就到；都是提醒，不擋完成 */
const cnt=(a,b)=>`${a}/${b}`;
function stepNav(p){const e=e0(p),x=U.x,lk=D(p).lk.length,lkd=Object.keys(e.lk).length,rows=cmRows(),cn=rows.filter(r=>r[0]==='care'?x.pri.cat:U.cm[r[0]]!==undefined).length+(x.con.length?1:0)+(x.poly?1:0),ct=rows.length+2,dn2=U.drugs.filter(c=>(x.dst[c]||{}).st).length,sn=Object.keys(x.scr).length,old=((U.open||{}).gaps||[]).length+openL().length,od=Object.keys(U.disp).length,tt=teach(p),td=tt.filter(t=>e.tb[t[0]]).length;
 const a=[['s-last','接上次',U.open&&U.open.n?'':'第一次',1],['c-risk','危險',e.o===undefined?'還沒看':'',e.o!==undefined],...(old?[['s-old','舊問題',cnt(od,old),od>=old]]:[]),['s-drug','今天的藥',U.drugs.length?cnt(dn2,U.drugs.length):'沒加',U.drugs.length>0&&dn2===U.drugs.length],['s-lk','先確認',cnt(lkd,lk),lkd===lk],['s-cm','都問一次',cnt(cn,ct),cn===ct],['s-scr','生活難處',cnt(sn,5),sn===5],['c-stage','教具',okTool(p)?'':'還沒做',!!okTool(p)],['s-say','說對了嗎',cnt(td,tt.length),td===tt.length],['s-home','回家和下次','',1],['s-hand','交給下一位','',!!(U.note.trim()||x.man.some(m=>(m.t||'').trim()))]];
 return`<nav class="steps" aria-label="照護步驟">${a.map(z=>`<button type="button" data-to="${z[0]}" class="${z[3]?'ok':''}">${z[3]?'✓ ':''}${z[1]}${z[2]&&!(z[3]&&/\//.test(z[2]))?`<small>${z[2]}</small>`:''}</button>`).join('')}</nav>`}
/* 快速：該多問一點的人，提醒一次，不擋 */
function sugFull(){const a=[],l=prevOf(U.ps[U.i]);if(+U.x.age>=65)a.push(U.x.age+' 歲');if(U.src==='DC')a.push('出院前');if(U.src==='IPD')a.push('住院');if(U.x.poly==='GE10')a.push('長期吃 10 種以上');if(l&&l.ok&&l.ok!=='first')a.push('上次沒全部說對');if(U.open&&(U.open.open||[]).some(g=>g.long))a.push('有問題拖很久');return a.length&&!U.xo.nosf?`<p class="act draft sf"><span>${X(a.join('、'))}：時間夠的話，建議用完整。</span><span class="bs"><button type="button" class="chip k" data-m="1">改完整</button><button type="button" class="lk" data-do="nosf">這次不用</button></span></p>`:''}
/* 逐句教回：上次說不好的排最前；點完自動算出聽懂了嗎 */
function teachHtml(p){const e=e0(p),l=prevOf(p),w=l&&l.tb||{},a=teach(p).map((t,i)=>[...t,w[t[0]]&&w[t[0]]!=='Y'?0:1,i]).sort((x,y)=>x[2]-y[2]||x[3]-y[3]),k=tbOf(p),need=D(p).pas.filter(t=>!e.tb[t]).length,all=okOf(p);
 return`<p class="st5" id="s-tb">請他用自己的話說，一句一句點</p><ul class="fold tb3">${a.map(t=>`<li><span>${X(t[0])}${t[2]?'':'<b class="long">上次說不好</b>'}</span><span class="two">${[['Y','答對'],['P','提醒後'],['N','還不會']].map(([z,n])=>`<button type="button" data-tb="${X(t[0])}" data-v="${z}" class="${e.tb[t[0]]===z?'on':''}" aria-pressed="${e.tb[t[0]]===z}">${n}</button>`).join('')}</span></li>`).join('')}</ul>${all?`<p class="fb ${all==='first'?'ok':'no'}">聽懂了嗎：${OKT[all]}</p>`:k===''&&need<D(p).pas.length?`<p class="hint">還有 ${need} 句沒問，問完會自動算。</p>`:''}${Object.values(e.tb).includes('N')?acts(['還不會的那一句，換個說法再講一次，再請他說。']):''}`}
/* 判不出來、只好問一次的藥師任務；有講才點 */
function tkHtml(p){const e=e0(p),a=(D(p).tk||[]).filter(t=>!t[2]||!U.drugs.length||U.drugs.some(c=>new RegExp(t[2]).test((H().drug(c)||{}).atc||'')));return a.length?`<p class="st5">今天也講了這些嗎<small>　有講才點</small></p><div class="bs">${a.map(t=>`<button type="button" class="chip${e.tk.includes(t[0])?' on':''}" data-tk="${t[0]}" aria-pressed="${e.tk.includes(t[0])}">${X(t[1])}</button>`).join('')}</div>`:''}
/* 回家要做：原本那句可以換掉，最多 3 項 */
const hmList=p=>{const e=e0(p);return(e.hm.off?[]:[D(p).home]).concat(e.hm.a.map(c=>(cod('行動計畫').find(z=>z.code===c)||{}).text||c))};
function homeHtml(p){const e=e0(p),a=cod('行動計畫').filter(c=>c.pack===p&&!/-A(1[1-9]|2\d)$/.test(c.code)),n=hmList(p).length;return a.length?`<p class="st5">回家要做，換成或加上<small>　最多 3 項，現在 ${n} 項</small></p><div class="bs"><button type="button" class="chip${e.hm.off?'':' on'}" data-do="hmoff" aria-pressed="${!e.hm.off}">原本那一句</button>${a.map(c=>`<button type="button" class="chip${e.hm.a.includes(c.code)?' on':''}" data-hm="${c.code}" aria-pressed="${e.hm.a.includes(c.code)}">${X(c.text)}</button>`).join('')}</div>`:''}
const fuDate=(p)=>U.fuo.date||da(H().today(),D(p).fu[e0(p).fu][1]),fuMode=p=>U.fuo.mode||D(p).fu[e0(p).fu][2];
function fuHtml(p){const d=D(p),e=e0(p);return`<p class="st5">下次什麼時候</p><div class="bs">${d.fu.map((x,i)=>`<button type="button" class="chip alt${!U.nofu&&e.fu===i?' on':''}" data-fu="${i}">${X(x[0])}</button>`).join('')}<button type="button" class="chip alt${U.nofu?' on':''}" data-do="nofu">這次不追蹤</button></div>${U.nofu?`<p class="st5">為什麼不追蹤</p><div class="bs">${cod('未追蹤理由').filter(c=>!/^(HA_|QUICKNA|AUTONA|NEWNA)/.test(c.code)).map(c=>`<button type="button" class="chip${U.nofuWhy===c.code?' on':''}" data-nw="${c.code}">${X(c.text)}</button>`).join('')}</div>`:`<details data-xo="fu" ${U.xo.fu?'open':''}><summary>改方式、日期或誰來追</summary><div class="bs"><span class="lb2">方式</span>${[['VISIT','回診或領藥時看'],['TEL','打電話']].map(([k,t])=>`<button type="button" class="chip${fuMode(p)===k?' on':''}" data-fm="${k}">${t}</button>`).join('')}</div><label class="cf"><span>哪一天</span><input id="c-fd" type="date" min="${da(H().today(),1)}" max="${da(H().today(),365)}" value="${X(fuDate(p))}"></label><label class="cf"><span>誰來追</span><select id="c-fr">${cod('職類').filter(c=>c.code!=='EXT').sort((a,b)=>(b.code==='PHA')-(a.code==='PHA')).map(c=>`<option value="${c.code}"${(U.fuo.role||'PHA')===c.code?' selected':''}>${X(c.text)}</option>`).join('')}</select></label></details>`}`}
/* 用藥清單：給病人帶著走；只先填核定過的用途，用法由藥師照藥袋填 */
const plNeed=()=>U.drugs.length&&(/^(5-9|GE10)$/.test(U.x.poly)||U.src==='DC');
const okCard=c=>{const k=H().card(c);return k&&k.fields?k:null},fldOk=(k,f)=>{const x=k&&!k.byStaff&&k.fields[f];return x&&!x.draft&&!x.general?String(x.text).split('\n').map(z=>z.replace(/^[・\-\s]+/,'').trim()).filter(z=>z&&!/DynaMed|Lexi|UpToDate|Micromedex|未經查證/i.test(z)):[]};
const plv=(c,i)=>{const v=(U.pl[c]||[])[i];if(v!==undefined)return v;if(i)return'';const a=fldOk(okCard(c),'purpose')[0]||'';return a.length<=30?a:''};
const plHtml=()=>!U.drugs.length?'':`<details data-xo="pl" ${U.xo.pl||plNeed()&&U.xo.pl===undefined?'open':''}><summary>印一張用藥清單${plNeed()?`<b class="n">${U.src==='DC'?'出院前':'吃很多種藥'}，建議印</b>`:''}${U.x.print?'<b class="n">印過了</b>':''}</summary><p class="hint">照藥袋填。紙上沒有姓名和病歷號。</p>${U.drugs.map(c=>`<div class="tr9"><b>${X((H().drug(c)||{}).brand||c)}</b>${['治什麼','怎麼吃、什麼時候','要注意'].map((t,i)=>`<input data-pl="${X(c)}|${i}" maxlength="${i?40:30}" value="${X(plv(c,i))}" placeholder="${t}" aria-label="${t}">`).join('')}</div>`).join('')}<button type="button" class="go alt" data-do="plprint">印用藥清單</button></details>`;
function care(){const p=U.ps[U.i],d=D(p),e=e0(p),l=prevOf(p),r=toolOn(p)?rd(p):{rec:[],t:'',unit:''},full=U.full,cc=cmp(r,l),o=oOf(p),oth=U.ps.filter(q=>q!==p),nn=none();
 const cmr=full?cmAll(U.open&&U.open.common):'',pick=U.ps.map(q=>oOf(q)).filter(x=>x&&x[1]!=='照常'),rm=remind(),last=U.open&&U.open.common;
 return`<div data-g="${GP[p]}"><div class="c-wrap"><div class="c-top"><h1>${U.ps.map((q,i)=>i===U.i?`<span>${X(d.n)}</span>`:`<button type="button" class="lk" data-sw="${i}">${okOf(q)||urgent(q)?'✓ ':''}${X(D(q).n)}</button>`).join('')}</h1>
 ${U.ps.length<3?`<label class="lk add">加一個病<select id="c-add"><option value="">選</option>${L.order.filter(q=>live(q)&&!U.ps.includes(q)).map(q=>`<option value="${q}">${X(D(q).n)}</option>`).join('')}</select></label>`:''}<div class="seg" role="group" aria-label="填寫深度"><button type="button" data-m="0" class="${full?'':'on'}">快速</button><button type="button" data-m="1" class="${full?'on':''}">完整</button></div><button type="button" class="lk" data-do="edit">改病人或藥</button></div>
 <ol class="line"><li><b>${l?X(l.val==null?'有做過':fmt(Object.assign({},r,{den:0}),l.val)):'第一次'}</b><span>${l?'上次 '+X(l.date.slice(0,10)):'今天是起點'}</span></li><li class="now"><b>${toolOn(p)?X(fmt(r,r.val)):e.mok?OKT[e.mok]:'還沒做'}</b><span>今天　${X(cc||r.t)}</span></li><li class="nx"><b>${U.nofu?'不追蹤':'下次'}</b><span>${X(U.nofu?(cod('未追蹤理由').find(z=>z.code===U.nofuWhy)||{}).text||'原因還沒點':U.fuo.date?md(U.fuo.date):d.fu[e.fu][0])}</span></li></ol></div>
 ${U.fix?`<div class="c-wrap">${fixBar()}</div>`:''}<div class="c-wrap${full?' nav9':''}">${full?stepNav(p):sugFull()}</div><div class="c-wrap cols${full?' f':''}"><div class="pre"><section class="sec" id="s-last"><h2>接上次<em>末四碼 ${X(U.mrn.slice(-4))}</em></h2>${openHtml()}${handHtml(p)}<p class="big">${X(l?d.next:d.goal)}</p>${l&&l.ok&&l.ok!=='first'?`<p class="hint">上次${l.ok==='no'?'還不會':'要提醒才說對'}，這次先看他自己做。${l.stuck?'上次卡在：'+X(l.stuck):''}</p>`:''}${(w=>w.length?`<p class="hint">上次要留意：${X(w.join('；'))}</p>`:'')(lkNote(p,lkPrev(p)))}</section>
 <section class="sec" id="c-risk"><h2>現在有沒有這些<em>${oth.length?U.ps.length+' 個病一起看，有才點':'有才點'}</em></h2><div class="op">${risk().map(x=>`<button type="button" data-oo="${x.q}:${x.i}" class="${e0(x.q).o===x.i?'on':''}">${lv(x.o[1])}<span>${X(x.o[0])}${oth.length?`<small>（${X(D(x.q).n)}）</small>`:''}</span></button>`).join('')}<button type="button" class="none${nn?' on':''}" data-do="none">${full?'都沒有':'都沒有，轉給病人'}</button></div>${pick.map(x=>`<p class="do">${X(x[2])}</p>`).join('')}</section>${gapsHtml()}${full&&l?`<section class="sec" id="s-bal"><h2>回家後有沒有出事<em>看教的東西有沒有帶來別的問題</em></h2><ul class="fold"><li class="qrow"><p>${X(d.balq)}<small>（問病人，可以點好幾個）</small></p><div class="bs">${d.balo.map((t,j)=>`<button type="button" class="chip w${e.be.includes(t)?' on':''}" data-be="${j}" aria-pressed="${e.be.includes(t)}">${X(t)}</button>`).join('')}<button type="button" class="chip${e.bn?' on':''}" data-be="n" aria-pressed="${!!e.bn}">都沒有</button></div>${e.be.length?acts(['先處理這件事，今天告訴開藥的醫師或團隊。']):''}</li></ul></section>`:''}${full?drugSec()+lkHtml(p)+cmr+scrHtml():''}${cfgHtml(p)}</div>
 <div class="stage${U.fs?' fs':''}" id="c-stage">${stage(p)}</div>
 <div class="post">${r.al&&e.o!==undefined&&toolOn(p)?`<section class="sec"><h2>要處理<em>從他剛剛點的看出來的</em></h2><p class="act">${lv(r.al[0])}<span>${X(r.al[1])}</span></p>${URG.includes(r.al[0])?'':`<div class="bs" style="margin-top:8px"><button type="button" class="chip${e.gd?' on':''}" data-do="gd">現在就處理好了</button></div>`}</section>`:''}
 ${rm.length?`<section class="sec"><h2>一定要說</h2>${rm.map(x=>`<p class="do">${X(x)}</p>`).join('')}</section>`:''}
 <section class="sec" id="s-say"><h2>一句話<em>照著唸</em></h2><p class="say"><small>${X(d.n)}</small>${X(e.alt?d.alt[e.alt-1][1]:d.say)}</p>${oth.map(q=>`<p class="say"><small>${X(D(q).n)}</small>${X(D(q).say)}</p>`).join('')}${d.alt.map((a,i)=>`<button type="button" class="chip alt" data-alt="${e.alt===i+1?0:i+1}">${e.alt===i+1?'換回原本那句':'改用另一句：'+X(a[0])}</button>`).join('')}
 ${full?teachHtml(p)+tkHtml(p):''}<details data-xo="tip" ${U.xo.tip?'open':''}><summary>小提醒（${d.tip.length}）</summary><ul class="pl">${d.tip.map(x=>`<li>${X(x)}</li>`).join('')}</ul></details></section>
 ${full?'':cardSec()}${qSec()}
 ${full?xHtml():''}
 <section class="sec" id="s-home"><h2>帶回家<em>自動排好，要改再點</em></h2><div class="slip"><dl><dt>回家做</dt><dd>${hmList(p).map(X).join('<br>')||'沒有選'}</dd><dt>下次</dt><dd id="c-nx">${X(U.nofu?'不另外約':U.fuo.date||U.fuo.mode?md(fuDate(p))+'，'+(fuMode(p)==='TEL'?'打電話':'回診或領藥時看'):d.fu[e.fu][0])}</dd><dt>下次先問</dt><dd>${X(d.next)}</dd></dl></div>
 ${full?homeHtml(p)+fuHtml(p)+plHtml():''}
 <details data-xo="ref9" ${U.xo.ref9?'open':''}><summary>根據什麼（${d.refs.length} 份）</summary><p class="hint">教具：${X(d.sup)}</p>${d.refs.map(x=>`<div class="ref">${x.map(y=>/^https:\/\//.test(y)?`<a href="${X(y)}" target="_blank" rel="noopener noreferrer">原文</a>`:X(y)).filter(Boolean).join('｜')}</div>`).join('')}${d.gap?`<p class="hint">還在等：${X(d.gap)}</p>`:''}</details></section>
 ${full?`<section class="sec" id="s-hand"><h2>交給下一位<em>選填</em></h2><label class="cf"><span>一句話，下次打開最先看到</span><input id="c-note" maxlength="60" value="${X(U.note)}" placeholder="不寫姓名、電話"></label><details data-xo="man" ${U.xo.man||U.x.man.some(m=>m.t||m.n)?'open':''}><summary>再交代幾件事，會一直追到解決</summary>${[0,1,2].slice(0,Math.min(3,U.x.man.filter(m=>m&&(m.t||m.n)).length+1)).map(i=>`<div class="tr9"><input data-mt="${i}" maxlength="60" value="${X((U.x.man[i]||{}).t||'')}" placeholder="什麼事" aria-label="第 ${i+1} 件，什麼事"><input data-mn="${i}" maxlength="60" value="${X((U.x.man[i]||{}).n||'')}" placeholder="下次要做什麼" aria-label="第 ${i+1} 件，下次要做什麼"></div>`).join('')}</details></section>`:''}${supHtml()}
 <section class="sec"><h2>今天教的是誰</h2><div class="bs">${Object.entries(OPS).map(([k,v])=>`<button type="button" class="chip${U.op===k?' on':''}" data-op="${k}">${v}</button>`).join('')}</div>${U.op==='PICK'?'<p class="hint">代領的人答對，不代表吃藥的人會。下次先問本人。</p>':''}</section></div></div>
 <div class="bar"><div class="c-wrap"><p id="c-sum">${sum(p,r)}</p>${okOf(p)&&U.i<U.ps.length-1?`<button type="button" class="go alt" data-sw="${U.i+1}">接著：${X(D(U.ps[U.i+1]).n)}</button>`:''}<button type="button" class="go" data-do="save">已完成指導</button></div></div></div>`}
function sum(p,r){const a=[];if(U.err)a.push(`<b class="no">${X(U.err)}</b>`);if(!asked())a.push('<b>還差：先看危險</b>');else if(urgent(p))a.push('<b>先處理危險，教具留到下次</b>');else if(!okOf(p))a.push('<b>還差：聽懂了嗎</b>');if(okOf(p))a.push('聽懂：'+OKT[okOf(p)]);if(toolOn(p)&&r.val!==undefined)a.push(X(r.t+' '+fmt(r,r.val)));(r.rec||[]).slice(0,2).forEach(x=>x[1]&&a.push(X(x[0]+'：'+x[1])));return a.join('；')}
function sosHtml(){const o=U.sos;return`<div class="sos${o.l==='119'?'':' o'}" role="alertdialog" aria-modal="true" aria-label="先處理危險"><div><b>${o.l}</b><p>${X(o.t)}</p><p class="w5">${X(o.d)}</p><div class="bs">${(o.l==='119'?['已打 119','已請院內急救']:['已送急診','已通知醫師']).map(x=>`<button type="button" class="go" data-sos="${x}">${x}</button>`).join('')}<button type="button" class="go" data-sos="">點錯了</button></div></div></div>`}
/* 按「已完成指導」時還沒看危險、還沒評估聽懂：當場補一題就好 */
function askHtml(){const a=U.ask;if(a==='rx')return`<div class="ask rx" role="dialog" aria-modal="true" aria-label="用藥指導"><div>${rxHtml()}<button type="button" class="lk" data-do="askx">回去再勾</button></div></div>`;if(a==='risk')return`<div class="ask" role="dialog" aria-modal="true" aria-label="現在有沒有這些"><div><h2 tabindex="-1">存之前，現在有沒有這些？</h2><div class="op">${risk().map(x=>`<button type="button" data-oo="${x.q}:${x.i}">${lv(x.o[1])}<span>${X(x.o[0])}</span></button>`).join('')}<button type="button" class="none" data-do="rnone">都沒有，繼續存</button></div><button type="button" class="lk" data-do="askx">回去再做</button></div></div>`;return`<div class="ask" role="dialog" aria-modal="true" aria-label="聽懂了嗎"><div><h2>${a==='ok'?'聽懂了嗎？':'這次為什麼沒教？'}</h2>${a==='ok'?`<p>${X(U.ps.filter(q=>!okOf(q)&&!urgent(q)).map(q=>D(q).n).join('、'))}：請他用自己的話說一次。</p><div class="bs">${Object.keys(OKT).map(k=>`<button type="button" class="b" data-ak="${k}">${OKT[k]}</button>`).join('')}<button type="button" class="b" data-ak="why">這次沒教</button></div>`:`<div class="bs">${WHY.map(w=>`<button type="button" class="b" data-aw="${w}">${w}</button>`).join('')}</div>`}<button type="button" class="lk" data-do="askx">回去再做</button></div></div>`}

/* ---------- 完成：先收下，背景存 ---------- */
function xPay(){const x=U.x,o={sup:lrn()?x.sup:'',supT:lrn()?x.supT:'',med:U.cm.list!==undefined&&U.cm.otc!==undefined,rx:rxOn(),cmq:Object.keys(U.cm),age:+x.age<=120?x.age:'',poly:x.poly,dst:Object.fromEntries(U.drugs.filter(c=>x.dst[c]&&(x.dst[c].st||x.dst[c].six)).map(c=>[c,{st:x.dst[c].st||'',six:x.dst[c].six?1:0}]))};if(!U.full)return Object.assign(o,{q:x.q.map(q=>q.id),qt:x.qt.trim()});const b=x.beh,dv={};devs().forEach(d=>{const r=x.dev[d.c];if(r&&Object.keys(r).length)dv[d.c]=r});
 return Object.assign(o,{beh:b.ev?{ev:b.ev,codes:b.ev==='FOUND'?b.codes:[],stop:b.stop,note:b.codes.includes('M11')?b.note.trim():'',iv:b.iv,acc:b.acc}:null,ref:x.ref,dev:Object.entries(dv).map(([drug,results])=>{const m=x.dvx[drug]||{};return{drug,results,kind:((U.open||{}).dev||{})[drug]?'REVIEW':'FIRST',errors:Object.values(results).includes('N')?m.er||[]:[],aid:m.aid||'NONE',op:m.op||(U.op==='FAM'?'CARER':'SELF')}}),q:x.q.map(q=>q.id),qt:x.qt.trim(),scr:x.scr,iss:x.iss,plan:x.plan,giver:x.giver,pri:U.ps.includes('MED')?{}:x.pri,con:x.con,man:x.man.filter(m=>m&&(m.t||'').trim()).map(m=>({t:m.t.trim(),n:(m.n||'').trim()})),print:x.print?1:0})}
function payload(){return{key:U.key,mrn:U.mrn.toUpperCase(),source:U.src,ward:U.ward.trim(),drugs:U.drugs,op:U.op,sec:Math.max(1,Math.round((Date.now()-U.t0)/1000)),taps:[U.ph,U.pt],full:U.full,nofu:U.nofu,note:U.note.trim(),nofuWhy:U.nofu?U.nofuWhy:'',fuo:U.full&&!U.nofu?U.fuo:{},ed:U.ed,fix:U.fix,
 closed:((U.open||{}).gaps||[]).filter(g=>/^(RESOLVED|DECLINED|REFERRED|NOTPROB)$/.test((U.disp[g.id]||{}).st||'')).map(g=>g.id),disp:U.disp,x:xPay(),
 cm:(()=>{const o={};Object.keys(U.cm).forEach(k=>{const l=U.open&&U.open.common&&U.open.common.a[k];const r=CM.find(x=>x[0]===k);if(k==='care')return;o[k]=U.cm[k]===1?(U.cmt[k]||r[4]):U.cm[k]===2?l||r[3]:r[3]});if(U.full&&U.x.pri.cat&&!U.ps.includes('MED'))o.care=U.x.pri.cat==='NONE'?'沒有特別想問':(((H().S.boot.v51||{}).pri||[]).find(z=>z[0]===U.x.pri.cat)||[])[1]+(U.x.pri.text.trim()?'：'+U.x.pri.text.trim():'');if(U.open&&U.open.common)CM.forEach(r=>{const k=r[0];if(r[5]&&o[k]===undefined&&U.open.common.a[k])o[k]=U.open.common.a[k]});return o})(),
 items:U.ps.map(q=>{const e=e0(q),on=toolOn(q),r=on?rd(q):{},dn=on&&!!r.done&&!!(r.ok||r.val!==undefined);const c=cp(e.c);delete c._t;const s=cp(e.s);delete s._c;return{p:q,o:e.o,fu:e.fu,act:e.act||'',at:e.at||'',s:dn?s:null,c:Object.keys(c).length?c:null,gd:!!e.gd,bal:e.be.length?1:e.bn?0:undefined,balt:e.be.join('、'),lk:U.full&&Object.keys(e.lk).length?e.lk:null,tb:U.full&&Object.keys(e.tb).length?e.tb:null,hm:U.full?{off:e.hm.off?1:0,a:e.hm.a}:{},hr:e.hr,tk:U.full?e.tk:[],
  r:{done:dn,ok:okOf(q),val:dn&&r.val!==undefined?r.val:null,unit:r.unit||'',t:r.t||'',why:okOf(q)?'':urgent(q)?'不適用':e.why||'',stuck:r.stuck||'',al:r.al||null,same:r.same==null?undefined:String(r.same),bad:r.bad?1:undefined,goal:r.goal,den:r.den,rec:(r.rec||[]).filter(x=>x[1]).map(x=>[x[0],cl(x[1],80)])}}})}}
function save(){if(U.nofu&&!U.nofuWhy&&!U.full)U.nofu=false;const miss=U.ps.filter(q=>!okOf(q)&&!urgent(q)&&!e0(q).why);if(!asked()){U.ask='risk';return draw()}const xm=U.full||lrn()?xMiss():null;if(xm&&(U.full||xm[0]==='sup')){U.err='還差：'+xm[1];U.xo[xm[0]]=1;draw();const n=root.querySelector({sup:'#c-sup',scr:'#s-scr',fu:'#s-home',man:'#s-hand'}[xm[0]]||'#c-x');if(n)n.scrollIntoView();return}LSUP={sup:U.x.sup,supT:U.x.supT};if(miss.length){U.ask='ok';return draw()}
 const pl=payload(),snap=U;LAST={it:null,rows:doneRows(),slip:slipHtml(),later:U.ps.filter(q=>!okOf(q)&&!urgent(q)).map(q=>D(q).n+'的'+D(q).tool),ph:U.ph,pt:U.pt,sec:pl.sec,g:GP[U.ps[0]],ok:0,same:rxC().length||Object.keys(U.rxd).length?null:{t:'接著用藥指導',to:'.c-drug',o:{mrn:U.mrn,ward:U.ward,drugs:U.drugs.slice(),op:U.op,ed:U.ed},age:U.x.age,poly:U.x.poly}};
 H().lastSource(U.src);U=fresh({st:'done',src:snap.src});LAST.it=H().obCare(pl,snap);draw();scrollTo(0,0)}
function xRow(){const x=U.x,b=x.beh,a=[],tb=()=>a.length?`<table class="tb"><caption>還有發現</caption>${a.map(z=>`<tr><th scope="row">${z[0]}</th><td>${X(z[1])}</td></tr>`).join('')}</table>`:'',q=x.q.map(z=>z.q).concat(x.qt.trim()||[]);if(!U.full){if(q.length)a.push(['病人還問',q.join('；')]);return rxTb()+tb()}if(b.ev==='FOUND')a.push(['吃藥的方式',b.codes.map(c=>(cod('不當用藥行為').find(z=>z.code===c)||{}).text).join('、')]);const rf=k=>Object.keys(x.ref).filter(c=>x.ref[c]===k).map(rolT).join('、');if(rf('REF'))a.push(['轉給',rf('REF')]);if(rf('DONE'))a.push(['一起處理了',rf('DONE')]);if(x.iss.length)a.push(['生活上的難處',x.iss.map(c=>PT[c]||(cod('發現問題').find(z=>z.code===c)||{}).text).join('、')]);const mn=x.man.filter(m=>m&&(m.t||'').trim()).map(m=>m.t.trim());if(mn.length)a.push(['交代下一位',mn.join('；')]);if(q.length)a.push(['病人還問',q.join('；')]);return rxTb()+tb()}
const rxTb=()=>{const a=rxC();return a.length?`<table class="tb"><caption>用藥指導</caption>${a.map(c=>`<tr><th scope="row">${X(brn(c))}</th><td>${X(rxT(U.rx[c].t))}</td></tr>`).join('')}</table>`:''};
function doneRows(){return U.ps.map(q=>{const e=e0(q),r=toolOn(q)?rd(q):{rec:[]},o=oOf(q),dn=toolOn(q)&&r.done;return`<table class="tb"><caption>${X(D(q).n)}</caption>${[['先看危險',`${o[1]}：${X(o[0])}${e.act?'，'+X(e.act):''}`],['聽懂了嗎',okOf(q)?OKT[okOf(q)]:'這次沒教'],...(dn&&r.val!==undefined?[[X(r.t),X(fmt(r,r.val))+(cmp(r,prevOf(q))?'（'+cmp(r,prevOf(q))+'）':'')]]:[]),...(dn?r.rec.filter(x=>x[1]).map(x=>[X(x[0]),X(x[1])]):[]),...(r.al?[['要處理',`${lv(r.al[0])} ${X(r.al[1])}`]]:[]),...(U.full&&lkWarn(q,e.lk).length?[['要留意',X(lkWarn(q,e.lk).join('；'))]]:[]),...(Object.keys(e.tb).some(t=>e.tb[t]!=='Y')&&U.full?[['還說不好',X(Object.keys(e.tb).filter(t=>e.tb[t]!=='Y').join('；'))]]:[]),['回家要做',X(hmList(q).join('；')||'沒有選')],['下次先問',X(D(q).next)],['下次時間',X(U.nofu?'不追蹤':U.fuo.date?md(U.fuo.date):D(q).fu[e.fu][0])]].map(x=>`<tr><th scope="row">${x[0]}</th><td>${x[1]}</td></tr>`).join('')}</table>`}).join('')+xRow()}
/* 帶回單：不印姓名、病歷號、末四碼，也不印資料庫名稱 */
/* 今天的藥怎麼用：只印核定過、逐藥核對過的；沒有的請他照藥袋 */
const slipDrugs=()=>!U.drugs.length?'':`<section><h2>今天的藥</h2>${U.drugs.map(c=>{const k=okCard(c),h=fldOk(k,'how').slice(0,2);return`<p><b>${X((H().drug(c)||{}).brand||c)}</b>　${h.length?h.map(X).join(' '):'照藥袋上寫的吃'}</p>`}).join('')}</section>`;
const slipRed=()=>{const a={'119':[],'急診':[]};U.ps.forEach(q=>D(q).opt.forEach(o=>{if(a[o[1]]&&!(D(q).np||[]).includes(o[1])&&!a[o[1]].includes(o[0]))a[o[1]].push(o[0])}));return a['119'].length+a['急診'].length?`<section class="rd"><h2>有這些，不要等</h2>${a['119'].length?`<p><b>打 119</b>　${a['119'].map(X).join('；')}</p>`:''}${a['急診'].length?`<p><b>今天去急診</b>　${a['急診'].map(X).join('；')}</p>`:''}</section>`:''};
function slipHtml(){const b=H().S.boot.care||{},t=H().today(),tel=b.tel||'藥袋上的藥局電話',aft=b.after||'不能等就去急診，危急打 119';
 return`<div class="c-print"><h1>帶回家的單子</h1><p class="d">${md(t)}印</p>${U.ps.map(q=>{const e=e0(q),d=D(q),x=(T[q].slip&&!off(q)&&!e.man&&!(T[q].need&&T[q].need(cfg(q)))?T[q].slip(e.s,cfg(q)):[]);return`<section><h2>${X(d.n)}</h2><p class="s">${X(e.alt?d.alt[e.alt-1][1]:d.say)}</p>${x.map(y=>`<p class="i">${X(y)}</p>`).join('')}${hmList(q).map((h,i)=>`<p><b>${i?'　　　':'回家做'}</b>　${X(h)}</p>`).join('')}<p><b>下次</b>　${X(U.nofu?'下次領藥或回診時':md(U.fuo.date||da(t,d.fu[e.fu][1]))+(U.fuo.date?'，':'前後，')+(fuMode(q)==='TEL'?'藥師會再聯絡您':'回診或領藥時再看一次'))}</p></section>`}).join('')}${slipDrugs()}${slipRed()}${remind().filter(x=>/生病/.test(x)).map(x=>`<p class="i">${X(x)}</p>`).join('')}<p class="f"><b>要問用藥</b>　${X(tel)}<br><b>晚上和假日</b>　${X(aft)}</p></div>`}
const stTxt=()=>{const i=LAST&&LAST.it;return LAST&&LAST.ok?['g','已存好'+(LAST.id?'　編號 '+LAST.id:'')]:i&&i.err?['no','沒存成：'+i.err+'。請按上方「打開來改」。']:i&&i.tries>1?['y',(i.why||'')+'，會自動再送。這個分頁先不要關。']:['y','已收下，正在存。這個分頁先不要關。']};
function done(){const s=stTxt();return`<div data-g="${LAST.g}"><div class="c-wrap"><h1 class="dh">收下了，可以換下一位</h1><div class="done"><div><p class="st ${s[0]}" id="c-st" aria-live="polite">${X(s[1])}</p><div class="cnt"><div><b>${LAST.ph}</b>藥師點幾下</div><div><b>${LAST.pt}</b>病人點幾下</div><div><b>${LAST.sec}</b>秒</div></div><div class="bs">${(b=>{const s=LAST.same,n='<button type="button" class="go'+(s&&b?' alt':'')+'" data-do="new">下一位</button>',m=s?`<button type="button" class="go${b?'':' alt'}" data-do="same">同一位，${s.t}</button>`:'';return b?m+n:n+m})(['IPD','DC','PHC'].includes(U.src)&&!!LAST.same&&/疾病/.test(LAST.same.t))}${LAST.slip?'<button type="button" class="go alt" data-do="print">印帶回單</button>':''}</div>${LAST.later.length?`<p class="do">這次沒做，排在下次第一個：${X(LAST.later.join('、'))}</p>`:''}</div><div class="scroll">${LAST.rows}</div></div></div></div>`}

/* ---------- 不是用藥的問題：只記問了什麼、怎麼回答、要不要請別人處理 ---------- */
function otherHtml(){const o=U.other,S=cod('病人來源');return`<div class="c-wrap"><div class="c-top"><h1>不是用藥的問題</h1><button type="button" class="lk" data-do="new">回到用藥記錄</button></div>${fixBar()}<section class="sec"><h2>1　病人</h2><div class="c-id"><label>病歷號<input id="c-mrn" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" value="${X(U.mrn)}"></label></div><div class="bs">${S.map(x=>`<button type="button" class="chip${U.src===x.code?' on':''}" data-src="${X(x.code)}">${X(x.text)}</button>`).join('')}</div></section>
 <section class="sec"><h2>2　問了什麼、怎麼回答</h2><label class="cf"><span>問了什麼</span><input id="c-oq" maxlength="100" value="${X(o.q)}" placeholder="例如：要去哪裡申請重大傷病卡"></label><label class="cf"><span>怎麼回答</span><textarea id="c-oa" maxlength="500" rows="4">${X(o.a)}</textarea></label><p class="hint">不寫姓名、電話。和藥有關的，回到用藥記錄寫。</p></section>
 <section class="sec"><h2>3　要請誰處理<em>選填</em></h2><div class="bs">${cod('職類').filter(c=>c.code!=='EXT'&&c.code!=='PHA').map(c=>`<button type="button" class="chip${o.ref.includes(c.code)?' on':''}" data-or="${c.code}">${X(c.text)}</button>`).join('')}</div></section>${supHtml()}</div><div class="bar"><div class="c-wrap"><p>${U.err?`<b class="no">${X(U.err)}</b>`:''}</p><button type="button" class="go" data-do="osave">完成</button></div></div>`}
function osave(){const o=U.other,m=!H().MRN_RE.test(U.mrn)?'病歷號':o.q.trim().length<2?'問了什麼':o.a.trim().length<2?'怎麼回答':ugy()&&(!U.x.sup||!U.x.supT)?'督導方式和老師':'';if(m){U.err='還差：'+m;return draw()}
 LSUP={sup:U.x.sup,supT:U.x.supT};const pl={key:U.key,mrn:U.mrn.toUpperCase(),source:U.src,ward:U.ward.trim(),sec:Math.max(1,Math.round((Date.now()-U.t0)/1000)),fix:U.fix,other:{q:o.q.trim(),a:o.a.trim(),ref:o.ref},x:{sup:lrn()?U.x.sup:'',supT:lrn()?U.x.supT:''}},snap=U;
 LAST={it:null,rows:`<table class="tb"><caption>不是用藥的問題</caption><tr><th scope="row">問了什麼</th><td>${X(pl.other.q)}</td></tr><tr><th scope="row">怎麼回答</th><td>${X(pl.other.a)}</td></tr></table>`,slip:'',later:[],ph:U.ph,pt:0,sec:pl.sec,g:'每個人',ok:0};U=fresh({st:'done',src:snap.src});LAST.it=H().obCare(pl,snap);draw();scrollTo(0,0)}
/* ---------- 成效 ---------- */
const per=(a,b)=>!b?'還沒有':b<10?`${a}／${b} 件`:`${Math.round(a/b*100)}%（${a}／${b}）`;
function loadScore(q){SC={q:q,d:null,e:''};const t=H().today(),y=+t.slice(0,4),m=+t.slice(5,7),b=n=>{let yy=y,mm=m-n;while(mm<1){mm+=12;yy--}return yy+'-'+('0'+mm).slice(-2)+'-01'};const f=q===0?[b(0),t]:q===1?[b(1),da(b(0),-1)]:[b(2),t];H().api('care.score',{from:f[0],to:f[1]}).then(d=>{SC.d=d;if(U&&U.st==='score')draw()},e=>{SC.e=e.message;if(U&&U.st==='score')draw()})}
function score(){const s=SC&&SC.d,I=s?[['下次還會',per(...s.again),'第一次就做對 ÷ 有回來、本人或照顧者做同一個教具的人'],['第一次就對',per(...s.first),'第一次來就做對的人，拿來和上一格比'],['有頭有尾',per(...s.back),'有起點也有下次 ÷ 該回來的人，沒回來也算在分母'],['那件事變好',`${per(s.better[0],s.better[1])}`,`只算有追蹤到的人；全部到期的人來算是 ${per(s.better[0],s.better[2])}`],['缺口有人收',per(...s.gap),'到期已有答案 ÷ 到期的交代'],['自填準不準',per(...s.audit),'旁聽或再問一次，結果相同 ÷ 抽查的筆數'],['危險有處置',per(...s.urgent),'119 或急診有記下處置 ÷ 全部'],['填完一位',s.sec[0]===null?'還沒有':s.sec[0]+' 秒',`一半的人在這個時間內完成；慢的一成超過 ${s.sec[1]===null?'—':s.sec[1]} 秒。目標 30 秒`]]:[];
 return`<div class="c-wrap score"><div class="c-top"><h1>成效先看一件事：下次來，還會不會</h1><button type="button" class="lk" data-do="new">回到記錄</button></div><div class="bs">${['這個月','上個月','近 3 個月'].map((x,i)=>`<button type="button" class="chip${SC&&SC.q===i?' on':''}" data-per="${i}">${x}</button>`).join('')}</div>
 ${SC&&SC.e?`<p class="fb no">${X(SC.e)}</p>`:!s?'<p class="hint">讀取中</p>':`<p class="lead">${X(s.from)} 到 ${X(s.to)}，${s.people} 位病人、${s.n} 筆。人數少於 10 只寫件數。測試病歷號不算。</p><div class="five">${I.map(x=>`<div><b>${x[0]}</b><strong>${x[1]}</strong><small>${x[2]}</small></div>`).join('')}</div>
 <div class="scroll" tabindex="0"><table class="tb"><thead><tr><th>疾病</th><th>筆數</th><th>看哪個數字</th><th>變好（有追蹤到）</th><th>變好（全部到期）</th><th>下次還會</th><th>什麼時候比</th></tr></thead><tbody>${L.order.map(p=>{const x=s.packs[p];return`<tr><td><b>${X(D(p).n)}</b></td><td>${x.n}</td><td>${X(D(p).out)}</td><td>${per(x.better[0],x.better[1])}</td><td>${per(x.better[0],x.better[2])}</td><td>${per(...x.again)}</td><td>${X(D(p).win)}</td></tr>`}).join('')}</tbody></table></div>
 <section class="sec" style="margin-top:20px"><h2>這個月要抽查 ${s.auditNeed} 筆<em>電腦抽的，不能挑；自己的不出現</em></h2>${s.auditList.length?`<ul class="fold">${s.auditList.map(a=>`<li><span>${X(a.at)}　${X(D(a.p).n)}　記的是「${OKT[a.ok]||'沒教'}」${a.val===null?'':'，數字 '+a.val}<small>　${X(a.rec)}</small></span><span class="two"><button type="button" data-au="${X(a.id)}" data-r="SAME">再問一次，相同</button><button type="button" data-au="${X(a.id)}" data-r="DIFF">不同</button></span></li>`).join('')}</ul>`:'<p class="hint">目前沒有要您抽查的。</p>'}</section><p class="hint">這些數字只和自己比，不能說是衛教造成的。</p>`}</div>`}

/* ---------- 畫 ---------- */
function draw(fc){if(!root||!U)return;const a=document.activeElement,ad=a&&a.dataset||{};let key=fc||(ad.a?`[data-a="${ad.a}"][data-v="${ad.v}"]`:a&&a.id&&/^c-/.test(a.id)?'#'+a.id:ad.ci?`[data-ci="${ad.ci}"]`:ad.cmt?`[data-cmt="${ad.cmt}"]`:null);const ss=a&&a.selectionStart;const st=root.querySelector('.stage.fs'),sy=st?st.scrollTop:0,ay=(root.querySelector('.ask>div')||{}).scrollTop||0,sn=(root.querySelector('.steps')||{}).scrollLeft||0;
 root.innerHTML=(U.st==='start'?start():U.st==='care'?care():U.st==='done'?done():U.st==='other'?otherHtml():score())+(U.sos?sosHtml():'')+(U.ask?askHtml():'');
 const nv=root.querySelector('.steps'),nt=document.querySelector('nav.tabs');if(nv){nv.scrollLeft=sn;root.style.setProperty('--nt',nt?(parseFloat(getComputedStyle(nt).top)||0)+nt.offsetHeight+'px':'0px')}
 document.body.classList.toggle('c-lock',!!(U.fs||U.sos||U.ask));const s2=root.querySelector('.stage.fs');if(s2)s2.scrollTop=sy;
 if(U.sos){root.querySelector('.sos .go').focus();return}if(U.ask){const ab=root.querySelector('.ask>div');ab.scrollTop=ay;const f=key&&ab.querySelector(key)||ab.querySelector('.b')||ab.querySelector('h2');f.focus({preventScroll:f.tagName!=='H2'});if(ss!=null&&f.id==='c-mrn2')try{f.setSelectionRange(ss,ss)}catch(e){/* 略 */}return}
 if(U.st==='care'&&!QB[U.ps[U.i]]){const w=U;setTimeout(()=>{if(U===w&&U.st==='care')qPack()},900)}
 if(key){const n=root.querySelector(key);if(n){n.focus({preventScroll:true});try{if(ss!=null&&n.setSelectionRange&&n.type!=='date')n.setSelectionRange(ss,ss)}catch(x){/* 日期欄不能設游標 */}}}}
function setp(o,path,v){const k=path.split('.');while(k.length>1){const q=k.shift();o=o[q]=o[q]||(/^\d+$/.test(k[0])?[]:{})}o[k[0]]=v}
function cfgSet(path,v){const p=U.ps[U.i],e=e0(p);setp(e.c,path,v);if(e.h.length&&dirty(e.s))e.tn=1;e.s=T[p].init(ps(p),e.c);e.h=[];e.sosd=0;e.co=1}
function pact(a,v){const p=U.ps[U.i],e=e0(p),t=T[p],c=cfg(p);if(e.o===undefined||(t.need&&t.need(c)))return;e.h.push(cp(e.s));if(e.h.length>60)e.h.shift();if(t.fill&&['d','sd'].includes(a))t.fill(e.s);t.act(e.s,a,v,ps(p),c);U.pt++;const r=t.read(e.s,ps(p),c);
 if(r.al&&URG.includes(r.al[0])&&!e.sosd){e.sosd=1;U.sos={l:r.al[0],t:'先處理，不練習。',d:r.al[1],tool:p}}draw();const q=root.querySelector('#c-stage .q p');if(q)q.setAttribute('aria-live','polite')}
function addDrug(c){if(!U.drugs.includes(c)&&U.drugs.length<30){U.drugs.push(c);H().loadCard(c).then(()=>{},()=>{})}U.dq='';U.ps.forEach(p=>{const e=e0(p),t=T[p];if(t.c0&&!e.h.length)e.c=Object.assign({},t.c0(ctx())||{},e.c)})}
function click(ev){const n=ev.target.closest('[data-a],button');if(!n||!root.contains(n)||n.disabled||!U)return;const d=n.dataset;U.err='';
 if(d.a!==undefined)return pact(d.a,isNaN(+d.v)||d.v===''?d.v:+d.v);
 if(d.do==='new'){if(U.st!=='score'||!U.keep)U=fresh({src:U.src,ward:U.ward});else{U=U.keep}draw();scrollTo(0,0);const m=root.querySelector('#c-mrn');if(m&&!U.mrn)m.focus();return}
 if(d.do==='score'){U={st:'score',keep:U,src:U.src,ward:U.ward};loadScore(0);draw();return scrollTo(0,0)}
 if(d.per!==undefined){loadScore(+d.per);return draw()}
 if(d.au){n.disabled=true;H().api('care.audit',{id:d.au,r:d.r}).then(()=>{H().toast('抽查記好了');loadScore(SC.q)},e=>{n.disabled=false;H().toast(e.message,'err')});return}
 if(d.do==='print'){printSlip();return}
 if(d.do==='dopen'){return H().openDraft()}
 if(d.do==='ddrop'){return H().ask('舊畫面那一筆沒送出的紀錄會清掉，不能救回來。','清掉').then(y=>{if(y){H().dropDraft();draw()}})}
 if(d.do==='undo'){const e=e0(U.ps[U.i]);if(dirty(e.s))e.tn=1;if(e.h.length)e.s=e.h.pop();return draw()}
 if(d.do==='reset'){const p=U.ps[U.i],e=e0(p);if(dirty(e.s))e.tn=1;e.s=T[p].init(ps(p),e.c);e.h=[];e.sosd=0;return draw()}
 if(d.do==='back'){U.fs=false;draw();const s=root.querySelector('.post');if(s&&innerWidth<900)s.scrollIntoView();return}
 if(d.to){const t=root.querySelector('#'+d.to);if(t){t.querySelectorAll(':scope>details:not([open])').forEach((x,i)=>{if(!i)x.open=true});t.scrollIntoView({block:'start'})}return}
 if(d.card)return rxCard(d.card);if(d.do==='rxdone')return rxC().length?rxAsk():undefined;if(d.do==='same')return sameP();
 if(d.do==='rxsave')return rxSave();if(d.rxadd||d.do==='rxwith'){const m=rxMiss();if(m){U.rxe='還差：'+m;return draw()}if(d.rxadd)addPack(d.rxadd);return goCare()}if(d.do==='rxpick'){U.ask=null;U.xo.rxm='';draw();const n=root.querySelector('#s-ps');if(n)n.scrollIntoView({block:'start'});return}
 if(d.do==='rnone'){U.ps.forEach(q=>{if(e0(q).o===undefined)e0(q).o=okI(q)});U.ask=null;return save()}if(d.oo&&U.ask)U.ask=null;if(d.att){H().showAttachment(d.att);return}if(d.do==='plprint'){return plPrint()}
 U.ph++;
 if(d.do==='other'){U.st='other';U.other={q:'',a:'',ref:[]};U.t0=Date.now();draw();return scrollTo(0,0)}
 if(d.do==='osave')return osave();if(d.or){const o=U.other;o.ref=o.ref.includes(d.or)?o.ref.filter(z=>z!==d.or):o.ref.concat(d.or);return draw()}
 if(d.do==='nofix'){U.fix='';return draw()}if(d.do==='ldall'){lastDrugs().forEach(addDrug);return draw()}
 if(d.dn){const v=U.x.dst[d.dn]=U.x.dst[d.dn]||{};v.st=v.st===d.v?'':d.v;return draw(`[data-dn="${d.dn}"][data-v="${d.v}"]`)}if(d.six){const v=U.x.dst[d.six]=U.x.dst[d.six]||{};v.six=v.six?0:1;return draw(`[data-six="${d.six}"]`)}
 if(d.ds){const v=(U.disp[d.ds]||{}).st===d.v;if(v)delete U.disp[d.ds];else U.disp[d.ds]=d.v==='SKIP'?{st:'SKIP',why:'TIME'}:{st:d.v};return draw(`[data-ds="${d.ds}"][data-v="${d.v}"]`)}if(d.dx){U.xo['d'+d.dx]=U.xo['d'+d.dx]?0:1;return draw(`[data-dx="${d.dx}"]`)}if(d.dw){U.disp[d.dw]={st:'SKIP',why:d.v};return draw(`[data-dw="${d.dw}"][data-v="${d.v}"]`)}
 if(d.add){if(U.ps.includes(d.add)){if(U.st==='start')rmPack(d.add)}else if(U.ps.length>=3)H().toast('一次最多 3 個病','err');else addPack(d.add);return draw()}
 if(d.rm){rmPack(d.rm);return draw()}if(d.src){U.src=d.src;if(U.carry.ward&&U.open&&U.open.hand&&inpS(U.open.hand.ward.src)!==inpS(d.src)){U.ward='';delete U.carry.ward}carry();if(d.src==='TEL')U.op='PHA';else if(U.op==='PHA')U.op='SELF';return draw()}
 if(d.grp!==undefined){U.grp=d.grp;return draw()}
 if(d.da){addDrug(d.da);return draw()}
 if(d.dd){U.drugs=U.drugs.filter(x=>x!==d.dd);delete U.x.dst[d.dd];delete U.rx[d.dd];delete U.x.dev[d.dd];return draw()}
 if(d.do==='go'){if(!canGo())return;U.st='care';U.i=0;if(!U.t0)U.t0=Date.now();if(!U.open&&!U.oe)openPt();draw();return scrollTo(0,0)}
 if(d.do==='edit'){U.st='start';draw();return scrollTo(0,0)}
 if(d.sos!==undefined){const o=U.sos;U.sos=null;if(!d.sos){if(o.q)e0(o.q).o=undefined;else if(o.tool){const e=e0(o.tool);if(e.h.length)e.s=e.h.pop();e.sosd=0}}else{const e=e0(o.q||o.tool);e.act=d.sos;e.at=new Date(Date.now()+288e5).toISOString().slice(0,19);U.fs=false}return draw()}
 if(d.ak){if(d.ak==='why')U.ask='why';else{U.ps.filter(q=>!okOf(q)&&!urgent(q)).forEach(q=>e0(q).mok=d.ak);U.ask=null;return save()}return draw()}
 if(d.aw){U.ps.filter(q=>!okOf(q)&&!urgent(q)).forEach(q=>e0(q).why=d.aw);U.ask=null;return save()}
 if(d.do==='askx'){U.ask=null;U.rxe='';U.xo.rxm='';return draw()}
 const p=U.ps[U.i],e=p&&e0(p);if(!e)return;
 if(d.do==='none'){U.ps.forEach(q=>e0(q).o=okI(q));const t=T[p],nd=t.need&&toolOn(p)&&t.need(cfg(p));if(!U.full&&U.op!=='PHA'&&toolOn(p)&&!nd&&!okOf(p))U.fs=true;draw();if(U.full){const f=root.querySelector('#s-old')||root.querySelector('#s-drug');if(f&&innerWidth<900)f.scrollIntoView({block:'start'})}else if(nd){const f=root.querySelector('.cfg');if(f)f.scrollIntoView()}else if(innerWidth<900&&!U.fs)root.querySelector('#c-stage').scrollIntoView();return}
 if(d.oo){const[q,i]=d.oo.split(':'),o=D(q).opt[+i];U.ps.forEach(z=>{if(e0(z).o===undefined)e0(z).o=okI(z)});if(e0(q).o===+i){e0(q).o=okI(q);return draw(`[data-oo="${d.oo}"]`)}e0(q).o=+i;if(URG.includes(o[1]))U.sos={l:o[1],t:o[0],d:o[2],q};return draw(`[data-oo="${d.oo}"]`)}
 if(d.do==='fs'){U.fs=true;return draw()}if(d.do==='man'){e.man=!e.man;U.fs=false;return draw()}if(d.do==='gd'){e.gd=!e.gd;return draw()}
 if(d.mok){e.mok=e.mok===d.mok?'':d.mok;return draw(`[data-mok="${d.mok}"]`)}
 if(d.c){cfgSet(d.c,d.cv);return draw(`[data-c="${d.c}"][data-cv="${d.cv}"]`)}
 if(d.m!==undefined){U.full=d.m==='1';if(U.full)U.drugs.forEach(c=>H().loadCard(c).then(()=>{},()=>{}));return draw(`[data-m="${d.m}"]`)}
 if(d.sw!==undefined){U.i=+d.sw;U.x.qn='';U.x.qa=0;U.fs=false;draw();return scrollTo(0,0)}
 if(d.lk!==undefined){const q=D(U.ps[U.i]).lk[+d.lk],k=q[0],t=cl0(q[4][+d.j]),a=e.lk[k]||[];if(q[3]){const nx=/^(都|還不清楚|沒吃|LVEF 超過)/,none=nx.test(t);e.lk[k]=a.includes(t)?a.filter(x=>x!==t):none?[t]:[...a.filter(x=>!nx.test(x)),t]}else e.lk[k]=a[0]===t?[]:[t];if(!e.lk[k].length)delete e.lk[k];return draw(`[data-lk="${d.lk}"][data-j="${d.j}"]`)}
 if(d.do==='lksame'){const a=lkPrev(U.ps[U.i]);Object.keys(a).forEach(k=>{if(!e.lk[k])e.lk[k]=a[k].slice()});return draw()}
 if(d.be!==undefined){if(d.be==='n'){e.bn=e.bn?0:1;e.be=[]}else{const t=D(p).balo[+d.be];e.bn=0;e.be=e.be.includes(t)?e.be.filter(x=>x!==t):e.be.concat(t)}return draw(`[data-be="${d.be}"]`)}
 {const x=U.x,b=x.beh,tg=(a,v)=>a.includes(v)?a.filter(z=>z!==v):a.concat(v),k=['xe','xb','xs','xi','xa','xr','xd','xq','xp','xu'].find(z=>d[z]!==undefined);if(k){const v=d[k];
  if(k==='xe')b.ev=b.ev===v?'':v;else if(k==='xb')b.codes=tg(b.codes,v);else if(k==='xs')b.stop=v;else if(k==='xi')b.iv=tg(b.iv,v);else if(k==='xa')b.acc=v;else if(k==='xr'){if(x.ref[v])delete x.ref[v];else x.ref[v]='REF'}else if(k==='xp')x.poly=x.poly===v?'':v;else if(k==='xu')x.sup=v;
  else if(k==='xd'){const[c,id]=v.split('|'),r=x.dev[c]=x.dev[c]||{};if(r[id]===d.v)delete r[id];else r[id]=d.v}
  else{const had=x.q.some(z=>z.id===v),q=!had&&(XR.a||[]).concat(...Object.values(QB).map(b=>b.a||[])).find(z=>z.id===v);if(had)x.q=x.q.filter(z=>z.id!==v);else if(x.q.length>=5)H().toast('一次最多記 5 題','err');else if(q)x.q=x.q.concat({id:q.id,q:q.q})}
  return draw(k==='xd'?`[data-xd="${v}"][data-v="${d.v}"]`:k==='xq'?`#s-q .qa [data-xq="${v}"]`:`[data-${k}="${v}"]`)}}
 if(d.hr){e.hr=e.hr===d.hr?'':d.hr;return draw(`[data-hr="${d.hr}"]`)}
 if(d.tb!==undefined){if(e.tb[d.tb]===d.v)delete e.tb[d.tb];else e.tb[d.tb]=d.v;return draw(`[data-tb="${CSS.escape(d.tb)}"][data-v="${d.v}"]`)}
 {const x=U.x,tg=(a,v)=>a.includes(v)?a.filter(z=>z!==v):a.concat(v),two=v=>v.split('|');
 if(d.tk){e.tk=tg(e.tk,d.tk);return draw(`[data-tk="${d.tk}"]`)}
 if(d.do==='hmoff'){if(e.hm.off&&e.hm.a.length>2)H().toast('最多 3 項，先拿掉一項','err');else e.hm.off=e.hm.off?0:1;return draw('[data-do="hmoff"]')}
 if(d.hm){if(!e.hm.a.includes(d.hm)&&hmList(p).length>=3)H().toast('最多 3 項，先拿掉一項','err');else e.hm.a=tg(e.hm.a,d.hm);return draw(`[data-hm="${d.hm}"]`)}
 if(d.nw){U.nofuWhy=d.nw;return draw(`[data-nw="${d.nw}"]`)}if(d.fm){U.fuo.mode=d.fm;return draw(`[data-fm="${d.fm}"]`)}
 if(d.do==='nosf'){U.xo.nosf=1;return draw()}
 if(d.pr){x.pri.cat=x.pri.cat===d.pr?'':d.pr;return draw(`[data-pr="${d.pr}"]`)}
 if(d.cn){x.con=d.cn==='NONE'?(x.con.includes('NONE')?[]:['NONE']):tg(x.con.filter(z=>z!=='NONE'),d.cn);return draw(`[data-cn="${d.cn}"]`)}
 const ds=k=>{(((V8().screen||{})[k]||[])[1]||[]).forEach(c=>{x.iss=x.iss.filter(z=>z!==c);delete x.plan[c]})};
 if(d.sc){if(x.scr[d.sc]===d.v)delete x.scr[d.sc];else x.scr[d.sc]=d.v;if(x.scr[d.sc]!=='Y')ds(d.sc);U.xo.scr=1;return draw(`[data-sc="${d.sc}"][data-v="${d.v}"]`)}
 if(d.do==='scrno'){['PHY','LIT','SUP','COORD'].forEach(k=>{if(!x.scr[k])x.scr[k]='N'});U.xo.scr=1;return draw('[data-do="scrno"]')}
 if(d.si){x.iss=tg(x.iss,d.si);if(!x.iss.includes(d.si))delete x.plan[d.si];return draw(`[data-si="${d.si}"]`)}
 if(d.sp){const[c,a]=two(d.sp);x.plan[c]=(x.plan[c]||{}).a===a?{}:{a};if(!x.plan[c].a)delete x.plan[c];if(a==='REF'&&x.plan[c]&&IRO[c]&&!x.ref[IRO[c]])x.ref[IRO[c]]='REF';if(a==='FU'&&x.plan[c]&&!U.nofu&&!U.fuo.mode)U.fuo.mode='TEL';return draw(`[data-sp="${d.sp}"]`)}
 if(d.sw2){const[c,w]=two(d.sw2);x.plan[c]={a:'NONE',why:w};return draw(`[data-sw2="${d.sw2}"]`)}
 if(d.sr){x.siR=d.sr;x.ref[d.sr]='REF';return draw(`[data-sr="${d.sr}"]`)}
 if(d.gv){x.giver=x.giver===d.gv?'':d.gv;return draw(`[data-gv="${d.gv}"]`)}
 if(d.xg){x.ref[d.xg]=d.v;return draw(`[data-xg="${d.xg}"][data-v="${d.v}"]`)}
 if(d.qn){x.qn=x.qn===d.qn?'':d.qn;x.qk='';x.qa=0;if(x.qn)qPack(1);return draw(`[data-qn="${d.qn}"]`)}if(d.do==='qall'){x.qa=1;return draw()}if(d.do==='qre'){qPack(1);return draw()}
 for(const k of['de','dai','dop'])if(d[k]){const[c,v]=two(d[k]),m=x.dvx[c]=x.dvx[c]||{};if(k==='de')m.er=tg(m.er||[],v);else if(k==='dai')m.aid=v;else m.op=v;return draw(`[data-${k}="${d[k]}"]`)}}
 if(d.cm){U.cm[d.cm]=U.cm[d.cm]===+d.j?undefined:+d.j;if(U.cm[d.cm]===undefined)delete U.cm[d.cm];return draw(`[data-cm="${d.cm}"][data-j="${d.j}"]`)}
 if(d.alt!==undefined){e.alt=+d.alt;return draw()}if(d.fu!==undefined){U.nofu=false;U.nofuWhy='';U.fuo.date='';U.fuo.mode='';e.fu=+d.fu;return draw(`[data-fu="${d.fu}"]`)}
 if(d.do==='nofu'){U.nofu=!U.nofu;if(!U.nofu)U.nofuWhy='';return draw()}if(d.op){U.op=d.op;return draw(`[data-op="${d.op}"]`)}
 if(d.do==='save')return save()}
function input(ev){const n=ev.target;if(!U)return;
 if(n.id==='c-mrn'||n.id==='c-mrn2'){const v=n.value.replace(/\s+/g,'').toUpperCase();if(v!==U.mrn){U.mrn=v;U.open=null;U.oe='';U.disp={};if(Object.keys(U.carry).length){uncarry();draw()}else paintOpen();clearTimeout(opT);if(H().MRN_RE.test(v))opT=setTimeout(openPt,700)}const g=root.querySelector('#c-go');if(g)g.disabled=!canGo();return}
 if(n.id==='c-ward'){U.ward=n.value;delete U.carry.ward;return}if(n.id==='c-age'){U.x.age=n.value.replace(/\D/g,'');delete U.carry.age;return}if(n.id==='c-pt'){U.x.pri.text=n.value;return}if(n.id==='c-oq'){U.other.q=n.value;return}if(n.id==='c-oa'){U.other.a=n.value;return}if(n.dataset.mt||n.dataset.mn){const i=+(n.dataset.mt||n.dataset.mn);while(U.x.man.length<=i)U.x.man.push({t:'',n:''});U.x.man[i][n.dataset.mt?'t':'n']=n.value;return}if(n.dataset.pl){const[c,i]=n.dataset.pl.split('|');const a=U.pl[c]=U.pl[c]||[0,1,2].map(j=>plv(c,+j));a[+i]=n.value;return}if(n.id==='c-note'){U.note=n.value;return}if(n.id==='c-kw'){U.kw=n.value;return draw()}
 if(n.id==='c-dq'){U.dq=n.value;const b=root.querySelector('#c-dr');if(b)b.innerHTML=drugRes();return}
 if(n.id==='c-xn'){U.x.beh.note=n.value;return}if(n.id==='c-xt'){U.x.qt=n.value;return}if(n.id==='c-xk'){U.x.qk=n.value;if(U.x.qn){U.x.qn='';qPaint()}return xFind()}
 if(n.dataset.cmt){U.cmt[n.dataset.cmt]=n.value;return}
 if(n.dataset.r){const p=U.ps[U.i],e=e0(p),t=T[p],c=cfg(p);if(!n._h){e.h.push(cp(e.s));n._h=1;U.pt++}if(p==='CAD')e.s._n=+n.value;else t.act(e.s,n.dataset.r,+n.value,ps(p),c);
  const w=document.createElement('div');w.innerHTML=split(t.view(e.s,ps(p),c));const o=root.querySelector('#c-tool svg');if(o)o.replaceWith(w.querySelector('svg'));const a=[...root.querySelectorAll('#c-tool .rg b')],b=[...w.querySelectorAll('.rg b')];a.forEach((x,i)=>{if(b[i])x.textContent=b[i].textContent});const m1=root.querySelector('#c-tool .b.m'),m2=w.querySelector('.b.m');if(m1&&m2){m1.textContent=m2.textContent;m1.dataset.v=m2.dataset.v}}}
function change(ev){const n=ev.target;if(!U)return;if(n.id==='c-xst'){U.x.supT=n.value;return}if(n.id==='c-ed'){U.ed=n.value;return}if(n.id==='c-fd'){U.fuo.date=n.value;const p=U.ps[U.i],b=root.querySelector('#c-nx');if(b&&n.value)b.textContent=md(fuDate(p))+'，'+(fuMode(p)==='TEL'?'打電話':'回診或領藥時看');return}if(n.id==='c-fr'){U.fuo.role=n.value;return}if(n.dataset.mt||n.dataset.mn)return draw();if(n.id==='c-add'&&n.value){U.ph++;addPack(n.value);U.ps.forEach(q=>e0(q).o=undefined);return draw()}
 if(n.id==='c-mrn'||n.id==='c-mrn2'){clearTimeout(opT);if(H().MRN_RE.test(U.mrn)&&!U.open&&U.oe!=='…')openPt();return}
 if(n.dataset.ci){cfgSet(n.dataset.ci,n.value.trim());draw()}}
function key(ev){if(!U)return;if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches&&ev.target.matches('g[data-a]')){ev.preventDefault();return pact(ev.target.dataset.a,isNaN(+ev.target.dataset.v)?ev.target.dataset.v:+ev.target.dataset.v)}
 if(ev.key==='Enter'&&ev.target.id==='c-dq'){ev.preventDefault();const b=root.querySelector('#c-dr [data-da]');if(b)b.click()}if(ev.key==='Escape'&&U.ask){U.ask=null;U.xo.rxm='';draw()}}
const PHI=/[A-Za-z][12]\d{8}|09\d{2}-?\d{3}-?\d{3}|\d{7,}/;
function plPrint(){const a=U.drugs.map(c=>[(H().drug(c)||{}).brand||c,(H().drug(c)||{}).ing||'',plv(c,0),plv(c,1),plv(c,2)]);if(a.some(r=>r.slice(2).some(v=>PHI.test(v))))return H().toast('不要寫身分證字號、電話或病歷號','err');if(a.every(r=>!r[3].trim()))return H().toast('先寫怎麼吃、什麼時候吃','err');
 const b=H().S.boot.care||{},P=document.getElementById('printArea');P.innerHTML=`<div class="c-print pl"><h1>我的用藥清單</h1><p class="d">${md(H().today())}印。藥有改，就把這張丟掉，換新的。</p><table><thead><tr><th>藥名</th><th>治什麼</th><th>怎麼吃、什麼時候</th><th>要注意</th></tr></thead><tbody>${a.map(r=>`<tr><td><b>${X(r[0])}</b><br><small>${X(r[1])}</small></td><td>${X(r[2])}</td><td>${X(r[3])||'照藥袋上寫的'}</td><td>${X(r[4])}</td></tr>`).join('')}</tbody></table><p class="f">看病、買成藥或保健品前，先拿這張和藥袋給他們看。<br><b>要問用藥</b>　${X(b.tel||'藥袋上的藥局電話')}</p></div>`;
 try{window.print()}catch(e){H().toast('這個裝置不能列印','err')}U.x.print=1;draw();setTimeout(()=>{if(P.querySelector('.pl'))P.innerHTML=''},60000)}
function printSlip(){if(!LAST)return;const a=document.getElementById('printArea');a.innerHTML=LAST.slip;try{window.print()}catch(e){H().toast('這個裝置不能列印','err')}setTimeout(()=>{if(a.querySelector('.c-print'))a.innerHTML=''},60000)}
function lib(){if(L)return Promise.resolve();if(libP)return libP;const rev=(H().S.boot.care||{}).rev;try{const c=JSON.parse(localStorage.getItem('hcp_care')||'null');if(c&&c.rev===rev&&c.lib&&c.lib.order){L=c.lib;return Promise.resolve()}}catch(e){/* 讀不到就重新拿 */}
 libP=H().api('care.lib',{}).then(d=>{L=d.lib;libP=null;try{localStorage.setItem('hcp_care',JSON.stringify(d))}catch(e){/* 存不下就每次拿 */}},e=>{libP=null;throw e});return libP}
let PRE=null;
function view(v){root=document.createElement('div');root.className='care';v.appendChild(root);root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('change',change);root.addEventListener('keydown',key);
 root.addEventListener('toggle',ev=>{const t=ev.target;if(!t.dataset||!U||!U.ps.length)return;if(t.dataset.xo)U.xo[t.dataset.xo]=t.open?1:0;else if(t.hasAttribute('data-co'))e0(U.ps[U.i]).co=t.open?1:0},true);
 root.innerHTML='<div class="c-wrap"><p class="hint">讀取中</p></div>';const me=root;
 lib().then(()=>{if(root!==me)return;if(PRE||!U){if(!(U&&U.st==='care'&&busy())||PRE&&PRE.__f){const o=PRE||{};U=fresh({full:!!o.full,mrn:String(o.mrn||'').toUpperCase(),drugs:(o.drugs||[]).slice(),...(o.src?{src:o.src,op:o.src==='TEL'?'PHA':'SELF'}:{}),fix:o.fix||''});(o.drugs||[]).forEach(c=>H().loadCard(c).then(()=>{},()=>{}));if(o.other){U.st='other';U.other={q:'',a:'',ref:[]};U.t0=Date.now()}if(o.pack&&live(o.pack))addPack(o.pack);if(o.topic&&live('MED')){addPack('MED');e0('MED').man=true;U.full=true;U.x.qk=o.topic;xFind()}if(U.mrn)openPt()}PRE=null}draw();const m=root.querySelector('#c-mrn');if(m&&!U.mrn)m.focus()},e=>{if(root===me)root.innerHTML=`<div class="c-wrap"><p class="fb no">${X(e.message)}</p><button type="button" class="go" id="c-re">再試一次</button> <button type="button" class="lk" id="c-old">先用舊畫面記</button></div>`;const b=me.querySelector('#c-re');if(b)b.onclick=()=>{me.remove();view(v)};const o=me.querySelector('#c-old');if(o)o.onclick=()=>H().old('QUICK')})}
const busy=()=>!!(U&&(U.st==='start'||U.st==='care'||U.st==='other')&&(U.mrn||U.ps.length||rxC().length)||U&&U.keep&&(U.keep.mrn||U.keep.ps&&U.keep.ps.length));
window.addEventListener('hashchange',()=>{if(location.hash!=='#care')document.body.classList.remove('c-lock')});
window.HCP_CARE={view,busy,has:p=>!!T[p]&&H().packLive(p),
 start(o){if(busy()&&U.st==='care'&&(o.mrn||o.pack||o.drugs||o.topic||o.fix||o.other)){H().ask('目前這位還沒按「已完成指導」，要放棄嗎？','放棄，換新的').then(y=>{if(y){U=null;PRE=o;if(root&&document.contains(root)&&H().currentView()==='care'){const v=root.parentNode;root.remove();view(v)}}});return}if(!busy()||o.mrn||o.pack||o.drugs||o.topic||o.fix||o.other)PRE=o;else if(o.full!==undefined)U.full=o.full;/* 已經在這一頁時，網址不變也要重畫 */if(PRE&&root&&document.contains(root)&&H().currentView()==='care'){const v=root.parentNode;root.remove();view(v)}},
 saved(it,res){if(LAST&&LAST.it===it){LAST.ok=1;LAST.id=res.recordId;const s=root&&root.querySelector('#c-st');if(s){s.className='st g';s.textContent=stTxt()[1]}}else H().toast('末四碼 '+it.tail+' 已存好');if(res.warn)H().toast(res.warn,'err')},
 failed(it){if(LAST&&LAST.it===it){const s=root&&root.querySelector('#c-st'),t=stTxt();if(s){s.className='st '+t[0];s.textContent=t[1]}}},
 reopen(it){U=it.snap;U.st=U.other&&it.care&&it.care.other?'other':it.care&&it.care.rx?'start':'care';U.err=it.err;U.ask=null;U.fs=false;U.sos=null},
 clear(){U=null;LAST=null;SC=null;PRE=null;document.body.classList.remove('c-lock');if(root)root.innerHTML=''},_t:{T,get C(){return U},set L(x){L=x},get L(){return L},payload,dirty,GP}};
})();
