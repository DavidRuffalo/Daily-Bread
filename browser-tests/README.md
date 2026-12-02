# Browser smoke checks

Run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd ci --prefix browser-tests
npm.cmd exec --prefix browser-tests -- playwright-core install chromium
npm.cmd test --prefix browser-tests
```

The runner builds the app with fixture settings, starts a loopback preview
at the app’s configured base path, and closes it afterward. It checks that
sign-in returns to the intended group after viewing Forgot password. It
checks password recovery through a reload and a simulated password change, then
walks through accepting an invitation and posting a group check-in at
320px. All Auth and data responses come from fixtures in the test.

The test also verifies group roster, rename, and leave actions. Weekly
coverage includes enabling and canceling a pending schedule, preserving a
draft after a changed question, and seeing the saved week in history.

To use an installed Chromium browser, set `DAILY_BREAD_TEST_BROWSER_PATH`
to its executable and skip the browser installation command. On macOS
or Linux use `npm` in place of `npm.cmd`.
