// All game numbers live here, so tuning never touches the rules code.

export const CONFIG = { hp: 40, dice: 3, hand: 3, plays: 2, pair: 2 } as const;

export interface CardDef {
  n: string; // name
  t: string; // text
  u: string; // upgraded text
  free?: boolean; // the + version uses no play
  freeBase?: boolean; // every version uses no play
}

export const CARDS = {
  nudgeUp: { n: "Nudge Up", t: "+1 to a die", u: "+2 to a die" },
  nudgeDown: { n: "Nudge Down", t: "-1 to a die", u: "-2 to a die" },
  flip: { n: "Flip", t: "Turn a die to its opposite face", u: "Turn a die to its opposite face. Free: uses no play", free: true },
  reroll: { n: "Reroll", t: "Reroll up to 2 dice, then draw a card", u: "Reroll up to 2 dice, then draw a card. Free: uses no play", free: true },
  copy: { n: "Copy", t: "Tap a die, then the die to copy", u: "Copy one die onto another. Free: uses no play", free: true },
  hammer: { n: "Hammer", t: "Set a die to 6. You lose 2 HP", u: "Set a die to 6. No HP cost" },
  shield: { n: "Shield", t: "Set a die to Guard, locked there this turn. It blocks double", u: "Set a die to Guard, locked this turn, blocks double. Free: uses no play", free: true },
  hone: { n: "Hone", t: "+2 to a die", u: "+3 to a die" },
  pebble: { n: "Pebble", t: "+1 to a die showing 3 or less", u: "+1 to any die" },
  echo: { n: "Echo", t: "Free: reroll a die, keep the higher", u: "Free: roll a die twice more, keep the highest", freeBase: true },
  split: { n: "Split", t: "Break a die in two, like a 6 into 3 and 3. The extra die lasts this turn", u: "Break a die in two, like a 6 into 3 and 3. Free: uses no play", free: true },
  smelt: { n: "Smelt", t: "Melt two dice into one molten die. Each point over 6 adds 1 Burn, up to 4", u: "Melt two dice into one molten die, Burn for each point over 6. Free: uses no play", free: true },
  thorn: { n: "Thorn", t: "Put a die on Guard with thorns. If the enemy attacks, it takes the die's number -1 back (a 1 still hits 1), +2 if another Guard die matches", u: "Thorns on a Guard die: if the enemy attacks, it takes the die's full number back, +2 on a match" },
  release: { n: "Release", t: "Comes with Event Horizon. Hit for all your Gravity, through block", u: "Comes with Event Horizon. Hit for all your Gravity, through block" },
  storm: { n: "Storm", t: "Tap a die in a straight, like 3-4-5. Lightning hits for triple the top number, through block. Those 3 dice sit out", u: "Tap a die in a straight. Lightning hits for triple the top number +4, through block. Those 3 dice sit out" },
  hurl: { n: "Throw", t: "Throw a die at the enemy now for double its number. It sits out this turn", u: "Throw a die at the enemy now for double its number +1. It sits out this turn" },
} satisfies Record<string, CardDef>;

export type CardId = keyof typeof CARDS;
/** A card in a deck: a base id, or a base id with "+" when upgraded. */
export type DeckCard = CardId | `${CardId}+`;

export const STARTER: DeckCard[] = ["nudgeUp", "nudgeDown", "flip", "flip", "hammer", "shield", "pebble", "pebble"];
/** Pebble is a weak starter-only card: it never shows up as a reward or in the shop. */
export const REWARDS: CardId[] = ["nudgeUp", "nudgeDown", "flip", "reroll", "copy", "hammer", "shield", "hone", "echo", "split", "hurl", "smelt", "thorn", "storm"];
/** Split: you can have at most this many dice at once. Throw: damage is the die's number times mult (+upBonus when upgraded). */
export const SPLIT = { maxDice: 5 };
export const HURL = { mult: 2, upBonus: 1 };
/** Smelt and Burn: a molten die can reach maxDie. Each point over 6 on an Attack molten die adds 1 Burn (cap per die), and Burn stacks up to max. */
export const BURN = { perDie: 4, max: 6, maxDie: 12 };
/** Thorn: base thorns hit back for the number minus basePenalty (a 1 still hits 1); upgraded thorns hit back the full number; a matching Guard die adds matchBonus. Storm: lightning is mult x the straight's top number (+upBonus when upgraded). */
export const THORN = { basePenalty: 1, matchBonus: 2 };
/** Event Horizon skin: each 1 or 2 adds this much Gravity; the Release card is this many times rarer to draw. */
export const HORIZON = { per: 2, rare: 1.5 };
export const STORM = { mult: 3, upBonus: 4, len: 3 };

