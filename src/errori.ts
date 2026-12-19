// Readable errors instead of a stack trace (photos already scored stay saved: just run the command again).
process.on("uncaughtException", (err) => {
  console.error(`\n❌ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
