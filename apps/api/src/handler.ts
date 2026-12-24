import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { handleBadge } from "./routes/badge.js";
import { handleOg } from "./routes/og.js";
import { handleStatus } from "./routes/status.js";

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    return {
      statusCode: 405,
      headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET, HEAD" },
      body: JSON.stringify({ error: "Method Not Allowed" }),
    };
  }

  const isHead = method === "HEAD";
  const rawPath = (event.rawPath ?? "/").replace(/\/+$/, "") || "/";
  const query = event.queryStringParameters ?? {};

  if (rawPath === "/api/og") {
    return handleOg(query, isHead);
  }
  if (rawPath === "/api/badge.svg") {
    return handleBadge(isHead);
  }
  if (rawPath === "/api/status.json") {
    return handleStatus(isHead);
  }

  return {
    statusCode: 404,
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ error: "Not Found — probably renamed to Cortex Cloud." }),
  };
}
