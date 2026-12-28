if (location.origin === "http://127.0.0.1:5174") {
  document.documentElement.dataset.offerflowApply = "confirm-v2";
  window.addEventListener("offerflow-history-check", async ({detail:id}) => {
    try {
      const row = await chrome.runtime.sendMessage({type:"history-check",id});
      emit("offerflow-history-result",row || {error:"offline"});
    } catch { emit("offerflow-history-result",{error:"offline"}); }
  });
  const emit = (name, detail) =>
    window.dispatchEvent(new CustomEvent(name, { detail }));
  window.addEventListener("offerflow-poll", async (e) => {
    if (!["status","refresh","refresh-new"].includes(e.detail?.type)) return;
    try {
      emit("offerflow-result", await chrome.runtime.sendMessage(e.detail));
    } catch {
      emit("offerflow-result", { error: "请重新加载扩展并刷新页面" });
    }
  });
  window.addEventListener("offerflow-manual-v2", (e) => {
    const send = (detail) => emit("offerflow-manual-result", detail);
    if (
      !navigator.userActivation.isActive ||
      !Array.isArray(e.detail) ||
      !e.detail.length
    )
      return;
    const rows = e.detail;
    if (
      !window.confirm(
        "确认同意 R-Agent、リクルートID、Indeed 使用条款、隐私政策及向应募企业提供注册信息，并用官网当前简历提交 " +
          rows.length +
          " 份真实申请？扩展会代你点击官网最终确认。",
      )
    ) {
      send({ done: true, cancel: true });
      return;
    }
    try {
      const port = chrome.runtime.connect({ name: "manual-apply-v2" });
      send({ started: true });
      port.onMessage.addListener(send);
      port.onDisconnect.addListener(() =>
        send({ done: true, error: chrome.runtime.lastError?.message }),
      );
      port.postMessage(rows);
    } catch {
      send({ done: true, error: "扩展未连接" });
    }
  });
}

if (location.origin === "http://127.0.0.1:5174") {
  let running=false;
  document.addEventListener("click", async (event) => {
    const button = event.target.closest?.("button[data-interest-id],button[data-interest-batch]");
    if (!event.isTrusted || !button || button.disabled || running) return;
    const batch=button.hasAttribute("data-interest-batch");
    const mode=button.dataset.interestBatch;
    if(batch && !["selected","grade-s"].includes(mode)) return;
    const targets=batch?[...document.querySelectorAll(".ragent tbody tr")].filter(r=>mode==="grade-s" ? r.dataset.favoriteGrade==="S" : r.querySelector('input[type="checkbox"]:checked')).map(r=>r.querySelector("button[data-interest-id]:enabled")).filter(Boolean):[button];
    const jobs=new Map(targets.map(b=>[b.dataset.interestId,b.dataset.group]));
    if (!jobs.size || [...jobs.keys()].some(id=>!/^\d+$/.test(id)))return;
    const emit=detail=>window.dispatchEvent(new CustomEvent("offerflow-interest",{detail}));
    running=true;
    let saved=0;
    try {
      for(const [id,group] of jobs){
        emit({id,pending:true});
        try {
          const result=await chrome.runtime.sendMessage({type:"save-interest",id,group});
          emit({id,...result});
          if(result?.saved)saved++;
          else if(result?.error?.includes("当前任务"))break;
        } catch { emit({id,error:"请重载扩展并刷新页面"});break; }
      }
    } finally {
      running=false;
      if(batch)emit({summary:"已确认收藏 "+saved+" 个，未确认或未处理 "+(jobs.size-saved)+" 个"});
    }
  },true);
  document.documentElement.dataset.offerflowInterest = "3";
}

if(location.origin==="http://127.0.0.1:5174"&&window===window.top){
 document.documentElement.dataset.offerflowLinkedin='1.6.0'
 let current
 const emit=detail=>window.dispatchEvent(new CustomEvent('offerflow-li-result',{detail}))
 window.addEventListener('offerflow-li-stop',()=>{current?.disconnect();current=null})
 window.addEventListener('offerflow-li-start',e=>{
 if(!navigator.userActivation.isActive||current)return
 try{
 const port=chrome.runtime.connect({name:'linkedin-search'})
 current=port
 port.onDisconnect.addListener(()=>{if(current===port){current=null;emit({done:true,error:'插件断开，请重新加载插件并刷新页面'})}})
 port.onMessage.addListener(data=>{
 if(current!==port)return
 if(data.done){current=null;port.disconnect()}
 emit(data)
 })
 port.postMessage(Array.isArray(e.detail)?{known:e.detail}:e.detail)
 }catch{current=null;emit({done:true,error:'请刷新插件和页面'})}
 })
}

// Read-only journey import. No application commands on the development port.
if (window.top === window && ["http://127.0.0.1:5173","http://127.0.0.1:5174"].includes(location.origin)) {
  document.documentElement.dataset.offerflowRole = "read-v1";
  window.addEventListener("offerflow-role-read", async ({detail:id}) => {
    if (!navigator.userActivation.isActive || typeof id!=="string" || !/^\d+$/.test(id)) return;
    let result;
    try {
      result = await chrome.runtime.sendMessage({type:"history-check",id});
    } catch {}
    window.dispatchEvent(new CustomEvent("offerflow-role-result",{detail:{...(result||{error:"offline"}),id}}));
  });
}
