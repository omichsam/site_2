/// <reference types="vite/client" />

declare const __APP_VERSION__: string
/** Which lists the portal has published (vite.config.ts). The build replaces each with true or false, so
 *  the built-in list it stands in for is left out of the website's script. */
declare const __PUBLISHED__: { services: boolean; pillars: boolean; industries: boolean }

interface ImportMetaEnv {
  /** Address of the Avenyra CRM Worker (crm/). When set, the Contact form posts there instead of opening an email draft. */
  readonly VITE_CRM_API?: string
  /** Optional Cloudflare Turnstile site key for the Contact form's spam check. */
  readonly VITE_TURNSTILE_SITEKEY?: string
}
