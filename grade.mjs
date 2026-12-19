import { isDeepStrictEqual } from "node:util";

export function grade(output, expected, finish) {
  if (finish === "length") return "truncated";
  try {
    return isDeepStrictEqual(JSON.parse(output), expected) ? "pass" : "wrong";
  } catch {
    return "format";
  }
}
