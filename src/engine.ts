// Game rules with no screen code. Everything random takes an Rng, so tests can replay a run.
import {
  ABILITY, BENCH_SLOT, BOSSES, CARDS, CONFIG, COINS, EARLY, ELITE, ENEMIES, MIDDLE, FORGE_AFTER, LIMITS, PERK_VALUE, PRICE, REWARDS, SHOP,
  SKIN_BONUS, SKIN_SPECIAL, SKINS, SPARE, SPLIT, HURL, BURN, METEOR, THORN, STORM, HORIZON, GILDED, ANCHOR, STARTER, LEVEL, LEVELS, WIN_TOKENS, SHARDS, VENDING,
  type CardId, type DeckCard, type Enemy, type Move, type PerkId, type SkinId,
} from "./data.ts";

export type Rng = () => number;

/** A small seeded random generator (mulberry32) for tests and replays. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(a: T[], rng: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const clamp = (v: number, max = 6) => Math.max(1, Math.min(max, v));

// ---------- Cards ----------

export const base = (id: DeckCard): CardId => id.replace("+", "") as CardId;
export const isUp = (id: DeckCard) => id.endsWith("+");
export const upgraded = (id: DeckCard): DeckCard => (isUp(id) ? id : (`${base(id)}+` as DeckCard));
export const cardName = (id: DeckCard) => CARDS[base(id)].n + (isUp(id) ? "+" : "");
export const cardText = (id: DeckCard) => (isUp(id) ? CARDS[base(id)].u : CARDS[base(id)].t);
export const isFree = (id: DeckCard) => {
  const def = CARDS[base(id)];
  return "freeBase" in def || (isUp(id) && "free" in def);
};

// ---------- Run ----------

export interface Run {
  hp: number;
  deck: DeckCard[];
  bench: DeckCard[]; // cards left out of the next fight
  fight: number; // index into ENEMIES
  coins: number;
  elites: number[]; // fight indexes that are elite this run
  dice: number[][]; // faces of each die
  skins: SkinId[]; // owned this run
  skin: SkinId; // worn
  ups: number; // card upgrades bought this run
  drops: number; // cards removed this run
  faceDrops: number; // dice faces removed this run
  faceUps?: number; // dice faces upgraded this run (missing in older saves: 0)
  tokenGiven: boolean;
  gaveUp?: boolean; // ended with Give up: no run token
  maxHp?: number; // missing in older saves: CONFIG.hp
  perk?: PerkId | null; // older saves: the one perk picked for this run
  perks?: PerkId[]; // every owned perk, locked in when fight 1 starts
  perkSet?: boolean; // true once the perks have been applied (fight 1 started)
  spareOk?: boolean; // the spare die was brought on this run, so the forge sells it
  foes?: Enemy[]; // this run's 6 enemies (older saves: the fixed ENEMIES list)
  turns?: number; // End turn presses this run (older saves: counted from when they loaded)
  practice?: boolean; // used "Try the forge now": kept out of run stats
  statsDone?: boolean; // true once this run is counted in the run stats
  level?: number; // Forge Level, 1 to 8 (older saves: 1)
  vendAt?: number; // the Vending Machine shows after this fight index (none: no machine this run)
  vend?: DeckCard[]; // what the Vending Machine holds while it's open
  levelDone?: boolean; // true once this run's win is counted toward the next level
  earned?: number; // run tokens this run paid when it ended
  shards?: number; // token shards this run paid when it ended (losses only)
  fromShards?: number; // run tokens made from banked shards when it ended
}

export const maxHp = (run: Run) => run.maxHp ?? CONFIG.hp;

/** Is this perk on for this run? (Older saves kept one perk in run.perk.) */
export const hasPerk = (run: Run, id: PerkId) =>
  !!run.perkSet && (run.perks ?? (run.perk ? [run.perk] : [])).includes(id);

export function createRun(rng: Rng, level = 1): Run {
  const lv = Math.max(1, Math.min(LEVELS.length, level));
  const hp = CONFIG.hp - (lv >= 7 ? LEVEL.hpDown : 0);
  const eliteChance = lv >= 5 ? LEVEL.eliteChance : ELITE.chance;
  const run: Run = {
    hp,
    deck: [...STARTER],
    bench: [],
    fight: 0,
    coins: 0,
    elites: shuffle(ELITE.slots.filter(() => rng() < eliteChance), rng).slice(0, ELITE.max),
    dice: Array.from({ length: CONFIG.dice }, () => [1, 2, 3, 4, 5, 6]),
    skins: ["bone"],
    skin: "bone",
    ups: 0,
    drops: 0,
    faceDrops: 0,
    tokenGiven: false,
    foes: pickFoes(rng),
  };
  if (lv > 1) {
    run.level = lv;
    if (hp !== CONFIG.hp) run.maxHp = hp;
    if (lv >= VENDING.from && rng() < VENDING.chance) run.vendAt = VENDING.after[Math.floor(rng() * VENDING.after.length)];
  }
  return run;
}

// ---------- Forge Levels ----------

export const levelOf = (run: Run) => run.level ?? 1;

/** An enemy with this run's level twists: more HP from level 2, harder hits from 6, a tougher boss at 8. */
export function levelled(run: Run, e: Enemy): Enemy {
  const lv = levelOf(run);
  if (lv < 2) return e;
  const boss = lv >= 8 && e.boss;
  const hp = Math.round(e.hp * (1 + LEVEL.hpUp) * (boss ? 1 + LEVEL.bossHp : 1));
  const hit = (lv >= 6 && run.fight >= LEVEL.hitFrom && !(e.boss && !LEVEL.hitBoss) ? LEVEL.hitUp : 0) + (boss ? LEVEL.bossHit : 0);
  return { ...e, hp, moves: e.moves.map(([k, a]) => [k, k === "atk" ? a + hit : a] as Move) };
}

/** Extra coins on every forge price from level 3. */
export const forgeExtra = (run: Run) => (levelOf(run) >= 3 ? LEVEL.forgeUp : 0);

