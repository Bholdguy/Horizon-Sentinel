"use strict";
// Proxy server: owns port 8081 (preview pane) and forwards to main Express on :3000
var http = require("http");

var server = http.createServer(function(req, res) {
  var chunks = [];
  req.on("data", function(d) { chunks.push(d); });
  req.on("end", function() {
    var body = Buffer.concat(chunks);
    var opts = {
      hostname: "127.0.0.1",
      port: 3000,
      path: req.url,
      method: req.method,
      headers: Object.assign({}, req.headers, { host: "localhost" }),
    };
    var proxy = http.request(opts, function(proxyRes) {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    });
    proxy.on("error", function(err) {
      res.writeHead(502);
      res.end("Gateway error: " + err.message);
    });
    if (body.length) proxy.write(body);
    proxy.end();
  });
});

server.listen(8081, "0.0.0.0", function() {
  console.log("[dashboard] Preview proxy :8081 -> main server :3000");
});
