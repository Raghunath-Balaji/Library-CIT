import importlib.util
import pathlib

import pytest

from tests.test_roles import fake

PATH = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "set_role.py"


def load():
    spec = importlib.util.spec_from_file_location("set_role", PATH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run(argv, a=None, domain="college.edu"):
    return load().run(argv, auth_mod=a or fake(), domain=domain)


def test_dry_run_prints_the_plan_and_changes_nothing(capsys):
    a = fake()
    assert run(["--email", "stu@college.edu", "--role", "editor", "--dry-run"], a) == 0
    assert a.claims_set == {} and "DRY RUN" in capsys.readouterr().out


@pytest.mark.parametrize("role", ["admin", "editor", "student"])
def test_sets_each_role_by_email(role, capsys):
    a = fake()
    assert run(["--email", "stu@college.edu", "--role", role], a) == 0
    if role == "student":
        assert a.claims_set == {}  # the account has no role claim: nothing to clear
        assert "no change" in capsys.readouterr().out
    else:
        assert a.claims_set["s1"]["role"] == role


def test_club_owner_needs_a_club_id_and_others_reject_one(capsys):
    a = fake()
    assert run(["--email", "stu@college.edu", "--role", "club_owner"], a) == 2
    assert "clubId" in capsys.readouterr().err and a.claims_set == {}
    assert run(["--email", "stu@college.edu", "--role", "admin", "--club-id", "ieee"], a) == 2
    assert run(["--email", "stu@college.edu", "--role", "club_owner", "--club-id", "ieee"], a) == 0
    assert a.claims_set["s1"] == {"foo": 1, "role": "club_owner", "clubId": "ieee"}
    assert "clubId=ieee" in capsys.readouterr().out


def test_role_is_required_and_domain_rules_still_apply(capsys):
    with pytest.raises(SystemExit):
        run(["--email", "stu@college.edu"])
    assert run(["--email", "out@evil.com", "--role", "admin"]) == 2
    assert run(["--email", "stu@college.edu", "--role", "admin"], domain="") == 2


def test_guard_flags_never_imply_a_real_project():
    m = load()

    def parse(*argv):
        import argparse

        ns = argparse.Namespace(target=None, project=None, confirm_project=None)
        for k, v in zip(argv[::2], argv[1::2]):
            setattr(ns, k, v)
        return ns

    with pytest.raises(SystemExit, match="FIREBASE_AUTH_EMULATOR_HOST"):
        m.guard_target(parse(), {})
    m.guard_target(parse(), {"FIREBASE_AUTH_EMULATOR_HOST": "localhost:9099"})
    with pytest.raises(SystemExit, match="--confirm-project"):
        m.guard_target(parse("target", "project", "project", "p"), {})
    with pytest.raises(SystemExit, match="demo-"):
        m.guard_target(parse("target", "project", "project", "demo-x", "confirm_project", "demo-x"), {})
    with pytest.raises(SystemExit, match="emulator host"):
        m.guard_target(parse("target", "project", "project", "p", "confirm_project", "p"), {"FIRESTORE_EMULATOR_HOST": "x"})
    m.guard_target(parse("target", "project", "project", "p", "confirm_project", "p"), {})
