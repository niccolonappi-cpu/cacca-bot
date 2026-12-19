// Readable errors instead of a stack trace (photos already scored stay saved: just run the command again).
function printFatal(err: unknown) {
  console.error(`\n❌ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}

process.on("uncaughtException", printFatal);
process.on("unhandledRejection", printFatal);
