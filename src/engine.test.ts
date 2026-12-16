import { describe, expect, it } from "vitest";
import { BOSSES, CONFIG, EARLY, ENEMIES, LIMITS, MIDDLE, STARTER, VENDING, type DeckCard, type Enemy } from "./data.ts";
import {
  echoRolls, benchSlotCost, foeAt, pickFoes, enemyMove, nextTurn, startTurn as st, dieValue,
  attackTotal, benchCard, buyOffer, canAdd, canTargetDie, cardDropPrice, cardEffect, cardUpPrice, claimToken,
  coinsFor, createFight, createRun, enemyFor, faceDropPrice, guardTotal, isElite, makeShop, offerPrice, removeCard,
  removeFace, resolveTurn, applyPoison, rewardOffers, seeded, upgradeCard, drawCards, isFree, type Die, type Fight, type Run,
  applyPerks, upgradeFace, faceUpPrice, hasPerk, restAtForge, buySpareDie, startTurn, maxHp, emptyStats, recordRun, toughest, splitDie, throwDie, smeltDice, burnFor, applyBurn,
  callMeteor, meteorReady, meteorRaw, sixesFor, thornsFor, stormRun, castStorm, releaseGravity,
  levelled, levelWin, emptyLevels, vendNow, stockVend, buyVend, sparePrice, winTokens, tokensFor, shardsFor, bankShards,
} from "./engine.ts";

const die = (v: number, slot: "atk" | "grd" = "atk", extra: Partial<Die> = {}): Die => ({ v, slot, lock: false, ...extra });

function fightWith(run: Run, dice: Die[], fightIndex = 0): Fight {
  run.fight = fightIndex;
  const f = createFight(run, seeded(1));
  f.dice = dice;
  return f;
}

describe("elites", () => {
  it("only fights 3 to 5 can be elite, at most 2 a run", () => {
    for (let s = 0; s < 2000; s++) {
      const run = createRun(seeded(s));
      expect(run.elites.length).toBeLessThanOrEqual(2);
      run.elites.forEach((i) => expect([2, 3, 4]).toContain(i));
    }
  });

  it("an elite has more HP, hits 1 harder and pays 4 more coins", () => {
    const run = createRun(seeded(1));
    run.elites = [2];
    run.fight = 2;
    expect(isElite(run)).toBe(true);
    const plain = foeAt(run, 2);
    expect(enemyFor(run).hp).toBe(Math.round(plain.hp * 1.25));
    expect(enemyFor(run).moves[0][1]).toBe(plain.moves[0][1] + 1);
    expect(coinsFor(run)).toBe(10);
  });

  it("elite card picks are upgraded", () => {
    const run = createRun(seeded(3));
    run.elites = [3];
    run.fight = 3;
    rewardOffers(run, seeded(9)).forEach((id) => expect(id.endsWith("+")).toBe(true));
  });
});

describe("dice totals", () => {
  it("adds +2 per die in a matching group", () => {
    expect(attackTotal([die(4), die(4), die(1)])).toEqual({ t: 13, bonus: 4 });
    expect(attackTotal([die(5), die(5), die(5)])).toEqual({ t: 21, bonus: 6 });
  });

  it("Shield doubles a guard die and Frost adds 1 per guard die", () => {
    const dice = [die(3, "grd", { dbl: true }), die(2, "grd"), die(6)];
    expect(guardTotal(dice, "bone")).toBe(8);
    expect(guardTotal(dice, "frost")).toBe(10);
  });
});

describe("cards", () => {
  it("Copy can use a locked die as its source but not as its target", () => {
    const locked = die(6, "atk", { lock: true });
    expect(canTargetDie("copy", 0, locked)).toBe(false);
    expect(canTargetDie("copy", 1, locked)).toBe(true);
    expect(canTargetDie("hammer", 0, locked)).toBe(false);
  });

  it("Hammer costs 2 HP, Hammer+ costs none", () => {
    expect(cardEffect("hammer", false, 2, () => 1)).toEqual({ v: 6, hpCost: 2 });
    expect(cardEffect("hammer", true, 2, () => 1)).toEqual({ v: 6, hpCost: 0 });
    expect(cardEffect("nudgeUp", false, 6, () => 1).v).toBe(6);
    expect(cardEffect("flip", false, 2, () => 1).v).toBe(5);
  });
});

describe("skins in a turn", () => {
  it("Overshield heals 2 only on a perfect block", () => {
    const run = createRun(seeded(1));
    run.skin = "healing";
    run.hp = 30;
    const f = fightWith(run, [die(5, "grd"), die(3, "grd"), die(1)]); // Rust Imp hits 5
    expect(resolveTurn(run, f).healed).toBe(2);
    expect(run.hp).toBe(32);

    const g = fightWith(run, [die(1, "grd"), die(1), die(1)]);
    expect(resolveTurn(run, g).healed).toBe(0);
  });

  it("Toxic adds 2 poison per die showing 1 or 2, and poison ignores block", () => {
    const run = createRun(seeded(1));
    run.skin = "toxic";
    const f = fightWith(run, [die(1), die(2), die(6, "grd")]);
    const res = resolveTurn(run, f);
    expect(res.poisonDue).toBe(4);
    f.e.block = 50;
    const hp = f.e.hpNow;
    expect(applyPoison(f)).toBe(4);
    expect(f.e.hpNow).toBe(hp - 4);
    expect(f.e.poison).toBe(0);
  });
});

