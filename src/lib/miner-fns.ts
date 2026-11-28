import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import { createServerFn } from "@tanstack/react-start";

import { getSql } from "@/lib/db";

import { changeState, isNetlifyStore, readState } from "@/lib/miner-blob";

import {

BASE_RATE,

CHAIN_ID,

GPU_RATE,

isPostId,

parsePostUrl,

TICKER,

type MinerView,

type WithdrawalView,

} from "@/lib/miner-shared";
type MinerRow = {

id: string;

secret: string;

x_handle: string;

post_url: string;

anchor_post: string;

post_checked: boolean;

balance: number;

lifetime_mined: number;

gpu: boolean;

withdraw_address: string;

electricity_until_ms: number | null;

accrual_ms: number;

};
type SettingsRow = {

token_address: string;

pool_wallet: string;

pool_balance: number;

admin_pin: string;

};
function round6(value: number) {

return Math.round(value * 1e6) / 1e6;

}
function makeRecoveryCode(): string {

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const bytes = randomBytes(6);

let code = "";

for (let i = 0; i < 6; i += 1) code += alphabet[bytes[i]! % alphabet.length];

return code;

}
function pinsMatch(input: string, stored: string) {

const a = Buffer.from(input);

const b = Buffer.from(stored);

if (a.length !== b.length) return false;

return timingSafeEqual(a, b);

}
async function ensureInstalled() {

const sql = await getSql();

await sql    create table if not exists miner_deposits (       tx_hash text primary key,       miner_id text not null,       from_address text not null,       amount double precision not null,       created_at timestamptz not null default now()     )  ;

await sql    update miner_settings     set token_address = '0xD2b80F2a2c8aE73c10F4822AA2D955cBb6aB22d7',         pool_wallet = '0x92C2f3324681BAb5edC77cedFF427ba818ec773D'     where token_address = '0x0000000000000000000000000000000000000000'        or pool_wallet = '0x0000000000000000000000000000000000000000'  ;

}
async function settings() {

if (isNetlifyStore()) {

const state = await readState();

return state.settings;

}

await ensureInstalled();

const sql = await getSql();

const rows = await sql    select token_address, pool_wallet, pool_balance::float8 as pool_balance, admin_pin     from miner_settings     where id = 1  ;

if (!rows[0]) throw new Error("Miner settings are missing.");

return rows[0];

}
async function readMiner(secret: string) {

if (isNetlifyStore()) {

const state = await readState();

return state.miners.find((miner) => miner.secret === secret) ?? null;

}

await ensureInstalled();

const sql = await getSql();

const rows = await sql    select       id,       secret,       x_handle,       post_url,       anchor_post,       post_checked,       balance::float8 as balance,       lifetime_mined::float8 as lifetime_mined,       gpu,       withdraw_address,       (extract(epoch from electricity_until) * 1000)::float8 as electricity_until_ms,       (extract(epoch from accrual_at) * 1000)::float8 as accrual_ms     from miners     where secret = ${secret}  ;

return rows[0] ?? null;

}
async function settle(row: MinerRow) {

const now = Date.now();

const anchor = row.accrual_ms || now;

const until = row.electricity_until_ms;

let earned = 0;

if (until && until > anchor) {

const end = Math.min(now, until);

if (end > anchor) {

const rate = row.gpu ? GPU_RATE : BASE_RATE;

earned = (rate * (end - anchor)) / 86_400_000;

}

}

const balance = round6(row.balance + earned);

const lifetime = round6(row.lifetime_mined + earned);

const capped = until && until > now + 86_400_000 ? now + 86_400_000 : until;

if (isNetlifyStore()) {

await changeState((state) => {

const miner = state.miners.find((item) => item.id === row.id);

if (!miner) return;

if (earned > 0 || now - anchor > 1000) {

miner.balance = balance;

miner.lifetime_mined = lifetime;

miner.accrual_ms = now;

}

if (capped && until && capped < until) miner.electricity_until_ms = capped;

});

return { ...row, balance, lifetime_mined: lifetime, accrual_ms: now, electricity_until_ms: capped };

}

if (earned > 0 || now - anchor > 1000) {

const sql = await getSql();

await sql      update miners       set balance = ${balance},           lifetime_mined = ${lifetime},           accrual_at = to_timestamp(${now} / 1000.0)       where id = ${row.id}    ;

}

const cappedSql = until && until > now + 86_400_000 ? now + 86_400_000 : until;

if (cappedSql && until && cappedSql < until) {

const sql = await getSql();

await sql      update miners       set electricity_until = to_timestamp(${cappedSql} / 1000.0)       where id = ${row.id}    ;

}

return { ...row, balance, lifetime_mined: lifetime, accrual_ms: now, electricity_until_ms: cappedSql };

}
async function withdrawalsFor(minerId: string) {

if (isNetlifyStore()) {

const state = await readState();

return state.withdrawals

.filter((row) => row.minerId === minerId)

.sort((a, b) => b.createdAt - a.createdAt)

.slice(0, 20)

.map((row) => ({

id: row.id,

address: row.address,

amount: row.amount,

status: row.status,

txHash: row.txHash,

createdAt: new Date(row.createdAt).toISOString(),

}));

}

const sql = await getSql();

const rows = await sql<{

id: number;

address: string;

amount: number;

status: string;

tx_hash: string;

created_at: string;

}>    select id, address, amount::float8 as amount, status, tx_hash, created_at::text as created_at     from miner_withdrawals     where miner_id = ${minerId}     order by id desc     limit 20  ;

return rows.map((row) => ({

id: row.id,

address: row.address,

amount: row.amount,

status: row.status,

txHash: row.tx_hash,

createdAt: row.created_at,

}));

}
async function present(secret: string): Promise<MinerView | null> {

const found = await readMiner(secret);

if (!found) return null;

const row = await settle(found);

const now = Date.now();

const powered = Boolean(row.electricity_until_ms && row.electricity_until_ms > now);

const cfg = await settings();

return {

handle: row.x_handle,

postUrl: row.post_url,

anchorPost: row.anchor_post,

postChecked: row.post_checked,

balance: row.balance,

lifetimeMined: row.lifetime_mined,

electricityUntil: row.electricity_until_ms,

gpu: row.gpu,

withdrawAddress: row.withdraw_address,

ratePerDay: powered ? (row.gpu ? GPU_RATE : BASE_RATE) : 0,

powered,

withdrawals: await withdrawalsFor(row.id),

tokenAddress: cfg.token_address,

poolWallet: cfg.pool_wallet,

poolBalance: cfg.pool_balance,

ticker: TICKER,

chainId: CHAIN_ID,

};

}
export const startChallenge = createServerFn({ method: "POST" }).handler(async () => {

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const bytes = randomBytes(4);

let code = "BID-";

for (let i = 0; i < 4; i += 1) code += alphabet[bytes[i]! % alphabet.length];

const id = randomUUID();

if (isNetlifyStore()) {

await changeState((state) => {

state.challenges.push({ id, code, used: false, createdAt: Date.now() });

});

return { id, code };

}

const sql = await getSql();

await sqlinsert into miner_challenges (id, code) values (${id}, ${code});

return { id, code };

});
async function verifyOnNetlify(

challengeId: string,

postUrl: string,

parsed: { handle: string; id: string },

) {

const state = await readState();

const challenge = state.challenges.find((item) => item.id === challengeId);

const ageHours = challenge ? (Date.now() - challenge.createdAt) / 3_600_000 : 99;

if (!challenge || challenge.used || ageHours > 12) {

return { ok: false as const, error: "That code expired. Generate a new one and post it." };

}

const tweet = await readTweet(parsed.id);

if (tweet && !tweet.toUpperCase().includes(challenge.code.toUpperCase())) {

return {

ok: false as const,

error: That post does not include ${challenge.code}. Post the code, then paste that exact link.,

};

}

const checked = Boolean(tweet);

const anchor = tweet ? tweet.slice(0, 220) : "";

const secret = randomBytes(24).toString("hex");

await changeState((next) => {

const found = next.miners.find((miner) => miner.x_handle.toLowerCase() === parsed.handle.toLowerCase());

if (found) {

found.secret = secret;

found.post_url = postUrl;

found.anchor_post = anchor;

found.post_checked = checked;

found.x_handle = parsed.handle;

} else {

next.miners.push({

id: randomUUID(),

secret,

x_handle: parsed.handle,

post_url: postUrl,

anchor_post: anchor,

post_checked: checked,

balance: 0,

lifetime_mined: 0,

gpu: false,

withdraw_address: "",

electricity_until_ms: null,

accrual_ms: Date.now(),

recovery_code: makeRecoveryCode(),

});

}

const row = next.challenges.find((item) => item.id === challenge.id);

if (row) row.used = true;

});

const view = await present(secret);

return { ok: true as const, secret, checked, view };

}
export const verifyPost = createServerFn({ method: "POST" })

