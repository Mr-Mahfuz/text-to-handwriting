import {faces,hash,measure,writeInk} from './ink.js';
import {figureHeight,paintFigure} from './figures.js';

export const pageWidth = 595;
export const pageHeight = 842;
export const inks = [
  {name:'Midnight blue',color:'#22335b'},
  {name:'Ballpoint blue',color:'#3046a0'},
  {name:'Black ink',color:'#2d2933'},
  {name:'Deep green',color:'#245e52'},
  {name:'Burgundy',color:'#894553'},
];
export const paperKinds = ['Ruled','Grid','Blank','Photo'];

export function initialNotebook() {
  return {
    title:'Operating Systems',
    text:[
      '# Critical Section',
      'A critical section is part of a program that accesses shared data or resources.',
      '',
      '## Structure of a process',
      '[[figure:sample]]',
      '',
      '## Requirements',
      '1. Mutual exclusion',
      '   Only one process can enter its critical section at a time.',
      '2. Progress',
      '   If the critical section is free, waiting processes can decide who enters next.',
      '3. Bounded waiting',
      '   A requesting process can only be passed a limited number of times.',
    ].join('\n'),
    figures:{sample:{type:'flow',direction:'horizontal',labels:['Entry section','Critical section','Exit section'],caption:''}},
    settings:{face:'campus',paper:'Ruled',paperPhoto:null,paperPhotoFit:'cover',ink:inks[0].color,variation:.62,size:19,margin:53},
  };
}

export function inkSettings(settings) {
  return {
    style:faces.find(face=>face.id===settings.face) ?? faces[0],
    color:settings.ink,
    variation:settings.variation,
  };
}

export function readImage(source) {
  return new Promise((resolve,reject)=>{
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('This image format could not be opened.'));
    image.src = source;
  });
}

export function paperPhotoSource(settings) {
  return settings.paper === 'Photo' ? settings.paperPhoto?.source ?? null : null;
}

export async function getImages(figures, paperSource = null) {
  const keys = new Set(Object.values(figures).map(figure=>figure.source).filter(Boolean));
  if (paperSource) keys.add(paperSource);
  const loaded = await Promise.all([...keys].map(async key=>[key, await readImage(key).catch(()=>null)]));
  return new Map(loaded);
}

