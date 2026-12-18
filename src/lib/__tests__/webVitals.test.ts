import { describe, expect, it } from "vitest";
import { bucketRoute, buildVitalProperties } from "../webVitals";

describe("webVitals (#1157)", () => {
  it("buckets dynamic segments", () => {
    expect(bucketRoute("/transactions/" + "a".repeat(64))).toBe("/transactions/:id");
    expect(bucketRoute("/bridge?x=1")).toBe("/bridge");
    expect(bucketRoute("/")).toBe("/");
  });

  it("builds properties for known metrics only", () => {
    const p = buildVitalProperties({ name: "LCP", value: 1234.6, rating: "good" }, "/bridge", "4g");
    expect(p).toMatchObject({ metric: "LCP", value: 1235, route: "/bridge", connection: "4g" });
    expect(buildVitalProperties({ name: "FID", value: 1 }, "/")).toBeNull();
  });
});
