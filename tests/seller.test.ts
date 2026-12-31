import { randomUUID } from "node:crypto";
import pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { pesewas } from "../app/lib/form.ts";
import { confirmPhone, currentUser, sendEmailCode, sendPhoneCode, signInWithCode, signOut } from "../server/auth/auth.ts";
import { ghanaPhone } from "../server/auth/phone.ts";
import { lighterPhoto, storePhoto } from "../server/media/photo.ts";
import { readPhoto, savePhoto } from "../server/media/store.ts";
import { localInbox } from "../server/messages/send.ts";
import { moveStock, productForEdit, productList, saveProduct, setPublished, stockHistory, type ProductInput } from "../server/products/manage.ts";
import { createShop, opening, requestOpening, saveDelivery, savePolicies, saveShopName, shopOf } from "../server/shops/manage.ts";
import { resolveShop } from "../server/shops/storefront.ts";

const owner = new pg.Pool({ connectionString: inject("owner") });
const web = new pg.Pool({ connectionString: inject("web") });
const authLogin = new pg.Pool({ connectionString: inject("auth") });
afterAll(() => Promise.all([owner.end(), web.end(), authLogin.end()]));

const lastCode = async (to: string) => (await localInbox()).find((m) => m.to === to)!.text.match(/\d{6}/)![0];
async function person(email: string) {
  await sendEmailCode(email, new Headers());
  const r = await signInWithCode(email, await lastCode(email), new Headers());
  if (!("cookies" in r)) throw new Error("could not sign in");
  const headers = new Headers({ cookie: r.cookies.map((c) => c.split(";")[0]).join("; ") });
  return { headers, user: (await currentUser(headers))! };
}
const place = { city: "Accra", area: "Osu" };
const bag = (over: Partial<ProductInput> = {}): ProductInput => ({
  title: "Bag", description: null, priceMinor: 5000, publish: false, option1Label: "Size", option2Label: "Colour", photos: [{ key: "p/x.webp", width: 10, height: 10 }], removePhotos: [],
  choices: [{ option1: "S", option2: null, stock: 4, seen: 0 }], ...over,
});

let ama: Awaited<ReturnType<typeof person>>, kofi: typeof ama, shopA: string, shopB: string;
beforeAll(async () => {
  ama = await person("ama@example.com");
  kofi = await person("kofi@example.com");
  expect(await createShop(ama.user.id, { slug: "amas", name: "Ama’s", ...place })).toBeNull();
  expect(await createShop(kofi.user.id, { slug: "kofis", name: "Kofi’s", ...place })).toBeNull();
  shopA = (await shopOf(ama.user.id))!.id;
  shopB = (await shopOf(kofi.user.id))!.id;
});

test("Ghana numbers and prices are read as people type them", () => {
  for (const t of ["024 123 4567", "0241234567", "+233 24 123 4567", "233241234567", "00233241234567"]) expect(ghanaPhone(t)).toBe("+233241234567");
  for (const t of ["", "12345", "+447700900123", "0941234567", "024123456"]) expect(ghanaPhone(t)).toBeNull();
  expect(["100", "99.5", "1,200.00", "GHS 20", "0.01"].map(pesewas)).toEqual([10000, 9950, 120000, 2000, 1]);
  expect(["", "abc", "-5", "1.234", "1e5", "9999999"].map(pesewas)).toEqual([null, null, null, null, null, null]);
});

