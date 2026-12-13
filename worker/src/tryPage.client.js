// Tell /try page client (served inline by the worker at /try). Plain JS: the worker serves this file as text.
// Each .ec-badge pill fetches its check from /try/panel (3 at a time, one fetch per token + post time),
// shows the verdict colour and label, and opens the panel in a drawer when clicked.

const LABEL = { red: "High risk", yellow: "Be careful", green: "Looks okay", unknown: "Not enough data" };
const BRAND = "Tell";
const MAX_PARALLEL = 3;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LOADING = `<div class="ec loading"><section class="verdict"><p><i class="pulse" aria-hidden="true"></i>Checking who's selling since this post…</p></section></div>`;
const failHtml = (msg) =>
	`<div class="ec unknown" data-level="unknown"><section class="verdict"><span class="pill">Couldn't check</span><p>${esc(msg)}</p></section></div>`;

// ---- fetching ----
/** key -> Promise<{ ok, html, level, ambiguous }> */
const results = new Map();
const queue = [];
let running = 0;

const keyOf = (kind, value, since) => `${kind}=${value}&since=${since}`;

function pump() {
	while (running < MAX_PARALLEL && queue.length) {
		const job = queue.shift();
		running++;
		job().finally(() => {
			running--;
			pump();
		});
	}
}

/** The check for one token + post time, fetched once. `urgent` jumps the queue (a click). */
function check(kind, value, since, urgent = false) {
	const key = keyOf(kind, value, since);
	const hit = results.get(key);
	if (hit) {
		if (urgent && hit.start) {
			// still queued: start it now
			const i = queue.indexOf(hit.start);
			if (i > 0) queue.unshift(...queue.splice(i, 1));
		}
		return hit.promise;
	}
	let start;
	const promise = new Promise((resolve) => {
		start = () =>
			load(kind, value, since).then((r) => {
				entry.start = null;
				resolve(r);
			});
	});
	const entry = { promise, start };
	results.set(key, entry);
	if (urgent) queue.unshift(start);
	else queue.push(start);
	pump();
	return promise;
}

async function load(kind, value, since) {
	const q = new URLSearchParams({ [kind]: value, since: String(since) });
	try {
		const res = await fetch(`/try/panel?${q}`);
		let html = (await res.text()).trim();
		if (!html.startsWith('<div class="ec')) html = failHtml("Couldn't reach CoinGecko. Try again in a moment.");
		// The panel's <img onerror> is blocked by this page's CSP; broken logos are removed below instead.
		html = html.replace(/ onerror="[^"]*"/g, "");
		const doc = new DOMParser().parseFromString(html, "text/html");
		const root = doc.querySelector(".ec");
		const level = root?.dataset.level ?? "unknown";
		const ambiguous = !!doc.querySelector("[data-pick-ca]");
		if (!res.ok) results.delete(keyOf(kind, value, since)); // let a later click retry
		return { ok: res.ok, html, level, ambiguous };
	} catch {
		results.delete(keyOf(kind, value, since));
		return { ok: false, html: failHtml("Couldn't reach Tell. Check your connection and try again."), level: "unknown", ambiguous: false };
	}
}

// ---- pills ----
function setPill(pill, r) {
	const label = pill.querySelector(".ec-label");
	if (!r) {
		pill.dataset.level = "loading";
		label.textContent = "Checking…";
		return;
	}
	pill.dataset.level = r.ok ? r.level : "unknown";
	label.textContent = !r.ok ? BRAND : r.ambiguous ? "Which one?" : LABEL[r.level] ?? BRAND;
}

const pills = [...document.querySelectorAll("button.ec-badge[data-kind]")];
for (const pill of pills) {
	setPill(pill, null);
	const { kind, value, since } = pill.dataset;
	check(kind, value, since).then((r) => setPill(pill, r));
	pill.addEventListener("click", () => openDrawer(pill));
}

// ---- drawer ----
const root = document.getElementById("drawer-root");
const drawer = root.querySelector(".drawer");
const body = root.querySelector(".drawer-body");
const back = root.querySelector(".back");
const page = document.getElementById("page");
let opener = null;
let view = null; // { kind, value, since }
let history = [];
let closeTimer = 0;

async function show(target) {
	view = target;
	back.hidden = history.length === 0;
	const key = keyOf(target.kind, target.value, target.since);
	const cached = results.get(key);
	body.innerHTML = LOADING;
	const r = await (cached ? cached.promise : check(target.kind, target.value, target.since, true));
	if (view !== target) return; // user moved on
	body.innerHTML = r.html;
	if (opener && history.length === 0) setPill(opener, r);
}

function openDrawer(pill) {
	clearTimeout(closeTimer);
	if (opener && opener !== pill) opener.setAttribute("aria-expanded", "false");
	opener = pill;
	pill.setAttribute("aria-expanded", "true");
	history = [];
	const { kind, value, since } = pill.dataset;
	show({ kind, value, since }); // a failed check was dropped from results, so this retries it
	root.hidden = false;
	page.inert = true;
	document.documentElement.style.overflow = "hidden";
	if (reduceMotion.matches) root.classList.add("open");
	else requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("open")));
	root.querySelector(".close").focus();
}

function closeDrawer() {
	if (root.hidden) return;
	root.classList.remove("open");
	page.inert = false;
	document.documentElement.style.overflow = "";
	view = null;
	const done = () => {
		if (!root.classList.contains("open")) root.hidden = true;
	};
	if (reduceMotion.matches) done();
	else closeTimer = setTimeout(done, 280);
	if (opener) {
		opener.setAttribute("aria-expanded", "false");
		opener.focus();
	}
}

root.addEventListener("click", (e) => {
	if (e.target.closest("[data-close]")) return closeDrawer();
	const pick = e.target.closest("[data-pick-ca]");
	if (pick && view) {
		history.push(view);
		show({ kind: "ca", value: pick.dataset.pickCa, since: view.since });
		body.focus();
	}
});

back.addEventListener("click", () => {
	const prev = history.pop();
	if (prev) show(prev);
	if (!history.length) root.querySelector(".close").focus();
});

// Broken token logos: drop them (the panel's own onerror is not allowed by the CSP).
body.addEventListener("error", (e) => e.target.tagName === "IMG" && e.target.remove(), true);

document.addEventListener("keydown", (e) => {
	if (root.hidden) return;
	if (e.key === "Escape") {
		e.preventDefault();
		closeDrawer();
	} else if (e.key === "Tab") {
		// keep focus in the dialog
		const items = [...drawer.querySelectorAll("button:not([hidden]),a[href],summary,[tabindex]:not([tabindex='-1'])")].filter(
			(el) => el.offsetParent !== null,
		);
		if (!items.length) return;
		const first = items[0];
		const last = items[items.length - 1];
		if (e.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first.focus();
		}
	}
});

// ---- post times in the reader's time zone ----
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
for (const t of document.querySelectorAll(".post time[datetime]")) {
	const d = new Date(t.getAttribute("datetime"));
	if (!Number.isNaN(d.getTime())) t.textContent = `${timeFmt.format(d)} · ${dateFmt.format(d)}`;
}
