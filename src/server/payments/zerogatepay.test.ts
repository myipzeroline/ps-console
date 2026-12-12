import { afterEach, describe, expect, test, vi } from "vitest";
import { canonicalJson, payinStateOf, payoutStateOf, zerogatepay, zgpSign, zgpVerify } from "./zerogatepay";
import { parseTesters } from "./providers";

describe("signing", () => {
  test("signs the documented example", () => {
    const body = {
      account_holder_name: "วิภาวดี ศรีสุข",
      account_identifier: "4027719385",
      account_platform: "SCB",
      currency_code: "THB",
      merchant_ref_id: "WD-20261105-0107",
      request_amount: 1200,
      sender_type: "BANK_TRANSFER",
    };
    expect(zgpSign("test_secret_for_docs", "POST", "/v3/payouts", 1762329600, body)).toBe("0a2772d4d9f7d5d35c7ac226d1fdc38ea0b87e2e080c6769a1fb0b6bf4f701ec");
  });

  test("canonical JSON sorts keys at every depth, drops whitespace and keeps UTF-8", () => {
    expect(canonicalJson({ b: [3, { d: 1, c: "ก" }], a: 1000.0, e: null, f: true })).toBe('{"a":1000,"b":[3,{"c":"ก","d":1}],"e":null,"f":true}');
    expect(canonicalJson({ q: 'a"b\\c\n' })).toBe('{"q":"a\\"b\\\\c\\n"}');
  });

  test("a request without a body signs an empty string", () => {
    expect(zgpSign("k", "GET", "/v1/me/balances", 1, undefined)).toBe(zgpSign("k", "get", "/v1/me/balances", "1", null));
  });
});

describe("callback verification", () => {
  const secret = "unit_test_secret";
  const path = "/api/payments/zerogatepay/payin/tokenAAAAAAAAAAAAAAAAAAAA";
  const body = { id: "019db53f-b389-7149-8806-4e64f3be45a8", status: "success", request_amount: 1000, merchant_ref_id: "PMX-1" };
  const now = 1_765_500_000_000;
  const ts = String(Math.floor(now / 1000));
  const sig = zgpSign(secret, "POST", path, ts, body);

  test("accepts a fresh callback signed for this path", () => {
    expect(zgpVerify(secret, path, { timestamp: ts, signature: sig }, body, now)).toBe(true);
    // the body is compared as parsed JSON, so key order does not matter
    expect(zgpVerify(secret, path, { timestamp: ts, signature: sig }, { merchant_ref_id: "PMX-1", request_amount: 1000, status: "success", id: body.id }, now)).toBe(true);
  });

  test("refuses a changed body, another path, a stale or missing timestamp and a damaged signature", () => {
    expect(zgpVerify(secret, path, { timestamp: ts, signature: sig }, { ...body, request_amount: 1001 }, now)).toBe(false);
    expect(zgpVerify(secret, path.replace("tokenA", "tokenB"), { timestamp: ts, signature: sig }, body, now)).toBe(false);
    const old = String(Math.floor(now / 1000) - 301);
    expect(zgpVerify(secret, path, { timestamp: old, signature: zgpSign(secret, "POST", path, old, body) }, body, now)).toBe(false);
    expect(zgpVerify(secret, path, { timestamp: null, signature: sig }, body, now)).toBe(false);
    expect(zgpVerify(secret, path, { timestamp: ts, signature: sig.slice(0, 63) }, body, now)).toBe(false);
    expect(zgpVerify(secret, path, { timestamp: ts, signature: null }, body, now)).toBe(false);
    expect(zgpVerify("other_secret", path, { timestamp: ts, signature: sig }, body, now)).toBe(false);
  });

  test("reads the transaction, status and sandbox marks of a callback", () => {
    const headers = new Headers({ "X-Transaction-Type": "payin", "X-Environment": "sandbox" });
    expect(zerogatepay.readCallback(body, headers)).toEqual({ txnId: body.id, status: "success", ref: "PMX-1", kind: "payin", sandbox: true });
    expect(zerogatepay.readCallback({ ...body, environment: "sandbox" }, new Headers())).toMatchObject({ kind: null, sandbox: true });
    expect(zerogatepay.readCallback({ status: "success" }, headers)).toBeNull();
    expect(zerogatepay.readCallback("nope", headers)).toBeNull();
  });
});