/** Your Forge Level progress, kept on the device. */
export interface LevelMeta {
  top: number; // highest level open
  wins: number; // wins on the top level so far
  pick: number; // level the next run uses
}
export const emptyLevels = (): LevelMeta => ({ top: 1, wins: 0, pick: 1 });

/**
 * Count a won run toward the next level, once. Only wins on your highest open level count,
 * and never practice runs. Returns the level just opened, if any.
 */
export function levelWin(m: LevelMeta, run: Run): { opened: number } | null {
  if (run.levelDone || run.practice) return null;
  run.levelDone = true;
  if (levelOf(run) !== m.top || m.top >= LEVELS.length) return null;
  m.wins++;
  if (m.wins < LEVEL.winsToOpen) return null;
  m.top++;
  m.wins = 0;
  m.pick = m.top;
  return { opened: m.top };
}

// ---------- Vending Machine ----------

/** Does the Vending Machine show up after this fight? */
export const vendNow = (run: Run) => run.vendAt === run.fight && !isLastFight(run);

/** Fill the machine with upgraded cards you can still add. */
export function stockVend(run: Run, rng: Rng): DeckCard[] {
  run.vend = shuffle(REWARDS.filter((id) => canAdd(run, id)), rng).slice(0, VENDING.show).map((id) => upgraded(id));
  return run.vend;
}

/** Trade HP for one card in the machine. You can't pay HP you'd need to stay alive. */
export function buyVend(run: Run, i: number): ForgeResult {
  const id = run.vend?.[i];
  if (!id) return { ok: false, msg: "That slot is empty." };
  if (run.hp <= VENDING.hp) return { ok: false, msg: `You need more than ${VENDING.hp} HP for that.` };
  if (!canAdd(run, id)) return { ok: false, msg: `You already have ${LIMITS.maxCopies} ${cardName(id)} cards.` };
  run.hp -= VENDING.hp;
  run.deck.push(id);
  run.vend = [];
  return { ok: true, msg: `${cardName(id)} drops out. You paid ${VENDING.hp} HP.` };
}

/** 2 plain early enemies, 3 middle ones (easiest first), then 1 of the bosses. */
export function pickFoes(rng: Rng): Enemy[] {
  const byHp = (a: Enemy, b: Enemy) => a.hp - b.hp;
  const early = shuffle([...EARLY], rng).slice(0, 2).sort(byHp);
  const mid = shuffle([...MIDDLE], rng).slice(0, 3).sort(byHp);
  const boss = BOSSES[Math.floor(rng() * BOSSES.length)];
  return [...early, ...mid, boss];
}

/** The enemy waiting at fight i of this run. */
export const foeAt = (run: Run, i: number): Enemy => run.foes?.[i] ?? ENEMIES[i];

export const isElite = (run: Run) => run.elites.includes(run.fight);
export const isLastFight = (run: Run) => run.fight >= ENEMIES.length - 1;
export const forgeNext = (run: Run) => FORGE_AFTER.includes(run.fight);
export const forgeLater = (run: Run) => FORGE_AFTER.some((x) => x > run.fight);

export function eliteOf(e: Enemy): Enemy {
  return {
    ...e,
    hp: Math.round(e.hp * ELITE.hp),
    moves: e.moves.map(([k, a]) => [k, a + ELITE.hit] as Move),
  };
}

/** The enemy for the current fight, made elite when this fight is elite. */
export const enemyFor = (run: Run): Enemy => levelled(run, isElite(run) ? eliteOf(foeAt(run, run.fight)) : foeAt(run, run.fight));
export const coinsFor = (run: Run) => COINS[run.fight] + (isElite(run) ? ELITE.coins : 0);

/** Token price of the next extra left-out slot, given how many you own. */
export const benchSlotCost = (owned: number) => BENCH_SLOT.cost + BENCH_SLOT.step * owned;

export const ownedCards = (run: Run) => [...run.deck, ...run.bench];
export const copiesOf = (run: Run, id: DeckCard) => ownedCards(run).filter((x) => base(x) === base(id)).length;
export const canAdd = (run: Run, id: DeckCard) => copiesOf(run, id) < LIMITS.maxCopies;

/** Leave a card out of the next fight. Returns an error message, or null when done. */
export function benchCard(run: Run, id: DeckCard, max: number = LIMITS.maxBench): string | null {
  if (run.bench.length >= max) return `You can leave out only ${max} card${max === 1 ? "" : "s"}. Bring one back first.`;
  if (run.deck.length <= LIMITS.minDeck) return `You need at least ${LIMITS.minDeck} cards to fight.`;
  const i = run.deck.indexOf(id);
  if (i < 0) return null;
  run.deck.splice(i, 1);
  run.bench.push(id);
  return null;
}

export function unbenchCard(run: Run, id: DeckCard) {
  const i = run.bench.indexOf(id);
  if (i < 0) return;
  run.bench.splice(i, 1);
  run.deck.push(id);
}

export const canStartFight = (run: Run) => run.deck.length >= LIMITS.minDeck;

// ---------- Prices ----------

export const cardUpPrice = (run: Run) => PRICE.card + PRICE.cardStep * run.ups + forgeExtra(run);
export const faceUpPrice = (run: Run) => PRICE.face + PRICE.faceStep * (run.faceUps ?? 0) + forgeExtra(run);
export const cardDropPrice = (run: Run) => PRICE.dropCard + PRICE.dropCardStep * run.drops + forgeExtra(run);
export const faceDropPrice = (run: Run) => Math.min(PRICE.dropFaceMax, PRICE.dropFace + PRICE.dropFaceStep * run.faceDrops) + forgeExtra(run);
export const skinPrice = (id: SkinId) => SKIN_SPECIAL[id]?.price ?? SHOP.skinPrice;

// ---------- Fight ----------