export type MoveKind = "atk" | "grd";
export type Move = readonly [MoveKind, number];

/** Abilities, from fight 3 on. Each one shows on the fight screen before it acts. */
export type Ability = "quench" | "chain" | "swallow" | "whet" | "tyrant";

export interface Enemy {
  name: string;
  hp: number;
  moves: Move[];
  lock?: boolean; // locks one die each turn
  boss?: boolean;
  ability?: Ability;
}

export const ABILITY = {
  quenchEvery: 2, // Quench Eel: every 2nd turn your 6s count as 4
  quenchTo: 4,
  chainDice: 2, // Chain Smith: 2 dice chained each turn
  swallowEvery: 3, // Crucible Toad: every 3rd turn, at End turn
  whetStep: 2, // Whetstone Wraith: +2 attack each turn you don't hurt it
  whetMax: 8,
  tyrantEvery: 2, // Forge Tyrant: every 2nd turn, your best die's top face becomes a 1 for the fight
};

/** Fights 1 to 2: plain enemies, no abilities. A run picks 2 of these. (HP raised 40% on Dec 13 after the balance pass.) */
export const EARLY: Enemy[] = [
  { name: "Rust Imp", hp: 25, moves: [["atk", 5], ["atk", 8]] },
  { name: "Ash Moth", hp: 31, moves: [["atk", 6], ["grd", 5], ["atk", 7]] },
  { name: "Spark Mite", hp: 21, moves: [["atk", 4]] },
  { name: "Tin Rat", hp: 28, moves: [["atk", 9], ["grd", 4]] },
  { name: "Ember Sprite", hp: 22, moves: [["atk", 3], ["atk", 6], ["atk", 9]] },
];

/** Fights 3 to 5: a run picks 3 of these, easiest first. Some have an ability. */
export const MIDDLE: Enemy[] = [
  { name: "Anvil Golem", hp: 32, moves: [["atk", 10], ["grd", 8]] },
  { name: "Coal Hound", hp: 34, moves: [["atk", 12], ["atk", 4]] },
  { name: "Slag Knight", hp: 43, moves: [["grd", 10], ["atk", 14]] },
  { name: "Quench Eel", hp: 32, moves: [["atk", 9], ["atk", 11]], ability: "quench" },
  { name: "Chain Smith", hp: 34, moves: [["atk", 10], ["grd", 6], ["atk", 12]], ability: "chain" },
  { name: "Crucible Toad", hp: 36, moves: [["atk", 8], ["atk", 10]], ability: "swallow" },
  { name: "Whetstone Wraith", hp: 32, moves: [["atk", 7], ["atk", 9]], ability: "whet" },
];

/** The last fight: a run picks 1 of these. */
export const BOSSES: Enemy[] = [
  { name: "Die Warden", hp: 56, moves: [["atk", 9], ["atk", 15]], lock: true, boss: true },
  { name: "Forge Tyrant", hp: 59, moves: [["atk", 10], ["atk", 14]], boss: true, ability: "tyrant" },
];

/** Plain-language rule for each ability, for the fight screen and How to play. */
export const ABILITY_TEXT: Record<Ability, string> = {
  quench: "Every 2nd turn it quenches your dice: 6s count as 4 that turn.",
  chain: "Each turn it chains 2 dice. Chained dice must both be on Attack or both on Guard.",
  swallow: "Every 3rd turn, at End turn, it swallows your rightmost unplayed card for the rest of the fight.",
  whet: "It gains 2 attack each turn you don't damage it (up to 8). Hitting it resets this.",
  tyrant: "Every 2nd turn it scorches your best die: its highest face becomes a 1 for the rest of this fight.",
};

