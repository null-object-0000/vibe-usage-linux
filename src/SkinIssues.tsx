import { useState } from "react";

const titles = {
  script: "脚本错误",
  policy: "CSP 拦截",
  navigation: "导航被拦截",
  load: "加载失败",
  timeout: "加载超时",
  action: "动作不可用",
};
export type Issue = {
  kind: keyof typeof titles;
  detail: string;
  line?: number;
};

export function appendIssue(list: Issue[], issue: Issue) {
  const prev = list.at(-1);
  if (
    prev &&
    prev.kind === issue.kind &&
    prev.line === issue.line &&
    prev.detail === issue.detail
  )
    return list;
  return [...list.slice(-99), issue];
}
export function issueLabel(issue: Issue) {
  return (
    titles[issue.kind] +
    (issue.line ? "　预览 HTML · 第 " + issue.line + " 行" : "")
  );
}
export function SkinIssues({
  items,
  height,
}: {
  items: Issue[];
  height: number;
}) {
  const [copy, setCopy] = useState("复制报错");
  async function send() {
    const text = items.map(issueLabel).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopy("已复制");
    } catch {
      const field = document.createElement("textarea");
      field.style.position = "fixed";
      field.style.opacity = "0";
      field.value = text;
      document.body.append(field);
      field.select();
      try {
        setCopy(document.execCommand("copy") ? "已复制" : "复制失败");
      } catch {
        setCopy("复制失败");
      } finally {
        field.remove();
      }
    }
  }
  return (
    <div className="skin-issues" style={{ height }}>
      <div className="row">
        <strong>报错</strong>
        <button onClick={send} onBlur={() => setCopy("复制报错")}>
          {copy}
        </button>
      </div>
      <div role="log">
        {items.map((item, i) => (
          <div key={i}>
            <span aria-hidden="true">⚠</span>
            <div>
              {issueLabel(item)}
              {item.kind === "script" && !item.line ? "　位置未知" : ""}
              {item.detail && <small>{item.detail}</small>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Installed before any skin script. Never include raw details in the copy label.
export const previewScript = `
 const report=(kind,detail,line)=>parent.postMessage({skinIssue:true,kind,detail:typeof detail==="string"?detail.slice(0,4096):"",line},"*");
 addEventListener("error",e=>{
   if(!e.isTrusted)return;
   if(e instanceof ErrorEvent)report("script",e.message,e.filename===location.href?e.lineno:undefined);
   else if(e.target instanceof Element)report("load",e.target.tagName);
 },true);
 addEventListener("unhandledrejection",e=>{if(e.isTrusted)report("script",e.reason?.message||"异步任务失败")});
 addEventListener("securitypolicyviolation",e=>{if(e.isTrusted)report("policy",e.effectiveDirective,e.sourceFile===location.href?e.lineNumber:undefined)});
`;

export const navigationGuard = `
 addEventListener("click",e=>{
  const a=e.target instanceof Element && e.target.closest("a[href],area[href]");
  if(!a||a.getAttribute("href").startsWith("#")||e.defaultPrevented)return;
  e.preventDefault();
  if(typeof report==="function")report("navigation","仅允许页面内跳转");
 });
`;
