# Build contact sheets from the local browser fixture. Never include production pages.
Add-Type -AssemblyName System.Drawing
$folder = Join-Path $env:TEMP 'nestmate-phase17'
$dest = 'docs/assessment/review'
if ($env:NESTMATE_EVIDENCE_DIR) {
  $dest = $env:NESTMATE_EVIDENCE_DIR
  $folder = Join-Path $env:TEMP 'nestmate-qualification'
}
$items = @((Get-Content "$dest/browser.json" -Raw -Encoding UTF8 | ConvertFrom-Json).samples)
$mode = 'baseline'
if ($args.Count -gt 0) {
  $mode = $args[0]
  if ($mode -notin 'follow-up','recovery','edges') { throw 'Expected follow-up, recovery or edges' }
  $items = @((Get-Content "$dest/$mode.json" -Raw -Encoding UTF8 | ConvertFrom-Json).samples)
}
foreach ($kind in 'mobile','desktop') {
  $mobile = $kind -eq 'mobile'
  $list = @($items | Where-Object { $_.name.EndsWith('-390') -eq $mobile })
  $width = if ($mobile) { 195 } else { 416 }
  $height = if ($mobile) { 422 } else { 275 }
  $cols = if ($mobile) { 5 } else { 3 }
  $batch = $cols * 3
  for ($i=0;$i -lt $list.Count;$i+=$batch) {
    $canvas = [Drawing.Bitmap]::new(($width+6)*$cols,($height+26)*3)
    $graphics = [Drawing.Graphics]::FromImage($canvas)
    $graphics.Clear([Drawing.Color]::LightGray)
    $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    for ($k=0; $k -lt $batch -and ($i+$k) -lt $list.Count; $k++) {
      $name = $list[$i+$k].name
      $img = [Drawing.Image]::FromFile((Join-Path $folder "$name.jpg"))
      $x = ($k%$cols)*($width+6)
      $y = [int][Math]::Floor($k/$cols)*($height+26)
      $graphics.DrawString($name,[Drawing.SystemFonts]::DefaultFont,[Drawing.Brushes]::Black,$x,($y+2))
      $graphics.DrawImage($img,$x,($y+20),$width,$height)
      $img.Dispose()
    }
    $prefix = if ($mode -eq 'baseline') { '' } else { "$mode-" }
    $canvas.Save((Join-Path (Resolve-Path $dest) "$prefix$kind-$($i/$batch).jpg"),[Drawing.Imaging.ImageFormat]::Jpeg)
    $graphics.Dispose()
    $canvas.Dispose()
  }
}
