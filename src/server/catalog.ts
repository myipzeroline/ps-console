import { DEFAULT_ADJUST_LIMITS } from "@/core/rules/adjust";

/** Defaults of the settings staff edit on /settings (stored in `settings`, merged over these). */

export interface WalletSettings {
  depositMin: number;
  depositMax: number;
  withdrawMin: number;
  withdrawMax: number;
  withdrawPerDay: number;
  /** Credit deposits as soon as the member confirms. Only for demos: real money needs a human or a bank feed. */
  depositAutoApprove: boolean;
  /** Members must attach the transfer slip before confirming a deposit. */
  slipRequired: boolean;
  depositWindowMin: number;
  /** Before bank_accounts (migration 3) receiving accounts lived here; kept only so old settings still parse. */
  receivingAccounts: { bank: string; account: string; name: string }[];
  /** Size limits of one staff balance adjustment, in satang (see core/rules/adjust). */
  adjustMin: number;
  adjustMax: number;
}

/** Production-safe defaults: nothing is credited without review, and no receiving account until one is set. */
export const DEFAULT_WALLET: WalletSettings = {
  depositMin: 100_00,
  depositMax: 100_000_00,
  withdrawMin: 100_00,
  withdrawMax: 50_000_00,
  withdrawPerDay: 5,
  depositAutoApprove: false,
  slipRequired: true,
  depositWindowMin: 15,
  receivingAccounts: [],
  ...DEFAULT_ADJUST_LIMITS,
};

/** Percent values in basis points: 500 = 5.00%. */
export interface RewardSettings {
  cashbackBp: number;
  aff1Bp: number;
  aff2Bp: number;
}

export const DEFAULT_REWARDS: RewardSettings = { cashbackBp: 500, aff1Bp: 80, aff2Bp: 20 };

export interface SiteSettings {
  /** Shows demo accounts and OTP codes on screen. Never on for real money. */
  demoMode: boolean;
  /** Registration and password reset need an SMS code (needs an SMS provider in the environment). */
  otpRequired: boolean;
  registrationOpen: boolean;
  lineId: string;
  phone: string;
  announcement: string;
  /** The announcement in other languages; empty falls back to the Thai text. */
  announcementI18n: Partial<Record<"en" | "lo" | "my" | "km", string>>;
  /** Every staff member must turn on 2-step sign-in before using the back office. */
  staffTotpRequired: boolean;
  /** Where members download the pussy888 app (shown on the member site next to their game sign-in). */
  gameAndroidUrl: string;
  gameIosUrl: string;
}

export const DEFAULT_SITE: SiteSettings = {
  demoMode: false,
  otpRequired: false,
  registrationOpen: true,
  lineId: "@pussykh",
  phone: "02-000-0000",
  announcement: "ยอดฝากที่อนุมัติแล้วเข้าบัญชีเกม pussy888 ของคุณอัตโนมัติ เล่นได้ทันทีในแอป",
  announcementI18n: {
    en: "Approved deposits go straight into your pussy888 game account. Play right away in the app.",
    lo: "ຍອດຝາກທີ່ອະນຸມັດແລ້ວເຂົ້າບັນຊີເກມ pussy888 ຂອງທ່ານອັດຕະໂນມັດ ຫຼິ້ນໄດ້ທັນທີໃນແອັບ",
    my: "အတည်ပြုပြီးသော ငွေသွင်းမှုများသည် သင့် pussy888 ဂိမ်းအကောင့်ထဲသို့ အလိုအလျောက် ဝင်ပါသည်။ အက်ပ်တွင် ချက်ချင်း ကစားနိုင်ပါသည်။",
    km: "ប្រាក់បញ្ញើដែលបានអនុម័តចូលគណនីហ្គេម pussy888 របស់អ្នកដោយស្វ័យប្រវត្តិ។ លេងបានភ្លាមៗក្នុងកម្មវិធី។",
  },
  staffTotpRequired: false,
  // Android: pussy888's download page. iPhone: the web version, played in Safari.
  gameAndroidUrl: "https://download.pussy888.com/",
  gameIosUrl: "https://pussy888.mobi/",
};