function wrap(ctx,text,style,size,maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.trim().split(/\s+/u)) {
    if (line && measure(ctx,`${line} ${word}`,style,size) > maxWidth) {
      lines.push(line);
      line = '';
    }
    if (measure(ctx,word,style,size) <= maxWidth) {
      line += line ? ` ${word}` : word;
      continue;
    }
    for (const char of word) {
      if (line && measure(ctx,line+char,style,size)>maxWidth) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

const mathSymbols = {
  times:'×',cdot:'·',div:'÷',pm:'±',le:'≤',leq:'≤',ge:'≥',geq:'≥',ne:'≠',neq:'≠',
  pi:'π',theta:'θ',alpha:'α',beta:'β',gamma:'γ',delta:'δ',lambda:'λ',mu:'μ',
  sigma:'σ',sum:'∑',int:'∫',infty:'∞',rightarrow:'→',to:'→',
};
const upper = Object.fromEntries([...('0123456789+-=()ni')].map((char,i)=>[char,[...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ'][i]]));
const lower = Object.fromEntries([...('0123456789+-=()')].map((char,i)=>[char,[...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'][i]]));
function equation(text) {
  return text
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g,'($1) / ($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g,'√($1)')
    .replace(/\\([a-zA-Z]+)\b/g,(match,key)=>mathSymbols[key]??match)
    .replace(/([\^_])(?:\{([^{}]+)\}|([0-9a-z]))/gi,(match,mark,group,single)=>{
      const source = group??single;
      const letters = mark==='^'?upper:lower;
      return [...source].every(char=>letters[char]) ? [...source].map(char=>letters[char]).join('') : match;
    });
}

function parseText(line) {
  const headings = line.match(/^(#{1,3})\s+(.+)$/);
  if (headings) return {kind:headings[1].length===1?'heading':'subheading',text:headings[2],indent:0};
  if (line.startsWith('$$') && line.endsWith('$$') && line.length>4) return {kind:'equation',text:equation(line.slice(2,-2).trim()),indent:0};
  if (line.startsWith('|') && line.endsWith('|')) return {kind:'table',cells:line.slice(1,-1).split('|').map(cell=>cell.trim())};
  const leading = line.match(/^\s*/)[0].replaceAll('\t','    ').length;
  const source = line.trim().replace(/^[-*]\s+/,'• ').replace(/\*\*([^*]+)\*\*/g,'$1');
  return {kind:'body',text:source,indent:Math.min(leading*6,76)};
}

export function layoutNotebook(doc) {
  const ctx = document.createElement('canvas').getContext('2d');
  const settings = inkSettings(doc.settings);
  const width = pageWidth - doc.settings.margin*2;
  const pages = [[]];
  let cursor = 103;
  const start = 103;
  const end = pageHeight-54;
  const lineStep = Math.max(25,doc.settings.size*1.54);
  const ensure = (height)=>{
    if (cursor+height <= end || cursor === start) return;
    pages.push([]);
    cursor = start;
  };
  const add = item => pages.at(-1).push(item);
  const source = doc.text.split('\n');
  for (let index=0;index<source.length;index++) {
    const line = source[index];
    if (!line.trim()) {
      cursor += lineStep*.43;
      continue;
    }
    const key = line.trim().match(/^\[\[figure:([\w-]+)\]\]$/)?.[1];
    const figure = key && Object.hasOwn(doc.figures,key) && doc.figures[key];
    if (figure) {
      const h = figureHeight(figure,width);
      const captionSize = 13;
      const caption = figure.caption ? wrap(ctx,figure.caption,settings.style,captionSize,width-20) : [];
      ensure(h+caption.length*17+12);
      add({kind:'figure',figure,x:doc.settings.margin,y:cursor-10,width,height:h});
      cursor += h+2;
      caption.forEach((text,row)=>{
        const x = (pageWidth-measure(ctx,text,settings.style,captionSize))/2;
        add({kind:'ink',x,y:cursor,size:captionSize,text,seed:hash(`${key}:${row}`)});
        cursor+=17;
      });
      cursor+=10;
      continue;
    }
    const block = parseText(line);
    if (block.kind==='table') {
      if (block.cells.every(cell=>/^:?-{2,}:?$/.test(cell))) continue;
      const count = block.cells.length;
      const cellWidth = width/count;
      const size = Math.min(doc.settings.size*.78,cellWidth/2);
      const content = block.cells.map(cell=>wrap(ctx,cell,settings.style,size,Math.max(cellWidth-12,6)));
      const step = Math.max(size*1.55,16);
      const rows = Math.max(...content.map(cell=>cell.length));
      let bandStart = 0;
      while (bandStart < rows) {
        const currentRows = Math.min(rows-bandStart,Math.floor((end-start-10)/step));
        const height = currentRows*step+8;
        ensure(height);
        const y = cursor-16;
        add({kind:'table',x:doc.settings.margin,y,width,height,count});
        content.forEach((cell,column)=>cell.slice(bandStart,bandStart+currentRows).forEach((text,row)=>{
          add({kind:'ink',x:doc.settings.margin+column*cellWidth+6,y:y+step-1+row*step,size,text,seed:hash(`${index}:${column}:${bandStart+row}`)});
        }));
        cursor+=height;
        bandStart+=currentRows;
      }
      continue;
    }
    const isTitle = block.kind==='heading';
    const isSubtitle = block.kind==='subheading';
    const size = doc.settings.size * (isTitle ? 1.58 : isSubtitle ? 1.17 : 1);
    const step = Math.max(lineStep, size*1.24);
    const lines = wrap(ctx,block.text,settings.style,size,width-block.indent);
    if (isTitle || isSubtitle) ensure(step*2);
    lines.forEach((text,row)=>{
      ensure(step);
      const x = block.kind==='equation' ? (pageWidth-measure(ctx,text,settings.style,size))/2 : doc.settings.margin+block.indent;
      add({kind:'ink',x,y:cursor,size,text,seed:hash(`${index}:${row}`),underline:isTitle && row===lines.length-1});
      cursor+=step;
    });
    if (isTitle) cursor+=10;
    if (isSubtitle) cursor+=4;
  }
  return pages;
}

export function paintPage(canvas,doc,pages,index,images,resolution = 1.35) {
  canvas.width = Math.round(pageWidth*resolution);
  canvas.height = Math.round(pageHeight*resolution);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width/pageWidth,canvas.height/pageHeight);
  const s = inkSettings(doc.settings);
  ctx.fillStyle = '#fffefb';
  ctx.fillRect(0,0,pageWidth,pageHeight);
  const paperPhoto = images.get(paperPhotoSource(doc.settings));
  if (paperPhoto) {
    const fit = doc.settings.paperPhotoFit === 'contain' ? Math.min : Math.max;
    const scale = fit(pageWidth/paperPhoto.naturalWidth,pageHeight/paperPhoto.naturalHeight);
    const width = paperPhoto.naturalWidth*scale;
    const height = paperPhoto.naturalHeight*scale;
    ctx.drawImage(paperPhoto,(pageWidth-width)/2,(pageHeight-height)/2,width,height);
  }
  if (doc.settings.paper === 'Ruled' || doc.settings.paper === 'Grid') {
    ctx.lineWidth = .65;
    ctx.strokeStyle = doc.settings.paper==='Grid'?'#e1e6ef':'#e2e7f0';
    const step = doc.settings.paper==='Grid'?20:28;
    ctx.beginPath();
    for(let y=73;y<pageHeight-25;y+=step){
      ctx.moveTo(0,y);
      ctx.lineTo(pageWidth,y);
    }
    if(doc.settings.paper==='Grid') {
      for(let x=20;x<pageWidth;x+=step){
        ctx.moveTo(x,73);
        ctx.lineTo(x,pageHeight-28);
      }
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle='#efc6c8';
    ctx.lineWidth=.9;
    ctx.moveTo(doc.settings.margin-15,38);
    ctx.lineTo(doc.settings.margin-15,pageHeight);
    ctx.stroke();
  }
  if (doc.title.trim()) {
    const title = wrap(ctx,doc.title.trim(),s.style,12,pageWidth-doc.settings.margin*2);
    writeInk(ctx,title[0],doc.settings.margin,53,{...s,size:12,seed:hash(doc.title)});
  }
  for (const item of pages[index]??[]) {
    if (item.kind==='figure') {
      paintFigure(ctx,item.figure,item.x,item.y,item.width,item.height,s,images);
    } else if (item.kind==='table') {
      ctx.strokeStyle=s.color;
      ctx.lineWidth=.7;
      ctx.strokeRect(item.x,item.y,item.width,item.height);
      ctx.beginPath();
      for(let column=1;column<item.count;column++){
        const x = item.x+column*item.width/item.count;
        ctx.moveTo(x,item.y);
        ctx.lineTo(x,item.y+item.height);
      }
      ctx.stroke();
    } else {
      writeInk(ctx,item.text,item.x,item.y,{...s,size:item.size,seed:item.seed});
      if (item.underline) {
        const w = measure(ctx,item.text,s.style,item.size);
        ctx.beginPath();
        ctx.lineCap='round';
        ctx.lineWidth=1.8;
        ctx.strokeStyle=s.color;
        ctx.moveTo(item.x+1,item.y+8);
        ctx.quadraticCurveTo(item.x+w*.55,item.y+13,item.x+w,item.y+7);
        ctx.stroke();
      }
    }
  }
  if (pages.length>1) {
    const text = String(index+1);
    writeInk(ctx,text,(pageWidth-measure(ctx,text,s.style,11))/2,pageHeight-24,{...s,size:11,seed:index});
  }
}

const db = new Promise((resolve,reject)=>{
  const request = indexedDB.open('inknote-studio',1);
  request.onupgradeneeded = ()=>request.result.createObjectStore('documents');
  request.onsuccess = ()=>resolve(request.result);
  request.onerror = ()=>reject(request.error);
});
db.catch(()=>{});

export async function loadNotebook() {
  const storage = await db;
  return new Promise((resolve,reject)=>{
    const request = storage.transaction('documents').objectStore('documents').get('current');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

export async function saveNotebook(doc) {
  const storage = await db;
  return new Promise((resolve,reject)=>{
    const transaction = storage.transaction('documents','readwrite');
    transaction.objectStore('documents').put(doc,'current');
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error);
    transaction.onabort=()=>reject(transaction.error);
  });
}
