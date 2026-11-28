/** Copy this server-side file into the other module. Requires Node.js 20+. */
export class StockApiError extends Error {
  constructor(status, body) {
    super(body.error?.message || `DALIStock returned HTTP ${status}`);
    Object.assign(this, { status, code: body.error?.code, body });
  }
}
export class DaliStockClient {
  constructor({
    baseUrl = process.env.STOCK_API_BASE_URL,
    token = process.env.STOCK_API_TOKEN,
  } = {}) {
    if (!baseUrl || !token)
      throw new Error('Set STOCK_API_BASE_URL and STOCK_API_TOKEN on your server.');
    const url = new URL(baseUrl);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/'
    )
      throw new Error('Use an HTTP(S) server origin without credentials or a path.');
    this.baseUrl = url.origin;
    this.token = token;
  }
  async request(path, { body, retries = 2 } = {}) {
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await fetch(`${this.baseUrl}/api/integration/v1${path}`, {
          method: body ? 'POST' : 'GET',
          redirect: 'error',
          headers: {
            Authorization: `Bearer ${this.token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(8000),
        });
        const result = await response.json();
        if (!response.ok) throw new StockApiError(response.status, result);
        return result;
      } catch (error) {
        const retryable =
          !(error instanceof StockApiError) || [500, 502, 503, 504].includes(error.status);
        if (!retryable || attempt >= retries) throw error;
        // Body/event ID stays unchanged; a timeout might follow a successful commit.
        await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
      }
    }
  }
  health() {
    return this.request('/health');
  }
  branches() {
    return this.request('/branches');
  }
  products(query = {}) {
    return this.request('/products?' + new URLSearchParams(query));
  }
  inventory(query = {}) {
    return this.request('/inventory?' + new URLSearchParams(query));
  }
  movements(query = {}) {
    return this.request('/stock-movements?' + new URLSearchParams(query));
  }
  removeStock(approvedEvent) {
    return this.request('/stock-movements', { body: approvedEvent });
  }
  event(eventId) {
    return this.request('/events/' + encodeURIComponent(eventId));
  }
}
