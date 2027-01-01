const test = require("node:test");
const assert = require("node:assert/strict");
const { nextAdvance, remaining } = require("./advance-clock.js");

test("the Eastern advance rolls over at 10 PM, including across New Year", () => {
  const times = [
    ["2026-12-31T03:00:00Z", "2027-01-02T03:00:00Z", "Fri, Jan 1 · 10 PM ET"],
    ["2027-01-02T03:00:00Z", "2027-01-05T03:00:00Z", "Mon, Jan 4 · 10 PM ET"],
    ["2027-01-05T03:00:00Z", "2027-01-07T03:00:00Z", "Wed, Jan 6 · 10 PM ET"],
    ["2027-01-07T03:00:00Z", "2027-01-09T03:00:00Z", "Fri, Jan 8 · 10 PM ET"],
    ["2027-07-06T02:00:00Z", "2027-07-08T02:00:00Z", "Wed, Jul 7 · 10 PM ET"],
  ];
  for (const [start, end, label] of times) {
    const next = nextAdvance(Date.parse(start));
    assert.equal(next.at, Date.parse(end));
    assert.equal(next.label, label);
    assert.equal(nextAdvance(next.at - 1).at, next.at);
  }
});

test("weekend countdown follows Eastern daylight saving transitions", () => {
  for (const [start, end, hours] of [
    ["2027-03-13T03:00:00Z", "2027-03-16T02:00:00Z", 71],
    ["2027-11-06T02:00:00Z", "2027-11-09T03:00:00Z", 73],
  ]) {
    const now = Date.parse(start);
    const next = nextAdvance(now);
    assert.equal(next.at, Date.parse(end));
    assert.deepEqual(remaining(next.at - now), [hours, 0, 0]);
    assert.equal(next.day, "Mon");
  }
});

test("remaining hours include full days and never round down early", () => {
  assert.deepEqual(remaining(48 * 3600 * 1000), [48, 0, 0]);
  assert.deepEqual(remaining(3723999), [1, 2, 4]);
  assert.deepEqual(remaining(1), [0, 0, 1]);
  assert.deepEqual(remaining(0), [0, 0, 0]);
  assert.deepEqual(remaining(-1000), [0, 0, 0]);
});
