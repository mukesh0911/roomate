# Run from repository root with the workspace's existing development dependencies.
$ErrorActionPreference = 'Stop'
if (!(Test-Path 'app/firebase.workflow.json')) { throw 'Run at the repository root' }
function Invoke-LocalCheck {
  param([string]$Program, [string[]]$Arguments)
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
$priorCI = $env:CI
$priorEvidence = $env:NESTMATE_EVIDENCE_DIR
$target = 'docs/verification'
$history = 'docs/workflow-correction'
$scratch = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$reports = 'browser-results.json','emulator-results.json','rules-results.json'
foreach ($report in $reports) { Copy-Item -LiteralPath "$history/$report" -Destination $scratch.FullName }
try {
  $env:CI = 'true'
  $env:NESTMATE_EVIDENCE_DIR = "$target/dec18"
  Invoke-LocalCheck node @('scripts/build-functions-shared.cjs','--check')
  Invoke-LocalCheck node (@('--test') + (Get-ChildItem app/functions/*.node-test.cjs).FullName)
  Invoke-LocalCheck npm.cmd @('--prefix','app','run','check')
  Invoke-LocalCheck npm.cmd @('--prefix','app/functions','run','check')
  Invoke-LocalCheck npm.cmd @('--prefix','app','run','lint')
  Invoke-LocalCheck node @('tests/integration/fit-review.cjs')
  Invoke-LocalCheck npm.cmd @('--prefix','app','run','build')
  Invoke-LocalCheck node @('tests/integration/landing-cost.cjs')
  $suite = Join-Path $scratch.FullName 'unit.json'
  Invoke-LocalCheck npm.cmd @('--prefix','app','test','--','src','--maxWorkers=2','--reporter=json',"--outputFile=$suite")
  Invoke-LocalCheck node @('scripts/run-workflow-emulators.cjs','--regressions')
  Invoke-LocalCheck node @("$target/test-summary.cjs",$suite,"$history/rules-results.json")
  $previousRules = $env:RUN_PRODUCTION_READINESS_RULES
  $previousSecurity = $env:RUN_SECURITY_ATTACK_TESTS
  Push-Location app
  try {
    $env:RUN_PRODUCTION_READINESS_RULES = '1'
    $env:RUN_SECURITY_ATTACK_TESTS = '1'
    Invoke-LocalCheck firebase.cmd @('emulators:exec','--config','firebase.e2e.json','--only','firestore,storage','--project','demo-nestmate','node node_modules/vitest/vitest.mjs run productionReadiness.security.test.ts security.attacks.test.ts --maxWorkers=1')
  } finally {
    Pop-Location
    $env:RUN_PRODUCTION_READINESS_RULES = $previousRules
    $env:RUN_SECURITY_ATTACK_TESTS = $previousSecurity
  }
  $firebase = @('emulators:exec','--config','app/firebase.workflow.json','--only')
  Invoke-LocalCheck firebase.cmd ($firebase + @('firestore','--project','demo-nestmate-audit','node tests/integration/architecture-observations.cjs'))
  Invoke-LocalCheck firebase.cmd ($firebase + @('firestore','--project','demo-nestmate-audit','node tests/integration/market-cycle.cjs'))
  foreach ($mode in 'baseline','follow-up','edges','recovery') {
    $flag = if ($mode -eq 'baseline') { '' } else { "--$mode" }
    Invoke-LocalCheck firebase.cmd ($firebase + @('auth,firestore,storage','--project','demo-nestmate-workflows',"node scripts/test-workflow-browser-only.cjs --surface-only --phase17 $flag"))
    if ($flag) { & ./tests/integration/review-sheets.ps1 $mode }
    else { & ./tests/integration/review-sheets.ps1 }
  }
  Invoke-LocalCheck node @('scripts/run-workflow-emulators.cjs')
  Copy-Item -LiteralPath "$history/emulator-results.json" -Destination "$target/dec18/integrated.json"
  Invoke-LocalCheck node @("$target/dec18/timings.cjs")
  Invoke-LocalCheck node @("$target/verify.cjs")
} finally {
  foreach ($report in $reports) { Copy-Item -LiteralPath (Join-Path $scratch.FullName $report) -Destination "$history/$report" -Force }
  $env:CI = $priorCI
  $env:NESTMATE_EVIDENCE_DIR = $priorEvidence
  Write-Host "Historical report backups retained in $scratch"
}
