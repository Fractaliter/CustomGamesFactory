const { createMatchServer } = require("./server");

const log = (...parts) => console.log(new Date().toISOString(), ...parts);

async function main() {
  const server = createMatchServer({
    key: process.env.MATCH_TICKET_KEY,
    maxRooms: Number(process.env.MATCH_MAX_ROOMS) || 200,
    log,
  });
  const port = await server.listen(Number(process.env.PORT) || 8090, process.env.HOST || "0.0.0.0");
  log("match server listens on", port);
  const report = setInterval(() => log("stats", JSON.stringify(server.stats())), 60_000);
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, async () => {
      log("closing", signal);
      clearInterval(report);
      await server.close();
      process.exit(0);
    });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
