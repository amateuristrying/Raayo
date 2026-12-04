import { useEffect } from "react";
import { createStore, useStore } from "@/engine/store";
import { api } from "./api";
import { sessionStore, useSession } from "./auth";

export interface Profile {
  id: string;
  displayName: string | null;
  bio: string | null;
  role: "USER" | "MODERATOR" | "ADMIN";
}
export interface SavedItem {
  type: "market" | "event" | "category";
  id: string;
  slug: string;
  title: string;
  status: string | null;
  savedAt: string;
}
interface AccountState {
  status: "signed-out" | "loading" | "ready" | "error";
  profile: Profile | null;
  balance: number | null;
  saved: SavedItem[];
  error?: string;
}

const empty: AccountState = { status: "signed-out", profile: null, balance: null, saved: [] };
export const accountStore = createStore<AccountState>(empty);
let loadedFor: string | null = null;

export async function loadAccount() {
  const session = sessionStore.get();
  if (!session) {
    loadedFor = null;
    accountStore.set(empty);
    return;
  }
  loadedFor = session.email;
  accountStore.set((s) => ({ ...s, status: s.profile ? "ready" : "loading" }));
  try {
    const [profile, wallet, saved] = await Promise.all([
      api<Profile>("me", { auth: true }),
      api<{ balance: number }>("me/wallet", { auth: true }),
      api<{ items: SavedItem[] }>("me/saved", { auth: true }),
    ]);
    accountStore.set({ status: "ready", profile, balance: wallet.balance, saved: saved.items });
  } catch (error) {
    accountStore.set({ ...empty, status: "error", error: (error as Error).message });
  }
}

export const setBalance = (balance: number) =>
  accountStore.set((s) => ({ ...s, balance }));

export async function toggleSaved(type: SavedItem["type"], item: { id: string; slug: string; title: string; status?: string | null }) {
  const current = accountStore.get();
  const on = current.saved.some((s) => s.type === type && s.id === item.id);
  // Optimistic update, rolled back if the server refuses.
  accountStore.set((s) => ({
    ...s,
    saved: on
      ? s.saved.filter((x) => !(x.type === type && x.id === item.id))
      : [{ type, id: item.id, slug: item.slug, title: item.title, status: item.status ?? null, savedAt: new Date().toISOString() }, ...s.saved],
  }));
  try {
    await api(`me/saved/${type}/${item.id}`, { method: on ? "DELETE" : "PUT", auth: true });
    return !on;
  } catch (error) {
    accountStore.set((s) => ({ ...s, saved: current.saved }));
    throw error;
  }
}

/** Keeps the account in sync with the session; call once near the app root. */
export function useAccountSync() {
  const session = useSession();
  useEffect(() => {
    if ((session?.email ?? null) !== loadedFor || !session) void loadAccount();
  }, [session]);
}

export const useAccount = () => useStore(accountStore);
export const isReviewer = (p: Profile | null) => p?.role === "MODERATOR" || p?.role === "ADMIN";