describe("deck limits", () => {
  it("you can own at most 2 copies of a card", () => {
    const run = createRun(seeded(1));
    expect(canAdd(run, "flip")).toBe(false); // starter has 2
    expect(canAdd(run, "flip+" as DeckCard)).toBe(false);
    expect(canAdd(run, "hone")).toBe(true);
    for (let s = 0; s < 500; s++) expect(rewardOffers(run, seeded(s))).not.toContain("flip");
  });

  it("you can leave out only 1 card and need at least 8 to fight", () => {
    const run = createRun(seeded(1));
    expect(benchCard(run, "flip")).toMatch(/at least 8/);
    run.deck.push("hone");
    expect(benchCard(run, "flip")).toBeNull();
    run.deck.push("echo");
    expect(benchCard(run, "hammer")).toMatch(/only 1/);
  });
});

describe("forge prices", () => {
  it("card upgrades start at 2 and removals at 3, then cost 3 more each time", () => {
    const run = createRun(seeded(1));
    run.coins = 100;
    run.deck.push("hone", "echo", "echo");
    const ups = [cardUpPrice(run)];
    upgradeCard(run, "hone");
    ups.push(cardUpPrice(run));
    upgradeCard(run, "flip");
    ups.push(cardUpPrice(run));
    expect(ups).toEqual([2, 5, 8]);

    const drops = [cardDropPrice(run)];
    removeCard(run, "echo");
    drops.push(cardDropPrice(run));
    removeCard(run, "echo");
    drops.push(cardDropPrice(run));
    expect(drops).toEqual([3, 6, 9]);
    expect(run.coins).toBe(100 - 2 - 5 - 3 - 6);
  });

  it("face removal costs 2, then 4, never more than 5, and keeps 4 faces", () => {
    const run = createRun(seeded(1));
    run.coins = 100;
    const prices = [faceDropPrice(run)];
    removeFace(run, 0, 0);
    prices.push(faceDropPrice(run));
    removeFace(run, 1, 0);
    prices.push(faceDropPrice(run));
    expect(prices).toEqual([2, 4, 5]);
    removeFace(run, 0, 0);
    expect(removeFace(run, 0, 0).ok).toBe(false);
    expect(run.dice[0].length).toBe(LIMITS.minFaces);
  });

  it("skins cost 5, Overshield costs 7, cards cost 4", () => {
    expect(offerPrice({ k: "skin", id: "toxic", sold: false })).toBe(5);
    expect(offerPrice({ k: "skin", id: "healing", sold: false })).toBe(7);
    expect(offerPrice({ k: "card", id: "hone", sold: false })).toBe(4);
  });

  it("buying a skin puts it on for this run only", () => {
    const run = createRun(seeded(1));
    run.coins = 10;
    expect(buyOffer(run, { k: "skin", id: "frost", sold: false }).ok).toBe(true);
    expect(run.skin).toBe("frost");
    expect(createRun(seeded(2)).skins).toEqual(["bone"]);
  });

  it("the shop never offers a skin you own or a card at its copy limit", () => {
    const run = createRun(seeded(1));
    for (let s = 0; s < 500; s++) {
      const shop = makeShop(run, seeded(s));
      expect(shop.length).toBe(5);
      shop.forEach((o) => {
        if (o.k === "skin") expect(o.id).not.toBe("bone");
        else expect(canAdd(run, o.id)).toBe(true);
      });
    }
  });
});

it("a won run pays its tokens only once", () => {
  const run = createRun(seeded(1));
  expect(claimToken(run, true)).toBe(1);
  expect(claimToken(run, true)).toBe(0);
  expect(run.deck).toEqual(STARTER);
});

describe("Reroll and Echo boost", () => {
  it("Echo is free at every level, Reroll only when upgraded", () => {
    expect(isFree("echo")).toBe(true);
    expect(isFree("echo+")).toBe(true);
    expect(isFree("reroll")).toBe(false);
    expect(isFree("reroll+")).toBe(true);
    expect(isFree("hammer+")).toBe(false);
  });

  it("drawCards reshuffles the discard when the draw pile is empty", () => {
    const rng = seeded(7);
    const run = createRun(rng);
    const f = createFight(run, rng);
    f.discard = [...f.draw];
    f.draw = [];
    f.hand = [];
    const got = drawCards(f, 1, rng);
    expect(got.length).toBe(1);
    expect(f.hand).toEqual(got);
    expect(f.discard.length).toBe(0);
  });
});

describe("Pebble filler card", () => {
  it("starts in the deck twice and replaces Copy and Reroll", () => {
    expect(STARTER.filter((c) => c === "pebble").length).toBe(2);
    expect(STARTER).not.toContain("copy");
    expect(STARTER).not.toContain("reroll");
    expect(STARTER.length).toBe(LIMITS.minDeck);
  });

  it("only hits dice showing 3 or less until upgraded", () => {
    expect(canTargetDie("pebble", 0, die(3))).toBe(true);
    expect(canTargetDie("pebble", 0, die(4))).toBe(false);
    expect(canTargetDie("pebble", 0, die(4), true)).toBe(true);
    expect(cardEffect("pebble", false, 2, () => 1).v).toBe(3);
  });

  it("never shows up as a reward or in the shop", () => {
    const rng = seeded(3);
    for (let k = 0; k < 30; k++) {
      const run = createRun(rng);
      expect(rewardOffers(run, rng).some((o) => String(o).startsWith("pebble"))).toBe(false);
      expect(JSON.stringify(makeShop(run, rng))).not.toContain("pebble");
    }
  });
});

