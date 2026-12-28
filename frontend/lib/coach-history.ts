"use client"

import { useSyncExternalStore } from "react"

export type CoachMessage = {
  role: "user" | "coach"
  content: string
  /** When it was sent, in milliseconds. */
  at: number
  /** A connection problem. Shown once, never saved or sent to the coach. */
  failed?: boolean
}

type Chat = { uid: string; messages: CoachMessage[]; waiting: boolean }

const KEEP_MS = 4 * 60 * 60 * 1000
const PREFIX = "coach-chat:"
const EMPTY: Chat = { uid: "", messages: [], waiting: false }

// Lives outside the screen, so an answer still arrives after the user opens another tab.
let chat: Chat = EMPTY
const listeners = new Set<() => void>()

function update(next: Chat) {
  chat = next
  listeners.forEach((listener) => listener())
}

const recent = (messages: CoachMessage[]) => messages.filter((m) => m.at > Date.now() - KEEP_MS)

function save(uid: string, messages: CoachMessage[]) {
  try {
    const kept = messages.filter((m) => !m.failed)
    if (kept.length) localStorage.setItem(PREFIX + uid, JSON.stringify(kept))
    else localStorage.removeItem(PREFIX + uid)
  } catch {
    // The phone may block storage. The chat still works until the app is closed.
  }
}

function read(uid: string): CoachMessage[] {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + uid) ?? "[]")
    return Array.isArray(saved)
      ? saved.filter((m) => typeof m?.content === "string" && typeof m.at === "number" && ["user", "coach"].includes(m.role))
      : []
  } catch {
    return []
  }
}

/** Loads this user's chat and removes messages older than four hours. */
export function openCoachChat(uid: string) {
  const messages = recent(chat.uid === uid ? chat.messages : read(uid))
  save(uid, messages)
  update({ uid, messages, waiting: chat.uid === uid && chat.waiting })
}

export function addCoachMessage(uid: string, message: Omit<CoachMessage, "at">, waiting: boolean) {
  if (chat.uid !== uid) return   // The user signed out while the coach was answering.
  const messages = [...recent(chat.messages), { ...message, at: Date.now() }]
  save(uid, messages)
  update({ uid, messages, waiting })
}

export function clearCoachChat(uid: string) {
  save(uid, [])
  update({ uid, messages: [], waiting: false })
}

/** After signing out, nobody else on this phone can read the chat. */
export function forgetCoachChats() {
  try {
    Object.keys(localStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => localStorage.removeItem(key))
  } catch {
    // Nothing was stored.
  }
  update(EMPTY)
}

export function useCoachChat() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => chat,
    () => EMPTY,
  )
}