export interface Die {
  v: number;
  slot: "atk" | "grd";
  lock: boolean;
  dbl?: boolean; // Shield: blocks double
  chain?: boolean; // Chain Smith: chained dice share a side
  q?: boolean; // Quench Eel: a 6 counts as 4 this turn
  src?: number; // the die (index into run.dice) this one was rolled from
  half?: boolean; // Split: the extra die, gone next turn
  out?: boolean; // Throw: thrown at the enemy, sits out this turn
  met?: boolean; // Meteor: smashed into the meteor, sits out this turn
  zap?: boolean; // Storm: used in a lightning strike, sits out this turn
  thorn?: "base" | "up"; // Thorn: hits back if the enemy attacks this turn
  molten?: boolean; // Smelt: two dice melted into one; can go past 6
}

export interface FightEnemy extends Enemy {
  hpNow: number;
  block: number;
  turn: number;
  poison: number;
  burn?: number; // Smelt: hits at each End turn, ignores block, then drops by 1
  whet?: number; // Whetstone Wraith: extra attack built up
  scorch?: number; // Forge Tyrant: faces scorched so far
  belly?: DeckCard[]; // Crucible Toad: swallowed cards
}

export interface Fight {
  e: FightEnemy;
  block: number;
  dice: Die[];
  draw: DeckCard[];
  hand: DeckCard[];
  discard: DeckCard[];
  plays: number;
  log: string[];
  faces?: number[][]; // dice faces for this fight (Forge Tyrant can lower them)
  events?: FightEvent[]; // what the enemy's ability did at the start of this turn, for the UI to animate
  tut?: boolean; // the scripted tutorial fight
  hit?: number; // damage thrown dice dealt this turn
  charge?: number; // Meteor skin: 6s rolled on Attack this fight
  reb?: number; // Meteor skin: turns left before all dice are back
  back?: number; // Meteor skin: dice you have this turn while they rebuild
  gold?: number; // Gilded skin: coins earned from 1s this fight
  anchor?: number; // Anchor skin: block carried into the next turn
  carried?: number; // Anchor skin: block carried into this turn (for the Guard total)
  grav?: number; // Event Horizon skin: Gravity saved up this fight
}

/** Something an enemy ability did at the start of a turn. */
export type FightEvent = { k: "lock"; die: number } | { k: "scorch"; die: number; from: number };

export function createFight(run: Run, rng: Rng): Fight {
  const e = enemyFor(run);
  return {
    e: { ...e, hpNow: e.hp, block: 0, turn: 0, poison: 0 },
    block: 0,
    dice: [],
    draw: shuffle(run.skin === "horizon" ? [...run.deck, "release" as DeckCard] : [...run.deck], rng),
    hand: [],
    discard: [],
    plays: 0,
    log: [],
    faces: run.dice.map((fc) => [...fc]),
  };
}

/** Faces die k rolls in this fight. */
export const facesOf = (run: Run, f: Fight, k: number) => f.faces?.[k] ?? run.dice[k];

const every = (f: Fight, n: number, turn = f.e.turn) => turn % n === n - 1;
export const quenchTurn = (f: Fight, turn = f.e.turn) => f.e.ability === "quench" && every(f, ABILITY.quenchEvery, turn);
export const swallowTurn = (f: Fight, turn = f.e.turn) => f.e.ability === "swallow" && every(f, ABILITY.swallowEvery, turn);
export const tyrantTurn = (f: Fight, turn = f.e.turn) =>
  f.e.ability === "tyrant" && every(f, ABILITY.tyrantEvery, turn);

/** What a die is worth this turn (Quench Eel makes a 6 count as 4). */
export const dieValue = (d: Die) => (d.q && d.v === 6 ? ABILITY.quenchTo : d.v);

export const rollFace = (faces: number[], rng: Rng) => faces[Math.floor(rng() * faces.length)];

export function say(f: Fight, m: string) {
  f.log.unshift(m);
  f.log = f.log.slice(0, 2);
}

/** Quick hands is on for the first 2 turns of each fight. */
const quickNow = (run: Run, f: Fight) => hasPerk(run, "quick") && f.e.turn < PERK_VALUE.quickTurns;
/** Hand size this turn: Quick hands draws one extra on the first 2 turns of a fight. */
export const handSize = (run: Run, f: Fight) => CONFIG.hand + (quickNow(run, f) ? 1 : 0);
/** Plays this turn: Quick hands+ gives one extra on the first 2 turns of a fight. */
export const playsFor = (run: Run, f: Fight) => CONFIG.plays + (quickNow(run, f) && hasPerk(run, "quickplus") ? 1 : 0);

/** True when you own a spare die and it's past the fight's first turn. */
export const spareRests = (run: Run, f: Fight) => run.dice.length > CONFIG.dice && f.e.turn > 0;

/** Roll dice, lock one on the boss, and draw back up to a full hand. */
export function startTurn(run: Run, f: Fight, rng: Rng) {
  f.block = f.anchor ?? 0; // Anchor skin: block carried from last turn
  f.carried = f.block;
  f.anchor = 0;
  f.plays = playsFor(run, f);
  f.events = [];
  if (tyrantTurn(f)) scorch(run, f);
  f.hit = 0;
  f.dice = run.dice.map((_, k) => ({ v: rollFace(facesOf(run, f, k), rng), slot: "atk" as const, lock: false, src: k }));
  // The spare die only rolls on each fight's first turn.
  if (spareRests(run, f)) {
    f.dice = f.dice.filter((d) => d.src! < CONFIG.dice);
    if (f.e.turn === 1) say(f, "Your spare die rests until the next fight.");
  }
  f.back = undefined;
  if ((f.reb ?? 0) > 0) {
    f.back = Math.min(f.dice.length, 3 - f.reb!);
    f.dice = f.dice.slice(0, f.back);
    f.reb!--;
    say(f, `Your dice are rebuilding after the meteor: ${f.back} of ${run.dice.length} this turn.`);
  }
  if (quenchTurn(f)) {
    f.dice.forEach((d) => (d.q = true));
    say(f, `${f.e.name} quenches your dice: 6s count as ${ABILITY.quenchTo} this turn.`);
  }
  if (f.e.ability === "chain" && f.dice.length >= ABILITY.chainDice) {
    const ks = shuffle(f.dice.map((_, k) => k), rng).slice(0, ABILITY.chainDice).sort((a, b) => a - b);
    ks.forEach((k) => (f.dice[k].chain = true));
    say(f, `${f.e.name} chains dice ${ks.map((k) => k + 1).join(" and ")}. They share a side.`);
  }
  if (f.e.lock) {
    const i = Math.floor(rng() * f.dice.length);
    f.dice[i].lock = true;
    f.events.push({ k: "lock", die: i });
    say(f, `${f.e.name} locks die ${i + 1}. Cards can't change it.`);
  }
  drawCards(f, handSize(run, f) - f.hand.length, rng);
}

