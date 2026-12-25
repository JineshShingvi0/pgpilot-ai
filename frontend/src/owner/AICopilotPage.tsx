import { useEffect, useState, type FormEvent } from "react";
import { Bot, Database, Send, Sparkles } from "lucide-react";

import { ApiError, apiRequest } from "../shared/api";
import type { AIQueryResponse } from "../shared/types";
import { ToastBanner, formatDate } from "../shared/ui";

interface CopilotTurn {
  question: string;
  response: AIQueryResponse;
}

export function AICopilotPage() {
  const [question, setQuestion] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<CopilotTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ suggestions: string[] }>("/api/ai/suggestions")
      .then((res) => setSuggestions(res.suggestions))
      .catch(() => {});
  }, []);

  async function askQuestion(promptText: string) {
    const clean = promptText.trim();
    if (clean.length < 3) return;
    setLoading(true);
    setError(null);
    try {
      const response = await apiRequest<AIQueryResponse>("/api/ai/query", {
        method: "POST",
        body: { question: clean },
      });
      setHistory((prev) => [{ question: clean, response }, ...prev]);
      setQuestion("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "AI Copilot query failed");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void askQuestion(question);
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#2BE39B]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Read-Only SQL Grounded AI</span>
        </div>
        <h1 className="mt-1 text-2xl font-extrabold text-[#F4F5F7]">AI Operations Copilot</h1>
        <p className="mt-1 text-xs text-[#8A909E]">
          Every answer is computed strictly from live PostgreSQL queries scoped to your portfolio.
        </p>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {/* Prompt Input Card */}
      <section className="rounded-2xl border border-[#8B7CFF]/30 bg-[#11131A] p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            required
            minLength={3}
            maxLength={600}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about upcoming vacancies by area, overdue rent, or high-complaint rooms..."
            className="flex-1 rounded-full border border-white/[0.1] bg-[#171A23] px-5 py-3 text-sm text-[#F4F5F7] placeholder:text-[#8A909E] focus:border-[#2BE39B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40 focus-visible:ring-2 focus-visible:ring-[#2BE39B]/40"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#2BE39B] px-6 py-3 text-sm font-bold text-[#090A0E] transition hover:bg-[#52F27A] disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>{loading ? "Querying DB..." : "Ask Copilot"}</span>
          </button>
        </form>

        {suggestions.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={loading}
                onClick={() => void askQuestion(s)}
                className="rounded-full border border-white/[0.1] bg-[#171A23] px-3.5 py-1.5 text-xs text-[#F4F5F7] transition hover:border-[#2BE39B]/50 hover:text-[#2BE39B]"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Grounded Answer Stream */}
      <div className="space-y-5">
        {history.map((turn, idx) => (
          <article
            key={idx}
            className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-6 shadow-sm"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-[#2BE39B]">
              Your Question
            </p>
            <h2 className="mt-1 text-base font-bold text-[#F4F5F7]">{turn.question}</h2>

            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[#171A23] p-4">
              <div className="mt-0.5 rounded-xl bg-[#14211D] p-2 text-[#2BE39B]">
                <Bot className="h-4 w-4" />
              </div>
              <p className="text-sm leading-relaxed text-[#F4F5F7]">{turn.response.answer}</p>
            </div>

            {/* Grounded Live SQL Evidence */}
            <div className="mt-5 border-t border-white/[0.08] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B4BAC6]">
                  <Database className="h-3.5 w-3.5 text-[#2BE39B]" />
                  <span>Grounded SQL Datasets</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {turn.response.queries_executed.map((qName) => (
                    <span
                      key={qName}
                      className="rounded-full bg-[#2BE39B]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#2BE39B]"
                    >
                      {qName}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-3 space-y-3">
                {Object.entries(turn.response.grounded_data).map(([datasetName, rows]) => {
                  const rowList = Array.isArray(rows)
                    ? (rows as Record<string, unknown>[])
                    : [];
                  const cols = rowList.length > 0 ? Object.keys(rowList[0]) : [];
                  return (
                    <div
                      key={datasetName}
                      className="rounded-2xl border border-white/[0.08] bg-[#171A23] p-4"
                    >
                      <p className="font-mono text-xs font-bold text-[#F4F5F7]">
                        {datasetName} ({rowList.length} row{rowList.length === 1 ? "" : "s"})
                      </p>
                      {rowList.length === 0 ? (
                        <p className="mt-1 text-xs text-[#8A909E]">No matching records.</p>
                      ) : (
                        <div className="mt-2 overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-white/[0.08] text-[#8A909E]">
                                {cols.map((c) => (
                                  <th key={c} className="pb-1.5 pr-3 font-semibold">
                                    {c}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.06]">
                              {rowList.slice(0, 15).map((r, rIdx) => (
                                <tr key={rIdx}>
                                  {cols.map((c) => (
                                    <td key={c} className="py-1.5 pr-3 font-mono text-[#F4F5F7]">
                                      {r[c] === null || r[c] === undefined ? "—" : String(r[c])}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="mt-3 text-right text-[11px] text-[#8A909E]">
                Generated {formatDate(turn.response.generated_at)}
              </p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
