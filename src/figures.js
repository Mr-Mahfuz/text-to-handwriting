import {hash, measure, writeInk} from './ink.js';

const examples = {
  flow: 'Draw three boxes labeled Entry, Critical Section, and Exit with arrows between them.',
  graph: 'Line graph titled Response time. Values: Monday=3, Tuesday=5, Wednesday=4, Thursday=7.',
  sketch: 'Draw a triangle labeled A, B, and C.',
};
export {examples};

function labelsFrom(text) {
  const quoted = [...text.matchAll(/"([^"]+)"|“([^”]+)”/g)].map(match => match[1] || match[2]);
  if (quoted.length > 1) return quoted;
  const tail = text.match(/(?:label(?:l)?ed|labels?:|nodes?:|steps?:|vertices:)\s*(.+)/is)?.[1] ?? text;
  return tail.replace(/\s+(?:with|connected by|in a|arranged|using)\s+.*$/is, '').trim()
    .replace(/[.?!]$/, '').split(/\s*(?:->|→|,|;|\n|\band\b|\bthen\b)\s*/i)
    .map(label => label.trim()).filter(Boolean).slice(0, 12);
}

export function figureFromDescription(type, input) {
  const text = input.trim();
  if (!text) throw new Error('Enter a figure description.');
  if (type === 'graph') {
    const pairs = [...text.matchAll(/(?:^|[,;\n:]\s*)([^=,;\n:]+?)\s*=\s*(-?\d+(?:\.\d+)?)/g)]
      .slice(0, 10).map(([, label, value]) => ({label:label.trim(), value:Number(value)}));
    if (pairs.length < 2 || pairs.some(pair => !Number.isFinite(pair.value))) {
      throw new Error('Use at least two labeled values, for example Values: Week 1=3, Week 2=5.');
    }
    const chart = /\bbar\b/i.test(text) ? 'bar' : 'line';
    const title = text.match(/(?:titled|title:)\s*["“]?([^."”\n]+)/i)?.[1]?.replace(/[,:]\s*values\s*$/i,'').trim() ?? '';
    return {type,chart,pairs,caption:title};
  }
  const labels = labelsFrom(text);
  if (type === 'sketch') {
    const shape = ['triangle','rectangle','circle'].find(name => new RegExp(`\\b${name}\\b`, 'i').test(text));
    if (!shape) throw new Error('Describe a triangle, rectangle, or circle and specify its labels.');
    return {type,shape,labels:/label|vertices:|["“]/i.test(text) ? labels : [],caption:''};
  }
  if (labels.length < 2) throw new Error('Describe at least two boxes. Separate their labels with commas or arrows.');
  return {type:'flow',labels,direction:/\b(vertical|top to bottom|stacked)\b/i.test(text) ? 'vertical' : 'horizontal',caption:''};
}

export function figureHeight(figure, width) {
  if (figure.type === 'image' || figure.type === 'drawing') {
    return Math.max(70, Math.min(390, width * figure.height / figure.width, figure.height));
  }
  if (figure.type === 'flow') {
    if (figure.direction === 'vertical') return figure.labels.length * 42 + 12;
    return Math.ceil(figure.labels.length / 3) * 70 + 12;
  }
  return figure.type === 'graph' ? 190 : 150;
}

function path(ctx, points) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}

function arrow(ctx, x1, y1, x2, y2) {
  const angle = Math.atan2(y2-y1, x2-x1);
  path(ctx, [[x1,y1], [x2,y2],
    [x2 - Math.cos(angle-.52)*7,y2-Math.sin(angle-.52)*7]]);
  path(ctx, [[x2,y2],[x2-Math.cos(angle+.52)*7,y2-Math.sin(angle+.52)*7]]);
}

function label(ctx, value, center, y, maxWidth, settings) {
  const content = String(value);
  const style = settings.style;
  const maxSize = 13;
  const words = content.split(/\s+/);
  const lines = [words[0] ?? ''];
  for (const word of words.slice(1)) {
    const line = lines.at(-1);
    if (measure(ctx, `${line} ${word}`, style, maxSize) > maxWidth && lines.length === 1) lines.push(word);
    else lines[lines.length-1] += ` ${word}`;
  }
  lines.forEach((line, index) => {
    const size = Math.min(maxSize, maxSize * maxWidth / Math.max(measure(ctx, line, style, maxSize), 1));
    const width = measure(ctx, line, style, size);
    writeInk(ctx,line,center-width/2,y + index*14 - (lines.length-1)*7,{...settings,size,seed:hash(content)});
  });
}

function drawBox(ctx,x,y,width,height) {
  path(ctx,[[x,y],[x+width*.47,y-.7],[x+width,y+.1],[x+width-.6,y+height],
    [x+width*.42,y+height+.6],[x+.5,y+height-.1],[x,y]]);
}

