import { useEffect, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Download, Globe } from "lucide-react";
import {
  ANDROID_APK_META,
  ANDROID_APK_URL,
  IOS_LIVE,
  IOS_URL,
  WEB_APP_PATH,
} from "@/lib/downloads";

/* Same type and colours as the 3D landing page (public/raayo-landing). */
const DISPLAY: CSSProperties = { fontFamily: "'Space Grotesk', sans-serif" };
const BODY: CSSProperties = { fontFamily: "'Inter', sans-serif" };

function AndroidMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-6 w-6">
      <path d="M17.6 9.48l1.84-3.18a.4.4 0 0 0-.7-.4l-1.86 3.22a11.4 11.4 0 0 0-9.76 0L5.26 5.9a.4.4 0 1 0-.7.4L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52ZM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-6 w-6">
      <path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.9-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8ZM14.2 5.8c.6-.8 1.1-1.8 1-2.8-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.7-1 2.7 1 .1 2-.5 2.7-1.3Z" />
    </svg>
  );
}

interface OptionProps {
  order: number;
  icon: ReactNode;
  kicker: string;
  title: string;
  description: string;
  action: ReactNode;
  meta: string;
  muted?: boolean;
}

function Option({ order, icon, kicker, title, description, action, meta, muted }: OptionProps) {
  return (
    <article
      className={`download-option dl-rise flex flex-col rounded-2xl border p-7 backdrop-blur-sm transition-colors duration-300 ${
        muted
          ? "border-white/[0.07] bg-white/[0.015]"
          : "border-white/10 bg-white/[0.03] hover:border-[#8b5cf6]/40"
      }`}
      style={{ "--dl-i": order } as CSSProperties}
    >
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-xl border ${
          muted
            ? "border-white/10 text-white/40"
            : "border-[#8b5cf6]/40 bg-[#8b5cf6]/10 text-[#a78bfa] shadow-[0_0_24px_rgba(139,92,246,0.18)]"
        }`}
      >
        {icon}
      </div>
      <p
        className="mt-7 text-[10px] font-bold uppercase tracking-[3px] text-white/45"
        style={DISPLAY}
      >
        {kicker}
      </p>
      <h2
        className={`mt-2 text-[22px] font-bold leading-tight ${muted ? "text-white/60" : "text-white"}`}
        style={DISPLAY}
      >
        {title}
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-white/50" style={BODY}>
        {description}
      </p>
      <div className="mt-auto pt-9">
        {action}
        <p
          className="mt-3 text-center text-[9px] font-bold uppercase tracking-[2px] text-white/35"
          style={DISPLAY}
        >
          {meta}
        </p>
      </div>
    </article>
  );
}

const BUTTON =
  "flex w-full items-center justify-center gap-2.5 rounded-md px-5 py-3.5 text-[11px] font-bold uppercase tracking-[2px] transition";

export function DownloadsPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = "Download Raayo — Android, iPhone and web";
    return () => {
      document.title = previous;
    };
  }, []);

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-[#040610] text-white" style={BODY}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500&family=Space+Grotesk:wght@500;700&display=swap"
        precedence="default"
      />

      {/* Soft violet glow, like the light behind the landing page's spheres. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_0%,rgba(139,92,246,0.16),transparent_70%),radial-gradient(ellipse_60%_50%_at_50%_110%,rgba(60,90,220,0.14),transparent_70%)]"
      />

      {/* Corner brackets, as on the landing page. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-4 hidden md:block">
        <span className="absolute left-0 top-0 h-4 w-4 border-l border-t border-white/20" />
        <span className="absolute right-0 top-0 h-4 w-4 border-r border-t border-white/20" />
        <span className="absolute bottom-0 left-0 h-4 w-4 border-b border-l border-white/20" />
        <span className="absolute bottom-0 right-0 h-4 w-4 border-b border-r border-white/20" />
      </div>

      <header className="relative z-10 flex items-center justify-between px-5 py-[18px] md:px-12 md:py-8">
        <Link
          to="/"
          className="text-[18px] font-bold uppercase tracking-[5px] text-white/90"
          style={DISPLAY}
          aria-label="Raayo home"
        >
          Raayo
        </Link>
        <Link
          to="/"
          className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[3px] text-white/45 transition hover:text-white md:text-[11px]"
          style={DISPLAY}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Home
        </Link>
      </header>

      <main className="relative z-10 mx-auto max-w-[1120px] px-5 pb-24 pt-10 md:px-12 md:pt-20">
        <div className="text-center">
          <p
            className="dl-rise text-[11px] font-bold uppercase tracking-[6px] text-[#a78bfa]"
            style={{ ...DISPLAY, "--dl-i": 0 } as CSSProperties}
          >
            Downloads
          </p>
          <h1
            className="dl-rise mt-5 text-[44px] font-bold leading-none tracking-[2px] md:text-[64px] md:tracking-[4px]"
            style={{ ...DISPLAY, "--dl-i": 1 } as CSSProperties}
          >
            Get Raayo
          </h1>
          <p
            className="dl-rise mx-auto mt-5 max-w-[30rem] text-[16px] font-light leading-relaxed text-white/60 md:text-[18px]"
            style={{ "--dl-i": 2 } as CSSProperties}
          >
            Price the future from your phone, or open Raayo in your browser.
          </p>
        </div>

        <div className="mt-14 grid gap-5 md:mt-20 md:grid-cols-3">
          <Option
            order={3}
            icon={<AndroidMark />}
            kicker="Android"
            title="Raayo for Android"
            description="The full app for your phone: India's pulse, markets, predictions and your portfolio. This early build runs on sample markets with practice points."
            action={
              <a
                href={ANDROID_APK_URL}
                className={`${BUTTON} bg-[#8b5cf6] text-white shadow-[0_0_20px_rgba(139,92,246,0.4)] hover:-translate-y-px hover:bg-[#7c3aed] hover:shadow-[0_0_30px_rgba(139,92,246,0.6)]`}
                style={DISPLAY}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download APK
              </a>
            }
            meta={ANDROID_APK_META}
          />

          <Option
            order={4}
            icon={<AppleMark />}
            kicker="iPhone"
            title="Raayo for iOS"
            description="We're bringing Raayo to the iPhone. Until then, Raayo on the web works in Safari."
            muted={!IOS_LIVE}
            action={
              IOS_LIVE && IOS_URL ? (
                <a
                  href={IOS_URL}
                  target="_blank"
                  rel="noopener"
                  className={`${BUTTON} border border-white/15 text-white hover:border-white/40`}
                  style={DISPLAY}
                >
                  App Store
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : (
                <p
                  className={`${BUTTON} cursor-default border border-dashed border-white/15 text-white/45`}
                  style={DISPLAY}
                >
                  Coming soon
                </p>
              )
            }
            meta="iPhone · App Store"
          />

          <Option
            order={5}
            icon={<Globe className="h-6 w-6" aria-hidden="true" />}
            kicker="Web"
            title="Raayo on the web"
            description="No install. Open the markets in your browser on any phone or computer."
            action={
              <Link
                to={WEB_APP_PATH}
                className={`${BUTTON} border border-white/20 text-white hover:border-white/50 hover:bg-white/[0.04]`}
                style={DISPLAY}
              >
                Try on the web
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            }
            meta="Any modern browser"
          />
        </div>

        <p
          className="dl-rise mx-auto mt-10 max-w-[36rem] text-center text-[13px] leading-relaxed text-white/40"
          style={{ "--dl-i": 6 } as CSSProperties}
        >
          Installing the APK: open the downloaded file, and allow your browser to install apps
          when Android asks. Points on Raayo are virtual and have no cash value.
        </p>
      </main>
    </div>
  );
}
