import assert from "node:assert/strict";
import { test } from "node:test";
import { adClient, adConfig, adsTxt, affiliateOn, courseLinks } from "./monetize";
import { paidFor, payConfig } from "./pay";

test("ads stay off until a valid publisher id and slot are set", () => {
  assert.equal(adConfig({}), null);
  assert.equal(adConfig({ NEXT_PUBLIC_ADSENSE_CLIENT: "pub-123", NEXT_PUBLIC_ADSENSE_SLOT_JOB: "123456" }), null);
  assert.deepEqual(adConfig({ NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456", NEXT_PUBLIC_ADSENSE_SLOT_JOB: "9876543210" }), {
    client: "ca-pub-1234567890123456",
    slot: "9876543210",
  });
  assert.equal(adClient({ NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456" }), "ca-pub-1234567890123456");
  assert.equal(adClient({ NEXT_PUBLIC_ADSENSE_CLIENT: "pub-123" }), null);
  assert.equal(adsTxt("ca-pub-1234567890123456"), "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
});

test("course links are plain searches until a tracking link is set", () => {
  const plain = courseLinks("data analysis", {});
  assert.deepEqual(plain.map((link) => link.name), ["Coursera", "edX", "DataCamp"]);
  assert.equal(plain[0].href, "https://www.coursera.org/search?query=data%20analysis");
  assert.equal(plain.every((link) => !link.affiliate), true);
  assert.equal(affiliateOn({}), false);
});

test("an Impact-style tracking link gets the course address as u", () => {
  const [coursera] = courseLinks("data analysis", { NEXT_PUBLIC_AFFILIATE_COURSERA: "https://imp.example.net/c/1/2/3" });
  assert.equal(coursera.affiliate, true);
  const url = new URL(coursera.href);
  assert.equal(url.origin, "https://imp.example.net");
  assert.equal(url.searchParams.get("u"), "https://www.coursera.org/search?query=data%20analysis");
  assert.equal(affiliateOn({ NEXT_PUBLIC_AFFILIATE_COURSERA: "https://imp.example.net/c/1/2/3" }), true);
});

test("a {url} placeholder takes the search address", () => {
  const link = courseLinks("SQL & reporting", { NEXT_PUBLIC_AFFILIATE_EDX: "https://track.example.com/?id=7&dest={url}" })[1];
  assert.equal(link.href, `https://track.example.com/?id=7&dest=${encodeURIComponent("https://www.edx.org/search?q=SQL%20%26%20reporting")}`);
});

test("bare parameters are added to the course address", () => {
  const link = courseLinks("python", { NEXT_PUBLIC_AFFILIATE_DATACAMP: "utm_source=myjob&ref=abc" })[2];
  assert.equal(link.href, "https://www.datacamp.com/search?q=python&utm_source=myjob&ref=abc");
  assert.equal(link.affiliate, true);
});

test("an http or broken tracking value leaves the plain link", () => {
  const link = courseLinks("x", { NEXT_PUBLIC_AFFILIATE_EDX: "http://plain.example.com" })[1];
  assert.equal(link.affiliate, false);
  assert.equal(link.href, "https://www.edx.org/search?q=x");
});

test("payments stay off without a token and product", () => {
  assert.equal(payConfig({}), null);
  assert.equal(payConfig({ POLAR_ACCESS_TOKEN: "t" }), null);
  assert.equal(payConfig({ POLAR_ACCESS_TOKEN: "t", POLAR_PRODUCT_ID: "p" }), null);
  const config = payConfig({ PAID_ENABLED: "1", POLAR_ACCESS_TOKEN: "t", POLAR_PRODUCT_ID: "p", POLAR_SERVER: "sandbox" })!;
  assert.equal(config.api, "https://sandbox-api.polar.sh");
  assert.equal(config.price, "$5");
});

test("only a succeeded checkout for this product and ticket counts", () => {
  const base = { id: "c1", status: "succeeded" as const, product_id: "p", metadata: { queue_id: "q1" } };
  assert.equal(paidFor(base, "p", "q1"), true);
  assert.equal(paidFor({ ...base, status: "confirmed" }, "p", "q1"), false);
  assert.equal(paidFor(base, "other", "q1"), false);
  assert.equal(paidFor(base, "p", "q2"), false);
  assert.equal(paidFor({ ...base, product_id: null, products: [{ id: "p" }] }, "p", "q1"), true);
});

test("DataCamp is offered only for data and tech skills", () => {
  assert.deepEqual(courseLinks("implement nursing care", {}).map((link) => link.id), ["coursera", "edx"]);
  assert.deepEqual(courseLinks("perform data analysis", {}).map((link) => link.id), ["coursera", "edx", "datacamp"]);
  assert.equal(affiliateOn({ NEXT_PUBLIC_AFFILIATE_DATACAMP: "utm_source=myjob" }), true);
});
