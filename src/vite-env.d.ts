/// <reference types="vite/client" />

declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** Address of the Avenyra CRM Worker (crm/). When set, the Contact form posts there instead of opening an email draft. */
  readonly VITE_CRM_API?: string
  /** Optional Cloudflare Turnstile site key for the Contact form's spam check. */
  readonly VITE_TURNSTILE_SITEKEY?: string
}
