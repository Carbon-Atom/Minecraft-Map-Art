import { describe, expect, it } from "vitest";
import {
  DISCLOSURE_ACKNOWLEDGEMENT_KEY,
  rememberDisclosure,
  shouldShowDisclosure,
} from "./disclosure";

function createStorage(initialValue: string | null = null) {
  const values = new Map<string, string>();
  if (initialValue !== null) {
    values.set(DISCLOSURE_ACKNOWLEDGEMENT_KEY, initialValue);
  }
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

describe("first-use disclosure", () => {
  it("shows until the user remembers their acknowledgement", () => {
    const storage = createStorage();

    expect(shouldShowDisclosure(storage)).toBe(true);
    rememberDisclosure(storage);
    expect(shouldShowDisclosure(storage)).toBe(false);
  });

  it("does not treat unrelated stored values as acknowledgement", () => {
    expect(shouldShowDisclosure(createStorage("dismissed"))).toBe(true);
  });
});
