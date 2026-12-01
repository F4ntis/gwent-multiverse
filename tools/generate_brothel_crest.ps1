# Generates the original Brothel deck emblem used in the faction selector and workshop.

Add-Type -AssemblyName System.Drawing

$outPath = Join-Path $PSScriptRoot '..\img\icons\deck_logo_brothel.png'
$bitmap = New-Object System.Drawing.Bitmap 100, 132
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$graphics.Clear([System.Drawing.Color]::Transparent)

$points = @(
    (New-Object System.Drawing.PointF 50, 3),
    (New-Object System.Drawing.PointF 93, 18),
    (New-Object System.Drawing.PointF 91, 77),
    (New-Object System.Drawing.PointF 50, 129),
    (New-Object System.Drawing.PointF 9, 77),
    (New-Object System.Drawing.PointF 7, 18)
)
$gradient = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF 50, 0),
    (New-Object System.Drawing.PointF 50, 132),
    [System.Drawing.Color]::FromArgb(255, 74, 20, 32),
    [System.Drawing.Color]::FromArgb(255, 15, 9, 13)
)
$graphics.FillPolygon($gradient, $points)

$outline = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(240, 218, 172, 91)), 3
$graphics.DrawPolygon($outline, $points)
$innerOutline = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(120, 255, 226, 164)), 1
$graphics.DrawPolygon($innerOutline, @(
    (New-Object System.Drawing.PointF 50, 11),
    (New-Object System.Drawing.PointF 85, 23),
    (New-Object System.Drawing.PointF 83, 74),
    (New-Object System.Drawing.PointF 50, 116),
    (New-Object System.Drawing.PointF 17, 74),
    (New-Object System.Drawing.PointF 15, 23)
))

$gold = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 239, 202, 130))
$font = New-Object System.Drawing.Font -ArgumentList @('Georgia', 46, [System.Drawing.FontStyle]::Bold)
$labelFont = New-Object System.Drawing.Font -ArgumentList @('Georgia', 8, [System.Drawing.FontStyle]::Bold)
$center = New-Object System.Drawing.StringFormat
$dividerPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(220, 218, 172, 91)), 1
$center.Alignment = [System.Drawing.StringAlignment]::Center
$center.LineAlignment = [System.Drawing.StringAlignment]::Center
$graphics.DrawString('B', $font, $gold, (New-Object System.Drawing.RectangleF 8, 24, 84, 66), $center)
$graphics.DrawLine($dividerPen, 24, 94, 76, 94)
$graphics.DrawString('BROTHEL', $labelFont, $gold, (New-Object System.Drawing.RectangleF 8, 96, 84, 16), $center)

$bitmap.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Output "Generated $outPath"

$graphics.Dispose()
$bitmap.Dispose()
$gradient.Dispose()
$outline.Dispose()
$innerOutline.Dispose()
$dividerPen.Dispose()
$gold.Dispose()
$font.Dispose()
$labelFont.Dispose()
$center.Dispose()
