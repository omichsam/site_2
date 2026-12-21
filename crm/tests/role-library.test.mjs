// The built-in role library (no AI key): suggestions follow the vacancy as drafted.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// The Worker's source imports its neighbours without an extension (the bundler finds them); Node needs one.
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (err) {
      if (spec.startsWith('.') && !/\.\w+$/.test(spec)) return next(`${spec}.ts`, ctx)
      throw err
    }
  },
})
const { familyOf, libraryDescribe } = await import('../src/role-library.ts')

const graduate = `This is a structured 12-month development programme designed to give fresh graduates hands-on experience, mentorship, and exposure across our business.

Trainees will:

Learn our culture, values, and ways of working from the outset.
Be paired with a dedicated mentor and line manager.
Work on real projects with real responsibility.

To qualify, you must:
Have graduated between January 2026 and December 2026
Hold a Diploma/Bachelor's degree from a recognised institution in any field of study

How to Apply:
Send the following to recruitment@meghamarketing.com
Your CV`

test('the title decides the kind of job; a graduate programme is not an HR job', () => {
  assert.equal(familyOf('Graduate Trainees (All Disciplines)', graduate)?.key, 'trainee')
  assert.equal(familyOf('HR Graduate Trainee')?.key, 'hr')
  assert.equal(familyOf('HR Graduate Trainee')?.experience, 'No prior full-time work experience is needed.')
  assert.equal(familyOf('Payroll Officer')?.key, 'payroll')
})

test('the text counts only when it clearly names one kind of job', () => {
  // One mention, in an email address or in passing, is not enough.
  assert.equal(familyOf('Operations Lead', 'Apply to recruitment@example.com'), null)
  assert.equal(familyOf('Operations Lead', 'You will help recruitment now and then.'), null)
  assert.equal(familyOf('Operations Lead', 'Run payroll each month. Check payroll reports. Fix payroll errors.')?.key, 'payroll')
})

test('describe keeps the draft: its lists become responsibilities and qualifications, its opening the description', () => {
  const r = libraryDescribe({ title: 'Graduate Trainees (All Disciplines)', description: graduate })
  assert.equal(r.matched, 'trainee')
  assert.deepEqual(r.responsibilities, [
    'Learn our culture, values, and ways of working from the outset.',
    'Be paired with a dedicated mentor and line manager.',
    'Work on real projects with real responsibility.',
  ])
  assert.deepEqual(r.qualifications, [
    'Have graduated between January 2026 and December 2026',
    "Hold a Diploma/Bachelor's degree from a recognised institution in any field of study",
  ])
  assert.match(r.description, /^This is a structured 12-month development programme/)
  assert.doesNotMatch(JSON.stringify(r), /HR|human resource|labour law|recruitment from job posting/i)
  assert.equal(r.experience, 'No prior full-time work experience is needed.')
})

test('describe keeps lists already filled in, and fills only what is missing', () => {
  const r = libraryDescribe({ title: 'Payroll Officer', responsibilities: 'Pay 40 staff on time\nFile PAYE', description: '' })
  assert.deepEqual(r.responsibilities, ['Pay 40 staff on time', 'File PAYE'])
  assert.match(r.qualifications.join(' '), /Accounting|CPA/)
  assert.match(r.description, /^In this role you will pay 40 staff on time and file PAYE\./)
})

test('an unknown job gets general wording, not another profession', () => {
  const r = libraryDescribe({ title: 'Fleet Coordinator', description: '' })
  assert.equal(r.matched, null)
  assert.doesNotMatch(JSON.stringify(r), /HR|payroll|software/i)
})

test('a profession in a trainee title keeps the profession, at a trainee level, with no employment type guessed', async () => {
  const f = familyOf('Accounts Graduate Trainee')
  assert.equal(f.key, 'accounts')
  assert.equal(f.experience, 'No prior full-time work experience is needed.')
  assert.equal(familyOf('Graduate Trainee').employmentType, '')
  const { librarySuggest } = await import('../src/role-library.ts')
  assert.equal(librarySuggest('Graduate Trainee').employmentType, '')
})

test('headings such as "As a trainee, you will:" and "Who can apply?" are found', () => {
  const r = libraryDescribe({ title: 'Graduate Trainee', description: 'Our programme.\n\nAs a trainee, you will:\nShadow the sales team\nRun one project\n\nWho can apply?\nGraduates of 2026\nAny discipline' })
  assert.deepEqual(r.responsibilities, ['Shadow the sales team', 'Run one project'])
  assert.deepEqual(r.qualifications, ['Graduates of 2026', 'Any discipline'])
  assert.equal(r.description, 'Our programme.')
})

test('items already listed and items in the text are both kept, once each', () => {
  const r = libraryDescribe({ title: 'Graduate Trainee', responsibilities: 'Run one project', description: 'Intro.\n\nTrainees will:\nRun one project.\nShadow the sales team' })
  assert.deepEqual(r.responsibilities, ['Run one project', 'Shadow the sales team'])
})
