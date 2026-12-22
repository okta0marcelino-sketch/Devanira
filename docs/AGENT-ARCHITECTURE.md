# Agent architecture

```
request → API → tasks (PostgreSQL queue) → worker ─┬─ local tool → validated file
                                                   └─ Kilatin gateway → answer check → file
```

1. The API validates and stores the request. The queue refuses more than 100 waiting tasks.
2. The worker leases one task for 100 seconds. If it dies, another run takes over.
3. Rules, not a model, choose a local tool. Anything else goes to the gateway when the owner has turned it on.
4. The gateway picks a model, reserves the worst case, sends once, then settles or keeps the hold. A server error, timeout or missing model may try the backup once.
5. The answer is stored with the list of details to check. Completion and files are saved in one transaction.

**Permissions.** The model receives text and returns text. It has no tools, network, shell, memory or credentials. Attachments are marked as data. That limits what a prompt injection can do, whatever the model decides.

## Hermes

`lib/hermes.ts` reads health, status and stops runs on a loopback server. `startRun` refuses on purpose: Hermes can make many model calls in one run, and nothing yet proves that each one passes the budget. To open it:

1. Get access to the Hermes installation and record its version and settings.
2. Give Hermes no provider key. Route its calls through a local endpoint that reserves cost per call.
3. Allow only named tools, in an isolated environment, with a limit on steps, time and money.
4. Ask the owner before any tool changes something outside the workspace.
5. Test runaway loops, cancelled runs, crashes and injected instructions.
