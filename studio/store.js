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
export class Git {
  #key;
  constructor(repo,key){
    if(!/^[\w.-]+\/[\w.-]+$/.test(repo))throw Error('仓库格式为 用户名/仓库名');
    this.repo=repo;this.root='https://api.github.com/repos/'+path(repo);this.#key=key;
  }
  async api(url,body){
    let response;
    try { response=await fetch(this.root+url,{method:body?'PUT':'GET',headers:{Authorization:'Bearer '+this.#key,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},body:body&&JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(22000)}); }
    catch{throw Error('GitHub 网络请求中断。若刚才在保存，请刷新核对远端版本。')}
    if(!response.ok){
      const detail={401:'授权已过期或令牌无效，请重新连接。',403:'访问被拒绝，请检查 Contents 读写权限或 API 限额。',404:'未找到仓库、develop 分支或文件，请检查访问范围。',409:'远端已更新，未覆盖对方的修改。',422:'版本或写入条件已变更，请重新同步。'};
      throw Object.assign(Error(detail[response.status]||'GitHub 请求失败：'+response.status),{status:response.status});
    }
    return response.json();
  }
  async list(dir=''){
    const rows=await this.api('/contents'+(dir?'/'+path(dir):'')+'?ref=develop');
    if(!Array.isArray(rows))throw Error('目录读取失败');return rows.filter(x=>!x.name.startsWith('.'));
  }
  async projects(){
    const dirs=(await this.list()).filter(x=>x.type==='dir');
    if(!dirs.length)throw Error('develop 暂无项目目录。请先在仓库中建立项目。');
    const found=[], aliases=new Map();
    for(const dir of dirs){
      const p={id:dir.name,bank:{},docs:[]};found.push(p);
      if(dirs.length>20)continue;
      const children=await this.list(p.id);
      if(children.some(x=>x.type==='dir'&&x.name==='studio')){
        const data=await this.get(p.id,BANK,'develop',true);
        if(data.text){p.bank=JSON.parse(data.text);for(const [k,v] of Object.entries(p.bank.aliases||{}))aliases.set(k,v)}
      }
    }
    for(const p of found)p.name=p.bank.project||aliases.get(p.id)||p.id;
    return found.sort((a,b)=>Number(!!b.bank.questions)-Number(!!a.bank.questions));
  }
  async get(dir,file,ref='develop',optional=false){
    let data;
    try{data=await this.api('/contents/'+segment(dir)+'/'+path(file)+'?ref='+encodeURIComponent(ref))}
    catch(e){if(optional&&e.status===404)return {text:'',sha:null};throw e}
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
