const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000, KEY=process.env.HOSTKEY||'menorah';
const Q=JSON.parse(fs.readFileSync(path.join(__dirname,'questions.json'),'utf8'));
let G={phase:'lobby',qi:-1,secs:45,endsAt:0};
const players={}, clients=new Set(); let timer=null;
const board=()=>Object.entries(players).map(([n,p])=>({name:n,score:p.score,gain:p.gain})).sort((a,b)=>b.score-a.score);
function view(c){
  const v={phase:G.phase,qi:G.qi,total:Q.length,q:G.qi>=0?Q[G.qi]:null,endsAt:G.endsAt,secs:G.secs,
    board:board(),count:Object.keys(players).length,now:Date.now(),
    answered:Object.values(players).filter(p=>p.answer).length};
  if(c.host) v.answers=Object.entries(players).map(([n,p])=>({name:n,text:p.answer?p.answer.text:'',credit:p.credit,gain:p.gain}));
  else if(players[c.name]){const p=players[c.name];v.me={answer:p.answer?p.answer.text:'',score:p.score,gain:p.gain,credit:p.credit,
    rank:board().findIndex(b=>b.name===c.name)+1};}
  return v;
}
const push=()=>{for(const c of clients)c.res.write('data:'+JSON.stringify(view(c))+'\n\n')};
function setPhase(p){G.phase=p;push()}
function startQ(i,secs){
  if(i>=Q.length){return setPhase('final')}
  G.qi=i; G.secs=Math.max(5,Math.min(600,+secs||G.secs)); G.endsAt=Date.now()+G.secs*1000;
  for(const p of Object.values(players)){p.answer=null;p.credit=0;p.gain=0}
  clearTimeout(timer); timer=setTimeout(()=>{if(G.phase==='question')setPhase('review')},G.secs*1000+300);
  setPhase('question');
}
function regain(p){
  const g=p.answer?Math.round(p.credit*(500+500*Math.max(0,p.answer.left))):0;
  p.score+=g-p.gain; p.gain=g;
}
const clean=(s,n)=>String(s||'').replace(/[<>]/g,'').trim().slice(0,n);
function body(req){return new Promise(r=>{let d='';req.on('data',c=>{d+=c;if(d.length>5e3)req.destroy()});req.on('end',()=>{try{r(JSON.parse(d))}catch{r({})}})})}
const types={'.html':'text/html; charset=utf-8','.css':'text/css'};
const send=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))};
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');
  if(req.method==='GET'&&u.pathname==='/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
    const c={res,host:u.searchParams.get('key')===KEY,name:clean(u.searchParams.get('name'),20)};
    clients.add(c); res.write('data:'+JSON.stringify(view(c))+'\n\n');
    const hb=setInterval(()=>res.write(': hb\n\n'),20000);
    req.on('close',()=>{clearInterval(hb);clients.delete(c)}); return;
  }
  if(req.method==='POST'){
    const b=await body(req);
    if(u.pathname==='/api/join'){
      const n=clean(b.name,20); if(!n)return send(res,400,{error:'Enter a name'});
      if(!players[n])players[n]={score:0,gain:0,credit:0,answer:null}; push(); return send(res,200,{name:n});
    }
    if(u.pathname==='/api/answer'){
      const p=players[clean(b.name,20)];
      if(!p||G.phase!=='question'||Date.now()>G.endsAt+500)return send(res,400,{error:'closed'});
      p.answer={text:clean(b.text,300),left:(G.endsAt-Date.now())/(G.secs*1000)}; if(!p.answer.text)p.answer=null;
      push(); return send(res,200,{ok:1});
    }
    if(u.pathname==='/api/host'){
      if(b.key!==KEY)return send(res,403,{error:'bad key'});
      const a=b.action;
      if(a==='start')startQ(G.phase==='lobby'?0:G.qi+1,b.secs);
      else if(a==='jump')startQ(Math.max(0,(+b.qi||1)-1),b.secs);
      else if(a==='close'){clearTimeout(timer);setPhase('review')}
      else if(a==='credit'){const p=players[b.name];if(p){p.credit=+b.credit;regain(p);push()}}
      else if(a==='board')setPhase('board');
      else if(a==='kick'){delete players[b.name];push()}
      else if(a==='reset'){clearTimeout(timer);for(const k in players)delete players[k];G={phase:'lobby',qi:-1,secs:G.secs,endsAt:0};push()}
      return send(res,200,{ok:1});
    }
  }
  const f={'/':'play.html','/host':'host.html','/style.css':'style.css'}[u.pathname];
  if(!f){res.writeHead(404);return res.end('Not found')}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]});res.end(fs.readFileSync(path.join(path.join(__dirname,f))));
}).listen(PORT,()=>console.log('Quiz running on port '+PORT+'  | host page: /host?key='+KEY));
