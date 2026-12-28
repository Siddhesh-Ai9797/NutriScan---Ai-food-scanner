"use client"

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react"
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  type User,
} from "firebase/auth"
import { apiFetch, throwIfFailed } from "./api"
import { forgetCoachChats, openCoachChat } from "./coach-history"
import { auth } from "./firebase"

type AuthState = {
  user        : User | null
  loading     : boolean
  signup      : (name: string, email: string, password: string) => Promise<void>
  login       : (email: string, password: string) => Promise<void>
  logout      : () => Promise<void>
  resetPassword      : (email: string) => Promise<void>
  resendVerification : () => Promise<void>
  refreshUser        : () => Promise<boolean>
  deleteAccount      : (password: string) => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser]       = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  // Firebase changes the user object in place, so this makes React show the change.
  const [, setVersion] = useState(0)
  const bump = () => setVersion((v) => v + 1)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) openCoachChat(u.uid)
      else forgetCoachChats()
      setUser(u)
      setLoading(false)
    })
    return unsub
  }, [])

  async function signup(name: string, email: string, password: string) {
    const cred = await createUserWithEmailAndPassword(auth, email, password)
    await updateProfile(cred.user, { displayName: name })
    // The account works even if this email fails; the app offers to send it again.
    await sendEmailVerification(cred.user).catch((err) => console.error("Verification email failed:", err))
    bump()
  }

  async function login(email: string, password: string) {
    await signInWithEmailAndPassword(auth, email, password)
  }

  async function logout() {
    await signOut(auth)
  }

  async function resetPassword(email: string) {
    try {
      await sendPasswordResetEmail(auth, email)
    } catch (err) {
      // Do not reveal whether an email address has an account.
      if ((err as { code?: string }).code !== "auth/user-not-found") throw err
    }
  }

  async function resendVerification() {
    if (auth.currentUser) await sendEmailVerification(auth.currentUser)
  }

  // Checks again whether the email was confirmed.
  async function refreshUser() {
    if (!auth.currentUser) return false
    await auth.currentUser.reload()
    await auth.currentUser.getIdToken(true)
    bump()
    return auth.currentUser.emailVerified
  }

  async function deleteAccount(password: string) {
    const current = auth.currentUser
    if (!current?.email) throw new Error("Please sign in again.")
    await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, password))
    await current.getIdToken(true)
    // Data first. If anything fails, the sign-in still exists and the user can try again.
    await throwIfFailed(await apiFetch("/account", { method: "DELETE" }))
    await deleteUser(current)
  }

  return (
    <AuthContext.Provider value={{
      user, loading, signup, login, logout, resetPassword, resendVerification, refreshUser, deleteAccount,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider")
  return ctx
}