// Sharing an award: the share row under a win's award block on the end
// screen. The design is in the workspace's
// files/projects/mars-watneys-outpost-expeditions/social-sharing.md.
//
// Every button is the player's own action in their own browser: a network's
// share window opens with the post prepared, and the player posts it there.
// No network's scripts are loaded, and nothing is sent anywhere until a
// button is pressed. The link points at a preview page for the mission and
// medal (share/<mission>-<medal>.html), whose tags give the post its picture.

const GAME_URL = "https://astro-game-lab.github.io/mars-watneys-outpost-expeditions/";
const GAME_NAME = "Mars: Watney's Outpost – Expeditions";
const SHARE_TAG = "#MarsWatneysOutpost";

// The networks with a button, in the row's order. The rest are reached
// through Share… (phones) or Copy text.
const SHARE_NETWORKS = [
  { id: "x", name: "X" },
  { id: "facebook", name: "Facebook" },
  { id: "bluesky", name: "Bluesky" },
  { id: "reddit", name: "Reddit" },
];

// The preview page for a win's mission and medal.
const shareLink = (result) => `${GAME_URL}share/${result.mission}-${result.medal}.html`;

// One line: medal, mission, score, difficulty, the game, an invitation.
function shareText(result) {
  const medal = MEDALS[result.medal];
  return `${medal.emoji} ${medal.name} on ${missionById(result.mission).name} · ${fmt(result.score)} · `
    + `${DIFFICULTIES[result.difficulty].name} — ${GAME_NAME}. Can you beat it?`;
}
// The text with the link after it, for Copy, Share… and Facebook's paste.
const shareTextWithLink = (result) => `${shareText(result)}\n${shareLink(result)}`;

// A network's share window, with the post prepared. The hashtag goes on X
// and Bluesky only; Facebook takes no text at all.
function networkUrl(network, result) {
  const e = encodeURIComponent;
  const text = shareText(result);
  const link = shareLink(result);
  switch (network) {
    case "x": return `https://x.com/intent/post?text=${e(`${text} ${SHARE_TAG}`)}&url=${e(link)}`;
    case "facebook": return `https://www.facebook.com/sharer/sharer.php?u=${e(link)}`;
    case "bluesky": return `https://bsky.app/intent/compose?text=${e(`${text} ${SHARE_TAG}\n${link}`)}`;
    case "reddit": return `https://www.reddit.com/submit?url=${e(link)}&title=${e(text)}`;
    default: throw new Error(`No share link for ${network}`);
  }
}

