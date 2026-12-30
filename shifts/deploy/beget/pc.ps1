# Windows PowerShell 5.1. No credential or plaintext payload goes through PowerShell.
[CmdletBinding()]
param(
    [ValidateSet('trial','final','undo')][string]$Mode = 'trial'
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$app = 'smalltalkadmin-app-1'
$volume = 'smalltalkadmin_schedule'
$taskName = 'SmallTalk-GitHub-2min'
$work = Join-Path $env:LOCALAPPDATA 'SmallTalk-Move'
$paused = Join-Path $work 'paused.txt'
$updater = Join-Path $env:LOCALAPPDATA 'SmallTalk-Updater'
$tool = 'smalltalk-offline-transfer:1'
function Invoke-CheckedDocker {
    & docker.exe @args
    if ($LASTEXITCODE -ne 0) { throw 'Docker failed. Check the message above.' }
}
function Get-Source {
    $container = (Invoke-CheckedDocker inspect --format '{{json .}}' $app | ConvertFrom-Json)
    $found = @($container.Mounts | Where-Object { $_.Destination -eq '/data' -and $_.Type -eq 'volume' -and $_.Name -eq $volume })
    if ($found.Count -ne 1) { throw 'Wrong database volume. Nothing changed.' }
    return $container
}
function Resume-Source {
    $saved = Get-Content -LiteralPath $paused
    if ($saved[0] -ne (Get-Source).Id) { throw 'Container changed. Inspect manually.' }
    Invoke-CheckedDocker start $app
    if ($saved[1] -eq 'enabled') {
        Enable-ScheduledTask -TaskName $taskName | Out-Null
    }
    Remove-Item -LiteralPath $paused
    Write-Host 'Local Small Talk started. Check the site before changing DNS.'
}
New-Item -ItemType Directory -Force -Path $work | Out-Null
if ($Mode -eq 'undo') {
    if (!(Test-Path -LiteralPath $paused)) { throw 'No pause marker.' }
    if ((Read-Host 'Only if VPS has NO new writes and is stopped. Type UNDO') -cne 'UNDO') { return }
    Resume-Source
    return
}
if (Test-Path -LiteralPath $paused) { throw 'Local app is already paused.' }
$source = Get-Source
if (!$source.State.Running) { throw 'Start the existing Small Talk app first.' }
if ($Mode -eq 'final') {
    $proof = Join-Path $work 'trial.ok'
    if (!(Test-Path $proof) -or (Get-Content $proof) -ne $source.Id) { throw 'Run trial with the current app first.' }
}
Invoke-CheckedDocker build --pull --tag $tool --file (Join-Path $PSScriptRoot 'Export.Dockerfile') $PSScriptRoot
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dir = Join-Path $work $stamp
New-Item -ItemType Directory -Path $dir | Out-Null
$name = "smalltalk-$Mode.age"
$opts = @('run','--rm','-it','--log-driver','none','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--shm-size','384m','--mount',"type=bind,src=$dir,dst=/out")
if ($Mode -eq 'final') {
    if ((Read-Host 'This pauses ONLY Small Talk on the PC. Type FINAL') -cne 'FINAL') { return }
    $task = Get-ScheduledTask -TaskName $taskName
    if ($task.State -eq 'Running' -or (Test-Path "$updater\running") -or (Test-Path "$updater\pending")) { throw 'Updater not idle.' }
    if ($source.HostConfig.RestartPolicy.Name -ne 'unless-stopped') { throw 'Unexpected restart policy.' }
    $previous = if ($task.State -eq 'Disabled') { 'disabled' } else { 'enabled' }
    @($source.Id, $previous) | Set-Content -LiteralPath $paused -Encoding ascii
}
try {
    if ($Mode -eq 'final') {
        if ($previous -eq 'enabled') { Disable-ScheduledTask -TaskName $taskName | Out-Null }
        if ((Get-Source).Id -ne $source.Id -or (Test-Path "$updater\running")) { throw 'Updater or container changed.' }
        Invoke-CheckedDocker stop --time 30 $app
        if (Invoke-CheckedDocker ps --filter "volume=$volume" --quiet) { throw 'Another writer is active.' }
    }
    Write-Host 'Use a new long passphrase. Keep it in your password manager. Never send it in chat.'
    Invoke-CheckedDocker @opts --mount "type=volume,src=$volume,dst=/data,readonly" $tool $Mode /data "/out/$name"
    Write-Host 'Re-enter the same passphrase to check the copy.'
    Invoke-CheckedDocker @opts $tool verify /unused "/out/$name"
    if ($Mode -eq 'final' -and (Invoke-CheckedDocker ps --filter "volume=$volume" --quiet)) { throw 'A writer restarted.' }
    if ($Mode -eq 'trial') { $source.Id | Set-Content -LiteralPath (Join-Path $work 'trial.ok') -Encoding ascii }
} catch {
    if ($Mode -eq 'final' -and (Test-Path -LiteralPath $paused)) { Resume-Source }
    throw
}
if ($Mode -eq 'final') { Write-Host 'LOCAL SMALL TALK PAUSED. Keep it stopped during cutover.' }
Write-Host "Encrypted file: $dir\$name"
Write-Host "After checking the server fingerprint, copy with:"
Write-Host ('scp "' + $dir + '\' + $name + '" root@VPS_IP:/root/' + $name)