/** Forge Tyrant: the highest face of your best die becomes a 1 for the rest of the fight. */
function scorch(run: Run, f: Fight) {
  const faces = run.dice.map((_, k) => facesOf(run, f, k));
  const tops = faces.map((fc) => Math.max(...fc));
  const k = tops.indexOf(Math.max(...tops));
  const j = faces[k].indexOf(tops[k]);
  if (tops[k] <= 1) return; // every face is already a 1
  const to = 1;
  if (!f.faces) f.faces = run.dice.map((fc) => [...fc]);
  f.faces[k][j] = to;
  f.e.scorch = (f.e.scorch ?? 0) + 1;
  (f.events ??= []).push({ k: "scorch", die: k, from: tops[k] });
  say(f, `${f.e.name} scorches die ${k + 1}: its ${tops[k]} face is now ${to} for this fight.`);
}

/** Draw n cards, shuffling the discard back in when the draw pile runs out. Returns what was drawn. */
export function drawCards(f: Fight, n: number, rng: Rng): DeckCard[] {
  const got: DeckCard[] = [];
  for (let k = 0; k < n; k++) {
    if (!f.draw.length) {
      f.draw = shuffle(f.discard, rng);
      f.discard = [];
    }
    const c = f.draw.pop();
    if (!c) break;
    // Event Horizon's Release card is rarer: a third of the time it slips to the discard and waits for the next shuffle.
    if (c === "release" && f.draw.length && rng() < 1 - 1 / HORIZON.rare) {
      f.discard.push(c);
      k--;
      continue;
    }
    f.hand.push(c);
    got.push(c);
  }
  return got;
}

export function enemyMove(f: Fight): Move {
  const m = f.e.moves[f.e.turn % f.e.moves.length];
  return m[0] === "atk" && f.e.whet ? ["atk", m[1] + f.e.whet] : m;
}

/** A short line about the enemy's ability for this turn, or "" when it has none. */
export function abilityNote(f: Fight): string {
  const e = f.e;
  switch (e.ability) {
    case "quench":
      return quenchTurn(f) ? "Quenched: your 6s count as 4 this turn." : "Next turn it quenches: 6s will count as 4.";
    case "chain": {
      const ks = f.dice.map((d, k) => (d.chain ? k + 1 : 0)).filter(Boolean);
      return ks.length ? `Dice ${ks.join(" and ")} are chained: they share a side.` : "";
    }
    case "swallow":
      if (swallowTurn(f)) return "At End turn it swallows your rightmost unplayed card.";
      return swallowTurn(f, e.turn + 1) ? "It swallows a card at the end of next turn." : "It swallows a card every 3rd turn.";
    case "whet":
      return e.whet ? `Sharpened +${e.whet}. Damage it to reset.` : "Gains +2 attack each turn you don't damage it.";
    case "tyrant":
      return tyrantTurn(f, e.turn + 1) ? "Next turn it turns your best die's highest face into a 1." : "Every 2nd turn it turns one of your faces into a 1.";
    default:
      return "";
  }
}

/** Attack total: dice values, plus a bonus of CONFIG.pair for each die in a matching group. */
export function attackTotal(dice: Die[]) {
  const a = dice.filter((d) => d.slot === "atk" && !d.out);
  const sum = a.reduce((n, d) => n + dieValue(d), 0);
  const counts: Record<number, number> = {};
  a.forEach((d) => (counts[dieValue(d)] = (counts[dieValue(d)] || 0) + 1));
  let bonus = 0;
  Object.values(counts).forEach((k) => {
    if (k >= 2) bonus += k * CONFIG.pair;
  });
  return { t: sum + bonus, bonus };
}

export function guardTotal(dice: Die[], skin: SkinId) {
  return dice
    .filter((d) => d.slot === "grd" && !d.out)
    .reduce((n, d) => n + dieValue(d) * (d.dbl ? 2 : 1) + (skin === "frost" ? SKIN_BONUS.frostBlock : 0), 0);
}

/** Can this card act on this die? A locked die can't be changed, but Copy can copy from it. */
/** Cards that work on a molten die: the rest only know faces 1 to 6. */
export const MOLTEN_OK: CardId[] = ["nudgeUp", "nudgeDown", "hone", "shield", "hurl", "smelt"];

export function canTargetDie(card: CardId, copyStep: number, die: Die, up = false) {
  if (die.out) return false;
  if (die.molten && !MOLTEN_OK.includes(card)) return false;
  if (card === "pebble" && !up && die.v > 3) return false;
  if (card === "split" && die.v < 2) return false;
  if (!die.lock) return true;
  return card === "copy" && copyStep === 1;
}

/** Echo rolls the die once (twice when upgraded) and keeps the highest of all faces seen. */
export function echoRolls(v: number, up: boolean, roll: () => number): { rolls: number[]; v: number } {
  const rolls = up ? [roll(), roll()] : [roll()];
  return { rolls, v: Math.max(v, ...rolls) };
}

