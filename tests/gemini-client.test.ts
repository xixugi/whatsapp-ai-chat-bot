import { describe, expect, test } from "bun:test";
import { detectReplyLanguage } from "../src/gemini-client.js";

describe("reply language detection", () => {
  test("detects current Indonesian informal messages", () => {
    expect(detectReplyLanguage("jadi gimana ko yg tadi?")).toBe("indonesian");
    expect(detectReplyLanguage("iya tadi aku juga kesel")).toBe("indonesian");
  });

  test("detects Javanese messages", () => {
    expect(detectReplyLanguage("lah jare meh cangkruk jir")).toBe("javanese");
    expect(detectReplyLanguage("piye kabare lur, kowe arep nandi?")).toBe("javanese");
  });

  test("detects mixed Javanese output for rewrite", () => {
    expect(
      detectReplyLanguage(
        "sori bro, sing duwe nomer iki isih durung iso dibales mergo repot",
      ),
    ).toBe("javanese");
  });
});
