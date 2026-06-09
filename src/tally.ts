import type { BallotQuestion, SignedVote } from "./types";

export interface VoterSelections {
  role: string;
  votes: SignedVote[];
}

type RoleResult = {
  method: string;
  results: Array<{ option: number | string; count: number; distribution?: Record<string, number> }>;
};

interface QuestionTally {
  questionId: string;
  method: string;
  roleResults: Record<string, RoleResult>;
  abstainedByRole?: Record<string, number>;
}

function roleOrder(voters: VoterSelections[]): string[] {
  const roles: string[] = [];
  for (const voter of voters) {
    if (!roles.includes(voter.role)) {
      roles.push(voter.role);
    }
  }
  return [...roles, "raw"];
}

function optionValues(question: BallotQuestion): Array<number | string> {
  return (question.options ?? []).map((option) => option.value);
}

function ratingValues(question: BallotQuestion): string[] {
  const min = question.ratingRange?.min ?? 1;
  const max = question.ratingRange?.max ?? 5;
  const step = question.ratingRange?.step ?? 1;
  const values: string[] = [];
  for (let value = min; value <= max; value += step) {
    values.push(String(value));
  }
  return values;
}

function isAbstain(selection: unknown[] | undefined): boolean {
  if (!selection || selection.length === 0) {
    return true;
  }
  return selection.some((item) => {
    if (item === "abstain") {
      return true;
    }
    return typeof item === "object" && item !== null && "abstain" in item && (item as { abstain?: unknown }).abstain === true;
  });
}

function emptyRoleResult(question: BallotQuestion): RoleResult {
  const method = question.method;
  if (method === "likert" || method === "scale" || method === "range") {
    const ratings = ratingValues(question);
    return {
      method,
      results: optionValues(question).map((option) => ({
        option,
        count: 0,
        distribution: Object.fromEntries(ratings.map((rating) => [rating, 0])),
      })),
    };
  }
  return {
    method,
    results: optionValues(question).map((option) => ({ option, count: 0 })),
  };
}

function incrementBinary(result: RoleResult, selection: unknown[] | undefined): void {
  for (const selected of selection ?? []) {
    const bucket = result.results.find((item) => String(item.option) === String(selected));
    if (bucket) {
      bucket.count += 1;
    }
  }
}

function incrementLikert(result: RoleResult, selection: unknown[] | undefined): void {
  for (const selected of selection ?? []) {
    if (typeof selected !== "object" || selected === null) {
      continue;
    }
    const option = (selected as { option?: unknown }).option;
    const value = (selected as { value?: unknown }).value;
    const bucket = result.results.find((item) => String(item.option) === String(option));
    if (!bucket || !bucket.distribution || value === undefined) {
      continue;
    }
    const key = String(value);
    if (!(key in bucket.distribution)) {
      bucket.distribution[key] = 0;
    }
    bucket.distribution[key] = (bucket.distribution[key] ?? 0) + 1;
    bucket.count += 1;
  }
}

export function recomputeQuestionTallies(questions: BallotQuestion[], voters: VoterSelections[]): QuestionTally[] {
  const roles = roleOrder(voters);
  return questions.map((question) => {
    const tally: QuestionTally = {
      questionId: question.questionId,
      method: question.method,
      roleResults: Object.fromEntries(roles.map((role) => [role, emptyRoleResult(question)])),
    };
    const abstainedByRole: Record<string, number> = {};

    for (const voter of voters) {
      const answer = voter.votes.find((vote) => vote.questionId === question.questionId);
      const roleResults = [tally.roleResults[voter.role], tally.roleResults.raw];
      if (!answer || answer.abstain === true || isAbstain(answer.selection)) {
        if (answer) {
          abstainedByRole[voter.role] = (abstainedByRole[voter.role] ?? 0) + 1;
          abstainedByRole.raw = (abstainedByRole.raw ?? 0) + 1;
        }
        continue;
      }

      for (const result of roleResults) {
        if (!result) {
          throw new Error(`Missing role result for ${voter.role}`);
        }
        if (question.method === "likert" || question.method === "scale" || question.method === "range") {
          incrementLikert(result, answer.selection);
        } else if (
          question.method === "binary" ||
          question.method === "single-choice" ||
          question.method === "multi-choice" ||
          question.method === "choice"
        ) {
          incrementBinary(result, answer.selection);
        } else {
          throw new Error(`Unsupported tally method: ${question.method}`);
        }
      }
    }

    if (Object.keys(abstainedByRole).length > 0) {
      tally.abstainedByRole = abstainedByRole;
    }
    return tally;
  });
}
