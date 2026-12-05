# PulsePlan

## Git & repository workflow (standing instructions)
- Project name: **PulsePlan**. Remote: https://github.com/nayan-kasireddi/PulsePlan (private), branch `main`.
- Inspect existing Git configuration before changing it; preserve any existing work.
- Keep `.gitignore` current *before* staging. Never commit: API keys, `.env` files, participant biometric data, downloaded datasets, local databases, dependencies, or build output.
- Commit and push each completed milestone with a clear, descriptive message.
- **Never force-push.**
- If authentication is needed, guide the user through browser login (e.g. `gh auth login --web`).
- Build instructions: follow the project build instructions the user provides.
