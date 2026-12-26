function badRequest() {
  return {
    statusCode: 400,
    statusDescription: "Bad Request",
    headers: {
      "cache-control": { value: "no-store" },
      "x-content-type-options": { value: "nosniff" },
      "content-type": { value: "application/json; charset=utf-8" },
    },
    body: '{"error":"Bad Request"}',
  };
}

function safeDecode(raw) {
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "));
  } catch (e) {
    return null;
  }
}

function cleanText(value, maxLen) {
  return value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function serializeQuerystring(qsObj) {
  if (!qsObj) return "";
  var keys = Object.keys(qsObj).sort();
  if (keys.length === 0) return "";
  var parts = [];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var entry = qsObj[k];
    if (!entry || typeof entry.value !== "string") continue;
    parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(entry.value));
  }
  return parts.length > 0 ? "?" + parts.join("&") : "";
}

function handler(event) {
  var req = event.request;
  var host = ((req.headers && req.headers.host && req.headers.host.value) || "").toLowerCase();

  var wwwMatch = /^www\.([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(host);
  if (wwwMatch) {
    var safePath = "/" + req.uri.replace(/^\/+/, "");
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: {
        location: { value: "https://" + wwwMatch[1] + safePath + serializeQuerystring(req.querystring) },
        "strict-transport-security": { value: "max-age=63072000; includeSubDomains; preload" },
        "x-content-type-options": { value: "nosniff" },
        "cache-control": { value: "public, max-age=86400" },
      },
    };
  }

  var qs = req.querystring || {};
  var allowlist = ["brand", "price", "prob", "startup"];
  var normalized = {};

  for (var i = 0; i < allowlist.length; i++) {
    var key = allowlist[i];
    var entry = qs[key];
    if (!entry) continue;
    var raw = typeof entry.value === "string" ? entry.value : "";
    if (entry.multiValue && entry.multiValue.length > 0 && typeof entry.multiValue[0].value === "string") {
      raw = entry.multiValue[0].value;
    }
    if (raw.length > 256) {
      return badRequest();
    }
    var decoded = safeDecode(raw);
    if (decoded === null) {
      return badRequest();
    }

    if (key === "startup" || key === "brand") {
      var text = cleanText(decoded, 48);
      if (text) {
        normalized[key] = { value: text };
      }
    } else if (key === "price") {
      var trimmedPrice = decoded.trim().slice(0, 16);
      if (/^~?\$?\d{1,4}(?:\.\d{1,2})?[MBT]?$/i.test(trimmedPrice)) {
        normalized[key] = { value: trimmedPrice };
      }
    } else if (key === "prob") {
      var trimmedProb = decoded.trim().slice(0, 16);
      if (/^\d{1,3}(?:\.\d{1,2})?$/.test(trimmedProb)) {
        var clamped = Math.min(99.9, Math.max(78.4, Number(trimmedProb))).toFixed(1);
        normalized[key] = { value: clamped };
      }
    }
  }

  req.querystring = normalized;
  return req;
}
