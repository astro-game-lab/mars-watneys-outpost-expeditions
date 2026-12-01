// Awards: the score of the mission being played, the best award per mission
// and difficulty, and how they're shown (the end screen's award block, the
// mission screen's award strip, the list's medals). The design is in the
// workspace's files/projects/mars-watneys-outpost-expeditions/awards-ui.md;
// the score itself comes from js/score.js.
//
// The score tracker lives here, outside `state`: js/main.js starts it with a
// new game, steps it after every updateGame(), and a save carries it in its
// UI part (`ui.score`), so saves and replays keep their shape. A replay never
// scores, and a debug game scores but records nothing.

// ---------- Keeping score ----------
let scoreTracker = null;

// A new mission: `recordable` is false for a debug game.
function startScoring(recordable) {
  scoreTracker = createScoreTracker();
  scoreTracker.recordable = recordable;
}
// One simulation step done.
function stepScoring() {
  if (scoreTracker) trackScore(scoreTracker);
}
// For the save's UI part, and back. A save from before awards has none, and
// its run goes unscored.
const scoringSave = () => scoreTracker;
function resumeScoring(saved) {
  const ok = saved && typeof saved === "object" && saved.mission === state.mission.id
    && saved.c && typeof saved.c === "object" && saved.start && saved.unit && saved.warned;
  scoreTracker = ok ? saved : null;
}
function stopScoring() {
  scoreTracker = null;
}
// The finished run's score (js/score.js scoreRun()), or null if it wasn't scored.
const finishScoring = () => (scoreTracker ? scoreRun(scoreTracker) : null);

// ---------- Stored awards ----------
// The best award per mission and difficulty, in their own key: campaign
// progress (mwoe-progress-v1) keeps its shape. As with progress, blocked
// storage keeps them for this page load only.
const AWARDS_KEY = "mwoe-awards-v1";
const awards = loadAwards();

function loadAwards() {
  const base = { rules: SCORE_RULES, missions: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(AWARDS_KEY) || "null");
    if (saved && typeof saved === "object" && saved.missions && typeof saved.missions === "object") base.missions = saved.missions;
  } catch { /* start empty */ }
  return base;
}
function saveAwards() {
  try { localStorage.setItem(AWARDS_KEY, JSON.stringify(awards)); } catch { /* not persisted */ }
}
// Take in what's stored now, keeping the better award (betterAward()) at each
// mission and difficulty. Another tab may have recorded awards since this one
// loaded, and writing this tab's copy over them would erase them.
function mergeStoredAwards() {
  const stored = loadAwards().missions;
  for (const [id, byDifficulty] of Object.entries(stored)) {
    if (!byDifficulty || typeof byDifficulty !== "object") continue;
    for (const [difficulty, a] of Object.entries(byDifficulty)) {
      if (!a || typeof a !== "object") continue;
      const mine = awardAt(id, difficulty);
      if (!mine || betterAward(a, mine)) {
        awards.missions[id] = awards.missions[id] || {};
        awards.missions[id][difficulty] = a;
      }
    }
  }
}
// Does what's stored lack an award this tab has, or hold a worse one?
function storedLacksAwards() {
  const stored = loadAwards().missions;
  for (const [id, byDifficulty] of Object.entries(awards.missions)) {
    for (const [difficulty, a] of Object.entries(byDifficulty || {})) {
      const s = stored[id] && stored[id][difficulty];
      if (!s || betterAward(a, s)) return true;
    }
  }
  return false;
}
// Another tab stored its awards. Take them in, and if its write left out one
// of this tab's, write the merged awards back. That happens when both tabs
// read before either wrote: storage has no lock across tabs (the HTML spec's
// Web Storage introduction says to assume none), so the repair comes after,
// from the storage event every write sends the other tabs. It ends once no
// tab has anything the stored copy lacks.
function storedAwardsChanged() {
  mergeStoredAwards();
  if (storedLacksAwards()) saveAwards();
  if (!$("missions").hidden) renderMissions();   // js/screens.js
}
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("storage", (e) => { if (e.key === AWARDS_KEY) storedAwardsChanged(); });
}

const MEDAL_ORDER = ["bronze", "silver", "gold"];
const MEDALS = {
  gold: { name: "Gold", emoji: "🥇" },
  silver: { name: "Silver", emoji: "🥈" },
  bronze: { name: "Bronze", emoji: "🥉" },
};

// The stored best for a mission at a difficulty, or null.
const awardAt = (id, difficulty) => (awards.missions[id] && awards.missions[id][difficulty]) || null;

// Is award `a` better than `b`: the higher medal, then the higher score. A
// win lifted by the score's floor can outscore a better-played one with a
// lower medal, so points alone never decide.
const betterAward = (a, b) => !b || MEDAL_ORDER.indexOf(a.medal) > MEDAL_ORDER.indexOf(b.medal)
  || (a.medal === b.medal && a.score > b.score);

// Keep a win's award if it beats the best at its difficulty (betterAward()).
// The stored best is always one run: its medal and its own score. Returns the
// best before it (or null), and whether this one is the new best.
function recordAward(result) {
  mergeStoredAwards();
  const before = awardAt(result.mission, result.difficulty);
  const isBest = betterAward(result, before);
  if (isBest) {
    awards.missions[result.mission] = awards.missions[result.mission] || {};
    awards.missions[result.mission][result.difficulty] = {
      score: result.score, medal: result.medal, rating: result.rating, rules: result.rules,
      seed: result.seed, measures: result.measures,
    };
    saveAwards();
  }
  return { before, isBest };
}

