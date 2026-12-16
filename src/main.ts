// Screens and taps. Rules live in engine.ts; this file only draws and calls them.
import "./style.css";
import {
  ABILITY_TEXT, BENCH_SLOT, EARLY, ELITE, ENEMIES, LIMITS, PERKS, PERK_LIMIT, SHARDS, SKIN_SPECIAL, SKINS, SPARE, SPLIT, BURN, METEOR, GILDED, LEVELS, LEVEL, VENDING,
  type CardId, type DeckCard, type Enemy, type PerkId, type SkinId, type UnlockId,
} from "./data.ts";
import {
  abilityNote, attackTotal, base, benchCard, facesOf, foeAt, benchSlotCost, buyOffer, canStartFight, canTargetDie, cardDropPrice, cardEffect, cardName,
  cardText, cardUpPrice, claimToken, bankShards, winTokens, splitDie, throwDie, smeltDice, callMeteor, meteorReady, meteorRaw, castStorm, stormRun, thornsFor, releaseGravity, applyBurn, burnFor, emptyStats, recordRun, toughest, type Stats, coinsFor, createFight, createRun, faceDropPrice, forgeLater, forgeNext,
  guardTotal, isElite, isFree, isLastFight, isUp, makeShop, nextTurn, offerPrice, removeCard, removeFace,
  resolveTurn, swallowTurn, applyPoison, enemyMove, rewardOffers, rollFace, say, startTurn, takeReward, unbenchCard, upgradeCard,
  upgradeFace, upgraded, useCard, drawCards, applyPerks, faceUpPrice, restAtForge, buySpareDie, canBuySpare, maxHp, echoRolls,
  levelOf, emptyLevels, levelWin, vendNow, stockVend, buyVend, sparePrice, type LevelMeta,
  type Fight, type ForgeResult, type Offer, type Run,
} from "./engine.ts";
import { buzz, isMuted, isTumbling, pulse, reducedMotion, sfx, toggleMute, tumble } from "./fx.ts";

const rng = Math.random;
const app = document.getElementById("app")!;
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

// ---------- Saved between runs ----------

const store = {
  get<T>(k: string, d: T): T {
    try {
      return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage blocked: tokens just won't persist */
    }
  },
};
let tokens = Number(store.get("csd_tokens", 0)) || 0;
let shards = Number(store.get("csd_shards", 0)) || 0; // token shards toward the next run token
let unlocks: UnlockId[] = store.get<UnlockId[]>("csd_unlocks", []);
const has = (u: UnlockId) => unlocks.includes(u);
let benchSlots = Math.min(BENCH_SLOT.max, Number(store.get("csd_bench", 0)) || 0); // extra left-out slots bought
const benchMax = () => LIMITS.maxBench + benchSlots;
// Forge Levels: the highest level open, wins toward the next, and the level the next run uses.
const LVL = "csd_levels";
let levels: LevelMeta = { ...emptyLevels(), ...store.get<Partial<LevelMeta>>(LVL, {}) };
levels.top = Math.max(1, Math.min(LEVELS.length, levels.top));
levels.pick = Math.max(1, Math.min(levels.top, levels.pick));
let levelMsg = ""; // shown on the end screen when a run opens a level

// ---------- Screen state ----------

type Screen = "prep" | "unlocks" | "stats" | "fight" | "reward" | "vend" | "forge" | "win" | "lose";
interface Mode {
  card: number;
  id: CardId;
  up: boolean;
  name: string;
  step: number;
  used: boolean;
  target?: number;
  first?: number;
}
type Sel = { k: "face"; i: number; j: number } | { k: "card"; id: DeckCard } | null;

let run: Run;
let f: Fight;
let mode: Mode | null = null;
let screen: Screen = "prep";
let rolled = false;
let busy = false;
let poisonFx = 0;
let burnFx = 0; // Burn damage being shown on the enemy panel
let offers: DeckCard[] = [];
let shop: Offer[] = [];
let showDeck = false;
let sel: Sel = null;
let forgeMsg = "";
let vendMsg = "";
let prepMsg = "";
let unlockMsg = "";
let quitArmed = false;
let quitT: number | undefined;
let forgeTab: "shop" | "upgrade" | "remove" = "shop";
let statsBack: Screen = "prep"; // where Back on the stats screen goes
let demo = false; // the tutorial demo: a practice fight kept apart from the real run

const eliteTag = '<span class="rare elite">Elite</span>';
const nameCls = (e: Enemy) => (e.boss ? "boss" : isElite(run) ? "elite" : "");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** What a loss pays at a level with this win payout, for the Get ready panel. */
const shardLine = (k: number) => `shards: ${SHARDS.normal * k} a fight cleared, ${SHARDS.elite * k} an elite, ${SHARDS.boss * k} more at the boss. ${SHARDS.perToken} make a token.`;
/** Coins and run tokens, shown on every screen. */
const wallet = () =>
  `<span class="wallet"><span class="pill coin">${run.coins} coins</span><span class="pill tok">${plural(tokens, "token")}</span><button class="pill mute" id="mute" aria-pressed="${isMuted()}">${isMuted() ? "Sound off" : "Sound on"}</button></span>`;

function applySkin() {
  const k = SKINS[run?.skin ?? "bone"];
  const r = document.documentElement.style;
  r.setProperty("--bone", k.bg);
  r.setProperty("--boneInk", k.ink);
  r.setProperty("--boneSh", k.sh);
}

// ---------- Flow ----------

function newRun() {
  levelMsg = "";
  run = createRun(rng, levels.pick);
  applySkin();
  prep();
}

function prep() {
  screen = "prep";
  showDeck = false;
  prepMsg = "";
  render();
}

function startFight() {
  if (!canStartFight(run)) return;
  busy = false;
  poisonFx = burnFx = 0;
  mode = null;
  // The perks you bring (at most PERK_LIMIT) lock in when fight 1 starts.
  let perkLines: string[] = [];
  if (run.fight === 0 && !run.perkSet) {
    cleanBring();
    run.spareOk = bring.includes("spare");
    perkLines = applyPerks(run, bring.filter((x): x is PerkId => x !== "spare"), rng);
    if (run.spareOk) perkLines.push(`Spare die: buy it at the forge for ${sparePrice(run)}c. It rolls on each fight's first turn.`);
  }
  f = createFight(run, rng);
  perkLines.slice().reverse().forEach((l) => say(f, l));
  screen = "fight";
  turn();
}

function turn() {
  mode = null;
  startTurn(run, f, rng);
  if (f.tut && f.e.turn === 0) tutDice();
  rolled = true;
  render();
  void bossFx();
}

function wear(id: SkinId) {
  run.skin = id;
  applySkin();
  render();
}

function winFight() {
  if (isLastFight(run)) {
    sfx("win");
    screen = "win";
    render();
    return;
  }
  run.coins += coinsFor(run);
  setTimeout(() => sfx("coin"), 200);
  offers = rewardOffers(run, rng);
  screen = "reward";
  render();
}

function pick(i: number) {
  takeReward(run, offers[i]);
  if (vendNow(run)) {
    run.vendAt = undefined; // once a run; a reload keeps the machine open through the save
    stockVend(run, rng);
    vendMsg = "";
    screen = "vend";
    render();
    setTimeout(() => sfx("coin"), 150);
    return;
  }
  toForge();
}

/** After the card pick (and the Vending Machine, if it showed up): the forge or the next fight. */
function toForge() {
  run.vend = undefined;
  if (!forgeNext(run)) {
    leaveForge();
    return;
  }
  sel = null;
  forgeMsg = "";
  forgeTab = "shop";
  shop = makeShop(run, rng);
  screen = "forge";
  const healed = restAtForge(run);
  if (healed) forgeMsg = `Rest stop: you heal ${healed} HP.`;
  render();
}

function leaveForge() {
  run.fight++;
  prep();
}

// ---------- Fight taps ----------

function tapCard(i: number) {
  const id = f.hand[i];
  if (busy || mode?.used) return;
  if (f.plays <= 0 && !isFree(id)) return;
  if (base(id) === "release") return void playRelease(i);
  if (mode && mode.card === i) {
    mode = null;
    render();
    return;
  }
  mode = { card: i, id: base(id), up: isUp(id), name: cardName(id), step: 0, used: false };
  sfx("tap");
  render();
}

