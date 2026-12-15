import os
import re
import subprocess
from pathlib import Path


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def parse(value):
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", value):
        raise ValueError(f"Invalid version: {value}")
    return tuple(map(int, value.split(".")))


def next_version(current, published, bump):
    if current < published:
        raise ValueError("VERSION is older than the last release")
    if current > published:
        return current
    major, minor, patch = current
    return {
        "major": (major + 1, 0, 0),
        "minor": (major, minor + 1, 0),
        "patch": (major, minor, patch + 1),
    }[bump]


def main():
    sha = os.environ["GITHUB_SHA"]
    if git("rev-parse", "HEAD") != sha:
        raise RuntimeError("Checkout does not match the tested commit")
    if git("ls-remote", "origin", "refs/heads/main").split()[0] != sha:
        print("A newer main commit supersedes this run")
        return

    tags = git("tag", "--merged", "HEAD", "--list", "v*").splitlines()
    published = max(parse(t[1:]) for t in tags if re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", t))
    path = Path("VERSION")
    current = parse(path.read_text().strip())
    version = ".".join(map(str, next_version(current, published, os.environ["BUMP"])))
    tag = f"v{version}"
    git("config", "user.name", "github-actions[bot]")
    git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com")
    if current == published:
        path.write_text(version + "\n")
        git("commit", "-m", f"chore(release): {tag}", "--", "VERSION")

    # Pin the source commit containing VERSION, before committing the formula itself.
    source = git("rev-parse", "HEAD")
    formula = Path("Formula/kifu.rb")
    text, revisions = re.subn(r'(?m)^      revision: "[a-f0-9]{40}"$',
                              f'      revision: "{source}"', formula.read_text())
    text, versions = re.subn(r'(?m)^  version "[0-9.]+"$', f'  version "{version}"', text)
    if (revisions, versions) != (1, 1):
        raise RuntimeError("Unexpected Homebrew formula layout")
    formula.write_text(text)
    git("commit", "-m", f"chore(release): {tag} Homebrew", "--", str(formula))
    git("tag", tag)
    git("push", "--atomic", "origin", "HEAD:refs/heads/main", f"refs/tags/{tag}")
    print(f"Published {tag}")


if __name__ == "__main__":
    main()
