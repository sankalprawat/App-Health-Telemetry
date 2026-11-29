import { Code2 } from "lucide-react";
import { CodeBlock, Panel, PanelHeader } from "@/components/ui";
import { SDK_SNIPPETS } from "@/config/constants";

export function SdkQuickstartTab() {
  return (
    <Panel>
      <PanelHeader
        icon={<Code2 className="h-4 w-4 text-accent-primary" />}
        title="SDK Quickstart Snippets"
        subtitle="Zero-dependency push reporters with non-blocking RAM batch flushing"
      />
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-medium text-text-secondary">
            Next.js / Express (TypeScript)
          </p>
          <CodeBlock
            label="app/api/chat/route.ts"
            code={SDK_SNIPPETS.ts}
            maxHeightClass="max-h-80"
          />
        </div>
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-medium text-text-secondary">
            FastAPI (Python)
          </p>
          <CodeBlock
            label="main.py"
            code={SDK_SNIPPETS.py}
            maxHeightClass="max-h-80"
          />
        </div>
      </div>
    </Panel>
  );
}
