import type { BrowserContext } from '@playwright/test';
import type { PretendGoogle } from './google';

/**
 * Puts the pretend Google in a browser, at the real one's addresses. So the website's own rules about
 * which addresses it can use are tested too, and nothing ever reaches the real one.
 */
export async function pretendInBrowser(context: BrowserContext, google: PretendGoogle): Promise<void> {
  await context.route('https://accounts.google.com/**', async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname === '/gsi/client') {
      google.asked.push('GET /gsi/client');
      return route.fulfill({ contentType: 'text/javascript', body: `(${googleScript})()` });
    }
    const answer = await google.answer({ method: request.method(), url: request.url(), headers: {}, body: Buffer.alloc(0) });
    return answer ? route.fulfill(answer) : route.abort('connectionfailed');
  });
  await context.route('https://www.googleapis.com/**', async (route) => {
    const request = route.request();
    const answer = await google.answer({
      method: request.method(), url: request.url(), headers: await request.allHeaders(), body: request.postDataBuffer() ?? Buffer.alloc(0),
    });
    if (!answer) return route.abort('connectionfailed');
    const allowed = { 'access-control-allow-origin': '*', 'access-control-expose-headers': Object.keys(answer.headers).join() };
    return route.fulfill({ status: answer.status, headers: { ...answer.headers, ...allowed }, body: answer.body });
  });
}

interface Options {
  client_id: string;
  scope: string;
  prompt: string;
  login_hint?: string;
  callback: (given: object) => void;
  error_callback: (error: { type: string }) => void;
}

/** Does what Google's own script does for this app: opens a window, and passes on the answer from it. It runs in the page. */
function googleScript(): void {
  const place = 'https://accounts.google.com';
  const initTokenClient = ({ client_id, scope, prompt, login_hint, callback, error_callback }: Options) => {
    let id = '';
    let opened: Window | null = null;
    let timer = 0;
    window.addEventListener('message', ({ origin, data }) => {
      if (origin !== place) return;
      const { params } = JSON.parse(data as string);
      if (params.id !== id || params.clientId !== client_id) return;
      id = '';
      clearInterval(timer);
      callback(params.authResult);
    });
    const requestAccessToken = () => {
      id = `auth${Math.floor(Math.random() * 1e6) + 1}`;
      const redirect_uri = `storagerelay://${location.protocol.slice(0, -1)}/${location.host}?id=${id}`;
      const wanted = new URLSearchParams({
        gsiwebsdk: '3', client_id, scope, redirect_uri, response_type: 'token permission',
        ...(prompt && { prompt }), ...(login_hint && { login_hint }),
      });
      // Always the same window, so asking again brings it back to the front.
      opened = window.open(`${place}/o/oauth2/v2/auth?${wanted}`, 'g_auth_token_window', 'popup,width=500,height=600');
      if (!opened) return error_callback({ type: 'popup_failed_to_open' });
      clearInterval(timer);
      timer = window.setInterval(() => {
        if (!opened?.closed) return;
        clearInterval(timer);
        error_callback({ type: 'popup_closed' });
      }, 500);
    };
    return { requestAccessToken };
  };
  Object.assign(window, { google: { accounts: { oauth2: { initTokenClient } } } });
}
