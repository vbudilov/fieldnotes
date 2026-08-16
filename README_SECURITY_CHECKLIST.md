# Pre-Commit Security Checklist ✅

Run this checklist before every commit to ensure no sensitive data is included:

## Quick Checks

```bash
# 1. Check for API keys (should return nothing)
grep -r "sk-" --include="*.ts" --include="*.tsx" --include="*.rs" . | grep -v node_modules

# 2. Check for AWS credentials (should return nothing)
grep -r "AKIA" --include="*.ts" --include="*.tsx" --include="*.rs" . | grep -v node_modules

# 3. Check for MongoDB connections (should only show placeholders)
grep -r "mongodb+srv://" --include="*.ts" --include="*.tsx" --include="*.rs" . | grep -v node_modules

# 4. Verify .gitignore is tracking sensitive files
git check-ignore config.json notes.json .env

# 5. Check git status for untracked sensitive files
git status | grep -E "config.json|notes.json|\.env|\.pem|\.key"
```

## Manual Verification

- [ ] No actual API keys in source code (only empty strings `""`)
- [ ] No MongoDB connection strings with real credentials
- [ ] No AWS access keys or secret keys
- [ ] All sensitive data in `.gitignore`
- [ ] Data stored in user directories, not project directory
- [ ] No `.env` files committed
- [ ] No `config.json` or `notes.json` in repo

## What's in the Repository

✅ **Included (Safe):**
- Source code (`.ts`, `.tsx`, `.rs`)
- Build configuration (`package.json`, `Cargo.toml`, `vite.config.ts`)
- Documentation (`.md` files)
- Public assets (icons, images)
- `.gitignore` and security documentation

❌ **Excluded (Sensitive):**
- User data: `config.json`, `notes.json`
- Environment files: `.env`, `.env.*`
- Credentials: `*.pem`, `*.key`, `*.secrets`
- Build artifacts: `target/`, `dist/`, `node_modules/`
- Temporary files: `*.tmp`, `.claude/`

## If You Accidentally Commit Credentials

1. **Immediately rotate the exposed credentials** (delete API keys, generate new ones)
2. Remove from git history:
   ```bash
   # For the most recent commit
   git reset HEAD~1
   git add .
   git commit -m "Your message"
   
   # For older commits (use with caution)
   git filter-branch --tree-filter 'rm -f config.json' HEAD
   ```
3. Force push (if already pushed): `git push --force`
4. Update credentials with your provider

## Secure Defaults

All default settings use **empty strings** for credentials:
- Direct API keys: `""`
- Bedrock API keys: `""`
- MongoDB connection string: `""`

Users must configure these in the Settings UI, and they are stored in:
- **macOS/Linux**: `~/.local/share/smart-notepad/config.json`
- **Windows**: `%APPDATA%\smart-notepad\config.json`

## Testing Locally

Before committing, test that the app works without credentials:
1. Delete your local config: `rm -rf ~/.local/share/smart-notepad/`
2. Run the app: `npm run tauri dev`
3. Verify the app starts without errors
4. Verify Settings shows empty fields
5. Configure credentials via UI (not code)

---

✅ **This repository is safe to commit to GitHub**

All sensitive data is stored outside the project directory and properly ignored by git.
