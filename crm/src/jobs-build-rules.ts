// When the website is rebuilt because its vacancies changed (cms.ts jobsRebuild, every minute).
// Kept apart from the database and GitHub, so it can be tested on its own (tests/jobs-build.test.mjs).

/** `built`: fingerprint of the vacancies in the last build. `seen`/`since`: a different list, and when it was
 *  first seen. `tries`/`retryAt`: builds that could not be started, and when to try again (ms). */
export interface JobsBuildState { built: string; seen?: string; since?: number; tries?: number; retryAt?: number }

const MINUTE = 60_000
/** The list must stay the same this long, so several changes in a row make one rebuild. */
export const SETTLE = 5 * MINUTE
/** And this long after any other rebuild: uploads close together are refused by the website's host. */
export const APART = 15 * MINUTE

/** What to do now: keep `state` as it is (null), save a new one, or build (with the state to save first). */
export function jobsBuildStep(state: JobsBuildState | null, now: number, list: string, lastBuildAt: number): { save: JobsBuildState | null; build: boolean } {
  // First run: the website was just deployed with this list.
  if (!state) return { save: { built: list }, build: false }
  if (list === state.built) return { save: state.seen ? { built: list } : null, build: false }
  if (list !== state.seen) return { save: { built: state.built, seen: list, since: now }, build: false }
  if (now - (state.since ?? now) < SETTLE || now - lastBuildAt < APART || now < (state.retryAt ?? 0)) return { save: null, build: false }
  return { save: { built: list }, build: true }
}

/** After a build that could not be started: the list still waits, tried again after 1, 4, 16 and then every 24 hours. */
export function jobsBuildFailed(before: JobsBuildState, now: number): JobsBuildState {
  const tries = (before.tries ?? 0) + 1
  return { ...before, tries, retryAt: now + Math.min(24, 4 ** (tries - 1)) * 60 * MINUTE }
}
