# Generates placeholder artwork for legacy Cyberpunk cards whose original files
# are not shipped. These cards remain in saved decks even though the legacy
# factions are hidden from the faction selector.

Add-Type -AssemblyName System.Drawing

$files = @(
    'goro_takemura', 'andres_hellman', 'oda_sandayu', 'so_mi_songbird',
    'agent_wywiadu_arasaki', 'jednostka_maxtac', 'ochroniarz_korporacyjny',
    'netrunner_korporacyjny', 'technik_arasaki', 'strzelec_wyborowy_arasaki'
)

$outDir = Join-Path $PSScriptRoot '..\img\sm'

foreach ($file in $files) {
    $bmp = New-Object System.Drawing.Bitmap 309, 444
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

    $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.PointF 0, 0),
        (New-Object System.Drawing.PointF 309, 444),
        [System.Drawing.Color]::FromArgb(255, 20, 24, 32),
        [System.Drawing.Color]::FromArgb(255, 4, 6, 10)
    )
    $g.FillRectangle($bg, 0, 0, 309, 444)

    $accent = [System.Drawing.Color]::FromArgb(255, 240, 194, 92)
    $accentBrush = New-Object System.Drawing.SolidBrush $accent
    $g.FillRectangle($accentBrush, 0, 0, 309, 5)
    $g.FillRectangle($accentBrush, 0, 439, 309, 5)

    $name = ($file -replace '_', ' ').ToUpperInvariant()
    $font = New-Object System.Drawing.Font -ArgumentList @('Arial', 22, [System.Drawing.FontStyle]::Bold)
    $center = New-Object System.Drawing.StringFormat
    $center.Alignment = [System.Drawing.StringAlignment]::Center
    $center.LineAlignment = [System.Drawing.StringAlignment]::Center
    $textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 220, 230, 240))
    $g.DrawString($name, $font, $textBrush, (New-Object System.Drawing.RectangleF 12, 170, 285, 104), $center)

    $path = Join-Path $outDir "$file.jpg"
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    Write-Output "Generated $path"

    $g.Dispose(); $bmp.Dispose(); $bg.Dispose(); $accentBrush.Dispose()
    $font.Dispose(); $center.Dispose(); $textBrush.Dispose()
}
