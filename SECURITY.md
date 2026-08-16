# Security & Privacy

## Data Storage

### Local Storage
All sensitive data (notes, API keys, settings) is stored in your **OS-specific user data directory**, NOT in the project directory:

- **macOS**: `~/Library/Application Support/smart-notepad/`
- **Linux**: `~/.local/share/smart-notepad/`
- **Windows**: `%APPDATA%\smart-notepad\`

Files stored:
- `notes.json` - Your notes and hierarchical tree
- `config.json` - App configuration including API keys

### MongoDB (Optional)
If you enable MongoDB storage, notes are synced to your configured MongoDB Atlas cluster. API keys are still stored locally only.

## API Keys & Credentials

### Storage
- All API keys are stored **locally on your machine** in `config.json`
- Keys are **never** sent to any third-party except the AI provider you configure
- Keys are **not** included in the project repository

### Supported Authentication Methods

**Direct API:**
- Anthropic Claude API key
- OpenAI API key
- xAI (Grok) API key

**AWS Bedrock:**
- Bedrock API Key (Bearer token)
- IAM Credentials (Access Key ID + Secret Access Key)

## What Gets Sent to AI Providers

When you enable AI analysis:
- **Your note content** is sent to the configured AI provider (Anthropic, OpenAI, xAI, or AWS Bedrock)
- No other personal information is sent
- Notes are sent only when:
  - You stop typing for 2 seconds (auto-analysis)
  - You click "Test Connection" in settings

## Security Best Practices

### For Development
1. **Never commit credentials** to version control
2. Use `.env` files for development (already in `.gitignore`)
3. Rotate API keys if accidentally exposed

### For Users
1. **Protect your config.json** - it contains API keys
2. **Use read-only MongoDB credentials** if possible
3. **Enable 2FA** on your AI provider accounts
4. **Rotate keys regularly** if using shared machines

## Reporting Security Issues

If you discover a security vulnerability, please email the maintainer directly instead of opening a public issue.

## What's Safe to Commit

✅ **Safe:**
- Source code
- Configuration files without credentials (e.g., `package.json`, `Cargo.toml`)
- Documentation
- UI assets

❌ **Never commit:**
- `config.json` (contains API keys)
- `notes.json` (contains your data)
- `.env` files
- Any file with actual credentials

## Audit Trail

The project has been audited for:
- ✅ No hardcoded credentials in source code
- ✅ Sensitive data stored outside project directory
- ✅ Proper .gitignore configuration
- ✅ Credentials only sent to configured AI providers
- ✅ No telemetry or tracking

Last security audit: 2026-08-12