function tapDie(k: number) {
  const d = f.dice[k];
  if (busy) return;
  if (d.out) {
    say(f, `Die ${k + 1} ${d.met ? "is in the meteor" : d.zap ? "went into the lightning" : "was thrown"}. It's back next turn.`);
    buzz(20);
    render();
    return;
  }
  if (!mode) {
    const group = d.chain ? f.dice.filter((x) => x.chain) : [d];
    const shielded = group.findIndex((x) => x.dbl || x.thorn);
    if (shielded >= 0) {
      // A die you played Shield or Thorn on (and any die chained to it) stays on Guard until End turn.
      const what = d.thorn ? "has thorns" : "is shielded";
      say(f, d.dbl || d.thorn ? `Die ${k + 1} ${what}, so it stays on Guard until End turn.` : `Die ${k + 1} is chained to a die that stays on Guard.`);
      buzz(20);
      render();
      return;
    }
    const to = d.slot === "atk" ? "grd" : "atk";
    group.forEach((x) => (x.slot = to));
    sfx("tap");
    render();
    return;
  }
  const m = mode;
  if (!canTargetDie(m.id, m.step, d, m.up)) {
    say(f, d.lock ? "That die is locked. You can still copy from it." : d.molten ? "A molten die only takes Nudge, Hone, Shield, Throw or Smelt." : d.out ? "That die was thrown." : m.id === "split" ? "Split needs a die showing 2 or more." : "Pebble only works on a die showing 3 or less.");
    render();
    return;
  }
  if (m.id === "smelt") {
    if (m.step === 0) {
      if (f.dice.filter((x) => !x.out && !x.lock).length < 2) {
        say(f, "Smelt needs two dice it can melt.");
        render();
        return;
      }
      m.target = k;
      m.step = 1;
      sfx("tap");
      render();
      return;
    }
    if (m.target === undefined || k === m.target) return;
    const a = m.target;
    const ghost = dieEl(k)?.cloneNode(true) as HTMLElement | undefined;
    const from = dieEl(k)?.getBoundingClientRect();
    const sum = f.dice[a].v + d.v;
    const at = smeltDice(f, a, k);
    if (at < 0) return;
    useCard(f, m.card);
    const v = f.dice[at].v;
    say(f, `Smelt: dice ${a + 1} and ${k + 1} melt into a molten ${v}${sum > v ? ` (it maxes out at ${BURN.maxDie})` : ""}.${v > 6 && f.dice[at].slot === "atk" ? ` It adds ${Math.min(BURN.perDie, v - 6)} Burn at End turn.` : ""}`);
    mode = null;
    render();
    smeltFx(at, ghost, from);
    return;
  }
  if (m.id === "split") {
    if (f.dice.length >= SPLIT.maxDice) {
      say(f, `You can have at most ${SPLIT.maxDice} dice at once.`);
      buzz(20);
      render();
      return;
    }
    const before = d.v;
    splitDie(f, k);
    useCard(f, m.card);
    say(f, `Split: die ${k + 1} ${before} → ${f.dice[k].v} and ${f.dice[k + 1].v}`);
    mode = null;
    render();
    splitFx(k);
    return;
  }
  if (m.id === "storm") {
    const ks = stormRun(f, k);
    if (!ks) {
      say(f, "Storm needs this die in a straight: 3 dice in a row, like 3-4-5.");
      buzz(20);
      render();
      return;
    }
    const rects = ks.map((i) => dieEl(i)?.getBoundingClientRect());
    const r = castStorm(f, k, m.up)!;
    useCard(f, m.card);
    say(f, `Storm: ${r.ks.map((i) => dieValueOf(i)).sort((a, b) => a - b).join("-")} calls lightning. It hits ${f.e.name} for ${r.dmg}.`);
    mode = null;
    busy = true;
    render();
    void stormFx(r.ks, rects, r.dmg).then(() => {
      busy = false;
      if (screen !== "fight") return;
      if (r.dead) winFight();
      else render();
    });
    return;
  }
  if (m.id === "hurl") {
    const ghost = dieEl(k)?.cloneNode(true) as HTMLElement | undefined;
    const from = dieEl(k)?.getBoundingClientRect();
    const r = throwDie(f, k, m.up);
    useCard(f, m.card);
    say(f, r.dmg ? `Throw: die ${k + 1} hits ${f.e.name} for ${r.dmg}.` : `Throw: ${f.e.name}'s block stopped die ${k + 1}.`);
    mode = null;
    busy = true;
    render();
    void throwFx(r.dmg, ghost, from).then(() => {
      busy = false;
      if (screen !== "fight") return;
      if (r.dead) winFight();
      else render();
    });
    return;
  }
  if (m.id === "copy") {
    if (m.step === 0) {
      m.target = k;
      m.step = 1;
      render();
      return;
    }
    if (k === m.target || m.target === undefined) return;
    const oldFace = f.dice[m.target].v;
    f.dice[m.target].v = d.v;
    useCard(f, m.card);
    say(f, `Copy: die ${m.target + 1} is now ${d.v}`);
    const changed = m.target;
    mode = null;
    render();
    faceFx("copy", changed, d.v - oldFace, oldFace);
    return;
  }
  if (m.id === "reroll") {
    let drew = "";
    if (!m.used) {
      useCard(f, m.card);
      m.used = true;
      m.first = k;
      const got = drawCards(f, 1, rng);
      if (got.length) drew = ` You drew ${cardName(got[0])}.`;
    } else if (k === m.first) return;
    d.v = rollFace(facesOf(run, f, d.src ?? k), rng);
    say(f, `Reroll: die ${k + 1} rolled ${d.v}.${drew}`);
    m.step++;
    if (m.step >= 2) mode = null;
    render();
    sfx("roll");
    rollDice([k]);
    return;
  }
  const before = d.v;
  const hpBefore = run.hp;
  let echoed: number[] = [];
  if (m.id === "shield") {
    if (d.chain) f.dice.forEach((x) => x.chain && (x.slot = "grd"));
    d.slot = "grd";
    d.dbl = true;
  } else if (m.id === "thorn") {
    if (d.chain) f.dice.forEach((x) => x.chain && (x.slot = "grd"));
    d.slot = "grd";
    d.thorn = m.up ? "up" : "base";
  } else if (m.id === "echo") {
    const r = echoRolls(d.v, m.up, () => rollFace(facesOf(run, f, d.src ?? k), rng));
    echoed = r.rolls;
    d.v = r.v;
  } else {
    const r = cardEffect(m.id, m.up, d.v, () => rollFace(facesOf(run, f, d.src ?? k), rng), d.molten ? BURN.maxDie : 6);
    d.v = r.v;
    run.hp -= r.hpCost;
  }
  useCard(f, m.card);
  say(
    f,
    m.id === "echo"
      ? `${m.name}: die ${k + 1} rolled ${echoed.join(" then ")}, kept ${d.v}`
      : m.id === "shield"
        ? `${m.name}: die ${k + 1} is on Guard and blocks double.`
        : m.id === "thorn"
          ? `${m.name}: die ${k + 1} is on Guard with thorns. If ${f.e.name} attacks, it takes ${thornsFor([d, ...f.dice.filter((x) => x !== d)])} back.`
        : before === d.v
          ? `${m.name}: die ${k + 1} stays ${d.v}.`
          : `${m.name}: die ${k + 1} ${before} → ${d.v}`,
  );
  mode = null;
  if (hpBefore > run.hp) buzz(40);
  if (run.hp <= 0) {
    run.hp = 0;
    screen = "lose";
    sfx("lose");
  }
  render();
  if (screen === "fight") {
    if (m.id === "echo") echoFx(k, echoed, before);
    else faceFx(m.id, k, d.v - before, before);
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Wait until every die effect has finished (looping ones like poison bubbles don't count). Gives up after 2s. */
async function settle() {
  const start = Date.now();
  const busyFx = () =>
    isTumbling() ||
    pendingFx > 0 ||
    (app.getAnimations?.({ subtree: true }) ?? []).some((a) => {
      if (a.playState !== "running") return false;
      const t = a.effect?.getTiming();
      return !(t && t.iterations === Infinity);
    });
  while (Date.now() - start < 2000 && busyFx()) await wait(30);
}

/**
 * End turn plays out in steps: a short pause so card animations finish, your attack,
 * the enemy's move (block or hurt), poison, then the next roll. Buttons stay locked until it ends.
 */
async function endTurn() {
  if (busy) return;
  mode = null;
  busy = true;
  if (!demo) run.turns = (run.turns ?? 0) + 1;
  // Lock the buttons without redrawing, so a spin or bump that's still playing isn't cut off.
  app.querySelectorAll("button").forEach((b) => (b.disabled = true));
  const fx = f;
  const gone = () => f !== fx || screen !== "fight";

  // 1. Let every die animation finish, then wait 0.25s, then your attack dice lunge.
  await settle();
  if (gone()) return;
  render();
  await wait(250);
  if (gone()) return;
  const atkDice = Array.from(app.querySelectorAll(".die.atk:not(.out)"));
  if (atkDice.length) {
    atkDice.forEach((el) => pulse(el, "lunge"));
    sfx("swing");
    await wait(200);
    if (gone()) return;
  }

  // 2. Your hit lands.
  const [kind, amt] = enemyMove(f);
  const hpBefore = run.hp;
  const swung = attackTotal(f.dice).t > 0;
  const res = resolveTurn(run, f);
  f.log = [res.lines.join(" ")];
  if (res.dmg) {
    float(`-${res.dmg}`);
    sfx("hit");
  } else if (swung) {
    float("Blocked");
    sfx("block");
  }
  if (res.grav) {
    setTimeout(() => {
      float(`+${res.grav} Gravity`, "grav");
      sfx("down");
      app.querySelectorAll<HTMLElement>(".die").forEach((el) => {
        const d = f.dice[Number(el.dataset.die)];
        if (d && !d.out && d.v <= 2) pulse(el, "pulled");
      });
      pulse(app.querySelector(".horizon"), "hgain");
    }, 250);
  }
  if (res.coins) {
    setTimeout(() => {
      float(`+${res.coins} coin${res.coins === 1 ? "" : "s"}`, "coin");
      sfx("coin");
      app.querySelectorAll(".die.atk, .die.grd").forEach((el) => {
        const k = Number((el as HTMLElement).dataset.die);
        if ((f.dice[k]?.v ?? 9) <= GILDED.face) pulse(el, "goldflash");
      });
    }, 250);
  }
  if (res.charged && !res.enemyDead) {
    setTimeout(() => {
      float(f.charge! >= METEOR.need ? "Meteor ready!" : `+${res.charged} charge`, "charge");
      pulse(app.querySelector("#meteorbox"), "mcharge");
    }, 200);
  }
  if (res.enemyDead) {
    render();
    pulse(app.querySelector("#foe"), "jolt");
    await wait(450);
    if (gone()) return;
    busy = false;
    winFight();
    return;
  }
  render();
  if (res.dmg) pulse(app.querySelector("#foe"), "jolt");
  await wait(380);
  if (gone()) return;

  // 3. The enemy's move: your guard dice brace, and any damage that gets through hurts.
  if (kind === "atk") {
    const taken = hpBefore - run.hp + res.healed;
    const blocked = amt - taken;
    if (blocked > 0) {
      app.querySelectorAll(".die.grd").forEach((el) => pulse(el, "brace"));
      sfx("block");
      float(`Blocked ${blocked}`, "guard");
    }
    if (taken > 0) {
      setTimeout(() => hurtFx(taken), blocked > 0 ? 160 : 0);
    }
    if (res.healed) setTimeout(() => float(`+${res.healed} HP`, "heal"), 300);
  } else {
    pulse(app.querySelector("#foe"), "glow");
    sfx("guard");
  }
  if (res.anchored) setTimeout(() => float(`+${res.anchored} block next turn`, "anchor"), 520);
  if (res.thorns) {
    await wait(320);
    if (gone()) return;
    app.querySelectorAll(".die.thorny").forEach((el) => pulse(el, "thornin"));
    sfx("slam");
    buzz(45);
    float(`-${res.thorns} Thorns`, "thorn");
    pulse(app.querySelector("#foe"), "jolt");
    if (res.thornKill) {
      await wait(600);
      if (gone()) return;
      busy = false;
      winFight();
      return;
    }
  }
  if (res.playerDead) {
    await wait(500);
    if (gone()) return;
    busy = false;
    screen = "lose";
    sfx("lose");
    render();
    return;
  }
  await wait(420);
  if (gone()) return;

  // 4. Toxic poison, paused so the hit is easy to see.
  if (res.poisonDue > 0) {
    const p = applyPoison(f);
    sfx("poison");
    res.lines.push(`Toxic poison deals ${p}.`);
    f.log = [res.lines.join(" ")];
    poisonFx = p;
    render();
    await wait(1400);
    if (gone()) return;
    poisonFx = burnFx = 0;
    if (f.e.hpNow <= 0) {
      busy = false;
      winFight();
      return;
    }
  }

  // 4b. Burn from a molten die: hits through block, then drops by 1.
  if ((f.e.burn ?? 0) > 0) {
    const b = applyBurn(f);
    sfx("hit");
    float(`-${b} Burn`, "burn");
    res.lines.push(`Burn deals ${b}.`);
    f.log = [res.lines.join(" ")];
    burnFx = b;
    render();
    pulse(app.querySelector("#foe"), "jolt");
    await wait(900);
    if (gone()) return;
    burnFx = 0;
    if (f.e.hpNow <= 0) {
      busy = false;
      winFight();
      return;
    }
  }

  // 5. Crucible Toad swallows a card: it flies from your hand into the enemy.
  if (swallowTurn(f) && f.hand.length) {
    await swallowFx(f.hand.length - 1);
    if (gone()) return;
  }

  // 6. Next turn.
  busy = false;
  nextTurn(run, f, rng);
  rolled = true;
  render();
  void bossFx();
}

/** The rightmost card in your hand flies into the enemy and gets gulped down. */
async function swallowFx(i: number) {
  const card = app.querySelector<HTMLElement>(`[data-card="${i}"]`);
  const foe = app.querySelector<HTMLElement>("#foe");
  const name = cardName(f.hand[i]);
  sfx("down");
  float(`Swallowed ${name}`, "boss");
  if (!card || !foe || reducedMotion()) {
    await wait(700);
    return;
  }
  const a = card.getBoundingClientRect();
  const b = foe.getBoundingClientRect();
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.classList.add("eaten");
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  ghost.style.setProperty("--dx", `${b.left + b.width / 2 - (a.left + a.width / 2)}px`);
  ghost.style.setProperty("--dy", `${b.top + b.height / 2 - (a.top + a.height / 2)}px`);
  card.style.visibility = "hidden";
  document.body.appendChild(ghost);
  await wait(560);
  pulse(foe, "gulp");
  sfx("slam");
  buzz(40);
  await wait(320);
  ghost.remove();
}

/** Show die k's scorched face burning, turning into a 1, then rolling back to what it shows now. */
async function scorchFx(k: number, from: number) {
  const el = dieEl(k);
  if (!el) return;
  const setPips = (v: number) =>
    (Array.from(el.children).slice(0, 9) as HTMLElement[]).forEach((c, i) => (c.className = (PIPS[v] ?? []).includes(i) ? "p" : ""));
  pendingFx++;
  try {
    setPips(from);
    el.classList.add("burning");
    pulse(el, "scorch");
    sfx("hit");
    buzz(60);
    await wait(650);
    setPips(1);
    pulse(el, "slam");
    sfx("slam");
    await wait(700);
    el.classList.remove("burning");
    if (!el.isConnected || f.dice[k] === undefined) return;
    if (f.dice[k].v !== 1) {
      tumble([el], (v) => PIPS[v], [f.dice[k].v]);
      if (reducedMotion()) setPips(f.dice[k].v);
    }
  } finally {
    pendingFx--;
  }
}

/** Boss effects at the start of a turn, played once the dice have landed. */
async function bossFx() {
  const evs = f.events ?? [];
  if (!evs.length) return;
  f.events = [];
  const fx = f;
  await wait(150);
  await settle();
  if (f !== fx || screen !== "fight") return;
  pulse(app.querySelector("#foe"), "bossglow");
  for (const ev of evs) {
    const el = dieEl(ev.die);
    if (ev.k === "lock") {
      pulse(el, "lockin");
      sfx("slam");
      float(`Die ${ev.die + 1} locked`, "boss");
    } else {
      float(`Scorched ${ev.from} \u2192 1`, "boss");
      await scorchFx(ev.die, ev.from);
    }
    await wait(650);
    if (f !== fx || screen !== "fight") return;
  }
}

/** Damage that got through: red number, screen shake, red edges and a buzz. */
function hurtFx(taken: number) {
  float(`-${taken}`, "hurt");
  sfx("hurt");
  buzz(90);
  pulse(app.querySelector("#me"), "jolt");
  pulse(app, "hurtshake");
  const flash = document.createElement("div");
  flash.className = "hurtflash";
  document.body.appendChild(flash);
  setTimeout(() => flash.remove(), 450);
}

// ---------- Forge taps ----------

function show(r: ForgeResult) {
  forgeMsg = r.msg;
  render();
}

function buy(n: number) {
  const o = shop[n];
  if (!o) return;
  const r = buyOffer(run, o);
  if (r.ok && o.k === "skin") applySkin();
  show(r);
}

function resetShop() {
  if (tokens < 1) return show({ ok: false, msg: "You need 1 run token to reset the shop." });
  askConfirm("Reset the shop?", `This uses 1 run token. You have ${plural(tokens, "token")}.`, "Reset · 1 token", doResetShop);
}

function doResetShop() {
  if (tokens < 1) return;
  tokens--;
  store.set("csd_tokens", tokens);
  shop = makeShop(run, rng);
  show({ ok: true, msg: "Shop reset with new offers. 1 run token used." });
}

// ---------- Give up ----------

/** The Give up button needs a second tap within 4 seconds, so it isn't pressed by mistake. */
const quitBtn = () =>
  demo ? "" : `<button class="deckbtn quit ${quitArmed ? "armed" : ""}" id="quit">${quitArmed ? "Tap again to give up" : "Give up run"}</button>`;

function giveUp() {
  if (busy) return;
  clearTimeout(quitT);
  if (!quitArmed) {
    quitArmed = true;
    render();
    quitT = window.setTimeout(() => {
      quitArmed = false;
      const b = app.querySelector<HTMLElement>("#quit");
      if (b) { b.textContent = "Give up run"; b.classList.remove("armed"); } // no redraw: keeps animations
    }, 4000);
    return;
  }
  quitArmed = false;
  run.gaveUp = true;
  run.tokenGiven = true; // a run you give up earns no token
  mode = null;
  screen = "lose";
  render();
}

// ---------- Unlocks ----------

/** The perks panel and Unlocks button show only before fight 1 of a run. */
const perkOpen = () => run.fight === 0 && !run.perkSet;

/** Pick the Forge Level for this run. Only before fight 1, so the run starts fresh at that level. */
function setLevel(lv: number) {
  if (!perkOpen() || lv < 1 || lv > levels.top || lv === levelOf(run)) return;
  levels.pick = lv;
  store.set(LVL, levels);
  run = createRun(rng, lv);
  applySkin();
  sfx("tap");
  prep();
}

function levelPanel() {
  const lv = levelOf(run);
  const chips = LEVELS.map((_, i) => {
    const n = i + 1, open = n <= levels.top;
    return `<button class="chip lvl ${n === lv ? "on" : ""}" ${open ? `data-level="${n}"` : "disabled"} aria-label="Level ${n}${open ? "" : " (locked)"}">${open ? n : "🔒"}</button>`;
  }).join("");
  const twists = LEVELS.slice(1, lv).map((t, i) => `<li><b>${i + 2}.</b> ${t}</li>`).join("");
  const next = levels.top >= LEVELS.length
    ? "You've opened every level. Nice forging!"
    : `Win ${plural(LEVEL.winsToOpen - levels.wins, "more run")} on Level ${levels.top} to open Level ${levels.top + 1}.`;
  const pay = winTokens(lv);
  return `<div class="panel levels"><p class="small sub">Forge Level</p><div class="chips">${chips}</div>
  ${lv === 1 ? `<p class="small">${LEVELS[0]}</p>` : `<ul class="twists">${twists}</ul>`}<p class="small"><span class="pill tok">A win pays ${plural(pay, "token")}</span> A loss pays ${shardLine(pay)}</p><p class="small">${next}</p></div>`;
}

// ---------- Vending Machine ----------

function vendHTML() {
  const stock = run.vend ?? [];
  const broke = run.hp <= VENDING.hp;
  const slots = stock.length
    ? stock.map((id, i) => `<button class="card vslot" data-vend="${i}" data-hold="${id}" ${broke ? "disabled" : ""}><b>${cardName(id)}<span class="rare">Upgraded</span></b><span>${cardText(id)}</span><i class="vprice">${VENDING.hp} HP</i></button>`).join("")
    : '<p class="small">The machine is empty now.</p>';
  return `<div class="top"><h1>Vending Machine</h1>${wallet()}</div>
  <div class="panel vend"><div class="vtop"><span class="vlight"></span><p class="small">A humming machine in the corner. It doesn't want coins. It wants HP.</p></div>
  <div class="picks vslots">${slots}</div>
  <p class="small">You have <b>${run.hp}</b> of ${maxHp(run)} HP.${broke && stock.length ? ` You need more than ${VENDING.hp} HP to buy.` : ""} You can take 1 card.</p>${vendMsg ? `<p class="small msg">${vendMsg}</p>` : ""}</div>
  <button class="btn ${stock.length ? "ghost" : ""}" id="vleave">${stock.length ? "Walk away" : "Carry on"}</button>${quitBtn()}`;
}

function vendBuy(i: number) {
  const id = run.vend?.[i];
  if (!id) return;
  askConfirm(`Take ${cardName(id)}?`, `It costs ${VENDING.hp} HP. You'll have ${run.hp - VENDING.hp} HP left for the rest of the run.`, `Pay ${VENDING.hp} HP`, () => {
    const el = app.querySelector<HTMLElement>(`[data-vend="${i}"]`);
    const r = buyVend(run, i);
    vendMsg = r.msg;
    if (!r.ok) return render();
    sfx("coin");
    buzz(20);
    float(`-${VENDING.hp} HP`, "hurt");
    if (el && !reducedMotion()) {
      el.classList.add("vdrop");
      setTimeout(render, 520);
    } else render();
  });
}
const ownedPerks = () => (Object.keys(PERKS) as PerkId[]).filter(has);

// ---------- Confirm pop-up ----------
// Anything paid for with run tokens asks first, since tokens take a whole run to earn.
function askConfirm(title: string, text: string, yes: string, onYes: () => void) {
  document.querySelector(".confirm")?.remove();
  const box = document.createElement("div");
  box.className = "confirm";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.innerHTML = `<div class="cbox"><b>${title}</b><p class="small">${text}</p><div class="cacts"><button class="btn ghost" id="cno">Cancel</button><button class="btn" id="cyes">${yes}</button></div></div>`;
  const close = () => box.remove();
  box.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t === box || t.id === "cno") close();
    else if (t.id === "cyes") {
      close();
      onYes();
    }
  });
  document.body.appendChild(box);
  sfx("tap");
}

