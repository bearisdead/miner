import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Cpu,
  LayoutDashboard,
  Wallet,
  Zap,
} from "lucide-react";
import { Wordmark } from "@/components/miner/logo";
import {
  buyElectricity,
  buyGraphics,
  confirmDeposit,
  getMiner,
  restoreByCode,
  startChallenge,
  verifyPost,
  withdrawCoins,
} from "@/lib/miner-fns";
import { addTokenToWallet, connectAddress, depositMinerTest, readTokenBalance } from "@/lib/chain-client";
import {
  BASE_RATE,
  DAY_MS,
  EXPLORER,
  formatClock,
  formatCoins,
  GPU_RATE,
  liveBalance,
  PONS_URL,
  POSTS,
  SESSION_KEY,
  TICKER,
  TOKEN_ADDRESS,
  tweetFor,
  type MinerView,
} from "@/lib/miner-shared";

type Screen = "intro" | "start" | "link" | "hub" | "tower" | "lair" | "dash" | "wallet";

export function MinerApp() {
  const [screen, setScreen] = useState<Screen>("intro");
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminPass, setAdminPass] = useState("");
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<MinerView | null>(null);
  const [secret, setSecret] = useState("");
  const [tick, setTick] = useState(0);
  const anchor = useRef({ serverNow: 0, clientNow: 0 });

  function remember(next: MinerView | null, nextSecret?: string) {
    if (next) {
      anchor.current = { serverNow: next.serverNow, clientNow: Date.now() };
      setView(next);
    } else {
      setView(null);
    }
    if (nextSecret !== undefined) {
      setSecret(nextSecret);
      if (nextSecret) localStorage.setItem(SESSION_KEY, nextSecret);
      else localStorage.removeItem(SESSION_KEY);
    }
  }

  useEffect(() => {
    const stored = localStorage.getItem(SESSION_KEY) ?? "";
    if (!stored) {
      setReady(true);
      return;
    }
    getMiner({ data: { secret: stored } })
      .then((result) => {
        if (result.ok && result.view) remember(result.view, stored);
        else localStorage.removeItem(SESSION_KEY);
      })
      .catch(() => localStorage.removeItem(SESSION_KEY))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!secret) return;
    const id = window.setInterval(() => {
      getMiner({ data: { secret } })
        .then((result) => {
          if (result.ok && result.view) remember(result.view);
        })
        .catch(() => undefined);
    }, 20000);
    return () => window.clearInterval(id);
  }, [secret]);

  const now = anchor.current.serverNow
    ? anchor.current.serverNow + (Date.now() - anchor.current.clientNow)
    : Date.now();
  void tick;

  function finishIntro() {
    sessionStorage.setItem("bid-intro", "1");
    setScreen(view ? "hub" : "start");
  }

  function unlink() {
    remember(null, "");
    setScreen("start");
  }

  if (!ready) {
    return (
      <main className="grid h-dvh place-items-center bg-bg">
        <p className="font-display text-2xl text-fg">MOBILE MINER</p>
      </main>
    );
  }

  return (
    <main className="relative mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-bg text-fg">
      <img src="/splash-bg.png" alt="" className="pointer-events-none absolute inset-0 h-full w-full object-cover" style={{ objectPosition: screen === 'hub' ? 'center top' : screen === 'tower' ? 'left top' : screen === 'lair' ? 'right center' : screen === 'dash' ? 'center' : 'center bottom', opacity: 0.45 }} />
      <div className="relative z-10 flex h-full flex-col">
      {screen === "intro" ? (
        <Intro onDone={finishIntro} onAdmin={() => setScreen("admin")} />
      ) : screen === "admin" ? (
        <section className="flex flex-1 flex-col overflow-hidden px-5 pt-6">
          <div className="mb-4 flex items-center gap-3">
            <button className="grid h-10 w-10 place-items-center rounded-full border border-line text-lg" onClick={() => setScreen("intro")}>←</button>
            <h2 className="text-xl font-semibold">ADMIN</h2>
          </div>
          {!adminOpen ? (
            <div className="rounded-2xl border border-line bg-surface p-4">
              <label className="mb-2 block text-xs uppercase tracking-wide text-muted">PASSWORD</label>
              <input
                type="password"
                value={adminPass}
                onChange={(e) => setAdminPass(e.target.value)}
                className="h-12 w-full rounded-xl border border-line bg-bg px-4 text-fg outline-none"
                placeholder="Enter password"
              />
              <button
                className="mt-3 h-12 w-full rounded-full bg-neon font-extrabold text-neon-fg"
                onClick={() => { if (adminPass === "P455W6R0") setAdminOpen(true); else setAdminPass(""); }}
              >
                ENTER
              </button>
            </div>
          ) : (
            <div className="flex flex-1 flex-col gap-2 overflow-auto">
              <p className="text-sm text-muted">SITE MAP</p>
              {(["intro","start","link","restore","hub","dash","tower","lair","wallet"] as const).map((s) => (
                <button
                  key={s}
                  className="rounded-xl border border-line bg-surface px-4 py-3 text-left text-sm font-semibold"
                  onClick={() => setScreen(s)}
                >
                  {s.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </section>
      ) : screen === "start" ? (
        <Start onNext={() => setScreen("link")} />
      ) : screen === "link" ? (
        <LinkX
          onBack={() => setScreen("start")}
          onLinked={(nextSecret, nextView) => {
            remember(nextView, nextSecret);
            setScreen("hub");
          }}
        />
      ) : view ? (
        <Authed
          screen={screen}
          view={view}
          now={now}
          setScreen={setScreen}
          onView={(next) => remember(next)}
          secret={secret}
          onUnlink={unlink}
        />
      ) : (
        <Start onNext={() => setScreen("link")} />
      )}
      </div>
    </main>
  );
}

function Intro({ onDone, onAdmin }: { onDone: () => void; onAdmin: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      const id = window.setTimeout(() => done.current(), 400);
      return () => window.clearTimeout(id);
    }
    const cap = window.setTimeout(() => done.current(), 8000);
    return () => window.clearTimeout(cap);
  }, []);

  return (
    <section className="relative h-full bg-bg">
      <img src="/splash-bg.png" alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 safe-bottom bg-gradient-to-t from-bg via-bg/80 to-transparent px-5 pt-16">
        <button type="button" onClick={onDone} className="glow-btn mt-2 h-14 w-full rounded-full bg-neon text-lg font-extrabold text-bg">
          GET STARTED
        </button>
        <button type="button" onClick={onAdmin} className="mt-3 h-8 w-full text-sm text-white/70 underline">
          Admin
        </button>
      </div>
    </section>
  );
}

function Start({ onNext }: { onNext: () => void }) {
  return (
    <section className="flex h-full flex-col">
      <div className="flex-1" />
      <div className="safe-bottom px-5 pb-6">
        <button type="button" onClick={onNext} className="glow-btn h-14 w-full rounded-full bg-neon text-lg font-extrabold text-bg">
          LINK X ACCOUNT
        </button>
      </div>
    </section>
  );
}

function LinkX({
  onBack,
  onLinked,
}: {
  onBack: () => void;
  onLinked: (secret: string, view: MinerView) => void;
}) {
  const [challenge, setChallenge] = useState<{ id: string; code: string } | null>(null);
  const [postUrl, setPostUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    startChallenge()
      .then((result) => setChallenge(result))
      .catch(() => setError("Could not start. Try again."));
  }, []);

  const post = challenge ? tweetFor(challenge.code) : "";

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("Copy failed.");
    }
  }

  async function verify() {
    if (!challenge) return;
    setError("");
    setBusy(true);
    try {
      const result = await verifyPost({ data: { challengeId: challenge.id, postUrl } });
      if (!result.ok || !result.view) {
        setError(result.error || "Could not verify.");
        return;
      }
      onLinked(result.secret, result.view);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify.");
    } finally {
      setBusy(false);
    }
  }

  async function pasteLink() {
    setError("");
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setError("Nothing on the clipboard.");
        return;
      }
      setPostUrl(text);
    } catch {
      setError("Paste was blocked. Use the Paste button again.");
    }
  }

  return (
    <section className="flex h-full flex-col">
      <ScreenHeader title="LINK X" onBack={onBack} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-28">
        <div className="rounded-card border border-line bg-surface p-4">
          <p className="text-xs font-semibold tracking-widest text-neon">YOUR CODE</p>
          <p className="mt-2 whitespace-pre-wrap text-lg text-fg">{post || "····"}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!post}
              onClick={() => copy(post, "post")}
              className="flex h-12 items-center justify-center gap-2 rounded-full border border-neon text-sm font-bold text-neon"
            >
              <Copy className="size-4" />
              {copied === "post" ? "COPIED" : "COPY"}
            </button>
            <a
              href={challenge ? `https://x.com/intent/tweet?text=${encodeURIComponent(post)}` : undefined}
              target="_blank"
              rel="noreferrer"
              className={`flex h-12 items-center justify-center rounded-full bg-fg text-sm font-extrabold text-bg ${challenge ? "" : "pointer-events-none opacity-50"}`}
            >
              POST ON X
            </a>
          </div>
        </div>
        <div className="block">
          <span className="text-xs font-semibold tracking-widest text-muted">X POST LINK</span>
          <button
            type="button"
            onClick={pasteLink}
            className="mt-2 h-12 w-full rounded-full border border-neon text-sm font-extrabold text-neon"
          >
            PASTE
          </button>
          <textarea
            value={postUrl}
            onChange={(event) => setPostUrl(event.target.value)}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (!text) return;
              event.preventDefault();
              setPostUrl(text.trim());
            }}
            onFocus={(event) => {
              const node = event.currentTarget;
              window.setTimeout(() => node.scrollIntoView({ block: "center" }), 300);
            }}
            placeholder="https://x.com/you/status/…"
            rows={3}
            enterKeyHint="done"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="mt-2 w-full resize-none rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
          />
        </div>
        {error ? <p className="text-sm text-gold">{error}</p> : null}
        <button
          type="button"
          disabled={busy || !challenge}
          onClick={verify}
          className="glow-btn h-14 w-full rounded-full bg-neon text-lg font-extrabold text-bg"
        >
          {busy ? "CHECKING…" : "VERIFY"}
        </button>
        <RestoreByCode onLinked={onLinked} />
      </div>
    </section>
  );
}

