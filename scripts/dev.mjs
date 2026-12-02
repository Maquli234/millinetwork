// Loopback-only preview of the same static output and Node handler served by Vercel.
import './build.mjs';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import classroom from '../api/classroom.js';
const root=path.resolve('dist');
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'};
http.createServer(async (req,res)=>{
  try {
    const pathname=new URL(req.url,'http://localhost').pathname;
    if (pathname === '/api/classroom') {
      let body='';
      for await (const chunk of req) {
        body+=chunk;
        if (body.length>16384) {res.writeHead(413).end(); return;}
      }
      req.body=body;
      return await classroom(req,res);
    }
    const name=pathname==='/'?'index.html':pathname==='/admin'?'admin.html':decodeURIComponent(pathname.slice(1));
    const target=path.resolve(root,name);
    if (!target.startsWith(root+path.sep)) {res.writeHead(404).end();return;}
    const data=await readFile(target);
    res.writeHead(200,{'Content-Type':types[path.extname(name)]||'application/octet-stream','Cache-Control':'no-store'}).end(data);
  } catch {res.writeHead(404).end();}
}).listen(Number(process.env.PORT||3000),'127.0.0.1',function(){
  console.log('Local quiz http://127.0.0.1:'+this.address().port);
});