function buyUnlock(id: UnlockId) {
  const cost = id === "spare" ? SPARE.cost : PERKS[id].cost;
  if (has(id) || needsFirst(id)) return;
  if (tokens < cost) {
    unlockMsg = `You need ${plural(cost, "run token")} for that.`;
    return render();
  }
  const name = id === "spare" ? "Spare die" : PERKS[id].n;
  askConfirm(`Unlock ${name}?`, `This uses ${plural(cost, "run token")}. You have ${plural(tokens, "token")}. It stays unlocked for every run.`, `Unlock · ${plural(cost, "token")}`, () => doUnlock(id, cost));
}

function buyBenchSlot() {
  if (benchSlots >= BENCH_SLOT.max) return;
  const cost = benchSlotCost(benchSlots);
  if (tokens < cost) {
    unlockMsg = `You need ${plural(cost, "run token")} for that.`;
    return render();
  }
  askConfirm(
    "Unlock an extra left-out slot?",
    `This uses ${plural(cost, "run token")}. You have ${plural(tokens, "token")}. You'll be able to leave ${benchMax() + 1} cards out, in every run.`,
    `Unlock · ${plural(cost, "token")}`,
    () => {
      if (benchSlots >= BENCH_SLOT.max || tokens < cost) return;
      tokens -= cost;
      benchSlots++;
      store.set("csd_tokens", tokens);
      store.set("csd_bench", benchSlots);
      sfx("coin");
      unlockMsg = `Extra left-out slot unlocked. You can leave out ${benchMax()} cards now.`;
      render();
    },
  );
}

/** Quick hands+ builds on Quick hands, so it needs that first. */
const needsFirst = (id: UnlockId) => id === "quickplus" && !has("quick");

function doUnlock(id: UnlockId, cost: number) {
  if (has(id) || tokens < cost || needsFirst(id)) return;
  tokens -= cost;
  unlocks = [...unlocks, id];
  store.set("csd_tokens", tokens);
  store.set("csd_unlocks", unlocks);
  sfx("coin");
  cleanBring();
  const add = bring.length < PERK_LIMIT && !run.perkSet && (id !== "quickplus" || bring.includes("quick"));
  if (add) {
    bring = [...bring, id];
    store.set(BRING, bring);
  }
  unlockMsg = `${bringName(id)} unlocked. ${add ? "It's picked for this run." : `Pick it on Get ready to bring it. You can bring ${PERK_LIMIT} perks a run.`}`;
  render();
}

function unlockTile(id: UnlockId, name: string, text: string, cost: number) {
  const own = has(id);
  const locked = needsFirst(id);
  const label = own ? "Unlocked" : locked ? "Get Quick hands first" : plural(cost, "token");
  return `<div class="utile ${own ? "own" : ""}"><b>${name}</b><span class="small">${text}</span><button class="deckbtn" data-unlock="${id}" ${own || locked || tokens < cost ? "disabled" : ""}>${label}</button></div>`;
}

function unlocksHTML() {
  const perks = (Object.keys(PERKS) as PerkId[]).map((id) => unlockTile(id, PERKS[id].n, PERKS[id].t, PERKS[id].cost)).join("");
  const spare = unlockTile("spare", "Spare die", `A 4th die (rolls 1 to 4) on each fight's first turn. Counts as a perk. Buy it at the forge for ${SPARE.price}c.`, SPARE.cost);
  const full = benchSlots >= BENCH_SLOT.max;
  const cost = benchSlotCost(benchSlots);
  const slot = `<div class="utile ${full ? "own" : ""}"><b>Extra left-out slot</b><span class="small">Leave 1 more card out before a fight. You have ${benchSlots} of ${BENCH_SLOT.max}.</span><button class="deckbtn" id="bslot" ${full || tokens < cost ? "disabled" : ""}>${full ? "All bought" : plural(cost, "token")}</button></div>`;
  return `<div class="top"><h1>Unlocks</h1>${wallet()}</div>
  <p class="small" style="margin:-6px 0 0">Shards: ${shards} of ${SHARDS.perToken} toward your next token.</p>
  <p class="small" style="margin:-6px 0 0">Kept for every run. On Get ready, pick up to ${PERK_LIMIT} perks to bring. The spare die counts as one.</p>
  <div class="ugrid"><p class="small sub">Starting perks</p>${perks}<p class="small sub">Dice and deck</p>${spare}${slot}</div>
  ${unlockMsg ? `<p class="small msg">${unlockMsg}</p>` : ""}<button class="btn" id="back">Back</button>`;
}

/** True when there's an unlock you don't own yet and have enough tokens for. */
const canAffordUnlock = () =>
  (Object.keys(PERKS) as PerkId[]).some((id) => !has(id) && !needsFirst(id) && tokens >= PERKS[id].cost) || (!has("spare") && tokens >= SPARE.cost) ||
  (benchSlots < BENCH_SLOT.max && tokens >= benchSlotCost(benchSlots));

// ---------- Perks you bring ----------

/** The perks you bring on a run, at most PERK_LIMIT. The spare die counts as one. Remembered between runs. */
const BRING = "csd_bring";
const bringName = (id: UnlockId) => (id === "spare" ? "Spare die" : PERKS[id].n);
const bringText = (id: UnlockId) => (id === "spare" ? `A 4th die on each fight's first turn. Buy it at the forge for ${sparePrice(run)}c.` : PERKS[id].t);
/** Everything you own that can be brought, in Unlocks order. */
const bringable = (): UnlockId[] => [...ownedPerks(), ...(has("spare") ? (["spare"] as UnlockId[]) : [])];
let bring: UnlockId[] = store.get<UnlockId[] | null>(BRING, null) ?? bringable().slice(0, PERK_LIMIT);
let bringMsg = "";

/** Drop picks you don't own, Quick hands+ without Quick hands, and anything past the limit. */
function cleanBring() {
  bring = [...new Set(bring)].filter((id) => has(id) && (id !== "quickplus" || bring.includes("quick"))).slice(0, PERK_LIMIT);
}

function toggleBring(id: UnlockId) {
  if (!perkOpen() || !has(id)) return;
  cleanBring();
  bringMsg = "";
  if (bring.includes(id)) bring = bring.filter((x) => x !== id && !(id === "quick" && x === "quickplus"));
  else if (id === "quickplus" && !bring.includes("quick")) bringMsg = "Quick hands+ needs Quick hands, so pick that first.";
  else if (bring.length >= PERK_LIMIT) bringMsg = `You can bring ${PERK_LIMIT} perks. Tap one you picked to take it out.`;
  else bring = [...bring, id];
  store.set(BRING, bring);
  sfx("tap");
  render();
}

function perkPanel() {
  const opts = bringable();
  cleanBring();
  const chips = opts
    .map((id) => {
      const on = bring.includes(id);
      const dim = !on && (bring.length >= PERK_LIMIT || (id === "quickplus" && !bring.includes("quick")));
      return `<button class="chip perk ${on ? "on" : ""} ${dim ? "dim" : ""}" data-bring="${id}" aria-pressed="${on}">${on ? "✓ " : ""}${bringName(id)}</button>`;
    })
    .join("");
  const picked = bring.length
    ? `<ul class="perks">${bring.map((id) => `<li><b>${bringName(id)}:</b> ${bringText(id)}</li>`).join("")}</ul>`
    : '<p class="small">No perks picked. Tap one to bring it.</p>';
  const body = opts.length
    ? `<p class="small">Pick up to ${PERK_LIMIT} for this run. Bringing ${bring.length} of ${PERK_LIMIT}.</p><div class="chips bring">${chips}</div>${picked}${bringMsg ? `<p class="small msg">${bringMsg}</p>` : ""}`
    : `<p class="small" style="margin-top:6px">Spend run tokens in Unlocks to get perks and the spare die.</p>`;
  return `<div class="panel"><div class="row"><p class="small sub" style="margin:0">Perks · bring ${PERK_LIMIT}</p><button class="ubtn" id="unlocks">${canAffordUnlock() ? "Buy unlocks" : "View unlocks"}</button></div>${body}</div>`;
}

function forgeAct(act: "up" | "drop") {
  if (!sel) return;
  if (sel.k === "face") {
    const { i, j } = sel;
    const r = act === "up" ? upgradeFace(run, i, j) : removeFace(run, i, j);
    if (r.ok && act === "drop") sel = null;
    return show(r);
  }
  const id = sel.id;
  const r = act === "up" ? upgradeCard(run, id) : removeCard(run, id);
  const owned = run.deck.includes(id) || run.bench.includes(id);
  if (!owned) sel = null;
  show(r);
}