test("codes: a wrong one is refused, a right one works once, and guessing is cut off", async () => {
  await sendEmailCode("guess@example.com", new Headers());
  const right = await lastCode("guess@example.com"), wrong = right === "111111" ? "222222" : "111111";
  expect(await signInWithCode("guess@example.com", wrong, new Headers())).toEqual({ problem: "wrong" });
  expect(await signInWithCode("guess@example.com", right, new Headers())).toHaveProperty("cookies");
  expect(await signInWithCode("guess@example.com", right, new Headers())).toEqual({ problem: "wrong" });
  await sendEmailCode("guess@example.com", new Headers());
  for (let i = 0; i < 5; i++) await signInWithCode("guess@example.com", "000000", new Headers());
  expect(await signInWithCode("guess@example.com", await lastCode("guess@example.com"), new Headers())).toEqual({ problem: "wrong" });
  for (let i = 0; i < 3; i++) await sendEmailCode("guess@example.com", new Headers());
  expect(await sendEmailCode("guess@example.com", new Headers())).toBe("too-many");
});

test("codes are never stored as they are", async () => {
  await sendEmailCode("store@example.com", new Headers());
  const { rows } = await owner.query("select value from auth_verifications where identifier like '%store@example.com%'");
  expect(rows).toHaveLength(1);
  expect(rows[0].value).not.toContain(await lastCode("store@example.com"));
});

test("signing out and being disabled both end a session at once", async () => {
  const p = await person("leaver@example.com");
  await signOut(p.headers);
  expect(await currentUser(p.headers)).toBeNull();
  const q = await person("banned@example.com");
  await owner.query("update users set disabled_at = now() where id = $1", [q.user.id]);
  expect(await currentUser(q.headers)).toBeNull();
});

test("one shop each, and nobody can take a name that is used, reserved or was used before", async () => {
  expect(await createShop(ama.user.id, { slug: "another", name: "x", ...place })).toBe("HAS_SHOP");
  const efua = await person("efua@example.com");
  expect(await createShop(efua.user.id, { slug: "amas", name: "x", ...place })).toBe("SLUG_TAKEN");
  expect(await createShop(efua.user.id, { slug: "admin", name: "x", ...place })).toBe("SLUG_RESERVED");
  expect(await saveShopName(shopA, { slug: "ama-style", name: "Ama Style", ...place })).toBeNull();
  expect(await createShop(efua.user.id, { slug: "amas", name: "x", ...place })).toBe("SLUG_TAKEN");
  expect(await saveShopName(shopA, { slug: "amas", name: "Ama’s", ...place })).toBeNull();
  expect(await saveShopName(shopB, { slug: "ama-style", name: "x", ...place })).toBe("SLUG_TAKEN");
});

test("two people asking for one name at the same moment: one gets it", async () => {
  const ps = await Promise.all([1, 2, 3, 4].map((n) => person(`race${n}@example.com`)));
  const got = await Promise.all(ps.map((p) => createShop(p.user.id, { slug: "same-name", name: "x", ...place })));
  expect(got.filter((g) => g === null)).toHaveLength(1);
});

test("a shop opens only when it is complete, and only DwaLive staff can open it", async () => {
  expect((await opening(shopA)).gaps).toEqual(["phone", "policies", "product"]);
  expect(await requestOpening(shopA)).toBe("NOT_READY");
  await sendPhoneCode(ama.user, "+233241234567", ama.headers);
  expect(await confirmPhone(ama.user, "+233241234567", "000000", ama.headers)).toBe("wrong");
  expect(await confirmPhone(ama.user, "+233241234567", await lastCode("+233241234567"), ama.headers)).toBeNull();
  await saveDelivery(shopA, { allowPickup: true, allowArrangeLater: false, allowPaidDelivery: true, pickup: null, zones: [] });
  await savePolicies(shopA, { returnsPolicy: "3 days", deliveryPolicy: null, about: null, buyerPaysFee: false, links: [] });
  expect((await opening(shopA)).gaps).toEqual(["pickup", "zones", "product"]);
  await saveDelivery(shopA, { allowPickup: true, allowArrangeLater: false, allowPaidDelivery: true, pickup: { area: "Osu", instructions: "Blue gate", hours: null }, zones: [{ name: "Osu", feeMinor: 2000, estimate: null }] });
  expect(await saveProduct(shopA, ama.user.id, null, bag({ publish: true }))).toHaveProperty("id");
  expect(await requestOpening(shopA)).toBeNull();
  expect((await opening(shopA)).review?.state).toBe("submitted");
  expect(await resolveShop("amas")).toBeNull();
  await expect(web.query("update shops set status = 'active'")).rejects.toThrow(/permission denied/);
  await expect(web.query("update shops set public_phone_e164 = '+233200000000'")).rejects.toThrow(/permission denied/);
});