describe("rules", () => {
  test("maps gateway statuses onto deposit states", () => {
    expect(payinStateOf("pending")).toBe("open");
    expect(payinStateOf("processing")).toBe("open");
    expect(payinStateOf("success")).toBe("paid");
    expect(payinStateOf("failed")).toBe("failed");
    expect(payinStateOf("expired")).toBe("expired");
    expect(payinStateOf("cancelled")).toBe("cancelled");
    expect(payinStateOf("rejected")).toBe("reversed");
    expect(payinStateOf("refunded")).toBe("reversed");
    expect(payinStateOf("something-new")).toBe("open");
  });

  test("knows the bank codes and the amounts ZeroGatePay takes", () => {
    expect(zerogatepay.platformOf("kkp")).toBe("KK");
    expect(zerogatepay.platformOf("scb")).toBe("SCB");
    expect(zerogatepay.platformOf("kbank")).toBe("KBANK");
    expect(zerogatepay.platformOf("nope")).toBeNull();
    // newer banks: ZeroGatePay takes ICBC, TISCO and the Islamic Bank, not Thai Credit, Citi or HSBC
    expect(zerogatepay.platformOf("icbc")).toBe("ICBC");
    expect(zerogatepay.platformOf("tisco")).toBe("TISCO");
    expect(zerogatepay.platformOf("ibank")).toBe("IBANK");
    expect(zerogatepay.platformOf("tcrb")).toBeNull();
    expect(zerogatepay.platformOf("citi")).toBeNull();
    expect(zerogatepay.platformOf("hsbc")).toBeNull();
    expect(zerogatepay.amountOk(50_00)).toBe(true);
    expect(zerogatepay.amountOk(100_00)).toBe(true);
    expect(zerogatepay.amountOk(45_000_00)).toBe(true);
    expect(zerogatepay.amountOk(150_00)).toBe(false);
    expect(zerogatepay.amountOk(100_50)).toBe(false);
    expect(zerogatepay.amountOk(0)).toBe(false);
    expect(zerogatepay.amountOk(-100_00)).toBe(false);
  });

  test("ships its own logo for the deposit screen (used until staff upload another)", () => {
    expect(zerogatepay.logo).toBe("zerogatepay.webp");
  });

  test("knows ZeroGatePay's own deposit range (its service notice: 50 to 45,000 baht)", () => {
    expect(zerogatepay.limits).toEqual({ min: 50_00, max: 45_000_00 });
  });

  test("tells sandbox keys from live ones", () => {
    expect(zerogatepay.isSandboxKey("sandbox_0123456789abcdef0123456789abcdef")).toBe(true);
    expect(zerogatepay.isSandboxKey("live_0123456789abcdef0123456789abcdef")).toBe(false);
  });

  test("reads a tester list of phone numbers", () => {
    expect(parseTesters("")).toEqual([]);
    expect(parseTesters(" 081-234-5678, 0898765432\n091 111 2222 ")).toEqual(["0812345678", "0898765432", "0911112222"]);
    expect(parseTesters("0812345678 0812345678")).toEqual(["0812345678"]);
    expect(parseTesters("12ab")).toBeNull();
    expect(parseTesters("12345")).toBeNull();
    expect(parseTesters(Array.from({ length: 21 }, (_, i) => `08100000${String(i).padStart(2, "0")}`).join(","))).toBeNull();
  });
});