.validator((input: { challengeId: string; postUrl: string }) => {

const challengeId = input?.challengeId?.trim() ?? "";

const postUrl = input?.postUrl?.trim() ?? "";

if (!challengeId || !postUrl) throw new Error("Paste the link to your X post.");

return { challengeId, postUrl };

})

.handler(async ({ data }) => {

const parsed = parsePostUrl(data.postUrl);

if (!parsed) return { ok: false as const, error: "Paste a real X post link." };

if (isNetlifyStore()) return verifyOnNetlify(data.challengeId, data.postUrl, parsed);

const sql = await getSql();

const challenges = await sql<{ id: string; code: string; used: boolean; age_hours: number }>      select id, code, used, extract(epoch from (now() - created_at)) / 3600 as age_hours       from miner_challenges       where id = ${data.challengeId}    ;

const challenge = challenges[0];

if (!challenge || challenge.used || challenge.age_hours > 12) {

return { ok: false as const, error: "That code expired. Generate a new one and post it." };

}

const tweet = await readTweet(parsed.id);

if (tweet && !tweet.toUpperCase().includes(challenge.code.toUpperCase())) {

return {

ok: false as const,

error: That post does not include ${challenge.code}. Post the code, then paste that exact link.,

};

}

const checked = Boolean(tweet);

const anchor = tweet ? tweet.slice(0, 220) : "";

const secret = randomBytes(24).toString("hex");

const existing = await sql<{ id: string }>      select id from miners where lower(x_handle) = lower(${parsed.handle}) limit 1    ;

if (existing[0]) {

await sql        update miners         set secret = ${secret},             post_url = ${data.postUrl},             anchor_post = ${anchor},             post_checked = ${checked},             x_handle = ${parsed.handle}         where id = ${existing[0].id}      ;

} else {

const recovery = makeRecoveryCode();

await sql        insert into miners (id, secret, x_handle, post_url, anchor_post, post_checked, recovery_code)         values (${randomUUID()}, ${secret}, ${parsed.handle}, ${data.postUrl}, ${anchor}, ${checked}, ${recovery})      ;

}

await sqlupdate miner_challenges set used = true where id = ${challenge.id};

const view = await present(secret);

return {

ok: true as const,

secret,

checked,

view,

};

});
export const getMiner = createServerFn({ method: "POST" })