// The best award on any difficulty: the highest medal, then the higher score.
function bestAward(id) {
  let best = null;
  for (const difficulty of DIFFICULTY_ORDER) {
    const a = awardAt(id, difficulty);
    if (a && betterAward(a, best)) best = { ...a, difficulty };
  }
  return best;
}

// ---------- Patches ----------
// Missions whose patch art is in assets/patches/<id>.webp. Until a mission is
// listed, the game draws a plain placeholder.
const PATCH_ART = [
  "first-night", "ice-line", "thin-air", "dust-season", "long-night", "flare-watch", "crew-rotation", "the-outpost",
  "field-trip", "ice-run", "outpost-two", "supply-line",
  "pad", "fill-it-up", "first-hop", "going-home", "sample-return",
  "mars-base",
];
const CHAPTER_COLOURS = { 1: "#8a3b2a", 2: "#2f5d7c", 3: "#4b4a7d", 4: "#2f6b4f" };

// A mission's patch, `size` px across, ringed in a medal's colour, or greyed
// with none.
function patchHtml(id, medal, size) {
  const m = missionById(id);
  const n = missionIndex(id) + 1;
  const art = PATCH_ART.includes(id)
    ? `<img src="assets/patches/${id}.webp" alt="" width="${size}" height="${size}">`
    : `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
        <circle cx="50" cy="50" r="48" fill="${CHAPTER_COLOURS[chapterOf(m)] || CHAPTER_COLOURS[1]}"/>
        <circle cx="50" cy="50" r="43" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>
        <text x="50" y="54" text-anchor="middle" font-size="34" font-weight="bold" fill="#fff">${n}</text>
        <text x="50" y="74" text-anchor="middle" font-size="${m.name.length > 12 ? 8 : 10}" fill="#fff">${m.name.toUpperCase()}</text>
      </svg>`;
  return `<span class="patch ${medal ? `medal-${medal}` : "unearned"}" style="width:${size}px;height:${size}px">${art}</span>`;
}

const medalText = (medal) => `${MEDALS[medal].emoji} ${MEDALS[medal].name}`;

// ---------- The end screen ----------
// The award block for a finished run: patch, medal, score and difficulty for
// a win; the score alone for an evacuation or a loss. `record` is what
// recordAward() returned, or null if the run wasn't recorded.
function awardBlockHtml(result, record) {
  if (!result) return `<p class="sub award-none">This mission began before scoring, so it has no score.</p>`;
  const diff = DIFFICULTIES[result.difficulty].name;
  const score = `<div class="award-score">${fmt(result.score)}</div>`;
  if (!result.medal) {
    const why = result.ending === "evacuated" ? "An evacuation scores, but earns no medal." : "A lost mission scores, but earns no medal.";
    return `<div class="award" role="group" aria-label="Score: ${fmt(result.score)} points, ${diff}">
      <div class="award-label">Score</div>${score}<div class="sub">${diff} · ${why}</div></div>`;
  }
  const best = !record ? "" : record.isBest ? " · <span class=\"new-best\">★ New best</span>"
    : ` · Your best: ${MEDALS[record.before.medal].emoji} ${fmt(record.before.score)}`;
  return `<div class="award" role="group" aria-label="Award: ${MEDALS[result.medal].name}, ${fmt(result.score)} points, ${diff}">
    ${patchHtml(result.mission, result.medal, 160)}
    <div class="medal-label medal-${result.medal}">${MEDALS[result.medal].emoji} ${MEDALS[result.medal].name.toUpperCase()}</div>
    ${score}
    <div class="sub">${diff}${best}</div></div>`;
}

// ---------- The mission screen ----------
// The award strip under a mission's name: its patch in the best medal's
// colour, the best award, each choosable difficulty's best, and what the
// mission scores best for.
function awardStripHtml(id, difficulties, wonBefore) {
  const best = bestAward(id);
  const line = best ? `Best: ${medalText(best.medal)} · ${fmt(best.score)} · ${DIFFICULTIES[best.difficulty].name}`
    : wonBefore ? "Won before awards: play again for a medal" : "No award yet";
  const each = best ? `<div class="sub">${difficulties.map((d) => {
    const a = awardAt(id, d);
    return `${DIFFICULTIES[d].name} ${a ? `${MEDALS[a.medal].emoji} ${fmt(a.score)}` : "—"}`;
  }).join(" · ")}</div>` : "";
  const cfg = SCORE_MISSIONS[id];
  const why = cfg && cfg.scoresBest ? `<div class="sub">Scores best: ${cfg.scoresBest}</div>` : "";
  return `<div class="award-strip">${patchHtml(id, best && best.medal, 72)}<div><div>${line}</div>${each}${why}</div></div>`;
}

// The mission list's mark for a mission's best award, or null if it has none.
function awardMark(id) {
  const best = bestAward(id);
  return best ? `${MEDALS[best.medal].emoji}${best.difficulty !== "normal" ? ` ${DIFFICULTIES[best.difficulty].name}` : ""}` : null;
}
