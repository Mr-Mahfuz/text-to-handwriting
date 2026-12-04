import {faces,hash,measure,writeInk} from './ink.js';
import {examples,figureFromDescription} from './figures.js';
import {getImages,initialNotebook,inkSettings,inks,layoutNotebook,loadNotebook,paintPage,paperKinds,paperPhotoSource,readImage,saveNotebook} from './notebook.js';
import {exportNote,printNote} from './export.js';

const icons = {
  logo:'M4 20l2-6L16 4c1.5-1.5 5.5 2.5 4 4L10 18l-6 2zm10-14 4 4M4 22h16',
  file:'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',
  edit:'m4 20 1-5L15 5l4 4L9 19l-5 1zm9-13 4 4m-2-6 2-2 4 4-2 2',
  book:'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14',
  sliders:'M4 5h5m4 0h7M4 12h10m4 0h2M4 19h2m4 0h10M9 3v4m5 3v4m-8 3v4',
  download:'M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4',
  printer:'M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7zM16.5 11h.1',
  upload:'M12 16V4m-4 4 4-4 4 4M4 17v4h16v-4',
  chevron:'m6 9 6 6 6-6',
  left:'m15 6-6 6 6 6',
  right:'m9 6 6 6-6 6',
  plus:'M12 5v14M5 12h14',
  image:'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 8h.1',
  list:'M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1',
  math:'M19 4H5l7 8-7 8h14',
  table:'M3 5h18v14H3zM3 10h18M3 15h18M10 5v14',
  layers:'m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  close:'m6 6 12 12M18 6 6 18',
  trash:'M4 7h16M6 7l1 14h10l1-14M9 7V4h6v3m-5 3v7m4-7v7',
  spark:'M12 2c0 6 3 10 9 10-6 0-9 4-9 10 0-6-3-10-9-10 6 0 9-4 9-10zm7 1v4m-2-2h4',
  scan:'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M4 12h16',
};
const $ = id => document.getElementById(id);
const element = (name,className,content)=>{
  const node=document.createElement(name);
  if(className) node.className=className;
  if(content!==undefined) node.textContent=content;
  return node;
};
function putIcon(node,name) {
  node.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(node=>putIcon(node,node.dataset.icon));

const textEditor=$('note-text');
const noteTitle=$('note-title');
const paper=$('paper');
const dialog=$('figure-dialog');
const settingsFields=['face','variation','size','margin'];
const figuresByType={flow:'Flowchart',graph:'Graph',sketch:'Labeled shape',image:'Image figure',drawing:'Drawing'};
let note=initialNotebook();
let pages=[];
let page=0;
let renderTimer,saveTimer,toastTimer;
let renderVersion=0,saveVersion=0;
let imagesCache={key:'',background:null,promise:Promise.resolve(new Map())};
let caret=[0,0];
let activeTab='write';

function status(state,message) {
  $('save-state').dataset.state=state;
  $('save-state').lastElementChild.textContent=message;
}
function toast(message) {
  const node=$('toast');
  node.textContent=message;
  node.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{node.hidden=true;},3400);
}
function usedFigures() {
  const ids=[...note.text.matchAll(/^\s*\[\[figure:([\w-]+)\]\]\s*$/gm)].map(match=>match[1]);
  return [...new Set(ids)].filter(id=>Object.hasOwn(note.figures,id));
}
function refreshMeta() {
  const count=note.text.replace(/\[\[figure:[\w-]+\]\]/g,'').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length??0;
  $('word-count').textContent=`${count} ${count===1?'word':'words'}`;
  const ids=usedFigures();
  $('figure-count').textContent=String(ids.length);
  const list=$('figure-list');
  if(list.dataset.fingerprint===JSON.stringify(ids.map(id=>[id,note.figures[id].caption,note.figures[id].type]))) return;
  list.dataset.fingerprint=JSON.stringify(ids.map(id=>[id,note.figures[id].caption,note.figures[id].type]));
  list.replaceChildren(...ids.map((id,index)=>{
    const item=note.figures[id];
    const row=element('div','figure-row');
    const name=item.caption || `${figuresByType[item.type]} ${index+1}`;
    row.append(element('span','',name));
    const actions=element('span','figure-row-actions');
    actions.append(iconButton('edit',`Edit ${name}`,()=>openFigure(id)));
    actions.append(iconButton('trash',`Remove ${name}`,()=>{
      const marker=`[[figure:${id}]]`;
      note.text=note.text.split('\n').filter(line=>line.trim()!==marker).join('\n');
      // Keep the original in the draft so native text undo can restore its marker.
      textEditor.value=note.text;
      caret=[note.text.length,note.text.length];
      changed();
    }));
    row.append(actions);
    return row;
  }));
}
function iconButton(icon,label,action) {
  const button=element('button','icon-button');
  button.type='button';
  button.setAttribute('aria-label',label);
  button.title=label;
  putIcon(button,icon);
  button.addEventListener('click',action);
  return button;
}
function choices() {
  $('face').replaceChildren(...faces.map(face=>new Option(face.name,face.id)));
  $('inks').replaceChildren(...inks.map(ink=>{
    const button=element('button','ink-choice');
    button.type='button';
    button.style.setProperty('--swatch',ink.color);
    button.dataset.ink=ink.color;
    button.title=ink.name;
    button.setAttribute('aria-label',ink.name);
    button.addEventListener('click',()=>setSetting('ink',ink.color));
    return button;
  }));
  $('papers').replaceChildren(...paperKinds.map(kind=>{
    const button=element('button','paper-choice');
    button.type='button';
    button.dataset.paper=kind;
    const preview=element('span','paper-pattern');
    preview.dataset.kind=kind;
    if(kind==='Photo') putIcon(preview,'image');
    button.append(preview,element('span','',kind));
    button.addEventListener('click',()=>{
      if(kind==='Photo' && !note.settings.paperPhoto) $('paper-photo-input').click();
      else setSetting('paper',kind);
    });
    return button;
  }));
}
function syncSettings() {
  for(const name of settingsFields) $(name).value=String(name==='variation'?Math.round(note.settings.variation*100):note.settings[name]);
  $('variation-value').textContent=`${Math.round(note.settings.variation*100)}%`;
  $('size-value').textContent=`${note.settings.size} pt`;
  $('margin-value').textContent=`${Math.round(note.settings.margin*25.4/72)} mm`;
  const photo=note.settings.paperPhoto;
  const usingPhoto=note.settings.paper==='Photo';
  $('paper-status').textContent=usingPhoto?'Paper photo':`${note.settings.paper} paper`;
  $('paper-photo-options').hidden=!photo;
  $('paper-photo-fit-field').hidden=!usingPhoto;
  $('paper-photo-fit').value=note.settings.paperPhotoFit;
  const photoChoice=$('papers').querySelector('[data-paper="Photo"]');
  photoChoice.setAttribute('aria-label',photo?'Photo paper':'Upload paper photo');
  const thumbnail=$('paper-photo-thumbnail');
  if(photo) {
    const name=$('paper-photo-name');
    name.textContent=photo.name;
    name.title=photo.name;
    if(thumbnail.getAttribute('src')!==photo.source) thumbnail.src=photo.source;
  } else thumbnail.removeAttribute('src');
  document.querySelectorAll('[data-ink]').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.ink===note.settings.ink)));
  document.querySelectorAll('[data-paper]').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.paper===note.settings.paper)));
  const canvas=$('style-sample');
  canvas.width=464;
  canvas.height=94;
  const ctx=canvas.getContext('2d');
  ctx.scale(2,2);
  const value='The quick brown fox';
  const s=inkSettings(note.settings);
  const size=16;
  writeInk(ctx,value,(232-measure(ctx,value,s.style,size))/2,29,{...s,size,seed:hash(value)});
}
function setSetting(name,value) {
  note.settings[name]=value;
  syncSettings();
  changed();
}
async function drawPreview() {
  const version=++renderVersion;
  const current={...note,settings:{...note.settings},figures:{...note.figures}};
  const visible=Object.fromEntries(usedFigures().map(id=>[id,current.figures[id]]));
  const key=Object.values(visible).map(item=>item.source??'').join('|');
  const background=paperPhotoSource(current.settings);
  if(key!==imagesCache.key || background!==imagesCache.background) {
    imagesCache={key,background,promise:getImages(visible,background)};
  }
  const images=await imagesCache.promise;
  if(version!==renderVersion) return;
  pages=layoutNotebook(current);
  page=Math.min(page,pages.length-1);
  paintPage(paper,current,pages,page,images);
  $('page-count').textContent=`${page+1} / ${pages.length}`;
  paper.setAttribute('aria-label',`Rendered notebook page ${page+1} of ${pages.length}`);
  $('prev-page').disabled=page<=0;
  $('next-page').disabled=page>=pages.length-1;
}
function changed() {
  refreshMeta();
  clearTimeout(renderTimer);
  renderTimer=setTimeout(()=>void drawPreview(),65);
  status('pending','Saving draft');
  clearTimeout(saveTimer);
  const version=++saveVersion;
  saveTimer=setTimeout(async()=>{
    try {
      await saveNotebook(note);
      if(version===saveVersion) status('saved','Draft saved');
    } catch {
      if(version===saveVersion) status('error','Draft could not be saved');
    }
  },180);
}
function syncNote() {
  noteTitle.value=note.title;
  textEditor.value=note.text;
  caret=[note.text.length,note.text.length];
  textEditor.setSelectionRange(...caret);
  syncSettings();
  refreshMeta();
  void drawPreview();
}
function switchTab(target) {
  activeTab=target;
  for(const tab of ['write','import']) {
    $(`${tab}-tab`).setAttribute('aria-selected',String(tab===target));
    $(`${tab}-tab`).tabIndex=tab===target?0:-1;
    $(`${tab}-pane`).hidden=tab!==target;
  }
}
function rememberCaret() {
  caret=[textEditor.selectionStart,textEditor.selectionEnd];
}
function updateText() {
  note.text=textEditor.value;
  rememberCaret();
  changed();
}
function insertText(source,{line=false,select=false}={}) {
  switchTab('write');
  const [start,end]=caret;
  const before=note.text.slice(0,start);
  const after=note.text.slice(end);
  const leading=line && before && !before.endsWith('\n')?'\n':'';
  const trailing=line && after && !after.startsWith('\n')?'\n':'';
  textEditor.focus();
  textEditor.setRangeText(leading+source+trailing,start,end,'end');
  if(select) textEditor.setSelectionRange(start+leading.length,start+leading.length+source.length);
  updateText();
}
function format(tool) {
  rememberCaret();
  const [start,end]=caret;
  const selected=note.text.slice(start,end);
  const lineStart=note.text.lastIndexOf('\n',start-1)+1;
  const prefixes={heading:'# ',subheading:'## ',bullet:'- '};
  if(prefixes[tool]) {
    const prefix=prefixes[tool];
    textEditor.focus();
    textEditor.setRangeText(prefix,lineStart,lineStart,'preserve');
    textEditor.setSelectionRange(start+prefix.length,end+prefix.length);
    updateText();
  } else if(tool==='equation') {
    insertText(`$$ ${selected||'E = mc^2'} $$`,{line:true,select:!selected});
  } else {
    insertText('| Term | Meaning |\n| --- | --- |\n| Example | Description |',{line:true,select:true});
  }
}
for(const name of settingsFields) {
  $(name).addEventListener('input',event=>{
    const value=event.target.value;
    setSetting(name,name==='face'?value:name==='variation'?Number(value)/100:Number(value));
  });
}
for(const event of ['select','click','keyup','blur']) textEditor.addEventListener(event,rememberCaret);
textEditor.addEventListener('input',updateText);
noteTitle.addEventListener('input',()=>{note.title=noteTitle.value;changed();});
$('write-tab').addEventListener('click',()=>switchTab('write'));
$('import-tab').addEventListener('click',()=>switchTab('import'));
for(const tab of [$('write-tab'),$('import-tab')]) tab.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const next=event.key==='Home'?'write':event.key==='End'?'import':activeTab==='write'?'import':'write';
  switchTab(next);
  $(`${next}-tab`).focus();
});
document.querySelectorAll('[data-tool]').forEach(button=>button.addEventListener('click',()=>format(button.dataset.tool)));
$('prev-page').addEventListener('click',()=>{if(page>0){page--;void drawPreview();}});
$('next-page').addEventListener('click',()=>{if(page<pages.length-1){page++;void drawPreview();}});
$('mobile-preview').addEventListener('click',()=>$('preview-heading').scrollIntoView({behavior:'smooth',block:'start'}));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.close).close()));
$('new-note').addEventListener('click',()=>$('new-dialog').showModal());
$('confirm-new').addEventListener('click',()=>{
  $('new-dialog').close();
  const settings=note.settings;
  note={title:'',text:'',figures:{},settings:{...settings}};
  page=0;
  switchTab('write');
  syncNote();
  changed();
  noteTitle.focus();
});

