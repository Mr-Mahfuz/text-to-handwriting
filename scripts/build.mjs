import {cp,mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
const source=new URL('../src/',import.meta.url);
const output=new URL('../dist/',import.meta.url);
await mkdir(output,{recursive:true});
for(const name of await readdir(source)) await cp(new URL(name,source),new URL(name,output),{recursive:true});
console.log('Built InkNote Studio in dist.');

const standalone=process.argv[2];
if (standalone) {
  const read=name=>readFile(new URL(name,source),'utf8');
  const files=['ink.js','figures.js','notebook.js','export.js','app.js'];
  const [html,css,icon,...scripts]=await Promise.all(['index.html','style.css','icon.svg',...files].map(read));
  const script=scripts.map(text=>text.replace(/^import .*?;\r?\n/gm,'')
    .replace(/^export\s+\{[^}]+\};\r?\n/gm,'').replace(/^export\s+/gm,'')).join('\n');
  const page=html
    .replace('<link rel="stylesheet" href="./style.css">',()=>`<style>\n${css}\n</style>`)
    .replace('./icon.svg',()=>`data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}`)
    .replace('<script type="module" src="./app.js"></script>',()=>`<script type="module">\n${script}\n</script>`);
  await writeFile(standalone,page);
  console.log('Built the standalone HTML edition.');
}