// ---------- Drawing ----------

function float(txt: string, cls = "") {
  const el = document.createElement("div");
  el.className = `float ${cls}`;
  el.textContent = txt;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

const dieEl = (k: number) => app.querySelector<HTMLElement>(`[data-die="${k}"]`);

/** Tumble these dice, then land on their real faces. */
function rollDice(ks: number[]) {
  const els = ks.map(dieEl).filter((e): e is HTMLElement => !!e);
  tumble(els, (v) => PIPS[v], ks.map((k) => f.dice[k].v));
}

/**
 * Echo: show every roll in turn (one, or two when upgraded), then settle on the
 * face that was kept, so you can see it really rolled.
 */
function echoFx(k: number, rolls: number[], from: number) {
  const el = dieEl(k);
  if (!el || reducedMotion()) return;
  const kept = f.dice[k].v;
  setPips(el, from);
  pendingFx++;
  const ROLL_MS = 520;
  rolls.forEach((r, i) =>
    setTimeout(() => {
      if (!el.isConnected) return;
      sfx("roll");
      tumble([el], (v) => PIPS[v], [r], 0);
    }, i * ROLL_MS),
  );
  setTimeout(() => {
    pendingFx--;
    if (!el.isConnected) return;
    if (rolls[rolls.length - 1] !== kept) {
      setPips(el, kept);
      pulse(el, "land");
    }
  }, rolls.length * ROLL_MS);
}

/** Each card that changes a die gets its own animation and sound. */
let pendingFx = 0;
function setPips(el: HTMLElement, v: number) {
  const cells = Array.from(el.children).slice(0, 9) as HTMLElement[];
  cells.forEach((c, i) => (c.className = (PIPS[v] ?? []).includes(i) ? "p" : ""));
}
/**
 * Flip: build a real 3D die over the tile and roll it two quarter turns forward,
 * so the side face comes over the edge, then the opposite face lands on top.
 */
function rollCube(el: HTMLElement, from: number, to: number) {
  const r = el.getBoundingClientRect();
  const W = r.width;
  const d = W / 2;
  const sides = [1, 2, 3, 4, 5, 6].filter((v) => v !== from && v !== to);
  const side = sides[Math.floor(Math.random() * sides.length)];
  const rest = sides.filter((v) => v !== side && v !== 7 - side);
  const faces: [number, string][] = [
    [from, "rotateX(0deg)"], // front: what you see now
    [side, "rotateX(-90deg)"], // bottom: rolls into view first
    [to, "rotateX(180deg)"], // back: lands facing you
    [7 - side, "rotateX(90deg)"], // top
    [rest[0], "rotateY(-90deg)"], // left
    [rest[1], "rotateY(90deg)"], // right
  ];
  // Overlay with exact pixel sizes, laid over the tile (sizes inside the grid tile came out wrong).
  const wrap = document.createElement("div");
  wrap.className = `cubewrap ${el.classList.contains("grd") ? "grd" : "atk"}`;
  Object.assign(wrap.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${W}px`, height: `${r.height}px` });
  const face = `width:${W}px;height:${r.height}px;padding:${W * 0.14}px`;
  wrap.innerHTML =
    `<div class="cube" style="width:${W}px;height:${r.height}px">` +
    faces
      .map(([v, rot]) => {
        const cells = Array.from({ length: 9 }, (_, i) => ((PIPS[v] ?? []).includes(i) ? '<span class="p"></span>' : "<span></span>")).join("");
        return `<div class="face" style="${face};transform:${rot} translateZ(${d}px)">${cells}</div>`;
      })
      .join("") +
    "</div>";
  document.body.appendChild(wrap);
  const cube = wrap.firstElementChild as HTMLElement;
  el.classList.add("cubing");
  pendingFx++;
  const at = (deg: number, hop: number) => ({ transform: `translateY(${hop}px) translateZ(${-d}px) rotateX(${deg}deg)` });
  const anim = cube.animate([at(0, 0), at(90, -14), at(180, 0)], { duration: 620, easing: "cubic-bezier(.45,0,.35,1)" });
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    wrap.remove();
    el.classList.remove("cubing");
    pendingFx--;
    pulse(el, "land");
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
  setTimeout(finish, 900); // safety net
}
/** Smelt: the melted die slides into the one you kept, which flares up molten. */
function smeltFx(k: number, ghost?: HTMLElement, from?: DOMRect) {
  sfx("slam");
  buzz(40);
  const to = dieEl(k);
  if (!to || !ghost || !from || reducedMotion() || typeof ghost.animate !== "function") return pulse(to, "meltin");
  const b = to.getBoundingClientRect();
  ghost.removeAttribute("data-die");
  ghost.classList.add("melting");
  Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.appendChild(ghost);
  pendingFx++;
  const anim = ghost.animate(
    [
      { transform: "none", opacity: 1, filter: "none" },
      { transform: `translate(${(b.left - from.left) * 0.5}px,-18px) scale(.9)`, opacity: 1, filter: "brightness(1.4) sepia(1) saturate(5) hue-rotate(-25deg)", offset: 0.5 },
      { transform: `translate(${b.left - from.left}px,${b.top - from.top}px) scale(.4)`, opacity: 0, filter: "brightness(1.8) sepia(1) saturate(6) hue-rotate(-25deg)" },
    ],
    { duration: 420, easing: "cubic-bezier(.4,0,.7,.4)", fill: "forwards" },
  );
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    ghost.remove();
    pendingFx--;
    pulse(dieEl(k), "meltin");
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
  setTimeout(finish, 800);
}

/** Split: the die cracks, and the new half slides out of it into its own spot in the row. */
function splitFx(k: number) {
  sfx("slam");
  buzz(30);
  const a = dieEl(k), b = dieEl(k + 1);
  pulse(a, "crack");
  if (!a || !b || reducedMotion() || typeof b.animate !== "function") return;
  const dx = a.getBoundingClientRect().left - b.getBoundingClientRect().left;
  pendingFx++;
  const anim = b.animate(
    [
      { transform: `translateX(${dx}px) scale(.6)`, opacity: 0 },
      { transform: `translateX(${dx * 0.3}px) translateY(-10px) scale(.9)`, opacity: 1, offset: 0.5 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 380, easing: "cubic-bezier(.3,.8,.4,1)" },
  );
  let done = false;
  const finish = () => { if (!done) { done = true; pendingFx--; } };
  anim.onfinish = finish;
  anim.oncancel = finish;
  setTimeout(finish, 700);
}

/** Throw: a copy of the die arcs into the enemy, spinning, then the enemy jolts and the damage pops up. */
/** Release: tap the card and a black hole opens on the enemy, pulling in all your Gravity. */
function playRelease(i: number) {
  if (!(f.grav ?? 0)) {
    say(f, "Release needs Gravity first. Roll 1s and 2s, then End turn.");
    buzz(20);
    render();
    return;
  }
  mode = null;
  useCard(f, i);
  const r = releaseGravity(f);
  say(f, `Release: the black hole pulls ${f.e.name} in for ${r.dmg}.`);
  busy = true;
  render();
  void releaseFx(r.dmg).then(() => {
    busy = false;
    if (screen !== "fight") return;
    if (r.dead) winFight();
    else render();
  });
}

/** A dark swirl opens on the enemy, sucks it inward, then snaps shut. */
async function releaseFx(dmg: number) {
  const foe = app.querySelector<HTMLElement>("#foe");
  sfx("down");
  const still = reducedMotion() || !foe;
  if (!still) {
    const b = foe.getBoundingClientRect();
    const hole = document.createElement("div");
    hole.className = "bhole";
    Object.assign(hole.style, { left: `${b.left + b.width / 2}px`, top: `${b.top + b.height / 2}px` });
    document.body.appendChild(hole);
    pulse(foe, "suck");
    buzz([20, 40, 20, 40, 80]);
    await wait(650);
    setTimeout(() => hole.remove(), 300);
  }
  if (!app.querySelector("#foe")) return;
  float(`-${dmg}`, "grav big");
  sfx("slam");
  pulse(app, "hurtshake");
  await wait(still ? 450 : 500);
}

/** Event Horizon: the Gravity meter under the totals. */
function horizonHTML() {
  const g = f.grav ?? 0;
  const inHand = f.hand.some((c) => base(c) === "release");
  return `<div class="horizon ${g ? "has" : ""}"><div class="hrow"><span class="hname">Gravity</span><b class="hnum" aria-label="Gravity ${g}">${g}</b></div><p class="small">${g ? (inHand ? "Play Release to hit for " + g + ", through block." : "It keeps building until you draw Release.") : "Each 1 or 2 you roll adds 2 at End turn."}</p></div>`;
}

/** Storm: the straight's dice crackle, then a lightning bolt drops onto the enemy. */
async function stormFx(ks: number[], rects: (DOMRect | undefined)[], dmg: number) {
  const foe = app.querySelector<HTMLElement>("#foe");
  ks.forEach((i) => pulse(dieEl(i), "crackle"));
  sfx("flip");
  const still = reducedMotion() || !foe;
  if (!still) {
    await wait(260);
    const b = foe.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    // The bolt starts above the screen and zigzags down to the enemy, branching from each die's spot.
    const pts = [0, 0.2, 0.38, 0.55, 0.72, 0.88, 1].map((t, i) => `${(i % 2 ? 1 : -1) * (i === 0 || i === 6 ? 0 : 18)},${(t * 100).toFixed(0)}`).join(" ");
    const bolt = document.createElement("div");
    bolt.className = "bolt";
    Object.assign(bolt.style, { left: `${x}px`, height: `${Math.max(60, y)}px` });
    bolt.innerHTML = `<svg viewBox="-30 0 60 100" preserveAspectRatio="none"><polyline points="${pts}" /></svg>`;
    document.body.appendChild(bolt);
    rects.forEach((r) => {
      if (!r) return;
      const spark = document.createElement("div");
      spark.className = "spark";
      Object.assign(spark.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` });
      document.body.appendChild(spark);
      setTimeout(() => spark.remove(), 500);
    });
    const flash = document.createElement("div");
    flash.className = "stormflash";
    document.body.appendChild(flash);
    pulse(app, "hurtshake");
    setTimeout(() => {
      bolt.remove();
      flash.remove();
    }, 520);
  }
  if (!app.querySelector("#foe")) return;
  float(`-${dmg}`, "storm");
  sfx("hit");
  buzz([30, 30, 60]);
  pulse(app.querySelector("#foe"), "jolt");
  await wait(still ? 450 : 620);
}

/** Call meteor: the dice smash together into a fireball that crashes into the enemy. */
async function meteorTap() {
  if (busy || !meteorReady(run, f)) return;
  mode = null;
  const els = f.dice.map((d, k) => (d.out ? null : dieEl(k))).filter((e): e is HTMLElement => !!e);
  const rects = els.map((e) => e.getBoundingClientRect());
  const fx = f;
  const r = callMeteor(run, f);
  if (!r) return;
  busy = true;
  app.querySelectorAll("button").forEach((b) => (b.disabled = true));
  f.log = [`Meteor! Your dice smash into ${f.e.name} for ${r.dmg}${r.raw > r.dmg ? ` (block soaks ${r.raw - r.dmg})` : ""}.`];
  await meteorFx(els, rects, r.dmg);
  if (f !== fx || screen !== "fight") return;
  busy = false;
  if (r.dead) {
    render();
    winFight();
    return;
  }
  render();
  await wait(250);
  if (f !== fx || screen !== "fight") return;
  void endTurn();
}

async function meteorFx(els: HTMLElement[], rects: DOMRect[], dmg: number) {
  const foe = app.querySelector<HTMLElement>("#foe");
  sfx("slam");
  const still = reducedMotion() || !foe || !els.length || typeof els[0].animate !== "function";
  if (!still) {
    // 1. The dice slide together and glow.
    const cx = rects.reduce((n, a) => n + a.left + a.width / 2, 0) / rects.length;
    const cy = rects.reduce((n, a) => n + a.top + a.height / 2, 0) / rects.length;
    const ghosts = els.map((el, i) => {
      const a = rects[i];
      const g = el.cloneNode(true) as HTMLElement;
      g.removeAttribute("data-die");
      g.classList.add("metghost");
      Object.assign(g.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
      document.body.appendChild(g);
      el.style.visibility = "hidden";
      g.animate(
        [
          { transform: "none", filter: "none" },
          { transform: `translate(${cx - (a.left + a.width / 2)}px,${cy - (a.top + a.height / 2)}px) rotate(${i % 2 ? -200 : 200}deg) scale(.45)`, filter: "brightness(1.8) sepia(1) saturate(4) hue-rotate(-20deg)" },
        ],
        { duration: 420, easing: "cubic-bezier(.5,0,.8,.6)", fill: "forwards" },
      );
      return g;
    });
    sfx("swing");
    await wait(420);
    ghosts.forEach((g) => g.remove());
    // 2. A fireball forms where they met, swells, then streaks into the enemy.
    const b = foe.getBoundingClientRect();
    const ball = document.createElement("div");
    ball.className = "meteorball";
    Object.assign(ball.style, { left: `${cx}px`, top: `${cy}px` });
    document.body.appendChild(ball);
    ball.animate([{ transform: "scale(.3)" }, { transform: "scale(1.35)" }, { transform: "scale(1.1)" }], { duration: 260, easing: "ease-out", fill: "forwards" });
    buzz(30);
    await wait(260);
    ball.animate(
      [
        { transform: "scale(1.1) rotate(0deg)" },
        { transform: `translate(${(b.left + b.width / 2 - cx) * 0.3}px,${b.top + b.height / 2 - cy - 70}px) scale(1.4) rotate(160deg)`, offset: 0.35 },
        { transform: `translate(${b.left + b.width / 2 - cx}px,${b.top + b.height / 2 - cy}px) scale(1.8) rotate(360deg)` },
      ],
      { duration: 380, easing: "cubic-bezier(.55,0,.9,.55)", fill: "forwards" },
    );
    await wait(380);
    ball.remove();
    // 3. Impact: flash, shake, and a big number.
    const flash = document.createElement("div");
    flash.className = "metflash";
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 560);
    pulse(app, "hurtshake");
  }
  if (still) render(); // show the dice as smashed into the meteor
  if (!app.querySelector("#foe")) return;
  float(dmg ? `-${dmg}` : "Blocked", "meteor");
  sfx(dmg ? "hit" : "block");
  buzz([70, 40, 120]);
  pulse(app.querySelector("#foe"), "jolt");
  await wait(still ? 500 : 650);
}

