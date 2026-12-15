# Using AICraft

[Русский](usage.md) | English

## Project directory structure

Project settings and task data are stored as files in `.aicraft/`, alongside the source code. When using Git, the full work history is preserved.

Directory structure:

```text
.aicraft/                        # Project settings, knowledge, and tasks
├── project-rules.md             # Shared instructions for the project's agents
├── request.md                   # Requirements template for new tasks
├── accounting.json              # Internal execution accounting data for usage statistics
├── config/                      # Process and role settings
│   ├── processes/               # Processes available when creating a task
│   │   └── <process-id>.jsonc   # Name, steps, roles, and models of one process
│   └── roles/                   # Roles available to the project's processes
│       └── <role-id>.md         # Editable instructions for a particular role
├── knowledge-base/              # Project knowledge: requirements, decisions, reference material
└── tasks/                       # All project tasks
    └── <task-id>/               # Data and results of one task
        ├── request.md           # This task's requirements and acceptance criteria
        ├── state.json           # Task status and the states of its steps
        ├── process.json         # Copy of the process selected when the task was created
        ├── runs.json            # Run history and links to executor chats
        └── <step-id>/           # Working materials for one step
            ├── input-prompt.md  # Saved assignment for launching the executor
            ├── report.md        # Executor's final report
            └── ...              # Other step documents and artifacts
```

Replace identifiers in angle brackets with your process, role, task, and step names. Role and step directories are populated as you configure the project; prompts, run history, reports, and accounting data appear as work progresses. Internal `.gitkeep` files preserve empty directories in Git and are omitted from this diagram.

Editing a process template does not change an existing task: it uses its own `process.json`. Chats themselves are stored by DSH, outside the task directory.

Shared sections of a new input prompt use the demo process language. Manual and legacy processes without a `language` field use English. Project rules and role instructions determine the response language. A saved prompt changes only through Reset to default and explicit saving.

## Data, Git, and usage statistics

Task settings, requirements, states, and artifacts are stored in the `.aicraft/` directory of your project. You can track them in Git alongside the source code. The plugin does not create branches, commit, or merge changes. The bottom panel shows the project and task paths and Git branches.

AICraft lets you work on multiple open tasks in different branches or working directories. Separate directories with independent `.aicraft/` files let you work on tasks simultaneously. Within one directory, you work on tasks in turn by switching branches.

The limit applies to the selected working directory: the files available there must contain only one open task. Tasks stored in other branches and absent from this directory are not counted.

For example, branch A contains the open task “Update the report”, and branch B contains the open task “Fix the import”. If each branch contains files for only its own open task, AICraft sees the corresponding task when you switch between these branches. Switching branches does not itself close the task in the other branch. Neither the current branch name nor the task's recorded creation branch (`createdBranch`) filters tasks: the files actually available are what count. If both open tasks' files remain in the directory, changing the branch name will not resolve the conflict.

A working directory has one current file state at a time. Switching branches in that directory lets you work with their states in turn. For simultaneous work, use separate working directories with independent `.aicraft/` files, such as separate repository clones, and select the required directory in the AICraft panel's Project field. The limit is checked against the current state of each selected directory.

If a merge or another file change leaves several open tasks available in the selected directory, AICraft lists them and blocks commands that modify data. Available materials remain readable. Different `createdBranch` values do not resolve this conflict. Outside AICraft, restore a file state with one available open task or reconcile the saved task states, then refresh the panel. AICraft does not automatically choose a task or close the others.

The panel updates automatically. Use **Refresh task** if needed. Usage statistics update after execution finishes; open **Detailed usage** for details.

## Working via EDT-MCP

Open DSH settings → AICraft → **Integrations**. Turn on **Connect tools for 1C** and add the MCP connections you need. Turn on **Use the preconfigured preset** for its general instruction and packaged skills. Projects in the current DSH profile share these settings. DSH stores the tokens.

If you already use your own instructions and skills, you can turn off **Use the preconfigured preset**; MCP connections remain available.

To replace individual preset skills instead, keep the preset enabled and place skills with the same names in the standard DeepSeek Harness directories. DSH selects them according to its [standard skill priority order](https://github.com/deepseek-ai/deepseek-harness/blob/9c2670d3bce5275e0d1610272958121af87787bb/packages/skill/skill-filesystem/README.md#roots-and-priority).

## Task coordinator
<a id="coordinator"></a>

A coordinator is an agent assigned to lead a task: launch stage executors, review results and move through the process. Your instructions and project rules define its authority. You can start at any stage: in a conversation for the selected project, ask the agent to continue the current task. Prepare the project, process and task through the AICraft panel first.

Example instruction for autonomous task coordination, adapted from the test project:

```text
You are the coordinator of the current AICraft task. First call aicraft_help.
Read the requirements, saved process and current stage states.
Continue from the current state; do not change the process or model assignments.
Launch executors with the prepared assignments and review their results.
You may independently accept results, complete stages and return stages for
rework within the task requirements and project rules.
Once all required stages are accepted, close the task.
If you cannot proceed or need to go beyond the assignment, explain why.
Briefly report progress and the final outcome. Communicate in English.
```

This example authorizes the coordinator to accept stages and close the task. To retain those decisions yourself, replace that permission with “Ask for my confirmation before completing a stage, returning it for rework or closing the task.” For reuse, save shared responsibilities in a role instruction and task-specific conditions in the task requirements and assignment. An executor finishing its response does not itself mean that the stage is accepted.