test("a number already confirmed by someone else cannot be used", async () => {
  await sendPhoneCode(kofi.user, "+233241234567", kofi.headers);
  expect(await confirmPhone(kofi.user, "+233241234567", await lastCode("+233241234567"), kofi.headers)).toBe("in-use");
});

test("changing delivery areas keeps the old ones for past orders", async () => {
  await saveDelivery(shopB, { allowPickup: false, allowArrangeLater: false, allowPaidDelivery: true, pickup: null, zones: [{ name: "Tema", feeMinor: 3000, estimate: null }] });
  await saveDelivery(shopB, { allowPickup: false, allowArrangeLater: false, allowPaidDelivery: true, pickup: null, zones: [{ name: "Tema", feeMinor: 3500, estimate: null }] });
  const { rows } = await owner.query("select fee_minor, active from delivery_zones where shop_id = $1 order by fee_minor", [shopB]);
  expect(rows).toEqual([{ fee_minor: "3000", active: false }, { fee_minor: "3500", active: true }]);
});

test("an item sold while the seller is editing is not put back", async () => {
  const made = await saveProduct(shopB, kofi.user.id, null, bag());
  if (!("id" in made)) throw new Error();
  const [v] = (await productForEdit(shopB, made.id))!.variants;
  expect(v!.onHand).toBe(4);
  expect(await moveStock(shopB, kofi.user.id, v!.id, -1, "offline_sale")).toBeNull(); // sold after the form was opened
  await saveProduct(shopB, kofi.user.id, made.id, bag({ choices: [{ option1: "S", option2: null, stock: 6, seen: 4 }] }));
  expect((await productForEdit(shopB, made.id))!.variants[0]!.onHand).toBe(5);
  expect((await stockHistory(shopB, made.id)).map((h) => [h.reason, h.delta])).toEqual([["restock", 2], ["offline_sale", -1], ["initial", 4]]);
});

test("stock held for a paying buyer cannot be taken, and a failed save changes nothing", async () => {
  const made = await saveProduct(shopB, kofi.user.id, null, bag());
  if (!("id" in made)) throw new Error();
  const [v] = (await productForEdit(shopB, made.id))!.variants;
  await owner.query("update variants set reserved = 3 where id = $1", [v!.id]);
  expect(await moveStock(shopB, kofi.user.id, v!.id, -2, "damage")).toBe("OUT_OF_STOCK");
  expect(await saveProduct(shopB, kofi.user.id, made.id, bag({ title: "Changed", choices: [{ option1: "S", option2: null, stock: 0, seen: 4 }] }))).toEqual({ problem: "OUT_OF_STOCK" });
  expect((await productForEdit(shopB, made.id))!.title).toBe("Bag");
});

test("a removed size goes off sale and comes back with the right count", async () => {
  const two = [{ option1: "S", option2: null, stock: 4, seen: 0 }, { option1: "M", option2: null, stock: 2, seen: 0 }];
  const made = await saveProduct(shopB, kofi.user.id, null, bag({ choices: two }));
  if (!("id" in made)) throw new Error();
  await saveProduct(shopB, kofi.user.id, made.id, bag({ choices: [{ ...two[0]!, seen: 4 }] }));
  expect((await productForEdit(shopB, made.id))!.variants.map((v) => v.option1)).toEqual(["S"]);
  await saveProduct(shopB, kofi.user.id, made.id, bag({ choices: [{ ...two[0]!, seen: 4 }, { ...two[1]!, stock: 7 }] }));
  expect((await productForEdit(shopB, made.id))!.variants.map((v) => v.onHand)).toEqual([4, 7]);
});