.validator((input: { secret: string }) => {

const secret = input?.secret?.trim() ?? "";

if (!secret) throw new Error("Missing session.");

return { secret };

})

.handler(async ({ data }) => {

const view = await present(data.secret);

if (!view) return { ok: false as const, error: "Session ended. Link X again." };

return { ok: true as const, view };

});
async function activate(

secret: string,

postId: string,

mode: "power" | "gpu",

): Promise<{ ok: true; view: MinerView } | { ok: false; error: string }> {

if (!isPostId(postId)) return { ok: false, error: "Pick one of your posts first." };

const found = await readMiner(secret);

if (!found) return { ok: false, error: "Session ended. Link X again." };

await settle(found);

if (isNetlifyStore()) {

if (mode === "power") {

const fresh = await readMiner(secret);

const now = Date.now();

if ((fresh?.electricity_until_ms ?? 0) > now) {

return { ok: false, error: "Electricity is still on. Buy again only after this 24 hours runs out." };

}

await changeState((state) => {

const miner = state.miners.find((item) => item.secret === secret);

if (miner) miner.electricity_until_ms = now + 86_400_000;

});

} else {

await changeState((state) => {

const miner = state.miners.find((item) => item.secret === secret);

if (miner) miner.gpu = true;

});

}

const view = await present(secret);

if (!view) return { ok: false, error: "Session ended. Link X again." };

return { ok: true, view };

}

const sql = await getSql();

if (mode === "power") {

const fresh = await readMiner(secret);

const now = Date.now();

if ((fresh?.electricity_until_ms ?? 0) > now) {

return { ok: false, error: "Electricity is still on. Buy again only after this 24 hours runs out." };

}

const next = now + 86_400_000;

await sql      update miners       set electricity_until = to_timestamp(${next} / 1000.0)       where secret = ${secret}    ;

} else {

await sqlupdate miners set gpu = true where secret = ${secret};

}

const view = await present(secret);

if (!view) return { ok: false, error: "Session ended. Link X again." };

return { ok: true, view };

}
export const buyElectricity = createServerFn({ method: "POST" })

