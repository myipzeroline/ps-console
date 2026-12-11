import type { site as th } from "../th/site";

export const site: typeof th = {
  nav: {
    items: {
      home: "Home",
    },
  },
  notFound: {
    title: "We couldn't find that page",
    body: "The link may be mistyped, or the page has moved.",
    home: "Back to home",
  },
  home: {
    balance: "Balance",
    depositBonus: "Deposit for a bonus",
  },
};
