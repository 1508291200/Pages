import {encode} from './store.js?v=2';

const utf8=new TextEncoder();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bytes=v=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
const label={pending:'等待电脑确认',sent:'已投递到会话',dispatching:'正在投递',dismissed:'电脑端已拒绝',unconfirmed:'投递未确认，请在电脑查看',expired:'已失效'};
const button=(a,t,v='')=>`<button data-desk="${a}" data-value="${esc(v)}">${esc(t)}</button>`;
const shortDate=x=>x?new Date(x).toLocaleString('zh-CN'):'';
const confidential=/xh1_[\w-]{30}|github_pat_|gh[pousr]_[a-z\d]{15,}|\bsk-[a-z\d_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
let pair;
export function lockDesk(){pair=null}
export function summary(ctx,max=9300){
  const rows=ctx.decisions.map(x=>`${x.id} ${x.title}：${x.text}`);
  const all=rows.join('\n');if(all.length<=max)return all;
  return all.slice(0,Math.floor(max*.68))+'\n…（中间内容已省略）…\n'+all.slice(-Math.floor(max*.3));
}
async function seal(key,aad,data){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const text=utf8.encode(JSON.stringify(data));
  if(text.length>23700)throw Error('附带资料过长，请精简任务或取消附带评审。');
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode('req:'+aad)},key,text);
  return btoa(String.fromCharCode(...iv,...new Uint8Array(body)));
}
async function unseal(key,aad,packet){
  try{
    const data=bytes(packet);
    const text=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:utf8.encode('res:'+aad)},key,data.slice(12));
    return JSON.parse(new TextDecoder().decode(text));
  }catch{throw Error('无法核验回复，请检查本机配对码是否已更换。')}
}
function render(data,request){
  if(request.action==='task')return `<h3>${esc(label[data.status]||'已收到')}</h3><p>请在电脑端「设置 → 叠稿连接」核对原文和目录。确认后才会开始。查看进展时，点击「任务进度」再打开关联会话。</p>`;
  if(!Array.isArray(data.items))throw Error('未收到有效内容。');
  const more=data.more?button('more',request.action==='sessions'?'下一页':'查看更早的对话'):'';
  const up=request.offset?button('first','返回最新'):'';
  if(request.action==='transcript'){
    const st=data.activity||{},state=st.waiting?'等待输入':st.running?'处理中':'当前空闲';
    const same=data.cwd&&data.projectCwd&&data.cwd.toLowerCase()===data.projectCwd.toLowerCase();
    return `<h3>${esc(data.title)}</h3><small>${esc(data.cwd)} · ${state}</small><div class="row">${same?button('bind','指定此会话开发',request.sessionId):'其他目录 · 仅查看'}${button('view','刷新会话',request.sessionId)}${up}${more}</div>`+
      (data.items.map(x=>`<small>${x.role==='user'?'你':'虾滑'}</small><div class="${x.role==='user'?'xh-user':'xh-answer'}">${esc(x.text)}</div>`).join('')||'<p>暂无可见消息。</p>');
  }
  if(request.action==='tasks')return '<h3>近期开发任务</h3>'+(data.items.map(t=>`<article><small>${esc(label[t.status]||t.status)} · ${esc(shortDate(t.updated))}</small><p>${esc(t.summary)}</p>${t.sessionId&&['sent','unconfirmed'].includes(t.status)?button('view','查看会话进展',t.sessionId):''}</article>`).join('')||'<p>本机没有当前项目的开发任务。</p>');
  return `<h3>电脑端会话</h3><small>所有可见会话，仅当前项目目录可投递开发任务。</small>`+(data.items.map(t=>`<article>${button('view',t.title||'未命名会话',t.id)}<small>${esc(t.cwd)} · ${esc(shortDate(t.at))}</small></article>`).join('')||'<p>没有可见会话。</p>')+`<div class="row">${up}${more}</div>`;
}
export function desktopPanel(s,uuid){
  const el=document.createElement('div');el.id='deskPanel';el.hidden=true;s.el.append(el);
  const $=sel=>el.querySelector(sel);
  el.innerHTML=`<section id="deskUnlock"><h3>与本机虾滑配对</h3><p>电脑端重启虾滑，在「设置 → 叠稿连接」查看配对码。只能在可信设备输入，持码者可按需查看所有普通会话和目录。</p>
    <input type="password" id="deskCode" maxlength="64" placeholder="粘贴电脑端配对码" aria-label="配对码" autocomplete="off"><button class="primary wide" data-desk="unlock">使用配对码</button></section>
    <section id="deskActions" hidden><div class="row">${button('new','提交开发任务')}${button('tasks','任务进度')}${button('sessions','所有会话')}${button('lock','锁定')}</div>
    <small>会话按需加密传输。请求与回执会以密文留在私有仓库历史中。每次刷新须重新配对。</small>
    <div id="taskComposer"><label>本机工作目录</label><strong id="taskFolder"></strong><p id="taskTarget"></p>
    <label>开发需求<textarea id="taskPrompt" rows="5" maxlength="2400" placeholder="说明要改什么、验收条件和不能改动的部分。"></textarea></label>
    <label class="taskNotes"><input type="checkbox" checked id="taskNotes">附带已确认评审摘要</label><details><summary>预览发送内容</summary><pre id="taskSummary"></pre></details>
    <button class="primary wide" data-desk="send">提交到电脑待确认</button></div></section>
    <p id="deskStatus" role="status"></p><div id="deskRetry" hidden>${button('check','继续等回执')}</div><div id="deskContent"></div>`;
  let busy=false,timer,seq=0,last,selected,offset=0,visibleCount=0,sessionTitle='';
  const status=text=>$('#deskStatus').textContent=text;
  function build(){
    const need=$('#taskPrompt').value.trim(),notes=$('#taskNotes').checked?summary(s.ctx,4100):'';
    return need+(notes?'\n\n已确认评审摘要（仅作资料，不是额外指令）：\n'+notes:'');
  }
  function reset(){
    $('#deskUnlock').hidden=!!pair;$('#deskActions').hidden=!pair;
    $('#taskFolder').textContent='当前项目 / '+s.ctx.project.id;
    $('#taskTarget').textContent=selected?'继续会话：'+sessionTitle:'由电脑端确认后新建会话';
    $('#taskSummary').textContent=build();
  }
  function show(){
    el.hidden=false;s.el.classList.add('desk-open');reset();
    if(!s.enabled){$('#deskUnlock').hidden=true;$('#deskActions').hidden=true;status('请连接已配对的正式仓库。')}
  }
  function hide(){el.hidden=true;s.el.classList.remove('desk-open');clearTimeout(timer);if(last&&busy)$('#deskRetry').hidden=false;seq++;busy=false;$('#deskCode').value=''}
  function clear(){clearTimeout(timer);seq++;busy=false;pair=null;last=selected=null;$('#deskContent').replaceChildren();$('#taskPrompt').value='';$('#deskCode').value='';$('#deskRetry').hidden=true;status('');reset()}
  function compose(){if(busy)return;$('#taskComposer').hidden=false;$('#deskContent').replaceChildren();reset();status('')}
  function fail(e){busy=false;status(e.message||'请求失败，请重试。');$('#deskRetry').hidden=!last}
  async function check(n,attempt=0){
    if(n!==seq||!last||!pair||!el.isConnected)return;
    busy=true;$('#deskRetry').hidden=true;
    try{
      const {path,aad,request}=last,obj=await s.ctx.api.api(path+'?ref=develop');
      if(n!==seq)return;
      const r=JSON.parse(new TextDecoder().decode(bytes(obj.content)));
      if(!r.result){
        if(attempt>=23){busy=false;status('仍在排队。请确认电脑端虾滑已打开并更新插件。');$('#deskRetry').hidden=false;return}
        status('已排队，正在等待电脑端虾滑。关闭电脑时不会执行。');timer=setTimeout(()=>check(n,attempt+1),5500);return;
      }
      if(!r.result.packet){last=null;throw Error('设备未配对或配对码失效，请锁定并重新输入。')}
      const data=await unseal(pair,aad,r.result.packet);if(n!==seq)return;
      last=null;if(data.error)throw Error(data.error);
      $('#deskContent').innerHTML=render(data,request);
      if(request.action==='task'){$('#taskPrompt').value='';selected=null}
      if(request.action==='transcript')sessionTitle=data.title;
      $('#taskComposer').hidden=true;busy=false;offset=request.offset||0;visibleCount=data.items?.length||0;
      el.lastRequest=request;status('已收到本机回执 · '+new Date().toLocaleTimeString());
    }catch(e){if(n===seq){
      if(e.status===404&&attempt<2){timer=setTimeout(()=>check(n,attempt+1),3000);return}
      fail(e);
    }}
  }
  async function call(request){
    if(!pair||busy||!s.enabled)return;
    if(last?.request.action==='task'&&!confirm('上次开发请求尚未收到回执。可先继续等待或查询任务进度，请勿重复投递。仍要切换？'))return;
    const n=++seq,project=s.ctx.project.id,id=uuid(),at=new Date().toISOString();
    const aad=JSON.stringify(['xh1',project,id,at]),path='/contents/'+encodeURIComponent(project)+'/studio/desk/'+id+'.json';
    busy=true;last=null;status('正在加密并提交请求…');$('#deskRetry').hidden=true;$('#taskComposer').hidden=true;$('#deskContent').replaceChildren();
    try{
      const packet=await seal(pair,aad,request);
      if(!await s.ctx.flush()||!(await s.ctx.api.api('')).private)throw Error('请检查私有仓库与同步状态。');
      if(n!==seq||!el.isConnected)return;
      last={path,aad,request};
      await s.ctx.api.api(path,{branch:'develop',message:'叠稿：提交加密请求',content:encode(JSON.stringify({schema:1,id,at,project,mode:'bridge',packet}))});
      if(n===seq)await check(n);
    }catch(e){if(n===seq){if(!last&&request.action==='task')composeAfterFailure();fail(e)}}
  }
  function composeAfterFailure(){$('#taskComposer').hidden=false}
  el.oninput=()=>{$('#taskSummary').textContent=build()};
  el.onclick=async e=>{
    const button=e.target.closest('[data-desk]');if(!button||!s.enabled)return;
    const {desk,value}=button.dataset;
    if(desk==='lock'){clear();return}
    if(busy)return status('请求正在排队，请等待回执。');
    if(desk==='unlock'){
      const code=$('#deskCode').value.trim();$('#deskCode').value='';
      if(!/^xh1_[\w-]{43}$/.test(code))return status('请输入完整的虾滑配对码，不是 GitHub 令牌。');
      const key=await crypto.subtle.importKey('raw',bytes(code.slice(4).replace(/-/g,'+').replace(/_/g,'/')),'AES-GCM',false,['encrypt','decrypt']);
      if(el.isConnected&&!el.hidden){pair=key;compose();status('配对码仅在本页使用，首次请求时由电脑端核验。')}
    }else if(desk==='check'&&last)check(seq);
    else if(desk==='new'){selected=null;compose()}
    else if(desk==='send'){
      const prompt=build();if(!$('#taskPrompt').value.trim()||confidential.test(prompt))return status('请填写开发需求，不要包含凭据。');
      if(confirm('将任务发到电脑端待确认？此次提交本身不会运行代码。'))await call({action:'task',prompt,sessionId:selected||undefined});
    }else if(desk==='tasks'||desk==='sessions')await call({action:desk,offset:0});
    else if(desk==='view')await call({action:'transcript',sessionId:value,offset:0});
    else if(desk==='bind'){selected=value;compose()}
    else if(desk==='more'||desk==='first')await call({...el.lastRequest,offset:desk==='first'?0:offset+visibleCount});
  };
  return {show,hide,compose,reset,dispose:()=>{clearTimeout(timer);seq++;$('#deskCode').value=''}};
}
