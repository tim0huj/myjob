import assert from "node:assert/strict";
import { test } from "node:test";
import { adConfig, adsTxt, courseLinks, coursesOn } from "./monetize";
import { paidFor, payConfig } from "./pay";

test("ads stay off until a valid publisher id and slot are set", () => {
  assert.equal(adConfig({}), null);
  assert.equal(adConfig({ NEXT_PUBLIC_ADSENSE_CLIENT: "pub-123", NEXT_PUBLIC_ADSENSE_SLOT_JOB: "123456" }), null);
  assert.deepEqual(adConfig({ NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456", NEXT_PUBLIC_ADSENSE_SLOT_JOB: "9876543210" }), {
    client: "ca-pub-1234567890123456",
    slot: "9876543210",
  });
  assert.equal(adsTxt("ca-pub-1234567890123456"), "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
});

test("course links show only the sites with a tracking link", () => {
  assert.deepEqual(courseLinks("data analysis", {}), []);
  assert.equal(coursesOn({}), false);
  const links = courseLinks("data analysis", { NEXT_PUBLIC_AFFILIATE_COURSERA: "https://imp.example.net/c/1/2/3" });
  assert.equal(links.length, 1);
  assert.equal(links[0].name, "Coursera");
  const url = new URL(links[0].href);
  assert.equal(url.origin, "https://imp.example.net");
  assert.equal(url.searchParams.get("u"), "https://www.coursera.org/search?query=data%20analysis");
});

test("a {url} placeholder takes the search address instead of the u parameter", () => {
  const [link] = courseLinks("SQL & reporting", { NEXT_PUBLIC_AFFILIATE_UDEMY: "https://track.example.com/?id=7&dest={url}" });
  assert.equal(link.href, `https://track.example.com/?id=7&dest=${encodeURIComponent("https://www.udemy.com/courses/search/?q=SQL%20%26%20reporting")}`);
});

test("links that are not https are ignored", () => {
  assert.deepEqual(courseLinks("x", { NEXT_PUBLIC_AFFILIATE_EDX: "http://plain.example.com" }), []);
});

test("payments stay off without a token and product", () => {
  assert.equal(payConfig({}), null);
  assert.equal(payConfig({ POLAR_ACCESS_TOKEN: "t" }), null);
  const config = payConfig({ POLAR_ACCESS_TOKEN: "t", POLAR_PRODUCT_ID: "p", POLAR_SERVER: "sandbox" })!;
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
