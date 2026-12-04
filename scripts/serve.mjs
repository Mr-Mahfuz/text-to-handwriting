import http from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../src/',import.meta.url)).replace(/[\\/]$/,'');
const type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff':'font/woff'};
const port=Number(process.argv[2]??4173);
http.createServer(async(req,res)=>{
  try{
    const name=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    const path=resolve(root,`.${name==='/'?'/index.html':name}`);
    if(!path.startsWith(root+sep) || !(await stat(path)).isFile()){
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200,{'Content-Type':type[extname(path)]??'application/octet-stream','Cache-Control':'no-store'});
    createReadStream(path).pipe(res);
  }catch{res.writeHead(404).end();}
}).listen(port,'127.0.0.1',()=>console.log(`InkNote Studio at http://127.0.0.1:${port}`));