function RestoreByCode({ onLinked }: { onLinked: (secret: string, view: MinerView) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function restore() {
    setError("");
    setBusy(true);
    try {
      const result = await restoreByCode({ data: { code } });
      if (!result.ok || !result.view) {
        setError(result.error || "Restore failed.");
        return;
      }
      onLinked(result.secret, result.view);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-6 rounded-card border border-line bg-surface p-4">
      <p className="text-xs font-semibold tracking-widest text-muted">RESTORE WITH CODE</p>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        placeholder="ABC123"
        className="mt-2 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
      />
      {error ? <p className="mt-2 text-sm text-gold">{error}</p> : null}
      <button
        type="button"
        disabled={busy || code.length < 4}
        onClick={restore}
        className="mt-3 h-12 w-full rounded-full border border-neon text-sm font-bold text-neon"
      >
        {busy ? "RESTORING…" : "RESTORE"}
      </button>
    </div>
  );
}

function Authed({
  screen,
  view,
  now,
  setScreen,
  onView,
  secret,
  onUnlink,
}: {
  screen: Screen;
  view: MinerView;
  now: number;
  setScreen: (screen: Screen) => void;
  onView: (view: MinerView) => void;
  secret: string;
  onUnlink: () => void;
}) {
  const balance = liveBalance(view, now);
  const left = view.electricityUntil ? Math.max(0, view.electricityUntil - now) : 0;

  return (
    <section className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-3">
        <Wordmark />
        <button type="button" onClick={onUnlink} className="text-xs font-semibold text-muted">
          Unlink
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {screen === "hub" ? <Hub view={view} balance={balance} onOpen={setScreen} /> : null}
        {screen === "tower" ? (
          <Tower
            secret={secret}
            view={view}
            onView={onView}
            onBack={() => setScreen("hub")}
          />
        ) : null}
        {screen === "lair" ? (
          <Lair
            secret={secret}
            view={view}
            onView={onView}
            onBack={() => setScreen("hub")}
          />
        ) : null}
        {screen === "dash" ? (
          <Dashboard view={view} balance={balance} left={left} onOpen={setScreen} />
        ) : null}
        {screen === "wallet" ? (
          <WalletScreen
            secret={secret}
            view={view}
            balance={balance}
            onView={onView}
            onBack={() => setScreen("hub")}
          />
        ) : null}
      </div>
      <nav className="safe-bottom grid grid-cols-4 border-t border-line bg-surface">
        <NavButton label="Dash" active={screen === "dash"} onClick={() => setScreen("dash")} icon={<LayoutDashboard className="size-5" />} />
        <NavButton label="Tower" active={screen === "tower"} onClick={() => setScreen("tower")} icon={<Zap className="size-5" />} />
        <NavButton label="Lair" active={screen === "lair"} onClick={() => setScreen("lair")} icon={<Cpu className="size-5" />} />
        <NavButton label="Wallet" active={screen === "wallet"} onClick={() => setScreen("wallet")} icon={<Wallet className="size-5" />} />
      </nav>
    </section>
  );
}

function NavButton({
  label,
  active,
  onClick,
  icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-1 py-3 text-[10px] font-semibold ${active ? "text-neon" : "text-muted"}`}
    >
      {icon}
      {label}
    </button>
  );
}

function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3 px-4 pt-3">
      <button type="button" onClick={onBack} className="grid size-10 place-items-center rounded-full border border-line">
        <ArrowLeft className="size-5" />
      </button>
      <p className="font-display text-xl text-fg">{title}</p>
    </div>
  );
}

function Hub({
  view,
  balance,
  onOpen,
}: {
  view: MinerView;
  balance: number;
  onOpen: (screen: Screen) => void;
}) {
  return (
    <div className="space-y-4 px-4 py-4">
      <div className="rounded-card border border-line bg-surface p-4">
        <p className="text-xs font-semibold tracking-widest text-neon">@{view.handle}</p>
        <p className="mt-1 font-display text-4xl text-fg">{formatCoins(balance)}</p>
        <p className="text-sm text-muted">{TICKER}</p>
      </div>
      {!view.postChecked ? (
        <p className="rounded-card border border-gold/40 bg-surface p-3 text-sm text-gold">
          Post check is still pending. Electricity will work once the post is confirmed.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Choice title="Dashboard" body={view.powered ? "Miner is on" : "Miner is idle"} onClick={() => onOpen("dash")} icon={<LayoutDashboard className="size-5" />} />
        <Choice title="Tower" body="Buy electricity" onClick={() => onOpen("tower")} icon={<Zap className="size-5" />} />
        <Choice title="Hacker's Lair" body="Buy graphics card" onClick={() => onOpen("lair")} icon={<Cpu className="size-5" />} />
        <Choice title="Wallet" body="Withdraw coins" onClick={() => onOpen("wallet")} icon={<Wallet className="size-5" />} />
      </div>
    </div>
  );
}

function Choice({
  title,
  body,
  onClick,
  icon,
}: {
  title: string;
  body: string;
  onClick: () => void;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-card border border-line bg-surface p-4 text-left"
    >
      <div className="text-neon">{icon}</div>
      <p className="mt-3 font-display text-lg text-fg">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </button>
  );
}

function Tower({
  secret,
  view,
  onView,
  onBack,
}: {
  secret: string;
  view: MinerView;
  onView: (view: MinerView) => void;
  onBack: () => void;
}) {
  return (
    <BuyScreen
      secret={secret}
      view={view}
      onView={onView}
      onBack={onBack}
      title="TOWER"
      mode="power"
    />
  );
}

function Lair({
  secret,
  view,
  onView,
  onBack,
}: {
  secret: string;
  view: MinerView;
  onView: (view: MinerView) => void;
  onBack: () => void;
}) {
  return (
    <BuyScreen
      secret={secret}
      view={view}
      onView={onView}
      onBack={onBack}
      title="HACKER'S LAIR"
      mode="gpu"
    />
  );
}

function BuyScreen({
  secret,
  view,
  onView,
  onBack,
  title,
  mode,
}: {
  secret: string;
  view: MinerView;
  onView: (view: MinerView) => void;
  onBack: () => void;
  title: string;
  mode: "power" | "gpu";
}) {
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function buy() {
    if (!picked) return;
    setError("");
    setBusy(true);
    try {
      const result =
        mode === "power"
          ? await buyElectricity({ data: { secret, postId: picked } })
          : await buyGraphics({ data: { secret, postId: picked } });
      if (!result.ok || !result.view) {
        setError(result.error || "Could not buy.");
        return;
      }
      onView(result.view);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not buy.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex h-full flex-col">
      <ScreenHeader title={title} onBack={onBack} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-28">
        <p className="text-sm font-bold text-fg">SELECT YOUR POST · @{view.handle}</p>
        <div className="space-y-2">
          {POSTS.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => setPicked(post.id)}
              className={`w-full rounded-2xl border p-4 text-left ${picked === post.id ? "border-neon bg-surface" : "border-line bg-surface-2"}`}
            >
              <p className="text-sm text-fg">{post.text}</p>
            </button>
          ))}
        </div>
        {error ? <p className="text-sm text-gold">{error}</p> : null}
        <button
          type="button"
          disabled={busy || !picked}
          onClick={buy}
          className="glow-btn h-14 w-full rounded-full bg-neon text-lg font-extrabold text-bg"
        >
          {busy ? "WORKING…" : mode === "power" ? "BUY ELECTRICITY" : "BUY GRAPHICS CARD"}
        </button>
      </div>
    </section>
  );
}

function Dashboard({
  view,
  balance,
  left,
  onOpen,
}: {
  view: MinerView;
  balance: number;
  left: number;
  onOpen: (screen: Screen) => void;
}) {
  return (
    <div className="space-y-4 px-4 py-4">
      <div className="rounded-card border border-line bg-surface p-4">
        <p className="text-xs font-semibold tracking-widest text-muted">BALANCE</p>
        <p className="mt-1 font-display text-5xl text-fg">{formatCoins(balance)}</p>
        <p className="text-sm text-muted">{TICKER}</p>
      </div>
      <div className="rounded-card border border-line bg-surface p-4">
        <p className="text-xs font-semibold tracking-widest text-muted">ELECTRICITY</p>
        <p className="mt-1 font-display text-3xl text-fg">{view.powered ? formatClock(left) : "OFF"}</p>
        <p className="text-sm text-muted">{view.powered ? "Time remaining" : "Buy electricity to start mining"}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Rate" value={`${view.ratePerDay} / day`} />
        <Stat label="Lifetime" value={formatCoins(view.lifetimeMined)} />
      </div>
      <button type="button" onClick={() => onOpen("tower")} className="h-12 w-full rounded-full border border-neon text-sm font-bold text-neon">
        GO TO TOWER
      </button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-xs font-semibold tracking-widest text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl text-fg">{value}</p>
    </div>
  );
}

function WalletScreen({
  secret,
  view,
  balance,
  onView,
  onBack,
}: {
  secret: string;
  view: MinerView;
  balance: number;
  onView: (view: MinerView) => void;
  onBack: () => void;
}) {
  const [address, setAddress] = useState(view.withdrawAddress);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function withdraw() {
    setError("");
    setDone("");
    setBusy(true);
    try {
      const value = Number(amount);
      const result = await withdrawCoins({ data: { secret, address, amount: value } });
      if (!result.ok || !result.view) {
        setError(result.error || "Could not withdraw.");
        return;
      }
      onView(result.view);
      setDone("Withdrawal requested.");
      setAmount("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not withdraw.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex h-full flex-col">
      <ScreenHeader title="WALLET" onBack={onBack} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-28">
        <div className="rounded-card border border-line bg-surface p-4">
          <p className="text-xs font-semibold tracking-widest text-muted">AVAILABLE</p>
          <p className="mt-1 font-display text-4xl text-fg">{formatCoins(balance)}</p>
        </div>
        <div>
          <span className="text-xs font-semibold tracking-widest text-muted">WITHDRAW ADDRESS</span>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="0x…"
            className="mt-2 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
          />
        </div>
        <div>
          <span className="text-xs font-semibold tracking-widest text-muted">AMOUNT</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            inputMode="decimal"
            className="mt-2 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
          />
        </div>
        {error ? <p className="text-sm text-gold">{error}</p> : null}
        {done ? <p className="text-sm text-neon">{done}</p> : null}
        <button
          type="button"
          disabled={busy}
          onClick={withdraw}
          className="glow-btn h-14 w-full rounded-full bg-neon text-lg font-extrabold text-bg"
        >
          {busy ? "SENDING…" : "WITHDRAW"}
        </button>
        <div className="space-y-2">
          {view.withdrawals.map((row) => (
            <div key={row.id} className="rounded-2xl border border-line bg-surface p-3 text-sm">
              <p className="text-fg">{formatCoins(row.amount)} → {row.address.slice(0, 6)}…{row.address.slice(-4)}</p>
              <p className="text-muted">{row.status}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}