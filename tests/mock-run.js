// Мок-прогон index.html в node: фейковый Firebase (общая память) + фейковый AudioContext.
const fs=require('fs'), vm=require('vm');
const html=fs.readFileSync(process.argv[2],'utf8');
const code=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
// ---- общий in-memory DB ----
const DB={}; const listeners=[];
const get=(p)=>p.split('/').filter(Boolean).reduce((o,k)=>o==null?undefined:o[k],DB);
function prune(o){for(const k of Object.keys(o)){if(o[k]&&typeof o[k]==='object'){prune(o[k]);if(!Object.keys(o[k]).length)delete o[k];}}}
function put(p,v){const ks=p.split('/').filter(Boolean);let o=DB;if(v==null){for(let i=0;i<ks.length-1;i++){if(o[ks[i]]==null)return;o=o[ks[i]];}delete o[ks[ks.length-1]];prune(DB);return;}for(let i=0;i<ks.length-1;i++){if(o[ks[i]]==null||typeof o[ks[i]]!=='object')o[ks[i]]={};o=o[ks[i]];}
  if(v==null) delete o[ks[ks.length-1]]; else o[ks[ks.length-1]]=JSON.parse(JSON.stringify(v));}
const clone=v=>v==null?null:JSON.parse(JSON.stringify(v));
function snap(key,v){return{key,val:()=>clone(v),exists:()=>v!=null,forEach:f=>{if(v&&typeof v==='object')Object.keys(v).forEach(k=>f(snap(k,v[k])));}};}
let writes=0; const FETCHES=[];
function notify(){ setImmediate(()=>{ for(const l of listeners){ const v=get(l.path);
  if(l.ev==='value'){const j=JSON.stringify(v===undefined?null:v); if(j!==l.last){l.last=j; l.cb(snap(l.path.split('/').pop(),v));}}
  else { const cur=v&&typeof v==='object'?v:{}; const prev=l.prev||{};
    for(const k of Object.keys(cur)){ if(!(k in prev)){ if(l.ev==='child_added') l.cb(snap(k,cur[k])); } else if(JSON.stringify(prev[k])!==JSON.stringify(cur[k])&&l.ev==='child_changed') l.cb(snap(k,cur[k])); }
    for(const k of Object.keys(prev)) if(!(k in cur)&&l.ev==='child_removed') l.cb(snap(k,prev[k]));
    l.prev=clone(cur); } } }); }
