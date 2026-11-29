-- Play review logins. Default false, so every existing person stays a field account.
ALTER TABLE users ADD COLUMN IF NOT EXISTS review_account boolean DEFAULT false NOT NULL;
