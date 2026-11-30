export const REFRESH_COOKIE_NAME = 'seaf_refresh';

export const refreshCookieOptions = (config, absoluteExpiresAt) => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: Math.max(0, Math.floor((absoluteExpiresAt - Date.now()) / 1000)) * 1000,
});

export const clearRefreshCookieOptions = (config) => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: 'strict',
  path: '/api/v1/auth',
});
