import { useState } from "react";
import { prepareDirectBatch, applyDirectBatch } from "./directBatch";
import { Modal, Button } from "./components";

export default function DirectBatch({state, mutate, notify}) {
  const [batch, show] = useState(null);
  const [busy, setBusy] = useState(false);
  async function read(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 32 * 1024 * 1024) throw Error("文件超过 32 MB");
      const data = JSON.parse(await file.text());
      show({data, rows:prepareDirectBatch(state, data)});
    } catch (e) {
      notify(e.name === "ZodError" ? "岗位或附件格式无效" : e.message, true);
    }
  }
  async function save() {
    setBusy(true);
    try {
      await mutate(s => applyDirectBatch(s, prepareDirectBatch(s, batch.data)));
      show(null);
      const updates = batch.data.items.filter(item => item.update).length;
      notify("已保存到本机 · 新增 " + (batch.rows.length - updates) + " · 更新 " + updates + "。没有向企业发送申请。");
    } catch(e) {
      notify(e.message, true);
    } finally { setBusy(false); }
  }
  return <>
    <label style={{cursor:"pointer",color:"var(--brand)",fontSize:13}}>
      导入岗位草稿
      <input type="file" accept=".json" aria-label="导入岗位草稿" onChange={read}
        style={{position:"absolute",width:1,height:1,opacity:0}} />
    </label>
    {batch && <Modal title="核对日本官网岗位" onClose={() => !busy && show(null)}>
      <div className="editor-body">
        <p>新增 {batch.data.items.filter(x=>!x.update).length} 个岗位，更新 {batch.data.items.filter(x=>x.update).length} 份草稿。仅保存在本机。</p>
        {batch.rows.map((r,i) => <details key={r.id}>
          <summary>{batch.data.items[i].update ? "更新" : "新增"} · {r.company} · {r.role} · {r.direct_draft?.files.length || 0} 份附件</summary>
          <p>{r.job_link}</p><p>{r.next_action}</p><p>{r.direct_question}</p>
          <p style={{whiteSpace:"pre-wrap"}}>{r.notes}</p>
          <p style={{whiteSpace:"pre-wrap"}}>{r.direct_draft?.motivation}</p>
          <p style={{whiteSpace:"pre-wrap"}}>{r.direct_draft?.answers}</p>
          <p>{r.direct_draft?.files.map(f=>f.name).join(" · ")}</p>
        </details>)}
        <Button onClick={save} disabled={busy}>确认保存到本机</Button>
      </div>
    </Modal>}
  </>;
}
