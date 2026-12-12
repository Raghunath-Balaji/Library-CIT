# Temporary stand-ins (lane V7 only): delete this folder when V6 and V8 are merged

Two V7 reels point at content owned by other lanes: the DevOps stage `devops/linux-shell` (lane V8) and the Tech Circle
podcast `tc-pod-ep1` (lane V6). Until those lanes are merged, these three rows (club, podcast, roadmap) let the V7 branch pass
the seed dry run on its own.

After merging V6 and V8 run `git rm -r library-app/seed/content/v0-standins`. If the folder is forgotten the seed dry run fails
with "duplicate" rows, which is the reminder. The real rows have the same keys, so nothing else changes.
