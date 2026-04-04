This folder contains workspace patches and helper scripts.

- `patches/expo-modules-core-1.11.14.patch` — human-readable patch note.
- `scripts/apply-patches.ps1` — Windows helper to copy patched files into node_modules.

Usage (PowerShell, project root):

  .\scripts\apply-patches.ps1

To automate: call the script from `postinstall` in `package.json`.
