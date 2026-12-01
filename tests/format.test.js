// Unit tests for the page's shared formatting (client/format.js): a goal's importance in words.
// Author: Aiyan Tong

const format = require("../client/format");

// normal case: each saved priority reads as a word, so nobody has to guess whether 1 or 5 comes first
test("importance names each priority from Lowest (1) to Highest (5)", () => {
  expect([1, 2, 3, 4, 5].map(format.importance)).toEqual(["Lowest", "Low", "Medium", "High", "Highest"]);
});

// edge case: a value outside 1 to 5 (which the goal rules reject) still shows, as its number
test("importance shows a value outside 1 to 5 as its number", () => {
  expect(format.importance(0)).toBe("0");
  expect(format.importance(6)).toBe("6");
});
