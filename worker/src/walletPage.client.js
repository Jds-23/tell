// Tell wallet page (served by the worker at /wallet). Wallets only inject into real web pages, not
// extension pages, so the extension opens this page to connect a wallet (tab) or sign a buy (popup).
// It talks back to the extension with chrome.runtime.sendMessage(<extension id>), allowed by the
// extension's externally_connectable. Plain JS: the worker serves this file as text.
//
// URL: /wallet?ext=<extension id>&job=<job id>
// Extension replies to { type: "job:get", job } with { ok, kind: "connect" | "sign", tx?, taker?, name? }
// and takes the result as { type: "job:done", job, reply: WalletReply }.

const CHAIN = "solana:mainnet";
const params = new URLSearchParams(location.search);
const EXT = params.get("ext") ?? "";
const JOB = params.get("job") ?? "";

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---- Wallet Standard (app side), same handshake as @wallet-standard/app ----
const wallets = new Set();
const api = {
	register(...ws) {
		for (const w of ws) wallets.add(w);
		render();
		return () => {
			for (const w of ws) wallets.delete(w);
			render();
		};
	},
};
window.addEventListener("wallet-standard:register-wallet", (e) => {
	if (typeof e.detail === "function") e.detail(api);
});
window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));

const canSign = (w) =>
	!!w.features["standard:connect"] && !!w.features["solana:signTransaction"] && w.chains.includes(CHAIN);
const solanaWallets = () => [...wallets].filter(canSign);
const activeAccount = (w) => w.accounts.find((a) => a.chains.includes(CHAIN)) ?? w.accounts[0] ?? null;

async function connect(w) {
	const live = activeAccount(w);
	if (live) return live;
	const { accounts } = await w.features["standard:connect"].connect();
	const acc = activeAccount(w) ?? accounts.find((a) => a.chains.includes(CHAIN)) ?? accounts[0];
	if (!acc) throw new Error(`${w.name} has no Solana account`);
	return acc;
}

function toBase64(bytes) {
	let s = "";
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}
function fromBase64(b64) {
	const s = atob(b64);
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
	return out;
}

/** Short, human message for a wallet error. Wallets that aren't set up often throw a bare error. */
function errorText(w, err) {
	const msg = String(err?.message ?? err ?? "");
	if (err?.code === 4001 || /reject|denied|declin|cancel/i.test(msg)) return "You cancelled in your wallet.";
	if (/not.*set ?up|no account|onboard|locked|not initiali[sz]ed/i.test(msg))
		return `${w.name} isn't set up yet. Finish setting it up, or pick another wallet.`;
	const code = err?.code != null ? ` (code ${err.code})` : "";
	return `${w.name}: ${msg || "something went wrong"}${code}`;
}

// ---- extension messaging ----
function toExt(msg) {
	return new Promise((resolve) => {
		if (!globalThis.chrome?.runtime?.sendMessage || !EXT) return resolve(null);
		try {
			chrome.runtime.sendMessage(EXT, msg, (res) => resolve(chrome.runtime.lastError ? null : (res ?? null)));
		} catch {
			resolve(null);
		}
	});
}

// ---- page state ----
let job = null; // { kind, tx?, taker?, name? }
let busy = null; // wallet name being connected / asked to sign
let done = null; // final message
const errors = new Map(); // wallet name -> error text
let fatal = null;

async function choose(w) {
	if (busy || done) return;
	busy = w.name;
	errors.delete(w.name);
	render();
	try {
		const acc = await connect(w);
		if (job.kind === "connect") {
			await finish({ ok: true, pubkey: acc.address, name: w.name }, `Connected ${w.name}. You can close this tab.`);
			return;
		}
		// Sign: the transaction pays from `taker`; the wallet can only sign for its active account.
		if (job.taker && acc.address !== job.taker) {
			await finish(
				{ ok: false, code: "account_changed", pubkey: acc.address, name: w.name, error: "Your wallet is on a different account" },
				"Your wallet is on another account. Tell is getting a new price for it.",
			);
			return;
		}
		const [out] = await w.features["solana:signTransaction"].signTransaction({
			account: acc,
			transaction: fromBase64(job.tx),
			chain: CHAIN,
		});
		if (!out?.signedTransaction) throw new Error("Wallet returned no signed transaction");
		await finish({ ok: true, pubkey: acc.address, name: w.name, signedTx: toBase64(out.signedTransaction) }, "Signed. Sending your buy…");
	} catch (err) {
		console.error(`[Tell] ${job.kind} with ${w.name} failed`, { code: err?.code, message: err?.message, data: err?.data, error: err });
		errors.set(w.name, errorText(w, err));
		busy = null;
		render();
	}
}

async function finish(reply, message) {
	done = message;
	busy = null;
	render();
	await toExt({ type: "job:done", job: JOB, reply });
}

// ---- view ----
function render() {
	const root = $("#app");
	if (!root) return;
	const title = job?.kind === "sign" ? "Approve your buy" : "Connect a wallet";
	let body;
	if (fatal) body = `<p class="note err">${esc(fatal)}</p>`;
	else if (!job) body = `<p class="note">Loading…</p>`;
	else if (done) body = `<p class="note ok">${esc(done)}</p>`;
	else {
		const list = solanaWallets();
		const rows = list.map((w) => {
			const err = errors.get(w.name);
			const state = busy === w.name ? (job.kind === "sign" ? "Approve in wallet…" : "Connecting…") : job.name === w.name ? "Last used" : "";
			return `<li><button type="button" data-wallet="${esc(w.name)}"${busy ? " disabled" : ""}>
	${w.icon ? `<img src="${esc(w.icon)}" alt="" width="32" height="32">` : `<span class="ph"></span>`}
	<span class="nm">${esc(w.name)}</span><span class="st">${esc(state)}</span></button>
	${err ? `<p class="row-err" role="alert">${esc(err)}</p>` : ""}</li>`;
		});
		body = list.length
			? `<p class="note">${job.kind === "sign" ? "Pick the wallet to sign with." : "Pick a Solana wallet. Tell never holds your funds or keys."}</p><ol>${rows.join("")}</ol>`
			: `<p class="note">No Solana wallet found in this browser. Install <a href="https://phantom.com/download" target="_blank" rel="noopener">Phantom</a>, set it up, then reload this page.</p>`;
	}
	root.innerHTML = `<h1>${title}</h1>${body}`;
}

document.addEventListener("click", (e) => {
	const b = e.target.closest?.("[data-wallet]");
	if (!b || b.disabled) return;
	const w = solanaWallets().find((x) => x.name === b.dataset.wallet);
	if (w) choose(w);
});

(async () => {
	render();
	if (!EXT || !JOB) {
		fatal = "Open this page from the Tell extension.";
		return render();
	}
	const res = await toExt({ type: "job:get", job: JOB });
	if (!res?.ok) {
		fatal = res?.error ?? "This request has expired. Start again from the Tell panel.";
		return render();
	}
	job = res;
	render();
	// Signing with the wallet used before: ask it straight away (it was already approved for this site).
	if (job.kind === "sign" && job.name) {
		await new Promise((r) => setTimeout(r, 300)); // let wallets register
		const w = solanaWallets().find((x) => x.name === job.name);
		if (w) choose(w);
	}
})();
