import { useState, type FormEvent } from "react";
import { Send, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageLoader } from "./PageLoader";
import { askObservatoryCopilot } from "../ai/observatoryCopilotServer";
import type { CopilotAction, CopilotContextSnapshot } from "../ai/copilotTypes";
import {
  getExplorerSession,
  patchExplorerSession,
  type CopilotTurnRecord,
} from "../session/explorerSession";

export function CopilotDrawer({
  context,
  onExecuteAction,
  onClose,
}: {
  context: CopilotContextSnapshot;
  onExecuteAction: (action: CopilotAction) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([
    "Fly to the closest black hole",
    "Point Earth sky at Andromeda",
    "Simulate low gravity in Cosmic Mix",
    "Open Sky Analyzer plate solver",
  ]);
  const [turns, setTurns] = useState<CopilotTurnRecord[]>(() => getExplorerSession().copilotTurns);

  function appendTurn(turn: CopilotTurnRecord) {
    setTurns((prev) => {
      const next = [...prev, turn];
      patchExplorerSession({ copilotTurns: next });
      return next;
    });
  }

  async function sendPrompt(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    setInput("");
    appendTurn({ id: `u-${Date.now()}`, role: "user", text: clean });
    setBusy(true);

    try {
      const reply = await askObservatoryCopilot({
        data: { prompt: clean, context },
      });
      appendTurn({
        id: `a-${Date.now()}`,
        role: "assistant",
        text: reply.answer,
        source: reply.source,
        ...(reply.action ? { actionType: reply.action.type } : {}),
      });
      if (reply.suggestedPrompts.length > 0) setSuggestions(reply.suggestedPrompts);
      if (reply.action) onExecuteAction(reply.action);
    } catch {
      appendTurn({
        id: `e-${Date.now()}`,
        role: "assistant",
        text: "Could not complete request right now—try a navigation prompt like \"Fly to Saturn\" or \"Open Cosmic Mix\".",
      });
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt(input);
  }

  return (
    <aside
      aria-label="COSMO AI Copilot"
      className="catalog-panel fixed inset-x-3 bottom-16 top-[68px] z-30 flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0c10]/95 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:bottom-16 sm:right-5 sm:top-[72px] sm:w-[392px]"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-4 py-3.5">
        <div>
          <p className="font-display text-sm font-semibold text-white">Observatory Copilot</p>
          <p className="font-mono text-[10px] text-zinc-500">
            Navigation & Physics Control
          </p>
        </div>
        <button
          type="button"
          aria-label="Close AI Copilot"
          onClick={onClose}
          className="grid size-7 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
        {turns.map((turn) => (
          <div key={turn.id} className={`flex flex-col ${turn.role === "user" ? "items-end" : "items-start"}`}>
            <div
              className={`max-w-[90%] rounded-lg px-3 py-2 text-xs leading-5 ${
                turn.role === "user"
                  ? "bg-white/[0.12] text-white"
                  : "border border-white/[0.08] bg-white/[0.03] text-zinc-300"
              }`}
            >
              {turn.text}
            </div>
            {turn.source ? (
              <div className="mt-1 flex items-center gap-2 font-mono text-[9.5px] text-zinc-500">
                <span>{turn.source === "lovable-gateway" ? "AI Model" : "Local Intent"}</span>
                {turn.actionType ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-zinc-300">Executed: {turn.actionType}</span>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
        {busy ? <PageLoader compact label="Computing response..." /> : null}
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/[0.07] p-3">
        <div className="flex flex-wrap gap-1">
          {suggestions.slice(0, 3).map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => void sendPrompt(s)}
              className="rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-1 text-[10px] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-zinc-100 disabled:opacity-50"
            >
              <span className="block max-w-[175px] truncate">{s}</span>
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="flex gap-1.5">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask or say 'Fly to Gaia BH1'..."
            aria-label="Prompt observatory AI copilot"
            className="h-9 border-white/[0.1] bg-white/[0.03] text-xs text-zinc-100 placeholder:text-zinc-500"
          />
          <Button
            type="submit"
            size="icon"
            disabled={busy || !input.trim()}
            aria-label="Send prompt"
            className="size-9 shrink-0 bg-zinc-100 text-zinc-950 hover:bg-white"
          >
            <Send className="size-3.5" />
          </Button>
        </form>
      </div>
    </aside>
  );
}