/** Effect of a one-die card. Returns the new value and any HP cost. */
export function cardEffect(card: CardId, up: boolean, v: number, roll: () => number, max = 6): { v: number; hpCost: number } {
  switch (card) {
    case "nudgeUp": return { v: clamp(v + (up ? 2 : 1), max), hpCost: 0 };
    case "nudgeDown": return { v: clamp(v - (up ? 2 : 1), max), hpCost: 0 };
    case "pebble": return { v: clamp(v + 1), hpCost: 0 };
    case "hone": return { v: clamp(v + (up ? 3 : 2), max), hpCost: 0 };
    case "flip": return { v: 7 - v, hpCost: 0 };
    case "hammer": return { v: 6, hpCost: up ? 0 : 2 };
    case "echo": return { v: echoRolls(v, up, roll).v, hpCost: 0 };
    default: return { v, hpCost: 0 };
  }
}

/** Split: die k breaks into two (the bigger half stays, the smaller one is a new die next to it). */
export function splitDie(f: Fight, k: number): boolean {
  const d = f.dice[k];
  if (!d || d.v < 2 || d.lock || d.out || f.dice.length >= SPLIT.maxDice) return false;
  const lo = Math.floor(d.v / 2);
  d.v -= lo;
  f.dice.splice(k + 1, 0, { v: lo, slot: d.slot, lock: false, half: true, src: d.src ?? k, q: d.q });
  return true;
}

/** Smelt: die b melts into die a, which becomes molten (up to BURN.maxDie). Returns a's new index, or -1. */
export function smeltDice(f: Fight, a: number, b: number): number {
  const d = f.dice[a], x = f.dice[b];
  if (!d || !x || a === b || d.lock || x.lock || d.out || x.out) return -1;
  d.v = Math.min(BURN.maxDie, d.v + x.v);
  d.molten = true;
  d.half = false;
  f.dice.splice(b, 1);
  return b < a ? a - 1 : a;
}

/** Burn a molten Attack die will add at End turn: 1 per point over 6, up to BURN.perDie each. */
export const burnFor = (dice: Die[]) =>
  dice.filter((d) => d.molten && d.slot === "atk" && !d.out && d.v > 6).reduce((n, d) => n + Math.min(BURN.perDie, d.v - 6), 0);

/** Burn hits once, ignoring block, then drops by 1. Returns the damage dealt. */
export function applyBurn(f: Fight): number {
  const b = f.e.burn ?? 0;
  if (b <= 0) return 0;
  f.e.hpNow = Math.max(0, f.e.hpNow - b);
  f.e.burn = b - 1;
  return b;
}

/** Throw: die k hits the enemy now for double its number (through the enemy's block) and sits out the turn. */
export function throwDie(f: Fight, k: number, up: boolean): { raw: number; dmg: number; dead: boolean } {
  const d = f.dice[k];
  const e = f.e;
  const raw = dieValue(d) * HURL.mult + (up ? HURL.upBonus : 0);
  const dmg = Math.max(0, raw - e.block);
  e.block = Math.max(0, e.block - raw);
  e.hpNow = Math.max(0, e.hpNow - dmg);
  d.out = true;
  f.hit = (f.hit ?? 0) + dmg;
  return { raw, dmg, dead: e.hpNow <= 0 };
}

/** Release (Event Horizon): hit for all saved Gravity, through block. */
export function releaseGravity(f: Fight) {
  const dmg = Math.min(f.grav ?? 0, f.e.hpNow);
  f.e.hpNow -= dmg;
  f.hit = (f.hit ?? 0) + dmg;
  const was = f.grav ?? 0;
  f.grav = 0;
  return { dmg, was, dead: f.e.hpNow <= 0 };
}

/** Move a card from hand to discard and spend a play unless it's free. */
export function useCard(f: Fight, i: number): DeckCard {
  const id = f.hand.splice(i, 1)[0];
  f.discard.push(id);
  if (!isFree(id)) f.plays--;
  return id;
}

export interface TurnResult {
  dmg: number;
  enemyDead: boolean;
  playerDead: boolean;
  healed: number;
  poisonDue: number; // poison that hits before the next turn
  charged: number; // Meteor skin: charge gained this turn
  thorns: number; // Thorn: damage hit back
  thornKill: boolean; // the thorns finished the enemy
  coins: number; // Gilded skin: coins from 1s
  grav: number; // Event Horizon skin: Gravity gained this turn
  anchored: number; // Anchor skin: block carried into next turn
  lines: string[];
}

/** Thorn: each thorned Guard die hits back for its number -1 (a 1 still hits 1; upgraded hits the full number), +2 if another Guard die shows the same number. */
export function thornsFor(dice: Die[], penalty = THORN.basePenalty) {
  const grd = dice.filter((d) => d.slot === "grd" && !d.out);
  return grd
    .filter((d) => d.thorn)
    .reduce((n, d) => {
      const hit = d.thorn === "up" ? dieValue(d) : Math.max(1, dieValue(d) - penalty);
      return n + hit + (grd.some((x) => x !== d && dieValue(x) === dieValue(d)) ? THORN.matchBonus : 0);
    }, 0);
}

/** Storm: the highest straight of STORM.len dice in a row that uses die k, as die indices (k included), or null.
 *  Thrown, molten and smashed dice can't be in it. */
export function stormRun(f: Fight, k: number): number[] | null {
  const ok = (d: Die) => !d.out && !d.molten;
  const d = f.dice[k];
  if (!d || !ok(d)) return null;
  const v = dieValue(d);
  for (let top = Math.min(6, v + STORM.len - 1); top - STORM.len + 1 >= 1 && top >= v; top--) {
    const used = new Set([k]);
    let good = true;
    for (let x = top - STORM.len + 1; x <= top; x++) {
      if (x === v) continue;
      const j = f.dice.findIndex((y, i) => !used.has(i) && ok(y) && dieValue(y) === x);
      if (j < 0) {
        good = false;
        break;
      }
      used.add(j);
    }
    if (good) return [...used].sort((a, b) => a - b);
  }
  return null;
}

