// Maps shared https://saibhajanstudio.s9veda.org links onto app routes.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const url = new URL(path, 'https://saibhajanstudio.s9veda.org');
    const session = url.pathname.match(/^\/s\/([^/]+)\/?$/);
    if (session) return `/presentation/${session[1]}`;
  } catch {
    // Fall through to the original path.
  }
  return path;
}
