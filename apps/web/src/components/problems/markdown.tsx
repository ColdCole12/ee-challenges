import "katex/dist/katex.min.css";
import type { Components } from "react-markdown";
import Markdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

/*
 * Problem statements: GitHub-flavored Markdown plus $inline$ and $$display$$
 * math, rendered on the server. Raw HTML in the Markdown is not rendered
 * (react-markdown's default), so a statement can't inject markup.
 */

const components: Components = {
  h1: ({ children }) => <h2 className="mt-10 text-title-2-semibold text-text-primary first:mt-0">{children}</h2>,
  h2: ({ children }) => <h2 className="mt-10 text-title-2-semibold text-text-primary first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-8 text-title-3-semibold text-text-primary">{children}</h3>,
  p: ({ children }) => <p className="mt-4 text-body-regular text-text-secondary text-pretty first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="mt-4 list-disc space-y-2 ps-5 marker:text-text-tertiary">{children}</ul>,
  ol: ({ children }) => <ol className="mt-4 list-decimal space-y-2 ps-5 marker:text-text-tertiary">{children}</ol>,
  li: ({ children }) => <li className="text-body-regular text-text-secondary ps-1">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-text-primary">{children}</strong>,
  a: ({ href, children }) => {
    const external = href?.startsWith("http");
    return (
      <a
        href={href}
        className="text-signal underline decoration-signal/40 underline-offset-2 hover:decoration-signal"
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {children}
      </a>
    );
  },
  code: ({ children }) => (
    <code className="rounded-md bg-background-tertiary-default px-1.5 py-0.5 font-mono text-text-primary">{children}</code>
  ),
  pre: ({ children }) => (
    <pre
      tabIndex={0}
      className="mt-4 overflow-x-auto rounded-2xl border border-border-button-default bg-background-secondary-default p-4 font-mono text-body-2-regular text-text-primary [&_code]:bg-transparent [&_code]:p-0"
    >
      {children}
    </pre>
  ),
  blockquote: ({ children }) => <blockquote className="mt-4 border-s-2 border-signal/50 ps-4 [&>p]:mt-2">{children}</blockquote>,
  table: ({ children }) => (
    <div className="mt-4 overflow-x-auto">
      <table className="bui-table bui-table-sm">{children}</table>
    </div>
  ),
  hr: () => <hr className="my-8 border-separator-border" />,
};

export function ProblemMarkdown({ children }: { children: string }) {
  return (
    <div className="problem-statement">
      <Markdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
        {children}
      </Markdown>
    </div>
  );
}