/** Storm: lightning hits for mult x the straight's top number (+upBonus when upgraded), through block. The straight's dice sit out. */
export function castStorm(f: Fight, k: number, up: boolean) {
  const ks = stormRun(f, k);
  if (!ks) return null;
  const top = Math.max(...ks.map((i) => dieValue(f.dice[i])));
  const dmg = top * STORM.mult + (up ? STORM.upBonus : 0);
  f.e.hpNow = Math.max(0, f.e.hpNow - dmg);
  f.hit = (f.hit ?? 0) + dmg;
  ks.forEach((i) => {
    f.dice[i].out = true;
    f.dice[i].zap = true;
  });
  return { ks, top, dmg, dead: f.e.hpNow <= 0 };
}

/** Meteor skin: 6s on your Attack dice. A molten die counts one per 6 it holds (a 12 is two). */
export function sixesFor(dice: Die[]) {
  return dice.filter((d) => d.slot === "atk" && !d.out).reduce((n, d) => n + (d.molten ? Math.floor(d.v / 6) : dieValue(d) === 6 ? 1 : 0), 0);
}

export const meteorReady = (run: Run, f: Fight) => run.skin === "meteor" && (f.charge ?? 0) >= METEOR.need && f.dice.some((d) => !d.out);

/** The meteor's raw hit before enemy block: triple all the dice you still have. */
export const meteorRaw = (f: Fight) => METEOR.mult * f.dice.filter((d) => !d.out).reduce((n, d) => n + dieValue(d), 0);

/** Call the meteor: every die smashes in for triple, block still counts, and no die guards this turn.
 *  Charge resets and your dice come back over the next 2 turns. */
export function callMeteor(run: Run, f: Fight) {
  if (!meteorReady(run, f)) return null;
  const raw = meteorRaw(f);
  const dmg = Math.max(0, raw - f.e.block);
  f.e.block = Math.max(0, f.e.block - raw);
  f.e.hpNow = Math.max(0, f.e.hpNow - dmg);
  f.hit = (f.hit ?? 0) + dmg;
  f.dice.forEach((d) => {
    d.out = true;
    d.met = true;
  });
  f.charge = 0;
  f.reb = METEOR.rebuild;
  return { raw, dmg, dead: f.e.hpNow <= 0 };
}

/** Resolve End turn: your attack, poison build-up, the enemy's move and skin bonuses. */
export function resolveTurn(run: Run, f: Fight): TurnResult {
  const { t } = attackTotal(f.dice);
  const e = f.e;
  const dmg = Math.max(0, t - e.block);
  e.block = Math.max(0, e.block - t);
  e.hpNow -= dmg;
  const lines = [f.dice.length && f.dice.every((d) => d.met) ? `Your dice are in the meteor, so none guard this turn.` : `You hit ${e.name} for ${dmg}.`];
  const res: TurnResult = { dmg, enemyDead: false, playerDead: false, healed: 0, poisonDue: 0, charged: 0, thorns: 0, thornKill: false, coins: 0, anchored: 0, grav: 0, lines };
  if (e.hpNow <= 0) {
    e.hpNow = 0;
    res.enemyDead = true;
    return res;
  }
  const burn = burnFor(f.dice);
  if (burn) {
    e.burn = Math.min(BURN.max, (e.burn ?? 0) + burn);
    lines.push(`Your molten die sets ${e.name} on fire: Burn ${e.burn}.`);
  }
  if (run.skin === "meteor") {
    const before = f.charge ?? 0;
    f.charge = Math.min(METEOR.need, before + sixesFor(f.dice));
    res.charged = f.charge - before;
    if (res.charged) lines.push(f.charge >= METEOR.need ? "Your meteor is charged!" : `Meteor charge ${f.charge} of ${METEOR.need}.`);
  }
  const added = run.skin === "toxic" ? SKIN_BONUS.toxicPoison * f.dice.filter((d) => d.v <= 2 && !d.out).length : 0;
  if (added) {
    e.poison += added;
    lines.push(`You add ${added} poison.`);
  }
  const guard = guardTotal(f.dice, run.skin);
  f.block += guard;
  if (run.skin === "anchor" && guard > ANCHOR.over) {
    f.anchor = Math.min(ANCHOR.max, Math.floor((guard - ANCHOR.over) * ANCHOR.share));
    res.anchored = f.anchor;
    if (f.anchor) lines.push(`Anchor: ${f.anchor} block carries into next turn.`);
  }
  if (run.skin === "gilded") {
    const got = Math.min(f.dice.filter((d) => !d.out && dieValue(d) <= GILDED.face).length, GILDED.perFight - (f.gold ?? 0));
    if (got > 0) {
      f.gold = (f.gold ?? 0) + got;
      run.coins += got;
      res.coins = got;
      lines.push(`Gilded: your 1s and 2s give ${got} coin${got === 1 ? "" : "s"}.`);
    }
  }
  if (run.skin === "horizon") {
    const low = f.dice.filter((d) => !d.out && dieValue(d) <= 2).length;
    if (low) {
      res.grav = low * HORIZON.per;
      f.grav = (f.grav ?? 0) + res.grav;
      lines.push(`Event Horizon: your low dice add ${res.grav} Gravity (${f.grav} saved).`);
    }
  }
  const [kind, amt] = enemyMove(f);
  let perfect = false;
  if (kind === "atk") {
    const taken = Math.max(0, amt - f.block);
    perfect = taken === 0;
    run.hp -= taken;
    lines.push(`${e.name} hits you for ${taken}.`);
  } else {
    e.block += amt;
    lines.push(`${e.name} raises ${amt} block.`);
  }
  if (e.ability === "whet") {
    const before = e.whet ?? 0;
    e.whet = dmg > 0 || (f.hit ?? 0) > 0 ? 0 : Math.min(ABILITY.whetMax, before + ABILITY.whetStep);
    if (e.whet > before) lines.push(`${e.name} sharpens: +${e.whet} attack.`);
    else if (before && !e.whet) lines.push(`Your hit dulls ${e.name}.`);
  }
  if (run.hp <= 0) {
    run.hp = 0;
    res.playerDead = true;
    return res;
  }
  if (kind === "atk") {
    res.thorns = thornsFor(f.dice);
    if (res.thorns) {
      e.hpNow = Math.max(0, e.hpNow - res.thorns);
      lines.push(`Thorns hit ${e.name} back for ${res.thorns}.`);
      if (e.hpNow <= 0) {
        res.thornKill = true;
        return res;
      }
    }
  }
  if (run.skin === "healing" && perfect) {
    res.healed = Math.max(0, Math.min(SKIN_BONUS.overshieldHeal, maxHp(run) - run.hp));
    if (res.healed > 0) {
      run.hp += res.healed;
      lines.push(`Perfect block! You heal ${res.healed}.`);
    }
  }
  res.poisonDue = e.poison;
  return res;
}

