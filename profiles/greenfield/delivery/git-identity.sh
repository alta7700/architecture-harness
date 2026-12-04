# Source only in the trusted controller step, after artifact download. Grant no writer to the provider.
if [[ -n "${HARNESS_STATE_DEPLOY_KEY:-}" ]]; then
  umask 077
  keyfile="$RUNNER_TEMP/controller-identity"
  printf '%s\n' "$HARNESS_STATE_DEPLOY_KEY" > "$keyfile"
  gh api meta --jq '.ssh_keys[] | "github.com " + .' > "$RUNNER_TEMP/controller-known-hosts"
  export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$RUNNER_TEMP/controller-known-hosts -i $keyfile"
  git -C project remote set-url origin "git@github.com:$GITHUB_REPOSITORY.git"
else
  test -n "${HARNESS_STATE_TOKEN:-}"
  export GH_TOKEN="$HARNESS_STATE_TOKEN" GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0='!gh auth git-credential'
fi
unset HARNESS_STATE_DEPLOY_KEY HARNESS_STATE_TOKEN
