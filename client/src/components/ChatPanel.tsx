import { useState, useRef, useEffect, type FormEvent } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Sparkles, Square, Trash2, Send } from "lucide-react";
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

  const conversationArea = (
    <>
      <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-xl bg-teal-soft/50 border border-teal/20 p-3 text-xs text-navy leading-relaxed">
              <p className="font-semibold text-teal mb-0.5">How can I help?</p>
              <p className="text-navy-soft">
                Ask about RentProof or your {tenancyId ? "current tenancy, next step, and deposit balance" : "tenancies"}.
                Read-only &amp; not legal advice.
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-navy-soft/70">
                Suggested questions
              </p>
              {suggestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void askQuestion(q)}
                  className="w-full text-left text-xs font-medium text-navy bg-bg hover:bg-teal-soft/60 hover:text-teal border border-navy/10 rounded-xl px-3 py-2.5 transition-colors leading-snug"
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
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-line leading-relaxed shadow-2xs ${
                msg.role === "user"
                  ? "bg-teal text-white rounded-br-sm"
                  : "bg-bg text-navy border border-navy/10 rounded-bl-sm"
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-bg border border-navy/10 rounded-2xl px-3.5 py-2 text-xs text-navy-soft animate-pulse">
              Thinking…
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="p-3 border-t border-navy/10 bg-white space-y-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about your tenancy…"
          aria-label="Ask RentProof Assistant"
          className="w-full rounded-xl border border-navy/15 px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-1">
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal text-white text-xs font-semibold px-3.5 py-2 hover:bg-teal/90 disabled:opacity-50 transition-colors"
            >
              <Send size={12} /> Ask
            </button>
            <button
              type="button"
              onClick={stop}
              disabled={!loading}
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-coral/35 text-coral text-xs font-semibold px-3 py-2 hover:bg-coral-soft disabled:opacity-40 transition-colors"
            >
              <Square size={11} /> Stop
            </button>
          </div>
          <button
            type="button"
            onClick={clear}
            disabled={messages.length === 0 && !loading}
            className="inline-flex items-center gap-1 rounded-xl border border-navy/15 bg-white px-2.5 py-2 text-xs font-semibold text-navy-soft hover:text-coral hover:border-coral/40 disabled:opacity-40 transition-colors shrink-0"
            title="Clear chat"
          >
            <Trash2 size={12} /> Clear chat
          </button>
        </div>
      </form>
    </>
  );

  // Desktop & Tablet right-side SaaS slide-over drawer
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
              className="fixed inset-0 bg-navy/25 backdrop-blur-[1px] z-40"
            />
            <motion.aside
              initial={{ x: 390 }}
              animate={{ x: 0 }}
              exit={{ x: 390 }}
              transition={{ duration: 0.24, ease: "easeOut" }}
              aria-label="RentProof AI Assistant"
              className="fixed top-0 right-0 bottom-0 w-full max-w-[380px] bg-white border-l border-navy/10 z-50 flex flex-col shadow-2xl"
            >
              <div className="px-4 py-3.5 border-b border-navy/10 flex items-center justify-between bg-navy text-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-white/10 text-gold grid place-items-center shrink-0">
                    <Sparkles size={16} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display font-semibold text-sm truncate">AI Assistant</h3>
                    <p className="text-[11px] text-white/70 truncate">Read-only · Not legal advice</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Chat Assistant"
                  className="rounded-lg p-1.5 text-white/75 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
              {conversationArea}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    );
  }

  if (variant === "desktop") {
    return (
      <div
        data-testid="desktop-left-chat"
        className="flex flex-col flex-1 min-h-0 rounded-2xl border border-navy/10 bg-white overflow-hidden shadow-xs"
      >
        {conversationArea}
      </div>
    );
  }

  // Mobile floating pill + bottom sheet
  return (
    <>
      {!mobileOpen && (
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open Chat Assistant"
          data-testid="mobile-chat-fab"
          className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-navy text-white pl-3 pr-3.5 py-2.5 shadow-lg ring-1 ring-white/15"
        >
          <Sparkles size={15} className="text-gold shrink-0" />
          <span className="text-xs font-semibold">AI Help</span>
        </button>
      )}

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy/60 z-50 flex items-end"
            onClick={() => setMobileOpen(false)}
          >
            <motion.div
              initial={{ y: 360 }}
              animate={{ y: 0 }}
              exit={{ y: 360 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full h-[80vh] rounded-t-2xl flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="px-4 py-3 bg-navy text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-gold" />
                  <div>
                    <span className="font-display font-semibold text-sm block leading-tight">AI Assistant</span>
                    <span className="text-[10px] text-white/70 block">Read-only · Not legal advice</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close Chat Assistant"
                  className="rounded-lg p-1.5 text-white/80 hover:text-white hover:bg-white/10"
                >
                  <X size={18} />
                </button>
              </div>
              {conversationArea}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