/** Poison hits once, ignoring block, then clears. Returns the damage dealt. */
export function applyPoison(f: Fight): number {
  const p = f.e.poison;
  f.e.poison = 0;
  f.e.hpNow = Math.max(0, f.e.hpNow - p);
  return p;
}

export function nextTurn(run: Run, f: Fight, rng: Rng) {
  if (swallowTurn(f) && f.hand.length) {
    const c = f.hand.pop()!;
    (f.e.belly ??= []).push(c);
    say(f, `${f.e.name} swallows your ${cardName(c)} for the rest of this fight.`);
  }
  f.e.turn++;
  f.discard.push(...f.hand);
  f.hand = [];
  startTurn(run, f, rng);
}

// ---------- After a fight ----------

/** Card picks after a win: up to 3 cards you can still add, upgraded after an elite. */
export function rewardOffers(run: Run, rng: Rng): DeckCard[] {
  return shuffle(REWARDS.filter((id) => canAdd(run, id)), rng)
    .slice(0, levelOf(run) >= 4 ? LEVEL.picks : 3)
    .map((id) => (isElite(run) ? upgraded(id) : id));
}

export function takeReward(run: Run, id: DeckCard | undefined) {
  if (id && canAdd(run, id)) run.deck.push(id);
}

// ---------- Forge ----------

export type Offer = { k: "card"; id: CardId; sold: boolean } | { k: "skin"; id: SkinId; sold: boolean };

export const offerPrice = (o: Offer, run?: Run) => (o.k === "skin" ? skinPrice(o.id) : SHOP.cardPrice) + (run ? forgeExtra(run) : 0);

export function makeShop(run: Run, rng: Rng): Offer[] {
  const skinIds = (Object.keys(SKINS) as SkinId[]).filter(
    (x) => !run.skins.includes(x) && rng() < (SKIN_SPECIAL[x]?.chance ?? 1),
  );
  const sk: Offer[] = shuffle(skinIds, rng).slice(0, SHOP.skins).map((id) => ({ k: "skin", id, sold: false }));
  const cards: Offer[] = shuffle(REWARDS.filter((id) => canAdd(run, id)), rng)
    .slice(0, SHOP.size - sk.length)
    .map((id) => ({ k: "card", id, sold: false }));
  return shuffle([...cards, ...sk], rng);
}

export interface ForgeResult {
  ok: boolean;
  msg: string;
}

function spend(run: Run, c: number): ForgeResult | null {
  if (run.coins < c) return { ok: false, msg: `You need ${c} coins for that.` };
  run.coins -= c;
  return null;
}

export function buyOffer(run: Run, o: Offer): ForgeResult {
  if (o.sold) return { ok: false, msg: "Already bought." };
  if (o.k === "card" && !canAdd(run, o.id)) return { ok: false, msg: `You already have ${LIMITS.maxCopies} ${cardName(o.id)} cards.` };
  const err = spend(run, offerPrice(o, run));
  if (err) return err;
  o.sold = true;
  if (o.k === "skin") {
    run.skins.push(o.id);
    run.skin = o.id;
    return { ok: true, msg: `${SKINS[o.id].n} skin bought and put on.` };
  }
  run.deck.push(o.id);
  return { ok: true, msg: `${cardName(o.id)} added to your deck.` };
}

export function upgradeFace(run: Run, die: number, j: number): ForgeResult {
  const fc = run.dice[die];
  if (fc[j] >= 6) return { ok: false, msg: "That face is already 6." };
  const err = spend(run, faceUpPrice(run));
  if (err) return err;
  run.faceUps = (run.faceUps ?? 0) + 1;
  fc[j]++;
  return { ok: true, msg: `Die ${die + 1}: face is now ${fc[j]}.` };
}

export function removeFace(run: Run, die: number, j: number): ForgeResult {
  const fc = run.dice[die];
  if (fc.length <= LIMITS.minFaces) return { ok: false, msg: `A die needs at least ${LIMITS.minFaces} faces.` };
  const err = spend(run, faceDropPrice(run));
  if (err) return err;
  run.faceDrops++;
  const v = fc.splice(j, 1)[0];
  return { ok: true, msg: `Die ${die + 1}: removed a ${v} face.` };
}

function ownedList(run: Run, id: DeckCard) {
  return run.bench.includes(id) ? run.bench : run.deck;
}

export function upgradeCard(run: Run, id: DeckCard): ForgeResult {
  const arr = ownedList(run, id);
  const i = arr.indexOf(id);
  if (i < 0) return { ok: false, msg: "You don't have that card." };
  if (isUp(id)) return { ok: false, msg: "That card is already upgraded." };
  const err = spend(run, cardUpPrice(run));
  if (err) return err;
  run.ups++;
  arr[i] = upgraded(id);
  return { ok: true, msg: `${cardName(id)} is now ${cardName(upgraded(id))}.` };
}

