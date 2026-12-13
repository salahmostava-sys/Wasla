param(
  [switch]$SkipFrontend,
  [switch]$SkipBackend,
  [switch]$SkipSupabase,
  [switch]$StrictFrontend,
  [switch]$RunSupabaseSql,
  [switch]$RequireAi
)

$ErrorActionPreference = 'Stop'

function Invoke-Step {
  param(
    [string]$Name,
    [scriptblock]$Action
  )

  Write-Output ""
  Write-Output "==> $Name"
  & $Action
}

function Invoke-NativeCommand {
  param(
    [string]$Name,
    [scriptblock]$Command
  )

  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Name failed with exit code $LASTEXITCODE"
  }
}

function Assert-CommandExists {
  param([string]$CommandName)

  if (-not (Get-Command $CommandName -ErrorAction SilentlyContinue)) {
    throw "Required command not found: $CommandName"
  }
}

function Get-NpmCommandName {
  if ($IsWindows -and (Get-Command 'npm.cmd' -ErrorAction SilentlyContinue)) {
    return 'npm.cmd'
  }

  if (Get-Command 'npm' -ErrorAction SilentlyContinue) {
    return 'npm'
  }

  throw 'Required command not found: npm'
}

function Report-RepoPackageLayout {
  if (-not (Test-Path -LiteralPath 'package-lock.json')) {
    throw 'Root package-lock.json is required for workspace installs.'
  }

  $nestedLocks = @(
    'frontend/package-lock.json',
    'server/package-lock.json'
  ) | Where-Object { Test-Path -LiteralPath $_ }

  if ($nestedLocks.Count -gt 0) {
    throw "Nested workspace lockfiles are not allowed: $($nestedLocks -join ', ')"
  }

  Write-Output 'Workspace dependencies use the root package-lock.json.'
}

if (-not $SkipFrontend) {
  Invoke-Step 'Frontend package layout' {
    Report-RepoPackageLayout
  }

  Invoke-Step 'Frontend verify' {
    $npmCommand = Get-NpmCommandName
    Push-Location 'frontend'
    try {
      Invoke-NativeCommand 'frontend lint' { & $npmCommand run lint }
      Invoke-NativeCommand 'frontend test' { & $npmCommand run test }
      Invoke-NativeCommand 'frontend build' { & $npmCommand run build }

      if ($StrictFrontend) {
        Invoke-NativeCommand 'frontend strict lint' { & $npmCommand run lint:strict }
        Invoke-NativeCommand 'frontend coverage' { & $npmCommand run test:coverage }
      }
    } finally {
      Pop-Location
    }
  }
}

if (-not $SkipBackend) {
  Invoke-Step 'AI backend smoke tests' {
    Assert-CommandExists 'python'

    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      & python -c "import fastapi, pandas, sklearn" 2>$null
    } finally {
      $ErrorActionPreference = $previousErrorActionPreference
    }

    if ($LASTEXITCODE -ne 0) {
      if ($RequireAi -or $env:CI -eq 'true') {
        throw 'AI backend smoke tests cannot run: Python deps missing (fastapi, pandas, sklearn). Install with: pip install -r ai-backend/requirements.txt'
      }
      Write-Warning 'Skipping AI backend smoke tests locally because required Python packages are not installed.'
      return
    }

    $previousAllowInsecure = $env:AI_ALLOW_INSECURE
    $env:AI_ALLOW_INSECURE = 'true'
    try {
      Invoke-NativeCommand 'AI backend smoke tests' {
        python -m unittest discover -s 'ai-backend' -p 'test_*.py'
      }
    } finally {
      if ($null -eq $previousAllowInsecure) {
        Remove-Item Env:AI_ALLOW_INSECURE -ErrorAction SilentlyContinue
      } else {
        $env:AI_ALLOW_INSECURE = $previousAllowInsecure
      }
    }
  }
}

if (-not $SkipSupabase) {
  Invoke-Step 'Supabase audit files' {
    Assert-CommandExists 'node'
    Invoke-NativeCommand 'Supabase audit asset validation' {
      node 'scripts/validate-supabase-assets.mjs'
    }
  }

  if ($RunSupabaseSql) {
    Invoke-Step 'Supabase SQL smoke tests' {
      Assert-CommandExists 'psql'
      if (-not $env:SUPABASE_DB_URL) {
        throw 'SUPABASE_DB_URL must be set before running Supabase SQL smoke tests.'
      }

      Invoke-NativeCommand 'Supabase tenant RLS smoke tests' {
        psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f 'supabase/oneoff/tenant_rls_smoke_tests.sql'
      }

      Invoke-NativeCommand 'Supabase phase 1.5 validation' {
        psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f 'supabase/oneoff/phase_1_5_validation_checks.sql'
      }

      Invoke-NativeCommand 'Supabase maintenance system tests' {
        psql $env:SUPABASE_DB_URL -v ON_ERROR_STOP=1 -f 'supabase/oneoff/maintenance_system_tests.sql'
      }
    }
  }
}

Write-Output ""
Write-Output 'System audit completed successfully.'
