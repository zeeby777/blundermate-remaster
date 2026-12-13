import { describe, expect, it } from "vitest";
import { containsProfanity, sanitizeNickname } from "../../shared/profanity.mjs";

describe("profanity & slur nickname filter", () => {
  it("blocks profanity, racial slurs, and hate terms", () => {
    const blocked = [
      "fuck",
      "FuckYou",
      "nigger",
      "nigga",
      "kike",
      "chink",
      "wetback",
      "spick",
      "faggot",
      "retard",
      "bitch99",
      "shithead",
      "asshole",
      "Hitler",
      "NaziBoy",
      "KKK",
    ];
    for (const name of blocked) {
      expect(containsProfanity(name), `expected blocked: ${name}`).toBe(true);
      expect(sanitizeNickname(name, "Anonymous")).toBe("Anonymous");
    }
  });

  it("blocks leetspeak, separators, repeated characters, and homoglyph evasions", () => {
    const evasions = [
      "n1gg3r",
      "n.i.g.g.a",
      "n_1_g_g_4",
      "f.u.c.k",
      "fuuuuck",
      "f u c k",
      "a$$hole",
      "b!tch",
      "sh1t",
      "n\u0456gg\u0430", // Cyrillic і and а
      "k1k3",
      "f4gg0t",
      "ass99",
      "my_fag99",
    ];
    for (const name of evasions) {
      expect(containsProfanity(name), `expected evasion blocked: ${name}`).toBe(
        true
      );
    }
  });

  it("allows clean chess and normal international nicknames (Scunthorpe safe)", () => {
    const allowed = [
      "Anonymous#7817",
      "Karol",
      "MagnusCarlsen",
      "KnightRider",
      "NightWatch",
      "Stopwatch",
      "EnPassant",
      "ClassicGM",
      "Montenegro",
      "Pakistan",
      "Nigeria",
      "Fukushima",
      "AnalysisKing",
      "SpicyPawn",
      "Peacock",
      "Raccoon",
      "GrapeVine",
      "Grasshopper",
      "Essex",
      "Scunthorpe",
    ];
    for (const name of allowed) {
      expect(containsProfanity(name), `expected allowed: ${name}`).toBe(false);
      expect(sanitizeNickname(name, "Anonymous")).toBe(name.slice(0, 18));
    }
  });
});