/** The fixed line-up older saves used (also sets the run length: 6 fights). */
export const ENEMIES: Enemy[] = [
  { name: "Rust Imp", hp: 25, moves: [["atk", 5], ["atk", 8]] },
  { name: "Ash Moth", hp: 31, moves: [["atk", 6], ["grd", 5], ["atk", 7]] },
  { name: "Anvil Golem", hp: 32, moves: [["atk", 10], ["grd", 8]] },
  { name: "Coal Hound", hp: 34, moves: [["atk", 12], ["atk", 4]] },
  { name: "Slag Knight", hp: 43, moves: [["grd", 10], ["atk", 14]] },
  { name: "Die Warden", hp: 56, moves: [["atk", 9], ["atk", 15]], lock: true, boss: true },
];

/** Coins for winning fights 1 to 6 (the boss ends the run). */
export const COINS = [5, 5, 6, 6, 8, 0];

/** Fights 3 to 5 (index 2 to 4) can be elite, at most 2 a run. */
export const ELITE = { slots: [2, 3, 4], chance: 0.5, max: 2, hp: 1.25, hit: 1, coins: 4 };

/** The forge opens after these fight indexes: after fight 3 and after fight 5. */
export const FORGE_AFTER = [2, 4];

export interface SkinDef {
  n: string;
  bg: string;
  ink: string;
  sh: string;
  b: string; // bonus text
}

export const SKINS = {
  bone: { n: "Bone", bg: "#efe3cf", ink: "#2a2118", sh: "#cdbca1", b: "No bonus." },
  toxic: { n: "Toxic", bg: "#9be36b", ink: "#13260a", sh: "#62a83c", b: "Each 1 or 2 adds 2 poison. It hits next turn, ignores block, then clears." },
  healing: { n: "Overshield", bg: "#ffc2d6", ink: "#3a0f1e", sh: "#d98aa6", b: "Heal 2 on perfect block." },
  frost: { n: "Frost", bg: "#c4e3f6", ink: "#0f2433", sh: "#8db6d1", b: "Each Guard die blocks 1 extra." },
  gilded: { n: "Gilded", bg: "#f3cf6a", ink: "#2e2104", sh: "#c79a2a", b: "Each 1 or 2 you roll gives 1 coin at End turn, up to 4 coins a fight." },
  anchor: { n: "Anchor", bg: "#9fb3c4", ink: "#101b26", sh: "#6f8598", b: "Guard over 6 carries over: half of the extra stays as block next turn, up to 3." },
  horizon: { n: "Event Horizon", bg: "#3a2a5e", ink: "#efe4ff", sh: "#1d1233", b: "Each 1 or 2 you roll adds 2 Gravity at End turn. You get a Release card each fight that hits for all your Gravity, through block. It shows up less often than other cards." },
  meteor: { n: "Meteor", bg: "#ffb877", ink: "#2b0f02", sh: "#d9783a", b: "Each 6 on Attack adds 1 charge. At 4 charge, call a meteor: all your dice hit for triple. Your dice come back over the next 2 turns." },
} satisfies Record<string, SkinDef>;

export type SkinId = keyof typeof SKINS;

/** Meteor skin: 6s on Attack charge it; the meteor hits for mult x all your dice. Charge resets each fight. */
export const METEOR = { need: 4, mult: 3, rebuild: 2 };
/** Gilded skin: coins from 1s, capped per fight. Anchor skin: Guard above `over` carries half into next turn. */
export const GILDED = { perFight: 4, face: 2 };
export const ANCHOR = { over: 6, share: 0.5, max: 3 };

export const SKIN_BONUS = { toxicPoison: 2, overshieldHeal: 2, frostBlock: 1 };

export const SHOP = { size: 5, skins: 2, cardPrice: 4, skinPrice: 5 };
/** Skins with their own price or shop odds. chance 1 = same odds as other skins. */
export const SKIN_SPECIAL: Partial<Record<SkinId, { chance: number; price: number }>> = {
  healing: { chance: 1, price: 7 },
};