export function removeCard(run: Run, id: DeckCard): ForgeResult {
  const arr = ownedList(run, id);
  const i = arr.indexOf(id);
  if (i < 0) return { ok: false, msg: "You don't have that card." };
  if (ownedCards(run).length <= LIMITS.minDeck) return { ok: false, msg: `You need at least ${LIMITS.minDeck} cards to fight.` };
  const err = spend(run, cardDropPrice(run));
  if (err) return err;
  run.drops++;
  arr.splice(i, 1);
  return { ok: true, msg: `Removed 1 ${cardName(id)}.` };
}

/** Run tokens a won run pays at this level (2 from level 3, 3 from 6, 5 at 8). */
export const winTokens = (level: number) => (WIN_TOKENS.find(([l]) => level >= l) ?? [1, 1])[1];

/** Tokens for a finished run: a win pays by level, a loss or a run you give up 0 (a loss pays shards). Practice wins pay 1. */
export const tokensFor = (run: Run, won: boolean) => (run.gaveUp || !won ? 0 : run.practice ? 1 : winTokens(levelOf(run)));

/** Shards a lost run pays: 1 per normal fight and 2 per elite cleared, plus 3 for losing at the boss, all times this level's win tokens. */
export function shardsFor(run: Run, won: boolean): number {
  if (won || run.gaveUp || run.practice) return 0;
  let s = 0;
  for (let i = 0; i < run.fight; i++) s += run.elites.includes(i) ? SHARDS.elite : SHARDS.normal;
  if (isLastFight(run)) s += SHARDS.boss;
  return s * winTokens(levelOf(run));
}

/** Add shards to the ones you have: every SHARDS.perToken make 1 token, the rest carry over. */
export const bankShards = (have: number, add: number) => ({ tokens: Math.floor((have + add) / SHARDS.perToken), shards: (have + add) % SHARDS.perToken });

/** Pay a finished run's tokens and work out its shards. Returns the tokens, and 0 after the first time. */
export function claimToken(run: Run, won = false): number {
  if (run.tokenGiven) return 0;
  run.tokenGiven = true;
  run.earned = tokensFor(run, won);
  run.shards = shardsFor(run, won);
  return run.earned;
}

// ---------- Run stats ----------
// Kept on the device across runs. The tutorial demo and practice runs don't count.

export interface Stats {
  runs: number;
  wins: number;
  quits: number; // runs ended with Give up
  streak: number; // wins in a row right now
  best: number; // longest win streak
  furthest: number; // furthest fight reached (1 to 6)
  fastest: number; // fewest turns in a won run (0: no win yet)
  killers: Record<string, number>; // enemy name → runs it ended
}

export const emptyStats = (): Stats => ({ runs: 0, wins: 0, quits: 0, streak: 0, best: 0, furthest: 0, fastest: 0, killers: {} });

/** Counts a finished run once. Returns false if it was already counted or doesn't count. */
export function recordRun(s: Stats, run: Run, won: boolean, foe: string): boolean {
  if (run.statsDone || run.practice) return false;
  run.statsDone = true;
  s.runs++;
  s.furthest = Math.max(s.furthest, run.fight + 1);
  if (won) {
    s.wins++;
    s.streak++;
    s.best = Math.max(s.best, s.streak);
    const t = run.turns ?? 0;
    if (t > 0 && (!s.fastest || t < s.fastest)) s.fastest = t;
  } else {
    s.streak = 0;
    if (run.gaveUp) s.quits++;
    else s.killers[foe] = (s.killers[foe] ?? 0) + 1;
  }
  return true;
}

/** The enemy that has ended the most runs, with its count (ties: the first one counted). */
export function toughest(s: Stats): [string, number] | null {
  let top: [string, number] | null = null;
  for (const [n, c] of Object.entries(s.killers)) if (!top || c > top[1]) top = [n, c];
  return top;
}

// ---------- Token unlocks ----------

/**
 * Lock in every owned perk when fight 1 starts, and apply the ones that act once.
 * Returns the lines to show (empty when nothing changed).
 */
export function applyPerks(run: Run, owned: PerkId[], rng: Rng): string[] {
  if (run.perkSet) return [];
  run.perkSet = true;
  run.perks = [...owned];
  const lines: string[] = [];
  if (owned.includes("tough")) {
    run.maxHp = maxHp(run) + PERK_VALUE.toughHp;
    run.hp += PERK_VALUE.toughHp;
    lines.push(`Tough: you start with ${run.maxHp} HP.`);
  }
  if (owned.includes("pocket")) {
    run.coins += PERK_VALUE.pocketCoins;
    lines.push(`Pocket money: you start with ${run.coins} coins.`);
  }
  if (owned.includes("sharp")) {
    const plain = run.deck.map((id, i) => [id, i] as const).filter(([id]) => !isUp(id));
    if (plain.length) {
      const [id, i] = plain[Math.floor(rng() * plain.length)];
      run.deck[i] = upgraded(id);
      lines.push(`Sharp start: ${cardName(id)} is now ${cardName(upgraded(id))}.`);
    }
  }
  if (owned.includes("lucky")) {
    const j = run.dice[0].indexOf(1);
    if (j >= 0) {
      run.dice[0][j] = 6;
      lines.push("Lucky face: die 1 has a 6 where its 1 was.");
    }
  }
  return lines;
}

/** Rest stop heals when you reach the forge. Returns the HP healed. */
export function restAtForge(run: Run): number {
  if (!hasPerk(run, "rest")) return 0;
  const healed = Math.max(0, Math.min(PERK_VALUE.restHeal, maxHp(run) - run.hp));
  run.hp += healed;
  return healed;
}

export const canBuySpare = (run: Run) => run.dice.length < SPARE.maxDice;
export const sparePrice = (run: Run) => SPARE.price + forgeExtra(run);

/** Buy the spare die at the forge (once per run). */
export function buySpareDie(run: Run): ForgeResult {
  if (!canBuySpare(run)) return { ok: false, msg: "You already have the spare die." };
  const err = spend(run, sparePrice(run));
  if (err) return err;
  run.dice.push([...SPARE.faces]);
  return { ok: true, msg: `Spare die added. It rolls ${SPARE.faces.join(", ")}.` };
}
