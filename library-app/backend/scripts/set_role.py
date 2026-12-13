#!/usr/bin/env python3
"""Owner tool: set a role (admin, editor, club_owner, student) as a Firebase custom claim. Generalises set_admin.py.

    python backend/scripts/set_role.py --email librarian@college.edu --role admin --dry-run
    python backend/scripts/set_role.py --email librarian@college.edu --role admin
    python backend/scripts/set_role.py --email club@college.edu --role club_owner --club-id ieee
    # a real project (two explicit flags, never implied, never a demo- project, no emulator host):
    python backend/scripts/set_role.py --email owner@college.edu --role admin --target project --project P --confirm-project P

Needs credentials for the Firebase project (GOOGLE_APPLICATION_CREDENTIALS pointing at a service-account key kept OUTSIDE the repo)
and COLLEGE_DOMAIN set. Only the custom claim changes: Firestore profiles are not read or rewritten. Free on the Spark plan (the
Admin SDK custom-claims call needs no billing). The person must sign in again (or wait for the token refresh) to pick it up.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from app import roles  # noqa: E402


def guard_target(args, env) -> None:
    """Same flags as the loaders: a real project is never implied. The Auth emulator is selected by FIREBASE_AUTH_EMULATOR_HOST."""
    target = args.target or "emulator"
    if target == "emulator":
        if not env.get("FIREBASE_AUTH_EMULATOR_HOST"):
            sys.exit("refusing to run: target is the emulator but FIREBASE_AUTH_EMULATOR_HOST is not set")
        return
    if not args.project or args.confirm_project != args.project:
        sys.exit("refusing to run: --target project needs --project P and a matching --confirm-project P")
    if args.project.startswith("demo-"):
        sys.exit("refusing to run: demo- projects are emulator-only")
    if env.get("FIREBASE_AUTH_EMULATOR_HOST") or env.get("FIRESTORE_EMULATOR_HOST"):
        sys.exit("refusing to run: an emulator host is set, unset it to change a real project")


def run(argv, auth_mod=None, domain=None, env=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    who = p.add_mutually_exclusive_group(required=True)
    who.add_argument("--email")
    who.add_argument("--uid")
    p.add_argument("--role", choices=list(roles.ASSIGNABLE), required=True)
    p.add_argument("--club-id", help="required for club_owner, rejected for every other role")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--target", choices=["emulator", "project"], default=None)
    p.add_argument("--project")
    p.add_argument("--confirm-project")
    args = p.parse_args(argv)

    env = os.environ if env is None else env
    if auth_mod is None:  # a fake auth module (tests) skips the target guard; the real Admin SDK never does
        guard_target(args, env)
        if domain is None:
            domain = env.get("COLLEGE_DOMAIN", "")
        from firebase_admin import auth as auth_mod  # noqa: F811

        import firebase_admin

        if not firebase_admin._apps:
            firebase_admin.initialize_app(options={"projectId": args.project or env.get("GCLOUD_PROJECT", "demo-library")})
    elif domain is None:
        domain = env.get("COLLEGE_DOMAIN", "")

    try:
        r = roles.grant_role(auth_mod, role=args.role, domain=domain, uid=args.uid, email=args.email, dry_run=args.dry_run,
                             club_id=args.club_id)
    except (roles.RoleError, LookupError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    prefix = "DRY RUN: " if r["dry_run"] else ""
    verb = "would set" if r["dry_run"] else "set"
    club = f" clubId={r['clubId']}" if r.get("clubId") else ""
    if r["changed"]:
        print(f"{prefix}{verb} role={r['role']}{club} for {r['email']} ({r['uid']}); profile docs untouched")
    else:
        print(f"{prefix}no change: {r['email']} already has role={r['role']}{club}")
    return 0


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:]))
