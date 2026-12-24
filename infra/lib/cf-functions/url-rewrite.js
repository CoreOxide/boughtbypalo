function handler(event) {
  var req = event.request;
  var host = req.headers && req.headers.host && req.headers.host.value;

  if (host && host.startsWith("www.")) {
    var target = host.slice(4);
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: {
        location: { value: "https://" + target + req.uri },
      },
    };
  }

  var uri = req.uri;
  if (uri.startsWith("/api/")) {
    return req;
  }

  if (uri.endsWith("/")) {
    req.uri += "index.html";
  } else if (!uri.includes(".")) {
    req.uri += "/index.html";
  }

  return req;
}
