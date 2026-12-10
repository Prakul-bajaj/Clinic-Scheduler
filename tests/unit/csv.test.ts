import { describe, expect, it } from "vitest";
import { csvCell, csvRow } from "@/lib/csv";

describe("csv escaping", () => {
  it.each(["=SUM(A1:A9)", "+1+1", "-2+3", "@cmd", "\t=1", "\r=1"])("neutralises formula starter %j", (v) => {
    expect(csvCell(v).replace(/^"/, "")[0]).toBe("'");
  });
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });
  it("leaves ordinary text and null alone", () => {
    expect(csvCell("Dr. Mehta")).toBe("Dr. Mehta");
    expect(csvCell(null)).toBe("");
    expect(csvRow(["a", "=b"])).toBe("a,'=b\r\n");
  });
});
