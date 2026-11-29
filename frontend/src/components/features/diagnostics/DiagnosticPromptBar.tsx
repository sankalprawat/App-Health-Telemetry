import type { FormEvent } from "react";
import { Search, Send } from "lucide-react";
import { Button, inputClassName } from "@/components/ui";
import { DIAGNOSTIC_QUICK_PROMPTS } from "@/config/constants";

interface DiagnosticPromptBarProps {
  question: string;
  running: boolean;
  onQuestionChange: (val: string) => void;
  onSubmit: (e: FormEvent) => void;
  onQuickPrompt: (prompt: string) => void;
}

export function DiagnosticPromptBar({
  question,
  running,
  onQuestionChange,
  onSubmit,
  onQuickPrompt,
}: DiagnosticPromptBarProps) {
  return (
    <div className="space-y-2.5">
      <form onSubmit={onSubmit} className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-text-muted" />
          <input
            type="text"
            aria-label="Ask a diagnostic question"
            value={question}
            onChange={(e) => onQuestionChange(e.target.value)}
            placeholder="Ask about regressions, e.g. 'Which commit correlates with /api/checkout 500s?'"
            className={`${inputClassName} h-9 pl-9`}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={running || !question.trim()}
        >
          <Send className="h-3.5 w-3.5" />
          Ask
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] text-text-muted">
          Quick prompts:
        </span>
        {DIAGNOSTIC_QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={running}
            onClick={() => onQuickPrompt(prompt)}
            className="cursor-pointer rounded-full border border-border-strong bg-bg-surface px-2.5 py-1 text-[11px] text-text-secondary transition-colors duration-150 hover:border-accent-primary hover:bg-[var(--nav-active-bg)] hover:text-accent-primary disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