test("one seller cannot see, change or restock another seller's products", async () => {
  const [p] = await productList(shopA);
  const v = (await productForEdit(shopA, p!.id))!.variants[0]!;
  expect((await productList(shopB)).some((x) => x.id === p!.id)).toBe(false);
  expect(await productForEdit(shopB, p!.id)).toBeNull();
  expect(await saveProduct(shopB, kofi.user.id, p!.id, bag({ title: "Hacked" }))).toEqual({ problem: "GONE" });
  expect(await setPublished(shopB, p!.id, false)).toBe("REMOVED");
  await expect(moveStock(shopB, kofi.user.id, v.id, 5, "restock")).rejects.toThrow();
  expect((await productForEdit(shopA, p!.id))!).toMatchObject({ title: "Bag", status: "published" });
});

test("a product needs a photo to go on sale, and one taken down by DwaLive stays down", async () => {
  expect(await saveProduct(shopB, kofi.user.id, null, bag({ publish: true, photos: [] }))).toEqual({ problem: "NEEDS_PHOTO" });
  const made = await saveProduct(shopB, kofi.user.id, null, bag({ publish: true }));
  if (!("id" in made)) throw new Error();
  await owner.query("update products set status = 'removed_by_platform' where id = $1", [made.id]);
  expect(await saveProduct(shopB, kofi.user.id, made.id, bag({ publish: true }))).toEqual({ problem: "REMOVED" });
  expect(await setPublished(shopB, made.id, true)).toBe("REMOVED");
});

test("photos: only real ones are kept, made smaller, with the hidden location removed", async () => {
  const jpg = await sharp({ create: { width: 3000, height: 4000, channels: 3, background: "#8c0d3c" } }).withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "5/1 33/1 0/1" } }).jpeg().toBuffer();
  expect((await sharp(jpg).metadata()).exif).toBeDefined();
  const kept = (await storePhoto(shopA, new File([new Uint8Array(jpg)], "a.jpg")))!;
  expect(kept).toMatchObject({ width: 1080, height: 1440 });
  expect((await sharp((await readPhoto(kept.key))!).metadata()).exif).toBeUndefined();
  expect(await storePhoto(shopA, new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"], "a.jpg"))).toBeNull();
  expect(await storePhoto(shopA, new File(["not a photo"], "a.jpg", { type: "image/jpeg" }))).toBeNull();
  expect(await storePhoto(shopA, new File([new Uint8Array(jpg.subarray(0, 900))], "a.jpg"))).toBeNull();
});

test("each login sees only its own side: shops cannot read accounts, sign-in cannot read shops", async () => {
  for (const t of ["users", "auth_sessions", "auth_verifications", "rate_limits"]) await expect(web.query(`select * from ${t}`)).rejects.toThrow(/permission denied/);
  for (const t of ["shops", "orders", "products", "payments"]) await expect(authLogin.query(`select * from ${t}`)).rejects.toThrow(/permission denied/);
  await expect(web.query("select create_shop($1,'zzz','z','z','z')", [ama.user.id])).rejects.toThrow(/permission denied/);
});

test("lighter photos: asked for by 20 phones at once, each gets a whole one", async () => {
  const key = `sample/${randomUUID()}.webp`;
  await savePhoto(key, await sharp({ create: { width: 1080, height: 1440, channels: 3, background: "#8c0d3c" } }).webp().toBuffer());
  for (const [size, w] of [["small", 480], ["mid", 800]] as const) {
    const got = await Promise.all(Array.from({ length: 20 }, () => lighterPhoto(size, key)));
    for (const b of got) expect((await sharp(b!).metadata()).width).toBe(w);
  }
  expect(await lighterPhoto("small", "../../.env")).toBe(null);
});