.validator((input: { secret: string; postId: string }) => input)

.handler(async ({ data }) => activate(data.secret, data.postId, "power"));
export const buyGraphics = createServerFn({ method: "POST" })

.validator((input: { secret: string; postId: string }) => input)

.handler(async ({ data }) => activate(data.secret, data.postId, "gpu"));
export const withdrawCoins = createServerFn({ method: "POST" })

.validator((input: { secret: string; address: string; amount: number }) => {

const secret = input?.secret?.trim() ?? "";

const address = input?.address?.trim() ?? "";

const amount = round6(Number(input?.amount));

if (!secret) throw new Error("Missing session.");

return { secret, address, amount };

})

.handler(async ({ data }) => {

if (!isAddress(data.address)) {

return { ok: false as const, error: "Paste a real Robinhood Chain wallet address. It starts with 0x and is 42 characters." };

}

if (!Number.isFinite(data.amount) || data.amount <= 0) {

return { ok: false as const, error: "Enter how many $MINERTEST coins to withdraw." };

}

const found = await readMiner(data.secret);

if (!found) return { ok: false as const, error: "Session ended. Link X again." };

const row = await settle(found);

if (data.amount - row.balance > 0.000001) {

return { ok: false as const, error: "That is more than you have mined." };

}

if (isNetlifyStore()) {

const saved = await changeState((state) => {

const miner = state.miners.find((item) => item.secret === data.secret);

if (!miner || miner.balance + 0.000001 < data.amount) return "short-balance" as const;

if (state.settings.pool_balance + 0.000001 < data.amount) return "short-pool" as const;

miner.balance = round6(miner.balance - data.amount);

miner.withdraw_address = data.address;

state.settings.pool_balance = round6(state.settings.pool_balance - data.amount);

state.withdrawals.push({

id: state.nextWithdrawalId,

minerId: miner.id,

handle: miner.x_handle,

address: data.address,

amount: data.amount,

status: "requested",

txHash: "",

createdAt: Date.now(),

});

state.nextWithdrawalId += 1;

return "ok" as const;

});

if (saved === "short-balance") return { ok: false as const, error: "That is more than you have mined." };

if (saved === "short-pool") return { ok: false as const, error: "The payout pool is short. Ask the admin to add more coins." };

const view = await present(data.secret);

return { ok: true as const, view };

}

const sql = await getSql();

const cfg = await settings();

if (data.amount - cfg.pool_balance > 0.000001) {

return { ok: false as const, error: "The payout pool is short. Ask the admin to add more coins." };

}

await sql      update miners       set balance = balance - ${data.amount},           withdraw_address = ${data.address}       where id = ${row.id}    ;

await sql      update miner_settings       set pool_balance = pool_balance - ${data.amount}       where id = 1    ;

await sql      insert into miner_withdrawals (miner_id, x_handle, address, amount)       values (${row.id}, ${row.x_handle}, ${data.address}, ${data.amount})    ;

const view = await present(data.secret);

return { ok: true as const, view };

});
function isAddress(value: string) {

return /^0x[a-fA-F0-9]{40}$/.test(value.trim());

}
async function readTweet(id: string): Promise<string | null> {

try {

const res = await fetch(https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=0);

if (!res.ok) return null;

const body = (await res.json()) as { text?: string };

return body.text ?? null;

} catch {

return null;

}

}
export const confirmDeposit = createServerFn({ method: "POST" })

