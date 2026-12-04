import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bookmark,
  BookmarkCheck,
  ChartPie,
  ChevronDown,
  CirclePlus,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileText,
  LogOut,
  Star,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { CountUp } from "@/components/ui/CountUp";
import { useStore } from "@/engine/store";
import { authDialog, closeSignIn, openSignIn } from "@/lib/authDialog";
import { showToast } from "@/engine/toasts";
import { useClickOutside } from "@/hooks/useClickOutside";
import { cn } from "@/lib/cn";
import { AuthError, authConfigured, signIn, signOut, signUp, useSession } from "@/lib/auth";
import { isReviewer, toggleSaved, useAccount, type SavedItem } from "@/lib/account";

/* ── Sign-in dialog ─────────────────────────────────────────────────────── */


export function SignInDialog() {
  const { open, reason } = useStore(authDialog);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "in") {
        await signIn(email.trim(), password);
        showToast("Signed in. Welcome back.");
        closeSignIn();
        setPassword("");
      } else if (await signUp(email.trim(), password)) {
        setSent(true);
      } else {
        showToast("Account created. You have 1,000 points to start.");
        closeSignIn();
      }
    } catch (e) {
      setError(e instanceof AuthError ? e.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={closeSignIn} label={mode === "in" ? "Sign in" : "Create account"}>
      {sent ? (
        <div className="mt-4 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Check your inbox</h2>
          <p className="text-sm text-slate-600">
            We sent a confirmation link to <strong>{email}</strong>. Open it, then sign in here.
          </p>
          <Button className="w-full" onClick={() => { setSent(false); setMode("in"); }}>
            Back to sign in
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === "in" ? "Welcome back" : "Join Raayo"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {reason ??
                (mode === "in"
                  ? "Sign in to make predictions and track your portfolio."
                  : "New accounts start with 1,000 virtual points. Points have no cash value.")}
            </p>
          </div>
          {!authConfigured && (
            <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Sign-in isn't configured in this environment.
            </p>
          )}
          <label className="block">
            <span className="text-xs font-semibold text-slate-500">Email</span>
            <input
              type="email" required autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none transition-colors focus:border-brand-400"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-slate-500">Password</span>
            <span className="relative mt-1 block">
              <input
                type={visible ? "text" : "password"} required minLength={8}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                value={password} onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 px-3 pr-10 text-sm outline-none transition-colors focus:border-brand-400"
              />
              <button
                type="button" onClick={() => setVisible((v) => !v)}
                aria-label={visible ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
              >
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy || !authConfigured}>
            {busy ? "Please wait..." : mode === "in" ? "Sign in" : "Create account"}
          </Button>
          <p className="text-center text-sm text-slate-500">
            {mode === "in" ? "New to Raayo? " : "Already have an account? "}
            <button
              type="button" className="font-semibold text-brand-700"
              onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(null); }}
            >
              {mode === "in" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </form>
      )}
    </Modal>
  );
}

/* ── Account menu ───────────────────────────────────────────────────────── */

function MenuItem({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
    >
      <Icon className="size-4 text-slate-400" />
      {label}
    </button>
  );
}

export function AccountMenu() {
  const session = useSession();
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useClickOutside(ref, () => setOpen(false), open);
  if (!session)
    return (
      <Button size="sm" onClick={() => openSignIn()}>
        Sign in
      </Button>
    );
  const name = account.profile?.displayName || session.email.split("@")[0]!;
  const go = (to: string) => { setOpen(false); navigate(to); };
  return (
    <div ref={ref} className="relative flex items-center gap-3">
      {account.balance !== null && (
        <button
          type="button" onClick={() => navigate("/portfolio")}
          className="balance-pill hidden items-baseline gap-1 rounded-xl bg-brand-50 px-3 py-1.5 text-brand-800 transition-colors hover:bg-brand-100 sm:flex"
          aria-label={`${account.balance} points available`}
        >
          <CountUp value={account.balance} grouped duration={0.9} className="text-sm font-bold tabular-nums" />
          <span className="text-[11px] font-semibold text-brand-500">pts</span>
        </button>
      )}
      <button
        type="button" aria-label="Open account menu" aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-2 rounded-xl py-1.5 pr-2 pl-1.5 transition-colors hover:bg-slate-100"
      >
        <Avatar name={name} size="sm" />
        <span className="profile-name max-w-28 truncate text-sm font-semibold text-slate-800">{name}</span>
        <ChevronDown className={cn("size-4 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="animate-pop-in absolute top-[calc(100%+8px)] right-0 z-50 w-60 overflow-hidden rounded-2xl border border-slate-200/80 bg-white py-1.5 shadow-card-hover">
          <div className="border-b border-slate-100 px-3.5 pt-2 pb-2.5">
            <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
            <p className="truncate text-xs text-slate-400">{session.email}</p>
          </div>
          <div className="py-1">
            <MenuItem icon={ChartPie} label="Portfolio" onClick={() => go("/portfolio")} />
            <MenuItem icon={Bookmark} label="Bookmarks" onClick={() => go("/bookmarks")} />
            <MenuItem icon={Star} label="Watchlist" onClick={() => go("/watchlist")} />
            <MenuItem icon={FileText} label="My markets" onClick={() => go("/my-markets")} />
            <MenuItem icon={CirclePlus} label="Propose a market" onClick={() => go("/create")} />
            {isReviewer(account.profile) && (
              <MenuItem icon={ClipboardCheck} label="Review queue" onClick={() => go("/review")} />
            )}
          </div>
          <div className="border-t border-slate-100 py-1">
            <MenuItem
              icon={LogOut} label="Sign out"
              onClick={() => { setOpen(false); void signOut(); showToast("Signed out.", "info"); navigate("/dashboard"); }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Save toggle (bookmark a market, watch an event or category) ────────── */

export function SaveButton({
  type,
  item,
}: {
  type: SavedItem["type"];
  item: { id: string; slug: string; title: string; status?: string | null };
}) {
  const session = useSession();
  const { saved } = useAccount();
  const on = saved.some((s) => s.type === type && s.id === item.id);
  const [pulse, setPulse] = useState(false);
  const label = type === "market" ? (on ? "Bookmarked" : "Bookmark") : on ? "Watching" : "Watch";
  const Icon = type === "market" ? (on ? BookmarkCheck : Bookmark) : Star;
  return (
    <button
      type="button" aria-pressed={on}
      onClick={async () => {
        if (!session) return openSignIn("Sign in to save markets and follow events.");
        setPulse(true);
        window.setTimeout(() => setPulse(false), 450);
        try {
          await toggleSaved(type, item);
        } catch (e) {
          showToast((e as Error).message, "error");
        }
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition-all duration-200",
        on ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-700 hover:bg-brand-100",
        pulse && "scale-95",
      )}
    >
      <Icon className={cn("size-4 transition-transform duration-300", on && type !== "market" && "fill-current", pulse && "scale-125")} />
      {label}
    </button>
  );
}