let figureMode='describe',editId=null,uploadedFigure=null,drawingDirty=false;
const drawPad=$('draw-pad');
const pad=drawPad.getContext('2d');
function figureError(message='') {
  const box=$('figure-error');
  box.hidden=!message;
  box.textContent=message;
}
function chooseFigureMode(mode) {
  figureMode=mode;
  for(const button of document.querySelectorAll('[data-figure-mode]')) button.setAttribute('aria-pressed',String(button.dataset.figureMode===mode));
  for(const name of ['describe','upload','draw']) $(`${name}-figure`).hidden=name!==mode;
  figureError();
}
function figureTypeChanged() {
  const type=$('figure-type').value;
  $('figure-description').placeholder=examples[type];
}
function describeExisting(figure) {
  if(figure.type==='graph') return `${figure.chart} graph. Values: ${figure.pairs.map(pair=>`${pair.label}=${pair.value}`).join(', ')}.`;
  if(figure.type==='sketch') return `Draw a ${figure.shape}${figure.labels.length?' labeled '+figure.labels.map(label=>`"${label}"`).join(', '):''}.`;
  return `Draw boxes labeled ${figure.labels.map(label=>`"${label}"`).join(', ')} in a ${figure.direction} flowchart.`;
}
function structureControl(label,control) {
  const wrapper=element('label','field-label',label);
  control.className='control';
  wrapper.append(control);
  return wrapper;
}
function showEditableStructure(figure) {
  const fields=$('figure-fields');
  fields.replaceChildren();
  $('figure-structure').hidden=true;
  $('figure-structure').open=false;
  if(!figure || !['flow','sketch','graph'].includes(figure.type)) return;
  $('figure-structure').hidden=false;
  const shape=element('select');
  shape.id='structured-variant';
  const values=figure.type==='flow'?['horizontal','vertical']:figure.type==='sketch'?['triangle','rectangle','circle']:['line','bar'];
  shape.replaceChildren(...values.map(value=>new Option(value[0].toUpperCase()+value.slice(1),value)));
  shape.value=figure.direction??figure.shape??figure.chart;
  const labels=element('textarea');
  labels.rows=3;
  labels.id='structured-labels';
  labels.value=figure.type==='graph'?figure.pairs.map(pair=>`${pair.label}=${pair.value}`).join('\n'):figure.labels.join('\n');
  fields.append(structureControl(figure.type==='flow'?'Direction':figure.type==='sketch'?'Shape':'Chart type',shape));
  fields.append(structureControl(figure.type==='graph'?'One Label=Value per line':'One label per line',labels));
  for(const node of [shape,labels]) node.addEventListener('input',()=>{
    const lines=labels.value.split('\n').map(value=>value.trim()).filter(Boolean);
    const encoded=lines.map(value=>`"${value.replaceAll('"',"'")}"`).join(', ');
    if(figure.type==='graph') $('figure-description').value=`${shape.value} graph. Values: ${lines.join(', ')}.`;
    else if(figure.type==='sketch') $('figure-description').value=`Draw a ${shape.value}${encoded?' labeled '+encoded:''}.`;
    else $('figure-description').value=`Draw boxes labeled ${encoded} in a ${shape.value} flowchart.`;
  });
}
function setFigurePreview(figure) {
  uploadedFigure=figure;
  const preview=$('figure-image-preview');
  preview.hidden=!figure;
  if(figure) preview.src=figure.source;
  else preview.removeAttribute('src');
}
function clearDrawing() {
  pad.clearRect(0,0,drawPad.width,drawPad.height);
  drawingDirty=false;
}
function openFigure(id=null) {
  editId=id;
  const figure=id?note.figures[id]:null;
  const mode=figure?.type==='image'?'upload':figure?.type==='drawing'?'draw':'describe';
  $('figure-title').textContent=id?'Edit figure':'Add a figure';
  $('save-figure').textContent=id?'Save changes':'Insert figure';
  $('figure-type').value=mode==='describe'&&figure?figure.type:'flow';
  $('figure-description').value=mode==='describe'&&figure?describeExisting(figure):'';
  $('figure-caption').value=figure?.caption??'';
  $('figure-image-input').value='';
  setFigurePreview(mode==='upload'?figure:null);
  clearDrawing();
  if(mode==='draw') void readImage(figure.source).then(image=>{
    if(editId===id && dialog.open && !drawingDirty) {
      pad.drawImage(image,0,0,drawPad.width,drawPad.height);
      drawingDirty=true;
    }
  }).catch(()=>{});
  showEditableStructure(mode==='describe'?figure:null);
  chooseFigureMode(mode);
  figureTypeChanged();
  dialog.showModal();
}
function addFigure(figure) {
  const id=crypto.randomUUID?.() ?? `figure-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  note.figures[id]=figure;
  insertText(`[[figure:${id}]]`,{line:true});
}
$('add-figure').addEventListener('click',()=>openFigure());
document.querySelectorAll('[data-figure-mode]').forEach(button=>button.addEventListener('click',()=>chooseFigureMode(button.dataset.figureMode)));
$('figure-type').addEventListener('change',()=>{
  $('figure-description').value='';
  showEditableStructure(null);
  figureTypeChanged();
});
$('figure-example').addEventListener('click',()=>{
  const type=$('figure-type').value;
  $('figure-description').value=examples[type];
  showEditableStructure(figureFromDescription(type,examples[type]));
});
$('figure-description').addEventListener('blur',()=>{
  if($('figure-structure').open)return;
  try {showEditableStructure(figureFromDescription($('figure-type').value,$('figure-description').value));}
  catch {showEditableStructure(null);}
});
$('clear-pad').addEventListener('click',clearDrawing);
function relativePoint(canvas,event) {
  const bounds=canvas.getBoundingClientRect();
  return [Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width)),
    Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height))];
}
function canvasPoint(canvas,event) {
  const [x,y]=relativePoint(canvas,event);
  return [x*canvas.width,y*canvas.height];
}
let drawPointer=null,lastPoint;
function drawStroke(point) {
  pad.lineWidth=3.8;
  pad.lineCap='round';
  pad.strokeStyle=note.settings.ink;
  pad.beginPath();
  pad.moveTo(...lastPoint);
  pad.lineTo(...point);
  pad.stroke();
  lastPoint=point;
  drawingDirty=true;
}
drawPad.addEventListener('pointerdown',event=>{
  if(drawPointer!==null || event.button!==0) return;
  drawPointer=event.pointerId;
  drawPad.setPointerCapture(event.pointerId);
  lastPoint=canvasPoint(drawPad,event);
  drawStroke([lastPoint[0]+.2,lastPoint[1]]);
});
drawPad.addEventListener('pointermove',event=>{
  if(drawPointer===event.pointerId) drawStroke(canvasPoint(drawPad,event));
});
for(const name of ['pointerup','pointercancel','lostpointercapture']) drawPad.addEventListener(name,event=>{
  if(drawPointer===event.pointerId) drawPointer=null;
});
const supportedImages=['image/jpeg','image/png','image/webp'];
async function openPhoto(file) {
  if(!supportedImages.includes(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.');
  const url=URL.createObjectURL(file);
  try {return {name:file.name,url,image:await readImage(url)};}
  catch(error){URL.revokeObjectURL(url);throw error;}
}

let paperPhotoRequest=0;
$('paper-photo-input').addEventListener('change',async event=>{
  const file=event.currentTarget.files[0];
  event.currentTarget.value='';
  if(!file) return;
  const request=++paperPhotoRequest;
  let photo;
  try {
    photo=await openPhoto(file);
    if(request!==paperPhotoRequest) return;
    const image=photo.image;
    const scale=Math.min(1,3600/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    const source=canvas.toDataURL('image/webp',.93);
    if(source==='data:,') throw new Error('The paper photo could not be prepared.');
    note.settings.paperPhoto={name:photo.name,source};
    setSetting('paper','Photo');
  } catch(error) {
    if(request===paperPhotoRequest) toast(error.message||'The paper photo could not be opened.');
  } finally {
    if(photo) URL.revokeObjectURL(photo.url);
  }
});
$('paper-photo-fit').addEventListener('change',event=>setSetting('paperPhotoFit',event.target.value));
$('replace-paper-photo').addEventListener('click',()=>$('paper-photo-input').click());
$('remove-paper-photo').addEventListener('click',()=>{
  paperPhotoRequest++;
  note.settings.paperPhoto=null;
  setSetting('paper',note.settings.paper==='Photo'?'Blank':note.settings.paper);
  $('papers').querySelector('[data-paper="Photo"]').focus();
});

function imageFigure(image,x,y,w,h) {
  const scale=Math.min(1,1750/Math.max(w,h));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  canvas.getContext('2d').drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height);
  return {type:'image',width:canvas.width,height:canvas.height,source:canvas.toDataURL('image/webp',.88),caption:''};
}
async function loadFigureFile(file) {
  if(!file)return;
  const currentEdit=editId;
  try {
    const photo=await openPhoto(file);
    if(dialog.open && editId===currentEdit) setFigurePreview(imageFigure(photo.image,0,0,photo.image.naturalWidth,photo.image.naturalHeight));
    URL.revokeObjectURL(photo.url);
    figureError();
  } catch(error){figureError(error.message);}
}
$('figure-image-input').addEventListener('change',event=>void loadFigureFile(event.target.files[0]));
$('save-figure').addEventListener('click',()=>{
  try{
    let figure;
    if(figureMode==='describe') figure=figureFromDescription($('figure-type').value,$('figure-description').value);
    else if(figureMode==='upload') {
      if(!uploadedFigure) throw new Error('Choose an image first.');
      figure={...uploadedFigure};
    } else {
      if(!drawingDirty) throw new Error('Draw something on the pad first.');
      figure={type:'drawing',width:drawPad.width,height:drawPad.height,source:drawPad.toDataURL('image/png')};
    }
    figure.caption=$('figure-caption').value.trim()|| (figure.type==='graph'?figure.caption??'':'');
    dialog.close();
    if(editId) {
      note.figures[editId]=figure;
      changed();
    } else addFigure(figure);
  }catch(error){figureError(error.message);}
});

let photos=[];
let ocrWorking=false;
function photoList() {
  $('recognize').disabled=ocrWorking||!photos.length;
  $('photos').replaceChildren(...photos.map(photo=>{
    const row=element('div','photo-row');
    const image=element('img');
    image.src=photo.url;
    image.alt='';
    const name=element('span','photo-name',photo.name);
    name.title=photo.name;
    const crop=element('button','text-button','Crop');
    crop.type='button';
    crop.setAttribute('aria-label',`Crop a figure from ${photo.name}`);
    crop.addEventListener('click',()=>openCrop(photo));
    row.append(image,name,crop,iconButton('close',`Remove ${photo.name}`,()=>{
      photos=photos.filter(item=>item!==photo);
      URL.revokeObjectURL(photo.url);
      photoList();
    }));
    return row;
  }));
}
function enableDropzone(node,input,onFiles) {
  node.tabIndex=0;
  node.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){
      event.preventDefault();
      input.click();
    }
  });
  node.addEventListener('dragover',event=>{event.preventDefault();node.classList.add('dragging');});
  node.addEventListener('dragleave',()=>node.classList.remove('dragging'));
  node.addEventListener('drop',event=>{
    event.preventDefault();
    node.classList.remove('dragging');
    onFiles(event.dataTransfer.files);
  });
}
async function addPhotos(files) {
  for(const file of files){
    try {photos.push(await openPhoto(file));}
    catch(error){toast(error.message);}
  }
  photoList();
}
$('photo-input').addEventListener('change',event=>{
  void addPhotos([...event.target.files]);
  event.target.value='';
});
enableDropzone($('dropzone'),$('photo-input'),files=>void addPhotos(files));
enableDropzone($('figure-image-drop'),$('figure-image-input'),files=>void loadFigureFile(files[0]));

const cropPad=$('crop-pad');
const cropCtx=cropPad.getContext('2d');
let cropPhoto=null,cropBox=null,cropAnchor=null,cropPointer=null;
function drawCrop() {
  const {left,top,right,bottom}=cropBox;
  const w=cropPad.width,h=cropPad.height;
  cropCtx.drawImage(cropPhoto.image,0,0,w,h);
  cropCtx.fillStyle='#201631a0';
  cropCtx.beginPath();
  cropCtx.rect(0,0,w,h);
  cropCtx.rect(left*w,top*h,(right-left)*w,(bottom-top)*h);
  cropCtx.fill('evenodd');
  cropCtx.strokeStyle='#e5d9ff';
  cropCtx.lineWidth=3;
  cropCtx.strokeRect(left*w,top*h,(right-left)*w,(bottom-top)*h);
  document.querySelectorAll('[data-edge]').forEach(input=>input.value=String(Math.round(cropBox[input.dataset.edge]*100)));
}
function openCrop(photo) {
  cropPhoto=photo;
  const w=photo.image.naturalWidth,h=photo.image.naturalHeight;
  const scale=Math.min(1,900/Math.max(w,h));
  cropPad.width=Math.max(1,Math.round(w*scale));
  cropPad.height=Math.max(1,Math.round(h*scale));
  cropBox={left:0,top:0,right:1,bottom:1};
  drawCrop();
  $('crop-dialog').showModal();
}
function moveCrop(event) {
  const p=relativePoint(cropPad,event);
  cropBox={left:Math.min(cropAnchor[0],p[0]),top:Math.min(cropAnchor[1],p[1]),
    right:Math.max(cropAnchor[0],p[0]),bottom:Math.max(cropAnchor[1],p[1])};
  drawCrop();
}
cropPad.addEventListener('pointerdown',event=>{
  if(event.button!==0 || cropPointer!==null)return;
  cropPointer=event.pointerId;
  cropPad.setPointerCapture(event.pointerId);
  cropAnchor=relativePoint(cropPad,event);
});
cropPad.addEventListener('pointermove',event=>{if(cropPointer===event.pointerId)moveCrop(event);});
cropPad.addEventListener('pointerup',event=>{
  if(cropPointer!==event.pointerId)return;
  moveCrop(event);
  if(cropBox.right-cropBox.left<.01 || cropBox.bottom-cropBox.top<.01){
    cropBox={left:0,top:0,right:1,bottom:1};
    drawCrop();
  }
  cropPointer=null;
});
cropPad.addEventListener('pointercancel',()=>{cropPointer=null;});
cropPad.addEventListener('lostpointercapture',()=>{cropPointer=null;});
document.querySelectorAll('[data-edge]').forEach(input=>input.addEventListener('input',()=>{
  const edge=input.dataset.edge;
  const value=Number(input.value)/100;
  if(edge==='left') cropBox.left=Math.min(value,cropBox.right-.01);
  if(edge==='top') cropBox.top=Math.min(value,cropBox.bottom-.01);
  if(edge==='right') cropBox.right=Math.max(value,cropBox.left+.01);
  if(edge==='bottom') cropBox.bottom=Math.max(value,cropBox.top+.01);
  drawCrop();
}));
$('insert-crop').addEventListener('click',()=>{
  const image=cropPhoto.image;
  const {left,top,right,bottom}=cropBox;
  const w=image.naturalWidth,h=image.naturalHeight;
  const figure=imageFigure(image,left*w,top*h,Math.max(1,(right-left)*w),Math.max(1,(bottom-top)*h));
  $('crop-dialog').close();
  addFigure(figure);
});

let ocrScript;
const ocrUrl='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist';
function loadOcr() {
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  ocrScript??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=`${ocrUrl}/tesseract.min.js`;
    script.onload=()=>resolve(window.Tesseract);
    script.onerror=()=>{script.remove();ocrScript=null;reject(new Error('OCR could not load. Check your internet connection.'));};
    document.head.append(script);
  });
  return ocrScript;
}
function ocrInput(image) {
  const canvas=document.createElement('canvas');
  const factor=Math.min(2,2200/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(factor*image.naturalWidth));
  canvas.height=Math.max(1,Math.round(factor*image.naturalHeight));
  const context=canvas.getContext('2d');
  context.fillStyle='white';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.filter='grayscale(100%) contrast(1.25)';
  context.drawImage(image,0,0,canvas.width,canvas.height);
  return canvas;
}
function ocrStatus(message) {
  $('ocr-status').hidden=!message;
  $('ocr-status').textContent=message;
}
$('recognize').addEventListener('click',async()=>{
  const current=[...photos];
  const language=$('ocr-language').value;
  if(!current.length||ocrWorking)return;
  ocrWorking=true;
  photoList();
  let worker,index=0;
  let timeout;
  try{
    ocrStatus('Loading the OCR engine…');
    const tesseract=await Promise.race([loadOcr(),new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(new Error('OCR could not load. Check your internet connection.')),20000);
    })]);
    clearTimeout(timeout);
    const setup=tesseract.createWorker(language,1,{
      workerPath:`${ocrUrl}/worker.min.js`,
      logger:message=>{
        if(message.status==='recognizing text') ocrStatus(`Reading photo ${index+1} of ${current.length} · ${Math.round(message.progress*100)}%`);
      },
      errorHandler:()=>{},
    });
    try {
      worker=await Promise.race([setup,new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(new Error('OCR language data did not load. Check your internet connection.')),45000);
      })]);
    } catch(error) {
      void setup.then(later=>later.terminate(),()=>{});
      throw error;
    } finally {clearTimeout(timeout);}
    const output=[];
    for(const photo of current){
      ocrStatus(`Reading photo ${index+1} of ${current.length}…`);
      const result=await worker.recognize(ocrInput(photo.image));
      if(result.data.text.trim())output.push(result.data.text.trim());
      index++;
    }
    $('ocr-text').value=output.join('\n\n');
    $('ocr-review').hidden=false;
    ocrStatus(output.length?'Review the text below.':'No text was recognized. Try a clearer photo or type into the review box.');
  }catch(error){
    ocrStatus(error.message||'Could not read these photos. Try one photo at a time.');
  }finally{
    clearTimeout(timeout);
    try {await worker?.terminate();}catch{}
    ocrWorking=false;
    photoList();
  }
});
$('append-ocr').addEventListener('click',()=>{
  const value=$('ocr-text').value.trim();
  if(!value){ocrStatus('Enter or extract text first.');return;}
  insertText(value,{line:true});
  toast('Extracted text inserted');
});

$('export').addEventListener('click',()=>$('export-dialog').showModal());
function outputSnapshot() {
  return {...note,settings:{...note.settings},figures:Object.fromEntries(usedFigures().map(id=>[id,note.figures[id]]))};
}
$('print').addEventListener('click',async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  try {
    await printNote(outputSnapshot());
  } catch(error) {
    toast(error.message||'Printing could not start.');
  } finally {
    button.disabled=false;
    button.removeAttribute('aria-busy');
  }
});
let exporting=false;
for(const format of ['pdf','png']) $(`export-${format}`).addEventListener('click',async()=>{
  if(exporting)return;
  const snapshot=outputSnapshot();
  const statusNode=$('export-status');
  exporting=true;
  $('export-pdf').disabled=true;
  $('export-png').disabled=true;
  statusNode.hidden=false;
  statusNode.textContent='Preparing your file…';
  try {
    const selectedPage=page;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await exportNote(snapshot,format,selectedPage,(done,total)=>{statusNode.textContent=`Preparing page ${done} of ${total}…`;});
    $('export-dialog').close();
    statusNode.hidden=true;
    toast(format==='pdf'?'PDF downloaded':'Page downloaded');
  }catch(error){
    statusNode.textContent=error.message||'Export failed. Try again.';
  }finally{
    exporting=false;
    $('export-pdf').disabled=false;
    $('export-png').disabled=false;
  }
});

choices();
switchTab('write');
syncNote();
const loadVersion=saveVersion;
try {
  const saved=await loadNotebook();
  if(saveVersion===loadVersion) {
    if(saved && typeof saved.text==='string') {
      note={...saved,settings:{...initialNotebook().settings,...saved.settings}};
      syncNote();
    }
    status('saved',saved?'Draft saved':'Ready to edit');
  }
} catch {
  if(saveVersion===loadVersion) status('error','Browser storage unavailable');
}
