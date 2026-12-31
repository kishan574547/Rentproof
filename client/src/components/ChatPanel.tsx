import { useState, useRef, useEffect, type FormEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MessageSquare, X, Sparkles, Square, Trash2, Send } from "lucide-react";
import { api, ApiClientError } from "../lib/api";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

const TENANCY_SUGGESTIONS = [
  "What step am I on and whose turn is next?",
  "What is my current deposit balance?",
  "What deductions were proposed?",
  "How does move-out comparison work?",
];

const GENERAL_SUGGESTIONS = [
  "How does RentProof work?",
  "What is my tenancy status and next step?",
  "How does the move-in lock protect both sides?",
  "Does RentProof transfer money or give legal advice?",
];

export function useChatController(tenancyId?: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const askQuestion = async (rawText: string) => {
    const content = rawText.trim();
    if (!content || loading) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      content,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const endpoint = tenancyId ? `/tenancies/${tenancyId}/chat` : "/chat";
      const response = await api<{ message: string }>(endpoint, {
        method: "POST",
        body: { message: content },
        signal: controller.signal,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-a`,
          role: "assistant",
          content: response.message,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-s`,
            role: "assistant",
            content: "Stopped.",
            timestamp: new Date().toISOString(),
          },
        ]);
      } else {
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Sorry, I couldn't answer right now. Please try again.";
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-e`,
            role: "assistant",
            content: msg,
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  };

  const stop = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  const clear = () => {
    stop();
    setMessages([]);
  };

  return {
    messages,
    input,
    setInput,
    loading,
    suggestions: tenancyId ? TENANCY_SUGGESTIONS : GENERAL_SUGGESTIONS,
    askQuestion,
    stop,
    clear,
  };
}

interface ChatPanelProps {
  variant: "desktop" | "mobile" | "drawer";
  tenancyId?: string;
  controller: ReturnType<typeof useChatController>;
  open?: boolean;
  onClose?: () => void;
}

export default function ChatPanel({ variant, tenancyId, controller, open, onClose }: ChatPanelProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const { messages, input, setInput, loading, suggestions, askQuestion, stop, clear } = controller;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, mobileOpen, open]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void askQuestion(input);
  };

  const chatBody = (
    <>
      <div className="px-3.5 py-2.5 border-b border-navy/10 flex items-center justify-between gap-2 bg-bg/60">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={16} className="text-gold shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display font-semibold text-xs text-navy truncate">Chat Assistant</h3>
            <p className="text-[10px] text-navy-soft/70 truncate">Read-only · Not legal advice</p>
          </div>
        </div>
        <button
          type="button"
          onClick={clear}
          disabled={messages.length === 0 && !loading}
          className="inline-flex items-center gap-1 rounded-lg border border-navy/15 bg-white px-2 py-1 text-[11px] font-semibold text-navy-soft hover:text-coral hover:border-coral/40 disabled:opacity-40 transition-colors shrink-0"
        >
          <Trash2 size={11} /> Clear chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-0">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-navy-soft">
              Ask about RentProof or your {tenancyId ? "current tenancy" : "tenancies"}:
            </p>
            <div className="space-y-1.5">
              {suggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void askQuestion(q)}
                  className="w-full text-left text-xs text-navy bg-navy/5 hover:bg-teal-soft/60 hover:text-teal rounded-lg px-2.5 py-2 transition-colors leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-3 py-2 text-xs whitespace-pre-line leading-relaxed ${
                msg.role === "user"
                  ? "bg-teal text-white"
                  : "bg-navy/5 text-navy border border-navy/10"
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-navy/5 border border-navy/10 rounded-xl px-3 py-2 text-xs text-navy-soft">
              Thinking…
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="p-2.5 border-t border-navy/10 bg-white space-y-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question…"
          aria-label="Ask RentProof Assistant"
          className="w-full rounded-lg border border-navy/15 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-teal"
        />
        <div className="flex items-center gap-1.5">
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-teal text-white text-xs font-semibold px-3 py-1.5 hover:bg-teal/90 disabled:opacity-50 transition-colors"
          >
            <Send size={12} /> Ask
          </button>
          <button
            type="button"
            onClick={stop}
            disabled={!loading}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-coral/40 text-coral text-xs font-semibold px-3 py-1.5 hover:bg-coral-soft disabled:opacity-40 transition-colors"
          >
            <Square size={11} /> Stop
          </button>
        </div>
      </form>
    </>
  );

  // Desktop drawer variant - slides in from left beside menu
  if (variant === "drawer") {
    return (
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-navy/30 z-40"
            />
            <motion.div
              initial={{ x: -320 }}
              animate={{ x: 0 }}
              exit={{ x: -320 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="fixed top-0 left-48 lg:left-64 bottom-0 w-80 bg-white border-r border-navy/10 z-50 flex flex-col shadow-2xl"
            >
              <div className="px-4 py-3 border-b border-navy/10 flex items-center justify-between bg-bg/60">
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-gold" />
                  <h3 className="font-display font-semibold text-sm text-navy">Chat Assistant</h3>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="text-navy-soft hover:text-navy transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 overflow-hidden flex flex-col">
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {messages.length === 0 && (
                    <div className="space-y-2">
                      <p className="text-xs text-navy-soft">
                        Ask about RentProof or your {tenancyId ? "current tenancy" : "tenancies"}:
                      </p>
                      <div className="space-y-1.5">
                        {suggestions.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void askQuestion(q)}
                            className="w-full text-left text-xs text-navy bg-navy/5 hover:bg-teal-soft/60 hover:text-teal rounded-lg px-2.5 py-2 transition-colors leading-snug"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl px-3 py-2 text-xs whitespace-pre-line leading-relaxed ${
                          msg.role === "user"
                            ? "bg-teal text-white"
                            : "bg-navy/5 text-navy border border-navy/10"
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="flex justify-start">
                      <div className="bg-navy/5 border border-navy/10 rounded-xl px-3 py-2 text-xs text-navy-soft">
                        Thinking…
                      </div>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>

                <form onSubmit={onSubmit} className="p-2.5 border-t border-navy/10 bg-white space-y-2">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a question…"
                    aria-label="Ask RentProof Assistant"
                    className="w-full rounded-lg border border-navy/15 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-teal"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="submit"
                      disabled={!input.trim() || loading}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-teal text-white text-xs font-semibold px-3 py-1.5 hover:bg-teal/90 disabled:opacity-50 transition-colors"
                    >
                      <Send size={12} /> Ask
                    </button>
                    <button
                      type="button"
                      onClick={stop}
                      disabled={!loading}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-coral/40 text-coral text-xs font-semibold px-3 py-1.5 hover:bg-coral-soft disabled:opacity-40 transition-colors"
                    >
                      <Square size={11} /> Stop
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    );
  }

  // Desktop variant (legacy - no longer used but kept for compatibility)
  if (variant === "desktop") {
    return (
      <div
        data-testid="desktop-left-chat"
        className="flex flex-col flex-1 min-h-0 rounded-2xl border border-navy/10 bg-white overflow-hidden shadow-xs"
      >
        {chatBody}
      </div>
    );
  }

  // Mobile variant
  return (
    <>
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open Chat Assistant"
        data-testid="mobile-chat-fab"
        className="fixed bottom-20 right-4 w-13 h-13 rounded-full bg-navy text-gold shadow-lg flex items-center justify-center z-30 border-2 border-gold/40"
      >
        <MessageSquare size={22} />
      </button>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy/75 z-50 flex items-end"
          >
            <motion.div
              initial={{ y: 320 }}
              animate={{ y: 0 }}
              exit={{ y: 320 }}
              transition={{ duration: 0.22 }}
              className="bg-white w-full h-[82vh] rounded-t-2xl flex flex-col overflow-hidden"
            >
              <div className="px-4 py-2.5 bg-navy text-white flex items-center justify-between">
                <span className="font-display font-semibold text-sm">RentProof Assistant</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close Chat Assistant"
                  className="text-white/80 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
              {chatBody}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
