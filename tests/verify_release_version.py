"""Verify that the runtime's health version matches a release tag."""
import json
import sys


def main():
    tag = sys.argv[1]
    expected = tag.removeprefix("v")
    actual = json.load(sys.stdin)["version"]
    if actual != expected:
        sys.exit(f"Release tag {tag} does not match the runtime version {actual}.")


if __name__ == "__main__":
    main()
