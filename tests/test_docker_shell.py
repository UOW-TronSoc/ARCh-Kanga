"""Exercise Docker shell decisions in a temporary checkout with a fake Docker CLI."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class DockerShellTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        shutil.copytree(ROOT / 'docker', self.root / 'docker')
        (self.root / 'scripts').mkdir()
        for name in ('docker_shell.bash', 'kanga_host_network.bash'):
            shutil.copy(ROOT / 'scripts' / name, self.root / 'scripts')
        self.log = self.root / 'calls'
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        docker = self.bin / 'docker'
        docker.write_text("""#!/usr/bin/env bash
echo "$*" >> calls
case "$1" in
    info|exec) ;;
    ps) echo -n "$RUNNING" ;;
    image) cat fingerprint ;;
    buildx) echo "sha256:$(printf '%064d' 1)" ;;
    compose)
        case " $* " in
            *" config "*) echo '{"services":{"kanga-dev":{"build":{"args":{"USER_UID":"'$KANGA_UID'"}}}}}' ;;
            *" build "*)
                if [[ -n "$FAIL_BUILD" ]]; then exit 1; fi
                for arg in "$@"; do
                    if [[ "$arg" == DEV_FINGERPRINT=* ]]; then echo "${arg#*=}" > fingerprint; fi
                done ;;
            *" up "*|*" exec "*) ;;
            *) exit 1 ;;
        esac ;;
    *) exit 1 ;;
esac
""")
        docker.chmod(0o755)

    def shell(self, *args, success=True, **env):
        self.log.write_text('')
        result = subprocess.run(
            ['./scripts/docker_shell.bash', *args], cwd=self.root,
            env={'PATH': f'{self.bin}:{os.environ["PATH"]}', 'HOME': str(self.root),
                 'KANGA_HOST_NETWORK': '0', **env},
            capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, success, result.stderr)
        return self.log.read_text()

    def test_running(self):
        calls = self.shell(RUNNING='kanga-dev')
        self.assertIn('exec -it kanga-dev bash', calls)
        self.assertNotIn('compose -f', calls)

    def test_multiple_containers(self):
        calls = self.shell(RUNNING='kanga-dev\nlegacy-dev', success=False)
        self.assertNotIn('exec -it', calls)
        self.assertNotIn('compose -f', calls)

    def test_reuse_and_invalidation(self):
        self.assertIn(' build ', self.shell())
        (self.root / 'README.md').write_text('source edit')
        (self.root / 'docker/apt-packages.nosim.txt').write_text('other profile')
        calls = self.shell()
        self.assertNotIn(' build ', calls)
        self.assertIn('up -d --no-build --pull never', calls)
        for filename in ('apt-packages.txt', 'pip-packages.txt', 'Dockerfile.dev'):
            with (self.root / 'docker' / filename).open('a') as output:
                output.write('\n')
            self.assertIn(' build ', self.shell())
        self.assertIn(' build ', self.shell(KANGA_UID='5678'))
        calls = self.shell(KANGA_SIM='none')
        self.assertIn('kanga-dev:humble-nosim', calls)
        self.assertIn('compose.nosim.yaml', calls)

    def test_explicit_modes(self):
        self.shell()
        self.assertIn(' build ', self.shell('--rebuild', RUNNING='kanga-dev'))
        self.assertIn('--no-cache --build-arg CACHE_SCOPE=kanga-clean-', self.shell('--clean'))
        self.assertIn('build --pull', self.shell('--update'))
        first = (self.root / 'docker/Dockerfile.dev').read_text().splitlines()[0]
        self.assertTrue(first.endswith(f'{1:064}'))
        self.assertNotIn(' up ', self.shell('--rebuild', FAIL_BUILD='yes', success=False))
        self.assertNotIn(' up ', self.shell('--invalid', success=False))
        self.assertNotIn(' up ', self.shell(KANGA_SIM='invalid', success=False))


if __name__ == '__main__':
    unittest.main()