function drawFlow(ctx,figure,w,settings) {
  const vertical = figure.direction === 'vertical';
  const cell = vertical ? 42 : 70;
  const columns = vertical ? 1 : Math.min(3,figure.labels.length);
  const boxWidth = Math.min(vertical ? 230 : 175, w / columns - 23);
  const gap = vertical ? 0 : 20;
  const start = (w - (boxWidth*columns + gap*(columns-1)))/2;
  const points = figure.labels.map((_,index) => {
    const row = Math.floor(index / columns);
    const slot = index % columns;
    const col = row % 2 ? columns-1-slot : slot;
    return [start+col*(boxWidth+gap), 7+row*cell];
  });
  for (const [index, [x,y]] of points.entries()) {
    if (index) {
      const [previousX,previousY] = points[index-1];
      if (y !== previousY) arrow(ctx,previousX+boxWidth/2,previousY+32,x+boxWidth/2,y-2);
      else if (x > previousX) arrow(ctx,previousX+boxWidth+2,y+16,x-2,y+16);
      else arrow(ctx,previousX-2,y+16,x+boxWidth+2,y+16);
    }
    drawBox(ctx,x,y,boxWidth,32);
    label(ctx,figure.labels[index],x+boxWidth/2,y+20,boxWidth-10,settings);
  }
}

function drawSketch(ctx, figure, w, h, settings) {
  const center = w/2;
  let anchors;
  if (figure.shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(center, 70, 57, 52, -.035, 0, Math.PI*2);
    ctx.stroke();
    anchors = [[center,12],[center+78,76],[center,142],[center-78,76]];
  } else if (figure.shape === 'rectangle') {
    drawBox(ctx,center-82,29,164,84);
    anchors = [[center-96,30],[center+96,30],[center+96,117],[center-96,117]];
  } else {
    path(ctx,[[center,18],[center+83,115],[center-82,114],[center,18]]);
    anchors = [[center,12],[center+99,122],[center-99,121]];
  }
  figure.labels.slice(0,anchors.length).forEach((entry,index) => label(ctx,entry,...anchors[index],78,settings));
  if (figure.labels.length > anchors.length) label(ctx,figure.labels.slice(anchors.length).join(', '),center,h-4,w-20,settings);
}

function drawGraph(ctx,figure,w,h,settings) {
  const low = Math.min(0,...figure.pairs.map(p=>p.value));
  const high = Math.max(0,...figure.pairs.map(p=>p.value));
  const range = high-low || 1;
  const left = 67;
  const right = w-30;
  const top = 17;
  const bottom = h-32;
  const scale = (value) => bottom - (value-low)/range*(bottom-top);
  const step = (right-left-11) / figure.pairs.length;
  const origin = scale(0);
  const coordinates = figure.pairs.map((pair,i)=>[left+(i+.5)*step,scale(pair.value)]);
  ctx.save();
  ctx.globalAlpha = .22;
  for (let i=0;i<=4;i++) {
    const y=top+i*(bottom-top)/4;
    path(ctx,[[left,y],[right,y]]);
  }
  ctx.restore();
  arrow(ctx,left,bottom,left,top-7);
  arrow(ctx,left,origin,right,origin);
  if (figure.chart === 'line') path(ctx,coordinates);
  coordinates.forEach(([x,y],i)=>{
    if (figure.chart === 'bar') {
      const barWidth = Math.min(32,step*.64);
      ctx.save();
      ctx.globalAlpha = .19;
      ctx.fillStyle = settings.color;
      ctx.fillRect(x-barWidth/2,Math.min(y,origin),barWidth,Math.abs(origin-y));
      ctx.restore();
      ctx.strokeRect(x-barWidth/2,Math.min(y,origin),barWidth,Math.abs(origin-y));
    } else {
      ctx.beginPath();
      ctx.arc(x,y,2.8,0,Math.PI*2);
      ctx.fillStyle=settings.color;
      ctx.fill();
    }
    label(ctx,figure.pairs[i].label,x,bottom+21,step-3,settings);
    label(ctx,figure.pairs[i].value,x,Math.max(10,y-7),step-3,settings);
  });
}

export function paintFigure(ctx, figure, x, y, w, h, settings, images = new Map()) {
  ctx.save();
  ctx.translate(x,y);
  ctx.strokeStyle = settings.color;
  ctx.lineWidth = 1.45;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (figure.type === 'image' || figure.type === 'drawing') {
    const image = images.get(figure.source);
    if (image) {
      const ratio = Math.min(w / figure.width,h / figure.height);
      const imageWidth = figure.width*ratio;
      const imageHeight = figure.height*ratio;
      ctx.drawImage(image,(w-imageWidth)/2,(h-imageHeight)/2,imageWidth,imageHeight);
    }
  } else if (figure.type === 'flow') drawFlow(ctx,figure,w,settings);
  else if (figure.type === 'sketch') drawSketch(ctx,figure,w,h,settings);
  else if (figure.type === 'graph') drawGraph(ctx,figure,w,h,settings);
  ctx.restore();
}