function makeFirebase(){
  const ref=(path)=>({
    key:path.split('/').pop(),
    get:async()=>snap(path.split('/').pop(),get(path)),
    set:async(v)=>{ if(v&&typeof v==='object'&&v.lastSeen&&v.lastSeen['.sv'])v={...v,lastSeen:Date.now()}; put(path,v); writes++; notify(); },
    remove:async()=>{put(path,null);notify();},
    push:()=>({key:'t'+Math.random().toString(36).slice(2,8)}),
    transaction:async(fn)=>{const r=fn(clone(get(path))??null); if(r===undefined) return {committed:false}; put(path,r); notify(); return {committed:true};},
    onDisconnect:()=>({remove(){},cancel(){}}),
    on:(ev,cb)=>{ if(path==='.info/serverTimeOffset'){cb(snap('x',0));return;} if(path==='.info/connected'){cb(snap('x',true));return;}
      const l={path,ev,cb}; listeners.push(l); if(ev!=='value'){l.prev={};} notify(); },
  });
  return {initializeApp(){}, database:Object.assign(()=>({ref}),{ServerValue:{TIMESTAMP:{'.sv':'timestamp'}}})};
}
// ---- мок аудио ----
const t0=Date.now();
class Param{constructor(v){this.value=v;}setValueAtTime(){}linearRampToValueAtTime(){}cancelScheduledValues(){}setTargetAtTime(){}}
function makeAudio(log){ return class{ constructor(){this.state='running';this.destination={};this.outputLatency=0;}
  get currentTime(){return (Date.now()-t0)/1000;}
  createGain(){return{gain:new Param(1),connect(){}};}
  createBuffer(){return{};}
  createBufferSource(){const s={playbackRate:new Param(1),connect(){},start:(w,o)=>{log.push(['start',s.buffer&&s.buffer.tag,+(w-(Date.now()-t0)/1000).toFixed(2),+o.toFixed(2)]);},stop(){}};return s;}
  resume(){return Promise.resolve();}
  decodeAudioData(ab){ const u=new Uint8Array(ab); const tag=String.fromCharCode(...u.slice(0,2)); return Promise.resolve({duration:u.length/10, tag}); }
};}
function el(){return{textContent:'',innerHTML:'',value:'',style:{},children:[],classList:{toggle(){},add(){},remove(){}},appendChild(){},scrollTop:0,getBoundingClientRect:()=>({left:0,width:100})};}
function boot(name, search){
  const els={}; const log=[];
  const ctx={console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Date, Math, JSON, Uint8Array, Set, Object, String, Error, parseInt, encodeURIComponent,
    atob:s=>Buffer.from(s,'base64').toString('binary'),
    URLSearchParams, confirm:()=>true,
    localStorage:{_:{},getItem(k){return this._[k]??null},setItem(k,v){this._[k]=String(v)},removeItem(k){delete this._[k]}},
    location:{origin:'https://x',pathname:'/party/',search, href:''},
    navigator:{}, firebase:makeFirebase(),
    document:{getElementById:id=>els[id]||(els[id]=el()),querySelectorAll:()=>[],addEventListener(){}},
    fetch:async(u)=>{ FETCHES.push(u);
      if(u.includes('/tracks/trending')||u.includes('/tracks/search')) return {ok:true,json:async()=>({data:[
        {id:'AuD1',title:'Sunset',duration:5,is_streamable:true,user:{name:'DJ One'}},
        {id:'AuD2',title:'Night',duration:5,is_streamable:true,user:{name:'DJ Two'}},
        {id:'AuD3',title:'Locked',duration:5,is_streamable:false,user:{name:'X'}}]})};
      if(u.includes('/AuD2/stream')) throw new TypeError('Failed to fetch (CORS)');
      if(u.includes('/stream')){ const b=Buffer.alloc(50,66); b.write('S1'); return {ok:true,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+50)}; }
      return {ok:false,status:404}; },
    Audio:class{ constructor(){this.paused=true;this.src='';this.currentTime=0;this.attrs={};} setAttribute(k,v){this.attrs[k]=v;} getAttribute(k){return this.attrs[k]??null;}
      play(){ this.paused=false; if(this.src&&!this.src.startsWith('data:')) log.push(['el-play',this.src,+this.currentTime.toFixed(2)]); return Promise.resolve(); } pause(){this.paused=true;} },
    FileReader:class{readAsDataURL(f){setTimeout(()=>{this.result='data:audio/mp3;base64,'+Buffer.from(f.bytes).toString('base64');this.onload();},5);}},
  };
  ctx.window=ctx; ctx.AudioContext=makeAudio(log); ctx.window.addEventListener=()=>{};
  vm.createContext(ctx); vm.runInContext(code+'\n;globalThis.__=()=>({curState,buffers,role,partyCode,trackOrder,speakerOn,rawTracks});',ctx);
  return {ctx,log,els,name};
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const file=(name,tag,secs)=>{const b=Buffer.alloc(secs*10,65);b.write(tag);return {name,size:b.length,bytes:b,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};};
let fails=0; const check=(c,m)=>{console.log((c?'OK   ':'FAIL ')+m); if(!c)fails++;};
(async()=>{
  // занятый код не затирается: заполним все коды кроме одного
  DB.parties={1000:{meta:{createdAt:1}}};
  const H=boot('host','');
  const seq=[0, 3242.5/9000]; const realRand=Math.random; H.ctx.Math=Object.create(Math); 
  vm.runInContext('Math.random=(()=>{const q='+JSON.stringify(seq)+';const r=Math.random;return ()=>q.length?q.shift():r();})()',H.ctx);
  await H.ctx.createParty(); await sleep(50);
  let s=H.ctx.__();
  check(s.partyCode==='4242','хост занял единственный свободный код ('+s.partyCode+')');
  check(DB.parties[1000].meta.createdAt===1,'чужая вечеринка не затёрта');
  check(H.ctx.localStorage.getItem('ps_host')==='4242','код хоста запомнен для возврата');
  // загрузка 3 треков по 6 с; один «не аудио» пропускаем — проверим отдельно ниже
  H.ctx.hostPlayPause=H.ctx.hostPlayPause; await H.ctx.uploadFiles([file('A.mp3','A1',6),file('B.mp3','B1',6),file('C.mp3','C1',6)]); await sleep(100);
  s=H.ctx.__();
  check(s.trackOrder.length===3,'3 трека в плейлисте');
  check(Object.values(DB.parties[4242].tracks).every(t=>t.duration===6),'длительность записана в базу');
  check(Object.keys(s.buffers).length===0,'хост без звука не держит треки в памяти');
  // колонка заходит по ссылке
  const S=boot('spk','?p=4242'); await sleep(100);
  S.ctx.speakerTap(); await sleep(100);
  let ss=S.ctx.__();
  check(ss.role==='speaker' && ss.speakerOn,'колонка подключилась и включена');
  check(DB.parties[4242].speakers && Object.keys(DB.parties[4242].speakers).length===1,'колонка видна хосту');
  check(Object.keys(ss.buffers).length===2,'колонка заранее держит 2 трека (первый и следующий): '+Object.keys(ss.buffers).length);
  // play у хоста (звук у хоста выключен)
  H.ctx.hostPlayPause(); await sleep(200);
  const startA=DB.parties[4242].state.startAt;
  const firstId=H.ctx.__().curState.trackId;
  check(S.log.length===1 && S.log[0][1]==='A1','колонка запланировала трек A');
  check(S.log[0][2]>2 && S.log[0][2]<2.6,'старт с задержкой ~2,5 с: '+S.log[0][2]);
  // ждём конца трека A: 2.5 + 6 с
  await sleep(7600);
  const st=H.ctx.__().curState;
  check(st.trackId!==firstId && st.action==='play','хост сам переключил на следующий трек без своего звука');
  const lastStart=S.log[S.log.length-1];
  check(lastStart[1]==='B1','колонка поставила трек B');
  check(Math.abs(DB.parties[4242].state.startAt-(startA+6000))<2,'старт B ровно в момент конца A (+'+(DB.parties[4242].state.startAt-startA)+' мс)');
  ss=S.ctx.__();
  check(Object.keys(ss.buffers).length<=2,'в памяти колонки не больше 2 треков: '+Object.keys(ss.buffers).join(','));
  // перемотка на паузе
  H.ctx.hostPlayPause(); await sleep(100);
  H.ctx.hostSeek({clientX:50,currentTarget:{getBoundingClientRect:()=>({left:0,width:100})}}); await sleep(100);
  check(DB.parties[4242].state.action==='pause' && Math.abs(DB.parties[4242].state.seekOffset-3)<0.01,'перемотка на паузе на середину');
  // возврат хоста после «перезагрузки»
  const H2=boot('host2',''); H2.ctx.localStorage._=H.ctx.localStorage._; await H2.ctx.checkResume(); await sleep(50);
  check(H2.els['btn-resume'].style.display==='block','кнопка «Вернуться к своей вечеринке» появилась');
  H2.ctx.resumeHost(); await sleep(100);
  check(H2.ctx.__().role==='host' && H2.ctx.__().trackOrder.length===3,'после возврата хост видит плейлист');
  // не-аудио файл
  const before=Object.keys(DB.parties[4242].tracks).length;
  H.ctx.AudioContext.prototype.decodeAudioData=()=>Promise.reject(new Error('bad'));
  // у хоста контекст уже создан, ломаем его метод
  vm.runInContext("audioCtx.decodeAudioData=()=>Promise.reject(new Error('bad'))",H.ctx);
  await H.ctx.uploadFiles([file('notes.txt','zz',1)]); await sleep(50);
  check(Object.keys(DB.parties[4242].tracks).length===before,'не-аудио файл не загружен');
  // Audius: поиск и добавление
  H.ctx.els=H.els; H.els['aud-q']={value:'dj'};
  await H.ctx.audiusSearch(); await sleep(50);
  check(/Sunset/.test(H.els['aud-results'].innerHTML) && !/Locked/.test(H.els['aud-results'].innerHTML),'поиск Audius показал треки, недоступный скрыт');
  check(FETCHES.some(u=>u.includes('app_name=PartySpeakers')),'запросы к Audius с app_name');
  H.ctx.audiusAdd(0); H.ctx.audiusAdd(1); await sleep(100);
  const aud=Object.entries(DB.parties[4242].tracks).filter(([k,v])=>v.url&&v.url.startsWith('audius:'));
  check(aud.length===2 && aud.every(([k,v])=>v.duration===5 && /DJ (One|Two) — /.test(v.name)),'в плейлисте 2 трека Audius с артистом и длительностью');
  const [a1,a2]=aud.map(x=>x[0]);
  S.log.length=0;
  H.ctx.hostPlayTrack(a1); await sleep(300);
  check(S.log.some(l=>l[0]==='start'&&l[1]==='S1'),'колонка играет трек Audius через точный движок (файл скачан)');
  check(FETCHES.some(u=>u.includes('/AuD1/stream')),'колонка качает поток Audius');
  H.ctx.hostPlayTrack(a2); await sleep(2900);
  check(S.log.some(l=>l[0]==='el-play'&&l[1].includes('/AuD2/stream')),'если файл не отдаётся напрямую — играет через плеер браузера');
  const nFetchBefore=FETCHES.filter(u=>u.includes('/AuD2/stream')).length;
  H.ctx.hostPlayPause(); await sleep(100); H.ctx.hostPlayPause(); await sleep(100);
  check(FETCHES.filter(u=>u.includes('/AuD2/stream')).length===nFetchBefore,'запасной трек не перекачивается повторно');
  // завершение вечеринки
  await H.ctx.endParty(); await sleep(150);
  check(!DB.parties[4242],'вечеринка удалена из базы'); console.log('   остаток:',JSON.stringify(DB.parties[4242]));
  check(S.els['spk-status'].textContent.includes('завершил'),'колонка показала, что вечеринка завершена');
  await sleep(100);
  check(!DB.parties[4242],'колонка не создала «осиротевшую» запись после завершения');
  console.log(fails?`\n${fails} FAIL`:'\nALL OK'); process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(2);});
