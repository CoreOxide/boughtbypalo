function serializeQuerystring(qsObj) {
  if (!qsObj) return "";
  var keys = Object.keys(qsObj);
  if (keys.length === 0) return "";
  var parts = [];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var entry = qsObj[k];
    if (!entry) continue;
    if (entry.multiValue) {
      for (var j = 0; j < entry.multiValue.length; j++) {
        parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(entry.multiValue[j].value));
      }
    } else if (typeof entry.value === "string") {
      parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(entry.value));
    }
  }
  return parts.length > 0 ? "?" + parts.join("&") : "";
}

function handler(event) {
  var req = event.request;
  var host = ((req.headers && req.headers.host && req.headers.host.value) || "").toLowerCase();

  var wwwMatch = /^www\.([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(host);
  if (wwwMatch) {
    var safePath = "/" + req.uri.replace(/^\/+/, "");
    var qs = serializeQuerystring(req.querystring);
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: {
        location: { value: "https://" + wwwMatch[1] + safePath + qs },
        "strict-transport-security": { value: "max-age=63072000; includeSubDomains; preload" },
        "x-content-type-options": { value: "nosniff" },
        "cache-control": { value: "public, max-age=86400" },
      },
    };
  }

  if (/(?:^|\/)\.\.(?:\/|$)|\\|%2e%2e|%5c/i.test(req.uri)) {
    return {
      statusCode: 400,
      statusDescription: "Bad Request",
      headers: {
        "cache-control": { value: "no-store" },
        "x-content-type-options": { value: "nosniff" },
        "content-type": { value: "text/plain; charset=utf-8" },
      },
      body: "Bad Request",
    };
  }

  var uri = req.uri.replace(/\/{2,}/g, "/");
  req.uri = uri;

  if (uri.startsWith("/api/")) {
    return req;
  }

  if (uri.endsWith("/")) {
    req.uri = uri + "index.html";
  } else {
    var lastSegment = uri.slice(uri.lastIndexOf("/") + 1);
    if (lastSegment.indexOf(".") === -1) {
      req.uri = uri + "/index.html";
    }
  }

  return req;
}
