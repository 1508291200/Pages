import {Git,Demo,BOARD,BANK,initial,json,writable,credentials,parseBank} from './store.js?v=2';
import {saved,seal,persist,unlock,forget} from './vault.js';
import {assistantPanel,openAction} from './assistant.js?v=4';
import {diffLines} from './markdown.js';
import {panels,jpeg} from './panels.js';
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal');
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={home:'M3 10 12 3l9 7v11H3zM9 21v-8h6v8',review:'M7 3h10v3H7zM7 5H4v16h16V5h-3M8 13l3 3 5-6',docs:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h6',log:'M5 3h14v18l-7-4-7 4zM9 9l2 2 4-4',flow:'M8 3h8v5H8zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',tasks:'M3 6l2 2 3-4M11 6h10M3 13l2 2 3-4M11 13h10M4 20h3M11 20h10',ideas:'M9 21h6M9 17c0-4-4-3-4-8a7 7 0 1 1 14 0c0 5-4 4-4 8z',params:'M3 6h5m4 0h9M8 4h4v4H8zM3 17h10m4 0h4M13 15h4v4h-4z',history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2',sync:'M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5',exit:'M11 4H4v16h7M8 12h13m-5-5 5 5-5 5',right:'M4 12h16m-6-6 6 6-6 6',menu:'M3 5h18M3 12h18M3 19h18',ok:'M4 12l5 5L20 6',plus:'M12 4v16M4 12h16',close:'M5 5l14 14M5 19 19 5',down:'m6 9 6 6 6-6',box:'M12 2 2 7v10l10 5 10-5V7zM2 7l10 5 10-5M12 12v10',save:'M5 4h12l3 3v13H4V4zM8 4v6h8V4M8 20v-6h8v6',list:'M3 6h1M8 6h13M3 12h1M8 12h13M3 18h1M8 18h13'};
const icon=id=>`<svg width="19" height="19" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${icons[id]||icons.box}"/></svg>`;
const btn=(act,label,cls='',val='',other='')=>`<button type="button" data-a="${act}" data-v="${h(val)}" class="${cls}" ${other}>${label}</button>`;
const opt=(k,title,current)=>`<option value="${h(k)}" ${k===current?'selected':''}>${h(title)}</option>`;
const brand='<div class="brand"><img src="mark.svg" width="36" alt="">叠稿<span>STUDIO</span></div>';
const now=()=>new Date().toISOString(),date=s=>s?new Date(s).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const letter=i=>String.fromCharCode(65+i);
const nav={home:'项目概览',review:'设计评审',log:'决策记录',docs:'策划文档',flow:'系统架构',params:'数值笔记',tasks:'任务清单',ideas:'灵感收集',history:'版本历史'};
let api,projects=[],p,b,bank,sha,view='home',stage=1,pos=0,filter='all',doc,historyFile=BOARD,historyRows=[],restore,editing=false,preview=false,wait=false,dirty=false,toastTimer, draft, draftTimer, writeQueue=Promise.resolve(), blocked=null,unsentEdit=false;
const memo=new Map();
const notice=$('#notice');
function toast(s){(modal.open?modal:document.body).append(notice);notice.textContent=s;notice.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{notice.hidden=true;document.body.append(notice)},4700)}
function popup(title,content){modal.innerHTML=`<div class="row split"><h2>${h(title)}</h2>${btn('close',icon('close'),'plain','','aria-label="关闭"')}</div>${content}`;if(!modal.open)modal.showModal()}
function download(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
function fail(e){toast(e.message||'操作未完成');if($('#sync'))$('#sync').textContent='同步异常';}
function landing(){
  assistantPanel(null);
  const locked=saved();
  app.innerHTML=`<div class="welcome"><header>${brand}<span class="micro">游戏策划工作台</span></header>
  <main class="welcome-grid"><div class="intro"><div class="eyebrow"><i></i> GAME DESIGN WORKSPACE</div><h1>让灵感落地，<br>让决策<span>有迹可循。</span></h1><p>把策划文档、逐题评审和版本历史放在同一个地方。<br>从手机到电脑，接着上次的进度继续。</p><img src="art.svg" alt="漂浮小岛上的蓝顶城堡"></div>
  <section class="connect card"><div class="bigicon">${icon('box')}</div><h2>${locked?'解锁项目仓库':'连接项目仓库'}</h2><p>从 GitHub 读取项目，保存到 <b>develop</b> 分支。</p>
  ${locked?`<label>本机口令<input id="unlockPassphrase" type="password" autocomplete="off" maxlength="256" placeholder="输入此浏览器设置的口令"></label>
    ${btn('unlock','解锁并连接 '+icon('right'),'primary wide')}
    <div class="row split"><span class="muted">断开连接不删除加密记录。</span>${btn('forget','忘记本机令牌','link warn')}</div>
    <details><summary>改用其他令牌或仓库</summary>`:''}
  <label>GitHub 仓库<input id="repo" value="1508291200/Inspiration" autocapitalize="off" spellcheck="false" autocomplete="off" maxlength="256"></label>
  <label>精细授权令牌 <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">创建令牌 ↗</a><input id="key" type="password" autocomplete="off" spellcheck="false" maxlength="2048" placeholder="github_pat_…"></label>
  <details><summary>首次连接如何授权？</summary><p>选择 Only select repositories，仅勾选目标仓库。将 Repository permissions → Contents 设为 Read and write。建议设置较短有效期。请勿在聊天中发送令牌。</p></details>
  <label class="remember"><input id="remember" type="checkbox">${locked?'替换此浏览器的加密记录':'在此浏览器加密保存令牌'}</label>
  <div id="passphraseFields" hidden><label>设置本机口令<input id="passphrase" type="password" autocomplete="new-password" maxlength="256" placeholder="至少 10 个字符，不是 GitHub 密码"></label>
    <p>仅在可信设备上启用。请选择独立的长口令，无法找回。手机和电脑需分别设置；清除网站数据会删除本机记录。</p></div>
  ${btn('connect','连接工作台 '+icon('right'),'primary wide')}${locked?'</details>':''}
  <div id="connectError" role="alert" hidden></div>
  ${btn('demo','先体验示例项目','wide')}
  <small>${locked?'加密记录仅保留在此浏览器，忘记本机令牌不会撤销 GitHub 授权。':'默认仅本次连接使用令牌，不保存到浏览器。'}示例使用本机数据，不连接仓库。</small></section></main>
  <footer><span>叠稿 &nbsp; / &nbsp; CARD­BOARD COSMOS</span><span>GitHub Pages · 轻量协作</span></footer></div>`;
}
function validBoard(text){
  let data;
  try{data=text?JSON.parse(text):initial()}catch{throw Error('工作台 JSON 无法解析，请检查 '+BOARD+'。')}
  if(data?.schema!==1||!data.answers||typeof data.answers!=='object'||Array.isArray(data.answers)||
    !['tasks','ideas','params','extra','flow'].every(k=>Array.isArray(data[k]))||
    (data.round2!=null&&!Array.isArray(data.round2))||
    (data.archives!=null&&!Array.isArray(data.archives))||
    (data.rounds!=null&&(!Array.isArray(data.rounds)||data.rounds.some(g=>
      !data.round2?.length||typeof g?.source!=='string'||!Array.isArray(g.questions)||!g.questions.length)))||
    ![...data.extra,...(data.round2||[]),...(data.rounds||[]).flatMap(g=>g.questions)].every(q=>q?.id&&typeof q.title==='string'&&Array.isArray(q.options)&&q.options.every(Array.isArray))||
    ![...data.tasks,...data.ideas,...data.params].every(x=>x&&typeof x==='object'))throw Error('工作台数据版本不兼容，已停止写入。');
  return data;
}
async function openProject(project,where='home',discovery){
  let entries,stored,base;
  if(api instanceof Git)[entries,stored,base]=await api.load(project,discovery);
  else{
    const [files,board,pack]=await Promise.all([api.list(project.id),api.get(project.id,BOARD,'develop',true),api.get(project.id,BANK,'develop',true)]);
    entries=files;stored=board;base=parseBank(pack.text);
  }
  const data=validBoard(stored.text);
  const docs=entries.filter(x=>x.type==='file'&&/\.md$/i.test(x.name)).map(x=>x.name).sort((x,y)=>Number(y===base.document)-Number(x===base.document)||Number(!writable(x))-Number(!writable(y)));
  delete project.issue;
  p=project;bank=base;p.docs=docs;p.name=base.project||p.name;sha=stored.sha;b=data;
  blocked=null;resumeReview();doc=null;editing=false;dirty=false;preview=false;historyFile=BOARD;memo.clear();
  await go(where);
}
async function connect(action){
  const error=$('#connectError');
  error.hidden=true;
  let service,ciphertext;
  if(action==='demo')service=new Demo();
  else{
    const auth=action==='unlock'?await unlock($('#unlockPassphrase').value):credentials($('#repo').value,$('#key').value);
    service=new Git(auth.repo,auth.key);
    if(action==='connect'&&$('#remember').checked){
      if(saved()&&!confirm('成功连接后将替换此浏览器原有的加密记录，是否继续？'))return;
      ciphertext=await seal(auth.repo,auth.key,$('#passphrase').value);
    }
  }
  const found=await service.projects();
  api=service;projects=found;
  const inputs=[...app.querySelectorAll('input[type=password]')];
  try{
    for(const project of found){
      if(project.issue)continue;
      try{await openProject(project,'home',project.discovery)}
      catch(e){
        if(e.status===401||e.limited||!$('#connectError'))throw e;
        project.issue=e.message;continue;
      }
      for(const input of inputs)input.value='';
      if(ciphertext){
        try{persist(ciphertext);toast('已在此浏览器加密保存，下次使用本机口令解锁。')}
        catch{popup('已连接，但未保存新令牌','<p>浏览器无法保存加密记录，请检查网站数据权限或剩余空间。当前连接仍然有效。</p>')}
      }
      return;
    }
    throw Error('没有可打开的项目。'+found.slice(0,3).map(x=>x.id+'：'+x.issue).join('\n'));
  }catch(e){
    if($('#connectError')){api=p=bank=b=null;projects=[]}
    throw e;
  }finally{for(const project of found)delete project.discovery}
}
function discoveryNotice(){
  const issues=projects.filter(x=>x.issue);
  if(!issues.length)return '';
  return `<div class="connection-warning" id="projectIssues"><details><summary>${issues.length} 个项目暂时无法读取，已打开可用项目</summary>${issues.map(x=>`<p>${h(x.id)}：${h(x.issue)}</p>`).join('')}</details>${btn('rediscover','重新扫描目录')}</div>`;
}
// The original two batches stay in their original slots; later batches are opt-in.
function list(n=stage){
  if(n===1)return [...(bank.questions||[]),...b.extra];
  if(n===2)return b.round2||[];
  return b.rounds?.[n-3]?.questions||[];
}
const latest=()=>b.round2?.length?2+(b.rounds?.length||0):1;
const stages=()=>Array.from({length:latest()},(_,i)=>i+1);
const allQuestions=()=>stages().flatMap(list);
const answer=q=>b.answers[q.id]||{};
const complete=q=>{
  const a=answer(q);
  return a.state==='done'&&(a.choice==='X'?!!a.note?.trim():q.options.some((_,i)=>letter(i)===a.choice));
};
const count=qs=>qs.filter(complete).length;
const roundDone=n=>list(n).length>0&&list(n).every(complete);
const allDone=()=>stages().every(roundDone);
const resumeStage=()=>stages().find(n=>!roundDone(n))||latest();
function resumeReview(){stage=resumeStage();filter='all';pos=nextOpen(0)}
const decided=()=>allQuestions().filter(complete);
function usedSources(){
  const groups=[...(b.rounds||[]),...(b.archives||[])];
  return new Set([...groups,...allQuestions(),...groups.flatMap(g=>g?.questions||[])].map(x=>x?.source).filter(Boolean));
}
function nextId(n,offset=0){
  const used=new Set([...allQuestions(),...(bank.confirmed||[]),...(b.archives||[]).flatMap(a=>a?.questions||[])].map(q=>q?.id));
  let i=n===1?b.extra.length+1:list(n).length+1;
  while(true){
    const id=n===1?'Q'+i:'R'+n+'-'+String(i).padStart(2,'0');i++;
    if(!used.has(id)&&!Object.hasOwn(b.answers,id)&&offset--===0)return id;
  }
}
function appendQuestion(q){
  const n=latest(),item={...q,id:nextId(n)};
  (n===1?b.extra:list(n)).push(item);
  return item;
}
const chosen=(q,a=answer(q))=>a.choice==='X'?'自定义方案':q.options[a.choice?.charCodeAt(0)-65]?.[0]||'';
function nextOpen(from,n=stage){const qs=list(n);for(const state of ['open','hold'])for(let step=0;step<qs.length;step++){const i=(from+step)%qs.length;const a=answer(qs[i]);if(!complete(qs[i])&&((a.state==='hold')===(state==='hold')))return i}return 0}
function updateStatus(str){if($('#sync'))$('#sync').textContent=str}
function enqueue(message){
  b.updated=now();const payload=json(b);updateStatus('保存中…');
  writeQueue=writeQueue.then(async()=>{
    if(blocked)return;
    try{sha=await api.put(p.id,BOARD,payload,sha,message);updateStatus(draft?'草稿待存':api.demo?'已存本机':'已同步')}
    catch(err){blocked=err;updateStatus('未同步');showConflict()}
  });return writeQueue;
}
function showConflict(){popup('更改尚未同步',`<p>${h(blocked.message)} 当前更改仍在此页。可先下载本地副本，再载入远端对照。不会强制覆盖。</p><div class="row">${btn('backup','下载本地副本')}${btn('retry','重试')}${btn('reload','重新载入远端','warn')}</div>`)}
function stash(){clearTimeout(draftTimer);if(!draft)return;const {id,entry}=draft;draft=null;b.answers[id]=entry;return enqueue('保存评审草稿 '+id)}
async function flush(){stash();await writeQueue;if(blocked){showConflict();return false}return true}
function checkApproval(board,source){
  if(board!==b||!b)throw Error('当前项目已切换，请重新获取建议。');
  if(!(api instanceof Git)||api.repo.toLowerCase()!=='1508291200/inspiration')throw Error('请先连接已配对的项目仓库。');
  if(wait)throw Error('工作台正在同步，请稍后重试。');
  if(unsentEdit||editing)throw Error('请先提交或取消当前编辑。');
  if(typeof source!=='string'||!source.trim())throw Error('无法确认建议来源。');
  if(usedSources().has(source.trim()))throw Error('此建议已采用或已归档，请勿重复添加。');
}
const titleKey=t=>t.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'');
function checkTitles(items){
  const titles=new Set([...(bank.confirmed||[]),...allQuestions()].map(x=>titleKey(x.title)));
  for(const q of items){
    const key=titleKey(q.title);
    if(!key||titles.has(key))throw Error('问题与已有题目重复或缺少标题，请重新拟题。');
    titles.add(key);
  }
}
const within=(text,limit)=>typeof text==='string'&&text.trim().length>0&&[...text].length<=limit;
function cleanQuestion(q){
  if(!within(q?.title,120)||!within(q.category,32)||!within(q.context,400)||!within(q.reason,240)||
    !['A','B','C'].includes(q.recommend)||!Array.isArray(q.options)||q.options.length!==3||
    !q.options.every(x=>Array.isArray(x)&&x.length===2&&within(x[0],80)&&within(x[1],180))||
    new Set(q.options.map(x=>titleKey(x[0]))).size!==3)throw Error('题目缺少有效的背景、三组不同选项或推荐理由，请重新拟题。');
  return {title:q.title.trim(),category:q.category.trim(),context:q.context.trim(),reason:q.reason.trim(),recommend:q.recommend,
    options:q.options.map(([name,note])=>[name.trim(),note.trim()])};
}
async function approve(board,change,message){
  wait=true;app.inert=true;$('#busy').hidden=false;
  try{
    if(!await flush()||blocked)throw Error('已有更改未同步，请先处理保存冲突。');
    if(board!==b)throw Error('项目已更新，请重新打开建议。');
    const added=change();
    await enqueue(message);
    if(blocked)throw Error('建议题尚未同步，已保留本页内容，请在工作台重试保存。');
    stage=latest();filter='all';goQuestion(added.questions?0:list().length-1);
    return added;
  }finally{wait=false;app.inert=false;$('#busy').hidden=true}
}
async function addQuestion(board,{title,options,context='',source}){
  checkApproval(board,source);
  if(!within(title,150)||typeof context!=='string'||context.length>800||!Array.isArray(options)||options.length<2||options.length>5||
     !options.every(t=>within(t,220))||new Set(options.map(titleKey)).size!==options.length)throw Error('建议题格式无效，请检查题目和选项。');
  checkTitles([{title}]);
  const q={category:'虾滑建议',title:title.trim(),context,source:source.trim(),options:options.map(t=>[t.trim(),''])};
  return approve(board,()=>appendQuestion(q),'添加虾滑建议题');
}
async function addRound(board,previous,{source,questions,basis}){
  checkApproval(board,source);
  if(previous!==latest()||previous<2||!allDone())throw Error('请先完成当前所有评审，再请求新一轮。');
  if(typeof basis!=='string'||!/^[a-f0-9]{64}$/.test(basis)||!Array.isArray(questions)||questions.length<2||questions.length>6)throw Error('题组依据或题量不符合要求，请重新拟题。');
  const items=questions.map(cleanQuestion);
  checkTitles(items);
  const n=previous+1;
  const group={source:source.trim(),basis,questions:items.map((q,i)=>({...q,id:nextId(n,i)}))};
  return approve(board,()=>{(b.rounds??=[]).push(group);return group},'加入第 '+n+' 轮评审');
}
function layout(content){const n=allQuestions().filter(q=>!complete(q)).length;
  app.innerHTML=`<div class="frame"><aside>${brand}<label class="project">${icon('box')}<select id="project" aria-label="切换项目">${projects.map(x=>opt(x.id,x.name+(x.issue?'（待重试）':''),p.id)).join('')}</select>${icon('down')}</label>
  <nav>${Object.entries(nav).map(([id,title],i)=>([0,3,8].includes(i)?`<small>${i===0?'评审空间':i===3?'项目资料':'管理'}</small>`:'')+btn('go',icon(id)+title+(id==='review'&&n?`<em>${n}</em>`:''),view===id?'active':'',id)).join('')}</nav>
  <div class="aside-bottom"><div class="branch">${icon('flow')}<span>${api.demo?'本机示例':'develop'}<small>${h(api.repo)}</small></span></div>${btn('logout',icon('exit')+(api.demo?'退出示例':'断开连接'),'plain')}</div></aside>
  <button class="scrim" data-a="menu" aria-label="关闭导航"></button><div class="desk"><header>${btn('menu',icon('menu'),'plain menubtn','','aria-label="导航菜单"')}<span class="crumb">${h(p.name)} <b>/</b> ${nav[view]}</span><div class="row tools">${btn('refresh',icon('sync')+`<span id="sync">${blocked?'未同步':api.demo?'本机示例':'已同步'}</span>`,'plain','','title="重新同步项目"')}${btn('account',h(p.name.slice(0,1)),'avatar','','aria-label="项目设置"')}</div></header><main class="work">${content}</main></div></div>`;
  document.title=nav[view]+' · '+p.name+' · 叠稿';
  const board=b,previous=latest();
  assistantPanel({api,project:p,bank,board,view,question:view==='review'&&$('#question')?list()[pos]:null,doc,flush,toast,
    latest:previous,ready:allDone(),decisions:logItems(),usedSources:usedSources(),
    addQuestion:input=>addQuestion(board,input),addRound:input=>addRound(board,previous,input)});
}
function heading(title,desc='',action=''){return `<div class="heading row split"><div><h1>${h(title)}</h1>${desc?`<p>${h(desc)}</p>`:''}</div>${action}</div>`}
const tag=(text,c='')=>`<span class="tag ${c}">${h(text)}</span>`;
function progress(qs){const done=count(qs);return `<div class="row split"><b>${done} / ${qs.length} 已确认</b><span class="muted">${qs.filter(q=>answer(q).state==='hold').length} 搁置</span></div><progress value="${done}" max="${qs.length||1}"></progress>`}
function empty(title,text){return `<div class="empty card"><div class="bigicon">${icon(view)}</div><h3>${h(title)}</h3><p>${h(text)}</p></div>`}
const stageLabel=n=>n===1?'首轮':n===2?'进阶轮':`第 ${n} 轮`;
function finish(n){
  if(!roundDone(n))return '';
  const end=latest(),done=allDone(),target=resumeStage(),first=end===1;
  if(!done||n!==end)return `<section class="card finish"><b>${stageLabel(n)}已确认</b>${btn('go',`${done?'查看':'继续'}${stageLabel(target)} ${icon('right')}`,'','review')}</section>`;
  const paired=api instanceof Git&&api.repo.toLowerCase()==='1508291200/inspiration';
  const unavailable=paired?'':'disabled title="请先连接已配对的正式项目"';
  const next=first?btn('generate','生成进阶题 '+icon('right'),'primary','2'):btn('nextRound','生成下一轮问题 '+icon('right'),'primary','',unavailable);
  const description=first?'可按当前答案生成预设进阶题，也可以直接安排开发。':'可以继续细化设计，也可以按现有决策提出开发任务。';
  return `<section class="card finish"><div><h3>${stageLabel(n)}已全部确认</h3><p>${paired?description:'连接已配对的正式项目后，可请虾滑拟题或创建开发任务。'}</p></div><div class="row finish-actions">${next}${btn('develop',icon('tasks')+' 发起开发任务','', '',unavailable)}</div></section>`;
}
function home(){const n=resumeStage(),qs=list(n),pending=b.tasks.filter(t=>!t.done),next=roundDone(n)?null:qs[nextOpen(0,n)];
  return `${heading(p.name,api.demo?'示例项目 · 只在本机保存':p.id+'  /  develop',btn('account',icon('box')+' 项目设置'))}${discoveryNotice()}
  <section class="hero"><div><div class="eyebrow">DESIGN REVIEW &nbsp; / &nbsp; 第 ${n} 轮</div><h2>${h(bank.title||'项目评审')}</h2><p>${next?'下一题 · '+h(next.title):qs.length?'所有轮次均已确认。':'创建第一道评审题，记录设计取舍。'}</p>${qs.length?`${latest()>1?'<small>全部轮次</small>':''}${progress(allQuestions())}`:''}${btn('go',(next?'继续评审':qs.length?'查看评审':'建立题单')+icon('right'),'primary','review')}</div><img src="art.svg" alt=""></section>${finish(n)}
  <div class="stats">${[['log','已确认决策',decided().length+(bank.confirmed||[]).length],['docs','策划文档',p.docs.length],['tasks','待办任务',pending.length],['ideas','灵感记录',b.ideas.length]].map(([id,title,n])=>btn('go',`<i>${icon(id)}</i><span>${title}<strong>${n}</strong></span>${icon('right')}`,'card stat',id)).join('')}</div>
  <div class="twocol"><section class="card pad"><div class="row split"><h3>最近决策</h3>${btn('go','全部记录 '+icon('right'),'link','log')}</div>${logItems().slice(0,4).map(x=>`<div class="line"><b>${h(x.title)}</b><p>${h(x.text)}</p></div>`).join('')||'<p>确认评审后，决定会显示在这里。</p>'}</section><section class="card pad"><div class="row split"><h3>待办任务</h3>${btn('go','管理任务 '+icon('right'),'link','tasks')}</div>${pending.slice(0,4).map(t=>`<div class="line">${h(t.text)}</div>`).join('')||'<p>没有未完成的任务。</p>'}<div class="line"><h3>快速记录</h3><p>先保存想法，稍后再整理。</p>${btn('go',icon('ideas')+' 打开灵感收集','','ideas')}</div></section></div>`;
}
const filterMatch=q=>filter==='all'||(filter==='open'?!complete(q)&&answer(q).state!=='hold':filter==='hold'?answer(q).state==='hold':filter==='done'?complete(q):filter==='cat:'+q.category);
function review(){const qs=list(),q=qs[pos],a=q?answer(q):{};
  const tabs=`<nav class="round-tabs" aria-label="评审轮次">${stages().map(n=>btn('stage',stageLabel(n)+`<small>${count(list(n))}/${list(n).length}</small>`,stage===n?'sel':'',n,stage===n?'aria-current="step"':'')).join('')}</nav>`;
  const desc=stage===1?'逐题确认，随时搁置或回看。':stage===2?'根据首轮确认结果生成。':'由虾滑根据已确认的决策拟题，经你批准后加入。';
  const action=stage===latest()?btn('ask',icon('plus')+' 添加问题'):'';
  const top=heading(stage===1?bank.title||'设计评审':stage===2?'进阶评审':stageLabel(stage)+'评审',desc,action)+tabs+finish(stage);
  if(!q)return top+empty('暂无评审题','使用「添加问题」创建选择题，或把想讨论的问题留作开放题。');
  const categories=Array.from(new Set(qs.map(x=>x.category)));
  const listPanel=`<section class="card queue"><div class="qhead">${progress(qs)}<select aria-label="筛选题目" id="filter">${[['all','全部问题'],['open','待评审'],['hold','已搁置'],['done','已确认'],...categories.map(c=>['cat:'+c,c])].map(([k,t])=>opt(k,t,filter)).join('')}</select></div><div class="queueInner">${qs.map((x,i)=>!filterMatch(x)?'':btn('jump',`<small>${h(x.id)}</small><span>${h(x.title)}</span><i class="${complete(x)?'done':answer(x).state==='hold'?'hold':''}">${complete(x)?icon('ok'):answer(x).state==='hold'?'Ⅱ':answer(x).state==='draft'?'·':''}</i>`,pos===i?'current':'',i)).join('')||'<p>没有匹配的问题。</p>'}</div></section>`;
  const options=[...q.options,['自定义方案','写下不同的处理方式或补充条件。']].map(([name,note],i)=>{const code=i===q.options.length?'X':letter(i);return `<label class="option"><input name="vote" type="radio" value="${code}" ${a.choice===code?'checked':''}><span class="code">${code==='X'?'+':code}</span><span><strong>${h(name)}</strong>${q.recommend===code?tag('推荐'):''}<small>${h(note)}</small></span></label>`}).join('');
  if(!qs.some(filterMatch))return top+`<div class="review">${listPanel}${empty('此分类下没有问题','请选择其他筛选条件。')}</div>`;
  return top+`<div class="review">${listPanel}<section class="card paper" id="question"><div class="row split"><div class="row">${tag(q.category)}<small>第 ${pos+1} / ${qs.length} 题</small></div>${tag(complete(q)?'已确认':a.state==='hold'?'已搁置':a.state==='draft'?'草稿':'待评审',complete(q)?'green':'grey')}</div><h2>${h(q.title)}</h2><p>${h(q.context)}</p><div id="options">${options}</div>${q.reason?`<div class="why"><b>推荐 ${h(q.recommend)}</b> &nbsp; ${h(q.reason)}</div>`:''}
  <label>评审意见 <small>选择自定义方案时必填</small><textarea id="note" rows="3" maxlength="3500" placeholder="补充理由、限制条件或你的方案…">${h(a.note||'')}</textarea></label>
  <div class="row split actions">${btn('prev','上一题','plain','',pos?'':'disabled')}<div class="row">${btn('hold','暂时搁置')}${btn('confirm','确认并继续 '+icon('right'),'primary')}</div></div>
  <small id="draftinfo">${complete(q)?'修改已确认的方案后，请重新确认。':'未确认的选择会保存为草稿。'}</small></section></div>`;
}
function logItems(){return [...decided().sort((x,y)=>String(answer(y).at).localeCompare(String(answer(x).at))).map(q=>({id:q.id,title:q.title,text:chosen(q)+(answer(q).note?' · '+answer(q).note:''),at:answer(q).at})),...(bank.confirmed||[])]}
function records(){const xs=logItems();return heading('决策记录','基线为既定规则；新增决定可回到评审页修改。',xs.length?`<div class="row">${btn('export','导出 Markdown')}${btn('publish','写入文档…','primary')}</div>`:'')+(xs.length?`<section class="card pad">${xs.map(x=>`<article class="decision row">${tag(x.id)}<div><b>${h(x.title)}</b><p>${h(x.text)}</p><small>${date(x.at)||'项目基线'}</small></div>${x.at?btn('revise','修改','link',x.id):''}</article>`).join('')}</section>`:empty('暂无决策','评审完成后可在这里回看。'))}
function manifest(){return '## 工作台决策记录\n\n'+logItems().reverse().map(x=>`### ${x.id} · ${x.title}\n\n${x.text}`).join('\n\n')+'\n'}
function followups(){
  const specs=bank.followups||[],out=[];
  for(const rule of specs){const src=list(1).find(x=>x.id===rule.source);if(!src||Object.entries(rule.requires||{}).some(([id,c])=>b.answers[id]?.choice!==c))continue;
    out.push({...rule,id:'F'+String(out.length+1).padStart(2,'0'),context:`基于 ${src.id}「${answer(src).choice==='X'?answer(src).note:chosen(src)}」。${rule.variants?.[answer(src).choice]||rule.context||'请结合自定义方案判断边界。'}`});}
  if(!out.length)for(const q of list(1))out.push({id:'F'+q.id,category:'边界与验收',title:'如何验证「'+chosen(q)+'」？',context:q.title+' '+(answer(q).note||'')+' 请写下一个正常场景、一个例外及预期结果。',options:[]});
  return out;
}
const panel=panels({h,btn,icon,opt,heading,empty,date,tag});
function draw(){
  unsentEdit=false;
  const screens={home,review,log:records,docs:()=>panel.docs(p,doc,editing,preview),flow:()=>panel.flow(b.flow.length?b.flow:bank.flow||[]),history:()=>panel.history(p,historyFile,historyRows)};
  layout(screens[view]?screens[view]():panel.notes(view,b));
  if($('#toc')){
    const headers=[...document.querySelectorAll('.markdown h1,.markdown h2,.markdown h3')];
    $('#toc').innerHTML='<b>章节目录</b>'+headers.map(x=>`<a href="#${h(x.id)}">${h(x.textContent)}</a>`).join('');
  }
  if(view==='ideas')for(const img of document.querySelectorAll('img[data-image]')){
    const file=b.ideas[img.dataset.image].image;
    if(!/^studio\/images\/[a-f0-9-]+\.jpg$/.test(file))continue;
    if(!memo.has(file))memo.set(file,api.get(p.id,file).then(x=>x.text));
    memo.get(file).then(s=>img.src=s).catch(()=>img.alt='参考图未加载');
  }
  $('.round-tabs .sel')?.scrollIntoView({block:'nearest',inline:'nearest'});
  $('.current')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
async function go(dest){
  if(dest==='docs'&&!doc&&p.docs.length){const file=p.docs[0];doc={file,...await api.get(p.id,file)}}
  if(dest==='history')historyRows=await api.history(p.id,historyFile);
  view=dest;draw();window.scrollTo(0,0);
}
function goQuestion(i){pos=Number(i);view='review';draw();($('.finish')||$('#question'))?.scrollIntoView({block:'start'});}
function vote(){return {choice:$('input[name="vote"]:checked')?.value||'',note:$('#note').value.trim(),at:now()}}
function archiveAfter(n){
  const at=now();
  for(let later=n+1;later<=latest();later++){
    const questions=list(later),group=b.rounds?.[later-3];
    (b.archives??=[]).push({...group,at,stage:later,questions,answers:questions.map(q=>answer(q))});
    for(const q of questions)delete b.answers[q.id];
  }
  if(n===1)b.round2=[];
  b.rounds?.splice(Math.max(0,n-2));
}
async function changeReview(action){
  const q=list()[pos],v=vote(),old=answer(q);
  if(action==='confirm'&&(!v.choice||(v.choice==='X'&&!v.note)))return toast('请选择一个方案，或填写自定义意见。');
  const state=action==='hold'?'hold':'done';
  const changed=old.choice!==v.choice||(old.note||'').trim()!==v.note||old.state!==state;
  if(stage<latest()&&changed){
    if(!confirm(`修改${stageLabel(stage)}的结论后，后续 ${latest()-stage} 轮题目与答案将归档，不再作为当前决策。确认继续？`))return;
    archiveAfter(stage);
  }
  unsentEdit=false;
  if(changed){b.answers[q.id]={...v,state};await enqueue((state==='done'?'确认评审 ':'暂时搁置 ')+q.id)}
  if(blocked)return;
  filter='all';if(roundDone(stage)){draw();$('.finish')?.scrollIntoView({block:'nearest'});toast('本轮已全部确认。');return}
  goQuestion(nextOpen(pos+1));
}
async function writeDoc(){
  try{doc.sha=await api.put(p.id,doc.file,doc.draft,doc.sha,'更新 '+doc.file)}
  catch(e){popup('文档未保存',`<p>${h(e.message)} 你的编辑仍留在当前页面。可下载副本，重新加载后再比对。</p>${btn('doccopy','下载当前草稿')}`);return}
  if(!p.docs.includes(doc.file))p.docs.unshift(doc.file);
  doc.text=doc.draft;editing=dirty=preview=false;draw();toast('文档已保存');
}
async function syncAction(action,val){
  if(action==='close'){modal.close();return}
  if(action==='menu'){$('.frame').classList.toggle('open');return}
  if(['connect','unlock','demo'].includes(action))return connect(action);
  if(action==='forget'){
    if(!confirm('删除此浏览器保存的加密记录？不会撤销 GitHub 授权，也不影响其他设备。'))return;
    forget();
    if(api){modal.close();toast('已删除本机加密记录，本次连接仍有效。')}
    else{landing();toast('已删除本机加密记录。')}
    return;
  }
  if(action==='backup')return download('studio-local.json',json(b));
  if(action==='doccopy')return download(doc.file,doc.draft);
  if(action==='retry'){blocked=null;modal.close();await enqueue('重试工作台同步');if(!blocked)draw();return}
  if(action==='reload'){if(confirm('放弃当前未同步的更改并读取远端？建议先下载副本。')){await openProject(p);modal.close()}return}
  if(unsentEdit&&['nextRound','develop','generate','ask','createAsk'].includes(action))return toast('请先确认当前题的修改，再继续。');
  if(unsentEdit&&['go','project','logout','stage','jump','prev','filter','refresh'].includes(action)&&!confirm('离开将放弃本次修改，保留原评审记录。是否离开？')){if($('#project'))$('#project').value=p.id;if($('#filter'))$('#filter').value=filter;return}
  if((action==='confirm'||action==='hold')&&draft&&!blocked){
    clearTimeout(draftTimer);await writeQueue;
    if(blocked){showConflict();return}
    if(action==='confirm'&&(!vote().choice||vote().choice==='X'&&!vote().note)){stash();return toast('请选择一个方案，或填写自定义意见。')}
    draft=null;
  }else if(!await flush())return;
  if(editing&&['go','logout','refresh','project'].includes(action)){
    if(dirty&&!confirm('当前文档尚未保存，放弃草稿？')){if($('#project'))$('#project').value=p.id;return}
    editing=preview=dirty=false;doc=null;
  }
  switch(action){
    case 'logout':modal.close();api=p=b=bank=doc=restore=null;projects=[];historyRows=[];memo.clear();unsentEdit=false;modal.innerHTML='';document.title='叠稿 · 游戏策划工作台';landing();break;
    case 'account':popup('项目设置',`<p>项目目录：${h(p.id)}<br>来源：${h(api.repo)}${api.demo?'':' · develop'}</p><p>切换项目不会合并各自的资料。新增项目时，请在仓库根目录建立包含文档的文件夹，然后重新连接。</p><p>评审、任务和笔记保存在各项目的 studio/board.json。换设备前确认已同步；在另一台设备点击同步按钮读取最新版本。</p>${!api.demo&&saved()?`<p>此浏览器存有加密记录。断开仅结束本次连接；忘记只删除此浏览器的记录，不撤销 GitHub 授权。</p>${btn('forget','忘记本机令牌','link warn')}`:''}<div class="row">${btn('backup','导出工作台数据')}${btn('logout','断开连接','warn')}</div>`);break;
    case 'rediscover':{
      const found=await api.projects(),current=found.find(x=>x.id===p.id);
      if(!current)throw Error('当前目录已移除，请断开后重新连接。');
      for(const item of found){
        if(!item.issue&&projects.some(x=>x.id===item.id&&x.issue)){
          try{const [,stored]=await api.load(item,item.discovery);validBoard(stored.text)}
          catch(e){if(e.status===401||e.limited)throw e;item.issue=e.message}
        }
        delete item.discovery;
      }
      projects=found;draw();toast(found.some(x=>x.issue)?'仍有项目无法读取，请查看错误详情。':'已更新项目列表。');break;
    }
    case 'project':await openProject(projects.find(x=>x.id===val));break;
    case 'refresh':if(api.demo)api=new Demo();await openProject(p,view);toast('已读取最新版本');break;
    case 'go':if(val==='review')resumeReview();if(val==='history')historyFile=BOARD;await go(val);break;
    case 'jump':goQuestion(val);break;
    case 'filter':filter=val;{const found=list().findIndex(filterMatch);if(found>=0)pos=found;draw()}break;
    case 'stage':if(stages().includes(Number(val))){stage=Number(val);filter='all';pos=nextOpen(0);draw()}break;
    case 'prev':filter='all';goQuestion(Math.max(0,pos-1));break;
    case 'hold':case 'confirm':await changeReview(action);break;
    case 'generate':if(!allDone()||b.round2?.length)break;b.round2=followups();await enqueue('根据已确认的首批方案生成进阶评审');if(!blocked){stage=2;filter='all';goQuestion(0)}break;
    case 'nextRound':case 'develop':
      if(!allDone()||action==='nextRound'&&latest()<2)return toast('请先完成当前轮次。');
      await openAction(action==='nextRound'?'round':'task');break;
    case 'ask':popup('添加评审问题',`<label>问题<input id="askTitle" maxlength="150"></label><label>背景或分类<input id="askCtx" maxlength="200"></label><label>可选方案，每行一个（留空为开放题）<textarea id="askOpts" rows="4" maxlength="1000"></textarea></label>${btn('createAsk','加入'+stageLabel(latest()),'primary')}`);break;
    case 'createAsk':{
      const title=$('#askTitle').value.trim(),os=$('#askOpts').value.split('\n').map(x=>x.trim()).filter(Boolean);
      if(!title||os.length>20)return toast('请输入问题，选项最多 20 个。');
      checkTitles([{title}]);appendQuestion({category:'自拟题',title,context:$('#askCtx').value,options:os.map(s=>[s,''])});modal.close();stage=latest();filter='all';await enqueue('添加评审题');if(!blocked)goQuestion(list().length-1);break;
    }
    case 'revise':{
      const n=stages().find(i=>list(i).some(q=>q.id===val));
      if(!n)return toast('找不到当前决策对应的问题。');
      stage=n;filter='all';goQuestion(list().findIndex(q=>q.id===val));break;
    }
    case 'export':download('决策记录.md',manifest());break;
    case 'publish':popup('将决策写入文档',`<p>只更新工作台的决策附录，不替换原正文。预览差异后再确认保存。</p><select id="target">${[...new Set([...p.docs.filter(writable),'策划决策记录.md'])].map(x=>opt(x,x,bank.document)).join('')}</select>${btn('append','预览差异','primary wide')}`);break;
    case 'append':{
      const file=$('#target').value;if(!writable(file)||!file.endsWith('.md'))throw Error('请选择可编辑的 Markdown 文档。');
      const original=await api.get(p.id,file,'develop',true),start='<!-- studio:start -->',end='<!-- studio:end -->';
      const text=original.text,part=start+'\n'+manifest().replaceAll('<!-- studio:', '&lt;!-- studio:')+end;
      if(text.includes(start)||text.includes(end)){
        if(!text.includes(start)||text.indexOf(end)<text.indexOf(start)||text.split(start).length!==2||text.split(end).length!==2)throw Error('附录标记不完整，请先手动检查文档。');
      }
      const updated=text.includes(start)?text.slice(0,text.indexOf(start))+part+text.slice(text.indexOf(end)+end.length):text+(text?'\n\n':'')+part+'\n';
      doc={file,...original,draft:updated};modal.close();editing=true;dirty=updated!==text;preview=true;await go('docs');break;
    }
    case 'docpick':doc={file:val,...await api.get(p.id,val)};draw();break;
    case 'newdoc':{
      if(editing)return toast('请先保存或取消当前编辑。');const input=prompt('输入新文档名称（不含目录）')?.trim();if(!input)break;
      const file=input.replace(/\.md$/i,'')+'.md';if(!writable(file)||/[<>:"|?*\x00-\x1f]/.test(file)||p.docs.some(x=>x.toLowerCase()===file.toLowerCase()))throw Error('文档名不可用或已存在。');
      doc={file,text:'',sha:null,draft:'# '+file.slice(0,-3)+'\n\n'};editing=dirty=true;draw();break;
    }
    case 'edit':doc.draft=doc.text;editing=true;preview=false;draw();break;
    case 'cancelEdit':if(!dirty||confirm('放弃当前文档的编辑？')){editing=preview=dirty=false;if(!doc.sha&&!p.docs.includes(doc.file))doc=null;await go('docs')}break;
    case 'preview':preview=!preview;draw();break;
    case 'saveDoc':if(!dirty)return toast('没有新的修改。');if(!preview){preview=true;draw();toast('请检查差异，再次点击保存版本。');break}await writeDoc();break;
    case 'dochistory':case 'versions':historyFile=action==='versions'?val:doc.file;await go('history');break;
    case 'compare':{
      const v=historyRows[Number(val)];const [old,current]=await Promise.all([api.get(p.id,historyFile,v.sha),api.get(p.id,historyFile)]);
      restore={old,current};popup('当前版本 → 历史版本',`<p>${h(v.title)} · ${date(v.at)}</p>${old.text===current.text?'<p>与当前版本一致。</p>':diffLines(current.text,old.text)+(writable(historyFile)?btn('restore','恢复为该版本…','warn'):'')}`);break;
    }
    case 'restore':if(confirm('确认把 '+historyFile+' 恢复为所选版本？此操作会新增提交。')){
      if(historyFile===BOARD)validBoard(restore.old.text);
      await api.put(p.id,historyFile,restore.old.text,restore.current.sha,'恢复 '+historyFile);modal.close();await openProject(p);toast('已恢复并保存为新版本');
    }break;
    case 'changeFlow':popup('编辑核心流程',`<p>每行填写一个阶段，按实际执行顺序排列。</p><textarea id="steps" rows="9" maxlength="4000">${h((b.flow.length?b.flow:bank.flow||[]).join('\n'))}</textarea>${btn('saveFlow','保存流程','primary')}`);break;
    case 'saveFlow':b.flow=$('#steps').value.split('\n').map(x=>x.trim()).filter(Boolean);modal.close();await enqueue('编辑流程');draw();break;
    case 'capture':{
      const form=new FormData($('#capture')),x={text:form.get('text').trim(),at:now()};if(!x.text)return toast('请填写标题');
      for(const k of ['detail','value'])if(form.get(k))x[k]=form.get(k);
      const image=form.get('image');if(image?.size){const data=await jpeg(image);x.image='studio/images/'+crypto.randomUUID()+'.jpg';await api.put(p.id,x.image,data,null,'添加灵感参考图')}
      b[view].unshift(x);await enqueue('添加'+nav[view]);draw();break;
    }
    case 'check':b.tasks[val].done=!b.tasks[val].done;await enqueue('更新任务状态');draw();break;
    case 'del':if(confirm('移除此条记录？历史版本仍保留，已上传图片不会删除。')){b[view].splice(Number(val),1);await enqueue('移除'+nav[view]+'条目');draw()}break;
    case 'changeItem':{const x=b[view][val];popup('编辑记录',`<label>标题<input id="itTitle" maxlength="140" value="${h(x.text)}"></label>${view==='params'?`<label>数值与单位<input id="itVal" value="${h(x.value)}" maxlength="90"></label>`:''}<label>说明<textarea id="itNote" rows="5" maxlength="4500">${h(x.detail)}</textarea></label>${btn('saveItem','保存','primary',val)}`);break}
    case 'saveItem':{
      const title=$('#itTitle').value.trim();if(!title)return toast('标题不能为空。');const x=b[view][val];x.text=title;x.at=now();x.detail=$('#itNote').value;if($('#itVal'))x.value=$('#itVal').value;modal.close();await enqueue('更新'+nav[view]);draw();break;
    }
  }
}
async function run(act,val){
  if(wait)return;wait=true;$('#busy').hidden=false;app.inert=true;
  try{await syncAction(act,val)}catch(e){
    const alert=$('#connectError');
    if(alert){
      alert.hidden=false;
      alert.textContent=e.message||'连接失败，请检查网络后重试。';
      if(['connect','unlock','demo'].includes(act)){
        const retry=document.createElement('button');retry.type='button';retry.id='reconnect';retry.textContent='重试连接';
        retry.addEventListener('click',()=>run(act));alert.append(retry);
      }
      alert.scrollIntoView({block:'nearest'});
    }else{fail(e);if($('#project')&&p)$('#project').value=p.id}
  }
  finally{wait=false;app.inert=false;$('#busy').hidden=true}
}
document.addEventListener('click',e=>{const n=e.target.closest('[data-a]');if(n)run(n.dataset.a,n.dataset.v)});
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='capture')run('capture')});
document.addEventListener('change',e=>{
  if(e.target.id==='remember'){
    $('#passphraseFields').hidden=!e.target.checked;
    if(!e.target.checked)$('#passphrase').value='';
  }
  if(e.target.tagName==='SELECT'&&app.contains(e.target))run(e.target.id,e.target.value);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||!['key','passphrase','unlockPassphrase'].includes(e.target.id))return;
  e.preventDefault();run(e.target.id==='unlockPassphrase'?'unlock':'connect');
});
document.addEventListener('input',e=>{
  if(e.target.id==='editor'){doc.draft=e.target.value;dirty=doc.draft!==doc.text;return}
  if(e.target.id!=='note'&&e.target.name!=='vote')return;
  const q=list()[pos];if(complete(q)||answer(q).state==='hold'){unsentEdit=true;$('#draftinfo').textContent='修改尚未提交，离开此题前请重新确认。';return }
  draft={id:q.id,entry:{...vote(),state:'draft'}};clearTimeout(draftTimer);updateStatus('草稿待存');draftTimer=setTimeout(stash,1600);
});
window.addEventListener('beforeunload',e=>{if(dirty||blocked||draft||unsentEdit||wait||$('#sync')?.textContent==='保存中…'){e.preventDefault();e.returnValue=''}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&draft)stash()});
landing();
