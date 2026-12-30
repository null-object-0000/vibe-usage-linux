import { it, expect } from "vitest";
import { appendIssue, issueLabel, type Issue } from "./SkinIssues";
it("deduplicates consecutive errors and keeps the latest 100", () => {
  let items: Issue[] = [];
  for (let i = 0; i <= 100; i++) {
    const issue: Issue = { kind: "script", detail: "private", line: i + 1 };
    items = appendIssue(appendIssue(items, issue), issue);
  }
  expect(items.length).toBe(100);
  expect(issueLabel(items[0])).toBe("脚本错误　预览 HTML · 第 2 行");
  expect(
    issueLabel({ kind: "policy", detail: "https://example.invalid/secret" }),
  ).toBe("CSP 拦截");
});
