import {createServer} from "node:http";
import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";

const base=fileURLToPath(new URL("../",import.meta.url));
const port=Number(process.env.PORT || 4189);
const instance="cendu-city-map-"+createHash("sha256").update(resolve(base)).digest("hex").slice(0,16);
const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".json":"application/json",
             ".tmj":"application/json",".tsj":"application/json",".png":"image/png",".wav":"audio/wav"};
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,"http://localhost");
    if(url.pathname==="/map-status") {res.setHeader("Content-Type","text/plain");res.end(instance);return;}
    const path=resolve(base,"."+(url.pathname==="/"?"/index.html":decodeURIComponent(url.pathname)));
    if(!path.startsWith(resolve(base)+sep) || !types[extname(path)] || !(await stat(path)).isFile()) {
      res.writeHead(404).end();return;
    }
    res.writeHead(200,{"Content-Type":types[extname(path)],"Cache-Control":"no-cache"});
    const stream=createReadStream(path);stream.on("error",()=>res.destroy());stream.pipe(res);
  } catch {res.writeHead(404).end();}
});
const auto=process.argv.includes("--open");
const entry=process.argv.includes("--enemies")?"enemies.html":process.argv.includes("--explore")?"?mode=explore":process.argv.includes("--training")?"?mode=training":"";
const openURL=url=>spawn("open",[url],{stdio:"ignore"});
server.on("error",async err=>{
  if(err.code==="EADDRINUSE" && auto) {
    try {
      const url="http://127.0.0.1:"+port;
      if(await (await fetch(url+"/map-status")).text()===instance) {openURL(url+"/"+entry);return;}
    } catch {}
    server.listen(0,"127.0.0.1");return;
  }
  console.error(err.message);process.exitCode=1;
});
server.on("listening",()=>{
  const url="http://127.0.0.1:"+server.address().port+"/";
  console.log("测试地图  "+url);
  if(auto) openURL(url+entry);
});
server.listen(port,"127.0.0.1");
