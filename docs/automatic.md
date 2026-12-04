# Automatic downloads and upgrades

With standalone automatic execution enabled, Prontarr detects eligible requests, downloads a compact copy, then looks for a better quality release. Radarr and Sonarr import both versions and replace the library file when the upgrade qualifies. The first copy stays available during the upgrade.

This guide covers builds that support automatic intake of monitored titles with an empty Arr queue. Check the installed version at `GET /api/health` and compare it with the [changelog](CHANGELOG.md) and the [published image tags](https://hub.docker.com/r/jonasbrother97/prontarr/tags). A GitHub branch or pull request can contain changes that have yet to ship in a tagged image.

## Set up your first automatic plan

1. Configure [private connections](connections.md) for qBittorrent and the Arr apps you use. Test the URLs from inside the Prontarr container or host. Make the connection file readable only by the runtime user and protect remote access with an authenticated reverse proxy.
2. Connect a VPN health endpoint that returns `{"healthy": true}` from `/health` when the download path is healthy. Set `vpn_health.url` to its base URL.
3. Add the [standalone execution settings](execution.md#standalone-configuration) to the private connection file. Set `execution.enabled`, `execution.standalone` and `execution.automatic` to `true`. Start with one `allowed_movie_ids` entry or one `allowed_series_ids` entry. Use the internal ID of the movie in Radarr or the series in Sonarr.
4. Restart Prontarr. Check `GET /api/health` for `mode: "controlled"` and `live_actions_enabled: true`. Those fields indicate that Prontarr loaded its live execution settings. A plan still needs an authorized target and a healthy VPN.
5. In **Settings → Download profiles**, set the initial and final profiles for each app independently. Check that the title's native Arr profile also accepts the candidates you want.
6. Add or monitor a released movie in Radarr, or an aired episode in Sonarr. You can submit through Seerr if it adds the title to the intended Arr instance and the title is monitored. The Arr queue may start empty. The automatic controller scans about every 15 seconds and admits at most one new missing-title plan per app per scan.
7. Open **Execution plans** and watch the plan progress through analysis, first-copy download and upgrade. Check the Arr history to verify the first import and the later replacement. Then expand the allowlist or opt in to `allow_all_movies` and/or `allow_all_series` if you want to include your monitored backlog.

For a pilot with explicit approval, keep `execution.automatic` set to `false`. Use **Execution plans → Analyze a title**, review the recommended sources, then choose **Start plan** in its detail view.

## Choose practical profiles

| Setting | Starting point |
| --- | --- |
| Initial profile | Choose a resolution your player handles well, such as 720p or 1080p. Set a compact size cap based on your connection, disk space and how long you are willing to wait. |
| Final profile | Set the quality, formats and upgrade cutoff you want in Arr. Include preferred audio and HDR formats in the profile where appropriate. |
| Minimum seeders | Pick a threshold that gives the initial release a reasonable chance of downloading. An advertised seed count does not guarantee peers or transfer speed. |
| Upgrade timing | Start with sequential downloads so the compact copy gets priority. Use the parallel option when the extra bandwidth and temporary disk use are acceptable. |

Allow enough space for both downloads during the transition. Keep original-audio, blocklist and custom-format requirements in Arr. The Prontarr profile selections guide planning while the native profile assigned to the title continues to govern Arr approval. Review [how the two profiles interact](execution.md#initial-and-final-profiles) before widening your pilot.

## Keep the integrations from competing

- If you want Prontarr to choose the first release, leave search-on-add off in the request workflow that sends the title to Arr. A manual Arr search or RSS sync can still grab a release independently. An existing queue item may be adopted or left in place according to its quality, progress and ownership.
- Run one Prontarr controller per media scope with a persistent SQLite database. Retire any older intake script for the same titles after verifying native intake on the deployed version.
- Preserve an authenticated and restricted network path to qBittorrent. The controller depends on a separate trusted VPN health check and a reachable Arr API.
- After a restart, inspect the existing plan and its recorded events before retrying a grab. For a plan that needs review, fix the upstream issue and reanalyze with the current defaults.

## Troubleshoot a stalled plan

| Symptom | What to check |
| --- | --- |
| Seerr approved the request, but there is no plan | Confirm the movie or episode reached the correct Arr instance, is monitored and available, and is within the execution allowlist. Check that the installed build handles missing titles without an existing queue entry. Verify VPN health and check whether an earlier plan already covers the scope. |
| Analysis finished and the plan is ready | Manual plans wait for Start. Check the settings loaded by Prontarr if you expected automatic execution. |
| No compact candidate | Inspect the release rejections in Arr. Check size, quality, seeders, original audio, custom formats and native approval. Reanalyze after changing the profile or when suitable releases become available. |
| Torrent is queued or stuck fetching metadata | Check qBittorrent and the indexer. Keep the current library file while diagnosing the transfer. Avoid grabbing it again until the queue and history clarify whether a request was already accepted. |
| Compact download finished, but the plan has not advanced | Check the Arr Activity queue for import problems such as missing remote path mappings, incorrect permissions or ambiguous episode scope. The controller waits for an Arr library file identity. |
| The compact version imported, but no upgrade was selected | Check upgrade permission, cutoff and minimum improvement in the final and native profiles. Inspect the plan's events for an external handoff or release revalidation failure. |
| An external handoff was recorded | Compare the queue, history and current file in Arr before reanalyzing. If a verified compact copy is already imported and the plan offers an eligible upgrade, reanalyze and start the upgrade from the plan. |

## Library replacement and torrent cleanup

After a successful upgrade, the Arr **History** should show the replacement import and the removal of the earlier library file. The torrent payload can still exist in the download directory for seeding. Prontarr leaves torrent deletion to the download client or a separately configured cleanup policy.

If you automate removal of superseded torrents, check all of the following before deleting any torrent data:

1. Arr recorded `movieFileDeleted` or `episodeFileDeleted` with reason `Upgrade`, followed by `downloadFolderImported` for the replacement on the same movie or episode.
2. The replacement is still the file registered in the library. The upgrade being in the queue or at 100% in qBittorrent does not confirm an import.
3. The old import history identifies the exact torrent hash and source path. Check the hash and payload against the download client. Keep the torrent if its scope is ambiguous or its payload is shared or needed by another title.
4. Respect tracker seeding obligations. Treat season packs and multi-file torrents as a separate cleanup case because some files may still be needed.

Test cleanup by logging eligible items before enabling deletion. Match by hash and confirmed import records rather than removing all completed downloads. With hardlinks, deleting the library entry and deleting the torrent payload are separate operations.

For lifecycle details, action protections and the full list of limitations, see [Execution and recovery](execution.md).
