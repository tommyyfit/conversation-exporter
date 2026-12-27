(function (root, factory) {
  const request = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = request;
  root.TOMMYYPageRequest = request;
})(globalThis, function () {
  'use strict';

  // This function is injected into the ChatGPT MAIN world with chrome.scripting.
  // Keep it self-contained: Chrome serializes the function body for execution.
  return async function tommyyPageRequest(path, route, projectId) {
    try {
      const sessionResponse = await fetch(`${location.origin}/api/auth/session`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(30000)
      });
      if (!sessionResponse.ok) {
        return { ok: false, status: sessionResponse.status, error: `ChatGPT session request failed (HTTP ${sessionResponse.status}).` };
      }

      const session = await sessionResponse.json();
      const accessToken = session?.accessToken || session?.access_token;
      if (!accessToken) return { ok: false, error: 'The current ChatGPT session did not provide an access token.' };

      let accountId = String(
        session?.account?.id || session?.accountId || session?.account_id ||
        session?.user?.account_id || session?.user?.accountId || ''
      );
      if (!accountId) {
        try {
          const segment = String(accessToken).split('.')[1];
          const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
          const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
          const binary = atob(padded);
          const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
          const claims = JSON.parse(new TextDecoder().decode(bytes));
          accountId = String(claims['https://api.openai.com/auth']?.chatgpt_account_id || claims.chatgpt_account_id || '');
        } catch { /* account ID header is optional */ }
      }

      let deviceId = '';
      try {
        const prefix = 'oai-did=';
        const cookie = String(document.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith(prefix));
        if (cookie) deviceId = decodeURIComponent(cookie.slice(prefix.length));
      } catch { /* device ID is optional */ }

      const headers = {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'OAI-Language': navigator.language || 'en-US',
        'X-OpenAI-Target-Path': path,
        'X-OpenAI-Target-Route': route
      };
      if (accountId) headers['ChatGPT-Account-ID'] = accountId;
      if (deviceId) headers['oai-device-id'] = deviceId;
      if (projectId) headers['chatgpt-project-id'] = projectId;

      const response = await fetch(`${location.origin}${path}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        redirect: 'follow',
        headers,
        signal: AbortSignal.timeout(45000)
      });

      const rawText = await response.text();
      let body = null;
      try { body = rawText ? JSON.parse(rawText) : null; }
      catch {
        return {
          ok: false,
          status: response.status,
          error: `ChatGPT returned a non-JSON response for ${path}.`,
          retryAfter: response.headers.get('Retry-After') || ''
        };
      }

      if (!response.ok) {
        let detail = '';
        if (body && typeof body === 'object') {
          detail = String(body.detail || body.message || body.error || '').slice(0, 250);
        }
        return {
          ok: false,
          status: response.status,
          error: `HTTP ${response.status} from ${path}${detail ? ` — ${detail}` : ''}`,
          retryAfter: response.headers.get('Retry-After') || ''
        };
      }

      // The session token is deliberately not returned to the extension.
      return { ok: true, body };
    } catch (error) {
      return { ok: false, error: `Request failed inside the signed-in ChatGPT tab: ${error?.message || String(error)}` };
    }
  };
});
