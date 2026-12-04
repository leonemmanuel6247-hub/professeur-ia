import assert from "node:assert/strict";
import { sectionIdForPage } from "../src/services/plan";
import type { CoursePlanSection } from "../src/types";

const plan: CoursePlanSection[] = [
  { id: "s1", title: "Introduction", pageStart: 1, pageEnd: 3 },
  { id: "s2", title: "Derivation", pageStart: 4, pageEnd: 7 },
  { id: "s3", title: "Applications", pageStart: 8, pageEnd: 10 },
];

assert.equal(sectionIdForPage(plan, 1), "s1");
assert.equal(sectionIdForPage(plan, 3), "s1");
assert.equal(sectionIdForPage(plan, 4), "s2");
assert.equal(sectionIdForPage(plan, 7), "s2");
assert.equal(sectionIdForPage(plan, 8), "s3");
assert.equal(sectionIdForPage(plan, 10), "s3");

assert.equal(sectionIdForPage(plan, 0), "");
assert.equal(sectionIdForPage(plan, 11), "");
assert.equal(sectionIdForPage([], 1), "");

const overlapping: CoursePlanSection[] = [
  { id: "first", title: "A", pageStart: 1, pageEnd: 5 },
  { id: "second", title: "B", pageStart: 5, pageEnd: 8 },
];
assert.equal(sectionIdForPage(overlapping, 5), "first");

console.log("Context contracts passed.");
