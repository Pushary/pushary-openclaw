# @pushary/openclaw

Approve your OpenClaw agent's risky tool calls from your phone. The call runs only after you tap Approve, and anything else blocks it.

Built for OpenClaw 2026.11.3 or later, including an always-on OpenClaw on a small VPS. The same Pushary account also covers Claude Code, Codex, Cursor and Hermes.

<p align="center">
  <img src="https://pushary.com/press/readme/agent-approval-light.png" alt="Claude Code stops before git push origin main and asks for approval on your phone, with Approve, Deny and Deny with note" width="720" />
</p>

[Try an approval in your browser, no account needed](https://pushary.com/try?utm_source=openclaw-plugin&utm_medium=plugin&utm_campaign=always-on-first-answer&utm_content=readme-demo) · [OpenClaw guide](https://pushary.com/docs/agents/guides/openclaw?utm_source=openclaw-plugin&utm_medium=plugin&utm_campaign=always-on-first-answer&utm_content=readme-setup)

## Questions this answers

- **How do I approve OpenClaw tool calls from my phone?** Run `npx -y pushary@latest setup --agents openclaw` on the machine that runs OpenClaw. Gated calls, such as `exec`, then wait for your answer on your phone.
- **What happens if I don't answer?** The call is blocked. A no, no answer, a cancelled request or an unreachable server all block it.
- **Can Pushary call me when OpenClaw waits?** Not yet. OpenClaw approvals reach you by push.
- **Is it free?** The plugin is MIT. Phone delivery needs a Pushary plan, from $9.99 a month on the web. New customers start with a 3-day trial, card required.

Phone approvals for [OpenClaw](https://openclaw.ai). Before your OpenClaw agent runs a gated tool call, Pushary asks you on your phone. The call runs only after you tap Approve. Anything else blocks it.

It is built for an OpenClaw that runs for you alone, often always on, on a small VPS. It works on the Agent and Agent Pro plans, with push approvals on your phone. Phone calls are not available for OpenClaw yet.

## What you get after you sign in

1. Sign in and pick a plan. New customers start with a 3-day trial.
2. Run `npx -y pushary@latest setup --agents openclaw` on the machine that runs OpenClaw. It installs this plugin and saves your key.
3. Before OpenClaw runs a gated tool call, the request arrives on your phone (the Pushary app for iOS and Android), on your Mac, or in the dashboard.
4. You tap Approve and the call runs. Anything else blocks it. The dashboard keeps a record of what each agent asked and what you answered.

Read the [OpenClaw guide](https://pushary.com/docs/agents/guides/openclaw?utm_source=github&utm_medium=oss-adapter&utm_campaign=pushary-openclaw&utm_content=readme) for each step, or see [OpenClaw approvals on your phone](https://pushary.com/human-in-the-loop-openclaw?utm_source=github&utm_medium=oss-adapter&utm_campaign=pushary-openclaw&utm_content=readme).

### Try denying a harmless command

Paste this into an OpenClaw session with the plugin enabled:

> Use `exec` once to run `pwd`. If I deny it, stop and tell me what happened.

Tap **Deny** on the phone. OpenClaw should report that the command was blocked. To check the allow path, send the same prompt again and tap **Approve** on the new request. The command should return the working directory.

## Plans

Each plan starts with a 3-day trial for new customers.

| Plan | Price | What you get |
| --- | --- | --- |
| [Agent](https://pushary.com/pricing?utm_source=github&utm_medium=oss-adapter&utm_campaign=pushary-openclaw&utm_content=readme) | $9.99 a month | One person and every AI agent they run. Approve, deny or answer from your phone or Mac. |
| [Agent Pro](https://pushary.com/pricing?utm_source=github&utm_medium=oss-adapter&utm_campaign=pushary-openclaw&utm_content=readme) | $19.99 a month | Everything in Agent, plus unlimited notifications, budgets and priority support. |

[Phone calls](https://pushary.com/calls?utm_source=github&utm_medium=oss-adapter&utm_campaign=pushary-openclaw&utm_content=readme) work for Claude Code, Codex, Hermes and the other agents listed there, not yet for OpenClaw.

## Install

### With the Pushary CLI (recommended)

Run the Pushary CLI on the machine that runs OpenClaw, as the user the gateway runs as:

```bash
npx -y pushary@latest setup --agents openclaw
```

Setup signs you in, saves your key in `~/.pushary/config.json`, writes this plugin to `~/.pushary/openclaw-plugin`, and runs:

```bash
openclaw plugins install ~/.pushary/openclaw-plugin --force --accept-capabilities
openclaw plugins enable pushary --accept-capabilities
```

The CLI carries the plugin itself, so `npx -y pushary@latest upgrade`, or running setup again, installs the newer copy. A running gateway picks up the plugin when the install finishes; a stopped one loads it at its next start. Check it with:

```bash
openclaw plugins inspect pushary --runtime --json
```

`typedHooks` should list `before_tool_call`. Requires OpenClaw 2026.11.3 or later and Node 24.16 or later.

If the gateway runs as another user, or as a service without that home folder, put the key in that user's `~/.openclaw/.env` and restart the gateway:

```bash
PUSHARY_API_KEY=pk_your_key
```

### From ClawHub or npm

Install [Pushary from ClawHub](https://clawhub.ai/pushary/plugins/openclaw) after reviewing the plugin's requested capabilities:

```bash
openclaw plugins install @pushary/openclaw --accept-capabilities
openclaw plugins enable pushary --accept-capabilities
openclaw plugins inspect pushary --runtime --json
```

Look for `before_tool_call` under `typedHooks`. On OpenClaw 2026.11.7, installing the npm source (`npm:@pushary/openclaw`) also requires you to review and confirm that source. The ClawHub commands above use the marketplace listing.

Then give it a key. Create one at [pushary.com/dashboard/agent/settings](https://pushary.com/dashboard/agent/settings), add `PUSHARY_API_KEY=pk_your_key` to `~/.openclaw/.env`, connect your phone on the [Connections page](https://pushary.com/dashboard/agent/connections), and restart the gateway. Until it has a key, every gated call is blocked and the reason says how to add one. `openclaw plugins update pushary` follows newer releases.

Running `pushary setup` later installs the CLI's own copy over a ClawHub or npm install. Both use the plugin id `pushary`, so only one is ever loaded.

## What it gates

- Every `exec` call.
- The `process` actions that send input to a running session: `write`, `send-keys`, `submit` and `paste`. `process send-keys` can type a command into a session that `exec` started in the background, so it asks like `exec` does. `list`, `poll`, `log`, `kill`, `clear` and `remove` do not ask.
- The actions that could switch the gate off or change OpenClaw itself: `plugins` `install`, `enable`, `disable`, `uninstall`, `reload` and `reloadAndResume`; `gateway` `update.run`; and every `openclaw` action that changes config, plugins, agents, channels or the gateway. Their read actions (`plugins` `list`, `inspect` and `search`; `gateway` `config.get` and `config.schema.lookup`; `openclaw` `status`, `config_get`, `plugin_list` and the other reads) do not ask. An action the plugin does not know asks.

- Every `automations` (also called `cron`) action except `status`, `list`, `get`, `runs` and `next_check`. A scheduled job can run a command outside `before_tool_call`, so adding, changing, running or waking one asks.
- Every `terminal` action except `read` and `list`. `terminal input` types into a shared operator terminal.
- Every `nodes` action except the reads: `status`, `describe`, `pending`, `notify`, `camera_list`, `notifications_list` and the `device_*` reads. `nodes run` runs a command on a paired machine, `approve` pairs a new one, and the camera, screen and location actions take data from it.
- Every `sessions_spawn` with `runtime: "acp"`. An ACP session runs Codex, Claude Code or another harness, whose own tool calls never reach this plugin, so starting one asks.
- A `sessions_spawn` with a `cwd` outside the agent's workspace or in its `hooks` or `.openclaw` folder, or with a `projectId`, `projectGitUrl` or `worktree`, in camelCase or snake_case. The question names the folder. OpenClaw resolves a relative `cwd` from the gateway's working folder and expands `~`, `~/` or `~\` with `OPENCLAW_HOME` when it is set, so the plugin checks those readings as well as the workspace one.
- Every `write`, `edit` or `apply_patch` into OpenClaw's own files: anything inside an OpenClaw state directory, `~/.config/openclaw` (where Linux keeps `gateway.env`), `~/.pushary`, the `.env` in the gateway's working folder, the config file set by `OPENCLAW_CONFIG_PATH`, and the launchd and systemd files OpenClaw installs for its gateway. The one exception is the agent's own workspace when it lives inside the state directory, which is OpenClaw's default (`~/.openclaw/workspace`). The workspace `hooks` and `.openclaw` folders always ask, wherever the workspace is, because OpenClaw loads code from them: hooks from `hooks`, and plugins from `.openclaw/extensions`, which it finds before the installed ones. The plugin resolves `~`, `@` references and symlinks before it decides, and lands a relative path in the agent's workspace both as OpenClaw names it and where its links lead. A path it cannot resolve asks, including one through a symbolic link whose target does not exist yet, and on macOS one under `/System/Volumes/Data`, `/.vol` or `/.nofollow`, which reach the same files by another name. A file with more than one name, a hard link, asks too, because a write changes it under every name; deleting or moving one asks as well. So does any path that is not plain: one with surrounding whitespace, a URL scheme such as `file://`, a `:` other than in a drive prefix, any of `? < > | * "`, a percent escape such as `%2F`, or an ASCII control character. OpenClaw resolves a URL differently in its default, workspace-only and sandbox setups and strips a trailing `</arg_value>>`, the other characters are not valid in a Windows file name, and a percent escape would change meaning if OpenClaw ever decoded it. A `#`, or a `%` not followed by two hex digits, is an ordinary character to OpenClaw in any path that is not a URL, so a path such as `src/C#/Program.cs` or `100%.md` is judged by where it lands, like any other. On macOS and Windows, a path asks when it, or a folder the plugin compares it with, has a character Node cannot compare the way macOS does, such as one newer than Node's Unicode tables. In a sandbox it does not map an absolute path inside the container, such as `/workspace/hooks/x.js`, to the host folder OpenClaw writes, so such a write does not ask. Writes anywhere else run without asking.

To gate more tools, list their OpenClaw tool ids. The list adds to the defaults above; it never replaces them:

```json5
{
  plugins: {
    entries: {
      pushary: {
        enabled: true,
        config: { gatedTools: ["message", "browser"] },
      },
    },
  },
}
```

Ids are read the way OpenClaw names its tools: `bash` means `exec`, `cron` means `automations` and `tool_call` means `dispatch_action`. An entry that is not a tool id gates nothing, and the plugin logs it as an error when it starts. OpenClaw does not mark a tool call as a message send, a payment or a public post, so gate those by naming the tool that does it, such as `message`.

`message` is gated by default from plugin 0.2.0. A send, a reply or any other message action asks you first; only `read` and `channel-list` run without asking. You no longer need to add `message` to `gatedTools`. An unattended run that sends reports with the `message` tool, such as a scheduled summary to a channel, now waits for your answer before each send; add an approve rule or answer from your phone.

### Your Pushary rules decide first

From 0.2.0, before it asks you about an `exec`, `write` or `edit` call, the plugin asks Pushary's rules (`POST /api/agent/gate`, five second limit). A call runs on its own only when a rule you or your team wrote allows it (your own rules, team admin rules, suggestions you accepted and Always allow from your phone all count), or while you have approved everything for the session or overnight from your phone. A preset you picked, such as Autonomous, does not count, and those calls ask you. The built-in read-only list that lets the CLI run `ls` or `cat` without asking does not count on its own for OpenClaw, because OpenClaw takes instructions from chats and can reply into the chat without the `message` tool, so a read alone could leak a secret such as `~/.ssh/id_rsa` or OpenClaw's own auth profiles. With no rule or phone approval of yours behind it, a read-only command such as `ls`, `git status` or `cat .env` asks you. Under an approve rule you or your team wrote for `Bash` or `*`, or while a session or overnight approval from your phone applies to the call, OpenClaw runs read-only commands without asking, and that includes reading secrets, such as `cat ~/.ssh/id_rsa`, `cat .env` or `printenv`. A `*` approve rule counts only while no preset is picked for OpenClaw or for all agents: every preset writes a `Bash` rule, which wins over your `*` rule, so with a preset picked you need a `Bash` approve rule of your own. A command that names `~/.openclaw` or `~/.pushary` still asks, whether it is written out, quoted, globbed, built from `$HOME` or `~`, or put in a variable. A path the command builds at run time also asks, wherever it starts, `/Users/<name>` included: when a command substitution, a process substitution, `xargs`, `read` or a shell takes the output of `printf`, `rev`, `tr`, `base64`, `base32`, `xxd`, `uudecode`, `iconv`, `openssl`, `fold`, `paste`, `perl`, `od`, `dd`, `tac`, `sort -r` or `tail -r`, of a program whose name the command builds from a variable or a substitution (such as `${R}v`), of an `echo` or `print` with a backslash escape, or of `sed`, `awk`, `jq`, `cut` or an interpreter (`python`, `ruby` or `node`, versioned names such as `python3.12` included) in a command that also names a home folder or a variable. A program that reads a list of paths, such as `tar -T -`, `bsdtar -I -`, `cpio -o`, `zip -@`, `rsync --files-from=-` or `git hash-object --stdin-paths`, asks when the command also runs any of those programs or names a home folder. A command that names the home folder itself (`~`, `$HOME`, `${HOME%/}`, `/Users/<name>`, `/home/<name>` or `/root`, spellings such as `//Users/<name>` or `/System/Volumes/Data/Users/<name>` included), or that goes there with `cd` or `pushd`, asks whenever it also carries a recursive read anywhere in it, whatever wrapper runs the reader: a recursive option such as `-r`, `-R`, `-a` or `--recursive` for `grep`, `ls`, `cp`, `rsync`, `scp`, `zip` or `diff`, or `rg`, `ag`, `find`, `du`, `tar`, `ditto`, `tree`, `fd`, `git grep` or `ln`. Since #4588 the home folder and the recursive read are read one simple command at a time (the parts between `&&`, `||`, `;`, `|`, `&` and line breaks), so `ls ~ && rg TODO src`, `cd ~/proj && grep -rn foo . && cd ~`, `find ~ -maxdepth 1 -name '*.txt'` and `tar -C ~ -czf proj.tgz proj` run, while a `cd` to the home folder before a recursive read (`cd ~ && grep -r x .`, or `cd W ~ && grep -r x .`, which zsh reads as a swap in the current folder's path), a variable set in the command (`D=~; grep -r x $D`), a home path written to a file (`echo ~ > l`, or `echo ~ >&2x`, which writes a file named `2x`) or piped into another program, a `tar` that extracts (`tar -C ~ -xf a.tar`), and a `tar` that writes its archive anywhere but a plain name in the working folder (`tar -C ~ -cf ~/.zshrc proj`) still ask. These are fixed lists, so a program not on them is not recognised. Neither is a script that builds the path itself when the command names no home folder and no variable, such as `osascript` or `python3 -c` reversing a string, a script that opens the file itself, a recursive read whose path comes from a variable set before the command or from a link made by an earlier command, a container that mounts the home folder, such as `docker run -v ~:/h`, a recursive read of `.` while OpenClaw's working folder is the home folder itself, or a path one command saves to a file for a later command to read. Unless an approve rule you or your team wrote allows the read, a phone approval does not apply and the read asks when any other rule you or a preset chose governs the command (any rule except a built-in one or one for `*`), or when any team approval route matches it. A rule that denies the read blocks it. Picking a preset for OpenClaw or for all agents, Autonomous included, writes such a rule for `Bash`, so with that preset picked a phone approval alone does not let reads run. An ask rule for `*` does not stop a phone approval. If you do not want OpenClaw to read secrets on its own, write narrower approve rules than `Bash` or `*` and add an ask rule for the reads you want to see.

- A call an approve rule you or your team wrote allows runs, and so does a call your session or overnight approval from your phone applies to. Read-only commands are included, so under a `Bash` approve rule, a `*` approve rule with no preset picked, or a live phone approval that applies to the call, a read such as `cat ~/.ssh/id_rsa` runs without asking. A call a rule denies, or any call while the kill switch is on, is blocked with the rule's reason. A call that skips the rules, listed below, always goes to you instead, even when a rule would deny it.
- Anything else asks you on your phone as before: an `ask` answer, no opinion, an error, a timeout, a redirect or a reply the plugin cannot read. A missing answer never approves a call.
- Only the command and its folder, or the file path, are sent, and only when redaction would leave them unchanged. A command with a secret in it, an `exec` with other parameters that change what runs (such as `elevated`, `env` or `host`), an `apply_patch`, a `message`, any write into OpenClaw's own files, any `exec` whose command or folder text names OpenClaw or Pushary state or runs the `openclaw` CLI (a text-based check that reads quotes, globs and `$HOME` or `~` spellings since issue #4522 was fixed; the gaps a text check cannot close are tracked in issues #4602, #4611, #4625 and #4665), and every `exec` on Windows always ask without checking the rules.
- A rule judges only the command text or path. A session `/elevated` setting, or the `tools.exec.host` and `tools.exec.security` defaults in your OpenClaw config, can change where and with what rights a command runs, and the rule does not see them.

## What happens to a gated call

| Pushary says | The call |
| --- | --- |
| You answer yes | Runs |
| You answer anything else | Blocked, and the agent is told not to retry |
| No answer before the wait ends | Blocked, and the question is withdrawn |
| OpenClaw cancels the run | Blocked, and the question is withdrawn |
| The agent was stopped from Pushary | Blocked |
| No phone, browser or Slack is connected | Blocked, with a link to connect one |
| Pushary cannot be reached, rejects the key or sends a reply the plugin cannot read | Blocked |
| The call is longer than 4,000 characters once secrets are redacted | Blocked without asking, because Pushary could not show all of it |
| Your delivery mode keeps approvals off the phone, or a When away push window passes with no answer | Withdrawn in Pushary and handed to OpenClaw's own approval prompt, which blocks the call when nobody can answer there. On an OpenClaw older than 2026.11.3 the call is blocked instead |

A missing answer never becomes an approval. A plugin error or timeout blocks the call: OpenClaw fails closed when a `before_tool_call` hook throws or runs out of time, and the plugin turns its own errors into a block rather than relying on that.

## What is sent to Pushary

For each gated call, the plugin sends one `ask_user` request to `https://pushary.com/api/mcp/mcp`, with your key in the `Authorization` header. It holds:

- **The question.** For a command, its first 160 characters, with a note when the command is longer. For a file change, the path. This is what the notification shows; open the request to read the whole call before you answer.
- **The full call.** For `exec`, the whole command, and before it the environment it sets and every other parameter, such as `host`, `node`, `security` and `ask`. The question names the environment variables. For `write`, `edit` and `apply_patch`, the path, the number of lines or changes, and the lines removed and added. For every other tool, its parameters as JSON.
- **Where it comes from.** The agent name (`OpenClaw`, or `OpenClaw - <agent id>`), the tool name, the working directory and whether it asked for elevated mode, the OpenClaw session id or key (hashed when it is longer than 128 characters), a machine id (the one `pushary setup` saved in `~/.pushary/machine-id`, or else a hash of the host name), a random request id, and when the plugin stops waiting.

Before anything is sent, the plugin removes what it can recognise as a secret:

- Key and token formats it knows: Pushary keys, `sk-` keys (OpenAI, Anthropic), Stripe, GitHub, GitLab, Slack, Google, AWS access key ids, npm, xAI and JWTs, plus private key blocks and long base64-like strings of 40 or more characters.
- Passwords in URLs, `Bearer` and `Authorization` values, and the value of anything named like a password, token, secret, API key, access key, client secret or private key. In JSON this holds at any depth, whatever the value.
- For a complete write to a `.env` file (`.env`, `.env.*` or a name ending in `.env`, such as `gateway.env`), Pushary receives the variable names when every line is a comment, blank, or a plain assignment: an uppercase `NAME`, and a value that is unquoted, or quoted on one line with no backslash or inner quote. A file with any other line, such as a value spread over several lines, sends neither names nor values. For an edit or patch, Pushary receives the paths and omits the dotenv change contents because a fragment can start inside a value. A patch that moves a file into or out of a `.env` file omits the contents of every file in it. A path that is not plain, with surrounding whitespace, a URL scheme, a `:` anywhere but in a drive prefix such as `C:\` at the start, or any of `? < > | * "`, a percent escape such as `%2E`, or an ASCII control character, is treated as a `.env` file, because OpenClaw can resolve it to one. This check decides from the path as written and does not follow symbolic or hard links, so a write through a link to a `.env` file is sent as a write to the link. A file change the plugin cannot read is withheld too: a `write` or `edit` whose `path` is a `.env` file, and, when any parameter name or value mentions `.env`, a `write` or `edit` without a `path` or an `apply_patch` whose patch it cannot read. Pushary then receives the path, the names in patch headers that start a line, or `[dotenv file name not sent]`, plus where the call comes from, as listed above, and no other parameter.

Redaction works from these patterns. A secret in a command that matches none of them, such as a password with spaces passed to a flag of its own, is sent as written. The plugin leaves the rest of a command as it is so you can see what will run.

Characters you could not see, such as zero-width spaces, text direction overrides and terminal escape codes, are sent as visible codes like `\u{202E}`.

While it waits, the plugin sends only the question id, to check for your answer or to withdraw the question. It sends no analytics and talks to no other host.

## How long it waits

The plugin asks OpenClaw for a five minute `before_tool_call` budget and stops waiting ten seconds before it, so it has time to withdraw the question. If you set `plugins.entries.pushary.hooks.timeouts.before_tool_call` or `hooks.timeoutMs`, the plugin reads that value and ends its wait before it instead.

## Where the key comes from

1. `PUSHARY_API_KEY` in the gateway's environment, which OpenClaw also loads from `~/.openclaw/.env`.
2. `apiKey` in `~/.pushary/config.json`, or the file named by `PUSHARY_CONFIG_FILE`.

With no key, every gated call is blocked and the reason says how to fix it.

## Removing it

```bash
npx -y pushary@latest clean
```

Clean uninstalls the plugin and puts back the `plugins.entries.pushary` settings you had before setup. Without the plugin, OpenClaw's own exec approvals still apply, and nothing reaches your phone.

## Limits

- The gate covers the tools listed above and any you add. It does not see other tools: for example the file-transfer plugin's `file_write` is not gated unless you add it to `gatedTools`.
- ACP sessions set to approve everything, and CLI backends, run tools inside the external harness. Those tool calls never reach `before_tool_call`, so the plugin cannot gate them.
- A command that runs a script file shows the command, not what the script contains. A call longer than 4,000 characters is blocked, so an agent may split it this way: read the script before you approve it.
- This is an approval layer, not a sandbox. Pair it with OpenClaw's own sandboxing and `tools.fs.workspaceOnly`.
- The plugin talks only to `https://pushary.com` and `https://www.pushary.com`, the hosts the CLI uses. Any other `PUSHARY_BASE_URL` blocks every gated call, so a changed setting cannot point it at a server that always says yes.
- The plugin is not told which folder a tool runs in. It resolves a relative path against the agent's workspace, as OpenClaw names it and where its links lead, any folder inside it, and the gateway's working folder, and a spawned session in any other folder asks first. A run started some other way in a folder inside OpenClaw's state is not covered.
- Config `$include` files outside the state directory, including roots named by `OPENCLAW_INCLUDE_ROOTS`, are not protected.
- Windows has not been tested.
- Pushary's tool rules from the dashboard are not evaluated on the machine. Every gated call asks.
- Another plugin that rewrites tool parameters can change what runs, including a plugin that runs before this one: OpenClaw gives each plugin its own copy of the call and keeps the earlier plugin's rewrite. Pushary shows and approves the parameters it was given.
- The wait is held inside one gateway process. If the gateway restarts during a wait, OpenClaw drops the call and the question stays in Pushary until it expires.

## Related repositories

- [Pushary plugin for Hermes](https://github.com/Pushary/hermes-plugin-pushary): phone approvals for Hermes Agent, another agent that often runs always on.
- [Pushary skill](https://github.com/Pushary/pushary-skill): the skill, and `npx -y pushary@latest setup` for Claude Code, Codex, Gemini CLI and more.
- [Pushary for Mac](https://github.com/Pushary/pushary-mac): answer from the notch on your Mac.

## License

MIT
