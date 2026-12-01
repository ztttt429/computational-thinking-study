(() => {
 'use strict';
 const catalog = globalThis.studyPaperCatalog || [];
 const esc = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const part = s=>encodeURIComponent(s);
 const path = (c,p,q)=>'#papers/'+[c,p,q].filter(Boolean).map(part).join('/');
 const back=(href,label)=>`<a class="sp-back" href="${esc(href)}">‹ ${esc(label)}</a>`;
 const link=(href,label,cls='sp-btn')=>`<a class="${cls}" href="${esc(href)}">${esc(label)}</a>`;
 const heading=(title,sub='')=>`<header class="sp-heading"><p class="sp-eyebrow">学习平台 / 试卷题库</p><h1>${esc(title)}</h1>${sub?`<p>${esc(sub)}</p>`:''}</header>`;
 const empty=msg=>`<div class="sp-empty">${esc(msg)}</div>`;
 const pdfButtons = p=>[['questions','下载纯试题 PDF'],['solutions','下载答案解析 PDF'],['original','下载原始试卷 PDF']].map(([k,label])=>{
  const url=p.pdfs?.[k];
  return typeof url==='string' && /^platform\/pdfs\/[a-zA-Z0-9_./-]+\.pdf$/.test(url) && !url.split('/').includes('..') ? `<a class="sp-btn" href="${esc(url)}" download>↓ ${label}</a>`:'';
 }).join('');
 function home(){return heading('选择课程','交互刷题与整卷练习，按课程选择学习方式。')+`<div class="sp-grid"><a class="sp-course" href="#home"><span class="sp-chip">交互刷题</span><h2>计算思维</h2><p>顺序练习、随机刷题、模拟考试、错题本</p><span class="sp-entry">进入刷题 →</span></a>${catalog.map(c=>`<a class="sp-course" href="${path(c.id)}"><span class="sp-chip">试卷题库</span><h2>${esc(c.title)}</h2><p>${esc(c.description)}</p><span class="sp-entry">${c.papers.length?`${c.papers.length} 套试卷 · 进入 →`:'待收录 · 查看 →'}</span></a>`).join('')}</div>`;}
 function course(c){const categories=[...new Set(c.papers.map(p=>p.category))];return back('#courses','全部课程')+heading(c.title,c.description)+(categories.length?categories.map(cat=>`<h2 class="sp-section">${esc(cat)}</h2><div class="sp-list">${c.papers.filter(p=>p.category===cat).map(p=>`<a class="sp-paper-link" href="${path(c.id,p.id)}"><div><strong>${esc(p.title)}</strong><small>${esc(p.year)} · ${p.questions.length} 题 · ${esc(p.note||'')}</small></div><span aria-hidden="true">›</span></a>`).join('')}</div>`).join(''):empty('暂未收录试卷，后续添加即可。'));}
 function question(c,p,q,i,detail){return `<article class="sp-question"><header class="sp-question-head"><h2>第 ${i+1} 题</h2><span>${q.points!=null?esc(q.points)+' 分 · ':''}${esc(q.topic||'')}</span>${detail?'':link(path(c.id,p.id,q.id),'单题详情 ›','sp-detail-link')}</header><div class="sp-math">${q.stem}</div>${q.solution?`<details class="sp-solution" ${detail?'open':''}><summary>答案解析</summary><div class="sp-math sp-answer">${q.solution}</div></details>`:empty('暂无解析')}</article>`;}
 const step=(prev,next,prevLabel,nextLabel)=>`<nav class="sp-step" aria-label="翻页">${prev?link(prev,prevLabel):`<span class="sp-btn sp-disabled" aria-disabled="true">${prevLabel}</span>`}${next?link(next,nextLabel,'sp-btn sp-primary'):`<span class="sp-btn sp-disabled" aria-disabled="true">${nextLabel}</span>`}</nav>`;
 function paper(c,p){let i=c.papers.indexOf(p);return back(path(c.id),c.title)+heading(p.title,`${p.questions.length} 道题 · ${p.note||p.category}`)+`<div class="sp-downloads">${pdfButtons(p)||'<span>暂无 PDF</span>'}</div>`+p.questions.map((q,j)=>question(c,p,q,j,false)).join('')+step(i>0?path(c.id,c.papers[i-1].id):'',i+1<c.papers.length?path(c.id,c.papers[i+1].id):'','上一套','下一套');}
 function detail(c,p,q){let i=p.questions.indexOf(q);return back(path(c.id,p.id),p.title)+heading('题目详情',p.note||'')+question(c,p,q,i,true)+step(i>0?path(c.id,p.id,p.questions[i-1].id):'',i+1<p.questions.length?path(c.id,p.id,p.questions[i+1].id):'','上一题','下一题');}
 // Load the bundled renderer only when a paper is displayed. No CDN.
 let mathReady, mathQueue=Promise.resolve();
 const mathSrc='platform/vendor/tex-svg.js';
 function ensureMath(){
  if(globalThis.MathJax?.startup?.promise && globalThis.MathJax?.typesetPromise)return globalThis.MathJax.startup.promise.then(()=>globalThis.MathJax);
  if(!mathReady){
   mathReady=new Promise((resolve,reject)=>{
    globalThis.MathJax={startup:{typeset:false},tex:{inlineMath:[['\\(','\\)']],displayMath:[['\\[','\\]']],packages:{'[-]':['autoload','require']}},svg:{fontCache:'local'},options:{enableMenu:false}};
    const script=document.createElement('script');script.src=mathSrc;script.onload=()=>globalThis.MathJax.startup.promise.then(()=>resolve(globalThis.MathJax),reject);script.onerror=()=>reject(new Error('公式引擎加载失败'));document.head.append(script);
   }).catch(error=>{mathReady=null;throw error;});
  }
  return mathReady;
 }
 function typesetPage(page){
  if(!page.querySelector('.sp-math'))return;
  mathQueue=mathQueue.catch(()=>{}).then(async()=>{
   if(!page.isConnected)return;
   const mj=await ensureMath(); if(!page.isConnected)return;
   await mj.typesetPromise([...page.querySelectorAll('.sp-math')]);
  }).catch(error=>{if(page.isConnected){const msg=document.createElement('p');msg.className='sp-math-error';msg.textContent='公式渲染失败，请刷新重试。';page.prepend(msg);}console.error(error);});
 }
 function renderRoute(route,app){if(route!=='courses' && route!=='papers' && !route.startsWith('papers/'))return false;
  const site=document.getElementById('study-site');if(!site||site.hidden)return false; // 仅复用现有登录后的界面；不是服务端授权。
  let markup;try{const [,cid,pid,qid,...extra]=route.split('/').map(decodeURIComponent);const c=catalog.find(c=>c.id===cid);const p=c?.papers.find(p=>p.id===pid);const q=p?.questions.find(q=>q.id===qid);
   if(extra.length)markup=back('#courses','全部课程')+empty('页面不存在。');
   else if(route==='courses'||route==='papers')markup=home();else if(!c||pid&&!p||qid&&!q)markup=back('#courses','全部课程')+empty('页面不存在。');else markup=q?detail(c,p,q):p?paper(c,p):course(c);
  }catch{markup=back('#courses','全部课程')+empty('链接无效。');}
  const previous=app.querySelector('.sp-page');
  if(previous&&globalThis.MathJax?.typesetClear)globalThis.MathJax.typesetClear([previous]);
  app.innerHTML=`<section class="sp-page">${markup}</section>`;
  typesetPage(app.firstElementChild);
  document.querySelectorAll('.top nav a,.mobile-nav a').forEach(a=>{if(a.hash==='#courses')a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  return true;
 }
 globalThis.studyPapers={renderRoute};
})();
