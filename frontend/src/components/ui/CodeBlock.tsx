"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export interface CodeBlockProps {
  code: string;
  label?: string;
  maxHeightClass?: string;
  highlightStackTrace?: boolean;
  className?: string;
}

function getStackLineClass(line: string, index: number): string {
  const trimmed = line.trim();
  if (
    index === 0 ||
    /^(Traceback|[A-Za-z0-9_.]*(Error|Exception):|Caused by:|HTTP\s+5\d\d)/.test(
      trimmed
    )
  ) {
    return "font-semibold text-[#FB7185]";
  }
  if (/^(File\s+"|at\s+)/.test(trimmed)) {
    return "text-[#A78BFA]";
  }
  if (/^\^+$|^~+\^?$/.test(trimmed)) {
    return "text-[#F59E42]";
  }
  return "text-[#E9E4F5]";
}

export function CodeBlock({
  code,
  label,
  maxHeightClass = "max-h-72",
  highlightStackTrace = false,
  className = "",
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  return (
    <div
      className={`overflow-hidden rounded-md border border-[var(--border-terminal)] bg-bg-terminal ${className}`}
    >
      <div className="flex items-center justify-between border-b border-[var(--border-terminal)] bg-[var(--bg-terminal-header)] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
          </span>
          {label && (
            <span className="font-mono text-[11px] font-medium text-[#A69BBF]">
              {label}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/10 px-2 py-1 text-[11px] font-medium text-[#F6F5FA] transition hover:bg-white/20"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[#4ADE80]" />
              <span className="text-[#4ADE80]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre
        className={`${maxHeightClass} overflow-auto p-3.5 font-mono text-[11.5px] leading-relaxed text-[#E9E4F5]`}
      >
        {highlightStackTrace
          ? code.split("\n").map((line, idx) => (
              <div
                key={idx}
                className={`min-h-[1.35em] ${getStackLineClass(line, idx)}`}
              >
                {line || " "}
              </div>
            ))
          : code}
      </pre>
    </div>
  );
}
