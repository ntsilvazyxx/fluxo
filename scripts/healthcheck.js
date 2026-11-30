const port = Number(process.env.PORT ?? 3001);
const url = `http://127.0.0.1:${port}/api/v1/health`;

try {
  const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) {
    process.exit(1);
  }
  process.exit(0);
} catch {
  process.exit(1);
}