async function throwFx(dmg: number, ghost?: HTMLElement, from?: DOMRect) {
  const foe = app.querySelector<HTMLElement>("#foe");
  sfx("swing");
  if (ghost && from && foe && !reducedMotion()) {
    const b = foe.getBoundingClientRect();
    ghost.classList.add("thrown");
    ghost.removeAttribute("data-die");
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    ghost.style.setProperty("--dx", `${b.left + b.width / 2 - (from.left + from.width / 2)}px`);
    ghost.style.setProperty("--dy", `${b.top + b.height / 2 - (from.top + from.height / 2)}px`);
    document.body.appendChild(ghost);
    await wait(420);
    ghost.remove();
  }
  if (!app.querySelector("#foe")) return;
  if (dmg) {
    float(`-${dmg}`);
    sfx("hit");
    buzz(40);
  } else {
    float("Blocked");
    sfx("block");
  }
  pulse(app.querySelector("#foe"), "jolt");
  await wait(380);
}

function faceFx(card: CardId, k: number, change = 0, from?: number) {
  const el = dieEl(k);
  switch (card) {
    case "flip": {
      sfx("flip");
      if (!el || from === undefined || from === f.dice[k].v || reducedMotion() || typeof el.animate !== "function") return;
      rollCube(el, from, f.dice[k].v);
      return;
    }
    case "copy": {
      sfx("flip");
      // Spin flat on the table: old face first, copied face lands mid-spin.
      if (!el || from === undefined || from === f.dice[k].v || reducedMotion()) return pulse(el, "spin");
      const to = f.dice[k].v;
      setPips(el, from);
      pulse(el, "spin");
      pendingFx++;
      setTimeout(() => { if (el.isConnected) setPips(el, to); pendingFx--; }, 190);
      return;
    }
    case "hammer":
      sfx("slam");
      buzz(50);
      return pulse(el, "slam");
    case "shield":
      sfx("guard");
      return pulse(el, "glow");
    case "thorn":
      sfx("guard");
      buzz(25);
      return pulse(el, "thornin");
    case "echo":
      sfx("roll");
      return rollDice([k]);
    default:
      // Nudge Up, Nudge Down, Hone, Pebble: bump in the direction the face moved.
      sfx(change < 0 ? "down" : "up");
      return pulse(el, change < 0 ? "bumpdown" : "bumpup");
  }
}

function hint() {
  if (!mode)
    return f.plays > 0 || f.hand.some(isFree)
      ? "Tap a die to switch it between Attack and Guard. Tap a card to use it."
      : "No card plays left. Set your dice and end the turn.";
  if (mode.id === "copy") return mode.step === 0 ? "Copy: tap the die to change." : "Copy: now tap the die to copy from.";
  if (mode.id === "reroll") return mode.used ? "Reroll: tap one more die, or press Done." : "Reroll: tap a die to reroll.";
  if (mode.id === "pebble" && !mode.up) return "Pebble: tap a die showing 3 or less.";
  if (mode.id === "split") return "Split: tap a die showing 2 or more.";
  if (mode.id === "smelt") return mode.step === 0 ? "Smelt: tap the die to keep." : "Smelt: now tap the die to melt into it.";
  if (mode.id === "hurl") return "Throw: tap a die to throw at the enemy.";
  if (mode.id === "storm") return "Storm: tap a die in a straight, like 3-4-5.";
  if (mode.id === "thorn") return "Thorn: tap a die to put on Guard with thorns.";
  return `${mode.name}: tap a die.`;
}

function dieHTML(d: Fight["dice"][number], k: number) {
  const target = (mode?.id === "copy" || mode?.id === "smelt") && mode.step === 1 && mode.target === k;
  const src = d.half ? -1 : (d.src ?? k); // a split-off die has no faces of its own to mark as scorched
  const cls = ["die", d.slot, d.lock ? "locked" : "", d.chain ? "chained" : "", target ? "target" : "", d.out ? "out" : "", d.half ? "half" : "", d.molten ? "molten" : "", d.thorn ? "thorny" : "", d.zap ? "zapped" : ""].join(" ");
  const cells = d.v > 6 ? `<span class="num">${d.v}</span>` : Array.from({ length: 9 }, (_, i) => ((PIPS[d.v] ?? []).includes(i) ? '<span class="p"></span>' : "<span></span>")).join("");
  const quenched = d.q && d.v === 6;
  // Faces the Forge Tyrant turned into a 1 this fight, shown as e.g. "6→1".
  const burnt = src < 0 ? [] : (f.faces?.[src] ?? []).map((v, j) => (v !== run.dice[src]?.[j] ? run.dice[src][j] : 0)).filter(Boolean);
  const label = `Die ${k + 1}, ${d.v}${quenched ? " counting as 4" : ""}${burnt.length ? ", scorched" : ""}, ${d.met ? "in the meteor" : d.zap ? "used by Storm" : d.out ? "thrown" : d.slot === "atk" ? "attack" : "guard"}${d.half ? ", split off" : ""}${d.thorn ? ", thorns" : ""}${d.molten ? `, molten${d.v > 6 && d.slot === "atk" ? `, adds ${Math.min(BURN.perDie, d.v - 6)} Burn` : ""}` : ""}${d.lock ? ", locked" : ""}${d.chain ? ", chained" : ""}`;
  const tag = d.met ? "METEOR" : d.zap ? "STORM" : d.out ? "THROWN" : d.slot === "atk" ? "ATTACK" : d.dbl ? "GUARD x2" : "GUARD";
  return `<button class="${cls}" data-die="${k}" aria-label="${label}">${cells}${d.lock ? '<span class="lock">LOCK</span>' : ""}${d.chain ? '<span class="mark chain">CHAIN</span>' : ""}${d.half ? '<span class="mark half">SPLIT</span>' : ""}${d.thorn && !d.out ? '<span class="mark thorn">THORN</span>' : ""}${d.molten ? `<span class="mark molten">${d.v > 6 && d.slot === "atk" && !d.out ? `+${Math.min(BURN.perDie, d.v - 6)} BURN` : "MOLTEN"}</span>` : ""}${quenched ? '<span class="mark q">=4</span>' : ""}${burnt.length ? `<span class="mark burnt">${burnt.join(",")}\u21921</span>` : ""}<span class="tag">${tag}</span></button>`;
}

const countOf = (a: DeckCard[]) => {
  const c: Partial<Record<DeckCard, number>> = {};
  a.forEach((id) => (c[id] = (c[id] ?? 0) + 1));
  return c;
};
const sortedIds = (c: Partial<Record<DeckCard, number>>) =>
  (Object.keys(c) as DeckCard[]).sort((a, b) => cardName(a).localeCompare(cardName(b)));

function deckHTML() {
  const all = countOf(run.deck), dr = countOf(f.draw), di = countOf(f.discard), ha = countOf(f.hand);
  const rows = sortedIds(all)
    .map((id) => `<tr><td><b>${cardName(id)}</b> x${all[id]}<br><span class="small">${cardText(id)}</span></td><td class="num">${dr[id] ?? 0}</td><td class="num">${ha[id] ?? 0}</td><td class="num">${di[id] ?? 0}</td></tr>`)
    .join("");
  return `<div class="panel deckview"><div class="row"><span class="name">Your deck: ${run.deck.length} cards</span><button class="deckbtn" id="deck2">Close</button></div><table><thead><tr><th>Card</th><th class="num">Draw</th><th class="num">Hand</th><th class="num">Used</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function chipList(a: DeckCard[], attr: string) {
  const c = countOf(a);
  return sortedIds(c)
    .map((id) => `<button class="chip ${isUp(id) ? "up" : ""}" ${attr}="${id}" data-hold="${id}">${cardName(id)}${(c[id] ?? 0) > 1 ? ` <i>x${c[id]}</i>` : ""}</button>`)
    .join("");
}

const skinChips = () =>
  run.skins.map((id) => `<button class="chip ${run.skin === id ? "on" : ""}" data-wear="${id}" data-hold="skin:${id}">${SKINS[id].n}</button>`).join("");

function prepHTML() {
  const e = foeAt(run, run.fight);
  const short = run.deck.length < LIMITS.minDeck;
  return `<div class="top"><h1>Get ready</h1>${wallet()}</div><p class="small" style="margin:-6px 0 0">Fight ${run.fight + 1} of ${ENEMIES.length}${levelOf(run) > 1 ? ` · Forge Level ${levelOf(run)}` : ""}</p>
  <div class="panel"><p class="name ${nameCls(e)}">Next: ${e.name}${isElite(run) ? " " + eliteTag : ""}</p>${e.ability ? `<p class="small ability">${ABILITY_TEXT[e.ability]}</p>` : e.lock ? '<p class="small ability">Locks one of your dice each turn, so cards can\'t change it.</p>' : ""}${isElite(run) ? '<p class="small">Elite fight: tougher than usual, but it pays more coins and offers upgraded cards.</p>' : ""}</div>
  ${perkOpen() ? levelPanel() + perkPanel() : ""}
  <div class="panel"><p class="small sub">Skin · ${SKINS[run.skin].b}</p><div class="chips">${skinChips()}</div>
  <hr class="split"><p class="small sub">Bringing: ${run.deck.length} cards (need ${LIMITS.minDeck})${run.deck.length > LIMITS.minDeck ? " · tap to leave one out" : ""}</p><div class="chips">${chipList(run.deck, "data-out")}</div>
  <p class="small sub">Left out: ${run.bench.length} of ${benchMax()} ${run.bench.length ? "(tap to bring back)" : ""}</p><div class="chips">${run.bench.length ? chipList(run.bench, "data-in") : '<span class="small">None</span>'}</div>${prepMsg ? `<p class="small msg">${prepMsg}</p>` : ""}</div>
  ${short ? `<p class="small msg">Bring back ${LIMITS.minDeck - run.deck.length} more to start.</p>` : ""}<button class="btn" id="go" ${short ? "disabled" : ""}>Start fight</button><button class="btn ghost" id="tutor">Play the tutorial</button><button class="btn ghost" id="stats">Run stats</button>${quitBtn()}${installHTML()}`;
}

function forgeHTML() {
  const tab = (t: typeof forgeTab, l: string) => `<button class="tab ${forgeTab === t ? "on" : ""}" data-tab="${t}">${l}</button>`;
  let body: string, bar: string;
  if (forgeTab === "shop") {
    const spare = (run.spareOk ?? has("spare"))
      ? `<div class="offer ${canBuySpare(run) ? "" : "sold"}"><span class="swatch" style="background:var(--bone);color:var(--boneInk)">4</span><div class="otext"><b>Spare die</b><span class="small">A fourth die that rolls ${SPARE.faces.join(", ")} on each fight's first turn. Once per run.</span></div><button class="deckbtn" id="spare" ${canBuySpare(run) ? "" : "disabled"}>${canBuySpare(run) ? `${sparePrice(run)}c` : "Bought"}</button></div>`
      : "";
    body = `<div class="shop">${spare}${shop
      .map((o, n) => {
        const sk = o.k === "skin" ? SKINS[o.id] : null;
        const name = o.k === "skin" ? `${SKINS[o.id].n} skin` : cardName(o.id);
        const txt = o.k === "skin" ? SKINS[o.id].b : cardText(o.id);
        const rare = o.k === "skin" && (SKIN_SPECIAL[o.id]?.chance ?? 1) < 1 ? ' <span class="rare">Rare</span>' : "";
        const sw = sk ? `<span class="swatch" style="background:${sk.bg};color:${sk.ink}">6</span>` : "";
        return `<div class="offer ${o.sold ? "sold" : ""}" data-hold="${o.k === "skin" ? "skin:" : ""}${o.id}">${sw}<div class="otext"><b>${name}${rare}</b><span class="small">${txt}</span></div><button class="deckbtn" data-buy="${n}" ${o.sold ? "disabled" : ""}>${o.sold ? "Bought" : `${offerPrice(o, run)}c`}</button></div>`;
      })
      .join("")}</div>`;
    bar = `<div class="acts"><button class="deckbtn" id="reshop" ${tokens < 1 ? "disabled" : ""}>Reset shop · 1 run token</button><span class="small">You have ${plural(tokens, "run token")}.</span></div><p class="small"><b>Skin on:</b> ${SKINS[run.skin].n}. ${SKINS[run.skin].b}</p>${run.skins.length > 1 ? `<div class="chips">${skinChips()}</div>` : ""}`;
  } else {
    const up = forgeTab === "upgrade";
    const cnt = countOf([...run.deck, ...run.bench]);
    const faceOn = (i: number, j: number) => sel?.k === "face" && sel.i === i && sel.j === j;
    body = `<p class="small sub">Dice faces</p>${run.dice
      .map((fc, i) => `<div class="frow"><span class="small">Die ${i + 1}</span><div class="faces">${fc.map((v, j) => `<button class="face ${faceOn(i, j) ? "on" : ""}" data-face="${i},${j}">${v}</button>`).join("")}</div></div>`)
      .join("")}
    <p class="small sub">Cards</p><div class="chips">${sortedIds(cnt)
      .map((id) => `<button class="chip ${sel?.k === "card" && sel.id === id ? "on" : ""} ${isUp(id) ? "up" : ""}" data-cid="${id}" data-hold="${id}">${cardName(id)}${(cnt[id] ?? 0) > 1 ? ` <i>x${cnt[id]}</i>` : ""}</button>`)
      .join("")}</div>`;
    bar = `<p class="small">${up ? "Tap a face or a card to upgrade it." : "Tap a face or a card to remove it."}</p>`;
    if (sel?.k === "face") {
      const v = run.dice[sel.i][sel.j];
      bar = up
        ? `<p class="small">Die ${sel.i + 1}, face ${v}</p><div class="acts"><button class="deckbtn" data-act="up" ${v >= 6 ? "disabled" : ""}>${v >= 6 ? "Already 6" : `Make it ${v + 1} · ${faceUpPrice(run)}c`}</button></div>`
        : `<p class="small">Die ${sel.i + 1}, face ${v}</p><div class="acts"><button class="deckbtn" data-act="drop">Remove this face · ${faceDropPrice(run)}c</button></div><p class="small">Each face you remove costs 2 more than the last, up to 5.</p>`;
    }
    if (sel?.k === "card") {
      const id = sel.id;
      bar = up
        ? isUp(id)
          ? `<p class="small"><b>${cardName(id)}:</b> ${cardText(id)}</p><p class="small">Already upgraded.</p>`
          : `<p class="small"><b>Now:</b> ${cardText(id)}</p><p class="small"><b>Upgraded:</b> ${cardText(upgraded(id))}</p><p class="small">Each card upgrade this run costs 3 more than the last.</p><div class="acts"><button class="deckbtn" data-act="up">Upgrade 1 · ${cardUpPrice(run)}c</button></div>`
        : `<p class="small"><b>${cardName(id)}:</b> ${cardText(id)}</p><div class="acts"><button class="deckbtn" data-act="drop">Remove 1 · ${cardDropPrice(run)}c</button></div><p class="small">Each card you remove this run costs 3 more than the last.</p>`;
    }
  }
  return `<div class="top"><h1>The forge</h1>${wallet()}</div>
  <div class="tabs">${tab("shop", "Shop")}${tab("upgrade", "Upgrade")}${tab("remove", "Remove")}</div>
  <div class="panel">${body}</div>
  <div class="panel fbar">${forgeMsg ? `<p class="small msg">${forgeMsg}</p>` : ""}${bar}</div>
  <button class="btn" id="leave">Leave the forge</button>${quitBtn()}`;
}

