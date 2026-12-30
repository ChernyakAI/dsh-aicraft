# AICraft

[Русский](README.md) | English

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin for configuring agent workflows for different types of tasks. For each process, you define the steps, roles, instructions, and executor models.

When creating a task, you select a suitable process with sequential stages. AICraft helps launch executors, review results and save each stage’s artifacts as project files.

[Features](#features) · [Installation](#installation) · [Getting started](#getting-started)

![AICraft interface: task steps and executor chats](assets/aicraft.png)

<details>
<summary>Why?</summary>

- Put all my scattered projects on a common footing, so I don't have to keep remembering what is where, what it is for and why, where we left off, what is even going on, and what this thingamajig was built for.
- For the sake of furthering my education (c) Postman Pechkin: explore different approaches to software development with AI agents.
- Make it easier to move from one agent environment to another while preserving all the accumulated project context. The plugin makes it more convenient to work with the internal development framework within DSH.

</details>
<br>

## Features

- **A workflow builder** for different types of tasks.
- **Project rules**, role instructions, and editable step prompts.
- **Agent task coordination**: launch executors, review results and move between stages.
- **Task creation assistant**. Review the proposed task description and workflow in chat. Once you approve, the assistant creates the task and starts the first stage.
- **Model selection** for each step or individual run, with separate executor chats.
- **Artifacts and run history**. Task and chat statistics: time, tokens and response speed. Optional cost estimates are available only for usage through the official DeepSeek API.
- **Collaboration through Git**: settings and task data are stored in project files.
- **For 1C:Enterprise 8 developers**: additional MCP connection settings and an optional preset with packaged skills.

## Installation

Requires [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) **>=0.4.0-rc.2**. Choose an installation method:

- **Discover** — add the AICraft catalog, find the plugin and click **Install** for the suggested compatible version.
- **npm** — enter `dsh-aicraft` in **Plugins → Add plugin**. Use `dsh-aicraft@<version>` for a specific release.
- **GitHub Releases** — download the `.tgz` from [Releases](https://github.com/ChernyakAI/dsh-aicraft/releases) and install it through **Plugins → Add plugin**.

Fully quit and restart DSH, then open **AICraft** in the sidebar. All methods provide a ready plugin; no build is required.

[More about installing, updating and uninstalling.](docs/install.en.md)

## Getting started

AICraft lets you work on multiple open tasks in different branches or working directories. Separate directories with independent `.aicraft/` files let you work on tasks simultaneously. Within one directory, you work on tasks in turn by switching branches.

The limit applies to the selected working directory: the files available there must contain only one open task. Tasks stored in other branches and absent from this directory are not counted.

1. Open your workspace in DSH and select it in the **Project** field of the AICraft panel. If the workspace has several folders, make sure the folder you want is set as the main folder.
2. Click **Init new AICraft project**. Choose to create a new process or start from a bundled example.
3. In **Project settings**, describe the shared **Project rules**, define the **Roles**, and configure the work steps (**Steps**).
4. Once configured, click **Create first task**. Enter the task title, process, requirements, and acceptance criteria.
5. On the **Steps** tab, open the current step's menu. Use **Input prompt** to review the executor's assignment and save any changes you need.
6. Select the step's model and click **Run**. Results appear in the executor's chat; created files are available on the **Artifacts** tab.
7. Review the result. If more work is needed, continue the chat or run the step again. Once you accept the step, select **Complete** to move to the next one.
8. When the task is complete, click **Finish task**. The task, chats, and artifacts are preserved. To reopen the task, click **Reopen Task**. The selected working directory must have no other open tasks and no active chats for any of its tasks.

[Learn more: Working with AICraft](docs/usage.en.md) | [Information for agents](docs/agents/README.md)

<details>
<summary>Security notice</summary>

**Trusting instructions.** Before starting an executor, review its assignment, project rules, and materials, especially if you obtained them from another repository or contributor. The agent may treat instructions embedded in documents as part of your assignment and take unintended actions within the scope of its available tools and permissions.

**Data confidentiality.** DSH sends the assignment to the selected model. Subsequent requests may include files the agent reads and tool results, including MCP results. With a remote model or external tools, data may leave your working environment. Check who is authorized to receive it and keep access keys and other secrets separate from task materials.

</details>

## License

AICraft is licensed under [AGPL-3.0-only](LICENSE).

[Distribution terms](docs/license.en.md) · [Third-party notices](THIRD_PARTY_NOTICES.en.md).
