#!/usr/bin/env python3
"""Non-secret, per-user settings for the Open Backstage Ralph launcher."""
import argparse
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

APP = 'open-backstage-ralph'
REPO = 'ajfitzh/open-backstage-casting'
DEFAULT_SECRET = 'open-backstage-gh'
NAMES = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,62}\Z')
TOKEN_PREFIX = re.compile(r'(?:gh[pousr]_|github_pat_)', re.I)
RESERVED = {'host', 'none', 'private', 'pasta', 'slirp4netns', 'bridge', 'container', 'ns', 'default', 'podman'}
GIT_OVERRIDES = frozenset(('GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
                           'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_CONFIG',
                           'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS'))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def valid_path(value):
    return (isinstance(value, str) and 1 < len(value) < 4096 and Path(value).is_absolute()
            and all(c.isprintable() for c in value))


def valid_network(value):
    return isinstance(value, str) and NAMES.fullmatch(value) and value.lower() not in RESERVED


def valid_secret_name(value):
    return isinstance(value, str) and NAMES.fullmatch(value) and not TOKEN_PREFIX.match(value)


def parent_dir():
    config = Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config')
    require(config.is_absolute(), 'XDG_CONFIG_HOME must be absolute.')
    return config.resolve() / APP


def private(st, mode):
    return mode(st.st_mode) and st.st_uid == os.geteuid() and not st.st_mode & 0o077


def validated(data):
    keys = {'checkout', 'network', 'secret-name'}
    require(isinstance(data, dict) and set(data) == keys and valid_path(data.get('checkout'))
            and valid_network(data.get('network')) and valid_secret_name(data.get('secret-name')), 'Invalid local Ralph settings. Run --configure again.')
    return data


def read_config():
    parent = parent_dir()
    try:
        require(private(parent.lstat(), stat.S_ISDIR), 'Ralph config directory must be private, owned and not a symlink.')
        fd = os.open(parent / 'settings.json', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as fh:
            state = os.fstat(fh.fileno())
            require(private(state, stat.S_ISREG) and state.st_size <= 8192,
                    'Ralph config file must be private, owned and regular.')
            raw = fh.read(8193)
            require(len(raw) <= 8192, 'Ralph config is too large.')
        return validated(json.loads(raw))
    except FileNotFoundError:
        return None


def command(*args, cwd=None):
    env = dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_NO_REPLACE_OBJECTS='1', GIT_TERMINAL_PROMPT='0')
    return subprocess.run(args, cwd=cwd, env=env, check=False, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=15)


def overlap(a, b):
    return a == b or a in b.parents or b in a.parents


def save_config(checkout, network, secret_name):
    require(not GIT_OVERRIDES.intersection(os.environ), 'Unset Git overrides before configuring Ralph.')
    require(os.geteuid() != 0, 'Configure Ralph as your normal user, not root.')
    require(valid_network(network), 'Use the explicitly approved named Podman network, not a network mode or the default podman network.')
    require(valid_secret_name(secret_name), 'Supply the Podman secret name only, never the token.')
    root = Path(checkout).expanduser().resolve(strict=True)
    bundle = Path(__file__).resolve().parent
    tool_top = command('git', '-C', str(bundle), 'rev-parse', '--show-toplevel')
    trusted = Path(os.fsdecode(tool_top.stdout.rstrip(b'\n'))) if tool_top.returncode == 0 else bundle
    original = (Path.home() / 'Desktop/open-backstage/open-backstage-casting').resolve()
    require(valid_path(str(root)) and not overlap(root, trusted) and not overlap(root, original),
            'Use a standalone scratch clone separate from the tooling and original checkout.')
    top = command('git', '-C', str(root), 'rev-parse', '--show-toplevel')
    require((root / '.git').is_dir() and not (root / '.git').is_symlink() and top.returncode == 0
            and os.fsdecode(top.stdout.rstrip(b'\n')) == str(root), 'Expected a standalone Casting scratch clone.')
    fetch = command('git', '-C', str(root), 'remote', 'get-url', '--all', 'origin')
    push = command('git', '-C', str(root), 'remote', 'get-url', '--push', '--all', 'origin')
    approved = {pre + REPO + suf for pre in ('https://github.com/', 'git@github.com:', 'ssh://git@github.com/')
                for suf in ('', '.git')}
    require(fetch.returncode == push.returncode == 0 and fetch.stdout == push.stdout
            and os.fsdecode(fetch.stdout.rstrip(b'\n')) in approved, 'The scratch clone must use the same approved Casting origin for fetch and push.')
    pod = ('podman', '--remote=false')
    info = command(*pod, 'info', '--format', '{{.Host.Security.Rootless}}')
    require(info.returncode == 0 and info.stdout.strip() == b'true', 'Local rootless Podman could not be confirmed.')
    require(command(*pod, 'network', 'exists', network).returncode == 0,
            'That named Podman network is not present in the current user’s local store. No network created.')
    require(command(*pod, 'secret', 'inspect', secret_name).returncode == 0,
            'That approved Podman secret name was not found. Provision it out of band; no secret was created.')
    parent = parent_dir()
    require(not overlap(parent, root) and not overlap(parent, trusted) and not overlap(parent, original),
            'The local Ralph settings must be outside the tooling and working checkouts.')
    parent.mkdir(mode=0o700, exist_ok=True, parents=True)
    require(private(parent.lstat(), stat.S_ISDIR), 'Ralph config directory must be private, owned and not a symlink.')
    target = parent / 'settings.json'
    if os.path.lexists(target):
        require(private(target.lstat(), stat.S_ISREG), 'Existing settings file is not a private regular file; left untouched.')
    data = validated({'checkout': str(root), 'network': network, 'secret-name': secret_name})
    fd, temp = tempfile.mkstemp(prefix='.settings-', dir=parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as fh:
            json.dump(data, fh, indent=2)
            fh.write('\n')
        os.replace(temp, target)
    finally:
        Path(temp).unlink(missing_ok=True)
    print('Saved local Ralph settings. No credentials, repo files, or Podman resources changed.')


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='mode', required=True)
    put = modes.add_parser('set', help='save non-secret host settings after choosing an approved network')
    put.add_argument('checkout')
    put.add_argument('network')
    put.add_argument('secret_name', nargs='?', default=DEFAULT_SECRET)
    get = modes.add_parser('get', help='read one setting')
    get.add_argument('key', choices=('checkout', 'network', 'secret-name'))
    args = parser.parse_args(argv)
    os.umask(0o077)
    if args.mode == 'set':
        save_config(args.checkout, args.network, args.secret_name)
    else:
        config = read_config()
        if config is not None:
            print(config[args.key])
        elif args.key == 'secret-name':
            print(DEFAULT_SECRET)
        else:
            raise ValueError('Run ralph-start.sh --configure SCRATCH_CHECKOUT APPROVED_NETWORK once for this host user.')


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except ValueError as exc:
        # JSON decoding errors can include details about malformed data; never echo raw content.
        print('STOP: Invalid local Ralph settings.' if isinstance(exc, json.JSONDecodeError) else f'STOP: {exc}', file=sys.stderr)
        sys.exit(1)
    except (OSError, subprocess.SubprocessError):
        print('STOP: Could not read or save local Ralph settings, or a required local tool failed.', file=sys.stderr)
        sys.exit(1)
