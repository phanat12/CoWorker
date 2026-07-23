"""Generate an argon2 hash for the admin password.

Usage:
    python scripts/hash_password.py 'your-long-admin-password'

Copy the printed value into ADMIN_PASSWORD_HASH. The raw password is never
stored anywhere.
"""
import sys

from passlib.context import CryptContext

pwd = CryptContext(schemes=["argon2"], deprecated="auto")


def main() -> None:
    if len(sys.argv) != 2:
        print("usage: python scripts/hash_password.py '<password>'")
        raise SystemExit(1)
    raw = sys.argv[1]
    if len(raw) < 16:
        print("WARNING: password should be at least 16 characters (SPEC 4.5)")
    print(pwd.hash(raw))


if __name__ == "__main__":
    main()
