#!/bin/bash
# Prepara a VM jalapao-ci (idempotente). Runner é registrado à parte.
set -euo pipefail
[ -f /opt/.ci-ready ] && exit 0
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq git curl unzip xz-utils zip jq ca-certificates libglu1-mesa python3
id runner >/dev/null 2>&1 || useradd -m -s /bin/bash runner
# Flutter 3.47.7 (mesma versão do ci.yml), pré-cache para os ratchets locais
if [ ! -x /opt/flutter/bin/flutter ]; then
  curl -fsSL https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_3.47.7-stable.tar.xz | tar -xJ -C /opt
  chown -R runner:runner /opt/flutter
fi
sudo -u runner git config --global --add safe.directory /opt/flutter
sudo -u runner /opt/flutter/bin/flutter --disable-analytics >/dev/null 2>&1 || true
sudo -u runner /opt/flutter/bin/flutter precache --no-android --no-ios --no-web >/dev/null 2>&1 || true
# Node + bibliotecas de sistema do Chromium para o ci/hub (testes de
# navegador); install-deps precisa de root, por isso fica aqui e não no job.
if [ ! -x /opt/node/bin/node ]; then
  mkdir -p /opt/node
  curl -fsSL https://nodejs.org/dist/v24.13.1/node-v24.13.1-linux-x64.tar.xz | tar -xJ -C /opt/node --strip-components=1
fi
(cd /tmp && PATH=/opt/node/bin:$PATH npx -y playwright@1.66.0 install-deps chromium >/dev/null)
# GitHub Actions runner
RV=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r .tag_name | sed 's/^v//')
mkdir -p /home/runner/actions-runner && cd /home/runner/actions-runner
[ -f config.sh ] || curl -fsSL "https://github.com/actions/runner/releases/download/v${RV}/actions-runner-linux-x64-${RV}.tar.gz" | tar -xz
./bin/installdependencies.sh >/dev/null
# Gancho antes de cada job: limpa sobras de jobs cancelados
# (gitleaks-action recusa /tmp/gitleaks.tmp existente).
cat > /home/runner/job-started.sh <<'HOOK'
#!/bin/bash
rm -rf /tmp/gitleaks.tmp /tmp/gitleaks-* 2>/dev/null || true
HOOK
chmod 755 /home/runner/job-started.sh
grep -q ACTIONS_RUNNER_HOOK_JOB_STARTED .env 2>/dev/null || echo ACTIONS_RUNNER_HOOK_JOB_STARTED=/home/runner/job-started.sh >> .env
chown -R runner:runner /home/runner/actions-runner /home/runner/job-started.sh
touch /opt/.ci-ready
