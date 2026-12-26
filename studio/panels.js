// Project views are pure templates. All stored text is escaped before display.
import {renderMarkdown,diffLines} from './markdown.js';
import {BOARD,writable} from './store.js';
export function panels(ui){
 const {h,btn,icon,opt,heading,empty,date,tag}=ui;
 function docs(p,doc,editing,preview){
  const header=heading('策划文档','读取项目目录中的 Markdown。项目协作规范仅供查阅。',btn('newdoc',icon('plus')+' 新建文档'));
  if(!doc)return header+empty('还没有项目文档','新建一篇 Markdown 文档。');
  return header+`<div class="row split toolbar"><select id="docpick" aria-label="选择文档" ${editing?'disabled':''}>${p.docs.map(f=>opt(f,f,doc.file)).join('')}</select><div class="row">${editing?btn('cancelEdit','取消')+btn('preview',preview?'返回编辑':'检查差异')+btn('saveDoc','保存版本','primary'):btn('dochistory',icon('history')+' 历史')+(writable(doc.file)?btn('edit','编辑文档','primary'):'')}</div></div>`+
   (editing&&!preview?`<textarea id="editor" class="card" aria-label="文档编辑" spellcheck="false">${h(doc.draft)}</textarea>`:editing?`<section class="card pad"><h3>待保存的更改</h3>${diffLines(doc.text,doc.draft)}</section><article class="card markdown">${renderMarkdown(doc.draft)}</article>`:`<section class="docgrid"><article class="card markdown">${renderMarkdown(doc.text)}</article><nav id="toc" class="card pad"></nav></section>`);
 }
 function history(p,file,rows){return heading('版本历史','选择文件查看最近的版本。恢复会创建一次新提交，不会改写历史。')+`<select id="versions" aria-label="版本文件">${[BOARD,...p.docs].map(f=>opt(f,f===BOARD?'工作台 · 评审、灵感和任务':f,file)).join('')}</select>`+(rows.length?`<section class="card pad spaced">${rows.map((r,i)=>`<div class="row line split"><div><b>${h(r.title)}</b><br><small>${date(r.at)} · ${h(r.sha.slice(0,7))}</small></div>${btn('compare','对比当前','',i)}</div>`).join('')}</section>`:empty('暂无版本','保存一次更改后即可查看。'))}
 function notes(key,b){const isTask=key==='tasks',isParam=key==='params',rows=b[key],title=isTask?'任务清单':isParam?'数值笔记':'灵感收集';
 return heading(title,isTask?'用任务追踪待设计、待验证和已完成事项。':isParam?'记录参数、单位和设计依据，暂不执行公式或模拟。':'保存想法、参考链接与截图。图片会压缩并保存到项目。')+
 `<form class="card pad capture" id="capture"><label>${isTask?'新任务':isParam?'参数名称':'新灵感'}<input name="text" required maxlength="140" placeholder="${isTask?'下一步要完成什么？':isParam?'填写参数名称':'用一句话概括想法'}"></label>${isParam?'<label>数值与单位<input name="value" required maxlength="90" placeholder="填写数值和单位"></label>':''}${!isTask?'<label>说明<textarea rows="3" name="detail" maxlength="4500" placeholder="可选，补充背景、依据或参考链接"></textarea></label>':''}<div class="row split">${!isTask&&!isParam?'<input aria-label="添加参考图" type="file" name="image" accept="image/png,image/jpeg,image/webp">':'<span></span>'}<button class="primary">${icon('plus')} 添加</button></div></form>`+
 (rows.length?`<section class="card pad spaced">${rows.map((x,i)=>`<div class="row line item">${isTask?btn('check',x.done?icon('ok'):'',x.done?'sel check':'check',i,'aria-label="切换完成状态"'):''}<div class="grow"><b class="${x.done?'strike':''}">${h(x.text)}</b> ${x.value?tag(x.value):''}<p>${h(x.detail)}</p>${x.image?`<img alt="参考图" data-image="${i}" class="reference">`:''}<small>${date(x.at)}</small></div>${btn('changeItem','编辑','link',i)}${btn('del',icon('close'),'plain',i,'aria-label="移除条目"')}</div>`).join('')}</section>`:empty('暂无记录','添加后会保存在当前项目中。'))}
 function flow(steps){return heading('系统架构','把核心玩法拆成有序的阶段，记录每一步的职责。',btn('changeFlow','编辑阶段','primary'))+(steps.length?`<div class="card pad flow">${steps.map((text,i)=>`<div class="step"><em>${String(i+1).padStart(2,'0')}</em><b>${h(text)}</b></div>`).join(icon('right'))}</div>`:empty('还没有流程','选择「编辑阶段」，每行输入一个阶段。'))}
 return {docs,history,notes,flow};
}
export async function jpeg(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('请选择小于 12 MB 的 JPG、PNG 或 WebP 图片。');
 const src=await createImageBitmap(file),s=Math.min(1,1280/Math.max(src.width,src.height));const canvas=document.createElement('canvas');canvas.width=Math.ceil(src.width*s);canvas.height=Math.ceil(src.height*s);const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(src,0,0,canvas.width,canvas.height);src.close();const data=canvas.toDataURL('image/jpeg',.78);if(data.length>1200000)throw Error('图片过大，请降低尺寸后再试。');return data;
}
