// Isolate loading from application requests. Only GLib evaluates the script.
const url = new URL(process.argv[2]);
if (!["https:", "http:"].includes(url.protocol)) process.exit(1);
const result = await fetch(url, {
  redirect: "error",
  signal: AbortSignal.timeout(6000),
});
if (!result.ok) process.exit(1);
let bytes = 0;
for await (const chunk of result.body) {
  bytes += chunk.byteLength;
  if (bytes > 1048576) process.exit(1);
  process.stdout.write(chunk);
}
