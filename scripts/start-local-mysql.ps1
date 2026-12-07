$ErrorActionPreference = 'Stop'
$workspace = Split-Path -Parent $PSScriptRoot
$base = Join-Path $workspace '.local-mysql'
$server = Join-Path $base 'bin/mysqld.exe'
$data = Join-Path $base 'data'
$log = Join-Path $base 'mysqld.log'
$port = 3307

if (!(Test-Path -LiteralPath $server) -or !(Test-Path -LiteralPath $data)) {
  throw 'The Ve R local MySQL installation was not found.'
}
function Find-LocalMySqlListener {
  foreach ($line in (netstat.exe -ano -p TCP)) {
    if ($line -match "^\s*TCP\s+127\.0\.0\.1:$port\s+\S+\s+LISTENING\s+(\d+)\s*$") { return [int]$Matches[1] }
  }
}
$listener = Find-LocalMySqlListener
if ($listener) {
  $ownerPath = (Get-Process -Id $listener -ErrorAction SilentlyContinue).Path
  if ($ownerPath -ne $server) { throw "Port $port is already used by another process." }
  Write-Output "Ve R MySQL is running on 127.0.0.1:$port."
  exit 0
}

$process = Start-Process -FilePath $server -ArgumentList @(
  '--no-defaults', "--basedir=`"$base`"", "--datadir=`"$data`"", "--log-error=`"$log`"",
  '--bind-address=127.0.0.1', "--port=$port", '--mysqlx=OFF', '--skip-log-bin'
) -WindowStyle Hidden -PassThru
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  if ($process.HasExited) { throw "MySQL exited during startup. See $log." }
  if (Find-LocalMySqlListener) {
    Write-Output "Ve R MySQL is running on 127.0.0.1:$port."
    exit 0
  }
  Start-Sleep -Milliseconds 300
}
throw "MySQL did not become ready. See $log."
