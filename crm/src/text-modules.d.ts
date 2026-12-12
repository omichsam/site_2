// Text files bundled by Wrangler (see [[rules]] in wrangler.toml).
declare module '*.md' {
  const text: string
  export default text
}
