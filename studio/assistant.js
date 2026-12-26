import {encode} from './store.js?v=2';
import {desktopPanel,lockDesk,summary} from './desk.js?v=3';

// An immutable request ID keeps retries idempotent. Only the desktop responder
// updates a request. Decisions always use the board's own optimistic lock.
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const supported='1508291200/inspiration';
const pathOf=(s,id='')=>'/contents/'+encodeURIComponent(s.ctx.project.id)+'/studio/chat'+(id?'/'+id+'.json':'');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const secret=/xh1_[\w-]{20}|github_pat_|gh[pousr]_[a-z\d]{15,}|\bsk-[a-z\d_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
function uuid(){
  const t=Date.now().toString(16).padStart(12,'0');
  return `${t.slice(0,8)}-${t.slice(8)}-7${crypto.randomUUID().slice(15)}`;
}
function reference({bank,board,question,doc,view}){
  const items=[...(bank.questions||[]),...board.extra,...(board.round2||[]),...(board.rounds||[]).flatMap(g=>g.questions)];
  const facts=(bank.confirmed||[]).map(x=>[x.title,x.text]);
  for(const q of items){
    const a=board.answers[q.id];
    if(a?.state!=='done')continue;
    const selected=a.choice==='X'?'自定义':q.options[a.choice.charCodeAt(0)-65]?.[0];
    facts.push([q.title,selected,a.note]);
  }
  const data=[];
  if(question)data.push('当前评审（备选项并非决定）：'+JSON.stringify({id:question.id,title:question.title,context:question.context,options:question.options}).slice(0,1800));
  if(view==='docs'&&doc?.sha&&!/^agents\.md$/i.test(doc.file))data.push('文档已保存版本开头：'+doc.file+'\n'+doc.text.slice(0,3800));
  if(facts.length)data.push('已确认规则摘要：'+JSON.stringify(facts.slice(-20)).slice(0,2600));
  return data.join('\n').slice(0,8400);
}
function suggestion(x){
  if(!x||typeof x.title!=='string'||!x.title.trim()||x.title.length>150||typeof x.context!=='string'||x.context.length>800)return false;
  return Array.isArray(x.options)&&x.options.length>=2&&x.options.length<=5&&x.options.every(t=>typeof t==='string'&&t.trim()&&t.length<=220);
}
async function fingerprint(ctx){
  const value=JSON.stringify([ctx.project.id,ctx.latest,ctx.decisions.map(d=>[d.id,d.title,d.text,d.at])]);
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function prepared(ctx){
  const c=ctx.bank.continuation,a=ctx.board.answers;
  if(ctx.latest!==2||!ctx.ready||!c?.source||ctx.usedSources.has(c.source)||!Array.isArray(c.questions))return null;
  if(!Object.entries(c.requires||{}).every(([id,ch])=>a[id]?.choice===ch&&a[id]?.state==='done'&&(a[id].note||'')===(c.notes?.[id]||'')))return null;
  return c;
}
function batchCard(questions,source,used){
  if(!Array.isArray(questions)||questions.length<2||questions.length>6)return '';
  return `<div class="xh-card"><b>${questions.length} 道建议题 · 尚未作答</b>${questions.map((q,i)=>`<details><summary>${i+1}. ${esc(q?.title)}</summary><p>${esc(q?.context)}</p><ol type="A">${(Array.isArray(q?.options)?q.options:[]).map(p=>`<li><b>${esc(p?.[0])}</b> · ${esc(p?.[1])}</li>`).join('')}</ol><p>建议 ${esc(q?.recommend)} · ${esc(q?.reason)}</p></details>`).join('')}<button class="primary" data-batch="${esc(source)}" ${used?'disabled':''}>${used?'已加入过题单':'确认加入新一轮'}</button></div>`;
}
function thread(s){
  const list=s.el.querySelector('#xhMessages'),nearEnd=list.scrollHeight-list.scrollTop-list.clientHeight<75;
  list.innerHTML=s.rows.map(r=>{
    const a=r.result,proposal=a?.suggestion,used=s.ctx.usedSources.has(r.id);
    const card=suggestion(proposal)?`<div class="xh-card"><small>建议题 · 尚未代表你的决定</small><h3>${esc(proposal.title)}</h3><p>${esc(proposal.context)}</p><ol type="A">${proposal.options.map(t=>`<li>${esc(t)}</li>`).join('')}</ol><button type="button" data-proposal="${r.id}" ${used?'disabled':''}>${used?'已加入题单':'确认加入题单'}</button></div>`:'';
    return `<article><small>你 · ${esc(new Date(r.at).toLocaleString('zh-CN'))}</small><div class="xh-user">${esc(r.text)}</div><small>虾滑</small><div class="xh-answer">${esc(a?.error||a?.reply||'已排队 · 等待电脑端虾滑处理')}${card}${r.mode==='round'?batchCard(a?.questions,r.id,used):''}</div></article>`;
  }).join('')||'<div class="xh-empty"><h3>今天想推敲哪条规则？</h3><p>可以讨论当前方案、找出例外，或请虾滑拟一道新题。建议不会自动改动设计。</p></div>';
  const c=s.round&&prepared(s.ctx);
  if(c)list.insertAdjacentHTML('beforeend',`<article><small>根据已确认的两轮答案预拟 · 可直接开始，也可另请虾滑拟题</small>${batchCard(c.questions,c.source,false)}</article>`);
  if(nearEnd||s.scroll)list.scrollTop=list.scrollHeight;
  s.scroll=false;
}
let current;
function status(s,text){s.el.querySelector('#xhStatus').textContent=text}
function poll(s){
  clearTimeout(s.timer);
  if(s!==current||s.el.hidden||document.hidden||s.errors>=3)return;
  s.timer=setTimeout(()=>refresh(s),s.rows.some(x=>!x.result)?10000:60000);
}
async function load(s,file){
  const id=file.name.slice(0,-5),cached=s.rows.find(x=>x.id===id&&x.sha===file.sha);
  if(cached)return cached;
  const obj=await s.ctx.api.api(pathOf(s,id)+'?ref=develop');
  if(obj.size>160000||obj.encoding!=='base64')throw Error('消息过大或格式不符。');
  const r=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(obj.content),x=>x.charCodeAt(0))));
  if(r.id!==id||r.project!==s.ctx.project.id||r.schema!==1||typeof r.text!=='string')throw Error('消息所属项目或版本不符。');
  return {...r,sha:obj.sha};
}
async function refresh(s){
  if(s!==current||s.reading||s.sending||!s.enabled)return;
  s.reading=true;const rev=s.revision;
  try{
    let files;
    try{files=await s.ctx.api.api(pathOf(s)+'?ref=develop')}
    catch(e){if(e.status!==404)throw e;files=[]}
    if(!Array.isArray(files)||files.length>=1000)throw Error('对话目录异常或已满，请先归档。');
    const recent=files.filter(x=>x.type==='file'&&x.name.endsWith('.json')&&idPattern.test(x.name.slice(0,-5))).sort((a,b)=>a.name.localeCompare(b.name)).slice(-12);
    const rows=await Promise.all(recent.map(x=>load(s,x)));
    if(s!==current||rev!==s.revision||s.sending)return;
    // Keep just-sent messages until the directory listing catches up.
    for(const item of s.rows)if(item.local&&!rows.some(x=>x.id===item.id))rows.push(item);
    s.rows=rows;s.errors=0;thread(s);
    status(s,rows.some(x=>!x.result)?'正在等回复 · 电脑离线时消息会保留':'最近的项目对话 · 已同步');
  }catch(e){if(s===current&&rev===s.revision){s.errors++;status(s,e.message+(s.errors>=3?' 自动刷新已暂停，请点刷新。':''))}}
  finally{s.reading=false;poll(s)}
}
function payload(s){
  const text=s.el.querySelector('#xhText').value.trim();
  if(s.el.querySelector('#xhMode').value==='round')return {mode:'round',text:text||`请根据已确认的决策拟定第 ${s.ctx.latest+1} 轮评审，优先处理架构缺口。`,context:summary(s.ctx,13600),history:[]};
  const history=s.el.querySelector('#xhHistory').checked?s.rows.filter(r=>typeof r.result?.reply==='string').slice(-3).map(r=>({user:r.text.slice(0,500),assistant:r.result.reply.slice(0,800)})):[];
  const context=s.el.querySelector('#xhContext').checked?reference(s.ctx):'';
  return {text,context,history,mode:s.el.querySelector('#xhMode').value};
}
async function send(s){
  if(s!==current||s.sending||!s.enabled)return;
  const data=payload(s);
  if(data.mode==='round'){
    if(!s.ctx.ready||s.ctx.latest<2)return status(s,'请先完成前面的评审。');
    const ctx=s.ctx;data.basis=await fingerprint(ctx);if(s.ctx!==ctx||s!==current||s.sending)return;
    if(s.rows.some(x=>x.mode==='round'&&!x.result&&x.basis===data.basis))return status(s,'同一轮已在排队，不用重复提交。');
  }
  if(!data.text)return status(s,'请填写你的问题。');
  if(secret.test(JSON.stringify(data)))return status(s,'内容可能含有密钥，请移除或取消附带资料。');
  const signature=JSON.stringify(data);
  if(s.last?.signature!==signature)s.last={signature,id:uuid(),at:new Date().toISOString()};
  const {id,at}=s.last, r={schema:1,id,at,project:s.ctx.project.id,...data};
  s.sending=true;s.revision++;clearTimeout(s.timer);
  const input=s.el.querySelector('#xhText'),button=s.el.querySelector('#xhSend');
  input.disabled=button.disabled=true;status(s,'正在提交到项目队列…');
  try{
    if(!await s.ctx.flush()||s!==current)return;
    const body=JSON.stringify(r,null,2)+'\n';
    if(new TextEncoder().encode(body).length>54000)throw Error('附带资料过长，请关闭部分资料再发。');
    const meta=await s.ctx.api.api('');
    if(meta?.private!==true)throw Error('为保护对话，仅允许向私有项目仓库发送消息。');
    if(s!==current)return;
    let row;
    try{
      const saved=await s.ctx.api.api(pathOf(s,id),{branch:'develop',message:'叠稿：提交虾滑咨询',content:encode(body)});
      row={...r,sha:saved.content.sha,local:true};
    }catch(e){
      if(![409,422].includes(e.status))throw e;
      row=await load(s,{name:id+'.json',sha:null});
      if(row.text!==r.text||row.at!==r.at)throw Error('消息冲突，请刷新再试。');
    }
    if(s!==current)return;
    s.last=null;s.rows=[...s.rows.filter(x=>x.id!==id),row].slice(-12);input.value='';s.scroll=true;s.errors=0;s.round=false;
    thread(s);status(s,'已提交 · 电脑端虾滑启动后会处理');
  }catch(e){status(s,'未确认发送：'+e.message+' 可刷新核对或重试。')}
  finally{s.sending=false;input.disabled=button.disabled=false;poll(s)}
}
function create(ctx){
  const el=document.createElement('section');el.id='xhSide';el.hidden=true;el.setAttribute('aria-label','虾滑项目对话');
  const enabled=!ctx.api.demo&&ctx.api.repo.toLowerCase()===supported;
  const s={ctx,el,enabled,rows:[],errors:0,revision:0,scroll:true};
  el.innerHTML=`<div class="xh-top"><div><b>虾滑</b><small>${esc(ctx.project.name)} · 项目对话</small></div><button class="plain" id="xhRefresh">刷新</button><button class="plain" id="xhClose" aria-label="收起虾滑">关闭</button></div>
    <div class="xh-tabs"><button id="xhTalk">项目问答</button><button id="xhDesk">电脑会话与开发</button></div>
    <div id="xhMessages"></div><div class="xh-bottom"><div id="xhStatus" role="status"></div>
    <small>对话保存到项目 Git 历史，仓库成员可见。电脑端虾滑使用默认模型处理，请勿发送凭据。</small>
    <details id="xhInfo"><summary>查看随消息发送的资料</summary><pre id="xhPreview"></pre></details>
    <div class="xh-options"><label><input id="xhContext" type="checkbox" checked>当前资料</label><label><input id="xhHistory" type="checkbox" checked>近 3 轮</label></div>
    <textarea id="xhText" rows="3" maxlength="2400" placeholder="讨论设计或描述你想出的题…" aria-label="向虾滑提问"></textarea>
    <div class="row split"><select id="xhMode" aria-label="对话类型"><option value="chat">讨论与分析</option><option value="question">拟一道评审题</option><option value="round">生成下一轮</option></select><button id="xhSend" class="primary">发送给虾滑</button></div></div>`;
  document.body.append(el);s.desk=desktopPanel(s,uuid);thread(s);
  if(!enabled){status(s,ctx.api.demo?'示例不发送消息。请先连接正式项目。':'此仓库未配对电脑端虾滑。');el.querySelectorAll('#xhSend,#xhText,#xhRefresh').forEach(x=>x.disabled=true)}
  el.querySelector('#xhClose').onclick=()=>{el.hidden=true;s.desk.hide();clearTimeout(s.timer);document.querySelector('#xhOpen')?.focus()};
  el.querySelector('#xhTalk').onclick=()=>{s.desk.hide();refresh(s)};
  el.querySelector('#xhDesk').onclick=()=>{s.desk.show()};
  el.querySelector('#xhRefresh').onclick=()=>{s.errors=0;refresh(s)};
  el.querySelector('#xhSend').onclick=()=>send(s);
  el.querySelector('#xhText').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing)send(s)};
  el.querySelector('#xhMessages').onclick=async e=>{
    const batch=e.target.closest('[data-batch]');
    if(batch&&s===current){
      const source=batch.dataset.batch,ctx=s.ctx,c=prepared(ctx),r=s.rows.find(x=>x.id===source);
      const basis=await fingerprint(ctx);if(s!==current||ctx!==s.ctx)return;
      const questions=c&&c.source===source?c.questions:r?.basis===basis&&r?.result?.basis===basis?r.result.questions:null;
      if(!questions||!ctx.ready)return status(s,'评审内容已变化，请重新生成。');
      if(!confirm(`确认加入第 ${ctx.latest+1} 轮的 ${questions.length} 道题？不会替你选择答案。`))return;
      try{batch.disabled=true;await ctx.addRound({source,basis,questions});s.round=false;el.querySelector('#xhMode').value='chat';s.preview();el.querySelector('#xhClose').click()}
      catch(err){batch.disabled=false;status(s,err.message)}
      return;
    }
    const button=e.target.closest('[data-proposal]');if(!button||s!==current)return;
    const source=button.dataset.proposal,x=s.rows.find(r=>r.id===source)?.result?.suggestion;
    if(!suggestion(x)||!confirm(`将「${x.title}」作为未作答的新题加入当前项目？`))return;
    try{button.disabled=true;await s.ctx.addQuestion({title:x.title,options:x.options,context:x.context,source});thread(s);status(s,'已加入设计评审，等待你作答。')}
    catch(err){button.disabled=false;status(s,err.message)}
  };
  function preview(){
    const {context,history,mode}=payload(s),round=mode==='round';
    el.querySelector('#xhPreview').textContent=[context,...history.map(t=>'问：'+t.user+'\n答：'+t.assistant)].join('\n')||'未附带其他资料。';
    el.querySelector('.xh-options').hidden=round;el.querySelector('#xhInfo summary').textContent=round?'查看将附带的已确认决策':'查看随消息发送的资料';
    el.querySelector('#xhSend').textContent=round?'请虾滑拟题':'发送给虾滑';
    el.querySelector('#xhText').placeholder=round?'可指定本轮重点，留空则由虾滑找缺口。':'讨论设计或描述你想出的题…';
  }
  el.querySelector('#xhInfo').ontoggle=preview;el.onchange=preview;s.preview=preview;
  return s;
}
export function assistantPanel(ctx){
  if(!ctx)lockDesk();
  if(current&&(!ctx||current.ctx.api!==ctx.api||current.ctx.project.id!==ctx.project.id)){
    clearTimeout(current.timer);current.desk.dispose();current.el.remove();current=null;
  }
  if(!ctx)return;
  const s=current??=create(ctx);s.ctx=ctx;
  const tools=document.querySelector('.desk .tools');if(!tools)return;
  const open=document.createElement('button');open.id='xhOpen';open.textContent='虾滑';open.title='向虾滑提问';tools.prepend(open);
  open.onclick=()=>{s.el.hidden=false;s.scroll=true;s.errors=0;s.preview();thread(s);refresh(s)};
  if(!s.el.hidden){s.preview();thread(s);s.desk.reset()}
}
export function openAction(action){
  const s=current;if(!s?.enabled)return;
  s.el.hidden=false;s.errors=0;s.scroll=true;
  if(action==='task'){s.desk.show();s.desk.compose();return}
  s.desk.hide();s.round=true;s.el.querySelector('#xhMode').value='round';s.preview();thread(s);refresh(s);
  status(s,prepared(s.ctx)?'可直接确认上方题单，或另请虾滑拟题。':'点击「请虾滑拟题」提交已确认决策。');
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&current&&!current.el.hidden&&current.errors<3)refresh(current)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&current&&!current.el.hidden)current.el.querySelector('#xhClose').click()});
