# Sync

Sync copies lists from one source instance to one or more target instances. You need at least two instances. Offline instances cannot be selected.

## Categories

| Category | Note |
|---|---|
| Adlists | Block-type adlists only |
| Exact blocklist | |
| Exact allowlist | |
| Regex blocklist | |
| Regex allowlist | |
| Local DNS records | Not selected by default |

## Modes

| Mode | Adds missing entries | Updates entries | Deletes entries |
|---|---|---|---|
| Merge (default) | Yes | No | No |
| Overwrite | Yes | Yes | Yes |

**Merge** only adds. It changes nothing that exists on the target.

**Overwrite** makes the selected categories on the target match the source:

- An entry with a different comment or enabled state is updated. It keeps its groups on the target.
- An entry that the source does not have is permanently deleted.

Exact domains and local DNS records are compared without regard to case. A local DNS record is compared as a whole line, so a changed address means one new record. In overwrite mode the old record is deleted.

## Groups

Added entries go to the default group on the target. Sync does not copy group assignments.

## Preview, Then Apply

1. Choose the source, the targets, the categories and the mode.
2. Click **Preview changes**. This only reads. Nothing changes.
3. Check the additions, updates and removals for each target.
4. Click **Apply**.

**Apply** reads all lists again first. If they changed after the preview, nothing is written and you see a new preview. If an instance was edited or removed, nothing is written.

If a source list is empty and the target list is not, overwrite would delete every entry. You must tick a box to confirm this before **Apply** works.

A change of source, targets, categories or mode discards the preview.

## Errors

If a list cannot be read, that category is not changed. If a write fails, Sync stops that category and continues with the others. Removals run last. The result shows each step.

## No Undo

Sync has no undo and makes no backup. Back up the targets in Pi-hole (Teleporter) before an overwrite.

Sync does not run a gravity update. After an adlist sync, run **Update Gravity** on each target from the Block Lists page.
