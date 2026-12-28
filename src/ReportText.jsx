import React from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";

const components = {
  h1: "h4",
  h2: "h4",
  h3: "h5",
  h4: "h5",
  img: ({ alt }) => alt || null,
  a: ({ href, children }) =>
    /^https?:\/\//i.test(href || "") ? (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
  table: ({ children }) => (
    <div
      className="reportTable"
      tabIndex={0}
      role="region"
      aria-label="数据表格"
    >
      <table>{children}</table>
    </div>
  ),
};
const plugins = [gfm];
export function ReportText({ children, className = "" }) {
  if (!children) return null;
  const md = children
    .replace(/\r\n?/g, "\n")
    .replace(/^【([^】\n]{1,30})】[ \t]*$/gm, "#### $1")
    .replace(/^【([^】\n]{1,30})】(.+)$/gm, "**$1**　$2")
    .replace(/^([ \t]*)(\d{1,3})[、．）][ \t]*/gm, "$1$2. ")
    .replace(/^([ \t]*)[•●][ \t]*/gm, "$1- ")
    .replace(
      /^(?![ \t]*\|)([^\n]+)\n(?=\|[^\n]+\|\s*\n\|[ :|-]+\|)/gm,
      "$1\n\n",
    );
  return (
    <div className={"reportText " + className}>
      <Markdown skipHtml remarkPlugins={plugins} components={components}>
        {md}
      </Markdown>
    </div>
  );
}