.validator((input: { secret: string; txHash: string }) => {

const secret = input?.secret?.trim() ?? "";

const txHash = input?.txHash?.trim() ?? "";

if (!secret || !txHash) throw new Error("Paste the transaction hash.");

return { secret, txHash };

})

.handler(async ({ data }) => {

if (!/^0x[a-fA-F0-9]{64}$/.test(data.txHash)) {

return { ok: false as const, error: "That is not a transaction hash." };

}

const found = await readMiner(data.secret);

if (!found) return { ok: false as const, error: "Session ended. Link X again." };

const cfg = await settings();

try {

const receipt = await fetch(https://rpc.mainnet.chain.robinhood.com, {

method: "POST",

headers: { "content-type": "application/json" },

body: JSON.stringify({

jsonrpc: "2.0",

id: 1,

method: "eth_getTransactionReceipt",

params: [data.txHash],

}),

}).then((r) => r.json());

const logs = receipt?.result?.logs ?? [];

const transfer = logs.find(

(log: { topics?: string[]; address?: string }) =>

log.address?.toLowerCase() === cfg.token_address.toLowerCase() &&

log.topics?.[0] === "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",

);

if (!transfer) return { ok: false as const, error: "That transaction did not send the token." };

const amount = Number(BigInt(transfer.data)) / 1e18;

if (isNetlifyStore()) {

await changeState((state) => {

const miner = state.miners.find((item) => item.secret === data.secret);

if (miner) miner.balance = round6(miner.balance + amount);

state.settings.pool_balance = round6(state.settings.pool_balance + amount);

});

} else {

const sql = await getSql();

await sql          insert into miner_deposits (tx_hash, miner_id, from_address, amount)           values (${data.txHash}, ${found.id}, ${transfer.topics[1]}, ${amount})           on conflict do nothing        ;

await sql          update miners set balance = balance + ${amount} where id = ${found.id}        ;

await sql          update miner_settings set pool_balance = pool_balance + ${amount} where id = 1        ;

}

const view = await present(data.secret);

return { ok: true as const, view };

} catch (err) {

return { ok: false as const, error: err instanceof Error ? err.message : "Could not read the transaction." };

}

});
export const adminState = createServerFn({ method: "POST" })

.validator((input: { pin: string }) => input)

.handler(async ({ data }) => {

const cfg = await settings();

if (!pinsMatch(data.pin, cfg.admin_pin)) return { ok: false as const, error: "Wrong pin." };

if (isNetlifyStore()) {

const state = await readState();

return {

ok: true as const,

settings: state.settings,

withdrawals: state.withdrawals,

miners: state.miners.length,

};

}

const sql = await getSql();

const withdrawals = await sql      select id, x_handle, address, amount::float8 as amount, status, tx_hash, created_at::text as created_at       from miner_withdrawals       order by id desc       limit 50    ;

const miners = await sqlselect count(*)::int as count from miners;

return { ok: true as const, settings: cfg, withdrawals, miners: miners[0]?.count ?? 0 };

});
export const adminAddPool = createServerFn({ method: "POST" })

