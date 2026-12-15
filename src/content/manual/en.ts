import type { Manual } from "./types";

/** The back-office user guide in English (translated from th.ts; same sections, ids and pages). */
export const manual: Manual = {
  title: "Back-office user guide",
  description:
    "How to use each menu, the jobs to do every day, and common questions. Pages you can't open yet are marked; if you need one, ask the owner for the permission.",
  search: "Search the guide, e.g. deposit, withdraw, block",
  noResults: "Nothing matches that search. Try another word.",
  contents: "Contents",
  open: "Open this page",
  noAccess: "You can't open this page yet",
  mineOnly: "Only pages I can open",
  steps: "Steps",
  careful: "Watch out",

  start: {
    id: "start",
    title: "Getting started",
    items: [
      {
        title: "Signing in for the first time",
        text: "Sign in with the username and temporary password the owner gave you. You are taken to Account security to set your own password first (at least 10 characters, with both letters and numbers). If the site requires 2-step sign-in for all staff, the other menus stay closed until you have set it up.",
      },
      {
        title: "2-step sign-in",
        text: "Install a code app such as Google Authenticator on your phone, scan the QR code on Account security, and enter the 6-digit code from the app. From then on, every sign-in also asks for a code from the app. Never let anyone else use your phone or your codes.",
      },
      {
        title: "The main screen",
        text: "The left menu is grouped: tap a group's name to open its pages. A yellow number is how many jobs are waiting. The top bar has View site (the member site), the pussy888 agent credit badge (red when it is running low), the language switcher, and your account menu (Profile, Account security, Log out).",
      },
      {
        title: "Staff permissions",
        text: "Everyone sees only the menus their role allows. If you open a page you can't use, the page says which permission it needs: ask the owner or the person who manages staff.",
      },
      {
        title: "Everything is recorded",
        text: "Everything that touches money or settings (approving, rejecting, adjusting balances, editing members, changing settings) is recorded in the Activity log with the staff member's name, the time and the device used. Only ever work on your own account, and log out on shared computers.",
      },
    ],
  },

  daily: {
    id: "daily",
    title: "Every day",
    intro: "A checklist for your shift: go round it in this order all day.",
    steps: [
      "Open the Overview (the home page): look at “Jobs to do now” and the pussy888 agent credit. If the credit is red, ask the person in charge to top up the agent credit before you approve deposits.",
      "Deposits & withdrawals › Deposits, the “To check” tab: check and approve the deposits waiting, and match money in from LINE the system couldn't match by itself to the right deposit, or close it with a reason. The number on the menu is how many are waiting.",
      "Deposits & withdrawals › Withdrawals, the “To pay” tab: pay or refuse every withdrawal waiting.",
      "Games › pussy888: look at the credit transfers that need checking (the number on the Games menu). If one has been stuck for a while, press Check with pussy888 now.",
      "Customer chats: read what customers have sent, then reply in the LINE app.",
      "Before handing over your shift: compare the balances under Bank accounts with the banking apps. If they don't match, tell your supervisor.",
    ],
  },

  groups: [
    {
      id: "dashboard",
      title: "Dashboard",
      pages: [
        {
          id: "dash-overview",
          href: "/",
          title: "Overview (where you land after signing in)",
          what: "Everything important on one page: the jobs to do now (deposits to check, withdrawals to pay, bank notices to review, stuck game credit transfers, tournament prizes to pay), the pussy888 agent credit, deposits, withdrawals and profit, the money in the site's bank accounts, summaries of the payment gateways, point activities and the tournament, and the latest deposits, withdrawals and staff top-ups. Everyone sees only the parts their permissions allow; if you can't see the dashboard, signing in opens the first menu page you can use instead.",
          steps: [
            "Start your shift at “Jobs to do now”: a yellow box has work waiting. Press it to go and do it on that page.",
            "Choose a period at the top to see another day's figures. The figures update by themselves every minute.",
            "Use the link at the end of each part to open its dashboard in full.",
          ],
        },
        {
          id: "dash-bank",
          href: "/dashboard/bank",
          title: "Bank accounts",
          what: "Money in and out on every channel over the period you choose: deposits, withdrawals, the net, the share of credit that went in automatically, jobs waiting, the deposit and withdrawal chart, deposit channels, LINE matching, game results, the cost of rewards, and the members who play the most.",
          steps: [
            "Choose a period at the top (Today, Yesterday, 7 days, 30 days, This month, Last month), or pick your own dates and press “Show this range”.",
            "Point at a chart to read each value, or press “View as table”.",
            "The figures update by themselves every minute while the page is open (the “Updates automatically” badge): no need to refresh.",
          ],
        },
        {
          id: "dash-gateway",
          href: "/dashboard/gateway",
          title: "Payment gateway",
          what: "QR deposits and the withdrawals paid through a payment gateway: how many requests, how many were paid, fees, a chart, and a breakdown by provider.",
        },
        {
          id: "dash-activities",
          href: "/dashboard/activities",
          title: "Point activities",
          what: "What members did with the lucky wheel, daily check-in, daily missions, the point shop and VIP levels: points given and spent, prize credit paid out, daily charts, and the latest wins.",
        },
        {
          id: "dash-tournament",
          href: "/dashboard/tournament",
          title: "Tournament",
          what: "This week's wager standings as they happen, settling finished weeks, and paying the prizes.",
          steps: [
            "When the week is over (from Monday 06:00), check last week's standings and press “Settle”. The places and their prizes are recorded, waiting to be paid.",
            "Check each place, then press “Pay prize” (the credit goes into the member's wallet with its turnover, then into the game by itself) or “Don't pay” with a reason if you find play against the rules.",
          ],
          careful: [
            "Nothing is paid by itself: someone has to press pay.",
            "Paying a prize needs the permission to adjust member balances, and a prize can't be paid twice.",
          ],
        },
      ],
    },
    {
      id: "money",
      title: "Deposits & withdrawals",
      pages: [
        {
          id: "deposits",
          href: "/deposits",
          title: "Deposits",
          what: "Members' deposits on every channel in one table. Each row shows it all: the number, the status and how long it took, the channel and references, the payer, the account the money went into, the amount asked and what really came in, and the times. Money in from LINE that no deposit took is on this page too. QR deposits and deposits matched from LINE are credited by themselves without a check.",
          steps: [
            "The “To check” tab has the deposits waiting to be checked and the money in from LINE not tied to a deposit yet, whenever they came. The page opens on it while anything waits.",
            "A deposit to check: press “View slip”, then open the banking app and check the money really arrived in the account shown and matches to the satang. If it does, press “Approve”; if you can't find the money or the amount is different, press “Reject” with a reason (the member sees it).",
            "Money in without a deposit: check the amount, the payer and the account it came into. If it is a member's deposit, press “Match to a deposit” and choose it (the one the system thinks it is carries “Most likely”). If it isn't a deposit, or it was sent back, press “Close” with a reason.",
            "Search by deposit number (DP…), member name or phone, payer name or amount. A deposit number is found in any period; anything else within the period chosen.",
            "Choose the period, the tab and how many rows “Per page” at the top. Press a number or the eye button to see the full record.",
          ],
          careful: [
            "Never approve a deposit from a slip alone: always see the money arrive in the banking app first.",
            "If the agent credit is too low, the credit can't go into the game: top up the agent credit first.",
            "A member with a red “Blocked” badge matches the blocklist: make sure before you do anything.",
            "A deposit that was already approved is only matched to money in later: it is never credited twice.",
          ],
        },
        {
          id: "withdrawals",
          href: "/withdrawals",
          title: "Withdrawals",
          what: "Every member's withdrawal: the number, the status, the account to pay, how it was paid (a payment gateway or by hand), the amount asked and what was paid, and the times. Pay or refuse right from the row.",
          steps: [
            "The “To pay” tab has every withdrawal waiting; the page opens on it while anything waits. Check the name and number of the account to pay, the amount, and the member's history.",
            "Choose how to pay: the “Send via …” button (followed by the payment gateway's name) sends real money to the member's account at once and can't be undone; or “Pay by hand”: transfer in the banking app, then enter the account you paid from, the reference number from the slip, attach the slip picture, and press “Record as paid”.",
            "If the withdrawal can't be paid (for example the account doesn't match, or you suspect fraud), press “Reject” with a reason. The money goes back into the member's wallet by itself.",
            "Search by withdrawal number (WD…), member name or phone, account number, reference or amount.",
          ],
          careful: [
            "A withdrawal paid by hand always needs the slip and the reference number. Once recorded it can't be changed.",
            "If sending through a payment gateway fails, check with the provider that the money hasn't left before you send again or pay by hand, so the member isn't paid twice.",
            "Full account numbers show only to staff who pay withdrawals.",
          ],
        },
        {
          id: "transactions",
          href: "/transactions",
          title: "Transactions",
          what: "Money in and out of every member's wallets, newest first. Filter by date, kind of entry or wallet, or search by entry number, phone or name. Press a reference to see that entry in full.",
        },
      ],
    },
    {
      id: "members",
      title: "Members",
      pages: [
        {
          id: "members-list",
          href: "/members",
          title: "All members",
          what: "Find members and see their details: the site wallet and game balances, turnover still required, points, money history, points history, game play, and the pussy888 game account.",
          steps: [
            "Search by phone, name or username, then press the name to open the member.",
            "“Adjust”: choose credit or points, add or deduct, then enter the amount and a reason (at least 3 characters).",
            "“Edit details”: change the name, phone or bank account. A reason is always required.",
            "“Set password”: set a new site password for a member who forgot theirs.",
            "The pussy888 game account part: see the username, see or set a new game password, or create the game account if there isn't one.",
            "“Manage account”: suspend or reactivate, block, or close the account.",
          ],
          careful: [
            "Make sure it really is the member before you change their phone or bank account.",
            "Use “Close member account” instead of deleting: there must be no balance, no credit in the game and nothing pending. The game account is locked for you, and that phone and bank account can't sign up again.",
            "If you adjusted by mistake, adjust back with the opposite entry and a reason. Never fix it any other way.",
          ],
        },
        {
          id: "blocklist",
          href: "/blocklist",
          title: "Blocked members",
          what: "Block a bank account, a phone number or a full name. Blocked details can't sign up, sign in or withdraw, and matching members are signed out at once. Names are compared without titles (Mr, Ms…), against both the member's name and their bank account name.",
          careful: ["Unblocking needs a reason, and can also affect other members with the same details."],
        },
        {
          id: "referrals",
          href: "/referrals",
          title: "Referrals",
          what: "Members who brought others to sign up, ordered by the commission they earned. Press a name to see their line (levels 1 and 2).",
        },
      ],
    },
    {
      id: "chats",
      title: "Customer chats",
      pages: [
        {
          id: "chats-page",
          href: "/chats",
          title: "Customer chats",
          what: "Messages customers sent on LINE (only the contacts chosen for saving on Connect LINE). Search by name and press a chat to read it. Reply to customers in the LINE app as usual.",
        },
      ],
    },
    {
      id: "reports",
      title: "Reports",
      pages: [
        {
          id: "all-transactions",
          href: "/reports/all",
          title: "All transactions",
          what: "Every money movement in the system in one place: members' wallets, pussy888 credit transfers in and out of the game, the site's bank accounts, and points, newest first, with the balance after each, its reference and the staff member who did it. Use it to check what happened.",
          steps: [
            "Choose the period, then a tab for the kind (All, Member wallets, Game credit, Site bank accounts, Points).",
            "Search by member name or phone, reference, note or amount (an amount is found coming in or going out).",
            "Press a reference to see that entry in full, and press “Download CSV” to open it in Excel (needs the permission to export reports).",
          ],
          careful: ["The downloaded file holds member details: never pass it outside the team. Every download is recorded."],
        },
        {
          id: "reports-all",
          href: "/reports/daily",
          title: "All reports",
          what: "Each report has its own page under the Reports menu: Daily profit and loss, Top players, pussy888 credit transfers, New members and first deposits, Deposits and withdrawals, Promotions and vouchers, Point activities, Weekly tournament, Cashback and referrals, Weekly cashback, Staff balance adjustments, and Staff activity.",
          steps: [
            "Open a report from the menu, then choose the period.",
            "Each table has a totals row at the bottom.",
            "Press “Download CSV” to open it in Excel (needs the permission to export reports).",
          ],
          careful: [
            "The Staff activity report also needs the permission to view the Activity log.",
            "Report files hold member details: never pass them outside the team.",
          ],
        },
      ],
    },
    {
      id: "games",
      title: "Games",
      pages: [
        {
          id: "games-pussy888",
          href: "/games",
          title: "pussy888",
          what: "The pussy888 connection, the agent credit, members' game accounts, credit transfers in and out of the game, and daily wagers. The system puts credit into the game by itself when a deposit is approved, and takes it out when a member withdraws.",
          steps: [
            "Look at “Transfers to check”: transfers with no answer from pussy888 yet. The system checks them by itself every minute.",
            "If one has been stuck for a long time, press “Check with pussy888 now”.",
          ],
          careful: [
            "When a transfer fails, the credit stays in the member's site wallet and the system tries again by itself: don't adjust their balance.",
            "If the agent credit is too low, transfers into the game fail: ask the person in charge to top up the agent credit.",
          ],
        },
        {
          id: "lobby",
          href: "/lobby",
          title: "Lobby games",
          what: "The game covers in the “Play pussy888” section of the member site's home page. The site shows the first five covers (popular games first, in this page's order); the games shown carry an “On the home page” badge. You can add, edit, reorder or hide games.",
        },
      ],
    },
    {
      id: "marketing",
      title: "Promotions & activities (settings)",
      pages: [
        {
          id: "promotions",
          href: "/promotions",
          title: "Promotions & vouchers",
          what: "Create deposit bonus promotions and credit vouchers.",
          steps: [
            "Promotions: set the name, bonus %, maximum bonus, minimum deposit, turnover, and whether it can be claimed only once per account. Members pick a promotion when they create a deposit. Put a number of days in the field for members who haven't deposited, to make a welcome-back offer: the member site's home page invites the members who qualify by itself.",
            "Vouchers: set the code, the value, how many times it can be used, and when it expires.",
          ],
          careful: [
            "A promotion's turnover is (deposit + bonus) × the multiple. For example, deposit 1,000 with a 500 bonus and 3× turnover: the member must wager 4,500 before withdrawing.",
          ],
        },
        {
          id: "activities",
          href: "/activities",
          title: "Point activities",
          what: "Settings for the lucky wheel, daily check-in, the point shop, daily missions and VIP levels. Each activity has its own on/off switch and save button. The figures are on Dashboard › Point activities.",
          careful: [
            "Every save asks you to confirm, and is recorded in the Activity log.",
            "Credit won from activities must meet its turnover before it can be withdrawn.",
          ],
        },
        {
          id: "tournament-settings",
          href: "/tournament",
          title: "Tournament",
          what: "Set the prize for each place, the minimum weekly wagers to place, and the turnover on prizes. Settling and paying prizes is done on Dashboard › Tournament.",
        },
        { id: "banners", href: "/banners", title: "Home banners", what: "The slides at the top of the member site's home page, in the order of this list." },
        {
          id: "ticker",
          href: "/ticker",
          title: "Ticker",
          what: "The strip that scrolls under the home-page banners. It shows real activity by itself with phone numbers masked, and you can add the team's own announcements.",
        },
        {
          id: "push",
          href: "/push",
          title: "Phone notifications",
          what: "Messages that pop up on the phones of members who turned notifications on. The system sends them when money comes in, a withdrawal is paid, or a request is turned down, and the team can send news to everyone or only to members who haven't deposited in a while.",
          steps: [
            "Write the Thai heading and message (other languages are optional), choose the page a tap opens, and who it goes to.",
            "Check the phone preview and how many members it reaches, then press “Send notification”. Progress shows in the list below.",
          ],
          careful: ["Send only what's useful to members: those who get too many turn notifications off."],
        },
      ],
    },
    {
      id: "banking",
      title: "Banks & payments",
      pages: [
        {
          id: "banks",
          href: "/banks",
          title: "Bank accounts",
          what: "The site's accounts for receiving deposits and paying withdrawals. The first active deposit account is the one members see when they deposit. Balances move by themselves when a deposit is approved and when a withdrawal is recorded as paid.",
          steps: [
            "Compare the balances with the banking apps regularly.",
            "If a balance needs correcting (a bank fee, or moving money to the withdrawal account), press “Adjust” and always give a reason.",
            "To match deposits automatically from LINE: edit an SCB or KBank deposit account and choose the bank's LINE account saved on Connect LINE.",
          ],
        },
        {
          id: "bank-list",
          href: "/bank-list",
          title: "Bank list",
          what: "The banks members can choose when they add their account, and their order on the site. Members who already added an account keep using it even if that bank is turned off.",
        },
        {
          id: "payments",
          href: "/payments",
          title: "Payment gateways",
          what: "Lets members deposit by QR with the credit going in by itself, and pays withdrawals through the provider. You can add several providers; members see the first active one.",
          steps: [
            "Press “Add payment gateway” and enter the keys from the provider (once saved they are never shown again).",
            "Start in test mode with the phone numbers of the members allowed to test, and make a real test deposit from one of them.",
            "Put the callback links into the provider's back office, then press “Test connection”.",
            "When the tests pass, switch to live mode.",
          ],
          careful: ["Live mode takes real money, and every member sees it once it is active."],
        },
      ],
    },
    {
      id: "system",
      title: "Settings",
      pages: [
        {
          id: "settings",
          href: "/settings",
          title: "Site settings",
          what: "Contact channels, whether sign-ups are open, minimum and maximum deposits and withdrawals, the pussy888 app links, the cashback rate, and referral commission.",
        },
        {
          id: "popup",
          href: "/popup",
          title: "Announcement popup",
          what: "A popup members see when they sign in, and each time they open the site while signed in. It holds up to 5 announcements, each a picture, words or both, with a button to the page you choose.",
          steps: [
            "Press “Add announcement” and add a picture (portrait 4:5 works best) or a title and message. Add a link if you want a button, such as /promotions.",
            "Check the preview on the right, then turn on “Show the popup to members”. Turn it off to stop showing everything without deleting announcements.",
          ],
          careful: ["Members can tick “Don't show again today”. When you edit or add an announcement, they see it again even if they ticked it."],
        },
        {
          id: "branding",
          href: "/branding",
          title: "Name, logo and meta",
          what: "The site name, meta text, the text at the foot of the home page that helps with SEO, logo, icon, and the picture shown when a link is shared. Fields left empty keep the system's defaults.",
        },
        {
          id: "theme",
          href: "/theme",
          title: "Colour theme",
          what: "Choose the member site's colours. The site changes within about a minute; the back office always keeps its own colours.",
        },
        {
          id: "telegram",
          href: "/telegram",
          title: "Telegram alerts",
          what: "Sends deposits matched from LINE, and money to check, to the team's Telegram groups.",
        },
        {
          id: "line",
          href: "/line",
          title: "Connect LINE (owner)",
          what: "Connects the team's LINE account and chooses which contacts' chats are saved: the banks' LINE accounts (used to match money coming in) and customers (shown in Customer chats).",
        },
      ],
    },
    {
      id: "team",
      title: "Staff",
      pages: [
        {
          id: "staff",
          href: "/staff",
          title: "Staff & permissions",
          what: "Add staff, set roles and permissions, suspend accounts, and see who has 2-step sign-in and when they last signed in.",
          steps: [
            "Press “Add staff” and set a username and temporary password. The new staff member must change it on first sign-in.",
            "Give each role only the permissions its work needs.",
          ],
          careful: ["When someone leaves, suspend their account at once."],
        },
        {
          id: "audit",
          href: "/audit",
          title: "Activity log",
          what: "Every staff action that touches money or settings, newest first. Use it to check who did what, and when.",
        },
      ],
    },
    {
      id: "account",
      title: "Your account",
      pages: [
        { id: "profile", href: "/profile", title: "Profile", what: "Your account details, and the picture shown at the top right." },
        {
          id: "security",
          href: "/security",
          title: "Account security",
          what: "Change your password (at least 10 characters, with both letters and numbers) and turn on 2-step sign-in.",
        },
      ],
    },
  ],

  faq: {
    id: "faq",
    title: "Common questions",
    items: [
      {
        q: "A member says they transferred, but the credit hasn't arrived",
        a: "Open Deposits and search by name, phone or deposit number (DP…): the row shows its status and what really came in. If it isn't there, look in the “Money in without a deposit” tab for money of that amount. Ask the member for the slip and compare it with the banking app: the amount must match to the satang, and it must come from the account the member added.",
      },
      {
        q: "A member withdrew but hasn't received the money",
        a: "Open Withdrawals and search by name, phone or withdrawal number (WD…): the row shows its status and how it was paid. If it went through a payment gateway, check the provider's reference; if it was paid by hand, look at the attached slip. If the money really didn't go out, tell your supervisor.",
      },
      {
        q: "A member can't withdraw: they are told to wager more first",
        a: "Open the member and look at “Turnover still required”. Turnover comes from bonuses or prizes they took (a promotion counts deposit + bonus). Wagers update from the game reports every 10 minutes.",
      },
      {
        q: "The agent credit is running low (red badge at the top)",
        a: "Ask the person in charge to top up the pussy888 agent credit before you approve deposits. If you approve while it is too low, the credit waits in the site wallet and the system tries to put it into the game again.",
      },
      {
        q: "A credit transfer into the game failed, or its result is unknown",
        a: "Look at Games › pussy888 under transfers to check. The system checks them every minute, and you can press “Check with pussy888 now”. Credit that didn't go through is still in the site wallet: don't adjust the balance.",
      },
      {
        q: "A member forgot their password",
        a: "Open the member and press “Set password” to set a new site password. The game app password can be set again in the pussy888 game account part.",
      },
      {
        q: "I adjusted a balance by mistake",
        a: "Adjust back with the opposite entry and a reason saying which entry it corrects. Every adjustment is recorded.",
      },
      { q: "I can't see some menus", a: "Your role doesn't have the permission yet. Ask the owner or the person who manages staff." },
    ],
  },
};