export const PRICE = {
  face: 2, // first face upgrade (+1 to a face); each one after costs 3 more
  faceStep: 3,
  dropFace: 2, // first face removal; each one after costs 2 more, up to 5
  dropFaceStep: 2,
  dropFaceMax: 5,
  card: 2, // first card upgrade; each one after costs 3 more
  cardStep: 3,
  dropCard: 3, // first card removal; each one after costs 3 more
  dropCardStep: 3,
};

export const LIMITS = { minDeck: 8, maxCopies: 2, maxBench: 1, minFaces: 4 };

// ---------- Token unlocks ----------
// Run tokens (1 per finished run) buy unlocks that last for every future run.
// Every perk you own is on in every run, so they stack.

export const PERKS = {
  tough: { n: "Tough", t: "Start with 45 max HP.", cost: 3 },
  pocket: { n: "Pocket money", t: "Start with 4 coins.", cost: 3 },
  sharp: { n: "Sharp start", t: "1 starter card begins upgraded.", cost: 4 },
  quick: { n: "Quick hands", t: "Draw 1 extra card on each fight's first 2 turns.", cost: 4 },
  quickplus: { n: "Quick hands+", t: "Also 1 extra play on each fight's first 2 turns. Needs Quick hands.", cost: 5 },
  rest: { n: "Rest stop", t: "Heal 5 HP at each forge.", cost: 4 },
  lucky: { n: "Lucky face", t: "Die 1 gets a 6 in place of its 1.", cost: 5 },
} satisfies Record<string, { n: string; t: string; cost: number }>;

export type PerkId = keyof typeof PERKS;

/** Each run brings at most this many perks, picked on Get ready. The spare die counts as one. */
export const PERK_LIMIT = 2;

export const PERK_VALUE = { toughHp: 5, pocketCoins: 4, quickTurns: 2, restHeal: 5 };

/** Spare die: unlock it once with tokens, bring it as a perk, then buy it at the forge, once per run. It only rolls on each fight's first turn. */
export const SPARE = { cost: 6, price: 10, faces: [1, 2, 3, 4], maxDice: 4 };

export type UnlockId = PerkId | "spare";

/** Extra left-out slots: each lets you leave 1 more card out before a fight. 3 tokens, then 1 more each. */
export const BENCH_SLOT = { cost: 3, step: 1, max: 3 };

/**
 * Forge Levels: harder runs, one twist each. A level keeps every twist below it.
 * Win 3 runs on your highest level to open the next one.
 */
export const LEVELS: string[] = [
  "The normal game.",
  "Enemies have 5% more HP. A Vending Machine may show up between fights.",
  "Everything at the forge costs 1 coin more.",
  "After a fight you pick from 2 cards, not 3.",
  "Fights 3 to 5 turn elite more often.",
  "Enemies in fights 3 to 5 hit 1 harder.",
  "You start with 3 less max HP.",
  "The boss has 15% more HP.",
];
export const LEVEL = {
  winsToOpen: 3,
  hpUp: 0.05, // level 2+
  forgeUp: 1, // level 3+
  picks: 2, // level 4+
  eliteChance: 0.8, // level 5+
  hitUp: 1, // level 6+
  hitFrom: 2, // ...from this fight index on (fight 3)
  hitBoss: 0, // 1: the boss hits harder too
  hpDown: 3, // level 7+
  bossHp: 0.15, // level 8
  bossHit: 0, // level 8: extra boss attack (off; the HP is enough)
};
/** Run tokens for a won run, from this level up. A lost run pays token shards instead, a run you give up nothing. */
export const WIN_TOKENS: [level: number, tokens: number][] = [[8, 5], [6, 3], [3, 2], [1, 1]];
/**
 * Token shards a lost run pays, times that level's win tokens: per fight cleared (normal or elite),
 * plus extra for losing at the boss. Losing fight 1 pays none. perToken shards make 1 run token.
 */
export const SHARDS = { normal: 1, elite: 2, boss: 3, perToken: 20 };

/** The Vending Machine: from level 2, after one of fights 1 to 4 in about half of runs. */
export const VENDING = { from: 2, chance: 0.5, after: [0, 1, 2, 3], show: 2, hp: 6 };
