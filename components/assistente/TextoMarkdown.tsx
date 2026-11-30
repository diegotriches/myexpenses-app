"use client";

import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Estilos de cada elemento (o projeto não usa o plugin de tipografia do Tailwind).
// Tabelas rolam na horizontal dentro da mensagem, sem alargar o painel.
const COMPONENTES: Components = {
  p: ({ children }) => <p className="leading-relaxed [&:not(:first-child)]:mt-2">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-gray-900 dark:text-white">{children}</strong>,
  h1: ({ children }) => <p className="mt-2 font-semibold">{children}</p>,
  h2: ({ children }) => <p className="mt-2 font-semibold">{children}</p>,
  h3: ({ children }) => <p className="mt-2 font-semibold">{children}</p>,
  table: ({ children }) => (
    <div className="mt-2 overflow-x-auto rounded-md border border-gray-200 dark:border-gray-700">
      <table className="w-full text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-gray-50 dark:bg-gray-800/60">{children}</thead>,
  th: ({ children }) => <th className="px-2.5 py-1.5 text-left font-semibold whitespace-nowrap">{children}</th>,
  td: ({ children }) => <td className="border-t border-gray-200 px-2.5 py-1.5 whitespace-nowrap dark:border-gray-700">{children}</td>,
  code: ({ children }) => <code className="rounded bg-gray-200 px-1 py-0.5 text-xs dark:bg-gray-700">{children}</code>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline dark:text-blue-400">{children}</a>
  ),
};

/** Texto do assistente em Markdown (negrito, listas, tabelas). HTML e imagens não passam. */
export default function TextoMarkdown({ texto }: { texto: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTES} disallowedElements={["img"]}>
      {texto}
    </Markdown>
  );
}
