// Debug lines for development builds. In a production build
// import.meta.env.DEV is false, so debug() prints nothing.
export function debug(...args: unknown[]): void {
  if (import.meta.env.DEV) {
    console.log(...args);
  }
}
