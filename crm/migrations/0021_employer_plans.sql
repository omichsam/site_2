-- Employer subscriptions: which portal tools a client company has (Companies → company → Client portal).
-- plan: a key from settings.employerPlans. plan_until: paid until (YYYY-MM-DD); after it, the free plan applies.
-- plan_features: JSON of per-company switches that override the plan, e.g. {"messages": true}.
-- plan_seats: overrides the plan's number of people.
ALTER TABLE companies ADD COLUMN plan TEXT NOT NULL DEFAULT 'starter';
ALTER TABLE companies ADD COLUMN plan_until TEXT;
ALTER TABLE companies ADD COLUMN plan_features TEXT;
ALTER TABLE companies ADD COLUMN plan_seats INTEGER;
ALTER TABLE companies ADD COLUMN plan_note TEXT;
