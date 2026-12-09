export const REFRESH_COOKIE_NAME = 'seaf_refresh';
export const refreshCookieName = (config) => config.hml ? 'seaf_hml_refresh' : REFRESH_COOKIE_NAME;

const getSameSite = (config) => (config.nodeEnv !== 'production' && config.cookieSecure ? 'none' : 'strict');

export const refreshCookieOptions = (config, absoluteExpiresAt) => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: getSameSite(config),
  path: '/api/v1/auth',
  maxAge: Math.max(0, Math.floor((absoluteExpiresAt - Date.now()) / 1000)) * 1000,
});

export const clearRefreshCookieOptions = (config) => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: getSameSite(config),
  path: '/api/v1/auth',
});