function rewardHTML() {
  const elite = isElite(run);
  const earned = coinsFor(run);
  const next = forgeNext(run) ? "The forge comes next." : forgeLater(run) ? "Save coins for the next forge." : "";
  return `<div class="top"><h1>Fight ${run.fight + 1} won</h1>${wallet()}</div>
  <div class="stats">
    <div class="stat coin"><span class="sub2">Earned</span><b>+${earned}</b><span class="sub2">${elite ? `${earned - ELITE.coins} + ${ELITE.coins} elite` : "coins"}</span></div>
    <div class="stat coin"><span class="sub2">Total</span><b>${run.coins}</b><span class="sub2">coins</span></div>
    <div class="stat hp"><span class="sub2">HP kept</span><b>${run.hp}</b><span class="sub2">of ${maxHp(run)}</span></div>
  </div>
  <p class="small">Pick one ${elite ? "upgraded " : ""}card. You get 1 copy of it in your deck. ${next}</p><div class="picks">${offers
    .map((id, i) => `<button class="card" data-pick="${i}" data-hold="${id}"><b>${cardName(id)}${isUp(id) ? '<span class="rare">Rare</span>' : ""}</b><span>${cardText(id)}</span></button>`)
    .join("")}<button class="btn ghost" data-pick="-1">Skip</button></div>${quitBtn()}`;
}

function endHTML() {
  const won = screen === "win";
  const first = !run.tokenGiven;
  const got = claimToken(run, won);
  if (first) {
    const b = bankShards(shards, run.shards ?? 0);
    run.fromShards = b.tokens;
    tokens += got + b.tokens;
    shards = b.shards;
    store.set("csd_tokens", tokens);
    store.set("csd_shards", shards);
  }
  const earned = run.earned ?? 0;
  if (won && !demo) {
    const up = levelWin(levels, run);
    store.set(LVL, levels);
    if (up) {
      const pay = winTokens(up.opened);
      levelMsg = `Level ${up.opened} is open! It's picked for your next run.${pay > winTokens(up.opened - 1) ? ` Wins there pay ${plural(pay, "run token")}.` : ""}`;
      setTimeout(() => sfx("win"), 700);
    }
  }
  if (!demo) {
    const s = loadStats();
    if (recordRun(s, run, won, foeAt(run, run.fight).name)) store.set(STATS, s);
  }
  const line = won
    ? `You beat all ${ENEMIES.length} fights with ${run.hp} HP left.`
    : run.gaveUp ? `You gave up in fight ${run.fight + 1} of ${ENEMIES.length}.` : `You fell in fight ${run.fight + 1} of ${ENEMIES.length}.`;
  const have = `You have ${plural(tokens, "token")} and ${shards} of ${SHARDS.perToken} shards.`;
  const sh = run.shards ?? 0, made = run.fromShards ?? 0;
  const tok = run.gaveUp
    ? `A run you give up earns nothing. ${have}`
    : won
      ? `You earned ${plural(earned, "run token")}${earned > 1 ? ` for a Level ${levelOf(run)} win` : ""}. ${have} Spend tokens on Unlocks before your next fight 1, or 1 at the forge to reset the shop.`
      : sh
        ? `You earned ${sh} token shards${made ? `, enough for ${plural(made, "run token")}` : ""}. ${have} Win a run to earn full tokens.`
        : run.practice
          ? `Practice runs earn no shards. ${have}`
          : `Losing in fight 1 earns no shards. ${have} Clear fights to earn shards, or win for full tokens.`;
  return `<div class="top"><h1>Cardsmith Dice</h1>${wallet()}</div><div class="panel"><p class="name">${won ? "Run won" : run.gaveUp ? "Run ended" : "Run lost"}</p><p class="small">${line} Deck size: ${run.deck.length} cards.</p><p class="small">${tok}</p>${run.practice ? '<p class="small">Practice runs aren\'t counted in your run stats.</p>' : ""}</div>${levelMsg ? `<div class="panel lvlup"><p class="name">Level up</p><p class="small">${levelMsg}</p></div>` : won && !run.practice && levelOf(run) === levels.top && levels.top < LEVELS.length ? `<p class="small">Level ${levels.top}: ${levels.wins} of ${LEVEL.winsToOpen} wins toward Level ${levels.top + 1}.</p>` : ""}<button class="btn" id="again">Start a new run</button><button class="btn ghost" id="stats">Run stats</button>`;
}

// ---------- Run stats screen ----------
const STATS = "csd_stats";
const loadStats = (): Stats => ({ ...emptyStats(), ...store.get<Partial<Stats>>(STATS, {}) });

function statsHTML() {
  const s = loadStats();
  const tile = (v: string | number, l: string) => `<div class="stile"><b>${v}</b><span class="small">${l}</span></div>`;
  const top = toughest(s);
  const body = s.runs
    ? `<div class="sgrid">${tile(s.runs, "Runs played")}${tile(s.wins, "Runs won")}${tile(Math.round((s.wins / s.runs) * 100) + "%", "Win rate")}${tile(s.streak, "Win streak now")}${tile(s.best, "Best win streak")}${tile(`${s.furthest} of ${ENEMIES.length}`, "Furthest fight")}${tile(s.fastest ? s.fastest : "-", "Fastest win (turns)")}${tile(s.quits, "Runs given up")}</div>
    <div class="panel"><p class="small sub" style="margin:0">Toughest enemy</p>${top ? `<p class="name">${top[0]}</p><p class="small">Ended ${plural(top[1], "run")} so far.</p>` : '<p class="small">No enemy has beaten you yet.</p>'}</div>`
    : `<div class="panel"><p class="small">No runs finished yet. Win or lose a run and your stats show up here.</p></div>`;
  return `<div class="top"><h1>Run stats</h1>${wallet()}</div>
  <p class="small" style="margin:-6px 0 0">Saved on this device. The tutorial demo and practice runs don't count.</p>
  ${body}<button class="btn" id="back">Back</button>`;
}

function openStats() {
  statsBack = screen;
  screen = "stats";
  render();
}

const RULES = `<details class="rules"><summary>How to play</summary><ul>
  <li>Each turn you roll your dice (3, or 4 on a fight's first turn with the spare die) and draw 3 cards. You can play 2 cards.</li>
  <li>Cards change dice faces. Tap a card, then tap a die.</li>
  <li>Dice start on Attack. Tap a die to switch it between Attack and Guard. A die you play Shield on stays on Guard until End turn. Attack dice add up to your damage. Guard dice block the enemy's hit.</li>
  <li>Two or more Attack dice with the same face get +2 damage each.</li>
  <li>The enemy shows its next move. Win 6 fights to win the run. Your HP carries over.</li>
  <li>Fights 1 and 2 are plain. From fight 3, some enemies have an ability, shown under their name before it acts. The boss is the Die Warden (locks a die each turn; you can still copy from it) or the Forge Tyrant (every 2nd turn turns one of your faces into a 1).</li>
  <li>Before each fight you can swap your skin and leave cards out of your deck. You need at least 8 cards and can leave out only 1. Cards you leave out stay yours. You can own at most 2 copies of any card.</li>
  <li>Fights 3, 4 and 5 can be elite, at most 2 a run. You see the Elite tag before the fight. Elites have about a quarter more HP and each move is 1 stronger, but give 4 extra coins and offer upgraded cards.</li>
  <li>Wins give coins. The forge opens twice: after fight 3 and before the boss. Its shop has 5 offers of new cards and dice skins. Skins give a small bonus and last until the run ends. You can also upgrade or remove dice faces and cards. Upgraded cards have a + and some become free to play. Each card upgrade or card removal in a run costs 3 more than the last. The first card upgrade and the first die face removal in a run cost 2. Removing a die face costs 2 more each time, up to 5.</li>
  <li>The Meteor skin charges from 6s on your Attack dice (a molten 12 counts as two). At 4 charge, Call meteor: all your dice hit for triple, minus the enemy's block. You get no Guard that turn, and your dice come back over the next 2 turns: 1, then 2, then all. Charge resets each fight.</li>
  <li>Smelt melts two dice into one molten die, which can go past 6. A molten die on Attack adds 1 Burn for each point over 6. Burn hits the enemy at each End turn, ignores block, then drops by 1.</li>
  <li>Forge Levels make runs harder. Pick a level before fight 1. Each level adds one twist and keeps the ones below it. Win 3 runs on your highest level to open the next. A won run pays more tokens at higher levels: 2 from Level 3, 3 from Level 6, and 5 at Level 8. A lost run pays token shards instead, also more at higher levels.</li>
  <li>From Level 2, a Vending Machine shows up after a fight in about half of runs. It holds 2 upgraded cards. Take one for 6 HP, or walk away.</li>
  <li>A won run pays run tokens. A lost run pays token shards: ${SHARDS.normal} for each fight you cleared, ${SHARDS.elite} for each elite, and ${SHARDS.boss} more if you lose to the boss, times the level's win tokens. Losing fight 1 pays none, and giving up pays nothing. ${SHARDS.perToken} shards make 1 token. Tokens and shards carry over between runs. At the forge, spend 1 to reset the shop. Before fight 1, open Unlocks to buy starting perks or the spare die. They stay yours for every run. On Get ready, pick up to ${PERK_LIMIT} to bring. The spare die counts as one, and Quick hands+ needs Quick hands picked too.</li>
</ul><button class="deckbtn" id="tutor" style="margin-top:8px">Play the tutorial</button> <button class="deckbtn" id="tryForge" style="margin-top:8px">Try the forge now</button><p class="small">Starts a practice visit with 14 coins, then the last fight.</p></details>`;

