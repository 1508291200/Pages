// GitHub Contents uses the file's blob SHA as an optimistic write precondition.
export const BOARD='studio/board.json', BANK='studio/questions.json';
export const initial=()=>({schema:1,answers:{},tasks:[],ideas:[],params:[],extra:[],flow:[]});
export const json=x=>JSON.stringify(x,null,2)+'\n';
const bytes=text=>new TextEncoder().encode(text);
export function encode(text){
  const b=bytes(text); if(b.length>950000)throw Error('文件超过工作台容量，请拆分文档或导出存档。');
  let out=''; for(let i=0;i<b.length;i+=16384)out+=String.fromCharCode(...b.subarray(i,i+16384));return btoa(out);
}
function decode(s){return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(s),ch=>ch.charCodeAt(0)))}
function segment(s){if(!s||/[\\/\x00-\x1f]/.test(s)||/^\.+$/.test(s))throw Error('目录或文件名不合法'); return encodeURIComponent(s)}
const path=s=>s.split('/').map(segment).join('/');
export function writable(file){return file===BOARD || (/^[^./\\][^/\\]*\.md$/i.test(file)&&!/^agents\.md$/i.test(file)) || /^studio\/images\/[a-f0-9-]+\.jpg$/.test(file)}
export function parseBank(text){
  let bank;
  try { bank=text?JSON.parse(text):{}; }
  catch { throw Error('题库 JSON 无法解析，请检查 '+BANK+'。'); }
  if(!bank||typeof bank!=='object'||Array.isArray(bank)||
     (bank.project!=null&&typeof bank.project!=='string')||
     !['questions','confirmed','flow','followups'].every(k=>bank[k]==null||Array.isArray(bank[k]))||
     ![...(bank.questions||[]),...(bank.followups||[])].every(q=>Array.isArray(q?.options)&&q.options.every(Array.isArray))||
     ![...(bank.questions||[]),...(bank.confirmed||[])].every(q=>q?.id!=null))throw Error('题库结构不兼容，请检查 '+BANK+'。');
  return bank;
}
export function credentials(repo,key){
  repo=repo.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'');
  key=key.trim().replace(/^(?:Bearer|token)\s+/i,'');
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw Error('仓库格式为 用户名/仓库名，也可填写 GitHub 仓库首页地址。');
  if(!key)throw Error('请先输入精细授权令牌。');
  if(!/^[\x21-\x7e]{1,2048}$/.test(key))throw Error('令牌包含空格、换行或不支持的字符，请重新复制完整令牌。');
  return {repo,key};
}
function apiError(response,detail,writing){
  const status=response.status;
  const header=name=>response.headers.get(name);
  const limited=status===429||status===403&&(header('x-ratelimit-remaining')==='0'||header('retry-after')||/rate limit|abuse detection/i.test(detail));
  const branchMissing=status===404&&/no commit found for the ref develop|branch not found/i.test(detail);
  let message;
  if(limited){
    const seconds=Number(header('retry-after')),reset=Number(header('x-ratelimit-reset'));
    const when=seconds>0?`${seconds} 秒后`:reset*1000>Date.now()?new Date(reset*1000).toLocaleTimeString('zh-CN')+' 后':'稍后';
    message=`GitHub API 请求达到限额，请${when}重试，无需更换令牌。`;
  }else if(status===401)message='令牌无效、已过期或被撤销。请确认使用的是完整的 GitHub 令牌，而非登录密码。';
  else if(status===403)message=(writing?'写入':'读取')+'被拒绝。请检查令牌的仓库范围、Contents '+(writing?'读写权限和 develop 分支保护。':'读取权限及组织审批状态。');
  else if(branchMissing)message='仓库中找不到 develop 分支，请确认分支名称。';
  else if(status===404)message='找不到文件或目录，请确认仓库访问范围及 develop 分支。';
  else if(status===409)message=writing?'远端已更新，未覆盖对方的修改。':'仓库可能为空，请先在 develop 分支提交项目文件。';
  else if(status===422)message=writing?'版本或写入条件已变更，请重新同步。':'GitHub 无法读取指定版本，请检查分支或文件路径。';
  else if(status>=500)message='GitHub 服务暂时不可用，请稍后重试。';
  else message='GitHub 请求失败，请检查网络和仓库设置。';
  return Object.assign(Error(`HTTP ${status} · ${message}`),{status,limited,branchMissing});
}
export class Git {
  #key;
  constructor(repo,key){
    const auth=credentials(repo,key);
    this.repo=auth.repo;this.root='https://api.github.com/repos/'+path(auth.repo);this.#key=auth.key;
  }
  async api(url,body){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),22000);
    let response,data;
    try {
      response=await fetch(this.root+url,{
        method:body?'PUT':'GET',
        headers:{Authorization:'Bearer '+this.#key,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},
        body:body&&JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal
      });
      data=await response.json();
    }catch(e){
      if(response&&!response.ok)throw apiError(response,'',!!body);
      const reason=controller.signal.aborted?'连接超时':e instanceof SyntaxError?'返回的不是有效 JSON':'网络请求中断';
      throw Error(`GitHub ${reason}。请检查网络能否访问 api.github.com，确认仓库未迁移后重试。`+(body?'写入结果未知，请先核对远端版本。':''));
    }finally{clearTimeout(timer)}
    if(!response.ok)throw apiError(response,data?.message||'',!!body);
    return data;
  }
  async list(dir=''){
    let rows;
    try{rows=await this.api('/contents'+(dir?'/'+path(dir):'')+'?ref=develop')}
    catch(e){
      if(dir||e.status!==404||e.branchMissing)throw e;
      // A private repository outside the token's scope is also reported as 404.
      try{await this.api('')}
      catch(repoError){
        if(repoError.status!==404)throw repoError;
        throw Error('HTTP 404 · 仓库不存在或令牌不可见。请检查所有者/仓库名，以及令牌的 Resource owner 和 Only select repositories。');
      }
      try{await this.api('/branches/develop')}
      catch(branchError){
        if(branchError.status!==404)throw branchError;
        throw Error('HTTP 404 · 仓库可见，但未找到 develop 分支。请确认分支存在且令牌有 Contents 读取权限。');
      }
      throw Error('HTTP 404 · 仓库和 develop 分支可见，但无法读取根目录。请检查 Contents 权限。');
    }
    if(!Array.isArray(rows))throw Error('目录读取失败');return rows.filter(x=>!x.name.startsWith('.'));
  }
  async projects(){
    const dirs=(await this.list()).filter(x=>x.type==='dir');
    if(!dirs.length)throw Error('develop 暂无项目目录。请先在仓库中建立项目。');
    const found=dirs.map(dir=>({id:dir.name,bank:{},docs:[]})),aliases=new Map();
    // Avoid requesting every unchanged directory twice on the initial connection.
    const scan=async p=>{
      try{
        const entries=await this.list(p.id);
        if(entries.some(x=>x.type==='dir'&&x.name==='studio')){
          const data=await this.get(p.id,BANK,'develop',true);
          p.bank=parseBank(data.text);
        }
        p.discovery={entries,bank:p.bank};
      }catch(e){
        if(e.status===401||e.limited)throw e;
        p.issue=e.message;
      }
    };
    if(found.length<=20)for(let i=0;i<found.length;i+=3)await Promise.all(found.slice(i,i+3).map(scan));
    for(const p of found)for(const [k,v] of Object.entries(p.bank.aliases||{}))if(typeof v==='string')aliases.set(k,v);
    for(const p of found)p.name=p.bank.project||aliases.get(p.id)||p.id;
    return found.sort((a,b)=>Number(!!a.issue)-Number(!!b.issue)||Number(!!b.bank.questions)-Number(!!a.bank.questions));
  }
  async load(project,discovery){
    const entries=discovery?.entries||await this.list(project.id);
    if(!entries.some(x=>x.type==='dir'&&x.name==='studio'))return [entries,{text:'',sha:null},{}];
    const [stored,bank]=await Promise.all([
      this.get(project.id,BOARD,'develop',true),
      discovery?discovery.bank:this.get(project.id,BANK,'develop',true).then(data=>parseBank(data.text))
    ]);
    return [entries,stored,bank];
  }
  async get(dir,file,ref='develop',optional=false){
    let data;
    try{data=await this.api('/contents/'+segment(dir)+'/'+path(file)+'?ref='+encodeURIComponent(ref))}
    catch(e){if(optional&&e.status===404&&!e.branchMissing)return {text:'',sha:null};throw e}
    if(data.type!=='file'||data.encoding!=='base64'||data.size>1000000)throw Error('仅支持小于 1 MB 的普通文件。');
    return {text:file.endsWith('.jpg')?'data:image/jpeg;base64,'+data.content.replace(/\s/g,''):decode(data.content),sha:data.sha};
  }
  async put(dir,file,text,sha,message){
    if(!writable(file))throw Error('该文件不允许通过工作台修改。');
    const content=file.endsWith('.jpg')?text.split(',')[1]:encode(text);
    const result=await this.api('/contents/'+segment(dir)+'/'+path(file),{branch:'develop',message:'策划工作台：'+message,content,...(sha?{sha}:{})});
    return result.content.sha;
  }
  async history(dir,file){const rows=await this.api('/commits?sha=develop&per_page=20&path='+encodeURIComponent(dir+'/'+file));return rows.map(x=>({sha:x.sha,at:x.commit.author.date,title:x.commit.message.split('\n')[0]}))}
}
const demoBank={title:'探索机制',confirmed:[],flow:['选择目的地','装配船帆','开始探索','返回港湾'],questions:[
  {id:'01',category:'探索',title:'探索新岛屿时，玩家先看到什么？',context:'远处的岛屿被薄雾遮蔽。玩家要在出航前决定带上哪种装备。',options:[['只展示轮廓','保留探索的惊喜，可能带错装备。'],['显示一条环境线索','给出气候或地形提示，让选择有依据。'],['公开全部资源','方便精准规划，未知感较弱。']],recommend:'B',reason:'一条有用的提示，既让选择有意义，也为登岛保留意外。'},
  {id:'02',category:'探索',title:'旅程结束后，哪些发现可带回港湾？',context:'玩家已收集到一张海图和一篮果实。',options:[['保留全部','更鼓励探索。'],['只保留海图','强化每次出海的独立体验。']],recommend:'A',reason:'减少重复劳动，把注意力放在下一次航线上。'}]};
