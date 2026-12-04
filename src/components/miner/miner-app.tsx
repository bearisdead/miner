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

} from "@/lib/miner-shared";type Screen = "intro" | "start" | "link" | "hub" | "tower" | "lair" | "dash" | "wallet";export function MinerApp() {

const [screen, setScreen] = useState("intro");

const [ready, setReady] = useState(false);

const [view, setView] = useState<MinerView | null>(null);

const [secret, setSecret] = useState("");

const [tick, setTick] = useState(0);

const anchor = useRef({ serverNow: 0, clientNow: 0 });function remember(next: MinerView | null, nextSecret?: string) {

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

}useEffect(() => {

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

}, []);useEffect(() => {

const id = window.setInterval(() => setTick((value) => value + 1), 1000);

return () => window.clearInterval(id);

}, []);useEffect(() => {

if (!secret) return;

const id = window.setInterval(() => {

getMiner({ data: { secret } })

.then((result) => {

if (result.ok && result.view) remember(result.view);

})

.catch(() => undefined);

}, 20000);

return () => window.clearInterval(id);

}, [secret]);const now = anchor.current.serverNow

? anchor.current.serverNow + (Date.now() - anchor.current.clientNow)

: Date.now();

void tick;function finishIntro() {

sessionStorage.setItem("bid-intro", "1");

setScreen(view ? "hub" : "start");

}function unlink() {

remember(null, "");

setScreen("start");

}if (!ready) {

return (
      
        MOBILE MINER
      
    );
  }return (
    
      {screen === "intro" ? (
        
      ) : screen === "start" ? (
         setScreen("link")} />
      ) : screen === "link" ? (
         setScreen("start")}
          onLinked={(nextSecret, nextView) => {
            remember(nextView, nextSecret);
            setScreen("hub");
          }}
        />
      ) : view ? (
         remember(next)}
          secret={secret}
          onUnlink={unlink}
        />
      ) : (
         setScreen("link")} />
      )}
    
  );
}function Intro({ onDone }: { onDone: () => void }) {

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

}, []);return (
    
      
      
        
          GET STARTED
        
      
    
  );
}function Start({ onNext }: { onNext: () => void }) {

return (
    
      
      
        
          LINK X ACCOUNT
        
      
    
  );
}function LinkX({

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

const [copied, setCopied] = useState("");useEffect(() => {

startChallenge()

.then((result) => setChallenge(result))

.catch(() => setError("Could not start. Try again."));

}, []);const post = challenge ? tweetFor(challenge.code) : "";async function copy(text: string, key: string) {

try {

await navigator.clipboard.writeText(text);

setCopied(key);

window.setTimeout(() => setCopied(""), 1500);

} catch {

setError("Copy failed.");

}

}async function verify() {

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

}async function pasteLink() {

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

}return (
    
      
      
        
          YOUR CODE
          {post || "····"}
          
             copy(post, "post")}
              className="flex h-12 items-center justify-center gap-2 rounded-full border border-neon text-sm font-bold text-neon"
            >
              
              {copied === "post" ? "COPIED" : "COPY"}
            
            
              POST ON X
             [blocked]
          
        
        
          X POST LINK
          
            PASTE
          
           setPostUrl(event.target.value)}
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
}function RestoreByCode({ onLinked }: { onLinked: (secret: string, view: MinerView) => void }) {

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
    
      RESTORE WITH CODE
       setCode(e.target.value.toUpperCase())}
        placeholder="ABC123"
        className="mt-2 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
      />
      {error ? {error} : null}
      
        {busy ? "RESTORING…" : "RESTORE"}
      
    
  );
}function Authed({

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

const left = view.electricityUntil ? Math.max(0, view.electricityUntil - now) : 0;return (
    
      
        
        
          Unlink
        
      
      
        {screen === "hub" ?  : null}
        {screen === "tower" ? (
           setScreen("hub")}
          />
        ) : null}
        {screen === "lair" ? (
           setScreen("hub")}
          />
        ) : null}
        {screen === "dash" ? (
          
        ) : null}
        {screen === "wallet" ? (
           setScreen("hub")}
          />
        ) : null}
      
      
         setScreen("dash")} icon={} />
         setScreen("tower")} icon={} />
         setScreen("lair")} icon={} />
         setScreen("wallet")} icon={} />
      
    
  );
}function NavButton({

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

className={flex flex-col items-center gap-1 py-3 text-[10px] font-semibold ${active ? "text-neon" : "text-muted"}}

{icon}

{label}



);

}function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {

return (
    
      
        
      
      {title}
    
  );
}function Hub({

view,

balance,

onOpen,

}: {

view: MinerView;

balance: number;

onOpen: (screen: Screen) => void;

}) {

return (
    
      
        @{view.handle}
        {formatCoins(balance)}
        {TICKER}
      
      {!view.postChecked ? (
        
          Post check is still pending. Electricity will work once the post is confirmed.
        
      ) : null}
      
         onOpen("dash")} icon={} />
         onOpen("tower")} icon={} />
         onOpen("lair")} icon={} />
         onOpen("wallet")} icon={} />
      
    
  );
}function Choice({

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

      {icon}
      {title}
      {body}
    
  );
}function Tower({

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



);

}function Lair({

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



);

}function BuyScreen({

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

const [error, setError] = useState("");async function buy() {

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

}return (
    
      
      
        SELECT YOUR POST · @{view.handle}
        
          {POSTS.map((post) => (
             setPicked(post.id)}
              className={`w-full rounded-2xl border p-4 text-left ${picked === post.id ? "border-neon bg-surface" : "border-line bg-surface-2"}`}
            >
              {post.text}
            
          ))}
        
        {error ? {error} : null}
        
          {busy ? "WORKING…" : mode === "power" ? "BUY ELECTRICITY" : "BUY GRAPHICS CARD"}
        
      
    
  );
}function Dashboard({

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
    
      
        BALANCE
        {formatCoins(balance)}
        {TICKER}
      
      
        ELECTRICITY
        {view.powered ? formatClock(left) : "OFF"}
        {view.powered ? "Time remaining" : "Buy electricity to start mining"}
      
      
        
        
      
       onOpen("tower")} className="h-12 w-full rounded-full border border-neon text-sm font-bold text-neon">
        GO TO TOWER
      
    
  );
}function Stat({ label, value }: { label: string; value: string }) {

return (
    
      {label}
      {value}
    
  );
}function WalletScreen({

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

const [done, setDone] = useState("");async function withdraw() {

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

}return (
    
      
      
        
          AVAILABLE
          {formatCoins(balance)}
        
        
          WITHDRAW ADDRESS
           setAddress(e.target.value)}
            placeholder="0x…"
            className="mt-2 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
          />
        
        
          AMOUNT
           setAmount(e.target.value)}
            placeholder="0"
            inputMode="decimal"
            className="mt-2 w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-base text-fg outline-none"
          />
        
        {error ? {error} : null}
        {done ? {done} : null}
        
          {busy ? "SENDING…" : "WITHDRAW"}
        
        
          {view.withdrawals.map((row) => (
            
              {formatCoins(row.amount)} → {row.address.slice(0, 6)}…{row.address.slice(-4)}
              {row.status}
            
          ))}
        
      
    
  );
}