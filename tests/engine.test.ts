import { describe, expect, it } from "vitest";
import { SCENARIOS } from "../src/engine/scenarios";

describe("workflow engine scenarios", () => {
  for (const sc of SCENARIOS) {
    it(sc.name, async () => {
      const assertions = await sc.run();
      const failed = assertions.filter((a) => !a.pass);
      expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
    });
  }
});
