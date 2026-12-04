import { createStore } from "@/engine/store";

/* Which sign-in prompt is open, and why. */
export const authDialog = createStore<{ open: boolean; reason?: string }>({
  open: false,
});
export const openSignIn = (reason?: string) =>
  authDialog.set({ open: true, reason });
export const closeSignIn = () => authDialog.set({ open: false });
