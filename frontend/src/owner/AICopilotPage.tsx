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
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#C85A32]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Read-Only SQL Grounded AI</span>
        </div>
        <h1 className="mt-1 text-2xl font-extrabold text-[#171A18]">AI Operations Copilot</h1>
        <p className="mt-1 text-xs text-[#6B7069]">
          Every answer is computed strictly from live PostgreSQL queries scoped to your portfolio.
        </p>
      </div>

      <ToastBanner message={error} onDismiss={() => setError(null)} />

      {/* Prompt Input Card */}
      <section className="rounded-3xl border border-[#DFD7C8] bg-[#14211D] p-6 text-[#F6F3EC]">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            required
            minLength={3}
            maxLength={600}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about upcoming vacancies by area, overdue rent, or high-complaint rooms..."
            className="flex-1 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white placeholder-[#98A69F] outline-none focus:border-[#E37C54]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#C85A32] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#AE4A26] disabled:opacity-60"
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
                className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-[#DDE3DF] transition hover:border-[#E37C54] hover:bg-white/10"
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
            className="rounded-3xl border border-[#E4DDD0] bg-[#FFFDF9] p-6 shadow-sm"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-[#C85A32]">
              Your Question
            </p>
            <h2 className="mt-1 text-base font-bold text-[#171A18]">{turn.question}</h2>

            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[#F6F3EC] p-4">
              <div className="mt-0.5 rounded-xl bg-[#14211D] p-2 text-[#E37C54]">
                <Bot className="h-4 w-4" />
              </div>
              <p className="text-sm leading-relaxed text-[#171A18]">{turn.response.answer}</p>
            </div>

            {/* Grounded Live SQL Evidence */}
            <div className="mt-5 border-t border-[#EAE3D7] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#525852]">
                  <Database className="h-3.5 w-3.5 text-[#1E7A56]" />
                  <span>Grounded SQL Datasets</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {turn.response.queries_executed.map((qName) => (
                    <span
                      key={qName}
                      className="rounded-full bg-[#E7F4ED] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#156243]"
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
                      className="rounded-2xl border border-[#E4DDD0] bg-[#FBF9F4] p-4"
                    >
                      <p className="font-mono text-xs font-bold text-[#171A18]">
                        {datasetName} ({rowList.length} row{rowList.length === 1 ? "" : "s"})
                      </p>
                      {rowList.length === 0 ? (
                        <p className="mt-1 text-xs text-[#6B7069]">No matching records.</p>
                      ) : (
                        <div className="mt-2 overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-[#E4DDD0] text-[#6B7069]">
                                {cols.map((c) => (
                                  <th key={c} className="pb-1.5 pr-3 font-semibold">
                                    {c}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EFE9DE]">
                              {rowList.slice(0, 15).map((r, rIdx) => (
                                <tr key={rIdx}>
                                  {cols.map((c) => (
                                    <td key={c} className="py-1.5 pr-3 font-mono text-[#171A18]">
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

              <p className="mt-3 text-right text-[11px] text-[#6B7069]">
                Generated {formatDate(turn.response.generated_at)}
              </p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
