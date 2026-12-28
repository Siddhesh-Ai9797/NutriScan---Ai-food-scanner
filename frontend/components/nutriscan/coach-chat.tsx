"use client"

import { useState, useRef, useEffect } from "react"
import { ArrowUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStore } from "@/lib/store"
import { askCoach } from "@/lib/api"
import { addCoachMessage, clearCoachChat, openCoachChat, useCoachChat } from "@/lib/coach-history"

const QUICK_QUESTIONS = [
  "What should I eat for dinner?",
  "Am I hitting my protein goal?",
  "How many calories do I have left?",
  "Should I eat more today?",
]

/** The coach marks bold words as **word**. */
function BoldText({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : part,
  )
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

export function CoachChat({ uid, userName }: { uid: string; userName: string }) {
  const { mealsToday, profile } = useStore()
  const { messages, waiting }    = useCoachChat()
  const [input, setInput] = useState("")
  const listRef           = useRef<HTMLDivElement>(null)

  useEffect(() => openCoachChat(uid), [uid])

  useEffect(() => {
    // Scroll only the chat box. scrollIntoView would also move the whole page.
    const list = listRef.current
    list?.scrollTo({ top: messages.length ? list.scrollHeight : 0 })
  }, [messages, waiting])

  async function send(text: string) {
    if (!text.trim() || waiting) return
    // Recent turns so follow-up questions make sense.
    const history = messages.filter((m) => !m.failed).slice(-10)
    addCoachMessage(uid, { role: "user", content: text }, true)
    setInput("")

    try {
      const reply = await askCoach(text, await mealsToday(uid), profile, userName, history)
      addCoachMessage(uid, { role: "coach", content: reply }, false)
    } catch (err) {
      const content = err instanceof Error && err.message
        ? err.message
        : "Sorry, I'm having trouble connecting. Try again in a moment."
      addCoachMessage(uid, { role: "coach", content, failed: true }, false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col pb-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-[2.75rem]">NutriCoach</h1>
        {messages.length > 0 && !waiting && (
          <button onClick={() => clearCoachChat(uid)} className="h-11 shrink-0 px-1 text-sm font-medium underline underline-offset-4">
            Clear chat
          </button>
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">AI answers can be wrong and are not medical advice. Your chat stays here for 4 hours.</p>

      <div ref={listRef} aria-live="polite" className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto">
        <p className="max-w-[92%] text-lg leading-relaxed">
          Hi {userName}. I can see your goals and what you ate today. What do you want to know?
        </p>
        {messages.map((msg, i) => (
          <div key={i} className={msg.role === "coach" ? "max-w-[92%]" : "flex max-w-[80%] flex-col items-end self-end"}>
            <div
              className={msg.role === "coach"
                ? "whitespace-pre-wrap break-words text-lg leading-relaxed"
                : "max-w-full break-words rounded-3xl rounded-br-md bg-primary px-4 py-2.5 text-primary-foreground"}
            >
              {msg.role === "coach" ? <BoldText text={msg.content} /> : msg.content}
            </div>
            {msg.role === "user" && <span className="mt-1 text-xs text-muted-foreground">{clock(msg.at)}</span>}
          </div>
        ))}
        {waiting && <p className="animate-pulse text-lg text-muted-foreground">Looking at your day</p>}

        {messages.length === 0 && (
          <ul className="mt-auto flex flex-col divide-y divide-border border-y border-border">
            {QUICK_QUESTIONS.map((q) => (
              <li key={q}>
                <button onClick={() => send(q)} className="min-h-12 w-full text-left font-medium">{q}</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex gap-2 pt-4">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send(input)}
          aria-label="Your question"
          placeholder="Ask about your food"
          className="field flex-1 rounded-full px-5"
        />
        <Button
          size="icon"
          aria-label="Send"
          onClick={() => send(input)}
          disabled={!input.trim() || waiting}
          className="size-12 rounded-full"
        >
          <ArrowUp className="size-5" />
        </Button>
      </div>
    </div>
  )
}
