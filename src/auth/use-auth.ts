import type { Session } from "@supabase/supabase-js"
import { create } from "zustand"

import { supabase } from "@/lib/supabase"

type AuthState = {
  /** False until Supabase has read the saved session (or finished an OAuth redirect). */
  ready: boolean
  session: Session | null
}

export const useAuth = create<AuthState>()(() => ({ ready: false, session: null }))

/** Follows Supabase's sign-in state. Call once at startup. */
export function watchAuth(): void {
  const auth = supabase().auth
  void auth.getSession().then(({ data }) => useAuth.setState({ ready: true, session: data.session }))
  auth.onAuthStateChange((_event, session) => {
    const current = useAuth.getState().session
    // Token refreshes keep the same user: don't re-render the whole app for them.
    if (current?.user.id === session?.user.id && current && session)
      useAuth.setState({ session }, false)
    else useAuth.setState({ ready: true, session })
  })
}

export async function signInWithGoogle(): Promise<void> {
  const { error } = await supabase().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  })
  if (error) throw new Error(error.message)
}

/** Emails a one-time sign-in link. */
export async function signInWithEmail(email: string): Promise<void> {
  const { error } = await supabase().auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: window.location.origin },
  })
  if (error) throw new Error(error.message)
}

export async function signOut(): Promise<void> {
  const { error } = await supabase().auth.signOut({ scope: "local" })
  if (error) throw error
}
