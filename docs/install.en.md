# Installing, updating and uninstalling AICraft

[Русский](install.md) | English · [AICraft](../README.en.md)

## Installation

npm stores ready AICraft packages. **Discover** is DSH's plugin catalog: new releases select an exact npm version. **GitHub Releases** archives are also available. Installing AICraft does not require a build.

Use a [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) version compatible with the selected plugin version and allow access to the npm registry. Git and GitHub access are needed only for historical Git entries in Discover.

### Through Discover
<a id="discover"></a>

1. Enable **Custom plugin indexes** in **Plugins**.
2. Open **Plugins → Discover**. Click **Add index source**. If you already have indexes, open the menu on the left of the toolbar and choose **Manage index sources…**. Paste the AICraft index URL into **Source address** and click **Add**.

   `https://raw.githubusercontent.com/ChernyakAI/dsh-aicraft/master/dsh-plugin-index.json`

3. Select the AICraft index, click **Refresh** and find **AICraft**. Click **Install** for the suggested compatible version or open the card and choose another version under **Versions**. Check the source and confirm installation.
4. Check the manager result and installed version in **Plugins**. Resolve reported errors; do not bypass incompatibility by approving another DSH version.
5. Fully quit and restart DSH. On Desktop, use **Quit DeepSeek Harness**: closing the window may leave the application in the tray. Open **AICraft** in the sidebar.

Historical entries keep their Git source. To move an existing Git installation to npm, follow the transition below.

### From npm by name

1. Open **Plugins → Add plugin**.
2. Enter `dsh-aicraft`. The manager installs the release tagged `latest` in npm. Use `dsh-aicraft@<version>` with its release number when you want a specific version. The official registry is `https://registry.npmjs.org/`.
3. Install the package and check the result and version in **Plugins**. Fully restart DSH and open **AICraft**.

If `latest` is incompatible with your DSH version, the manager refuses the installation. It does not automatically select an older compatible release; you can choose one through Discover.

For the CLI, install into the profile you use to run DSH:

```sh
dsh plugin --profile <profile> add dsh-aicraft
```

For a specific release, replace `dsh-aicraft` with `"dsh-aicraft@<version>"`.

Desktop uses the `desktop` profile; standard Web uses `web`. The `dsh` command must belong to your DSH installation. That profile's npm registry configuration must point to the official registry.

### From a GitHub Releases archive

1. Download the selected release's `.tgz` and `SHA256SUMS` from [Releases](https://github.com/ChernyakAI/dsh-aicraft/releases). Compare the downloaded archive's SHA-256 with its entry in `SHA256SUMS`; stop on a mismatch.
2. In **Plugins → Add plugin**, enter the archive path and install it. Do not unpack it.
3. Check the result and version. Fully restart DSH and open **AICraft**.

With the CLI:

```sh
dsh plugin --profile <profile> add "<path>/dsh-aicraft-<version>.tgz"
```

## Updating
<a id="updating"></a>

Before updating via npm, wait for work to finish in all active DSH chats. In **Plugins**, select AICraft, load the available versions and confirm **Update** for the desired compatible version. Check the result and installed version, then fully restart DSH and open the panel. Follow manager diagnostics on failure; automatic restoration of the previous version is not guaranteed.

**Discover → Refresh** updates the catalog, not the installed package. A historical Git installation updates only within its Git source. Use the one-time transition below to move to npm. To update with an archive, remove the previous package and install the new `.tgz`.

### One-time transition from Git or an archive to npm

1. Wait for work to finish in all active DSH chats.
2. Remove **dsh-aicraft** in **Plugins**. The `.aicraft/` files in your projects are preserved.
3. In the same profile, install the npm package through **Discover** or **Add plugin**, as described above. Specify a particular version if needed.
4. Check the manager result and version. Fully restart DSH, open **AICraft** and the saved task in your project.

If AICraft does not appear or a new command returns HTTP 404, check the DSH version, selected profile and full application exit before restarting.

## Uninstalling
<a id="uninstalling"></a>

1. Wait for work to finish in all active DSH chats.
2. In **Plugins**, open the **dsh-aicraft** card and choose **More (…) → Uninstall**. If the card already shows an **Uninstall** button, click it. Confirm removal.
3. Check the result, then fully quit and restart DSH.

Project `.aicraft/` files are preserved. Removing a Discover source does not uninstall the package.