describe("token unlocks", () => {
  it("each starting perk applies once, when fight 1 starts", () => {
    const tough = createRun(seeded(1));
    applyPerks(tough, ["tough"], seeded(1));
    applyPerks(tough, ["tough"], seeded(1));
    expect([tough.hp, maxHp(tough)]).toEqual([45, 45]);

    const pocket = createRun(seeded(1));
    applyPerks(pocket, ["pocket"], seeded(1));
    expect(pocket.coins).toBe(4);

    const sharp = createRun(seeded(1));
    applyPerks(sharp, ["sharp"], seeded(1));
    expect(sharp.deck.filter((c) => c.endsWith("+")).length).toBe(1);

    const lucky = createRun(seeded(1));
    applyPerks(lucky, ["lucky"], seeded(1));
    expect(lucky.dice[0]).toEqual([6, 2, 3, 4, 5, 6]);
    expect(lucky.dice[1]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("every owned perk is on at once", () => {
    const run = createRun(seeded(5));
    const lines = applyPerks(run, ["tough", "pocket", "rest"], seeded(5));
    expect(lines.length).toBe(2);
    expect([maxHp(run), run.coins]).toEqual([45, 4]);
    expect(hasPerk(run, "rest")).toBe(true);
    expect(hasPerk(run, "quick")).toBe(false);
  });

  it("an older save with one picked perk still counts it", () => {
    const run = createRun(seeded(6));
    run.perk = "rest";
    run.perkSet = true;
    expect(hasPerk(run, "rest")).toBe(true);
  });

  it("Quick hands draws 1 extra card on the first 2 turns of a fight; Quick hands+ adds a play", () => {
    for (const [owned, plays] of [[["quick"], 2], [["quick", "quickplus"], 3]] as const) {
      const run = createRun(seeded(2));
      applyPerks(run, [...owned], seeded(2));
      const f = createFight(run, seeded(2));
      const got: number[][] = [];
      for (let t = 0; t < 3; t++) {
        f.e.turn = t;
        f.discard.push(...f.hand);
        f.hand = [];
        startTurn(run, f, seeded(2 + t));
        got.push([f.hand.length, f.plays]);
      }
      expect(got).toEqual([[4, plays], [4, plays], [3, 2]]);
    }
  });

  it("Quick hands+ does nothing without Quick hands", () => {
    const run = createRun(seeded(2));
    applyPerks(run, ["quickplus"], seeded(2));
    const f = createFight(run, seeded(2));
    startTurn(run, f, seeded(2));
    expect([f.hand.length, f.plays]).toEqual([3, 2]);
  });

  it("Rest stop heals 5 at the forge, never past max HP", () => {
    const run = createRun(seeded(3));
    applyPerks(run, ["rest"], seeded(3));
    run.hp = 30;
    expect(restAtForge(run)).toBe(5);
    run.hp = 38;
    expect(restAtForge(run)).toBe(2);
    expect(run.hp).toBe(40);
  });

  it("the spare die costs 10 coins, rolls 1 to 4 and can be bought once", () => {
    const run = createRun(seeded(4));
    run.coins = 9;
    expect(buySpareDie(run).ok).toBe(false);
    run.coins = 25;
    expect(buySpareDie(run).ok).toBe(true);
    expect(run.coins).toBe(15);
    expect(run.dice.at(-1)).toEqual([1, 2, 3, 4]);
    expect(buySpareDie(run).ok).toBe(false);
    const f = createFight(run, seeded(4));
    startTurn(run, f, seeded(4));
    expect(f.dice.length).toBe(4);
    expect(f.dice[3].v).toBeLessThanOrEqual(4);
  });

  it("the spare die only rolls on each fight's first turn", () => {
    const run = createRun(seeded(5));
    run.coins = 25;
    buySpareDie(run);
    const rng = seeded(5);
    const f = createFight(run, rng);
    startTurn(run, f, rng);
    expect(f.dice.length).toBe(4);
    f.e.turn = 1;
    startTurn(run, f, rng);
    expect(f.dice.length).toBe(3);
    expect(f.dice.every((d) => d.src! < 3)).toBe(true);
    expect(f.log.join(" ")).toContain("spare die rests");
    const g = createFight(run, rng);
    startTurn(run, g, rng);
    expect(g.dice.length).toBe(4);
  });
});

describe("echo", () => {
  it("base Echo rolls once and keeps the higher face", () => {
    const seq = [2];
    expect(echoRolls(4, false, () => seq.shift()!)).toEqual({ rolls: [2], v: 4 });
  });
  it("upgraded Echo rolls twice and keeps the highest", () => {
    const seq = [5, 3];
    expect(echoRolls(2, true, () => seq.shift()!)).toEqual({ rolls: [5, 3], v: 5 });
  });
});

describe("face upgrades", () => {
  it("cost 2, then 3 more each time", () => {
    const run = createRun(seeded(7));
    run.coins = 20;
    expect(faceUpPrice(run)).toBe(2);
    expect(upgradeFace(run, 0, 0).ok).toBe(true);
    expect(faceUpPrice(run)).toBe(5);
    expect(upgradeFace(run, 0, 1).ok).toBe(true);
    expect(run.coins).toBe(13);
    expect(faceUpPrice(run)).toBe(8);
  });
});

describe("extra left-out slots", () => {
  it("cost 3, then 1 more each", () => {
    expect([0, 1, 2].map(benchSlotCost)).toEqual([3, 4, 5]);
  });
  it("let you leave more cards out", () => {
    const run = createRun(seeded(8));
    run.deck.push("flip", "hammer", "shield");
    expect(benchCard(run, "flip")).toBeNull();
    expect(benchCard(run, "hammer")).toMatch(/only 1 card/);
    expect(benchCard(run, "hammer", 3)).toBeNull();
    expect(run.bench.length).toBe(2);
  });
});

describe("enemy line-up and abilities", () => {
  const fightWith = (e: Enemy, seed = 9) => {
    const run = createRun(seeded(seed));
    run.foes = [e, e, e, e, e, e];
    const f = createFight(run, seeded(seed));
    return { run, f };
  };

  it("a run gets 2 plain early enemies, 3 middle ones easiest first, then a boss", () => {
    for (let s = 1; s < 20; s++) {
      const foes = pickFoes(seeded(s));
      expect(foes.length).toBe(ENEMIES.length);
      foes.slice(0, 2).forEach((e) => { expect(EARLY).toContain(e); expect(e.ability).toBeUndefined(); });
      foes.slice(2, 5).forEach((e) => expect(MIDDLE).toContain(e));
      expect(foes[2].hp).toBeLessThanOrEqual(foes[3].hp);
      expect(foes[3].hp).toBeLessThanOrEqual(foes[4].hp);
      expect(BOSSES).toContain(foes[5]);
      expect(new Set(foes.map((e) => e.name)).size).toBe(6);
    }
  });

  it("an older save with no line-up uses the fixed list", () => {
    const run = createRun(seeded(1));
    delete run.foes;
    expect(foeAt(run, 2).name).toBe(ENEMIES[2].name);
  });

  it("Quench Eel makes 6s count as 4 every 2nd turn", () => {
    const { run, f } = fightWith(MIDDLE.find((e) => e.ability === "quench")!);
    st(run, f, seeded(1));
    expect(f.dice.every((d) => !d.q)).toBe(true);
    nextTurn(run, f, seeded(2));
    expect(f.dice.every((d) => d.q)).toBe(true);
    expect(dieValue({ v: 6, slot: "atk", lock: false, q: true })).toBe(4);
    expect(attackTotal([die(6, "atk", { q: true }), die(5)]).t).toBe(9);
  });

  it("Chain Smith chains 2 dice each turn", () => {
    const { run, f } = fightWith(MIDDLE.find((e) => e.ability === "chain")!);
    st(run, f, seeded(1));
    expect(f.dice.filter((d) => d.chain).length).toBe(2);
  });

  it("Crucible Toad swallows the rightmost unplayed card on its 3rd turn", () => {
    const { run, f } = fightWith(MIDDLE.find((e) => e.ability === "swallow")!);
    st(run, f, seeded(1));
    nextTurn(run, f, seeded(2));
    expect(f.e.belly ?? []).toEqual([]);
    const last = f.hand[f.hand.length - 1];
    nextTurn(run, f, seeded(3)); // end of turn 2: nothing yet
    const right = f.hand[f.hand.length - 1];
    nextTurn(run, f, seeded(4)); // end of turn 3: swallow
    expect(f.e.belly).toEqual([right]);
    expect(last).toBeDefined();
  });

  it("Whetstone Wraith sharpens when not damaged and resets when hit", () => {
    const { run, f } = fightWith(MIDDLE.find((e) => e.ability === "whet")!);
    f.dice = [die(1, "grd"), die(1, "grd"), die(1, "grd")];
    resolveTurn(run, f);
    expect(f.e.whet).toBe(2);
    f.e.turn = 0;
    expect(enemyMove(f)[1]).toBe(f.e.moves[0][1] + 2);
    f.dice = [die(6), die(6), die(6)];
    resolveTurn(run, f);
    expect(f.e.whet).toBe(0);
  });

  it("Forge Tyrant turns your best die's highest face into a 1 every 2nd turn, this fight only", () => {
    const { run, f } = fightWith(BOSSES.find((e) => e.ability === "tyrant")!);
    st(run, f, seeded(1));
    for (let t = 0; t < 5; t++) nextTurn(run, f, seeded(t + 2));
    expect(f.events).toEqual([{ k: "scorch", die: expect.any(Number), from: expect.any(Number) }]);
    nextTurn(run, f, seeded(7));
    expect(f.events).toEqual([]);
    expect(f.e.scorch).toBe(3); // turns 2, 4 and 6
    expect(f.faces!.flat().filter((v) => v === 1).length).toBe(3 + 3);
    expect(run.dice.flat()).toEqual([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
  });
});

describe("run stats", () => {
  const fin = (fight: number, extra: Partial<ReturnType<typeof createRun>> = {}) => ({ ...createRun(seeded(3)), fight, ...extra });
  it("counts wins, streaks, fastest win and furthest fight", () => {
    const s = emptyStats();
    expect(recordRun(s, fin(5, { turns: 22 }), true, "Die Warden")).toBe(true);
    expect(recordRun(s, fin(5, { turns: 18 }), true, "Forge Tyrant")).toBe(true);
    expect(s).toMatchObject({ runs: 2, wins: 2, streak: 2, best: 2, furthest: 6, fastest: 18 });
    recordRun(s, fin(2), false, "Coal Hound");
    expect(s).toMatchObject({ runs: 3, streak: 0, best: 2, killers: { "Coal Hound": 1 } });
  });
  it("counts a run once, skips practice runs, and keeps give-ups off the enemy list", () => {
    const s = emptyStats();
    const r = fin(1);
    recordRun(s, r, false, "Ash Moth");
    expect(recordRun(s, r, false, "Ash Moth")).toBe(false);
    expect(recordRun(s, fin(4, { practice: true }), true, "Die Warden")).toBe(false);
    recordRun(s, fin(3, { gaveUp: true }), false, "Slag Knight");
    expect(s).toMatchObject({ runs: 2, quits: 1, killers: { "Ash Moth": 1 } });
    recordRun(s, fin(3), false, "Slag Knight");
    recordRun(s, fin(3), false, "Slag Knight");
    expect(toughest(s)).toEqual(["Slag Knight", 2]);
    expect(toughest(emptyStats())).toBeNull();
  });
});

describe("Split and Throw", () => {
  const fightWith = (vals: number[]) => {
    const run = createRun(seeded(5));
    const f = createFight(run, seeded(5));
    f.dice = vals.map((v, k) => ({ v, slot: "atk" as const, lock: false, src: k }));
    return { run, f };
  };
  it("Split breaks a die in two next to it, keeping the bigger half", () => {
    const { f } = fightWith([6, 5, 2]);
    expect(splitDie(f, 1)).toBe(true);
    expect(f.dice.map((d) => d.v)).toEqual([6, 3, 2, 2]);
    expect(f.dice[2]).toMatchObject({ half: true, src: 1 });
    expect(attackTotal(f.dice).t).toBe(6 + 3 + 2 + 2 + 4); // the two 2s are a pair
  });
  it("Split can't break a 1, a locked die, or go past 5 dice", () => {
    const { f } = fightWith([1, 6, 6, 4]);
    expect(splitDie(f, 0)).toBe(false);
    f.dice[1].lock = true;
    expect(splitDie(f, 1)).toBe(false);
    expect(splitDie(f, 2)).toBe(true);
    expect(splitDie(f, 4)).toBe(false); // already 5 dice
    expect(canTargetDie("split", 0, { v: 1, slot: "atk", lock: false })).toBe(false);
  });
  it("Throw deals double through block, and the die sits out of both totals", () => {
    const { f } = fightWith([5, 4, 3]);
    f.e.block = 4;
    const hp = f.e.hpNow;
    const r = throwDie(f, 0, false);
    expect(r).toMatchObject({ raw: 10, dmg: 6 });
    expect(f.e.hpNow).toBe(hp - 6);
    expect(f.e.block).toBe(0);
    expect(attackTotal(f.dice).t).toBe(7);
    f.dice[1].slot = "grd";
    f.dice[0].slot = "grd";
    expect(guardTotal(f.dice, "bone")).toBe(4);
    expect(canTargetDie("nudgeUp", 0, f.dice[0])).toBe(false);
    expect(throwDie(f, 2, true).raw).toBe(7); // upgraded: double +1
  });
  it("Throw counts as hurting Whetstone Wraith", () => {
    const { run, f } = fightWith([5, 1, 1]);
    f.e.ability = "whet";
    f.e.whet = 4;
    f.e.moves = [["grd", 0]];
    throwDie(f, 0, false);
    f.dice[1].slot = f.dice[2].slot = "grd";
    resolveTurn(run, f);
    expect(f.e.whet).toBe(0);
  });
});

describe("Smelt and Burn", () => {
  const fightWith = (vals: number[]) => {
    const run = createRun(seeded(7));
    const f = createFight(run, seeded(7));
    f.dice = vals.map((v, k) => ({ v, slot: "atk" as const, lock: false, src: k }));
    f.e.moves = [["grd", 0]];
    return { run, f };
  };
  it("melts two dice into one molten die past 6, capped at 12", () => {
    const { f } = fightWith([5, 4, 6]);
    expect(smeltDice(f, 1, 0)).toBe(0);
    expect(f.dice.map((d) => d.v)).toEqual([9, 6]);
    expect(f.dice[0].molten).toBe(true);
    expect(smeltDice(f, 0, 1)).toBe(0);
    expect(f.dice[0].v).toBe(12);
    expect(smeltDice(f, 0, 0)).toBe(-1);
  });
  it("adds Burn for each point over 6 on Attack, then Burn ticks down through block", () => {
    const { run, f } = fightWith([6, 3, 2]);
    smeltDice(f, 0, 1); // molten 9
    expect(burnFor(f.dice)).toBe(3);
    f.dice[1].slot = "grd";
    resolveTurn(run, f);
    expect(f.e.burn).toBe(3);
    f.e.block = 20;
    const hp = f.e.hpNow;
    expect(applyBurn(f)).toBe(3);
    expect(applyBurn(f)).toBe(2);
    expect(applyBurn(f)).toBe(1);
    expect(applyBurn(f)).toBe(0);
    expect(f.e.hpNow).toBe(hp - 6);
  });
  it("caps Burn per die at 4, adds none on Guard, and only some cards work on a molten die", () => {
    const { f } = fightWith([6, 6, 1]);
    smeltDice(f, 0, 1); // molten 12
    expect(burnFor(f.dice)).toBe(4);
    f.dice[0].slot = "grd";
    expect(burnFor(f.dice)).toBe(0);
    expect(canTargetDie("flip", 0, f.dice[0])).toBe(false);
    expect(canTargetDie("hone", 0, f.dice[0])).toBe(true);
    expect(cardEffect("nudgeUp", false, 9, () => 1, 12).v).toBe(10);
  });
});

describe("Meteor skin", () => {
  const fightWith = (vals: number[]) => {
    const run = createRun(seeded(7));
    run.skins.push("meteor");
    run.skin = "meteor";
    const f = createFight(run, seeded(7));
    f.dice = vals.map((v, k) => ({ v, slot: "atk" as const, lock: false, src: k }));
    f.e.moves = [["grd", 0]];
    f.e.hp = f.e.hpNow = 500;
    return { run, f };
  };
  it("charges 1 per 6 on Attack (a molten 12 counts 2), not on Guard, up to 4", () => {
    const { run, f } = fightWith([6, 6, 3]);
    f.dice[1].slot = "grd";
    expect(sixesFor(f.dice)).toBe(1);
    expect(resolveTurn(run, f).charged).toBe(1);
    expect(f.charge).toBe(1);
    f.dice = [{ v: 12, molten: true, slot: "atk", lock: false, src: 0 }, { v: 6, slot: "atk", lock: false, src: 1 }, { v: 6, slot: "atk", lock: false, src: 2 }];
    expect(sixesFor(f.dice)).toBe(4);
    resolveTurn(run, f);
    expect(f.charge).toBe(4);
  });
  it("only charges with the Meteor skin on", () => {
    const { run, f } = fightWith([6, 6, 6]);
    run.skin = "bone";
    expect(resolveTurn(run, f).charged).toBe(0);
    expect(f.charge ?? 0).toBe(0);
  });
  it("hits for triple all dice minus block, then dice sit out and charge resets", () => {
    const { run, f } = fightWith([6, 5, 4]);
    expect(meteorReady(run, f)).toBe(false);
    f.charge = 4;
    f.dice[2].slot = "grd";
    expect(meteorRaw(f)).toBe(45);
    f.e.block = 5;
    const r = callMeteor(run, f)!;
    expect(r).toEqual({ raw: 45, dmg: 40, dead: false });
    expect(f.e.hpNow).toBe(460);
    expect(f.e.block).toBe(0);
    expect(f.charge).toBe(0);
    expect(f.dice.every((d) => d.out)).toBe(true);
    expect(callMeteor(run, f)).toBe(null);
  });
  it("leaves no Guard that turn, then your dice come back 1, then 2, then all", () => {
    const { run, f } = fightWith([6, 5, 4]);
    f.charge = 4;
    f.e.moves = [["atk", 10]];
    callMeteor(run, f);
    const hp = run.hp;
    resolveTurn(run, f);
    expect(run.hp).toBe(hp - 10);
    nextTurn(run, f, seeded(3));
    expect(f.dice.length).toBe(1);
    expect(f.back).toBe(1);
    nextTurn(run, f, seeded(3));
    expect(f.dice.length).toBe(2);
    nextTurn(run, f, seeded(3));
    expect(f.dice.length).toBe(3);
    expect(f.back).toBe(undefined);
  });
  it("a new fight starts with no charge and all dice", () => {
    const { run } = fightWith([6]);
    const g = createFight(run, seeded(2));
    startTurn(run, g, seeded(2));
    expect(g.charge ?? 0).toBe(0);
    expect(g.dice.length).toBe(3);
  });
});

describe("Thorn, Storm, Gilded and Anchor", () => {
  const fightWith = (vals: number[], skin: "bone" | "gilded" | "anchor" = "bone") => {
    const run = createRun(seeded(7));
    run.skin = skin;
    const f = createFight(run, seeded(7));
    f.dice = vals.map((v, k) => ({ v, slot: "atk" as const, lock: false, src: k }));
    f.e.moves = [["atk", 4]];
    f.e.hp = f.e.hpNow = 200;
    return { run, f };
  };
  it("Thorn hits back for the number -1 (a 1 still hits 1), +2 on a Guard match, full number when upgraded", () => {
    const { run, f } = fightWith([5, 5, 2]);
    f.dice[0].slot = "grd";
    f.dice[0].thorn = "base";
    expect(thornsFor(f.dice)).toBe(4);
    f.dice[1].slot = "grd";
    expect(thornsFor(f.dice)).toBe(6);
    f.dice[0].thorn = "up";
    expect(thornsFor(f.dice)).toBe(7);
    const one = fightWith([1, 3, 4]);
    one.f.dice[0].slot = "grd";
    one.f.dice[0].thorn = "base";
    expect(thornsFor(one.f.dice)).toBe(1);
    const hp = f.e.hpNow;
    const r = resolveTurn(run, f);
    expect(r.thorns).toBe(7);
    expect(f.e.hpNow).toBe(hp - 2 - 7);
  });
  it("Thorn does nothing when the enemy guards, and can finish the enemy", () => {
    const { run, f } = fightWith([6, 1, 1]);
    f.dice[0].slot = "grd";
    f.dice[0].thorn = "base";
    f.e.moves = [["grd", 3]];
    expect(resolveTurn(run, f).thorns).toBe(0);
    const g = fightWith([6, 1, 1]);
    g.f.dice[0].slot = "grd";
    g.f.dice[0].thorn = "base";
    g.f.dice[1].slot = g.f.dice[2].slot = "grd";
    g.f.e.hpNow = 5;
    const r = resolveTurn(g.run, g.f);
    expect(r.thornKill).toBe(true);
    expect(g.f.e.hpNow).toBe(0);
  });
  it("Storm finds the highest straight through the tapped die and hits for triple the top, through block", () => {
    const { f } = fightWith([4, 5, 3, 6]);
    expect(stormRun(f, 0)).toEqual([0, 1, 3]); // 4-5-6 beats 3-4-5
    expect(stormRun(f, 2)).toEqual([0, 1, 2]); // 3 is only in 3-4-5
    f.e.block = 10;
    const r = castStorm(f, 2, false)!;
    expect(r.dmg).toBe(15);
    expect(f.e.hpNow).toBe(185);
    expect(f.dice.filter((d) => d.out).length).toBe(3);
    expect(f.dice[3].out).toBeFalsy();
  });
  it("Storm needs a straight, and the upgrade adds 4", () => {
    const { f } = fightWith([2, 2, 6]);
    expect(stormRun(f, 0)).toBe(null);
    expect(castStorm(f, 0, false)).toBe(null);
    const g = fightWith([1, 2, 3]);
    expect(castStorm(g.f, 1, true)!.dmg).toBe(13);
  });
  it("Gilded turns 1s and 2s into coins at End turn, up to 4 a fight", () => {
    const { run, f } = fightWith([1, 2, 4], "gilded");
    const c = run.coins;
    expect(resolveTurn(run, f).coins).toBe(2);
    f.dice = [1, 2, 1].map((v, k) => ({ v, slot: "atk" as const, lock: false, src: k }));
    expect(resolveTurn(run, f).coins).toBe(2);
    expect(resolveTurn(run, f).coins).toBe(0);
    expect(run.coins).toBe(c + 4);
  });
  it("Anchor carries half of the Guard above 6 into next turn's block, up to 3", () => {
    const { run, f } = fightWith([6, 5, 2], "anchor");
    f.dice[0].slot = f.dice[1].slot = "grd"; // Guard 11 -> 5 over 6 -> carries 2
    const r = resolveTurn(run, f);
    expect(r.anchored).toBe(2);
    nextTurn(run, f, seeded(1));
    expect(f.block).toBe(2);
    f.dice = [6, 6, 6].map((v, k) => ({ v, slot: "grd" as const, lock: false, src: k })); // Guard 18 -> 12 over -> 6, capped at 3
    expect(resolveTurn(run, f).anchored).toBe(3);
    nextTurn(run, f, seeded(1));
    expect(f.block).toBe(3);
    f.dice.forEach((d) => (d.slot = "atk"));
    resolveTurn(run, f);
    nextTurn(run, f, seeded(1));
    expect(f.block).toBe(0);
  });
});

describe("Event Horizon skin", () => {
  const setup = () => {
    const run = createRun(seeded(3));
    run.skin = "horizon";
    const f = createFight(run, seeded(3));
    f.e.moves = [["atk", 4]];
    f.e.hp = f.e.hpNow = 200;
    return { run, f };
  };
  it("puts one Release card in the fight's draw pile, not in the deck", () => {
    const { run, f } = setup();
    expect(f.draw.filter((c) => c === "release").length).toBe(1);
    expect(run.deck.includes("release" as never)).toBe(false);
    run.skin = "bone";
    expect(createFight(run, seeded(3)).draw.includes("release" as never)).toBe(false);
  });
  it("1s and 2s add 2 Gravity each at End turn, and it builds up", () => {
    const { run, f } = setup();
    f.dice = [1, 2, 5].map((v, k) => ({ v, slot: "atk" as const, lock: false, src: k }));
    expect(resolveTurn(run, f).grav).toBe(4);
    f.dice = [1, 6, 6].map((v, k) => ({ v, slot: "grd" as const, lock: false, src: k }));
    resolveTurn(run, f);
    expect(f.grav).toBe(6);
  });
  it("Release hits for all Gravity through block, then empties it", () => {
    const { f } = setup();
    f.grav = 9;
    f.e.block = 20;
    const hp = f.e.hpNow;
    const r = releaseGravity(f);
    expect(r.dmg).toBe(9);
    expect(f.e.hpNow).toBe(hp - 9);
    expect(f.e.block).toBe(20);
    expect(f.grav).toBe(0);
  });
  it("Release is drawn about 1.5 times less often than a normal card", () => {
    const rng = seeded(11);
    let rel = 0, other = 0;
    for (let t = 0; t < 4000; t++) {
      const f = { draw: ["release", "flip", "hone", "shield", "nudgeUp", "nudgeDown"], hand: [], discard: [] } as unknown as Fight;
      f.draw = f.draw.sort(() => rng() - 0.5);
      drawCards(f, 3, rng);
      if (f.hand.includes("release" as never)) rel++;
      if (f.hand.includes("flip" as never)) other++;
    }
    const ratio = other / rel;
    expect(ratio).toBeGreaterThan(1.3);
    expect(ratio).toBeLessThan(1.8);
  });
});

describe("Forge Levels", () => {
  const boss: Enemy = { name: "B", hp: 100, moves: [["atk", 10], ["grd", 5]], boss: true };
  const plain: Enemy = { name: "P", hp: 30, moves: [["atk", 6], ["grd", 4]] };
  const at = (lv: number) => createRun(seeded(3), lv);

  it("level 1 is the normal game", () => {
    const r = at(1);
    expect(r.level).toBeUndefined();
    expect(r.vendAt).toBeUndefined();
    expect(levelled(r, plain)).toEqual(plain);
  });

  it("level 2 gives enemies 5% more HP", () => {
    expect(levelled(at(2), plain).hp).toBe(32);
    expect(levelled(at(2), plain).moves).toEqual(plain.moves);
  });

  it("level 3 adds 1 coin to forge prices", () => {
    const r1 = at(1), r3 = at(3);
    expect(cardUpPrice(r3)).toBe(cardUpPrice(r1) + 1);
    expect(faceUpPrice(r3)).toBe(faceUpPrice(r1) + 1);
    expect(cardDropPrice(r3)).toBe(cardDropPrice(r1) + 1);
    expect(faceDropPrice(r3)).toBe(faceDropPrice(r1) + 1);
    expect(sparePrice(r3)).toBe(sparePrice(r1) + 1);
    expect(offerPrice({ k: "card", id: "hone", sold: false }, r3)).toBe(offerPrice({ k: "card", id: "hone", sold: false }) + 1);
  });

  it("level 4 offers 2 card picks", () => {
    const r = at(4);
    r.elites = [];
    expect(rewardOffers(r, seeded(1))).toHaveLength(2);
    expect(rewardOffers(at(3), seeded(1)).length).toBe(3);
  });

  it("level 6 hits 1 harder in fights 3 to 5, on attacks only; level 7 has 3 less max HP", () => {
    const r = at(6);
    expect(levelled(r, plain).moves).toEqual(plain.moves); // fight 1
    r.fight = 2;
    expect(levelled(r, plain).moves).toEqual([["atk", 7], ["grd", 4]]);
    r.fight = 5;
    expect(levelled(r, boss).moves).toEqual(boss.moves); // not the boss
    expect(maxHp(at(7))).toBe(CONFIG.hp - 3);
    expect(at(7).hp).toBe(CONFIG.hp - 3);
  });

  it("level 8 makes the boss tougher", () => {
    const r = at(8);
    r.fight = 5;
    const b = levelled(r, boss);
    expect(b.hp).toBe(Math.round(100 * 1.05 * 1.15));
    expect(b.moves).toEqual(boss.moves);
  });

  it("3 wins on the top level open the next", () => {
    const m = emptyLevels();
    const won = (lv: number) => levelWin(m, at(lv));
    expect(won(1)).toBeNull();
    expect(won(1)).toBeNull();
    expect(won(1)).toEqual({ opened: 2 });
    expect(m).toEqual({ top: 2, wins: 0, pick: 2 });
    won(1); // a lower level doesn't count
    expect(m.wins).toBe(0);
    won(2); won(2);
    expect(won(2)).toEqual({ opened: 3 });
    m.top = 8; m.wins = 2;
    expect(won(8)).toBeNull(); // nothing past level 8
  });

  it("a run's win counts once, and practice runs don't count", () => {
    const m = emptyLevels(), r = at(1);
    levelWin(m, r);
    levelWin(m, r);
    expect(m.wins).toBe(1);
    const p = at(1);
    p.practice = true;
    levelWin(m, p);
    expect(m.wins).toBe(1);
  });
});

describe("Run tokens by level", () => {
  it("a win pays 1 at levels 1-2, 2 at 3-5, 3 at 6-7 and 5 at 8", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(winTokens)).toEqual([1, 1, 2, 2, 2, 3, 3, 5]);
  });

  it("a loss pays no tokens, giving up 0, a practice win 1, and only once", () => {
    const r = createRun(seeded(1), 8);
    expect(tokensFor(r, false)).toBe(0);
    expect(claimToken(r, true)).toBe(5);
    expect(r.earned).toBe(5);
    expect(claimToken(r, true)).toBe(0);
    const g = createRun(seeded(1), 8);
    g.gaveUp = true;
    expect(claimToken(g, false)).toBe(0);
    const p = createRun(seeded(1), 6);
    p.practice = true;
    expect(tokensFor(p, true)).toBe(1);
  });
});

describe("Token shards", () => {
  it("a loss pays 1 per fight and 2 per elite cleared, 3 more at the boss, times the level's win tokens", () => {
    const r = createRun(seeded(1), 1);
    r.elites = [2];
    expect(shardsFor(r, false)).toBe(0); // lost fight 1
    r.fight = 3; // cleared fights 1-3, fight 3 was elite
    expect(shardsFor(r, false)).toBe(4);
    r.fight = ENEMIES.length - 1; // lost to the boss
    expect(shardsFor(r, false)).toBe(1 + 1 + 2 + 1 + 1 + 3);
    const h = createRun(seeded(1), 8);
    h.elites = [2, 4];
    h.fight = ENEMIES.length - 1;
    expect(shardsFor(h, false)).toBe((1 + 1 + 2 + 1 + 2 + 3) * 5);
  });

  it("wins, give-ups and practice runs pay no shards, and claimToken records them", () => {
    const r = createRun(seeded(1), 3);
    r.elites = [];
    r.fight = 2;
    expect(shardsFor(r, true)).toBe(0);
    r.gaveUp = true;
    expect(shardsFor(r, false)).toBe(0);
    r.gaveUp = false;
    r.practice = true;
    expect(shardsFor(r, false)).toBe(0);
    r.practice = false;
    expect(claimToken(r, false)).toBe(0);
    expect(r.shards).toBe(4);
  });

  it("20 shards make a token and the rest carry over", () => {
    expect(bankShards(18, 5)).toEqual({ tokens: 1, shards: 3 });
    expect(bankShards(0, 47)).toEqual({ tokens: 2, shards: 7 });
    expect(bankShards(4, 0)).toEqual({ tokens: 0, shards: 4 });
  });
});

describe("Vending Machine", () => {
  it("shows up in about half of level 2 runs, never on level 1, never before the boss", () => {
    let n = 0;
    for (let i = 0; i < 2000; i++) {
      const r = createRun(seeded(i + 1), 2);
      if (r.vendAt !== undefined) n++;
      expect(r.vendAt === undefined || VENDING.after.includes(r.vendAt)).toBe(true);
      expect(createRun(seeded(i + 1), 1).vendAt).toBeUndefined();
    }
    expect(n / 2000).toBeGreaterThan(0.42);
    expect(n / 2000).toBeLessThan(0.58);
    const r = createRun(seeded(1), 2);
    r.vendAt = 5; r.fight = 5;
    expect(vendNow(r)).toBe(false);
  });

  it("holds 2 upgraded cards and trades 6 HP for one", () => {
    const r = createRun(seeded(1), 2);
    const stock = stockVend(r, seeded(2));
    expect(stock).toHaveLength(2);
    expect(stock.every((id) => id.endsWith("+"))).toBe(true);
    const hp = r.hp, size = r.deck.length;
    expect(buyVend(r, 1).ok).toBe(true);
    expect(r.hp).toBe(hp - VENDING.hp);
    expect(r.deck).toHaveLength(size + 1);
    expect(r.deck.at(-1)).toBe(stock[1]);
    expect(r.vend).toEqual([]);
  });

  it("won't take HP you need to stay alive", () => {
    const r = createRun(seeded(1), 2);
    stockVend(r, seeded(2));
    r.hp = VENDING.hp;
    expect(buyVend(r, 0).ok).toBe(false);
    expect(r.hp).toBe(VENDING.hp);
  });
});
