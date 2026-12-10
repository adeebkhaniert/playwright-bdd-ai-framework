// AI services are sometimes busy (HTTP 429 "too many requests" or 503 "unavailable").
// Wait a little and try again, up to 4 times, before giving up with the service's own message.
export async function withRetries(service: string, call: () => Promise<Response>): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const res = await call();
    const text = await res.text();
    let data: any;
    try { data = JSON.parse(text); } catch { data = { error: { message: text.slice(0, 300) } }; }
    if (res.ok) return data;
    const message = data.error?.message ?? data.message ?? `HTTP ${res.status}`;
    const daily = /per ?day|PerDay/i.test(message);                  // a daily limit: waiting a minute won't help
    if (![429, 500, 502, 503].includes(res.status) || attempt === 4 || daily) {
      throw Object.assign(new Error(`${service}: ${message}`), { status: res.status });
    }
    console.error(`(${service} is busy, trying again in ${attempt * 10} seconds...)`);
    await new Promise((wait) => setTimeout(wait, attempt * 10_000));
  }
}
