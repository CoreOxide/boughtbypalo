import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { BASE_SECURITY_HEADERS, normalizePath } from "./lib/security.js";
import { handleBadge } from "./routes/badge.js";
import { handleOg } from "./routes/og.js";
import { handleStatus } from "./routes/status.js";

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = (event.requestContext?.http?.method ?? "").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return {
      statusCode: 405,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        Allow: "GET, HEAD",
      },
      body: JSON.stringify({ error: "Method Not Allowed" }),
    };
  }

  const isHead = method === "HEAD";
  const rawPath = normalizePath(event.rawPath ?? "/");
  const query = event.queryStringParameters ?? {};

  try {
    if (rawPath === "/api/og") {
      return await handleOg(query, isHead);
    }
    if (rawPath === "/api/badge.svg") {
      return handleBadge(isHead);
    }
    if (rawPath === "/api/status.json") {
      return handleStatus(isHead);
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        msg: "api_error",
        requestId: event.requestContext?.requestId ?? "unknown",
        path: rawPath,
        errorName: err instanceof Error ? err.name : "Error",
      }),
    );
    return {
      statusCode: 500,
      headers: {
        ...BASE_SECURITY_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
      body: isHead ? "" : JSON.stringify({ error: "Internal Server Error" }),
    };
  }

  return {
    statusCode: 404,
    headers: {
      ...BASE_SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
    body: isHead ? "" : JSON.stringify({ error: "Not Found — probably renamed to Cortex Cloud." }),
  };
}
