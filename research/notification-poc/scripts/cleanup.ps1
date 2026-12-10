$ErrorActionPreference = 'Stop'
$name = 'airrest_notification_poc001_db'
$exists = docker container inspect $name --format '{{index .Config.Labels "airrest.poc"}}' 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Output 'POC container already absent.'
  exit 0
}
if ($exists.Trim() -ne 'AIRREST-NOTIFICATION-POC-001') { throw 'Container label mismatch; refusing cleanup.' }
$mode = docker container inspect $name --format '{{.HostConfig.NetworkMode}}'
if ($mode.Trim() -ne 'none') { throw 'Unexpected network mode; refusing cleanup.' }
docker rm -f $name | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'POC container cleanup failed.' }
Write-Output 'Removed only the labeled network-isolated POC database container.'