describe("client", () => {
  const creds = { apiKey: "sandbox_00000000000000000000000000000000", secret: "unit_secret" };
  const request = {
    ref: "PMTEST-0001",
    amount: 1_100_00,
    payer: { bankCode: "kbank", account: "1234567890", name: "สมชาย ใจดี" },
    customerKey: "pm-42",
    returnUrl: "https://ps.example.com/th/wallet#deposit",
  };
  const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status, headers: { "content-type": "application/json" } });
  const payin = {
    id: "019db53f-0000-7000-8000-000000000001",
    status: "pending",
    merchant_ref_id: "PMTEST-0001",
    currency_code: "THB",
    request_amount: 1100,
    paypage_url: "https://pay.zerogatepay.com/p/abc",
    expired_at: 1_765_500_600,
    environment: "sandbox",
  };

  afterEach(() => vi.unstubAllGlobals());

  test("creates a payin with a signed request and reads the answer", async () => {
    const fetchMock = vi.fn(async () => reply(201, { success: true, code: "CREATED", data: payin }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await zerogatepay.createPayin(creds, request);
    expect(r).toEqual({
      ok: true,
      payin: { txnId: payin.id, ref: "PMTEST-0001", status: "pending", state: "open", amount: 1_100_00, currency: "THB", payUrl: payin.paypage_url, expiresAt: 1_765_500_600_000, sandbox: true },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.zerogatepay.com/v3/payins");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    const sent = JSON.parse(String(init.body));
    expect(sent).toEqual({
      merchant_ref_id: "PMTEST-0001",
      account_identifier: "1234567890",
      account_holder_name: "สมชาย ใจดี",
      account_platform: "KBANK",
      customer_key: "pm-42",
      currency_code: "THB",
      request_amount: 1100,
      redirect_url: "https://ps.example.com/th/wallet#deposit",
    });
    expect(headers.get("X-API-Key")).toBe(creds.apiKey);
    expect(headers.get("User-Agent")).toBe("pussymobi/1.0");
    expect(headers.get("X-Signature")).toBe(zgpSign(creds.secret, "POST", "/v3/payins", headers.get("X-Timestamp")!, sent));
  });

  test("leaves out the return address when there is none", async () => {
    const fetchMock = vi.fn(async () => reply(201, { success: true, data: payin }));
    vi.stubGlobal("fetch", fetchMock);
    await zerogatepay.createPayin(creds, { ...request, returnUrl: null });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).not.toHaveProperty("redirect_url");
  });

  test("hands back the payin that is already open", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(409, { success: false, code: "PAYIN_ACTIVE_EXISTS", message: "active", active_payin: { ...payin, status: "processing", merchant_ref_id: "PMTEST-0000" } })));
    const r = await zerogatepay.createPayin(creds, request);
    expect(r).toMatchObject({ ok: false, reason: "active", payin: { txnId: payin.id, ref: "PMTEST-0000", state: "open" } });
  });

  test("tells a refusal from an unknown outcome", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(422, { success: false, code: "AMOUNT_NOT_DIVISIBLE", message: "not divisible" })));
    expect(await zerogatepay.createPayin(creds, request)).toEqual({ ok: false, reason: "rejected", code: "AMOUNT_NOT_DIVISIBLE", message: "not divisible" });
    vi.stubGlobal("fetch", vi.fn(async () => reply(503, { success: false, code: "SERVICE_UNAVAILABLE", message: "down" })));
    expect(await zerogatepay.createPayin(creds, request)).toMatchObject({ ok: false, reason: "unknown", code: "SERVICE_UNAVAILABLE" });
    vi.stubGlobal("fetch", vi.fn(async () => reply(409, { success: false, code: "PAYIN_CREATE_IN_PROGRESS", message: "wait" })));
    expect(await zerogatepay.createPayin(creds, request)).toMatchObject({ ok: false, reason: "unknown", code: "PAYIN_CREATE_IN_PROGRESS" });
    // the reference was used: the first attempt reached the gateway, so look it up rather than give up
    vi.stubGlobal("fetch", vi.fn(async () => reply(409, { success: false, code: "REFERENCE_ID_DUPLICATE", message: "dup" })));
    expect(await zerogatepay.createPayin(creds, request)).toMatchObject({ ok: false, reason: "unknown", code: "REFERENCE_ID_DUPLICATE" });
    // refusals that come back as 503 but are final: nothing to look up (the reference is used up or nothing was stored)
    for (const code of ["PROVIDER_CAPACITY_EXCEEDED", "ACCOUNT_PREPARING", "PAYIN_UNDER_MAINTENANCE", "ORGANIZATION_CAPACITY_EXCEEDED"]) {
      vi.stubGlobal("fetch", vi.fn(async () => reply(503, { success: false, code, message: "no" })));
      expect(await zerogatepay.createPayin(creds, request)).toMatchObject({ ok: false, reason: "rejected", code });
    }
    // a bank the gateway does not know is refused before any call
    const none = vi.fn();
    vi.stubGlobal("fetch", none);
    expect(await zerogatepay.createPayin(creds, { ...request, payer: { ...request.payer, bankCode: "nope" } })).toMatchObject({ ok: false, reason: "rejected", code: "BANK_NOT_SUPPORTED" });
    expect(none).not.toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    expect(await zerogatepay.createPayin(creds, request)).toMatchObject({ ok: false, reason: "unknown", code: "NETWORK" });
  });

  test("looks a payin up by id, or by reference when there is no id", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("merchant_ref_id=") ? reply(200, { success: true, data: [{ ...payin, status: "success" }] }) : reply(200, { success: true, data: { ...payin, status: "expired" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await zerogatepay.getPayin(creds, { txnId: payin.id, ref: "PMTEST-0001" })).toMatchObject({ ok: true, payin: { state: "expired" } });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`https://api.zerogatepay.com/v1/payins/${payin.id}`);
    expect(await zerogatepay.getPayin(creds, { txnId: null, ref: "PMTEST-0001" })).toMatchObject({ ok: true, payin: { state: "paid" } });
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://api.zerogatepay.com/v1/payins?merchant_ref_id=PMTEST-0001");
    // the query string is not part of what is signed
    const [, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    const h = new Headers(init.headers);
    expect(h.get("X-Signature")).toBe(zgpSign(creds.secret, "GET", "/v1/payins", h.get("X-Timestamp")!, null));
  });

  test("finds nothing for an unknown reference", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { success: true, data: [] })));
    expect(await zerogatepay.getPayin(creds, { txnId: null, ref: "PMTEST-404" })).toEqual({ ok: true, payin: null });
    vi.stubGlobal("fetch", vi.fn(async () => reply(404, { success: false, code: "PAYIN_REQUEST_NOTFOUND", message: "nf" })));
    expect(await zerogatepay.getPayin(creds, { txnId: "x", ref: "PMTEST-404" })).toEqual({ ok: true, payin: null });
  });

  test("cancels, and says when a payin can no longer be cancelled", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { success: true, data: { ...payin, status: "cancelled" } })));
    expect(await zerogatepay.cancelPayin(creds, payin.id)).toEqual({ ok: true });
    vi.stubGlobal("fetch", vi.fn(async () => reply(409, { success: false, code: "PAYIN_NOT_CANCELLABLE", message: "final" })));
    expect(await zerogatepay.cancelPayin(creds, payin.id)).toEqual({ ok: false, final: true, code: "PAYIN_NOT_CANCELLABLE", message: "final" });
    vi.stubGlobal("fetch", vi.fn(async () => reply(500, { success: false, code: "PAYIN_HAS_SLIP", message: "slip" })));
    expect(await zerogatepay.cancelPayin(creds, payin.id)).toMatchObject({ ok: false, final: true });
    vi.stubGlobal("fetch", vi.fn(async () => reply(503, { success: false, code: "SERVICE_UNAVAILABLE", message: "down" })));
    expect(await zerogatepay.cancelPayin(creds, payin.id)).toMatchObject({ ok: false, final: false });
  });

  test("checks the keys and reads the deposit limits", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("/v1/me/limits")
          ? reply(200, { success: true, data: [{ currency_code: "THB", method_type: "QR", min_deposit: 50, max_deposit: 45000 }, { currency_code: "USD", min_deposit: 1, max_deposit: 9 }] })
          : reply(200, { success: true, data: { name: "PSMOBI shop", code: "PSMOBI" } }),
      ),
    );
    expect(await zerogatepay.check(creds)).toEqual({ ok: true, org: "PSMOBI shop (PSMOBI)", min: 50_00, max: 45_000_00 });
    vi.stubGlobal("fetch", vi.fn(async () => reply(401, { success: false, code: "AUTH_SIGNATURE_VERIFY_FAILED", message: "bad signature" })));
    expect(await zerogatepay.check(creds)).toEqual({ ok: false, code: "AUTH_SIGNATURE_VERIFY_FAILED", message: "bad signature" });
  });
});

