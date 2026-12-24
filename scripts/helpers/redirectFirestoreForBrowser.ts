/** Test-only CDP redirection: preserve app guard at 8080 without contacting an unrelated emulator there. */
export async function redirectFirestoreForBrowser(debugPort:number){
 if(process.env.GCLOUD_PROJECT!=='demo-cuenta-hogar'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:38080')throw Error('Isolated Firestore emulator required');
 const targets=await(await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json() as {type:string;webSocketDebuggerUrl:string}[];
 const target=targets.find(t=>t.type==='page');if(!target)throw Error('Missing browser target');
 const socket=new WebSocket(target.webSocketDebuggerUrl);let seq=0,count=0,failed=false;
 await new Promise<void>((resolve,reject)=>{socket.addEventListener('open',()=>resolve(),{once:true});socket.addEventListener('error',()=>reject(Error('CDP unavailable')),{once:true});});
 const enabled=new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('CDP interception timeout')),10000);
  socket.addEventListener('message',event=>{const m=JSON.parse(String(event.data));
   if(m.id===1){clearTimeout(timer);if(m.error)reject(Error('CDP interception refused'));else resolve();}
   if(m.error&&m.id!==1)failed=true;
   if(m.method==='Fetch.requestPaused'){
    const p=m.params,u=new URL(p.request.url);
    if(u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.port==='8080'&&decodeURIComponent(u.href).includes('demo-cuenta-hogar')){u.hostname='127.0.0.1';u.port='38080';count++;socket.send(JSON.stringify({id:++seq,method:'Fetch.continueRequest',params:{requestId:p.requestId,url:u.href}}));}
    else{failed=true;socket.send(JSON.stringify({id:++seq,method:'Fetch.failRequest',params:{requestId:p.requestId,errorReason:'BlockedByClient'}}));}
   }
  });
 });
 socket.send(JSON.stringify({id:++seq,method:'Fetch.enable',params:{patterns:[{urlPattern:'http://127.0.0.1:8080/*',requestStage:'Request'},{urlPattern:'http://localhost:8080/*',requestStage:'Request'}]}}));await enabled;
 return {verify:()=>{if(failed||count===0)throw Error('Browser isolation failed');},close:()=>socket.close()};
}
