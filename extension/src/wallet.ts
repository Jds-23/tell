// Main-world script on x.com: the app side of the Wallet Standard, kept minimal and dependency-free.
// Wallets don't inject into extension pages, so the side panel reaches Phantom through here:
// side panel -> background -> content.ts (isolated world) -> window.postMessage -> this script -> wallet.
//
// Wallet Standard handshake (see @wallet-standard/app getWallets):
//   wallet dispatches "wallet-standard:register-wallet" with detail = callback; the app calls callback({ register }).
//   app dispatches "wallet-standard:app-ready" with detail = { register }; wallets already loaded call register(wallet).
import { WALLET_CHANNEL, type WalletEnvelope, type WalletMsg, type WalletReply } from "./messages.ts";

const CHAIN = "solana:mainnet";

interface StdAccount {
  address: string; // base58 for Solana wallets
  publicKey: Uint8Array;
  chains: readonly string[];
  features: readonly string[];
}
interface StdWallet {
  name: string;
  chains: readonly string[];
  accounts: readonly StdAccount[];
  features: Record<string, any>;
}

const wallets = new Set<StdWallet>();
const api = {
  register(...ws: StdWallet[]) {
    for (const w of ws) wallets.add(w);
    return () => {
      for (const w of ws) wallets.delete(w);
    };
  },
};

window.addEventListener("wallet-standard:register-wallet", (e: Event) => {
  const callback = (e as Event & { detail?: unknown }).detail;
  if (typeof callback === "function") {
    try {
      callback(api);
    } catch (err) {
      console.error("[Tell] wallet register callback failed", err);
    }
  }
});
try {
  window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
} catch (err) {
  console.error("[Tell] wallet-standard:app-ready dispatch failed", err);
}

const canSign = (w: StdWallet) =>
  !!w.features["standard:connect"] && !!w.features["solana:signTransaction"] && w.chains.includes(CHAIN);

/** Phantom if present, else the first wallet that can sign Solana mainnet transactions. */
function pickWallet(): StdWallet | null {
  const all = [...wallets];
  return all.find((w) => w.name === "Phantom" && canSign(w)) ?? all.find(canSign) ?? null;
}

let account: StdAccount | null = null;

async function connect(w: StdWallet): Promise<StdAccount> {
  const existing = account && w.accounts.find((a) => a.address === account!.address);
  if (existing) return existing;
  const { accounts } = (await w.features["standard:connect"].connect()) as { accounts: readonly StdAccount[] };
  const acc = (accounts.length ? accounts : w.accounts).find((a) => a.chains.includes(CHAIN)) ?? accounts[0] ?? w.accounts[0];
  if (!acc) throw new Error("Wallet returned no account");
  account = acc;
  return acc;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Turns wallet errors into short messages; user rejection is the common one (Phantom code 4001). */
function errorText(err: any): string {
  const msg = String(err?.message ?? err ?? "");
  if (err?.code === 4001 || /reject|denied|declin|cancel/i.test(msg)) return "You rejected the request in your wallet";
  const code = err?.code ?? err?.error?.code;
  return `${msg || "Wallet error"}${code != null ? ` (code ${code})` : ""}`;
}

async function handle(msg: WalletMsg): Promise<WalletReply> {
  const w = pickWallet();
  if (!w) return { ok: false, error: "Install Phantom to buy" };
  try {
    const acc = await connect(w);
    if (msg.type === "wallet:connect") return { ok: true, pubkey: acc.address };
    if (msg.type === "wallet:sign") {
      const [out] = (await w.features["solana:signTransaction"].signTransaction({
        account: acc,
        transaction: fromBase64(msg.tx),
        chain: CHAIN,
      })) as { signedTransaction: Uint8Array }[];
      if (!out?.signedTransaction) return { ok: false, error: "Wallet returned no signed transaction" };
      return { ok: true, pubkey: acc.address, signedTx: toBase64(out.signedTransaction) };
    }
    return { ok: false, error: "Unknown wallet request" };
  } catch (err: any) {
    // Wallets often reject with a bare "Unexpected error"; keep everything they gave us for debugging.
    console.error(`[Tell] ${msg.type} failed`, {
      wallet: w.name,
      code: err?.code,
      message: err?.message,
      data: err?.data,
      cause: err?.cause,
      error: err,
      txBytes: msg.type === "wallet:sign" ? fromBase64(msg.tx).length : undefined,
    });
    return { ok: false, error: errorText(err) };
  }
}

window.addEventListener("message", async (e: MessageEvent) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const env = e.data as WalletEnvelope | null;
  if (env?.channel !== WALLET_CHANNEL || env.dir !== "req" || typeof env.id !== "string" || !env.msg) return;
  const reply = await handle(env.msg);
  const res: WalletEnvelope = { channel: WALLET_CHANNEL, dir: "res", id: env.id, reply };
  window.postMessage(res, location.origin);
});