export class Demo{
  demo=true;repo='本机示例';
  constructor(){this.data=JSON.parse(localStorage.getItem('stack-demo-v1')||'{}')}
  async projects(){return [{id:'Harbor',name:'云屿航线',bank:demoBank},{id:'Grove',name:'林间信使',bank:{}}]}
  async list(dir){return [...new Set(['设计笔记.md',...Object.keys(this.data[dir]||{}).filter(x=>x.endsWith('.md'))])].map(name=>({name,type:'file'}))}
  async get(dir,file,ref='develop'){
    const entry=(this.data[dir]?.[file]||[]).find(x=>ref==='develop'||x.sha===ref);
    return entry||{sha:null,text:file===BANK?json(dir==='Harbor'?demoBank:{}):file==='设计笔记.md'?'# 设计笔记\n\n这是本机示例。尝试修改方案并查看历史版本。\n\n## 体验目标\n\n- 短流程\n- 让每个选择都有清晰反馈。\n':''};
  }
  async put(dir,file,text,sha,title){
    const db=JSON.parse(localStorage.getItem('stack-demo-v1')||'{}');const files=db[dir]??={};const lines=files[file]??=[];
    if((lines[0]?.sha||null)!==sha)throw Object.assign(Error('示例已在其他窗口更改。'),{status:409});
    lines.unshift({text,sha:crypto.randomUUID(),title,at:new Date().toISOString()});lines.splice(15);localStorage.setItem('stack-demo-v1',JSON.stringify(db));this.data=db;return lines[0].sha;
  }
  async history(dir,file){return this.data[dir]?.[file]||[]}
}
