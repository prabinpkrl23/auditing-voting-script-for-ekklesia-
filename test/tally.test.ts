import assert from "node:assert/strict";
import { test } from "node:test";
import { recomputeQuestionTallies } from "../src/tally";

test("recomputes binary and likert tallies by role", () => {
  const questions = [
    {
      questionId: "q-binary",
      method: "binary",
      options: [
        { value: 1, label: "Yes" },
        { value: 2, label: "No" },
      ],
    },
    {
      questionId: "q-likert",
      method: "likert",
      options: [
        { value: 1, label: "A" },
        { value: 2, label: "B" },
      ],
      ratingRange: { min: 1, max: 3, step: 1 },
    },
  ];

  const voters = [
    {
      role: "drep",
      votes: [
        { questionId: "q-binary", selection: [1] },
        {
          questionId: "q-likert",
          selection: [
            { option: 1, value: 3 },
            { option: 2, value: 2 },
          ],
        },
      ],
    },
    {
      role: "pool",
      votes: [
        { questionId: "q-binary", selection: [2] },
        {
          questionId: "q-likert",
          selection: [
            { option: 1, value: 1 },
            { option: 2, value: 2 },
          ],
        },
      ],
    },
  ];

  assert.deepEqual(recomputeQuestionTallies(questions, voters), [
    {
      questionId: "q-binary",
      method: "binary",
      roleResults: {
        drep: { method: "binary", results: [{ option: 1, count: 1 }, { option: 2, count: 0 }] },
        pool: { method: "binary", results: [{ option: 1, count: 0 }, { option: 2, count: 1 }] },
        raw: { method: "binary", results: [{ option: 1, count: 1 }, { option: 2, count: 1 }] },
      },
    },
    {
      questionId: "q-likert",
      method: "likert",
      roleResults: {
        drep: {
          method: "likert",
          results: [
            { option: 1, count: 1, distribution: { "1": 0, "2": 0, "3": 1 } },
            { option: 2, count: 1, distribution: { "1": 0, "2": 1, "3": 0 } },
          ],
        },
        pool: {
          method: "likert",
          results: [
            { option: 1, count: 1, distribution: { "1": 1, "2": 0, "3": 0 } },
            { option: 2, count: 1, distribution: { "1": 0, "2": 1, "3": 0 } },
          ],
        },
        raw: {
          method: "likert",
          results: [
            { option: 1, count: 2, distribution: { "1": 1, "2": 0, "3": 1 } },
            { option: 2, count: 2, distribution: { "1": 0, "2": 2, "3": 0 } },
          ],
        },
      },
    },
  ]);
});
