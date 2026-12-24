import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { describe, expect, it } from "vitest";
import { handler } from "../handler.js";
import { sanitizeParam } from "../routes/og.js";

function makeEvent(
  rawPath: string,
  method = "GET",
  queryStringParameters?: Record<string, string>,
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath,
    rawQueryString: "",
    headers: {},
    queryStringParameters,
    requestContext: {
      accountId: "000000000000",
      apiId: "test",
      domainName: "example.lambda-url.us-east-1.on.aws",
      domainPrefix: "example",
      http: {
        method,
        path: rawPath,
        protocol: "HTTP/1.1",
        sourceIp: "127.0.0.1",
        userAgent: "vitest",
      },
      requestId: "req-1",
      routeKey: "$default",
      stage: "$default",
      time: "",
      timeEpoch: Date.now(),
    },
    isBase64Encoded: false,
  };
}

describe("@boughtbypalo/api", () => {
  it("sanitizes control characters, angle brackets, and length", () => {
    const cleaned = sanitizeParam("  <script>alert\u0000(1)</script> " + "A".repeat(60), "Fallback", 48);
    expect(cleaned).not.toContain("<");
    expect(cleaned).not.toContain(">");
    expect(cleaned.length).toBeLessThanOrEqual(48);
  });

  it("renders a valid >5KB PNG for /api/og with long CloudFront cache headers", async () => {
    const res = await handler(
      makeEvent("/api/og", "GET", {
        startup: "TestShield <AI>",
        brand: "Prisma AIRS TestShield",
        price: "$750M",
        prob: "150",
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.isBase64Encoded).toBe(true);
    expect(res.headers?.["Content-Type"]).toBe("image/png");
    expect(res.headers?.["Cache-Control"]).toContain("s-maxage=604800");
    const buf = Buffer.from(res.body ?? "", "base64");
    expect(buf.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(buf.byteLength).toBeGreaterThan(5000);
  });

  it("returns valid SVG badge for /api/badge.svg", async () => {
    const res = await handler(makeEvent("/api/badge.svg"));
    expect(res.statusCode).toBe(200);
    expect(res.headers?.["Content-Type"]).toContain("image/svg+xml");
    expect(res.headers?.["Cache-Control"]).toContain("s-maxage=300");
    expect(res.body).toContain("<svg");
    expect(res.body).toContain("days since PANW acquisition");
  });

  it("returns JSON status with CORS for /api/status.json", async () => {
    const res = await handler(makeEvent("/api/status.json"));
    expect(res.statusCode).toBe(200);
    expect(res.headers?.["Access-Control-Allow-Origin"]).toBe("*");
    const parsed = JSON.parse(res.body ?? "{}");
    expect(parsed.totalDeals).toBe(33);
    expect(parsed.latestDeal.slug).toBe("terra-security");
  });

  it("rejects non-GET/HEAD methods with 405 and unknown paths with 404", async () => {
    expect((await handler(makeEvent("/api/status.json", "POST"))).statusCode).toBe(405);
    expect((await handler(makeEvent("/api/unknown", "GET"))).statusCode).toBe(404);
  });
});
