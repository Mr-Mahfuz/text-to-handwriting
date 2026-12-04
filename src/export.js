import {getImages,layoutNotebook,paintPage,paperPhotoSource} from './notebook.js';

function asBlob(canvas,mime,quality) {
  return new Promise((resolve,reject)=>
    canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Could not create the image.')),mime,quality));
}

function chunkCrc(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes){
    crc^=byte;
    for(let i=0;i<8;i++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}

async function printablePng(canvas) {
  const original=new Uint8Array(await (await asBlob(canvas,'image/png')).arrayBuffer());
  const chunk=new Uint8Array(21);
  const view=new DataView(chunk.buffer);
  view.setUint32(0,9);
  chunk.set([112,72,89,115],4);
  view.setUint32(8,11811);
  view.setUint32(12,11811);
  chunk[16]=1;
  view.setUint32(17,chunkCrc(chunk.subarray(4,17)));
  const parts=[original.subarray(0,33),chunk];
  const png=new DataView(original.buffer);
  for(let offset=33;offset<original.length;){
    const end=offset+12+png.getUint32(offset);
    if(png.getUint32(offset+4)!==0x70485973) parts.push(original.subarray(offset,end));
    offset=end;
  }
  return new Blob(parts,{type:'image/png'});
}

// Package the rendered page images into a PDF with millimeter-accurate A4 geometry.
async function makePdf(canvases,onProgress) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let pointer = 0;
  function append(value) {
    const bytes = typeof value==='string'?encoder.encode(value):value;
    parts.push(bytes);
    pointer+=bytes.length;
  }
  function object(index,value) {
    offsets[index]=pointer;
    append(`${index} 0 obj\n`);
    append(value);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  append(new Uint8Array([37,226,227,207,211,10]));
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  const count = canvases.length;
  object(2,`<< /Type /Pages /Count ${count} /Kids [${Array.from({length:count},(_,i)=>`${3+3*i} 0 R`).join(' ')}] >>`);
  for (let i=0;i<count;i++) {
    const canvas=canvases.get(i);
    const page=3+3*i;
    const width=595.275591;
    const height=841.889764;
    object(page,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /PageImage ${page+1} 0 R >> >> /Contents ${page+2} 0 R >>`);
    const jpeg=new Uint8Array(await (await asBlob(canvas,'image/jpeg',.95)).arrayBuffer());
    offsets[page+1]=pointer;
    append(`${page+1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    append(jpeg);
    append('\nendstream\nendobj\n');
    const content=`q\n${width} 0 0 ${height} 0 0 cm\n/PageImage Do\nQ\n`;
    object(page+2,`<< /Length ${content.length} >>\nstream\n${content}endstream`);
    onProgress(i+1,count);
  }
  const crossRef=pointer;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for(const offset of offsets.slice(1)) append(`${String(offset).padStart(10,'0')} 00000 n \n`);
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${crossRef}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'});
}

async function renderedNotebook(doc) {
  const background=paperPhotoSource(doc.settings);
  const images=await getImages(doc.figures,background);
  if(background && !images.get(background)) throw new Error('The paper photo could not be opened. Replace it under Page style.');
  const pages=layoutNotebook(doc);
  const canvas=document.createElement('canvas');
  const resolution=300/72;
  return {
    length:pages.length,
    get(page) {
      paintPage(canvas,doc,pages,page,images,resolution);
      return canvas;
    },
  };
}

export async function exportNote(doc,format,index,onProgress=()=>{}) {
  const pages=await renderedNotebook(doc);
  const current=Math.min(index,pages.length-1);
  const blob=format==='pdf'?await makePdf(pages,onProgress):await printablePng(pages.get(current));
  const title=doc.title.trim().replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/^-|-$/g,'') || 'notebook';
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;
  link.download=format==='pdf'?`${title}.pdf`:`${title}-page-${current+1}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
}

export async function printNote(doc) {
  const pages=await renderedNotebook(doc);
  const container=document.getElementById('print-pages');
  const urls=[];
  const sheets=[];
  function cleanup() {
    window.removeEventListener('afterprint',cleanup);
    document.body.classList.remove('printing');
    container.replaceChildren();
    urls.forEach(url=>URL.revokeObjectURL(url));
  }
  try {
    for(let page=0;page<pages.length;page++){
      const blob=await asBlob(pages.get(page),'image/jpeg',.95);
      const url=URL.createObjectURL(blob);
      urls.push(url);
      const sheet=document.createElement('img');
      sheet.alt='';
      sheet.src=url;
      await sheet.decode();
      sheets.push(sheet);
    }
    container.replaceChildren(...sheets);
    document.body.classList.add('printing');
    window.addEventListener('afterprint',cleanup,{once:true});
    window.print();
  } catch(error) {
    cleanup();
    throw error;
  }
}