describe("payouts", () => {
  const creds = { apiKey: "sandbox_00000000000000000000000000000000", secret: "unit_secret" };
  const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status, headers: { "content-type": "application/json" } });
  const request = { ref: "PMWTEST-0001", amount: 1_200_00, payee: { bankCode: "scb", account: "4027719385", name: "วิภาวดี ศรีสุข" }, customerKey: "pm-42" };
  const payout = {
    id: "019db52e-cbf7-77ed-ac30-ca1531780d9c",
    status: "pending",
    merchant_ref_id: "PMWTEST-0001",
    currency_code: "THB",
    request_amount: 1200,
    transfer_amount: null,
    fee_amount: 10,
    environment: "sandbox",
  };

  afterEach(() => vi.unstubAllGlobals());

  test("sends a payout to the member's own account with a signed request", async () => {
    const fetchMock = vi.fn(async () => reply(201, { success: true, data: payout }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await zerogatepay.createPayout(creds, request)).toEqual({
      ok: true,
      payout: { txnId: payout.id, ref: "PMWTEST-0001", status: "pending", state: "open", amount: 1_200_00, paid: null, fee: 10_00, currency: "THB", sandbox: true },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.zerogatepay.com/v3/payouts");
    const sent = JSON.parse(String(init.body));
    expect(sent).toEqual({
      merchant_ref_id: "PMWTEST-0001",
      account_identifier: "4027719385",
      account_holder_name: "วิภาวดี ศรีสุข",
      account_platform: "SCB",
      currency_code: "THB",
      request_amount: 1200,
      sender_type: "BANK_TRANSFER",
      customer_key: "pm-42",
    });
    const h = new Headers(init.headers);
    expect(h.get("X-Signature")).toBe(zgpSign(creds.secret, "POST", "/v3/payouts", h.get("X-Timestamp")!, sent));
  });

  test("tells a refusal (nothing sent) from an unknown outcome (look it up before anything else)", async () => {
    const answer = async (status: number, code: string) => {
      vi.stubGlobal("fetch", vi.fn(async () => reply(status, { success: false, code, message: code })));
      return (await zerogatepay.createPayout(creds, request)) as { reason?: string };
    };
    expect((await answer(400, "INSUFFICIENT_ORGANIZATION_BALANCE")).reason).toBe("rejected");
    expect((await answer(422, "BANK_TEMPORARILY_UNAVAILABLE")).reason).toBe("rejected");
    expect((await answer(503, "ORGANIZATION_CAPACITY_EXCEEDED")).reason).toBe("rejected");
    expect((await answer(503, "PAYOUT_UNDER_MAINTENANCE")).reason).toBe("rejected");
    // the reference was used: the first attempt reached the gateway
    expect((await answer(400, "PAYOUT_REQUEST_PENDING")).reason).toBe("unknown");
    expect((await answer(409, "PAYOUT_REQUEST_SUCCESS")).reason).toBe("unknown");
    expect((await answer(409, "REFERENCE_ID_DUPLICATE")).reason).toBe("unknown");
    expect((await answer(503, "SERVICE_UNAVAILABLE")).reason).toBe("unknown");
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    expect(await zerogatepay.createPayout(creds, request)).toMatchObject({ ok: false, reason: "unknown", code: "NETWORK" });
    const none = vi.fn();
    vi.stubGlobal("fetch", none);
    expect(await zerogatepay.createPayout(creds, { ...request, payee: { ...request.payee, bankCode: "citi" } })).toMatchObject({ ok: false, reason: "rejected", code: "BANK_NOT_SUPPORTED" });
    expect(none).not.toHaveBeenCalled();
  });

  test("reads what was delivered: chain_transfer_amount across Smart Withdraw legs, else transfer_amount", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { success: true, data: { ...payout, status: "partial_success", transfer_amount: 500, chain_transfer_amount: 800, fee_amount: 8 } })));
    expect(await zerogatepay.getPayout(creds, { txnId: payout.id, ref: "PMWTEST-0001" })).toMatchObject({
      ok: true,
      payout: { state: "partial", amount: 1_200_00, paid: 800_00, fee: 8_00 },
    });
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { success: true, data: { ...payout, status: "success", transfer_amount: 1200 } })));
    expect(await zerogatepay.getPayout(creds, { txnId: payout.id, ref: "PMWTEST-0001" })).toMatchObject({ ok: true, payout: { state: "paid", paid: 1_200_00 } });
  });

  test("looks a payout up by reference when there is no id, and finds nothing for an unknown one", async () => {
    const fetchMock = vi.fn(async (url: string) => (url.includes("merchant_ref_id=") ? reply(200, { success: true, data: [{ ...payout, status: "processing" }] }) : reply(404, { success: false, code: "PAYOUT_REQUEST_NOTFOUND", message: "nf" })));
    vi.stubGlobal("fetch", fetchMock);
    expect(await zerogatepay.getPayout(creds, { txnId: null, ref: "PMWTEST-0001" })).toMatchObject({ ok: true, payout: { state: "open" } });
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.zerogatepay.com/v1/payouts?merchant_ref_id=PMWTEST-0001");
    expect(await zerogatepay.getPayout(creds, { txnId: "x", ref: "PMWTEST-0001" })).toEqual({ ok: true, payout: null });
  });

  test("maps payout statuses onto withdrawal states", () => {
    expect(payoutStateOf("pending")).toBe("open");
    expect(payoutStateOf("processing")).toBe("open");
    expect(payoutStateOf("in_review")).toBe("open");
    expect(payoutStateOf("pending_review")).toBe("open");
    expect(payoutStateOf("success")).toBe("paid");
    expect(payoutStateOf("partial_success")).toBe("partial");
    expect(payoutStateOf("failed")).toBe("failed");
    expect(payoutStateOf("rejected")).toBe("reversed");
    expect(payoutStateOf("refunded")).toBe("reversed");
    expect(payoutStateOf("expired")).toBe("late");
    expect(payoutStateOf("brand-new")).toBe("open");
  });

  test("pays out whole hundreds of baht only (no 50 exception), 100 to 45,000", () => {
    expect(zerogatepay.payoutAmountOk(100_00)).toBe(true);
    expect(zerogatepay.payoutAmountOk(45_000_00)).toBe(true);
    expect(zerogatepay.payoutAmountOk(50_00)).toBe(false);
    expect(zerogatepay.payoutAmountOk(150_00)).toBe(false);
    expect(zerogatepay.payoutAmountOk(100_50)).toBe(false);
    expect(zerogatepay.payoutLimits).toEqual({ min: 100_00, max: 45_000_00 });
  });
});