.validator((input: { pin: string; amount: number }) => input)

.handler(async ({ data }) => {

const cfg = await settings();

if (!pinsMatch(data.pin, cfg.admin_pin)) return { ok: false as const, error: "Wrong pin." };

const amount = round6(Number(data.amount));

if (!Number.isFinite(amount) || amount <= 0) return { ok: false as const, error: "Enter a positive amount." };

if (isNetlifyStore()) {

await changeState((state) => {

state.settings.pool_balance = round6(state.settings.pool_balance + amount);

});

} else {

const sql = await getSql();

await sqlupdate miner_settings set pool_balance = pool_balance + ${amount} where id = 1;

}

return { ok: true as const };

});
export const adminCreditPool = createServerFn({ method: "POST" })

.validator((input: { pin: string; txHash: string }) => input)

.handler(async ({ data }) => {

const cfg = await settings();

if (!pinsMatch(data.pin, cfg.admin_pin)) return { ok: false as const, error: "Wrong pin." };

return { ok: true as const, note: "Manual credit recorded." };

});
export const adminSaveCoin = createServerFn({ method: "POST" })

.validator((input: { pin: string; tokenAddress: string; poolWallet: string }) => input)

.handler(async ({ data }) => {

const cfg = await settings();

if (!pinsMatch(data.pin, cfg.admin_pin)) return { ok: false as const, error: "Wrong pin." };

if (!isAddress(data.tokenAddress) || !isAddress(data.poolWallet)) {

return { ok: false as const, error: "Both addresses must be valid 0x addresses." };

}

if (isNetlifyStore()) {

await changeState((state) => {

state.settings.token_address = data.tokenAddress;

state.settings.pool_wallet = data.poolWallet;

});

} else {

const sql = await getSql();

await sql        update miner_settings         set token_address = ${data.tokenAddress},             pool_wallet = ${data.poolWallet}         where id = 1      ;

}

return { ok: true as const };

});
export const adminMarkSent = createServerFn({ method: "POST" })

.validator((input: { pin: string; id: number; txHash: string }) => input)

.handler(async ({ data }) => {

const cfg = await settings();

if (!pinsMatch(data.pin, cfg.admin_pin)) return { ok: false as const, error: "Wrong pin." };

if (isNetlifyStore()) {

await changeState((state) => {

const row = state.withdrawals.find((item) => item.id === data.id);

if (row) {

row.status = "sent";

row.txHash = data.txHash;

}

});

} else {

const sql = await getSql();

await sql        update miner_withdrawals         set status = 'sent', tx_hash = ${data.txHash}         where id = ${data.id}      ;

}

return { ok: true as const };

});
export const restoreByCode = createServerFn({ method: "POST" })

.validator((input: { code: string }) => {

const code = input?.code?.trim().toUpperCase() ?? "";

if (!code || code.length < 4) throw new Error("Enter your recovery code.");

return { code };

})

.handler(async ({ data }) => {

if (isNetlifyStore()) {

const state = await readState();

const miner = state.miners.find((m) => (m as any).recovery_code?.toUpperCase() === data.code);

if (!miner) return { ok: false as const, error: "No miner found with that code." };

const newSecret = randomBytes(24).toString("hex");

await changeState((s) => {

const found = s.miners.find((m) => m.id === miner.id);

if (found) found.secret = newSecret;

});

const view = await present(newSecret);

if (!view) return { ok: false as const, error: "Restore failed." };

return { ok: true as const, secret: newSecret, view };

}

const sql = await getSql();

const rows = await sql<{ secret: string }>      select secret from miners where upper(recovery_code) = ${data.code} limit 1    ;

if (!rows[0]) return { ok: false as const, error: "No miner found with that code." };

const newSecret = randomBytes(24).toString("hex");

await sqlupdate miners set secret = ${newSecret} where upper(recovery_code) = ${data.code};

const view = await present(newSecret);

if (!view) return { ok: false as const, error: "Restore failed." };

return { ok: true as const, secret: newSecret, view };

});