/** Meteor skin: the charge meter, rebuild note and the Call meteor button. */
function meteorHTML() {
  const c = f.charge ?? 0;
  const ready = meteorReady(run, f) && !busy;
  const pips = Array.from({ length: METEOR.need }, (_, i) => `<i class="mpip${i < c ? " on" : ""}"></i>`).join("");
  const rebuild = f.back ? `<p class="small" style="margin:6px 0 0">Your dice are rebuilding: ${f.back} of ${run.dice.length} back this turn.</p>` : "";
  const body = ready
    ? `<button class="btn met" id="meteor">Call meteor · ${meteorRaw(f)} damage</button><p class="small" style="margin:6px 0 0">All your dice hit for triple${f.e.block ? `, minus the enemy's ${f.e.block} block` : ""}. No Guard this turn, and your dice come back over 2 turns.</p>`
    : `<p class="small" style="margin:6px 0 0">Each 6 on Attack adds 1 charge. At ${METEOR.need}, call a meteor: all your dice hit for triple.</p>`;
  return `<div class="meteor${ready ? " ready" : ""}" id="meteorbox"><div class="row"><span class="small"><b class="mname">Meteor</b> charge</span><span class="mpips" aria-label="Meteor charge ${c} of ${METEOR.need}">${pips}<b class="small">${c}/${METEOR.need}</b></span></div>${rebuild}${body}</div>`;
}

/** The small line under Guard: anchored block, thorns, a doubled die, or the default. */
function guardNote() {
  const bits: string[] = [];
  if (f.carried) bits.push(`includes ${f.carried} anchored`);
  const th = thornsFor(f.dice);
  if (th) bits.push(`thorns hit back ${th}`);
  if (f.dice.some((d) => d.dbl && d.slot === "grd" && !d.out)) bits.push("includes a doubled die");
  return bits.length ? bits.join(" · ") : "blocks enemy damage";
}

const dieValueOf = (i: number) => f.dice[i].v;

function fightHTML() {
  const e = f.e;
  const [kind, amt] = f.e.moves[f.e.turn % f.e.moves.length];
  const A = attackTotal(f.dice);
  const off = (id: DeckCard) => (f.plays <= 0 && !isFree(id)) || !!mode?.used;
  const bubbles = poisonFx
    ? [8, 22, 37, 51, 66, 80, 92].map((x, i) => `<i class="bub" style="left:${x}%;width:${8 + (i % 3) * 5}px;height:${8 + (i % 3) * 5}px;animation-delay:${i * 0.17}s"></i>`).join("")
    : "";
  return `
  <div class="top"><h1>Cardsmith Dice</h1>${wallet()}</div>
  <div class="row small" style="margin-top:-6px"><span>${demo ? '<b class="demotag">Tutorial demo</b>' : `Fight ${run.fight + 1} of ${ENEMIES.length}`} · <b class="turnno">Turn ${f.e.turn + 1}</b></span><button class="deckbtn coachdeck" id="deck">Deck (${run.deck.length})</button></div>
  ${showDeck ? deckHTML() : ""}
  <div class="panel${poisonFx ? " toxic" : ""}${burnFx ? " burning" : ""}" id="foe">
    <div class="row"><span class="name ${nameCls(e)}">${e.name}${isElite(run) ? " " + eliteTag : ""}</span><span class="intent ${kind}" id="intent">Next: ${kind === "atk" ? "Attack" : "Guard"} ${amt}</span></div>
    <div class="bar"><i style="width:${(e.hpNow / e.hp) * 100}%"></i></div>
    <div class="row small" style="margin-top:4px"><span>${e.hpNow} / ${e.hp} HP</span><span>${e.burn ? `<b class="burnchip">Burn ${e.burn}</b> ` : ""}${e.block ? `Block ${e.block}` : ""}</span></div>${abilityNote(f) ? `<p class="small ability">${abilityNote(f)}</p>` : ""}${bubbles}
  </div>
  <div class="dice ${["", "", "", "", "four", "five"][f.dice.length] ?? "five"}">${f.dice.map(dieHTML).join("")}</div>
  <div class="totals">
    <div class="tot a"><span class="small">Attack</span><b>${A.t}</b><span class="small">${A.bonus ? `includes +${A.bonus} match bonus` : "match faces for a bonus"}${burnFor(f.dice) ? ` · +${burnFor(f.dice)} Burn` : ""}</span></div>
    <div class="tot g"><span class="small">Guard</span><b>${guardTotal(f.dice, run.skin) + (f.carried ?? 0)}</b><span class="small">${guardNote()}</span></div>
  </div>${run.skin === "meteor" ? meteorHTML() : run.skin === "horizon" ? horizonHTML() : run.skin !== "bone" ? `<p class="small skinline"><b>${SKINS[run.skin].n} skin:</b> ${SKINS[run.skin].b}${run.skin === "gilded" ? ` <b class="goldnow">${f.gold ?? 0} of ${GILDED.perFight} this fight.</b>` : ""}</p>` : ""}
  <div class="hint">${hint()}${mode?.used ? ' <button class="btn ghost" id="done" style="width:auto;padding:8px 14px;font-size:14px;min-height:36px">Done</button>' : ""}</div>
  <div class="row small"><span>Hand</span><span>Plays left: ${f.plays}</span></div>
  <div class="hand">${f.hand
    .map((id, i) => `<button class="card ${base(id) === "release" ? "rel" : ""} ${mode?.card === i && !mode.used ? "sel" : ""} ${off(id) ? "off" : ""}" data-card="${i}" data-hold="${id}" ${off(id) ? 'aria-disabled="true"' : ""}><b>${cardName(id)}</b><span>${cardText(id)}</span></button>`)
    .join("")}</div>
  <button class="btn" id="end">End turn</button>
  <div class="panel" id="me"><div class="row"><span class="name">You</span><span class="small">${run.hp} / ${maxHp(run)} HP</span></div><div class="bar me"><i style="width:${(Math.max(0, run.hp) / maxHp(run)) * 100}%"></i></div></div>
  <div class="log">${f.log.map((l) => `<div>${l}</div>`).join("")}</div>
  ${RULES}${quitBtn()}`;
}

function on(sel: string, fn: (el: HTMLElement) => void) {
  app.querySelectorAll<HTMLElement>(sel).forEach((b) => (b.onclick = () => fn(b)));
}

let lastScreen: Screen | null = null;

// ---------- Saved run ----------
// The run in progress is saved on this device after every redraw, so a reload or a closed
// tab carries on from the same screen. Mid-turn it restores the state before End turn.
const SAVE = "csd_run";
const SAVE_V = 1;
interface Saved {
  v: number;
  run: Run;
  f: Fight | null;
  screen: Screen;
  offers: DeckCard[];
  shop: Offer[];
  forgeTab: "shop" | "upgrade" | "remove";
}
function clearSave() {
  try {
    localStorage.removeItem(SAVE);
  } catch {
    /* storage blocked */
  }
}
function saveRun() {
  if (demo) return; // the tutorial demo never touches the real run's save
  if (busy) return; // mid End turn: keep the last steady state
  const at = screen === "stats" ? statsBack : screen; // the stats screen saves the screen it was opened from
  if (at === "win" || at === "lose") return clearSave();
  const s: Saved = { v: SAVE_V, run, f: at === "fight" ? f : null, screen: at, offers, shop, forgeTab };
  store.set(SAVE, s);
}
function loadRun(): boolean {
  const s = store.get<Saved | null>(SAVE, null);
  if (!s || s.v !== SAVE_V || !s.run || !s.screen || (s.screen === "fight" && !s.f)) return false;
  try {
    run = s.run;
    if (s.f) f = s.f;
    screen = s.screen;
    offers = s.offers ?? [];
    shop = s.shop ?? [];
    forgeTab = s.forgeTab ?? "shop";
    mode = null;
    busy = false;
    poisonFx = burnFx = 0;
    applySkin();
    render();
    return true;
  } catch {
    clearSave(); // a broken save never blocks the game
    return false;
  }
}

function render() {
  draw();
  saveRun();
}

function draw() {
  document.querySelectorAll(".tapme").forEach((x) => x.remove());
  if (demo && screen !== "fight") return exitDemo(); // the demo is one fight; it never reaches reward or end screens
  // A new screen starts at the top. Otherwise it keeps the old screen's scroll, e.g. the
  // reward screen opened scrolled down because End turn sits low on the fight screen.
  if (screen !== lastScreen) {
    lastScreen = screen;
    window.scrollTo(0, 0);
  }
  if (screen === "prep") {
    app.innerHTML = prepHTML();
    on("[data-wear]", (b) => wear(b.dataset.wear as SkinId));
    on("[data-level]", (b) => setLevel(Number(b.dataset.level)));
    on("[data-bring]", (b) => toggleBring(b.dataset.bring as UnlockId));
    on("[data-out]", (b) => {
      prepMsg = benchCard(run, b.dataset.out as DeckCard, benchMax()) ?? "";
      render();
    });
    on("[data-in]", (b) => {
      unbenchCard(run, b.dataset.in as DeckCard);
      prepMsg = "";
      render();
    });
    on("#go", startFight);
    on("#tutor", startDemo);
    on("#stats", openStats);
    on("#unlocks", () => {
      unlockMsg = "";
      screen = "unlocks";
      render();
    });
    on("#install", () => {
      const e = installEvt;
      installEvt = null;
      void e?.prompt().finally(render);
    });
    return;
  }
  if (screen === "unlocks") {
    app.innerHTML = unlocksHTML();
    on("[data-unlock]", (b) => buyUnlock(b.dataset.unlock as UnlockId));
    on("#bslot", () => buyBenchSlot());
    on("#back", () => {
      screen = "prep";
      render();
    });
    return;
  }
  if (screen === "win" || screen === "lose") {
    app.innerHTML = endHTML();
    on("#again", newRun);
    on("#stats", openStats);
    return;
  }
  if (screen === "stats") {
    app.innerHTML = statsHTML();
    on("#back", () => {
      screen = statsBack;
      render();
    });
    return;
  }
  if (screen === "forge") {
    app.innerHTML = forgeHTML();
    on("[data-tab]", (b) => {
      forgeTab = b.dataset.tab as typeof forgeTab;
      sel = null;
      forgeMsg = "";
      render();
    });
    on("[data-face]", (b) => {
      const [i, j] = (b.dataset.face ?? "0,0").split(",").map(Number);
      sel = { k: "face", i, j };
      forgeMsg = "";
      render();
    });
    on("[data-cid]", (b) => {
      sel = { k: "card", id: b.dataset.cid as DeckCard };
      forgeMsg = "";
      render();
    });
    on("[data-act]", (b) => forgeAct(b.dataset.act as "up" | "drop"));
    on("[data-buy]", (b) => buy(Number(b.dataset.buy)));
    on("[data-wear]", (b) => wear(b.dataset.wear as SkinId));
    on("#reshop", resetShop);
    on("#spare", () => show(buySpareDie(run)));
    on("#leave", leaveForge);
    return;
  }
  if (screen === "vend") {
    app.innerHTML = vendHTML();
    on("[data-vend]", (b) => vendBuy(Number(b.dataset.vend)));
    on("#vleave", toForge);
    return;
  }
  if (screen === "reward") {
    app.innerHTML = rewardHTML();
    on("[data-pick]", (b) => pick(Number(b.dataset.pick)));
    return;
  }
  app.innerHTML = fightHTML();
  on("[data-die]", (b) => tapDie(Number(b.dataset.die)));
  on("[data-card]", (b) => tapCard(Number(b.dataset.card)));
  on("#end", endTurn);
  on("#meteor", () => void meteorTap());
  if (poisonFx) app.insertAdjacentHTML("beforeend", `<div class="toxpop" role="status">-${poisonFx} HP<span>Toxic poison</span></div>`);
  if (busy) app.querySelectorAll("button").forEach((b) => (b.disabled = true));
  on("#deck2", () => {
    showDeck = false;
    render();
  });
  on("#deck", () => {
    showDeck = !showDeck;
    render();
  });
  on("#tryForge", () => {
    run.practice = true; // a shortcut run: kept out of run stats
    run.fight = 4;
    run.coins = 14;
    showDeck = false;
    pick(-1);
  });
  on("#done", () => {
    mode = null;
    render();
  });
  if (rolled) {
    rolled = false;
    setTimeout(() => sfx("roll"), 120);
    rollDice(f.dice.map((_, k) => k));
  }
  on("#tutor", startDemo);
  coach();
}

// ---------- Tutorial demo ----------
// The tutorial is its own practice run, apart from the real game: a set enemy, set dice and a
// set hand, so every player gets the same lesson. It opens on a first visit, and from Get ready
// or How to play. It never saves, earns tokens or touches the real run, and when it ends the
// player goes back to the real game. A dark overlay leaves only the part being explained lit.
// Info steps have a Next button; action steps wait for the one tap they ask for, and a
// "Tap" pointer marks it. Everything else is dimmed and can't be tapped.
const TUT_FOE = "Rust Imp";
const TUT_DICE = [5, 5, 4]; // two 5s to show the match bonus, and a 4 to put on Guard
const TUT_HAND: DeckCard[] = ["nudgeUp", "flip", "shield"];
const TUT_GUARD = 2; // the die the player moves to Guard (the 4)

