"use strict";
// Keeps the dashboard workflow in RUNNING state.
// The actual server (port 3000 + 8081) is managed by "Start application".
console.log("[keepalive] Dashboard workflow active — app served by Start application on :8081");
process.stdin.resume();
