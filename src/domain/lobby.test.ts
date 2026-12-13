import { describe, expect, test } from "vitest";
import { homeHand } from "./lobby";

const game = (id: number, category: string, sort: number, extra: Partial<{ active: boolean; image: string }> = {}) => ({
  id,
  category,
  sort,
  active: true,
  image: `/games/g${id}.webp`,
  ...extra,
});

describe("the covers the member site's home page deals as a hand of cards", () => {
  test("five games: popular ones first in their order, then new, then jackpot", () => {
    const games = [game(1, "new", 0), game(2, "hot", 1), game(3, "jackpot", 0), game(4, "hot", 0), game(5, "new", 1), game(6, "hot", 2)];
    expect(homeHand(games).map((g) => g.id)).toEqual([4, 2, 6, 1, 5]);
  });

  test("hidden games and games without a usable picture are not dealt", () => {
    const games = [game(1, "hot", 0, { active: false }), game(2, "hot", 1, { image: "not a picture" }), game(3, "hot", 2), game(4, "new", 0), game(5, "new", 1), game(6, "jackpot", 0), game(7, "jackpot", 1)];
    expect(homeHand(games).map((g) => g.id)).toEqual([3, 4, 5, 6, 7]);
  });

  test("three or four games deal three; fewer deal none", () => {
    expect(homeHand([game(1, "hot", 0), game(2, "hot", 1), game(3, "new", 0), game(4, "new", 1)]).map((g) => g.id)).toEqual([1, 2, 3]);
    expect(homeHand([game(1, "hot", 0), game(2, "hot", 1)])).toEqual([]);
  });
});