// Can this browser hand a file to the system share menu?
function canShareFiles() {
  try {
    return typeof navigator !== "undefined" && !!navigator.canShare && typeof File === "function"
      && navigator.canShare({ files: [new File([""], "award.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// The row itself, in two lines: sharing (Share award… and the networks),
// then Copy text and Save image. Share award… (the image, with the exact score) leads where
// the browser can share files, and is left out where it can't.
function shareRowHtml(result) {
  const links = SHARE_NETWORKS.map((n) =>
    `<a class="button" data-share="${n.id}" href="${escapeAttr(networkUrl(n.id, result))}" target="_blank" rel="noopener" aria-label="Share on ${n.name}">${n.name}</a>`).join("");
  return `<div class="share-row" role="group" aria-label="Share this award">
    <div class="share-line">${canShareFiles() ? `<button type="button" class="primary" data-share="system" disabled title="Preparing the image…" aria-label="Share award: the image, text and link">Share award…</button>` : ""}${links}</div>
    <div class="share-line"><button type="button" data-share="copy">Copy text</button><button type="button" data-share="save">Save image</button></div>
  </div>
  <p class="sub share-note" role="status"></p>`;
}

// ---------- The end screen ----------
// The win being shared, while its end screen is up.
let shareResult = null;
// Its image, drawn once, as soon as the row shows: the system share menu
// wants the player's click to be recent, so the image can't wait for it.
let shareImage = null;
// The image once it's drawn. Share award… stays disabled until then, so its
// click can hand the file over at once: the system share menu needs the
// click to be recent, and a wait for the drawing could outlast it.
let shareBlob = null;
function awardImage(result) {
  if (!shareImage) shareImage = drawAwardImage(result);
  return shareImage;
}

// Show the row for a recorded win (`record` is what recordAward() returned),
// or clear it: a loss, an evacuation, a debug game and an unscored run get
// none.
function renderShareRow(result, record) {
  shareResult = result && result.medal && record ? result : null;
  if (shareResult) globalThis.ExpeditionsAnalytics?.recordWin();
  shareImage = null;
  shareBlob = null;
  $("end-share").innerHTML = shareResult ? shareRowHtml(shareResult) : "";
  if (!shareResult || typeof HTMLCanvasElement === "undefined") return;
  const forResult = shareResult;
  awardImage(forResult).then((blob) => {
    if (shareResult !== forResult) return;   // another end screen since
    shareBlob = blob;
    const button = $("end-share").querySelector('[data-share="system"]');
    if (button) { button.disabled = false; button.removeAttribute("title"); }
  }, () => {
    if (shareResult !== forResult) return;   // another end screen since: not its button
    shareImage = null;
    const button = $("end-share").querySelector('[data-share="system"]');
    if (button) button.remove();   // no image to share: Copy text and the links remain
  });
}

function shareNote(text) {
  const note = $("end-share").querySelector(".share-note");
  if (note) note.textContent = text;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

$("end-share").addEventListener("click", async (event) => {
  const target = event.target.closest("[data-share]");
  if (!target || !shareResult) return;
  const result = shareResult;
  const what = target.dataset.share;
  // Count the launch attempt, not publication; copy and downloads are excluded.
  if (event.isTrusted && SHARE_NETWORKS.some(({ id }) => id === what)) {
    globalThis.ExpeditionsAnalytics?.recordShareAttempt(what);
  }
  if (what === "facebook") {
    // Facebook's window takes no text: copy it for the player to paste. The
    // link opens as usual.
    shareNote(await copyText(shareTextWithLink(result))
      ? "Text copied: paste it into your post."
      : `Facebook takes no text from the game. Copy this into your post: ${shareTextWithLink(result)}`);
  } else if (what === "copy") {
    if (await copyText(shareTextWithLink(result))) {
      target.textContent = "Copied";
      setTimeout(() => { target.textContent = "Copy text"; }, 2000);
    } else {
      shareNote(`Couldn't copy. The text: ${shareTextWithLink(result)}`);
    }
  } else if (what === "save") {
    try {
      downloadBlob(await awardImage(result), awardImageName(result));
    } catch {
      shareNote("Couldn't make the image.");
    }
  } else if (what === "system") {
    try {
      if (!shareBlob) return;   // not drawn yet: the button is still disabled
      if (event.isTrusted) globalThis.ExpeditionsAnalytics?.recordShareAttempt(what);
      const file = new File([shareBlob], awardImageName(result), { type: "image/png" });
      await navigator.share({ files: [file], title: GAME_NAME, text: shareTextWithLink(result) });
    } catch (e) {
      if (!e || e.name !== "AbortError") shareNote("Couldn't open the share menu. Try Copy text or Save image.");
    }
  }
});

// ---------- The award image ----------
// 1080 × 1080, drawn when it's needed, so it carries the exact score.
const AWARD_IMAGE_SIZE = 1080;
const MEDAL_COLOURS = { gold: "#e3b341", silver: "#c4cad3", bronze: "#d08a4a" };
const awardImageName = (result) => `mars-expeditions-${result.mission}-${result.medal}.png`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${src}`));
    img.src = src;
  });
}

// Shrink a font until the text fits the width.
function fitFont(ctx, text, weight, size, maxWidth) {
  for (; size > 12; size -= 2) {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
}

async function drawAwardImage(result) {
  const S = AWARD_IMAGE_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext("2d");
  const m = missionById(result.mission);
  const colour = MEDAL_COLOURS[result.medal];

  // The game's dark background, a little lighter behind the patch.
  ctx.fillStyle = "#1a0e08";
  ctx.fillRect(0, 0, S, S);
  const glow = ctx.createRadialGradient(S / 2, 380, 40, S / 2, 380, 560);
  glow.addColorStop(0, "rgba(138, 59, 42, 0.55)");
  glow.addColorStop(1, "rgba(26, 14, 8, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);

  // The patch, in its medal's ring.
  const cx = S / 2, cy = 370, r = 250;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (PATCH_ART.includes(m.id)) {
    ctx.drawImage(await loadImage(`assets/patches/${m.id}.webp`), cx - r, cy - r, 2 * r, 2 * r);
  } else {
    ctx.fillStyle = CHAPTER_COLOURS[chapterOf(m)] || CHAPTER_COLOURS[1];
    ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 180px system-ui, sans-serif";
    ctx.fillText(String(missionIndex(m.id) + 1), cx, cy);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 11, 0, Math.PI * 2);
  ctx.lineWidth = 22;
  ctx.strokeStyle = colour;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const medal = MEDALS[result.medal];
  ctx.fillStyle = colour;
  ctx.font = "bold 60px system-ui, sans-serif";
  ctx.fillText(`${medal.emoji} ${medal.name.toUpperCase()}`, cx, 718);

  ctx.fillStyle = "#f4e6dc";
  ctx.font = "bold 112px system-ui, sans-serif";
  ctx.fillText(fmt(result.score), cx, 840);

  const line = `${m.name} · ${DIFFICULTIES[result.difficulty].name}`;
  fitFont(ctx, line, "", 46, S - 120);
  ctx.fillText(line, cx, 912);

  ctx.fillStyle = "rgba(244, 230, 220, 0.75)";
  fitFont(ctx, GAME_NAME, "bold", 34, S - 120);
  ctx.fillText(GAME_NAME, cx, 1000);
  ctx.font = "26px system-ui, sans-serif";
  ctx.fillText(GAME_URL.replace(/^https:\/\//, "").replace(/\/$/, ""), cx, 1042);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No image"))), "image/png"));
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
