// Startup file for cPanel "Setup Node.js App" (Phusion Passenger).
// Passenger loads the startup file with require(), which can't load an ES module directly on older Node
// versions, so this small CommonJS file loads the real server (server.js) instead.
import("./server.js").catch((err) => {
  console.error("HackCheck failed to start:", err);
  process.exit(1);
});
