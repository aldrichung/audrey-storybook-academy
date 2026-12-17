$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ManifestPath = Join-Path $RootDir "lessons\manifest.json"
$AllowedSubjects = @("zhuyin", "math")
$AllowedGameTypes = @("bopomofo", "count", "add", "subtract", "compare", "pattern", "choice")
$ZhuyinRegex = "^[ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦˊˇˋ˙]*$"

$errors = New-Object System.Collections.Generic.List[string]

if (-not (Test-Path $ManifestPath)) {
  Write-Host "[ERROR] Missing $ManifestPath" -ForegroundColor Red
  exit 1
}

$manifest = Get-Content -Path $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$lessons = @($manifest.lessons)
if ($lessons.Count -eq 0) {
  $errors.Add("manifest.json must contain at least one lesson")
}

$seenIds = @{}
$seenThemes = @{}

foreach ($meta in $lessons) {
  $lid = $meta.id
  if ($seenIds.ContainsKey($lid)) { $errors.Add("Duplicate lesson id: $lid") }
  $seenIds[$lid] = $true

  if ($AllowedSubjects -notcontains $meta.subject) {
    $errors.Add("[$lid] Invalid subject: $($meta.subject)")
  }

  $theme = ($meta.theme | Out-String).Trim()
  if ([string]::IsNullOrWhiteSpace($theme)) {
    $errors.Add("[$lid] Missing theme")
  } elseif ($seenThemes.ContainsKey($theme)) {
    $errors.Add("[$lid] Duplicate theme: $theme")
  } else {
    $seenThemes[$theme] = $true
  }

  $coverPath = Join-Path $RootDir ($meta.coverImage -replace "/", "\")
  if (-not (Test-Path $coverPath -PathType Leaf)) {
    $errors.Add("[$lid] Missing coverImage: $($meta.coverImage)")
  }

  $dataPath = Join-Path $RootDir ($meta.dataFile -replace "/", "\")
  if (-not (Test-Path $dataPath -PathType Leaf)) {
    $errors.Add("[$lid] Missing dataFile: $($meta.dataFile)")
    continue
  }

  $lesson = Get-Content -Path $dataPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($lesson.id -ne $lid) { $errors.Add("[$lid] lesson.json id mismatch") }

  if ($lesson.titleChars) {
    $joinedTitle = -join ($lesson.titleChars | ForEach-Object { $_.c })
    if ($joinedTitle -ne $lesson.title) {
      $errors.Add("[$lid] titleChars '$joinedTitle' != title '$($lesson.title)'")
    }
    foreach ($tc in $lesson.titleChars) {
      if ($tc.z -notmatch $ZhuyinRegex) {
        $errors.Add("[$lid] Invalid Zhuyin in titleChars: $($tc.c) ($($tc.z))")
      }
    }
  }

  $pages = @($lesson.pages)
  if ($pages.Count -ne 4) {
    $errors.Add("[$lid] Expected 4 pages, found $($pages.Count)")
  }

  $pNum = 0
  foreach ($p in $pages) {
    $pNum++
    $imgPath = Join-Path $RootDir ($p.image -replace "/", "\")
    if (-not (Test-Path $imgPath -PathType Leaf)) {
      $errors.Add("[$lid] Page $pNum missing image: $($p.image)")
    }
    foreach ($s in $p.sentences) {
      $joined = -join ($s.chars | ForEach-Object { $_.c })
      if ($joined -ne $s.text) {
        $errors.Add("[$lid] Page $pNum ($($s.id)) chars '$joined' != text '$($s.text)'")
      }
      foreach ($ch in $s.chars) {
        if ($ch.z -notmatch $ZhuyinRegex) {
          $errors.Add("[$lid] Page $pNum ($($s.id)) invalid Zhuyin: $($ch.c) ($($ch.z))")
        }
      }
    }
    if ($AllowedGameTypes -notcontains $p.game.type) {
      $errors.Add("[$lid] Page $pNum invalid game type: $($p.game.type)")
    }
    $correctCount = @($p.game.options | Where-Object { $_.correct -eq $true }).Count
    if ($correctCount -ne 1) {
      $errors.Add("[$lid] Page $pNum must have exactly 1 correct option (found $correctCount)")
    }
  }
}

if ($errors.Count -gt 0) {
  Write-Host "[FAILED] Found $($errors.Count) validation error(s):" -ForegroundColor Red
  foreach ($e in $errors) { Write-Host "  - $e" -ForegroundColor Red }
  exit 1
}

Write-Host "[OK] Validated $($lessons.Count) lesson(s) cleanly with zero errors!" -ForegroundColor Green
exit 0
