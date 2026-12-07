# Repository instructions

- You may commit changes to this repository and push them to GitHub without asking for routine approval.
- Stage only files needed for the task. Before committing, review the staged file list with `git diff --cached --name-status` and the contents with `git diff --cached`.
- Never commit or push sensitive information, including patient records, identifying screenshots, credentials, tokens, private keys, or secrets in configuration files.
- Keep unnecessary files out of commits, including `node_modules/`, local databases, Next.js build output, test reports, and logs. Use synthetic data for committed fixtures and placeholders in `.env.example`.
- Before pushing, verify the GitHub remote and target branch. Check all outgoing commits for sensitive information, including files deleted in later commits.