interface Step {
  spot: () => string; // the one thing lit up
  text: () => string;
  done?: () => boolean; // action steps only: the tap happened. Info steps show Next instead.
  back?: () => boolean; // go back a step (e.g. the card was unselected)
  after?: boolean; // put the box under the lit part (for the top row)
}
const foeHit = () => {
  const [k, n] = enemyMove(f);
  return k === "atk" ? n : 0;
};
const handAt = (id: CardId) => f.hand.findIndex((c) => base(c) === id);
const guardNow = () => guardTotal(f.dice, run.skin);
const blockLine = () => {
  const g = guardNow(), hit = foeHit();
  return g >= hit ? `That blocks <b>all ${hit}</b> of its damage. Nice!` : `That blocks ${g} of its ${hit} damage, so ${hit - g} still gets through. Not bad!`;
};
let tutTurn = 0;

const TUT: Step[] = [
  {
    spot: () => "#foe",
    text: () => `Hey, welcome in! Meet <b>${f.e.name}</b>, your first enemy. Knock its HP bar down to 0 and you win.`,
  },
  {
    spot: () => ".dice",
    text: () => `These are your dice. Right now they hit for <b>${attackTotal(f.dice).t}</b>. Matching numbers get a bonus, so two 5s are a sweet start.`,
  },
  {
    spot: () => `[data-die="${TUT_GUARD}"]`,
    text: () => `Let's play it safe. <b>Tap this die</b> to switch it to Guard. Blue dice block hits instead of dealing them.`,
    done: () => f.dice[TUT_GUARD]?.slot === "grd",
  },
  {
    spot: () => ".totals",
    text: () => `Guard is up to <b>${guardNow()}</b>. ${blockLine()}`,
  },
  {
    spot: () => ".hand",
    text: () => `Now for the fun part: cards! Each one tweaks a die. You get <b>${f.plays}</b> plays a turn.`,
  },
  {
    spot: () => `[data-card="${handAt("nudgeUp")}"]`,
    text: () => `Let's try one. <b>Tap Nudge Up.</b> It adds 1 to a die.`,
    done: () => mode?.id === "nudgeUp" || handAt("nudgeUp") < 0,
  },
  {
    spot: () => `[data-die="${TUT_GUARD}"]`,
    text: () => `Now <b>tap the blue die</b> to give it that +1.`,
    done: () => handAt("nudgeUp") < 0,
    back: () => !mode && handAt("nudgeUp") >= 0,
  },
  {
    spot: () => ".totals",
    text: () => `Boom, Guard is <b>${guardNow()}</b> now. ${blockLine()}`,
  },
  {
    spot: () => "#end",
    text: () => `Looking good. <b>Tap End turn</b>. You swing first, then ${f.e.name} gets its go.`,
    done: () => f.e.turn > tutTurn,
  },
  {
    spot: () => "#foe",
    text: () => {
      const lost = maxHp(run) - run.hp;
      return `Ouch, that took <b>${f.e.hp - f.e.hpNow} HP</b> off ${f.e.name}! ${lost ? `You lost ${lost} HP, no biggie.` : "And your Guard soaked up its whole attack."}`;
    },
  },
  {
    spot: () => ".coachdeck",
    text: () => `Each turn you get fresh dice and a fresh hand. Curious what's left? Tap <b>Deck</b> any time.`,
    after: true,
  },
];
let tutStep = -1; // -1: off
let tutShown = -1; // the step whose box was last drawn (it only fades in and scrolls when this changes)
let tutDoneBox = false; // the closing box, shown once after the last step

/** Set up the scripted first fight: call before createFight (enemy), then after it (hand). */
function tutFoe() {
  const foes = run.foes;
  const imp = EARLY.find((e) => e.name === TUT_FOE);
  if (!foes || !imp) return;
  const at = foes.findIndex((e) => e.name === TUT_FOE);
  if (at > 0) [foes[0], foes[at]] = [foes[at], foes[0]];
  else if (at < 0) foes[0] = imp;
}
function tutDeck() {
  // drawCards takes from the end of the draw pile, so the set hand goes on last, in reverse.
  for (const id of [...TUT_HAND].reverse()) {
    const i = f.draw.findIndex((c) => base(c) === id);
    if (i >= 0) f.draw.push(...f.draw.splice(i, 1));
  }
}
function tutDice() {
  f.dice.forEach((d, k) => (d.v = TUT_DICE[k] ?? 1));
}

/** Open the demo. The real run stays saved as it is and comes back when the demo ends. */
function startDemo() {
  if (busy) return;
  if (!demo && run) saveRun();
  demo = true;
  run = createRun(rng);
  tutFoe();
  applySkin();
  poisonFx = burnFx = 0;
  mode = null;
  showDeck = false;
  quitArmed = false;
  f = createFight(run, rng);
  f.tut = true;
  tutDeck();
  screen = "fight";
  lastScreen = null;
  startTutorial();
  turn();
}
/** Leave the demo for the real game: the saved run if there is one, otherwise a new run. */
function exitDemo() {
  demo = false;
  tutStep = -1;
  tutDoneBox = false;
  store.set("csd_tut", "done");
  busy = false;
  mode = null;
  showDeck = false;
  poisonFx = burnFx = 0;
  lastScreen = null;
  if (!loadRun()) newRun();
}

function startTutorial() {
  tutStep = 0;
  tutShown = -1;
  tutTurn = f.e.turn;
  tutDoneBox = false;
}
function endTutorial() {
  tutStep = -1;
  store.set("csd_tut", "done");
}

/** The child of #app that holds this element. */
function topBlock(el: HTMLElement) {
  let b = el;
  while (b.parentElement && b.parentElement !== app) b = b.parentElement;
  return b;
}

/** Draw the current tutorial step over the fight screen, moving past steps the player has just done. */
function coach() {
  if (!demo || busy) return;
  for (let guard = 0; guard < 20 && tutStep >= 0 && tutStep < TUT.length; guard++) {
    const st = TUT[tutStep];
    if (st.back?.()) tutStep--;
    else if (st.done?.()) tutStep++;
    else break;
  }
  if (tutStep >= TUT.length) {
    endTutorial();
    tutDoneBox = true;
  }
  const box = document.createElement("div");
  box.className = "coach";
  if (tutStep < 0) {
    if (!tutDoneBox) return;
    const dice = app.querySelector<HTMLElement>(".dice");
    if (!dice) return;
    const back = store.get(SAVE, null) ? "Back to my run" : "Start my first run";
    app.insertAdjacentHTML("beforeend", '<div class="tutdim" aria-hidden="true"></div>');
    box.setAttribute("role", "dialog");
    box.innerHTML = `<p class="small sub">Demo over</p><p>And that's it, you've got it! Pick <b>Attack</b> or <b>Guard</b>, play cards to tweak your dice, then <b>End turn</b>. Have fun out there.</p><p class="small">Want a refresher? Play the tutorial again from Get ready or How to play.</p><div class="row" style="justify-content:flex-end"><button class="btn tutnext" id="tutclose">${back}</button></div>`;
    if (tutShown !== 99) box.classList.add("fresh");
    dice.before(box);
    box.querySelector("#tutclose")?.addEventListener("click", () => {
      sfx("tap");
      exitDemo();
    });
    if (tutShown !== 99) {
      tutShown = 99;
      box.scrollIntoView?.({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    }
    return;
  }
  const st = TUT[tutStep];
  const target = app.querySelector<HTMLElement>(st.spot());
  if (!target) return;
  const block = topBlock(target);
  const act = !!st.done;
  app.insertAdjacentHTML("beforeend", '<div class="tutdim" aria-hidden="true"></div>');
  block.classList.add("spot-block", act ? "act-block" : "look-block");
  if (target !== block) block.insertAdjacentHTML("beforeend", '<div class="spot-veil" aria-hidden="true"></div>');
  target.classList.add("spot", act ? "act" : "look");
  box.setAttribute("role", "dialog");
  box.innerHTML = `<p class="small sub">Tutorial · ${tutStep + 1} of ${TUT.length}</p><p>${st.text()}</p><div class="row"><button class="deckbtn" id="tutskip">Skip demo</button>${act ? '<span class="small">Tap the glowing bit to keep going</span>' : '<button class="btn tutnext" id="tutnext">Next</button>'}</div>`;
  if (tutShown !== tutStep) box.classList.add("fresh");
  if (st.after) block.after(box);
  else block.before(box);
  box.querySelector("#tutskip")?.addEventListener("click", exitDemo);
  box.querySelector("#tutnext")?.addEventListener("click", () => {
    tutStep++;
    sfx("tap");
    render();
  });
  let finger: HTMLElement | null = null;
  if (act) {
    finger = document.createElement("div");
    finger.className = "tapme";
    finger.setAttribute("aria-hidden", "true");
    finger.textContent = "\u{1F446} Tap";
    document.body.appendChild(finger);
    const r = target.getBoundingClientRect();
    finger.style.left = `${r.left + r.width / 2 + window.scrollX}px`;
    finger.style.top = `${r.bottom + window.scrollY + 22}px`;
  }
  if (tutShown !== tutStep) {
    tutShown = tutStep;
    // Bring the box, the lit part and the pointer into view together, centred when they fit.
    const rs = [box, target, finger].filter((x): x is HTMLElement => !!x).map((x) => x.getBoundingClientRect());
    const top = Math.min(...rs.map((r) => r.top));
    const bottom = Math.max(...rs.map((r) => r.bottom));
    const room = window.innerHeight - (bottom - top);
    const y = window.scrollY + top - Math.max(70, room / 2);
    try {
      window.scrollTo({ top: Math.max(0, y), behavior: reducedMotion() ? "auto" : "smooth" });
    } catch {
      /* old browsers */
    }
  }
}

// Info steps light a part up to look at: taps on it do nothing (press and hold still shows a card).
document.addEventListener("click", (ev) => {
  if ((ev.target as HTMLElement).closest?.(".look-block")) {
    ev.stopPropagation();
    ev.preventDefault();
  }
}, true);

// ---------- Phone app ----------
// The game can be installed to the home screen and played offline (see public/sw.js).
type InstallEvent = Event & { prompt: () => Promise<void> };
let installEvt: InstallEvent | null = null;
const standalone = () =>
  (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function installHTML() {
  if (standalone()) return "";
  if (installEvt) return `<button class="btn ghost" id="install">Install as an app</button><p class="small center">Adds Cardsmith Dice to your home screen. It opens full screen and works offline.</p>`;
  if (isIOS()) return `<p class="small center">Play it like an app: tap Share, then Add to Home Screen.</p>`;
  return "";
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e as InstallEvent;
  if (screen === "prep" && !busy) render();
});
window.addEventListener("appinstalled", () => {
  installEvt = null;
  if (screen === "prep" && !busy) render();
});
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
    /* offline play just won't be available */
  });
}

// One listener for the sound button, which sits in the top bar of every screen.
app.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("#quit")) return giveUp();
  if (!(e.target as HTMLElement).closest("#mute")) return;
  toggleMute();
  render();
});

// ---------- Hold a card or skin to see its details ----------

let holdT: number | undefined;
let holdEl: HTMLElement | null = null;
let holdX = 0, holdY = 0, eatClick = false;

function holdHTML(k: string) {
  if (k.startsWith("skin:")) {
    const id = k.slice(5) as SkinId;
    const sk = SKINS[id];
    const state = run.skins.includes(id) ? (run.skin === id ? "Wearing it now." : "You own it.") : "Not owned yet.";
    return `<b>${sk.n} skin</b><p>${sk.b}</p><p class="small">${state}</p>`;
  }
  const id = k as DeckCard;
  const more = isUp(id)
    ? `<p class="small">Upgraded.</p>`
    : `<p class="small"><b style="display:inline;font:inherit;color:#ffc65c">Upgraded:</b> ${cardText(upgraded(id))}</p>`;
  return `<b>${cardName(id)}</b><p>${cardText(id)}</p>${more}`;
}

function hideHold() {
  clearTimeout(holdT);
  holdT = undefined;
  holdEl?.remove();
  holdEl = null;
}

document.addEventListener("pointerdown", (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLElement>("[data-hold]");
  hideHold();
  if (!t) return;
  holdX = ev.clientX;
  holdY = ev.clientY;
  holdT = window.setTimeout(() => {
    holdEl = document.createElement("div");
    holdEl.className = "holdinfo";
    holdEl.setAttribute("role", "status");
    holdEl.innerHTML = holdHTML(t.dataset.hold ?? "");
    document.body.appendChild(holdEl);
    eatClick = true;
  }, 400);
});
document.addEventListener("pointermove", (ev) => {
  if (holdT && !holdEl && Math.hypot(ev.clientX - holdX, ev.clientY - holdY) > 10) hideHold();
});
for (const n of ["pointerup", "pointercancel"]) {
  document.addEventListener(n, () => {
    clearTimeout(holdT);
    holdT = undefined;
    if (holdEl) {
      const e = holdEl;
      holdEl = null;
      setTimeout(() => e.remove(), 150);
    }
  });
}
document.addEventListener("click", (ev) => {
  if (eatClick) {
    eatClick = false;
    ev.stopPropagation();
    ev.preventDefault();
  }
}, true);
document.addEventListener("contextmenu", (ev) => {
  if ((ev.target as HTMLElement).closest("[data-hold]")) ev.preventDefault();
});

// A first visit opens the tutorial demo. Afterwards it opens the saved run, or a new one.
if (!store.get("csd_tut", "")) startDemo();
else if (!loadRun()) newRun();
