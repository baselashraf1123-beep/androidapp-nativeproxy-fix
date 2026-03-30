Title: Defensive handling for SecurityException in NativeModulesProxy#getConstants()

Summary
-------
Some exported unimodules attempt to register screen-capture observers or
perform platform operations that require privileged permissions. When such a
module throws a SecurityException during initialization, it causes the app to
crash at startup. This patch adds defensive handling in
`NativeModulesProxy#getConstants()` to catch `SecurityException` and other
unexpected exceptions, log them, and return an empty fallback constants map so
the JS app can continue running.

Why this change
---------------
- Prevents a native `SecurityException` from taking down the whole React
  Native application during initialization.
- Improves robustness for third-party apps that don't hold certain platform
  permissions.

What I changed
--------------
- Wrapped unimodule initialization in a try/catch that catches `SecurityException`
  and generic `Exception`.
- On error, the method logs a warning/error and returns a cached empty fallback
  constants map.

Reproduction steps
------------------
1. Install an app with expo-modules-core and a module that registers screen-capture observers.
2. Run the app without the required capture permissions.
3. Observe an app crash during JS initialization (SecurityException stacktrace).

Testing performed
-----------------
- Applied the change locally in the test project and verified:
  - Gradle `installDebug` completed and APK installed on device.
  - Metro served the JS bundle and app loaded without the SecurityException.
  - The app logged the defensive warning instead of crashing.

Risks & Mitigations
-------------------
- Risk: Hiding underlying module failures may mask issues that should be fixed upstream.
  Mitigation: The code logs warnings/errors to aid diagnosis; this is a defensive
  fallback to preserve app availability.

Suggested reviewers
-------------------
- `expo-modules-core` maintainers
- Module authors that may register sensitive observers (e.g., screen-capture)

Backport
--------
Recommend backport to the latest stable `expo-modules-core` branches supporting
SDKs where this issue affects third-party apps.
