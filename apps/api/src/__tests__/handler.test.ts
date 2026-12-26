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
  it("sanitizes control characters, BiDi overrides, combining marks, angle brackets, surrogates, and length", () => {
    const cleaned = sanitizeParam(
      "  <script>\u202Ealert\u0000\u0301(1)</script> " + "🔥".repeat(30),
      "Fallback",
      48,
    );
    expect(cleaned).not.toContain("<");
    expect(cleaned).not.toContain(">");
    expect(cleaned).not.toContain("\u202E");
    expect(cleaned).not.toContain("\u0301");
    expect(cleaned).not.toContain("🔥");
    expect(Array.from(cleaned).length).toBeLessThanOrEqual(48);

    const longFallback = sanitizeParam("", `Prisma AIRS ${"X".repeat(48)}`, 48);
    expect(Array.from(longFallback).length).toBe(48);
  });

  it("renders a valid >5KB PNG for /api/og with security and cache headers", async () => {
    const res = await handler(
      makeEvent("/api/og", "GET", {
        startup: "TestShield <AI>",
        brand: "Prisma AIRS TestShield",
        price: "$750M",
        prob: "150",
        __proto__: "pollute",
      }),
    );
    expect(res.statusCode).toBe(200);
    expect(res.isBase64Encoded).toBe(true);
    expect(res.headers?.["Content-Type"]).toBe("image/png");
    expect(res.headers?.["Cache-Control"]).toContain("s-maxage=604800");
    expect(res.headers?.["X-Content-Type-Options"]).toBe("nosniff");
    expect(res.headers?.["Content-Security-Policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers?.["Cross-Origin-Resource-Policy"]).toBe("cross-origin");
    expect(res.headers?.["X-Robots-Tag"]).toBe("noindex, nofollow");
    const buf = Buffer.from(res.body ?? "", "base64");
    expect(buf.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(buf.byteLength).toBeGreaterThan(5000);
  });

  it("returns sandboxed CSP and security headers on /api/badge.svg", async () => {
    const res = await handler(makeEvent("/api/badge.svg"));
    expect(res.statusCode).toBe(200);
    expect(res.headers?.["Content-Type"]).toContain("image/svg+xml");
    expect(res.headers?.["Cache-Control"]).toContain("s-maxage=300");
    expect(res.headers?.["Content-Security-Policy"]).toContain("sandbox");
    expect(res.headers?.["Content-Security-Policy"]).toContain("default-src 'none'");
    expect(res.headers?.["X-Content-Type-Options"]).toBe("nosniff");
    expect(res.headers?.["Strict-Transport-Security"]).toContain("includeSubDomains");
    expect(res.headers?.["Cross-Origin-Resource-Policy"]).toBe("cross-origin");
    expect(res.body).toContain("<svg");
    expect(res.body).toContain("days since PANW acquisition");
  });

  it("returns JSON status with CORS and security headers for /api/status.json", async () => {
    const res = await handler(makeEvent("/api/status.json"));
    expect(res.statusCode).toBe(200);
    expect(res.headers?.["Access-Control-Allow-Origin"]).toBe("*");
    expect(res.headers?.["X-Content-Type-Options"]).toBe("nosniff");
    expect(res.headers?.["Content-Security-Policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
    const parsed = JSON.parse(res.body ?? "{}");
    expect(parsed.totalDeals).toBe(33);
    expect(parsed.latestDeal.slug).toBe("terra-security");
  });

  it("returns empty body on HEAD across all endpoints including 404", async () => {
    for (const path of ["/api/og", "/api/badge.svg", "/api/status.json"]) {
      const res = await handler(makeEvent(path, "HEAD"));
      expect(res.statusCode).toBe(200);
      expect(res.body).toBe("");
    }
    const missing = await handler(makeEvent("/api/missing", "HEAD"));
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toBe("");
    expect(missing.headers?.["Cache-Control"]).toBe("no-store");
  });

  it("rejects non-GET/HEAD or missing methods with 405 and unknown paths with 404 + no-store", async () => {
    for (const m of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", ""]) {
      const res = await handler(makeEvent("/api/status.json", m));
      expect(res.statusCode).toBe(405);
      expect(res.headers?.["Cache-Control"]).toBe("no-store");
      expect(res.headers?.["X-Content-Type-Options"]).toBe("nosniff");
      expect(res.headers?.Allow).toBe("GET, HEAD");
    }
    const notFound = await handler(makeEvent("/api/unknown", "GET"));
    expect(notFound.statusCode).toBe(404);
    expect(notFound.headers?.["Cache-Control"]).toBe("no-store");
    expect(notFound.headers?.["X-Content-Type-Options"]).toBe("nosniff");

    const slashFlood = await handler(makeEvent("/api/status.json" + "/".repeat(4000), "GET"));
    expect(slashFlood.statusCode).toBe(200);
  });
});
