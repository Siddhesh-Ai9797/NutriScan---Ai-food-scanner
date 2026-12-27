"use client"

import { useState, useRef, useEffect } from "react"
import { ArrowUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStore } from "@/lib/store"
import { askCoach } from "@/lib/api"

type Message = {
  role   : "user" | "coach"
  content: string
}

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

export function CoachChat({ userName }: { userName: string }) {
  const { loggedMeals, profile } = useStore()
  const [messages, setMessages]  = useState<Message[]>([
    {
      role   : "coach",
      content: `Hi ${userName}. I can see your goals and what you ate today. What do you want to know?`,
    },
  ])
  const [input, setInput]     = useState("")
  const [loading, setLoading] = useState(false)
  const listRef               = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Scroll only the chat box. scrollIntoView would also move the whole page.
    const list = listRef.current
    list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" })
  }, [messages])

  async function send(text: string) {
    if (!text.trim() || loading) return

    const userMsg: Message = { role: "user", content: text }
    // Recent turns so follow-up questions make sense (greeting excluded).
    const history = messages.slice(1).slice(-10)
    setMessages((prev) => [...prev, userMsg])
    setInput("")
    setLoading(true)

    try {
      const reply = await askCoach(text, loggedMeals, profile, userName, history)
      setMessages((prev) => [...prev, { role: "coach", content: reply }])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "coach",
          content: err instanceof Error && err.message
            ? err.message
            : "Sorry, I'm having trouble connecting. Try again in a moment.",
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col pb-2">
      <h1 className="font-display text-[2.75rem]">NutriCoach</h1>
      <p className="mt-1 text-sm text-muted-foreground">AI answers can be wrong and are not medical advice.</p>

      <div ref={listRef} aria-live="polite" className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={msg.role === "coach"
              ? "max-w-[92%] whitespace-pre-wrap text-lg leading-relaxed"
              : "max-w-[80%] self-end rounded-3xl rounded-br-md bg-primary px-4 py-2.5 text-primary-foreground"}
          >
            {msg.role === "coach" ? <BoldText text={msg.content} /> : msg.content}
          </div>
        ))}
        {loading && <p className="animate-pulse text-lg text-muted-foreground">Looking at your day</p>}

        {messages.length <= 1 && (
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
          disabled={!input.trim() || loading}
          className="size-12 rounded-full"
        >
          <ArrowUp className="size-5" />
        </Button>
      </div>
    </div>
  )
}
