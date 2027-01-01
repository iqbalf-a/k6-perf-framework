# Users and roles

One dashboard can be shared by a whole team. Everyone signs in with their own account, everyone sees the running test, and admins decide who may do what.

As long as there are no users, sign-in is off and the dashboard is open, as for a single user.

## Enabling sign-in

1. On the computer running the dashboard, open `http://localhost:3000/users` (the user icon at the top right).
2. Enter a name, username, and password for the first admin.
3. Click **Enable sign-in**. From then on everyone has to sign in.

The first admin can only be created from that computer, so nobody else on the network can get there first.

## Adding people

Click your initials at the top right, then **Manage users** and **Add user**. The dashboard creates a temporary password that is shown only once. Give it to the person together with the dashboard address, e.g. `http://10.0.0.5:3000`. They are asked to set their own password the first time they sign in.

## Roles

| | Admin | Tester | Viewer |
|---|---|---|---|
| View the running test and results | Yes | Yes | Yes |
| Create scripts, CSV data, and scenarios | Yes | Yes | No |
| Run tests and test scripts | Yes | Yes | No |
| Stop tests, cancel queued and scheduled tests | Anyone's | Their own | No |
| Delete test results | Anyone's | Their own | No |
| Manage users, notifications, and how many results to keep | Yes | No | No |

Logs of tests started with **Debug requests** are not shown to Viewers, because they may contain passwords and tokens.

::: tip
k6 runs scripts on the dashboard computer, and they can read files there. Only give the Tester role to people you trust.
:::

## Working together

- **The running test** appears in everyone's top bar with the name of the person who started it. Click it to follow the figures.
- **One test at a time.** Two simultaneous tests on one computer would distort each other's figures. If a test is already running, yours joins the [queue](./running-tests) and starts by itself when its turn comes.
- **People online** and the screen they have open are listed in the account menu.
- **Opening the same file.** The status bar shows who else has it open. Changes saved by others appear right away; if you are editing, you are asked before their version is overwritten.
- **Test results** record who ran them.

## Changing accounts

On the Users page, admins can change names and roles, turn off **Can sign in**, issue a new temporary password, or delete an account. Everything takes effect immediately, including for people who have the dashboard open. At least one active admin always remains.

Change your own password in the account menu. Other devices using the same account have to sign in again. A sign-in lasts 7 days.

## State of the computer

The Users page also shows the CPU, memory, free disk space, and uptime of the dashboard. k6 runs on the same computer, so when its CPU or memory is nearly exhausted, response times may be recorded slower than they really are. Only admins can see this; before sign-in is enabled, only the dashboard computer can.

## Forgotten password

Ask an admin to **Reset password**. If the only admin forgot theirs, run this on the dashboard computer:

```bat
node dashboard\reset-password.js username
```

## Good to know

- Accounts are stored in `.studio/users.json`, which is not committed. Passwords are stored as hashes. Deleting that file turns off sign-in and removes all accounts.
- After 5 wrong passwords, that username has to wait 1 minute on the same computer.
- The dashboard uses plain HTTP, so passwords cross the network unencrypted. Use it only on a trusted network, and do not reuse a password from another account.
- Tests started with `k6perf run` in a terminal are not visible here until their CSV appears in Analysis.
